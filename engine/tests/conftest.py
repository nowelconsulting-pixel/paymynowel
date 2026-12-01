# Modifié par NOWEL RH, 2026-11-30 (voir CHANGELOG-NOWEL-RH.md).
"""Shared test setup.

Brain's Claude path checks the installed CLI's ``--help`` before sending a
prompt (sellbird/claude_runtime.py). Unit tests stub the subprocess itself, so
they also get a stand-in CLI here: found as plain ``claude``, with a help
text listing every isolation flag. Tests of the check itself override these,
and ``@pytest.mark.real_claude_cli`` tests use the real installed CLI. This
lives in tests/ only; the shipped package has no way to skip the check.
"""

import os

# An exported SELLBIRD_HOME (manual checks) must not move the home that
# sellbird.paths resolves at import, so drop it before any sellbird import.
# Tests that need it pass env= to resolve_home or use monkeypatch.
os.environ.pop("SELLBIRD_HOME", None)

import pytest  # noqa: E402

from sellbird import claude_runtime  # noqa: E402

FAKE_HELP = "\n".join(f"  {flag} <value>   test" for flag in claude_runtime.REQUIRED_FLAGS)


def pytest_configure(config):
    config.addinivalue_line(
        "markers", "real_claude_cli: runs the installed Claude CLI (no stand-in)")


@pytest.fixture(autouse=True)
def _private_dashboard_token(tmp_path_factory):
    """Never create or read the checkout's real data/dashboard-token."""
    import sellbird.dashboard as dash

    dash.token_store.configure(tmp_path_factory.mktemp("token") / "dashboard-token")
    yield
    dash.token_store.configure(dash.TOKEN_FILE)


@pytest.fixture(autouse=True)
def _stand_in_claude_cli(request, monkeypatch):
    claude_runtime.clear_cache()
    if request.node.get_closest_marker("real_claude_cli"):
        yield
        claude_runtime.clear_cache()
        return
    monkeypatch.setattr(claude_runtime, "find_claude", lambda env=None: "claude")
    monkeypatch.setattr(claude_runtime, "_probe_help", lambda exe: FAKE_HELP)
    yield
    claude_runtime.clear_cache()


import sellbird.humanize  # noqa: E402


@pytest.fixture(autouse=True)
def _no_installed_humanizer(monkeypatch, tmp_path):
    """Tests never pick up the operator's real ~/.claude Humanizer skill."""
    monkeypatch.setattr(sellbird.humanize, "SKILL_PATH", tmp_path / "no-humanizer.md")


# Every CLI command seeds the home folder first (sellbird.home). Tests that
# call cli.main() would create the checkout's data/, so seeding is a no-op
# here; tests of seeding itself call the real function.
@pytest.fixture(autouse=True)
def _no_home_seeding(monkeypatch):
    import sellbird.home

    monkeypatch.setattr(sellbird.home, "seed_home", lambda home, source: [])


# ── NOWEL RH : suite exécutée sur Postgres (NRH_BACKEND=pg) ──
# Chaque chemin de base SQLite d'un test est redirigé vers une base Postgres vierge, créée à
# partir d'un modèle déjà migré (supabase/migrations/), puis supprimée en fin de session.
# Sans NRH_BACKEND=pg, rien ne change : la suite tourne sur SQLite comme avant.
if os.environ.get("NRH_BACKEND") == "pg":
    import psycopg  # noqa: E402

    from sellbird import state as _state_mod  # noqa: E402
    from sellbird.storage_pg import dsn_for  # noqa: E402
    from tests import pg_base  # noqa: E402

    _MODELE = "nrh_modele_" + os.urandom(4).hex()
    _BASES: dict[str, str] = {}

    def _base_pour(chemin: str) -> str:
        chemin = str(chemin)
        if chemin.startswith("pg:"):
            return chemin
        if chemin not in _BASES:
            nom = "nrh_t_" + os.urandom(6).hex()
            with psycopg.connect(dsn_for("postgres"), autocommit=True) as c:
                c.execute(f'create database "{nom}" template "{_MODELE}"')
            _BASES[chemin] = nom
        return "pg:" + _BASES[chemin]

    def pytest_sessionstart(session):
        with psycopg.connect(dsn_for("postgres"), autocommit=True) as c:
            c.execute(f'create database "{_MODELE}"')
        with psycopg.connect(dsn_for(_MODELE), autocommit=True) as c:
            c.execute(pg_base.COMPAT.read_text(encoding="utf-8"))
            for m in pg_base.MIGRATIONS:
                c.execute(m.read_text(encoding="utf-8"))

    def pytest_sessionfinish(session, exitstatus):
        with psycopg.connect(dsn_for("postgres"), autocommit=True) as c:
            for nom in list(_BASES.values()) + [_MODELE]:
                c.execute(f'drop database if exists "{nom}" with (force)')

    @pytest.fixture(autouse=True)
    def _postgres_pour_chaque_base(monkeypatch):
        init = _state_mod.StateManager.__init__

        def __init__(self, db_path=None):
            init(self, db_path)
            self.db_path = _base_pour(self.db_path)

        monkeypatch.setattr(_state_mod.StateManager, "__init__", __init__)

        # Beaucoup de tests rattachent un message à une campagne fictive (« c1 ») sans la
        # créer : SQLite n'a pas de clé étrangère, Postgres en a une. Le banc crée la
        # campagne manquante avant l'insertion ; le moteur n'est pas concerné.
        ajout = _state_mod.StateManager.add_outbox_item

        async def add_outbox_item(self, *args, **kwargs):
            campagne = kwargs.get("campaign_id") or ""
            if campagne:
                async with self._connect() as db:
                    await db.execute("INSERT INTO campagnes (id, name) VALUES (?, ?) ON CONFLICT DO NOTHING",
                                     (campagne, "Campagne de test"))
                    await db.commit()
            return await ajout(self, *args, **kwargs)

        monkeypatch.setattr(_state_mod.StateManager, "add_outbox_item", add_outbox_item)
        yield
        from tests import base_directe
        base_directe.fermer_tout()

    # ── QA7 (validé par Florian le 01/12/2026) : le tableau de bord Sellbird n'est pas porté ──
    # Il lit directement son fichier SQLite (query_db et deux accès directs) et sera retiré en
    # phase 8. Un test qui passe par ces lectures ET échoue sur Postgres est classé « échec
    # attendu (QA7) » : compté et listé à part, hors du critère « 100 % sur Postgres ». Tout
    # autre échec reste un échec.
    _TABLEAU = {"touche": False}

    @pytest.fixture(autouse=True)
    def _lecture_sqlite_du_tableau_de_bord(monkeypatch):
        import types

        import sellbird.dashboard as dash
        _TABLEAU["touche"] = False
        lire = dash.query_db

        async def query_db(*a, **k):
            _TABLEAU["touche"] = True
            return await lire(*a, **k)

        monkeypatch.setattr(dash, "query_db", query_db)
        vrai_storage = dash.storage
        lire_boites = dash._extra_inboxes_connected

        def _extra_inboxes_connected(*a, **k):   # lit le fichier SQLite directement
            _TABLEAU["touche"] = True
            return lire_boites(*a, **k)

        monkeypatch.setattr(dash, "_extra_inboxes_connected", _extra_inboxes_connected)

        def connect(*a, **k):
            _TABLEAU["touche"] = True
            return vrai_storage.connect(*a, **k)

        monkeypatch.setattr(dash, "storage", types.SimpleNamespace(
            **{n: getattr(vrai_storage, n) for n in dir(vrai_storage)
               if not n.startswith("__") and n != "connect"}, connect=connect))
        yield

    @pytest.hookimpl(hookwrapper=True)
    def pytest_runtest_makereport(item, call):
        resultat = yield
        rapport = resultat.get_result()
        if rapport.when == "call" and rapport.failed and _TABLEAU["touche"]:
            rapport.outcome = "skipped"
            rapport.wasxfail = "QA7 : tableau de bord Sellbird non porté sur Postgres (retiré en phase 8)"
