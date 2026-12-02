# Créé par NOWEL RH, 2026-12-02 (voir CHANGELOG-NOWEL-RH.md).
"""Dernière activité et purge des contacts inactifs ; la liste d'opposition n'est jamais purgée."""

import json

import pytest

from sellbird.models.conversation import Conversation
from tests import base_directe
from tests.test_outbox_native import _now_iso, seed_prospect, state  # noqa: F401

IL_Y_A_3_ANS = "2023-11-01T09:00:00"


async def _vieillir(state, pid):
    async with base_directe.connexion_async(state.db_path) as db:
        await db.execute("UPDATE personnes SET created_at = ? WHERE id = ?", (IL_Y_A_3_ANS, pid))
        await db.commit()


@pytest.mark.asyncio
async def test_la_purge_supprime_les_inactifs_et_garde_l_opposition(state):  # noqa: F811
    vieux = await seed_prospect(state, email="ancien@acme.example")
    revenu = await seed_prospect(state, email="revenu@acme.example")
    recent = await seed_prospect(state, email="recent@acme.example")
    for pid in (vieux, revenu):
        await _vieillir(state, pid)
    await state.toucher_activite(revenu)                                 # a répondu récemment : gardé
    await state.add_outbox_item(prospect_id=vieux, to_email="ancien@acme.example", subject="s", body="b",
                                send_at=_now_iso())
    await state.add_conversation(Conversation(id="", prospect_id=vieux, channel="email"))
    await state.add_suppression("address", "ancien@acme.example", reason="opposition", source="test")

    assert await state.purger_inactifs(24) == 1
    assert await state.get_prospect(vieux) is None
    assert await state.get_prospect(revenu) and await state.get_prospect(recent)
    assert await state.get_outbox() == []
    assert await state.is_suppressed("ancien@acme.example")             # l'opposition reste
    assert await state.purger_inactifs(24) == 0

    async with base_directe.connexion_async(state.db_path) as db:
        async with db.execute("SELECT details_json FROM actions_moteur WHERE action_type = 'purge_contacts'") as cur:
            [(details,)] = await cur.fetchall()
    trace = json.loads(details)
    assert trace["nombre"] == 1 and trace["ids"] == [vieux] and "ancien@acme.example" not in details
    if state.db_path.startswith("pg:"):
        async with base_directe.connexion_async(state.db_path) as db:
            async with db.execute("SELECT avant::text FROM evenements WHERE type = 'personnes_purge'") as cur:
                avant = [r[0] for r in await cur.fetchall()]
        assert avant == [json.dumps({"id": vieux})] or json.loads(avant[0]) == {"id": vieux}
        # QA18 : les événements de la personne restent (type, date), sans ses données personnelles.
        async with base_directe.connexion_async(state.db_path) as db:
            async with db.execute("SELECT type, coalesce(avant::text, '') || coalesce(apres::text, '') "
                                  "FROM evenements") as cur:
                journal = await cur.fetchall()
        assert not [t for t, d in journal if "ancien@acme.example" in d and not t.startswith("oppositions")]
        types = {t for t, _ in journal}
        assert {"personnes_ajout", "outbox_ajout", "personnes_effacement_journal"} <= types


@pytest.mark.asyncio
async def test_la_duree_de_conservation_est_d_au_moins_un_mois(state):  # noqa: F811
    with pytest.raises(ValueError):
        await state.purger_inactifs(0)


def test_la_duree_est_parametrable_dans_la_configuration():
    from pathlib import Path

    from sellbird.config import ComplianceConfig, load_config
    assert ComplianceConfig().purge_inactifs_mois == 24
    deploy = Path(__file__).resolve().parent.parent / "deploy" / "sellbird.nowel-rh.yaml"
    assert load_config(str(deploy)).compliance.purge_inactifs_mois == 24
