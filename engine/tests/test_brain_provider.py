# Modifié par NOWEL RH, 2026-11-30 (voir CHANGELOG-NOWEL-RH.md).
"""Brain provider selection: Claude stays the default, Codex is opt-in, and the
choice flows through config, main, setup, training, budgets and the dashboard
without falling back or mislabelling one subscription as the other."""


import asyncio


import os


import tempfile


from pathlib import Path


import pytest


import pytest_asyncio


import yaml


from fastapi.testclient import TestClient


from pydantic import ValidationError


import sellbird.brain as brain_mod


import sellbird.dashboard as dash


from sellbird.brain import Brain


from sellbird.config import BrainConfig, ConfigError, SellbirdConfig, load_brain_config


from sellbird.state import StateManager


BASE = {
    "persona": {"name": "H", "company": "A", "role": "B", "email": "e", "linkedin": "", "tone": "t"},
    "product": {"name": "P", "description": "D", "pricing": "$1", "key_benefits": [],
                "objection_responses": {}},
    "icp": {"industries": [], "company_size": "", "titles": [], "geography": []},
}


@pytest_asyncio.fixture
async def state():
    with tempfile.TemporaryDirectory() as tmpdir:
        sm = StateManager(os.path.join(tmpdir, "test.db"))
        await sm.init_db()
        yield sm


def test_claude_is_the_default():
    assert SellbirdConfig(**BASE).brain.provider == "claude"
    assert BrainConfig().model == ""


class _FakeProcess:
    returncode = 0

    def __init__(self):
        self.stdin_data = None

    async def communicate(self, data=None):
        self.stdin_data = data
        return b'{"type": "result", "result": "ok", "usage": {"input_tokens": 1}}', b""


def _capture_exec(monkeypatch):
    captured = {}

    async def fake_exec(*cmd, **kwargs):
        captured["cmd"] = list(cmd)
        captured["kwargs"] = kwargs
        captured["proc"] = _FakeProcess()
        return captured["proc"]

    monkeypatch.setattr(brain_mod.asyncio, "create_subprocess_exec", fake_exec)
    return captured


@pytest.mark.asyncio
async def test_claude_model_choice_is_passed_per_call(state, monkeypatch):
    captured = _capture_exec(monkeypatch)
    await Brain(state, BrainConfig(model="claude-opus-4-8")).think("hi")
    cmd = captured["cmd"]
    assert cmd[cmd.index("--model") + 1] == "claude-opus-4-8"
    assert cmd[cmd.index("--tools") + 1] == "" and "--strict-mcp-config" in cmd


@pytest.mark.asyncio
async def test_long_claude_prompts_still_go_via_stdin(state, monkeypatch):
    """Windows long-prompt fix: prompts travel on stdin. Now every prompt
    does, so none is visible in argv (``ps``) or re-parsed by a .cmd shim."""
    for prompt in ("x" * 40000, "short"):
        captured = _capture_exec(monkeypatch)
        await Brain(state).think(prompt)
        assert prompt not in captured["cmd"]
        assert captured["kwargs"]["stdin"] == asyncio.subprocess.PIPE
        assert captured["proc"].stdin_data == prompt.encode("utf-8")


@pytest.mark.asyncio
async def test_claude_preflight_sends_no_prompt(state, monkeypatch):
    """Claude's preflight only checks the CLI's flags (``--help``): it never
    starts a model call."""
    async def no_process(*a, **k):
        raise AssertionError("Claude preflight must not start a model call")

    monkeypatch.setattr(brain_mod.asyncio, "create_subprocess_exec", no_process)
    assert await Brain(state).preflight() == ""


def _answering(answers, prompts):
    """A stand-in for setup's _ask that, like the real one, returns the
    default when the answer is blank."""
    answers = iter(answers)

    def ask(prompt, default="", required=True, secret=False):
        prompts.append((prompt, default))
        answer = next(answers)
        return answer or default

    return ask


@pytest.fixture
def client(monkeypatch, tmp_path):
    """An authorised same-origin client (the dashboard's own UI)."""
    db = tmp_path / "sellbird.db"
    asyncio.run(StateManager(str(db)).init_db())
    monkeypatch.setattr(dash, "DB_PATH", db)
    monkeypatch.setattr(dash, "_quota_clients", {})
    dash.token_store.configure(tmp_path / "data" / "dashboard-token")
    token = dash.token_store.get()
    with TestClient(dash.app, base_url="http://127.0.0.1:5555",
                    headers={"Authorization": f"Bearer {token}"}) as c:
        c.db_path = db
        yield c


class _Quota:
    def __init__(self, windows):
        self.windows = windows

    async def get_utilization(self):
        return self.windows


def test_dashboard_claude_default_unchanged(client, monkeypatch):
    monkeypatch.setattr(dash, "_active_brain", lambda: BrainConfig())
    monkeypatch.setitem(dash._quota_clients, ("claude", ""),
                        _Quota({"seven_day": {"utilization": 50.0, "resets_at": ""}}))
    data = client.get("/api/usage").json()
    assert data["quota_provider"] == "claude"
    assert data["quota"]["seven_day"]["utilization"] == 50.0


def _render_js(func: str, data, helpers=("escHtml", "formatDate")) -> str:
    """Run one app.js render function (and the helpers it uses) under node."""
    import json
    import re
    import shutil
    import subprocess

    node = shutil.which("node")
    if not node:
        pytest.skip("node is not installed")
    source = (Path(dash.__file__).parent / "web" / "app.js").read_text(encoding="utf-8")
    funcs = []
    for name in (*helpers, func):
        match = re.search(rf"^function {name}\(.*?^}}\n", source, re.S | re.M)
        assert match, name
        funcs.append(match.group(0))
    script = "\n".join(funcs) + f"\nprocess.stdout.write({func}({json.dumps(data)}));"
    return subprocess.run([node, "-e", script], capture_output=True, text=True,
                          check=True, timeout=30).stdout


def _render_quota_card(data) -> str:
    return _render_js("quotaCardHtml", data)


def _status_cli(monkeypatch, tmp_path, capsys, *, check, config, setting=""):
    import sellbird.cli as cli
    import sellbird.config as config_mod
    import sellbird.state as state_mod

    db = str(tmp_path / "status.db")
    if setting:
        async def seed():
            sm = StateManager(db)
            await sm.init_db()
            await sm.set_setting(brain_mod.BRAIN_STATUS_KEY, setting)
        asyncio.run(seed())
    monkeypatch.setattr(state_mod, "StateManager", lambda: StateManager(db))
    monkeypatch.setattr(config_mod, "load_brain_config", lambda: config)
    cli.cmd_status(type("A", (), {"check": check})())
    return capsys.readouterr().out


# ── NOWEL RH : Claude est le seul fournisseur (Codex retiré, inventaire n° 3) ──


def test_brain_config_validation():
    cfg = BrainConfig(provider=" Claude ", model="claude-model-x")
    assert (cfg.provider, cfg.model) == ("claude", "claude-model-x")
    for bad in ({"provider": "codex"}, {"provider": "openai"},
                {"model": "--dangerously-skip-permissions"}, {"model": "gpt 5; rm -rf /"}):
        with pytest.raises(ValidationError):
            BrainConfig(**bad)


def test_load_brain_config(tmp_path):
    path = tmp_path / "sellbird.yaml"
    assert load_brain_config(str(path)) == BrainConfig()  # missing file
    path.write_text(yaml.dump({"persona": "placeholder"}))
    assert load_brain_config(str(path)).provider == "claude"  # no section
    path.write_text(yaml.dump({"brain": {"provider": "claude", "model": "m-1"}}))
    assert load_brain_config(str(path)) == BrainConfig(provider="claude", model="m-1")
    for refused in ("codex", "gemini"):
        path.write_text(yaml.dump({"brain": {"provider": refused}}))
        with pytest.raises(ConfigError):  # never silently becomes Claude
            load_brain_config(str(path))


@pytest.mark.asyncio
async def test_default_brain_runs_claude_without_model_flag(state, monkeypatch):
    captured = _capture_exec(monkeypatch)
    assert await Brain(state).think("hi") == "ok"
    assert captured["cmd"][0] == "claude"
    assert "--model" not in captured["cmd"]
    assert await state.get_usage_today("claude") == 1
    rows = await state.usage_by_provider(days=1)
    assert [r["provider"] for r in rows] == ["claude"]
