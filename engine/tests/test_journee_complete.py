# Créé par NOWEL RH, 2026-12-02 (voir CHANGELOG-NOWEL-RH.md).
"""Journée complète, en accéléré : sourcing simulé → campagne → validation par un utilisateur
simulé → envoi simulé → réponse → alerte → rendez-vous → dossier de transmission.

Tourne sur les deux bases ; avec NRH_BACKEND=pg, sur Postgres local avec les gardes 0016 et 0017.
Aucun appel réseau, aucun appel au modèle, aucun e-mail réel."""

from datetime import datetime, timedelta, timezone

import httpx
import pytest

from sellbird import dossier, parcours
from sellbird.integrations.mail_provider import InboundMessage
from sellbird.sequences_fr import campagne_recrutement_paie
from sellbird.sourcing_fr.france_travail import FranceTravail
from sellbird.sourcing_fr.pipeline import sourcer
from tests.test_outbox_native import FakeProvider, make_handler, make_sender, state  # noqa: F401
from tests.test_phase7 import LU, REPONSE, LecteurSimule
from tests.test_sourcing_fr import _adzuna, _entreprise, _transport


@pytest.mark.asyncio
async def test_une_journee_complete_du_sourcing_au_dossier_de_transmission(state):  # noqa: F811
    # 1. Sourcing : une entreprise 1486 qui recrute en paie, sa présidente à une adresse vérifiée.
    client = httpx.AsyncClient(transport=_transport([_entreprise("111111111", "Conseil A")]))
    import sellbird.sourcing_fr.limiteur as lim
    lim.LIMITEUR._appels.clear()
    adzuna, _ = _adzuna([{"id": 7, "title": "Gestionnaire de paie", "company": {"display_name": "Conseil A"},
                          "redirect_url": "https://www.adzuna.fr/details/7"}])

    async def reoon(adresse):
        return {"status": "safe", "catch_all": False}

    async def site(e):
        return "conseil-a.example"
    rapport = await sourcer(state, client=client, client_bodacc=client, france_travail=FranceTravail("", ""),
                            adzuna=adzuna, verifier=reoon, trouver_site=site)
    assert rapport.contacts == 1 and rapport.avec_offre_paie == ["111111111"]

    # 2. Campagne : la séquence attend l'accord, rien ne part.
    assert await campagne_recrutement_paie(state)
    provider = FakeProvider()
    sender = make_sender(state, provider)
    await sender._run_native()
    file = await state.get_outbox()
    assert provider.sent == [] and {r["status"] for r in file} == {"pending_review"}

    # 3. L'utilisateur simulé approuve le premier message ; 4. le cycle suivant l'envoie, lui seul.
    premier = next(r for r in file if r["step"] == 1)
    assert await state.approve_outbox(premier["id"]) == 1
    await sender._run_native()
    [envoye] = provider.sent
    pid = premier["prospect_id"]
    assert (await state.get_outbox_item(premier["id"]))["status"] == "sent"

    # 5. Réponse : la grille se remplit et une alerte immédiate est créée.
    provider.inbound = [InboundMessage(provider_id="r1", from_email=envoye["to"],
                                       subject="Re: " + envoye["subject"], body=REPONSE)]
    handler = make_handler(state, provider)
    handler.brain = LecteurSimule(LU)
    await handler._run_native()
    alertes = await state.alertes_ouvertes()
    assert any(a["niveau"] == "immediat" and a["personne_id"] == pid for a in alertes)
    prospect = await state.get_prospect(pid)
    op = await parcours.opportunite_ouverte(state, prospect.company_id)
    assert (op["maturite"], op["force_relation"]) == ("pret", "decideur_engage")

    # 6. Rendez-vous transmis pour demain ; 7. le dossier est prêt la veille.
    demain = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=20)
    op = await parcours.transmettre(state, op["id"], personne_id=pid, debut=demain.isoformat(),
                                    objectif="Décider d'un diagnostic complet")
    assert await dossier.generer_la_veille(state) == [op["rendez_vous_id"]]
    texte = dossier.en_texte(await dossier.construire(state, op["rendez_vous_id"]))
    assert "Conseil A" in texte and "Décider d'un diagnostic complet" in texte
    assert any("Dossier de transmission prêt" in a["motif"] for a in await state.alertes_ouvertes())
    # Aucun autre message n'est parti : les relances attendent toujours un accord, ou sont annulées.
    assert len(provider.sent) == 1
