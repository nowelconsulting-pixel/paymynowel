# Modifié par NOWEL RH, 2026-11-30 (voir CHANGELOG-NOWEL-RH.md).
"""Les stratégies du Scout. NOWEL RH : la connexion à LinkedIn et la
recherche de profils LinkedIn sont retirées (inventaire n° 34) ; ce fichier,
qui testait leur interrupteur, vérifie désormais qu'elles n'existent plus et
que les autres stratégies tournent toujours."""

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from sellbird.agents.scout import Scout

STRATEGIES = ("hunter", "known_companies", "hiring_boards", "company_discovery")


def _scout() -> Scout:
    brain = SimpleNamespace(load_skills_for_agent=lambda name: "")
    state = SimpleNamespace(log_action=AsyncMock())
    scout = Scout(brain, state, SimpleNamespace(), SimpleNamespace())
    for name in STRATEGIES:
        setattr(scout, f"_prospect_via_{name}", AsyncMock(return_value=0))
    return scout


def test_no_linkedin_strategy_is_left():
    assert not hasattr(Scout, "_prospect_via_linkedin")
    assert not hasattr(Scout, "_prospect_via_profile_search")


@pytest.mark.asyncio
async def test_every_remaining_strategy_runs_once():
    scout = _scout()
    await scout.run()
    for name in STRATEGIES:
        getattr(scout, f"_prospect_via_{name}").assert_awaited_once()
