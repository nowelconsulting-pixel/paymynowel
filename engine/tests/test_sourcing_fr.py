# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Sourcing français (phase 5 resserrée), avec des réponses simulées : aucun appel réseau.

Les formes des réponses reprennent celles des API réelles, vérifiées le 01/12/2026
(Recherche d'entreprises, BODACC) ou documentées (France Travail, Reoon).
"""

import asyncio
from datetime import date

import httpx
import pytest

from sellbird.sourcing_fr import bodacc, enrichissement, recherche_entreprises
from sellbird.sourcing_fr.adzuna import Adzuna
from sellbird.sourcing_fr.france_travail import FranceTravail, rattacher
from sellbird.sourcing_fr.limiteur import Limiteur
from sellbird.sourcing_fr.pipeline import sourcer
from tests.test_outbox_native import state  # noqa: F401  (fixture)


class Sans:
    async def attendre(self):
        return None


def _entreprise(siren, nom, idcc=("1486",), tranche="11", diffusion="O", dirigeants=None):
    return {
        "siren": siren, "nom_complet": nom, "tranche_effectif_salarie": tranche, "statut_diffusion": diffusion,
        "activite_principale": "70.22Z", "date_creation": "2010-01-01",
        "siege": {"adresse": "1 RUE DE LA PAIX 75002 PARIS", "code_postal": "75002",
                  "libelle_commune": "PARIS", "siret": siren + "00011", "liste_idcc": list(idcc)},
        "complements": {"liste_idcc": list(idcc)},
        "dirigeants": dirigeants if dirigeants is not None else [
            {"type_dirigeant": "personne physique", "nom": "MARTIN", "prenoms": "Claire Anne",
             "qualite": "Président"}],
    }


def _transport(entreprises, annonces=None, compteur=None):
    def repondre(request: httpx.Request):
        if compteur is not None:
            compteur.append(str(request.url))
        if "recherche-entreprises" in request.url.host:
            return httpx.Response(200, json={"results": entreprises, "total_results": len(entreprises)})
        if "bodacc" in request.url.host:
            siren = request.url.params["where"].split('"')[1]
            return httpx.Response(200, json={"results": (annonces or {}).get(siren, [])})
        raise AssertionError(f"appel inattendu : {request.url}")
    return httpx.MockTransport(repondre)


@pytest.mark.asyncio
async def test_la_recherche_garde_idcc_1486_10_49_diffusibles():
    client = httpx.AsyncClient(transport=_transport([
        _entreprise("111111111", "Conseil A"),
        _entreprise("222222222", "Autre IDCC", idcc=("1516",)),
        _entreprise("333333333", "Trop grande", tranche="21"),
        _entreprise("444444444", "Non diffusible", diffusion="P"),
        _entreprise("555555555", "Conseil B", idcc=("9999", "1486"), tranche="12"),
        dict(_entreprise("666666666", "Conseil Réunion"), siege={**_entreprise("6", "x")["siege"], "code_postal": "97400"}),
    ]))
    trouvees = await recherche_entreprises.chercher(client=client, limiteur=Sans())
    assert [e.siren for e in trouvees] == ["111111111", "555555555"]
    assert trouvees[0].lien == "https://annuaire-entreprises.data.gouv.fr/entreprise/111111111"
    assert trouvees[1].effectif == "20 à 49 salariés"


@pytest.mark.asyncio
async def test_la_recherche_reessaie_puis_abandonne():
    appels = []

    def toujours_503(request):
        appels.append(1)
        return httpx.Response(503)
    client = httpx.AsyncClient(transport=httpx.MockTransport(toujours_503))
    import sellbird.sourcing_fr.recherche_entreprises as mod
    reel = mod.asyncio.sleep
    mod.asyncio.sleep = lambda *_: reel(0)
    try:
        with pytest.raises(RuntimeError, match="indisponible"):
            await recherche_entreprises.chercher(client=client, limiteur=Sans(), essais=3)
    finally:
        mod.asyncio.sleep = reel
    assert len(appels) == 3


@pytest.mark.asyncio
async def test_le_limiteur_ne_depasse_jamais_7_appels_par_seconde():
    t = [0.0]
    dormi = []

    async def dormir(s):
        dormi.append(s)
        t[0] += s
    lim = Limiteur(7, horloge=lambda: t[0], dormir=dormir)
    instants = []
    for _ in range(15):
        await lim.attendre()
        instants.append(t[0])
    for i in range(len(instants)):
        assert sum(1 for x in instants if instants[i] <= x < instants[i] + 1.0) <= 7


def test_une_procedure_collective_recente_ecarte_l_entreprise():
    a = [bodacc.Annonce("A1", "modification", "2026-05-01", "l1"),
         bodacc.Annonce("A2", "collective", "2025-02-06", "l2")]
    assert bodacc.procedure_collective_recente(a, aujourd_hui=date(2026, 12, 1)).id == "A2"
    assert bodacc.procedure_collective_recente(a, depuis_mois=12, aujourd_hui=date(2026, 12, 1)) is None


@pytest.mark.asyncio
async def test_bodacc_refuse_un_siren_invalide():
    with pytest.raises(ValueError):
        await bodacc.annonces('1" or 1=1', limiteur=Sans())


@pytest.mark.asyncio
async def test_france_travail_non_branche_le_dit():
    ft = FranceTravail(client_id="", client_secret="")
    assert not ft.branche
    with pytest.raises(RuntimeError, match="pas branché"):
        await ft.offres_paie()


@pytest.mark.asyncio
async def test_france_travail_lit_les_offres_paie_et_les_rattache():
    vus = []

    def repondre(request: httpx.Request):
        vus.append(request.url.path)
        if request.url.path.endswith("access_token"):
            return httpx.Response(200, json={"access_token": "jeton-simule"})
        assert request.headers["Authorization"] == "Bearer jeton-simule"
        return httpx.Response(200, json={"resultats": [
            {"id": "1A", "intitule": "Gestionnaire de paie H/F", "dateCreation": "2026-11-20",
             "entreprise": {"nom": "CONSEIL A SAS"}},
            {"id": "2B", "intitule": "Comptable", "entreprise": {"nom": "Conseil A"}},
            {"id": "3C", "intitule": "Assistant RH paie", "entreprise": {"nom": "X", "siret": "55555555500012"}},
        ]})
    ft = FranceTravail("id", "secret", transport=httpx.MockTransport(repondre), limiteur=Sans())
    offres = await ft.offres_paie()
    assert sorted(o.id for o in offres) == ["1A", "3C"]
    assert [o.id for o in rattacher(offres, "111111111", "Conseil A")] == ["1A"]
    assert [o.id for o in rattacher(offres, "555555555", "Conseil B")] == ["3C"]


@pytest.mark.asyncio
async def test_le_contact_est_le_dirigeant_et_l_adresse_verifiee_par_reoon():
    e = recherche_entreprises.lire(_entreprise("111111111", "Conseil A", dirigeants=[
        {"type_dirigeant": "personne morale", "denomination": "HOLDING"},
        {"type_dirigeant": "personne physique", "nom": "DUPONT", "prenoms": "Marc", "qualite": "Directeur général"},
        {"type_dirigeant": "personne physique", "nom": "ÉLOI", "prenoms": "Zoé", "qualite": "Président"}]))
    sans_reoon = await enrichissement.contact(e, domaine="conseil-a.fr")
    assert (sans_reoon.prenom, sans_reoon.nom, sans_reoon.email, sans_reoon.email_status) == (
        "Zoé", "Éloi", "zoe.eloi@conseil-a.fr", "guess")

    async def reoon(adresse):
        return {"status": "safe" if adresse == "zeloi@conseil-a.fr" else "invalid", "catch_all": False}
    verifie = await enrichissement.contact(e, domaine="conseil-a.fr", verifier=reoon)
    assert (verifie.email, verifie.email_status, verifie.certitude) == ("zeloi@conseil-a.fr", "verified", "verifie")


@pytest.mark.asyncio
async def test_le_pipeline_enregistre_comptes_faits_sources_et_contacts(state):  # noqa: F811
    entreprises = [_entreprise("111111111", "Conseil A"), _entreprise("222222222", "En redressement")]
    annonces = {"222222222": [{"id": "A9", "familleavis": "collective", "dateparution": date.today().isoformat(),
                               "url_complete": "https://www.bodacc.fr/A9"}]}
    transport = _transport(entreprises, annonces)
    client = httpx.AsyncClient(transport=transport)
    import sellbird.sourcing_fr.limiteur as lim
    lim.LIMITEUR._appels.clear()
    rapport = await sourcer(state, client=client, client_bodacc=client,
                            france_travail=FranceTravail("", ""))
    assert (rapport.trouvees, rapport.enregistrees, rapport.contacts) == (2, 2, 1)
    assert rapport.ecartees_procedure == ["222222222"] and rapport.france_travail == "non branché"
    a = await state.compte_pour_envoi((await _compte(state, "111111111")))
    assert a["idcc"] == ["1486"] and a["idcc_certitude"] == "verifie"
    faits = await state.get_observations(company_id=await _compte(state, "111111111"))
    assert {f["signal_code"] for f in faits} == {"IDCC_DECLAREE", "TRANCHE_EFFECTIF"}
    assert all(f["evidence_url"].startswith("https://annuaire-entreprises") for f in faits)
    assert all(f["certitude"] == "verifie" for f in faits)
    # Rejoué : pas de doublon de compte.
    await sourcer(state, client=client, client_bodacc=client, france_travail=FranceTravail("", ""))
    assert len(await _comptes(state)) == 2


async def _comptes(state):
    from tests import base_directe
    async with base_directe.connexion_async(state.db_path) as db:
        async with db.execute("SELECT id, siren FROM comptes") as cur:
            return [tuple(r) for r in await cur.fetchall()]


async def _compte(state, siren):
    return dict((s, i) for i, s in await _comptes(state))[siren]


@pytest.mark.asyncio
async def test_adzuna_non_branche_le_dit():
    az = Adzuna(app_id="", app_key="")
    assert not az.branche
    with pytest.raises(RuntimeError, match="pas branché"):
        await az.offres_paie()


def _adzuna(offres):
    vus = []

    def repondre(request: httpx.Request):
        vus.append(request)
        assert request.url.host == "api.adzuna.com" and "/jobs/fr/" in request.url.path
        assert request.url.params["app_id"] == "id" and request.url.params["app_key"] == "cle"
        return httpx.Response(200, json={"results": offres})
    return Adzuna("id", "cle", transport=httpx.MockTransport(repondre), limiteur=Sans()), vus


@pytest.mark.asyncio
async def test_adzuna_lit_les_offres_paie_et_les_rattache_par_le_nom():
    az, vus = _adzuna([
        {"id": 7, "title": "Gestionnaire de paie (H/F)", "company": {"display_name": "Conseil A SARL"},
         "created": "2026-11-28T08:00:00Z", "redirect_url": "https://www.adzuna.fr/details/7"},
        {"id": 8, "title": "Comptable", "company": {"display_name": "Conseil A"}}])
    offres = await az.offres_paie()
    assert len(vus) == 4                                  # un appel par mot-clé
    assert [(o.id, o.source, o.lien) for o in offres] == [("adzuna-7", "adzuna", "https://www.adzuna.fr/details/7")]
    assert [o.id for o in rattacher(offres, "111111111", "CONSEIL A")] == ["adzuna-7"]


@pytest.mark.asyncio
async def test_le_pipeline_note_le_signal_recrutement_paie_trouve_par_adzuna(state):  # noqa: F811
    client = httpx.AsyncClient(transport=_transport([_entreprise("111111111", "Conseil A")]))
    import sellbird.sourcing_fr.limiteur as lim
    lim.LIMITEUR._appels.clear()
    az, _ = _adzuna([{"id": 7, "title": "Responsable paie", "company": {"display_name": "Conseil A"},
                      "redirect_url": "https://www.adzuna.fr/details/7"}])
    rapport = await sourcer(state, client=client, client_bodacc=client,
                            france_travail=FranceTravail("", ""), adzuna=az)
    assert rapport.adzuna == "1 offres paie lues" and rapport.avec_offre_paie == ["111111111"]
    faits = await state.get_observations(company_id=await _compte(state, "111111111"))
    [offre] = [f for f in faits if f["signal_code"] == "OFFRE_EMPLOI_PAIE"]
    assert offre["evidence_url"] == "https://www.adzuna.fr/details/7" and offre["certitude"] == "verifie"


@pytest.mark.asyncio
async def test_france_travail_refuse_l_acces_le_dit_sans_arreter_le_sourcing(state):  # noqa: F811
    refus = httpx.MockTransport(lambda req: httpx.Response(400, json={"error": "invalid_scope"}))
    ft = FranceTravail("id", "secret", transport=refus, limiteur=Sans())
    with pytest.raises(RuntimeError, match="invalid_scope"):
        await ft.offres_paie()
    vide = httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(200, json={"results": [], "total_results": 0})))
    rapport = await sourcer(state, client=vide, client_bodacc=vide, france_travail=ft, adzuna=Adzuna("", ""))
    assert rapport.france_travail == "en erreur : France Travail refuse l'accès (400) : {\"error\":\"invalid_scope\"}"


@pytest.mark.asyncio
async def test_la_page_de_sourcing_avance(state):  # noqa: F811
    from sellbird import storage
    assert await state.page_de_sourcing() == 1
    await state.noter_page_de_sourcing(3)
    attendu = 3 if storage.manages_schema(state.db_path) else 1     # retenue en base sur Postgres seulement
    assert await state.page_de_sourcing() == attendu


@pytest.mark.asyncio
async def test_le_sourcing_part_des_offres_paie(state):  # noqa: F811
    from sellbird.sourcing_fr.france_travail import Offre

    class AdzunaSimule:
        branche = True

        async def offres_paie(self):
            return [Offre("az-1", "Gestionnaire de paie H/F", "CONSEIL Z", "", "2026-12-15", "https://adz/1", "adzuna"),
                    Offre("az-2", "Gestionnaire paie", "Grand Groupe", "", "2026-12-15", "https://adz/2", "adzuna")]

    def repondre(request: httpx.Request):
        if "recherche-entreprises" in request.url.host:
            q = request.url.params.get("q")
            if q == "CONSEIL Z":
                return httpx.Response(200, json={"results": [_entreprise("777777777", "Conseil Z SAS")]})
            if q:                                        # hors cible (taille, IDCC) : rien de la cible
                return httpx.Response(200, json={"results": [_entreprise("888888888", "Autre nom")]})
            return httpx.Response(200, json={"results": [_entreprise("111111111", "Conseil A")]})
        if "bodacc" in request.url.host:
            return httpx.Response(200, json={"results": []})
        raise AssertionError(f"appel inattendu : {request.url}")
    client = httpx.AsyncClient(transport=httpx.MockTransport(repondre))
    verifiees = []

    async def reoon(adresse):
        verifiees.append(adresse)
        return {"status": "safe", "catch_all": False}

    async def site(e):
        return "conseil-z.fr" if e.siren == "777777777" else "conseil-a.fr"
    import sellbird.sourcing_fr.limiteur as lim
    lim.LIMITEUR._appels.clear()
    rapport = await sourcer(state, client=client, client_bodacc=client, france_travail=FranceTravail("", ""),
                            adzuna=AdzunaSimule(), verifier=reoon, trouver_site=site)
    assert (rapport.depuis_offres, rapport.trouvees, rapport.page_lue) == (1, 2, 1)
    assert rapport.avec_offre_paie == ["777777777"]
    assert verifiees == ["claire.martin@conseil-z.fr"]          # Reoon seulement pour l'entreprise qui recrute
    assert rapport.reoon == {"safe": 1} and rapport.domaines == 2
    faits = await state.get_observations(company_id=await _compte(state, "777777777"))
    assert "OFFRE_EMPLOI_PAIE" in {f["signal_code"] for f in faits}
    assert len(await state.prospects_recrutement_paie()) == 1


@pytest.mark.asyncio
async def test_le_domaine_probable_doit_recevoir_du_courrier():
    assert enrichissement.domaines_probables("AXE ET CIBLE SARL") == [
        "axeetcible.fr", "axeetcible.com", "axe-et-cible.fr", "axe-et-cible.com"]
    e = recherche_entreprises.lire(_entreprise("111111111", "Axe et Cible"))
    assert await enrichissement.trouver_domaine(e, recoit=lambda d: d == "axe-et-cible.fr") == "axe-et-cible.fr"
    assert await enrichissement.trouver_domaine(e, recoit=lambda d: False) == ""


@pytest.mark.asyncio
async def test_les_annonces_de_cabinets_et_d_interim_sont_ecartees():
    az, _ = _adzuna([
        {"id": 1, "title": "Gestionnaire de paie", "company": {"display_name": "Hays"}},
        {"id": 2, "title": "Gestionnaire de paie", "company": {"display_name": "Talents RH"},
         "description": "Pour le compte de notre client, un bureau d'études…"},
        {"id": 3, "title": "Gestionnaire de paie", "company": {"display_name": "Conseil A"},
         "description": "Rejoignez notre bureau d'études."}])
    assert [o.entreprise for o in await az.offres_paie()] == ["Conseil A"]


@pytest.mark.asyncio
async def test_par_nom_refuse_la_petite_homonyme_d_un_grand_groupe_et_les_agences():
    grand = _entreprise("111111111", "ALTEN", tranche="53")
    petite = _entreprise("222222222", "ALTEN SUD", tranche="11")
    client = httpx.AsyncClient(transport=_transport([grand, petite]))
    assert await recherche_entreprises.par_nom("Alten", client=client, limiteur=Sans()) is None
    agence = {**_entreprise("333333333", "TALENTS PAIE"), "activite_principale": "78.10Z"}
    client = httpx.AsyncClient(transport=_transport([agence]))
    assert await recherche_entreprises.par_nom("Talents Paie", client=client, limiteur=Sans()) is None
    client = httpx.AsyncClient(transport=_transport([petite]))
    assert (await recherche_entreprises.par_nom("Alten Sud", client=client, limiteur=Sans())).siren == "222222222"


@pytest.mark.asyncio
async def test_repli_sur_contact_arobase_puis_site_saisi_dans_le_cockpit(state):  # noqa: F811
    from sellbird.models.prospect import Prospect
    vus = []

    async def reoon(adresse):
        vus.append(adresse)
        return {"status": "safe" if adresse == "contact@conseil-a.fr" else "invalid", "catch_all": False}
    assert await enrichissement.adresse("Zoé", "Éloi", "conseil-a.fr", reoon) == ("contact@conseil-a.fr", "verified")
    assert len(vus) == 5                                   # 4 nominatives, puis contact@

    # Site saisi à la main : l'adresse est cherchée une seule fois par site.
    cid = await state.enregistrer_entreprise_fr(siren="111111111", nom="Conseil A", idcc=["1486"],
                                                idcc_certitude="verifie", source_url="https://x.test/1")
    pid = await state.add_prospect(Prospect(first_name="Zoé", last_name="Éloi", company="Conseil A", company_id=cid,
                                            email="", email_status="guess", source="sirene"))
    assert await enrichissement.completer(state, reoon) == 0          # pas encore de site
    async with state._connect() as db:
        await db.execute("UPDATE comptes SET domain = ? WHERE id = ?", ("conseil-a.fr", cid))
        await db.commit()
    vus.clear()
    assert await enrichissement.completer(state, reoon) == 1
    p = await state.get_prospect(pid)
    assert (p.email, p.email_status) == ("contact@conseil-a.fr", "verified")
    assert await enrichissement.completer(state, reoon) == 0 and len(vus) == 5   # rien de revérifié
