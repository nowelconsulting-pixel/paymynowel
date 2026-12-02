# Modifié par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Mode « cycle unique », verrou « un seul moteur » et boucle complète en simulation.

Phase 3 (PROMPT_MAITRE § 6.2 et § 11) : le moteur tourne sur Postgres, soit en boucle, soit
un cycle à la fois (GitHub Actions toutes les heures en journée), et jamais deux à la fois.
Ces tests tournent sur les deux bases ; sur le banc Postgres (NRH_BACKEND=pg), la boucle
complète est donc jouée sur Postgres local. Aucun appel réseau, aucun appel au modèle,
aucun e-mail réel : le fournisseur de messagerie et le CLI du modèle sont simulés.
"""

import asyncio

import pytest

import sellbird.main as main_mod
from sellbird.integrations.mail_provider import InboundMessage
from sellbird.models.prospect import Prospect
from tests.heartbeat_harness import Harness, _approved_item


async def _cycles(state):
    """Les cycles journalisés par la boucle (une ligne par cycle, agent « main »)."""
    from sellbird import storage
    async with storage.connect(state.db_path) as db:
        async with db.execute("SELECT action_type FROM actions_moteur WHERE agent = 'main' "
                              "AND action_type IN ('prospect', 'write_campaign', 'send_campaign', "
                              "'idle', 'quiet_hours_send')") as cur:
            return [r[0] for r in await cur.fetchall()]


@pytest.mark.asyncio
async def test_un_cycle_unique_fait_un_passage_complet_puis_rend_la_main(monkeypatch, tmp_path):
    moteur = Harness(monkeypatch, tmp_path)
    await moteur.state.init_db()
    await _approved_item(moteur.state)
    await asyncio.wait_for(main_mod.heartbeat(asyncio.Event(), une_fois=True), 120)
    assert moteur.cycles == 0                         # jamais endormi : il s'est arrêté
    assert [m["to"] for m in moteur.mail.sent] == ["bob@beta.com"]
    assert len(await _cycles(moteur.state)) == 1      # un seul cycle journalisé


@pytest.mark.asyncio
async def test_boucle_complete_en_simulation(monkeypatch, tmp_path):
    """Deux cycles : envoi d'un message approuvé, puis lecture d'une demande de désinscription
    qui arrête tout envoi vers cette personne."""
    moteur = Harness(monkeypatch, tmp_path)
    state = moteur.state
    await state.init_db()
    item = await _approved_item(state)
    autre = await state.add_prospect(Prospect(
        first_name="Ann", last_name="Lee", title="VP", company="Gamma", email="ann@gamma.example",
        email_status="verified", email_verified=True, status="contacted"))

    def reponse():
        moteur.mail.inbound = [InboundMessage(
            provider_id="r1", from_email="bob@beta.com", subject="Re: following up",
            body="Please unsubscribe me.", message_id="<r1@beta>", in_reply_to="<m1@x>")]

    await moteur.run_cycles(2, between={1: reponse})

    assert [m["to"] for m in moteur.mail.sent] == ["bob@beta.com"]
    envoye = await state.get_outbox_item(item)
    assert envoye["status"] == "sent" and envoye["approved_by"] and envoye["valide_le"]
    assert await state.is_reply_processed("r1")
    bob = await state.get_prospect_by_email("bob@beta.com")
    assert bob.status == "opted_out"
    assert (await state.get_prospect(autre)).status == "contacted"   # personne d'autre touchée
    assert len(await _cycles(state)) == 2


@pytest.mark.asyncio
async def test_un_seul_moteur_a_la_fois_sur_postgres(monkeypatch, tmp_path):
    moteur = Harness(monkeypatch, tmp_path)
    if not moteur.state.db_path.startswith("pg:"):
        pytest.skip("verrou consultatif Postgres : banc NRH_BACKEND=pg")
    from sellbird.storage_pg import verrou_moteur
    premier = verrou_moteur(moteur.state.db_path)
    assert premier
    assert verrou_moteur(moteur.state.db_path) is False     # un second moteur est refusé
    premier.close()                                        # le premier s'arrête (ou meurt)
    second = verrou_moteur(moteur.state.db_path)
    assert second
    second.close()


def test_la_base_de_production_vient_de_l_environnement(monkeypatch):
    """NOWEL RH (C.4) : NRH_BASE désigne la base (« pg:postgres » pour Supabase)."""
    from sellbird.state import StateManager
    monkeypatch.setenv("NRH_BASE", "pg:postgres")
    assert StateManager().db_path == "pg:postgres"


@pytest.mark.asyncio
async def test_supervision_derniere_execution_reussie_et_alerte_sur_echec(monkeypatch, tmp_path):
    """NOWEL RH (supervision) : un cycle réussi est daté ; un cycle en échec crée une alerte."""
    moteur = Harness(monkeypatch, tmp_path)
    await moteur.state.init_db()
    await asyncio.wait_for(main_mod.heartbeat(asyncio.Event(), une_fois=True), 120)
    assert await moteur.state.get_setting("derniere_execution_reussie")
    assert await moteur.state.alertes_ouvertes() == []

    async def panne(*a, **k):
        raise RuntimeError("base injoignable")
    monkeypatch.setattr(main_mod, "decide_next_action", panne)
    await asyncio.wait_for(main_mod.heartbeat(asyncio.Event(), une_fois=True), 120)
    [alerte] = await moteur.state.alertes_ouvertes()
    assert alerte["motif"].startswith("Cycle du moteur en échec : RuntimeError: base injoignable")
