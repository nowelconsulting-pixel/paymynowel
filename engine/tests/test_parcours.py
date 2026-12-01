# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Phase 6 — scénarios du modèle relationnel (PROMPT_MAITRE § 11) :
- une relation qui commence par une assistante puis atteint le dirigeant ;
- un compte en sommeil réveillé par une échéance ;
- un interlocuteur parti, remplacé ;
- aucune étape modifiable à la main avant la transmission.
Aucun e-mail réel, aucun modèle de langue (les réponses passent par le Handler simulé)."""

from datetime import date, timedelta

import pytest

from sellbird import parcours
from sellbird.integrations.mail_provider import InboundMessage
from sellbird.models.prospect import Prospect
from sellbird.signals import seed_signal_catalog
from tests.test_outbox_native import FakeProvider, _now_iso, make_handler, state  # noqa: F401


async def _compte(state, siren="111111111", nom="Conseil A"):
    await seed_signal_catalog(state)
    return await state.enregistrer_entreprise_fr(
        siren=siren, nom=nom, idcc=["1486"], idcc_certitude="verifie",
        source_url=f"https://annuaire-entreprises.data.gouv.fr/entreprise/{siren}")


async def _personne(state, cid, prenom, nom, fonction, email):
    pid = await state.add_prospect(Prospect(
        first_name=prenom, last_name=nom, title=fonction, company="Conseil A", company_id=cid,
        email=email, email_status="verified", email_verified=True, status="contacted"))
    await parcours.qualifier_personne(state, pid)
    return pid


async def _repond(state, email, texte, n):
    provider = FakeProvider()
    provider.inbound = [InboundMessage(provider_id=f"r{n}", from_email=email, subject="Re: paie", body=texte)]
    await make_handler(state, provider)._run_native()


def test_les_fonctions_francaises_donnent_un_role_d_achat():
    assert parcours.role_depuis_fonction("Présidente")[0] == "decideur"
    assert parcours.role_depuis_fonction("Directeur administratif et financier")[0] == "evaluateur_economique"
    assert parcours.role_depuis_fonction("DAF")[0] == "evaluateur_economique"
    assert parcours.role_depuis_fonction("DRH")[0] == "porteur"
    assert parcours.role_depuis_fonction("Assistante de direction")[0] == "relais"
    assert parcours.role_depuis_fonction("Gestionnaire de paie")[0] == "utilisateur"
    assert parcours.role_depuis_fonction("Expert-comptable")[0] == "expert_comptable"
    assert parcours.role_depuis_fonction("Chargé d'affaires") is None


@pytest.mark.asyncio
async def test_scenario_de_l_assistante_au_dirigeant(state):  # noqa: F811
    cid = await _compte(state)
    assistante = await _personne(state, cid, "Léa", "Petit", "Assistante de direction", "lea@conseil-a.example")
    dirigeant = await _personne(state, cid, "Marc", "Dupont", "Président", "marc@conseil-a.example")
    ec = await state.add_prospect(Prospect(first_name="Anne", last_name="Roux", title="Expert-comptable",
                                           company="Cabinet Roux", company_id=cid))
    await parcours.qualifier_personne(state, ec)
    assert await parcours.relations_depuis_faits(state, cid) == 2
    types = {(r["personne_a"], r["type"]) for r in await parcours.relations_du_compte(state, cid)}
    assert (assistante, "hierarchique") in types and (ec, "influence") in types
    assert await parcours.recalculer(state, cid) == ("inconnue", "aucun_contact")

    await state.noter_fait("OFFRE_EMPLOI_PAIE", company_id=cid, collector="france_travail",
                           evidence_url="https://candidat.francetravail.fr/offres/recherche/detail/1A",
                           certitude="verifie", value_num=1)
    assert await parcours.recalculer(state, cid) == ("besoin_probable", "aucun_contact")

    await _repond(state, "lea@conseil-a.example", "Je transmets à M. Dupont, c'est lui qui décide.", 1)
    op = await parcours.opportunite_ouverte(state, cid)
    assert (op["maturite"], op["force_relation"]) == ("besoin_probable", "contact_secondaire")

    op = await parcours.noter_grille(state, op["id"], douleur="Nos bulletins sortent en retard depuis le départ de notre gestionnaire.")
    assert (op["maturite"], op["force_relation"]) == ("besoin_exprime", "contact_secondaire")

    await _repond(state, "marc@conseil-a.example", "D'accord pour en parler, appelez-moi jeudi.", 2)
    op = await parcours.noter_grille(state, op["id"], circuit_decision="Le président décide, sur avis du cabinet comptable.")
    assert (op["maturite"], op["force_relation"]) == ("pret", "decideur_engage")
    assert (await state.get_prospect(dirigeant)) is not None

    with pytest.raises(ValueError, match="objectif"):
        await parcours.transmettre(state, op["id"], personne_id=dirigeant, debut="2026-12-10T10:00:00", objectif=" ")
    op = await parcours.transmettre(state, op["id"], personne_id=dirigeant, debut="2026-12-10T10:00:00",
                                    objectif="Faire le point sur la paie et décider d'un diagnostic complet")
    assert op["etape"] == "rendez_vous" and op["transmise_le"] and op["rendez_vous_id"]
    op = await parcours.changer_etape(state, op["id"], "proposition")
    assert op["etape"] == "proposition"
    with pytest.raises(ValueError, match="motif"):
        await parcours.changer_etape(state, op["id"], "sans_suite")
    op = await parcours.changer_etape(state, op["id"], "sans_suite", motif="Reste chez son cabinet")
    assert op["close_le"]
    # Une nouvelle opportunité peut ensuite s'ouvrir sur le même compte.
    assert (await parcours.opportunite_ouverte(state, cid))["id"] != op["id"]


@pytest.mark.asyncio
async def test_aucune_etape_avant_la_transmission(state):  # noqa: F811
    cid = await _compte(state)
    op = await parcours.opportunite_ouverte(state, cid)
    with pytest.raises(ValueError, match="aucune étape avant la transmission"):
        await parcours.changer_etape(state, op["id"], "rendez_vous")
    with pytest.raises(ValueError, match="pas prête"):
        await parcours.transmettre(state, op["id"], personne_id="x", debut="2026-12-10T10:00:00", objectif="o")
    assert (await parcours.opportunite_ouverte(state, cid))["etape"] is None


@pytest.mark.asyncio
async def test_scenario_du_compte_en_sommeil_reveille_par_une_echeance(state):  # noqa: F811
    cid = await _compte(state)
    echeance = date.today() + timedelta(days=200)
    reveil = await parcours.noter_echeance(state, cid, echeance)
    assert reveil == parcours.trois_mois_avant(echeance)
    assert await parcours.etat_du_compte(state, cid) == ("sommeil", reveil)
    with pytest.raises(ValueError, match="date de réveil"):
        await parcours.changer_etat(state, cid, "sommeil")
    assert await parcours.reveiller(state, reveil - timedelta(days=1)) == []
    assert await parcours.reveiller(state, reveil) == [cid]
    assert (await parcours.etat_du_compte(state, cid))[0] == "active"
    [alerte] = await state.alertes_ouvertes()
    assert "Réveil du compte Conseil A" in alerte["motif"] and alerte["compte_id"] == cid


@pytest.mark.asyncio
async def test_un_nouveau_signal_reveille_un_compte_en_veille_mais_pas_un_compte_clos(state):  # noqa: F811
    cid = await _compte(state)
    await parcours.changer_etat(state, cid, "veille")
    assert await parcours.signal_recu(state, cid, "OFFRE_EMPLOI_PAIE") is True
    assert (await parcours.etat_du_compte(state, cid))[0] == "active"
    await parcours.changer_etat(state, cid, "close", motif="refus explicite")
    assert await parcours.signal_recu(state, cid, "OFFRE_EMPLOI_PAIE") is False
    assert (await parcours.etat_du_compte(state, cid))[0] == "close"


@pytest.mark.asyncio
async def test_scenario_de_l_interlocuteur_parti_remplace(state):  # noqa: F811
    cid = await _compte(state)
    dirigeant = await _personne(state, cid, "Marc", "Dupont", "Président", "marc@conseil-a.example")
    daf = await _personne(state, cid, "Paul", "Martin", "DAF", "paul@conseil-a.example")
    await parcours.relations_depuis_faits(state, cid)
    attente = await state.add_outbox_item(prospect_id=daf, to_email="paul@conseil-a.example", subject="Votre paie",
                                          body="Bonjour Paul Martin,", send_at=_now_iso())
    successeur = await state.add_prospect(Prospect(
        first_name="Inès", last_name="Moreau", title="Responsable administrative et financière", company="Conseil A",
        company_id=cid, email="ines@conseil-a.example", email_status="verified", email_verified=True))
    historique = await parcours.transferer(state, daf, successeur)

    assert historique["messages_annules"] == 1 and historique["relations_reprises"] == 1
    assert (await state.get_outbox_item(attente))["status"] == "cancelled"
    en_poste = {p["id"]: p for p in await parcours.personnes_du_compte(state, cid)}
    assert daf not in en_poste and en_poste[successeur]["role_achat"] == "evaluateur_economique"
    partis = {p["id"]: p for p in await parcours.personnes_du_compte(state, cid, parties=True)}
    assert partis[daf]["statut_poste"] == "partie"
    assert (successeur, dirigeant, "hierarchique") in {
        (r["personne_a"], r["personne_b"], r["type"]) for r in await parcours.relations_du_compte(state, cid)}
    [alerte] = await state.alertes_ouvertes()
    assert "Paul Martin a quitté" in alerte["motif"] and alerte["personne_id"] == successeur
    with pytest.raises(ValueError, match="même compte"):
        autre = await _compte(state, "222222222", "Autre")
        x = await state.add_prospect(Prospect(first_name="X", last_name="Y", company="Autre", company_id=autre))
        await parcours.transferer(state, dirigeant, x)


@pytest.mark.asyncio
async def test_qa16_moins_de_10_bulletins_n_est_pas_pret_inconnu_ne_bloque_pas(state):  # noqa: F811
    cid = await _compte(state)
    await _personne(state, cid, "Marc", "Dupont", "Président", "marc@conseil-a.example")
    await _repond(state, "marc@conseil-a.example", "Oui, parlons-en.", 1)
    op = await parcours.opportunite_ouverte(state, cid)
    op = await parcours.noter_grille(state, op["id"], douleur="Trop d'erreurs sur les bulletins.",
                                     circuit_decision="Le président décide seul.")
    assert op["maturite"] == "pret"                       # nombre de bulletins inconnu : ne bloque pas
    op = await parcours.noter_grille(state, op["id"], nb_bulletins=8)
    assert op["maturite"] == "besoin_exprime"
    op = await parcours.noter_grille(state, op["id"], nb_bulletins=12)
    assert op["maturite"] == "pret"
