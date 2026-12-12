# Créé par NOWEL RH, 2026-12-06 (voir CHANGELOG-NOWEL-RH.md).
"""Phase 9 : revue du lundi (sans modèle), coût par rendez-vous, restauration d'une version de playbook
(aucun prompt modifié sans validation)."""

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from sellbird import playbooks, revue
from tests.test_outbox_native import state  # noqa: F401
from tests.test_phase7 import DEPLOY, amorcer_playbook  # noqa: F401

PARIS = ZoneInfo("Europe/Paris")
LUNDI = datetime(2026, 12, 7, 8, 0, tzinfo=PARIS)


async def _alertes(state):
    async with state._connect() as db:
        async with db.execute("SELECT niveau, motif FROM alertes WHERE niveau = 'semaine'") as cur:
            return await cur.fetchall()


def test_la_semaine_est_celle_de_paris():
    assert revue.cle_semaine(LUNDI) == "2026-W50"
    assert revue.cle_semaine(datetime(2026, 12, 6, 23, 30, tzinfo=ZoneInfo("UTC"))) == "2026-W50"   # lundi 00 h 30 à Paris


@pytest.mark.asyncio
async def test_la_revue_du_lundi_resume_la_semaine_et_ne_se_double_pas(state):  # noqa: F811
    assert await revue.faire(state, LUNDI) is True
    assert await revue.faire(state, LUNDI.replace(hour=14)) is False                 # même semaine : une seule revue
    ligne = await _alertes(state)
    assert len(ligne) == 1 and "Revue de la semaine" in ligne[0][1] and "0 rendez-vous" in ligne[0][1]
    assert "aucun rendez-vous obtenu" in ligne[0][1]                                 # pas de division par zéro
    assert await revue.faire(state, datetime(2026, 12, 14, 8, 0, tzinfo=PARIS)) is True   # semaine suivante


def test_le_cout_par_rendez_vous():
    s = {"envoyes": 12, "rendez_vous": 2, "cout_usd": 3.0, "cout_par_rdv_usd": 1.5, "reveils": 1, "alertes_ouvertes": 4}
    t = revue.texte(s)
    assert "12 message(s) envoyé(s)" in t and "1.5 $ par rendez-vous" in t and "4 alerte(s) ouverte(s)" in t


@pytest.mark.asyncio
async def test_restaurer_une_version_cree_une_copie_inactive_que_personne_n_a_validee(state):  # noqa: F811
    v1 = await amorcer_playbook(state, DEPLOY / "playbook-1486.md")
    if state.db_path.startswith("pg:"):
        pytest.skip("sur Postgres, l'activation est faite par une personne depuis le cockpit (0022)")
    await playbooks.activer(state, v1["id"])
    v2 = await amorcer_playbook(state, DEPLOY / "playbook-1486.md")
    copie = await playbooks.restaurer(state, v1["id"])
    assert copie["version"] == v2["version"] + 1
    assert (await playbooks.actif(state))["version"] == 1                            # rien ne change tant qu'on n'active pas
    async with state._connect() as db:
        async with db.execute("SELECT actif, propose_par, justification, valide_par FROM playbooks WHERE id = ?",
                              (copie["id"],)) as cur:
            actif, par, why, valide = await cur.fetchone()
    assert not actif and par == "florian" and why == "Restauration de la version 1" and valide is None
    with pytest.raises(ValueError):
        await playbooks.restaurer(state, "inconnu")


@pytest.mark.asyncio
async def test_le_cout_par_rendez_vous_vient_de_la_consommation_et_des_rendez_vous_de_la_semaine(state):  # noqa: F811
    from tests.test_outbox_native import seed_prospect
    pid = await seed_prospect(state, email="rdv@acme.example")
    await state.record_usage_event(agent="writer", cost_usd=3.0)
    async with state._connect() as db:
        for i in (1, 2):
            await db.execute("INSERT INTO rendez_vous (id, prospect_id, starts_at) VALUES (?, ?, ?)",
                             (f"r{i}", pid, "2026-12-10T10:00:00"))
        await db.commit()
    maintenant = datetime.now(PARIS)
    s = await revue.statistiques(state, maintenant)
    assert s["rendez_vous"] == 2 and s["cout_usd"] == 3.0 and s["cout_par_rdv_usd"] == 1.5
