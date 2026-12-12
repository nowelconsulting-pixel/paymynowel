# Créé par NOWEL RH, 2026-12-06 (voir CHANGELOG-NOWEL-RH.md).
"""Budget de l'API Claude (Q10) : mois, plafond du jour, priorité aux réponses, reconduction, une alerte
par jour ; le modèle n'est jamais appelé quand le budget l'interdit. Aucun appel réel."""

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from sellbird import budget
from sellbird.brain import Brain
from tests.test_outbox_native import state  # noqa: F401

PARIS = ZoneInfo("Europe/Paris")
MIDI = datetime(2026, 12, 10, 12, 0, tzinfo=PARIS)       # le 10 : 22 jours restants, aujourd'hui compris


async def _depense(state, usd, quand="2026-12-10T08:00:00"):
    await state.record_usage_event(agent="writer", cost_usd=usd, created_at=quand)


@pytest.mark.asyncio
async def test_sans_depense_tout_est_permis_et_le_plafond_du_jour_est_calcule(state):  # noqa: F811
    e = await budget.etat(state, MIDI)
    assert e["budget_eur"] == 20 and e["mois_eur"] == 0 and round(e["plafond_jour_eur"], 3) == round(20 / 22, 3)
    assert await budget.autoriser(state, "writer", MIDI) == (True, "")


@pytest.mark.asyncio
async def test_le_mois_atteint_arrete_tout_meme_les_reponses(state):  # noqa: F811
    await _depense(state, 20.0, "2026-12-03T09:00:00")
    for agent in ("writer", "handler"):
        permis, raison = await budget.autoriser(state, agent, MIDI)
        assert not permis and "budget du mois atteint" in raison


@pytest.mark.asyncio
async def test_a_80_pour_cent_du_plafond_du_jour_seules_les_reponses_continuent(state):  # noqa: F811
    await _depense(state, 0.8)                                       # plafond ≈ 0,91 € : 0,8 € = 88 %
    assert (await budget.autoriser(state, "writer", MIDI))[0] is False
    assert await budget.autoriser(state, "handler", MIDI) == (True, "")
    await _depense(state, 0.2)                                       # 1,0 € : plafond atteint, même les réponses s'arrêtent
    permis, raison = await budget.autoriser(state, "handler", MIDI)
    assert not permis and "plafond du jour atteint" in raison


@pytest.mark.asyncio
async def test_le_plafond_du_jour_ne_compte_pas_la_depense_du_jour_dans_le_reste_du_mois(state):  # noqa: F811
    await _depense(state, 8.0, "2026-12-09T10:00:00")                # hier : 8 € ; reste 12 € sur 22 jours
    e = await budget.etat(state, MIDI)
    assert round(e["plafond_jour_eur"], 3) == round(12 / 22, 3)


@pytest.mark.asyncio
async def test_reconduction_non_arrete_les_appels_au_mois_suivant(state):  # noqa: F811
    e = await budget.etat(state, MIDI)
    e["reconduction"] = False
    assert await budget._arret_au_mois_suivant(state, e) is False    # vue ce mois-ci : le mois en cours reste permis
    assert await state.get_setting("budget_mois_arret") == "2026-12"
    janvier = dict(e, mois="2027-01")
    assert await budget._arret_au_mois_suivant(state, janvier) is True
    e["reconduction"] = True                                          # reconduit à nouveau : on repart
    assert await budget._arret_au_mois_suivant(state, e) is False and await state.get_setting("budget_mois_arret") == ""


@pytest.mark.asyncio
async def test_un_refus_cree_une_seule_alerte_par_jour(state):  # noqa: F811
    await _depense(state, 25.0, "2026-12-03T09:00:00")
    for _ in range(3):
        await budget.autoriser(state, "writer", MIDI)
    async with state._connect() as db:
        async with db.execute("SELECT motif FROM alertes WHERE niveau = 'aujourdhui'") as cur:
            lignes = await cur.fetchall()
    assert len(lignes) == 1 and "Appels au modèle suspendus" in lignes[0][0]


class Transport:
    def __init__(self):
        self.calls = 0
        self.paused_reason = ""

    async def __call__(self, prompt, *, agent, task, timeout, expect_json):
        self.calls += 1
        return "ok"


@pytest.mark.asyncio
async def test_le_modele_n_est_pas_appele_quand_le_budget_l_interdit(state):  # noqa: F811
    t = Transport()
    brain = Brain(state=state, transport=t)
    assert await brain.think("x", agent="writer") == "ok" and t.calls == 1
    await state.record_usage_event(agent="writer", cost_usd=50.0)    # dépassé maintenant (date : aujourd'hui)
    assert await brain.think("x", agent="writer") == "" and t.calls == 1
