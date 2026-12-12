# Modifié par NOWEL RH, 2026-11-30 (voir CHANGELOG-NOWEL-RH.md).
"""Réglages de sécurité par défaut. NOWEL RH : aucune automatisation LinkedIn (inventaire n° 34)."""

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
import pytest_asyncio
import yaml

from sellbird.agents.handler import Handler
from sellbird.agents.sender import Sender
from sellbird.config import BrainConfig, EnvConfig, SellbirdConfig
from sellbird.models.campaign import Campaign, EmailStep
from sellbird.models.prospect import Prospect
from sellbird.paths import PROJECT_ROOT
from sellbird.state import StateManager
from sellbird.trainer import Trainer


@pytest_asyncio.fixture
async def state(tmp_path):
    state = StateManager(str(tmp_path / "test.db"))
    await state.init_db()
    return state


# ── a held Instantly setup stays visible and never stalls the pipeline ──

@pytest.mark.asyncio
async def test_training_on_a_local_url_says_why_it_was_refused():
    from sellbird.trainer import FallbackCrawler
    crawler = FallbackCrawler()
    assert await crawler.crawl("http://localhost:3000", max_pages=3) == {}
    assert crawler.blocked is True


def test_status_still_works_when_the_config_is_invalid(tmp_path, monkeypatch, capsys):
    # `sellbird status` is what people run when something's wrong, so an
    # invalid sellbird.yaml must not crash the sending-hold check.
    import sellbird.config
    import sellbird.state
    from sellbird.cli import cmd_status
    from sellbird.config import SellbirdConfig
    from pydantic import ValidationError

    def invalid():
        SellbirdConfig(channels={"email": {"max_daily_sends": "lots"}})

    try:
        invalid()
    except ValidationError:
        pass
    real_state = sellbird.state.StateManager
    monkeypatch.setattr(sellbird.state, "StateManager", lambda: real_state(str(tmp_path / "s.db")))
    monkeypatch.setattr(sellbird.config, "load_config", invalid)
    cmd_status(SimpleNamespace(check=False))
    assert "Prospects:" in capsys.readouterr().out


def test_no_linkedin_automation_anywhere():
    """NOWEL RH : ni canal LinkedIn, ni identifiants, ni module d'automatisation."""
    import importlib.util
    assert "linkedin" not in SellbirdConfig.model_fields["channels"].annotation.model_fields
    assert not hasattr(EnvConfig(), "linkedin_email") and not hasattr(EnvConfig(), "linkedin_password")
    template = yaml.safe_load((PROJECT_ROOT / "sellbird.yaml").read_text())
    assert "linkedin" not in template["channels"]
    trainer = Trainer.__new__(Trainer)
    trainer.brain_config = BrainConfig()
    assert "linkedin" not in trainer._build_config({}, {}, {}, "acme.test")["channels"]
    assert importlib.util.find_spec("sellbird.integrations.linkedin") is None
