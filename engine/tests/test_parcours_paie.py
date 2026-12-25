# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Circuit étroit (phase 7 resserrée) : séquence « recrutement paie », réponses, alertes,
formulaires du site. Aucun e-mail réel, aucun modèle de langue."""

import pytest

from sellbird.email_style import style_problems
from sellbird.gate import pre_send_check
from sellbird.integrations.mail_provider import InboundMessage
from sellbird.models.prospect import Prospect
from sellbird.sequences_fr import NOM_CAMPAGNE, SEQUENCE_RECRUTEMENT_PAIE, accroche, campagne_recrutement_paie
from sellbird.signals import seed_signal_catalog
from tests.test_inbound_leads import NOTIFICATION, _form_handler
from tests.test_outbox_native import FakeProvider, make_handler, make_sender, state  # noqa: F401

LIEN = "https://annuaire-entreprises.data.gouv.fr/entreprise/{}"


async def _compte(state, siren, nom, *, offre=True, procedure=False, email_status="verified", email=None):
    await seed_signal_catalog(state)
    cid = await state.enregistrer_entreprise_fr(siren=siren, nom=nom, idcc=["1486"], idcc_certitude="verifie",
                                                source_url=LIEN.format(siren))
    await state.noter_fait("IDCC_DECLAREE", company_id=cid, collector="recherche_entreprises",
                           evidence_url=LIEN.format(siren), certitude="verifie", value_text="1486")
    if offre:
        await state.noter_fait("OFFRE_EMPLOI_PAIE", company_id=cid, collector="france_travail",
                               evidence_url="https://candidat.francetravail.fr/offres/recherche/detail/1A",
                               certitude="verifie", value_num=1, extrait="Gestionnaire de paie H/F")
    if procedure:
        await state.noter_fait("PROCEDURE_COLLECTIVE", company_id=cid, collector="bodacc",
                               evidence_url="https://www.bodacc.fr/A9", certitude="verifie", value_num=1)
    pid = await state.add_prospect(Prospect(
        first_name="Claire", last_name="Martin", title="Présidente", company=nom, company_id=cid,
        email=email or f"claire.martin@{siren}.example", email_status=email_status,
        email_verified=email_status == "verified", source="sirene"))
    return cid, pid


def test_le_gabarit_respecte_les_regles_d_ecriture_et_la_garde():
    noms = ("Claire", "Martin", "Conseil Exemple")
    for etape in SEQUENCE_RECRUTEMENT_PAIE:
        corps = (etape.body.replace("{{first_name}}", "Claire").replace("{{last_name}}", "Martin")
                 .replace("{{company}}", "Conseil Exemple")
                 .replace("{{personalization}}", accroche("Gestionnaire de paie H/F")))
        assert style_problems(etape.subject, corps, step=etape.step, names=noms, shape=False) == []
        verdict = pre_send_check("claire@exemple.fr", etape.subject, corps)
        assert verdict.ok, verdict.reasons
        assert "diagnostic" in corps or etape.step == 3


@pytest.mark.asyncio
async def test_la_campagne_ne_vise_que_les_comptes_qui_recrutent_en_paie(state):  # noqa: F811
    _, cible = await _compte(state, "111111111", "Conseil A")
    await _compte(state, "222222222", "Sans offre", offre=False)
    await _compte(state, "333333333", "En redressement", procedure=True)
    await _compte(state, "444444444", "Adresse incertaine", email_status="guess")
    cid = await campagne_recrutement_paie(state)
    [campagne] = [c for c in await state.get_campaigns_by_status("draft") if c.id == cid]
    assert campagne.name == NOM_CAMPAGNE and campagne.prospect_ids == [cible]
    assert len(campagne.sequence) == 3


@pytest.mark.asyncio
async def test_la_sequence_est_mise_en_file_a_valider_et_rien_ne_part(state):  # noqa: F811
    await _compte(state, "111111111", "Conseil A")
    await campagne_recrutement_paie(state)
    provider = FakeProvider()
    await make_sender(state, provider)._run_native()
    assert provider.sent == []
    file = await state.get_outbox()
    assert file and {r["status"] for r in file} == {"pending_review"}
    premier = next(r for r in file if r["step"] == 1)
    assert premier["subject"] == "Votre recrutement en paie" and "Claire Martin" in premier["body"]
    assert "J'ai vu votre annonce « Gestionnaire de paie H/F »." in premier["body"]
    assert "me permets" not in " ".join(r["body"] for r in file)


@pytest.mark.asyncio
async def test_une_reponse_cree_une_alerte_immediate(state):  # noqa: F811
    _, pid = await _compte(state, "111111111", "Conseil A", email="claire@conseil-a.example")
    await state.update_prospect_status(pid, "contacted")
    provider = FakeProvider()
    provider.inbound = [InboundMessage(provider_id="r1", from_email="claire@conseil-a.example",
                                       subject="Re: Votre recrutement en paie", body="Oui, jeudi à 10 h ?")]
    await make_handler(state, provider)._run_native()
    [alerte] = await state.alertes_ouvertes()
    assert alerte["niveau"] == "immediat" and "Claire Martin" in alerte["motif"] and alerte["personne_id"] == pid


@pytest.mark.asyncio
async def test_un_formulaire_du_site_devient_une_demande_entrante_avec_alerte(state):  # noqa: F811
    msg = InboundMessage(provider_id="f1", from_email="formulaire@nowelrh.example",
                         subject="New submission from Contact", body=NOTIFICATION)
    await _form_handler(state, [msg], form_senders=["formulaire@nowelrh.example"])._run_native()
    [demande] = await state.get_leads()
    assert demande["via"] == "form_email"
    [alerte] = await state.alertes_ouvertes()
    assert alerte["niveau"] == "immediat" and "Demande entrante" in alerte["motif"]
    # La réponse rédigée attend l'accord, comme tout message.
    assert {r["status"] for r in await state.get_outbox()} == {"pending_review"}
