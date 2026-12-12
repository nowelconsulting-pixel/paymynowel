# Modifié par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Phase 4 — contrôle humain renforcé (PROMPT_MAITRE § 11).

Acceptation : un message non validé ne part par aucun chemin de code connu (agent, API,
commande, écriture directe en base) ; chaque refus de la garde est journalisé ; il ne reste
aucun pilote automatique. Décision : docs/decisions/2026-12-01-controle-humain.md.

Un seul chemin envoie vraiment : Sender._drain_due → provider.send_email. Les tests ci-dessous
essaient d'y faire passer un message sans accord humain par chacune des portes d'entrée.
Aucun e-mail réel : FakeProvider garde ce qui « part ».
"""

import ast
import asyncio
from pathlib import Path
from types import SimpleNamespace

import pytest

from sellbird.gate import (
    NOT_A_HUMAN, ACCOUNT_EXCLUDED, IDCC_NOT_CONFIRMED, NO_HUMAN_APPROVAL, NO_INFORMATION_NOTICE,
    human_control_problems,
)
from sellbird.integrations.mail_provider import InboundMessage
from sellbird.models.company import Company
from sellbird.models.prospect import Prospect
from tests import base_directe
from tests.test_outbox_native import (  # noqa: F401  (state est une fixture)
    FakeProvider, _logged, _now_iso, make_handler, make_sender, seed_campaign, seed_prospect, state,
)

ENGINE = Path(__file__).resolve().parent.parent


def _pg(state) -> bool:
    return state.db_path.startswith("pg:")


async def _approved(state, pid, **kw):
    """Un message approuvé par l'opérateur (accord humain enregistré)."""
    return await state.add_outbox_item(
        prospect_id=pid, to_email=kw.pop("to_email", "jane@acme.com"), subject="hello there",
        body="A short, plain note. Question?", send_at=_now_iso(), status="approved",
        approved_by="you", campaign_id="c1", step=1, **kw)


async def _blocked_log(state):
    return await _logged(state, "envoi_bloque")


# ── La garde, fonction pure ─────────────────────────────────────────────────

def test_the_gate_names_every_human_control_problem():
    ok = {"kind": "sequence", "approved_by": "you", "valide_le": "2026-12-01T09:00:00"}
    line = "Not interested? Just let me know."
    assert human_control_problems(ok, "Hi.\n\n" + line, line) == []
    for who in ("", "autopilot", "earlier"):
        [(status, why)] = human_control_problems({**ok, "approved_by": who}, "Hi.\n\n" + line, line)
        assert status == "pending_review" and why.startswith(NO_HUMAN_APPROVAL)
    [(status, why)] = human_control_problems({**ok, "valide_le": None}, "Hi.\n\n" + line, line)
    assert why.startswith(NO_HUMAN_APPROVAL)
    assert human_control_problems(ok, "Hi.", line) == [("pending_review", NO_INFORMATION_NOTICE)]
    assert human_control_problems(ok, "Hi.", "") == [("pending_review", NO_INFORMATION_NOTICE)]
    assert human_control_problems({**ok, "kind": "reply"}, "Hi.", line) == []   # une réponse
    [(status, why)] = human_control_problems(ok, line, line, {"exclusion": "client"})
    assert status == "cancelled" and why.startswith(ACCOUNT_EXCLUDED)
    [(status, why)] = human_control_problems(ok, line, line, {"idcc": ["1486"], "idcc_certitude": "probable"})
    assert status == "pending_review" and why.startswith(IDCC_NOT_CONFIRMED)
    assert human_control_problems(ok, line, line, {"idcc": ["1486"], "idcc_certitude": "verifie"}) == []
    assert human_control_problems(ok, line, line, {"idcc": [], "idcc_certitude": "hypothese"}) == []


# ── Chemin « agent » : ce que les agents produisent attend toujours ────────

@pytest.mark.asyncio
async def test_a_staged_campaign_waits_and_nothing_is_sent(state):
    pid = await seed_prospect(state)
    await seed_campaign(state, [pid])
    provider = FakeProvider()
    await make_sender(state, provider)._run_native()
    assert provider.sent == []
    assert {r["status"] for r in await state.get_outbox()} == {"pending_review"}
    assert {r["approved_by"] for r in await state.get_outbox()} == {""}


@pytest.mark.asyncio
async def test_a_drafted_reply_waits_and_nothing_is_sent(state):
    await seed_prospect(state, status="contacted")
    provider = FakeProvider()
    provider.inbound = [InboundMessage(provider_id="r1", from_email="jane@acme.com",
                                       subject="Re: hi", body="What does it cost?")]
    await make_handler(state, provider)._run_native()
    [reply] = await state.get_outbox()
    assert (reply["kind"], reply["status"], reply["approved_by"]) == ("reply", "pending_review", "")
    await make_sender(state, provider)._drain_due()
    assert provider.sent == []


@pytest.mark.asyncio
async def test_a_first_answer_to_a_lead_waits(state):
    from sellbird import leads

    class Cfg:
        inbound = SimpleNamespace(draft_answers=True, max_drafts_per_day=50)
        channels = SimpleNamespace(email=SimpleNamespace(provider="smtp"))

    lead = await leads.add_lead(state, Cfg, email="dana@example.com", message="A quote?")
    answer = await leads.queue_answer(state, Cfg, lead["lead_id"], body="Happy to quote.", by="agent")
    assert answer["status"] == "pending_review"
    assert (await state.get_outbox_item(answer["outbox_id"]))["approved_by"] == ""


def test_no_agent_queues_an_email_already_approved():
    """Lecture du code : aucun appel à add_outbox_item, dans le moteur, ne crée un message
    approuvé, en cours d'envoi ou envoyé (writer, sender, handler, leads compris)."""
    offenders = []
    for path in (ENGINE / "sellbird").rglob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
                    and node.func.attr == "add_outbox_item"):
                for kw in node.keywords:
                    if kw.arg in ("status", "approved_by"):
                        value = kw.value
                        if not (isinstance(value, ast.Constant) and value.value in ("pending_review", "")):
                            offenders.append(f"{path.name}:{node.lineno} {kw.arg}={ast.unparse(value)}")
    assert offenders == []


# ── La garde avant envoi : chaque refus bloque et se journalise ─────────────

async def _write_raw(state, item_id, approved_by, valide_le):
    """Écrit directement en base un message « approved » à l'accord douteux. Sur Postgres,
    la migration 0015 refuse déjà « autopilot » et « earlier » : la base est la première
    défense ; la garde du Sender, la seconde."""
    pid = await seed_prospect(state)
    sql = ("INSERT INTO outbox (id, prospect_id, campaign_id, kind, step, to_email, subject, body, "
           "status, send_at, approved_by, valide_le) VALUES (?, ?, 'c1', 'sequence', 1, "
           "'jane@acme.com', 'hello', 'A short, plain note. Question?', 'approved', ?, ?, ?)")
    # Connexion du moteur, pas celle du banc : la ligne n'est complétée par personne.
    from sellbird import storage
    async with storage.connect(state.db_path) as db:
        await db.execute(sql, (item_id, pid, _now_iso(), approved_by, valide_le))
        await db.commit()


@pytest.mark.asyncio
@pytest.mark.parametrize("who", ["autopilot", "earlier", ""])
async def test_an_email_without_a_named_human_is_never_sent(state, who):
    try:
        await _write_raw(state, "o-raw", who, _now_iso())
    except Exception as e:      # Postgres : contrainte outbox_accord_humain (ou 0003 pour « »)
        assert _pg(state) and ("Seul un utilisateur authentifié" in str(e)
                               or "outbox_accord_humain" in str(e) or "outbox_check" in str(e))
        return
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert provider.sent == []
    row = await state.get_outbox_item("o-raw")
    assert row["status"] == "pending_review" and row["error"].startswith(NO_HUMAN_APPROVAL)
    [entry] = await _blocked_log(state)
    assert entry["outbox_id"] == "o-raw" and entry["reason"].startswith(NO_HUMAN_APPROVAL)


@pytest.mark.asyncio
async def test_an_approval_without_its_date_is_not_an_approval(state):
    if _pg(state):
        pytest.skip("Postgres : 0003 refuse déjà un accord sans date (testé dans tests/schema)")
    await _write_raw(state, "o-undated", "you", None)
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert provider.sent == []
    assert (await state.get_outbox_item("o-undated"))["error"].startswith(NO_HUMAN_APPROVAL)


@pytest.mark.asyncio
async def test_a_human_approval_is_sent(state):
    pid = await seed_prospect(state)
    item = await _approved(state, pid)
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert [m["to"] for m in provider.sent] == ["jane@acme.com"]
    row = await state.get_outbox_item(item)
    # « you » sur SQLite (opérateur local) ; l'uuid de l'utilisateur authentifié sur Postgres (0016).
    assert row["status"] == "sent" and row["approved_by"] not in NOT_A_HUMAN and row["valide_le"]
    assert await _blocked_log(state) == []


@pytest.mark.asyncio
async def test_an_email_to_an_opposition_is_never_sent_even_approved(state):
    pid = await seed_prospect(state)
    item = await _approved(state, pid)
    await state.add_suppression("domain", "acme.com", reason="opposition", source="test")
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert provider.sent == []
    assert (await state.get_outbox_item(item))["status"] == "cancelled"
    assert [e["outbox_id"] for e in await _blocked_log(state)] == [item]


async def _prospect_at(state, **account):
    cid = await state.add_company(Company(name="Acme", domain="acme.com"))
    async with base_directe.connexion_async(state.db_path) as db:
        if "exclusion" in account:
            await db.execute("UPDATE comptes SET exclusion = ? WHERE id = ?", (account["exclusion"], cid))
        if "idcc" in account:
            idcc = ("{" + ",".join(account["idcc"]) + "}") if _pg(state) else repr(account["idcc"]).replace("'", '"')
            await db.execute("UPDATE comptes SET idcc = ?, idcc_certitude = ? WHERE id = ?",
                             (idcc, account["certitude"], cid))
        await db.commit()
    return await state.add_prospect(Prospect(
        first_name="Jane", last_name="Doe", title="VP", company="Acme", company_id=cid,
        email="jane@acme.com", email_status="verified", email_verified=True, status="new"))


@pytest.mark.asyncio
@pytest.mark.parametrize("exclusion", ["client", "refus", "concurrent"])
async def test_an_email_to_an_excluded_account_is_cancelled(state, exclusion):
    pid = await _prospect_at(state, exclusion=exclusion)
    if _pg(state):
        # Postgres : la garde de la base (0005) refuse déjà l'accord lui-même.
        with pytest.raises(Exception, match="compte est exclu"):
            await _approved(state, pid)
        return
    item = await _approved(state, pid)
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert provider.sent == []
    row = await state.get_outbox_item(item)
    assert row["status"] == "cancelled" and ACCOUNT_EXCLUDED in row["error"]
    assert [e["outbox_id"] for e in await _blocked_log(state)] == [item]


@pytest.mark.asyncio
@pytest.mark.parametrize("certitude", ["hypothese", "probable"])
async def test_an_email_founded_on_an_unconfirmed_convention_waits(state, certitude):
    pid = await _prospect_at(state, idcc=["1486"], certitude=certitude)
    item = await _approved(state, pid)
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert provider.sent == []
    row = await state.get_outbox_item(item)
    assert row["status"] == "pending_review" and IDCC_NOT_CONFIRMED in row["error"]
    assert [e["outbox_id"] for e in await _blocked_log(state)] == [item]


@pytest.mark.asyncio
async def test_a_verified_convention_lets_an_approved_email_go(state):
    pid = await _prospect_at(state, idcc=["1486"], certitude="verifie")
    await _approved(state, pid)
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert [m["to"] for m in provider.sent] == ["jane@acme.com"]


# ── Chemin « base » : StateManager ne crée pas d'accord sans humain ────────

@pytest.mark.asyncio
@pytest.mark.parametrize("status", ["approved", "sending", "sent"])
@pytest.mark.parametrize("who", ["", "autopilot", "earlier"])
async def test_state_refuses_an_approval_without_a_named_human(state, status, who):
    pid = await seed_prospect(state)
    with pytest.raises(ValueError):
        await state.add_outbox_item(prospect_id=pid, to_email="jane@acme.com", subject="s",
                                    body="b", send_at=_now_iso(), status=status, approved_by=who)
    assert await state.get_outbox() == []


# ── Chemin « API » : l'agent ne peut ni approuver ni changer de mode ────────

def test_the_agent_cannot_approve_through_the_api(client, agent):  # noqa: F811
    from sellbird.state import StateManager
    st = StateManager(str(client.db_path))

    async def seed():
        await st.init_db()
        pid = await seed_prospect(st)
        return await st.add_outbox_item(prospect_id=pid, to_email="jane@acme.com", subject="s",
                                        body="b", send_at=_now_iso())

    item = asyncio.run(seed())
    assert agent.post(f"/api/outbox/{item}/approve").status_code == 403
    assert agent.post("/api/sending-mode", json={"mode": "autopilot"}).status_code in (403, 404, 405)
    assert asyncio.run(st.get_outbox_item(item))["status"] == "pending_review"


# ── Chemin « commande » : lister n'approuve rien, un cycle n'envoie rien ────

@pytest.mark.asyncio
async def test_the_outbox_command_without_approve_approves_nothing(state, monkeypatch, capsys):
    import sellbird.state as state_mod
    from sellbird.cli import cmd_outbox
    pid = await seed_prospect(state)
    item = await state.add_outbox_item(prospect_id=pid, to_email="jane@acme.com", subject="s",
                                       body="b", send_at=_now_iso())
    monkeypatch.setattr(state_mod, "StateManager", lambda *a, **k: state)
    await asyncio.to_thread(cmd_outbox, SimpleNamespace(approve=None, reject=None))
    assert "awaiting approval" in capsys.readouterr().out
    assert (await state.get_outbox_item(item))["status"] == "pending_review"


@pytest.mark.asyncio
async def test_one_engine_cycle_sends_nothing_unapproved(monkeypatch, tmp_path):
    """`sellbird run --un-cycle` : un cycle complet (lecture, décision, agents, envoi)."""
    import sellbird.main as main_mod
    from tests.heartbeat_harness import Harness
    moteur = Harness(monkeypatch, tmp_path)
    await moteur.state.init_db()
    pid = await seed_prospect(moteur.state, email="bob@beta.com", status="contacted")
    await moteur.state.add_outbox_item(prospect_id=pid, to_email="bob@beta.com", subject="s",
                                       body="Hi Bob, any thoughts?", send_at=_now_iso(),
                                       kind="reply")
    await asyncio.wait_for(main_mod.heartbeat(asyncio.Event(), une_fois=True), 120)
    assert moteur.mail.sent == []


# ── Plus de pilote automatique ──────────────────────────────────────────────

def test_no_autopilot_is_left_in_the_code_or_the_interface():
    """Le mot n'apparaît plus que dans la liste des étiquettes refusées (gate.NOT_A_HUMAN)."""
    hits = []
    for path in list((ENGINE / "sellbird").rglob("*.py")) + list((ENGINE / "sellbird" / "web").rglob("*")):
        if path.is_file() and path.suffix in (".py", ".js", ".html", ".css"):
            for i, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                low = line.lower()
                if ("autopilot" in low or "require_approval" in low or "sending_mode" in low) \
                        and "NOT_A_HUMAN" not in line:
                    hits.append(f"{path.relative_to(ENGINE)}:{i}")
    assert hits == []
    assert not (ENGINE / "sellbird" / "sending_mode.py").exists()


# Fixtures du tableau de bord (client, agent), pour le chemin « API ».
from tests.test_dashboard_signals import client  # noqa: E402,F401
from tests.test_suite_screens import agent  # noqa: E402,F401


# ── QA12 : prospection réservée aux comptes à IDCC vérifiée ─────────────────

@pytest.mark.idcc_verifiee
@pytest.mark.asyncio
async def test_prospecting_without_a_verified_idcc_waits(state):
    from sellbird.gate import IDCC_REQUIRED
    sans_compte = await seed_prospect(state, email="a@nocompany.example")
    item = await _approved(state, sans_compte, to_email="a@nocompany.example")
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert provider.sent == []
    row = await state.get_outbox_item(item)
    assert row["status"] == "pending_review" and IDCC_REQUIRED in row["error"]
    assert [e["outbox_id"] for e in await _blocked_log(state)] == [item]


@pytest.mark.idcc_verifiee
@pytest.mark.asyncio
async def test_prospecting_a_verified_idcc_account_goes(state):
    pid = await _prospect_at(state, idcc=["1486"], certitude="verifie")
    await _approved(state, pid)
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert [m["to"] for m in provider.sent] == ["jane@acme.com"]


@pytest.mark.idcc_verifiee
@pytest.mark.asyncio
async def test_a_reply_is_not_held_by_the_idcc_rule(state):
    pid = await seed_prospect(state, status="replied")
    await state.add_outbox_item(prospect_id=pid, to_email="jane@acme.com", subject="Re: hi",
                                body="Thanks, Thursday works.", send_at=_now_iso(), status="approved",
                                approved_by="you", kind="reply")
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert [m["to"] for m in provider.sent] == ["jane@acme.com"]


# ── 0017 : à l'envoi, seul le pied de message enregistré s'ajoute ───────────

@pytest.mark.pied_libre
@pytest.mark.asyncio
async def test_a_footer_other_than_the_registered_one_is_never_sent(state):
    """Florian a enregistré un pied de message ; la configuration du moteur en ajoute un autre :
    rien ne part, le message est « à corriger » et le refus est journalisé (Postgres)."""
    if not _pg(state):
        pytest.skip("règle de la base Postgres (0017)")
    from sellbird.gate import FOOTER_MISMATCH
    await base_directe.enregistrer_pied(state.db_path, "NOWEL RH, 1 rue Exemple\nRépondez « stop » pour ne plus rien recevoir.")
    pid = await seed_prospect(state)
    item = await _approved(state, pid)
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert provider.sent == []
    row = await state.get_outbox_item(item)
    assert row["status"] == "a_corriger" and FOOTER_MISMATCH in row["error"]
    assert [e["outbox_id"] for e in await _blocked_log(state)] == [item]


@pytest.mark.asyncio
async def test_the_database_guards_are_active_for_the_engine(state):
    """Les tests de ce fichier passent par les gardes de la base : la connexion du moteur est en
    mode normal (« origin ») et les triggers de garde sont actifs (Postgres)."""
    if not _pg(state):
        pytest.skip("gardes de la base Postgres")
    async with state._connect() as db:
        async with db.execute("SELECT current_setting('session_replication_role')") as cur:
            assert (await cur.fetchone())[0] == "origin"
        async with db.execute("SELECT tgname, tgenabled FROM pg_trigger WHERE tgrelid = 'public.outbox'::regclass "
                              "AND tgname IN ('outbox_garde', 'outbox_garde_contenu')") as cur:
            assert sorted((r[0], r[1]) for r in await cur.fetchall()) == [
                ("outbox_garde", "O"), ("outbox_garde_contenu", "O")]
