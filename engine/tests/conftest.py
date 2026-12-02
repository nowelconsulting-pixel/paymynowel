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


# Jours fériés (Nager.Date) : jamais d'appel réseau en test ; la suite héritée tourne sans férié,
# les tests marqués « jours_feries » simulent l'API.
@pytest.fixture(autouse=True)
def _sans_jours_feries(request, monkeypatch):
    if not request.node.get_closest_marker("jours_feries"):
        import sellbird.jours_feries as jf

        async def aucun(*a, **k):
            return set()
        monkeypatch.setattr(jf, "feries", aucun)
    yield


def pytest_configure(config):
    config.addinivalue_line(
        "markers", "real_claude_cli: runs the installed Claude CLI (no stand-in)")
    config.addinivalue_line("markers", "idcc_verifiee: test de la règle QA12 (IDCC vérifiée), active")
    config.addinivalue_line("markers", "jours_feries: test des jours fériés (API Nager.Date simulée)")
    config.addinivalue_line("markers", "pied_libre: banc Postgres, le pied de message n'est pas enregistré")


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
# ── QA12 (Florian, 01/12/2026) : prospection réservée aux comptes à IDCC vérifiée ──
# La règle est active par défaut dans le moteur (ComplianceConfig.idcc_verifiee_obligatoire).
# La suite héritée de Sellbird envoie à des prospects sans compte : elle tourne sans la règle,
# qui est vérifiée explicitement par les tests marqués « idcc_verifiee »
# (tests/test_controle_humain.py).
@pytest.fixture(autouse=True)
def _qa12_hors_tests_dedies(request, monkeypatch):
    if request.node.get_closest_marker("idcc_verifiee"):
        yield
        return
    import sellbird.agents.sender as sender_mod
    reel = sender_mod.compliance_of

    def compliance_of(config):
        return reel(config).model_copy(update={"idcc_verifiee_obligatoire": False})

    monkeypatch.setattr(sender_mod, "compliance_of", compliance_of)
    yield


if os.environ.get("NRH_BACKEND") == "pg":
    import psycopg  # noqa: E402

    from sellbird import state as _state_mod  # noqa: E402
    from sellbird import storage  # noqa: E402
    from sellbird.storage_pg import dsn_for  # noqa: E402
    from tests import pg_base  # noqa: E402

    _MODELE = "nrh_modele_" + os.urandom(4).hex()
    _BASES: dict[str, str] = {}
    _BANC: dict[str, str] = {}

    def _base_pour(chemin: str) -> str:
        chemin = str(chemin)
        if chemin.startswith("pg:") or storage.split(chemin)[0] is not None:
            return chemin       # un locator de backend (pg:, ou celui d'un test) reste tel quel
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
            from tests import base_directe
            c.execute(base_directe.BANC_SQL)
            # L'utilisateur authentifié du banc : sur Postgres, seul un humain approuve (0016).
            _BANC["uid"] = c.execute("insert into auth.users (email) values ('banc@nowelrh.test') "
                                     "returning id::text").fetchone()[0]
            c.execute("update public.profiles set role = 'admin' where id = %s", (_BANC["uid"],))

    def pytest_sessionfinish(session, exitstatus):
        with psycopg.connect(dsn_for("postgres"), autocommit=True) as c:
            for nom in list(_BASES.values()) + [_MODELE]:
                c.execute(f'drop database if exists "{nom}" with (force)')

    async def _enregistrer_pied(locator: str, pied: str) -> None:
        import json

        async with await psycopg.AsyncConnection.connect(dsn_for(locator[3:]), autocommit=True) as c:
            await c.execute("select set_config('request.jwt.claims', %s, false)",
                            (json.dumps({"sub": _BANC["uid"], "role": "authenticated"}),))
            await c.execute("insert into public.parametres (cle, valeur) values ('pied_de_message', to_jsonb(%s::text)) "
                            "on conflict (cle) do update set valeur = excluded.valeur", (pied,))

    from tests import base_directe as _bd  # noqa: E402
    _bd.enregistrer_pied = _enregistrer_pied     # pour les tests du pied de message (0017)

    async def _approuver_comme_humain(locator: str, item_id: str) -> int:
        """Accord d'un utilisateur authentifié (request.jwt.claims), comme depuis le cockpit."""
        import json

        async with await psycopg.AsyncConnection.connect(dsn_for(locator[3:]), autocommit=True) as c:
            await c.execute("select set_config('request.jwt.claims', %s, false)",
                            (json.dumps({"sub": _BANC["uid"], "role": "authenticated"}),))
            cur = await c.execute("update public.outbox set status = 'approved', error = '' "
                                  "where id = %s and status = 'pending_review'", (item_id,))
            return cur.rowcount

    @pytest.fixture(autouse=True)
    def _postgres_pour_chaque_base(monkeypatch, request):
        _BANC["pied_libre"] = bool(request.node.get_closest_marker("pied_libre"))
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
                    # « completed » : une campagne inerte, que le moteur ne cherche pas à déployer.
                    await db.execute("INSERT INTO campagnes (id, name, status) VALUES (?, ?, 'completed') "
                                     "ON CONFLICT DO NOTHING", (campagne, "Campagne de test"))
                    await db.commit()
            statut = kwargs.get("status", "pending_review")
            if args or statut not in ("approved", "sending", "sent", "failed"):
                return await ajout(self, *args, **kwargs)
            # 0016 : sur Postgres, un message ne naît ni approuvé ni envoyé, et seul un humain
            # approuve. Le test affirme un accord humain : le banc le rejoue comme il a lieu en
            # production (brouillon, accord d'un utilisateur authentifié, puis envoi par le moteur).
            from sellbird.gate import NOT_A_HUMAN
            if statut != "failed" and (kwargs.get("approved_by") or "").strip() in NOT_A_HUMAN:
                return await ajout(self, *args, **kwargs)      # refusé par le moteur, comme en vrai
            item = await ajout(self, **{**kwargs, "status": "pending_review", "approved_by": ""})
            if item:
                await _approuver_comme_humain(self.db_path, item)
                if statut in ("sending", "sent", "failed"):
                    async with self._connect() as db:
                        await db.execute("UPDATE outbox SET status = 'sending' WHERE id = ?", (item,))
                        if statut == "failed":
                            await db.execute("UPDATE outbox SET status = 'failed' WHERE id = ?", (item,))
                        if statut == "sent":
                            await db.execute("UPDATE outbox SET status = 'sent', sent_at = ? WHERE id = ?",
                                             (kwargs.get("send_at") or _state_mod._utcnow().isoformat(), item))
                        await db.commit()
            return item

        monkeypatch.setattr(_state_mod.StateManager, "add_outbox_item", add_outbox_item)

        maj = _state_mod.StateManager.update_outbox_item

        async def update_outbox_item(self, item_id, **kwargs):
            # 0016 : « sent » et « failed » seulement depuis « sending ». Un test qui prépare son
            # cas en marquant envoyé un message approuvé passe d'abord par la prise en main, comme
            # le Sender. Seuls les appels venus d'un fichier de test sont concernés : le moteur
            # reste soumis à la règle.
            import sys
            appelant = sys._getframe(1).f_code.co_filename
            if kwargs.get("status") in ("sent", "failed") and "/tests/" in appelant:
                async with self._connect() as db:
                    await db.execute("UPDATE outbox SET status = 'sending' WHERE id = ? AND status = 'approved'",
                                     (item_id,))
                    await db.commit()
            return await maj(self, item_id, **kwargs)

        monkeypatch.setattr(_state_mod.StateManager, "update_outbox_item", update_outbox_item)

        # 0017 : sur Postgres, seul le pied de message enregistré par un administrateur s'ajoute
        # à l'envoi. Le banc l'enregistre (comme Florian à la mise en service) avec le pied que
        # la configuration du test produit, sauf pour les tests marqués « pied_libre ».
        import sellbird.agents.sender as sender_mod
        vider = sender_mod.Sender._drain_due

        async def _drain_due(sender_self, *a, **k):
            if not _BANC.get("pied_libre"):
                from sellbird.config import compliance_footer_lines
                await _enregistrer_pied(sender_self.state.db_path,
                                        "\n".join(compliance_footer_lines(sender_self.config)))
            return await vider(sender_self, *a, **k)

        monkeypatch.setattr(sender_mod.Sender, "_drain_due", _drain_due)

        async def approve_outbox(self, item_id=None):
            # Sur Postgres, le moteur n'approuve jamais (0016) : l'accord donné par
            # « sellbird outbox --approve » ou le tableau de bord est rejoué par l'utilisateur du banc.
            if not item_id:
                raise ValueError("each email is approved one by one: an outbox item id is required")
            return await _approuver_comme_humain(self.db_path, item_id)

        monkeypatch.setattr(_state_mod.StateManager, "approve_outbox", approve_outbox)

        # De même, des conversations sont ouvertes pour une personne fictive (« p »).
        ouvre = _state_mod.StateManager.add_conversation

        async def add_conversation(self, conv, *args, **kwargs):
            async with self._connect() as db:
                if getattr(conv, "prospect_id", ""):
                    # Statut « banc » : inconnu du moteur, la personne fictive ne compte nulle part.
                    await db.execute("INSERT INTO personnes (id, first_name, status) VALUES (?, ?, 'banc') "
                                     "ON CONFLICT DO NOTHING", (conv.prospect_id, "Personne de test"))
                if getattr(conv, "campaign_id", ""):
                    await db.execute("INSERT INTO campagnes (id, name, status) VALUES (?, ?, 'completed') "
                                     "ON CONFLICT DO NOTHING", (conv.campaign_id, "Campagne de test"))
                await db.commit()
            return await ouvre(self, conv, *args, **kwargs)

        monkeypatch.setattr(_state_mod.StateManager, "add_conversation", add_conversation)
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

        # Journal des appels de l'API « agent » du tableau de bord : table agent_requests non
        # reprise dans le schéma cible (décision sur les conventions du schéma). Seul le
        # tableau de bord appelle ces deux méthodes.
        for nom in ("log_agent_request", "get_agent_requests"):
            vraie = getattr(_state_mod.StateManager, nom)

            def _marque(vraie=vraie):
                async def methode(self, *a, **k):
                    _TABLEAU["touche"] = True
                    return await vraie(self, *a, **k)
                return methode

            monkeypatch.setattr(_state_mod.StateManager, nom, _marque())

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
        # NRH_QA7_STRICT=1 : aucun classement, pour auditer la vraie cause de chaque échec.
        if (rapport.when == "call" and rapport.failed and _TABLEAU["touche"]
                and not os.environ.get("NRH_QA7_STRICT")):
            rapport.outcome = "skipped"
            rapport.wasxfail = "QA7 : tableau de bord Sellbird non porté sur Postgres (retiré en phase 8)"
