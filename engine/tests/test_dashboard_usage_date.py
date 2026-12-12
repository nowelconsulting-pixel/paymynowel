# Modifié par NOWEL RH, 2026-11-30 (voir CHANGELOG-NOWEL-RH.md).
"""Daily dashboard counters use the same local date as usage_log writers."""

import asyncio
from contextlib import closing
from datetime import date, timedelta

import pytest

import sellbird.dashboard as dash
from sellbird.state import StateManager
from tests.test_dashboard_signals import client  # noqa: F401
from tests import base_directe  # NOWEL RH : base résolue par StateManager


@base_directe.tableau_de_bord
@pytest.mark.parametrize("offset", [-1, 1])
def test_stats_use_local_day_when_sqlite_utc_day_differs(client, monkeypatch, offset):
    asyncio.run(StateManager(str(client.db_path)).init_db())
    with closing(base_directe.connexion(client.db_path)) as db, db:
        utc_day = date.fromisoformat(db.execute("SELECT date('now')").fetchone()[0])
        local_day = utc_day + timedelta(days=offset)
        db.executemany(
            "INSERT INTO consommation_jour (id, date, claude_calls, codex_calls) VALUES (?, ?, ?, ?)",
            [("utc", utc_day.isoformat(), 91, 92),
             ("local", local_day.isoformat(), 3, 7)],
        )

    class LocalDate(date):
        @classmethod
        def today(cls):
            return local_day

    monkeypatch.setattr(dash, "date", LocalDate)
    response = client.get("/api/stats")
    assert response.status_code == 200
    stats = response.json()
    assert stats["claude_calls_today"] == 3
    assert stats["codex_calls_today"] == 7
