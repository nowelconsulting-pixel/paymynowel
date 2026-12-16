# Modifié par NOWEL RH, 2026-11-30 (voir CHANGELOG-NOWEL-RH.md).
"""SQLite state manager. All of Sellbird's memory lives here.

Concurrency: the DB runs in WAL mode (set persistently at init) so the
dashboard can read while the agent writes. Every connection gets a busy
timeout so concurrent writers wait instead of raising "database is locked".

Migrations: schema changes are applied via a linear, idempotent migration
list tracked with SQLite's ``PRAGMA user_version`` so existing user DBs
upgrade cleanly in place.
"""

import json
import os
import uuid
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import datetime, date, timedelta, timezone
from pathlib import Path

import aiosqlite

from sellbird.models.company import Company
from sellbird.models.prospect import Prospect
from sellbird.models.campaign import Campaign, EmailStep  # noqa: F401 (EmailStep re-exported)
from sellbird.models.conversation import Conversation, Message  # noqa: F401

from sellbird.paths import PROJECT_ROOT

DB_PATH = PROJECT_ROOT / "data" / "sellbird.db"

# How long (seconds) a connection waits on a locked database before failing.
from sellbird import deals  # noqa: E402
from sellbird import storage  # noqa: E402
from sellbird.storage import BUSY_TIMEOUT_SECONDS  # noqa: E402,F401 (re-exported)

# Email statuses the Writer drafts for. Shared with the heartbeat so it only
# chooses write_campaign when there is something the Writer will act on.
WRITABLE_EMAIL_STATUSES = ("verified", "risky")
# Settings key, per prospect: the user emailed them by hand from the
# dashboard. Its value is the status they had before, so undo is exact; its
# presence tells the Sender never to email them as well.
MANUAL_SEND_KEY = "manual_send:"
# Outbox cancel reason for mail the user sent by hand instead; undo restores it.
HAND_SENT_REASON = "sent_by_hand"
# Set when you undo someone's opt-out until Sellbird's next reply to them is
# queued (NOWEL RH : toute réponse attend désormais un accord humain).
REVIEW_NEXT_REPLY_KEY = "review_next_reply:"
# Outbox error prefix for an email held for a human's edit (writing rules):
# approved one by one (NOWEL RH : « tout approuver » supprimé, Q3).
HELD_FOR_REVIEW = "held for your review: "
# Set while the heartbeat holds sending because replies couldn't all be read
# (JSON: since, last_seen, reason), so Today and `sellbird status` can say so.
SENDS_HELD_KEY = "sends_held"
# Outbox error on a sequence email cancelled because someone else at the
# company replied: one answer from a company stops the cold email to all of it.
COLLEAGUE_REPLIED = "a colleague replied"
# Why queued emails were cancelled when a meeting was booked.
MEETING_BOOKED = "meeting booked"
# Setting set (to their name) when someone's reply stops their company.
# An out-of-office or a "wrong person" doesn't set it.
COMPANY_STOP_KEY = "company_stop:"
# Shared mailbox providers: two people on one aren't colleagues.
FREE_MAIL_DOMAINS = frozenset({
    "gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "hotmail.com",
    "outlook.com", "live.com", "msn.com", "aol.com", "icloud.com", "me.com",
    "mac.com", "proton.me", "protonmail.com", "gmx.com", "gmx.de", "web.de",
    "mail.com", "zoho.com", "yandex.com", "yandex.ru", "qq.com", "163.com",
    "comcast.net", "att.net", "verizon.net", "sbcglobal.net", "bellsouth.net",
    "cox.net", "charter.net", "hey.com", "fastmail.com", "pm.me", "rr.com",
    "earthlink.net", "frontier.com", "frontiernet.net", "windstream.net",
    "centurylink.net", "optonline.net", "roadrunner.com", "juno.com",
    "netzero.net", "mindspring.com", "embarqmail.com", "suddenlink.net",
    "yahoo.co.uk", "yahoo.ca", "yahoo.com.au", "hotmail.co.uk", "hotmail.ca",
    "live.co.uk", "live.ca", "btinternet.com", "sky.com", "virginmedia.com",
    "talktalk.net", "ntlworld.com", "shaw.ca", "rogers.com", "sympatico.ca",
    "telus.net", "bigpond.com", "optusnet.com.au", "orange.fr", "free.fr",
    "wanadoo.fr", "laposte.net", "t-online.de", "libero.it", "mail.ru",
    "naver.com", "seznam.cz", "wp.pl", "o2.pl", "tutanota.com", "tuta.io",
})


def _email_domain(alias: str) -> str:
    return f"lower(substr({alias}.email, instr({alias}.email, '@') + 1))"


def _colleagues(p: str, c: str) -> str:
    """SQL: prospect ``c`` works with prospect ``p``. The same company; or,
    when either has no company, the same email domain, never a shared one
    and never one that isn't the known side's own company domain."""
    domain = _email_domain(p)
    free = ", ".join(f"'{d}'" for d in sorted(FREE_MAIL_DOMAINS))
    own = ("(SELECT lower(co.domain) FROM comptes co WHERE co.id = {x}.company_id)")
    return (
        f"{c}.id != {p}.id AND ("
        f"(COALESCE({p}.company_id, '') != '' AND {c}.company_id = {p}.company_id) OR "
        f"((COALESCE({p}.company_id, '') = '' OR COALESCE({c}.company_id, '') = '') "
        f"AND instr({p}.email, '@') > 0 AND {domain} != '' AND {domain} NOT IN ({free}) "
        f"AND {_email_domain(c)} = {domain} "
        f"AND (COALESCE({p}.company_id, '') = '' OR {domain} = {own.format(x=p)}) "
        f"AND (COALESCE({c}.company_id, '') = '' OR {domain} = {own.format(x=c)})))"
    )


def _company_answered(p: str) -> str:
    """SQL: someone at prospect ``p``'s company has replied."""
    return (f"EXISTS (SELECT 1 FROM personnes c, reglages_moteur s "
            f"WHERE s.key = '{COMPANY_STOP_KEY}' || c.id AND {_colleagues(p, 'c')})")
# Outbox error on an approved cold email the compliance check couldn't answer
# for: it was moved back and is tried again then (sender: _retry_later).
RECHECK_PREFIX = "Precleared couldn't check this address; trying again after "
# Outbox error on an approved cold email Precleared answered "unknown" for (a
# fact it couldn't establish): moved back and asked again then, with what
# would settle it (sender: _retry_later).
UNKNOWN_HOLD_PREFIX = "Precleared couldn't settle this address; trying again after "
# Both notes mean "moved back by the check", and are cleared the same way.
MOVED_BACK_PREFIXES = (RECHECK_PREFIX, UNKNOWN_HOLD_PREFIX)
# Outbox errors starting with this: the send was cut off and the email may
# have reached them. Never retried, and counted as Sellbird's mail, so the
# dashboard never offers a second one by hand.
MAYBE_SENT_PREFIX = "may have gone out: "
STALE_SENDING_ERROR = (
    MAYBE_SENT_PREFIX + "Sellbird stopped in the middle of sending it; check "
    "your Sent folder before emailing them again"
)
# A claimed email still not finished after this long was cut off mid-send (a
# send itself takes seconds, and a whole cycle is stopped after 10 minutes).
# Long enough never to catch another sender's email in flight.
STALE_SENDING_AFTER = timedelta(minutes=15)


def _new_id() -> str:
    return uuid.uuid4().hex[:12]


def _utcnow() -> datetime:
    """Naive UTC now (matches how timestamps are stored in the DB)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _norm(value: str | None) -> str:
    """Normalize an identity key (email/domain) for dedup: strip + lowercase."""
    return (value or "").strip().lower()


# ── Schema migrations ─────────────────────────────────────────────────
# Each entry is an idempotent SQL script. The index into this list + 1 is
# the schema version stored in PRAGMA user_version. Never edit or reorder
# released migrations — append new ones.

MIGRATIONS: list[str] = [
    # ── v1: base schema (idempotent, so pre-migration DBs adopt cleanly) ──
    """
    CREATE TABLE IF NOT EXISTS companies (
        id TEXT PRIMARY KEY,
        name TEXT DEFAULT '',
        domain TEXT DEFAULT '',
        website TEXT DEFAULT '',
        description TEXT DEFAULT '',
        industry TEXT DEFAULT '',
        company_size TEXT DEFAULT '',
        location TEXT DEFAULT '',
        source TEXT DEFAULT '',
        source_url TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS prospects (
        id TEXT PRIMARY KEY,
        company_id TEXT DEFAULT '' REFERENCES companies(id),
        first_name TEXT DEFAULT '',
        last_name TEXT DEFAULT '',
        email TEXT DEFAULT '',
        email_verified INTEGER DEFAULT 0,
        phone TEXT DEFAULT '',
        phone_verified INTEGER DEFAULT 0,
        linkedin_url TEXT DEFAULT '',
        title TEXT DEFAULT '',
        seniority TEXT DEFAULT '',
        department TEXT DEFAULT '',
        source TEXT DEFAULT '',
        source_url TEXT DEFAULT '',
        status TEXT DEFAULT 'new',
        score INTEGER DEFAULT 0,
        personalization_notes TEXT DEFAULT '',
        company TEXT DEFAULT '',
        industry TEXT DEFAULT '',
        company_size TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS campaigns (
        id TEXT PRIMARY KEY,
        name TEXT DEFAULT '',
        channel TEXT DEFAULT 'email',
        instantly_campaign_id TEXT DEFAULT '',
        sequence_json TEXT DEFAULT '[]',
        prospect_ids_json TEXT DEFAULT '[]',
        status TEXT DEFAULT 'draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        prospect_id TEXT REFERENCES prospects(id),
        campaign_id TEXT DEFAULT '',
        channel TEXT DEFAULT 'email',
        thread_json TEXT DEFAULT '[]',
        intent TEXT DEFAULT '',
        stage TEXT DEFAULT 'initial_outreach',
        status TEXT DEFAULT 'open',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS feedback (
        id TEXT PRIMARY KEY,
        entity_type TEXT DEFAULT '',
        entity_id TEXT DEFAULT '',
        comment TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS actions (
        id TEXT PRIMARY KEY,
        action_type TEXT,
        agent TEXT,
        details_json TEXT DEFAULT '{}',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS usage_log (
        id TEXT PRIMARY KEY,
        date TEXT UNIQUE,
        claude_calls INTEGER DEFAULT 0,
        usage_percent REAL DEFAULT 0.0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS processed_replies (
        reply_id TEXT PRIMARY KEY,
        processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_companies_domain ON companies(domain);
    CREATE INDEX IF NOT EXISTS idx_prospects_company_id ON prospects(company_id);
    CREATE INDEX IF NOT EXISTS idx_prospects_status ON prospects(status);
    CREATE INDEX IF NOT EXISTS idx_prospects_email ON prospects(email);
    CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status);
    CREATE INDEX IF NOT EXISTS idx_conversations_status ON conversations(status);
    CREATE INDEX IF NOT EXISTS idx_feedback_entity ON feedback(entity_type, entity_id);
    CREATE INDEX IF NOT EXISTS idx_usage_date ON usage_log(date);
    """,
    # ── v2: normalize identity keys, dedup, uniqueness, hot-path indexes ──
    """
    -- Normalize emails/domains so uniqueness is case-insensitive going forward.
    UPDATE prospects SET email = LOWER(TRIM(email)) WHERE email != LOWER(TRIM(email));
    UPDATE companies SET domain = LOWER(TRIM(domain)) WHERE domain != LOWER(TRIM(domain));

    -- Dedup existing rows (keep the earliest) so unique indexes can be built.
    DELETE FROM prospects WHERE email != '' AND rowid NOT IN (
        SELECT MIN(rowid) FROM prospects WHERE email != '' GROUP BY email
    );
    DELETE FROM prospects WHERE linkedin_url != '' AND rowid NOT IN (
        SELECT MIN(rowid) FROM prospects WHERE linkedin_url != '' GROUP BY linkedin_url
    );
    DELETE FROM companies WHERE domain != '' AND rowid NOT IN (
        SELECT MIN(rowid) FROM companies WHERE domain != '' GROUP BY domain
    );

    -- Enforce uniqueness at the DB level (partial: blank values allowed).
    CREATE UNIQUE INDEX IF NOT EXISTS uq_prospects_email
        ON prospects(email) WHERE email != '';
    CREATE UNIQUE INDEX IF NOT EXISTS uq_prospects_linkedin
        ON prospects(linkedin_url) WHERE linkedin_url != '';
    CREATE UNIQUE INDEX IF NOT EXISTS uq_companies_domain
        ON companies(domain) WHERE domain != '';

    -- Hot-path indexes: campaign stats subqueries, reply handling, dedup checks.
    CREATE INDEX IF NOT EXISTS idx_conversations_campaign_id ON conversations(campaign_id);
    CREATE INDEX IF NOT EXISTS idx_conversations_prospect_id ON conversations(prospect_id);
    CREATE INDEX IF NOT EXISTS idx_conversations_intent ON conversations(intent);
    CREATE INDEX IF NOT EXISTS idx_prospects_name_company
        ON prospects(LOWER(first_name), LOWER(last_name), LOWER(company));
    CREATE INDEX IF NOT EXISTS idx_prospects_status_updated ON prospects(status, updated_at);
    CREATE INDEX IF NOT EXISTS idx_actions_created_at ON actions(created_at);
    """,
    # ── v3: per-call usage accounting (tokens, cost, attribution) ──
    """
    CREATE TABLE IF NOT EXISTS usage_events (
        id TEXT PRIMARY KEY,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        agent TEXT DEFAULT '',
        task TEXT DEFAULT '',
        session_id TEXT DEFAULT '',
        request_key TEXT DEFAULT '',
        model TEXT DEFAULT '',
        input_tokens INTEGER DEFAULT 0,
        output_tokens INTEGER DEFAULT 0,
        cache_read_tokens INTEGER DEFAULT 0,
        cache_creation_tokens INTEGER DEFAULT 0,
        cost_usd REAL DEFAULT 0.0,
        duration_ms INTEGER DEFAULT 0,
        num_turns INTEGER DEFAULT 0,
        is_error INTEGER DEFAULT 0,
        source TEXT DEFAULT 'result_json'
    );

    CREATE INDEX IF NOT EXISTS idx_usage_events_created ON usage_events(created_at);
    CREATE INDEX IF NOT EXISTS idx_usage_events_agent ON usage_events(agent);
    CREATE INDEX IF NOT EXISTS idx_usage_events_session ON usage_events(session_id);
    -- Transcript-backfilled rows carry a request_key; uniqueness makes
    -- reconciliation idempotent (INSERT OR IGNORE).
    CREATE UNIQUE INDEX IF NOT EXISTS uq_usage_events_request
        ON usage_events(request_key) WHERE request_key != '';
    """,
    # ── v4: honest email statuses + per-domain pattern cache ──
    """
    -- verified: a provider confirmed the mailbox exists
    -- risky:    catch-all / accept-all domain — sendable only in low volume
    -- guess:    pattern guess, never verified — never auto-sent
    -- invalid:  provider said undeliverable
    ALTER TABLE prospects ADD COLUMN email_status TEXT DEFAULT '';

    -- Backfill: the old email_verified flag over-reported (pattern guesses
    -- at any MX-bearing domain were marked verified), so every existing
    -- address is downgraded to an honest 'guess' and must re-verify.
    UPDATE prospects SET email_status = 'guess', email_verified = 0
        WHERE email != '';

    CREATE TABLE IF NOT EXISTS email_patterns (
        domain TEXT PRIMARY KEY,
        pattern TEXT DEFAULT '',
        source TEXT DEFAULT '',
        confidence REAL DEFAULT 0.0,
        mx_type TEXT DEFAULT '',
        is_catch_all INTEGER DEFAULT -1,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """,
    # ── v5: buying signals on companies (tech stack, hiring, etc.) ──
    """
    ALTER TABLE companies ADD COLUMN tech_stack_json TEXT DEFAULT '[]';
    ALTER TABLE companies ADD COLUMN signals_json TEXT DEFAULT '[]';
    """,
    # ── v6: outbox (approval ladder + native sending) and settings KV ──
    """
    -- Every outgoing email becomes an outbox row first. Status ladder:
    --   pending_review -> approved -> sent
    --   (or rejected / cancelled / failed)
    -- The unique index on (campaign_id, prospect_id, step) is the
    -- double-send guard: retries and re-stages physically cannot
    -- duplicate a send.
    CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY,
        campaign_id TEXT DEFAULT '',
        prospect_id TEXT DEFAULT '',
        conversation_id TEXT DEFAULT '',
        step INTEGER DEFAULT 1,
        kind TEXT DEFAULT 'sequence',
        to_email TEXT DEFAULT '',
        subject TEXT DEFAULT '',
        body TEXT DEFAULT '',
        status TEXT DEFAULT 'pending_review',
        send_at TIMESTAMP,
        sent_at TIMESTAMP,
        provider TEXT DEFAULT '',
        message_id TEXT DEFAULT '',
        thread_ref TEXT DEFAULT '',
        in_reply_to TEXT DEFAULT '',
        error TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE UNIQUE INDEX IF NOT EXISTS uq_outbox_campaign_step
        ON outbox(campaign_id, prospect_id, step)
        WHERE campaign_id != '' AND kind = 'sequence';
    CREATE INDEX IF NOT EXISTS idx_outbox_status_send_at ON outbox(status, send_at);
    CREATE INDEX IF NOT EXISTS idx_outbox_prospect ON outbox(prospect_id);

    -- Simple key/value store for operational flags (kill switch, counters).
    CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT DEFAULT '',
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """,
    # ── v7: observation model — every fact is a row, never a column ──
    """
    -- The governed vocabulary. A collector may only emit a code that exists
    -- here (enforced by the observations FK), so a typo fails loudly instead
    -- of quietly inventing a junk signal. `status` is the user-confirmation
    -- gate: Sellbird PROPOSES signals, the user confirms which ones to
    -- prospect against, and only confirmed signals get collected.
    CREATE TABLE IF NOT EXISTS signal_codes (
        code TEXT PRIMARY KEY,
        label TEXT DEFAULT '',
        description TEXT DEFAULT '',
        category TEXT DEFAULT '',
        value_type TEXT DEFAULT 'text',
        collector TEXT DEFAULT '',
        cost_note TEXT DEFAULT '',
        status TEXT DEFAULT 'proposed',
        confidence_floor REAL DEFAULT 0.0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    -- One row per fact. Confidence and provenance travel WITH the fact, and
    -- re-observing the same signal over time is a free time series.
    CREATE TABLE IF NOT EXISTS observations (
        id TEXT PRIMARY KEY,
        company_id TEXT DEFAULT '',
        prospect_id TEXT DEFAULT '',
        signal_code TEXT NOT NULL,
        collector TEXT DEFAULT '',
        value_num REAL,
        value_text TEXT DEFAULT '',
        confidence REAL DEFAULT 1.0,
        evidence_url TEXT DEFAULT '',
        observed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        run_id TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_obs_company ON observations(company_id);
    CREATE INDEX IF NOT EXISTS idx_obs_signal ON observations(signal_code);
    CREATE INDEX IF NOT EXISTS idx_obs_company_signal
        ON observations(company_id, signal_code, observed_at);
    CREATE INDEX IF NOT EXISTS idx_obs_run ON observations(run_id);

    -- The governed-vocabulary guarantee. A trigger (not a foreign key) so it
    -- holds regardless of the per-connection foreign_keys pragma, and applies
    -- only here: the legacy tables default several id columns to '' and would
    -- break under blanket FK enforcement.
    CREATE TRIGGER IF NOT EXISTS trg_observations_signal_known
    BEFORE INSERT ON observations
    FOR EACH ROW
    WHEN NEW.signal_code NOT IN (SELECT code FROM signal_codes)
    BEGIN
        SELECT RAISE(ABORT, 'unknown signal_code: not in signal_codes vocabulary');
    END;

    -- A log of what ran, when, how much it produced and cost. Purely a
    -- record: spend is capped inside the collector, never here.
    CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        stage TEXT DEFAULT '',
        status TEXT DEFAULT 'running',
        provider TEXT DEFAULT '',
        records INTEGER DEFAULT 0,
        cost_usd REAL DEFAULT 0.0,
        params_json TEXT DEFAULT '{}',
        error TEXT DEFAULT '',
        started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        ended_at TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_runs_stage_started ON runs(stage, started_at);
    """,
    # ── v8: discovery — entity resolution for businesses without a website ──
    """
    -- The best prospect for anyone selling websites is a business that has
    -- none, so `domain` cannot be the only identity key. `external_id` holds
    -- the provider's stable id ("dataforseo:ChIJ...", "osm:node/123") and is
    -- what dedups a re-run for those records.
    ALTER TABLE companies ADD COLUMN external_id TEXT DEFAULT '';
    ALTER TABLE companies ADD COLUMN phone TEXT DEFAULT '';

    CREATE UNIQUE INDEX IF NOT EXISTS uq_companies_external
        ON companies(external_id) WHERE external_id != '';
    """,

    # ── v9: track prospect-backfill attempts on known companies ──
    """
    -- Without this, a company that gets scraped for contacts and comes up
    -- empty (no team page, site blocked, etc.) is indistinguishable from one
    -- never attempted, so the backfill pass would retry the same handful of
    -- companies forever instead of rotating through the rest.
    ALTER TABLE companies ADD COLUMN prospects_checked_at TIMESTAMP DEFAULT NULL;
    """,

    # ── v10: same fix, for the profile collector ──
    """
    -- The profile collector only ever wrote an observation on a SUCCESSFUL
    -- fetch; an unreachable site produced zero rows despite the code's own
    -- comment claiming "a failure IS an observation." Staleness was judged
    -- purely from observations, so an unreachable company never looked
    -- checked and the same handful got retried every cycle forever.
    -- Backfill from existing observations so already-profiled companies
    -- aren't treated as unchecked just because this column is new.
    ALTER TABLE companies ADD COLUMN profile_checked_at TIMESTAMP DEFAULT NULL;

    UPDATE companies SET profile_checked_at = (
        SELECT MAX(observed_at) FROM observations
        WHERE observations.company_id = companies.id
          AND observations.collector = 'profile'
    ) WHERE id IN (
        SELECT DISTINCT company_id FROM observations WHERE collector = 'profile'
    );
    """,
    # ── v11: which subscription each call ran on (claude | codex) ──
    """
    -- Every row before this migration was a Claude call.
    ALTER TABLE usage_events ADD COLUMN provider TEXT DEFAULT 'claude';
    CREATE INDEX IF NOT EXISTS idx_usage_events_provider ON usage_events(provider);

    -- claude_calls keeps meaning Claude calls; Codex calls count separately
    -- so one subscription's budget never consumes the other's.
    ALTER TABLE usage_log ADD COLUMN codex_calls INTEGER DEFAULT 0;
    """,
    # ── v12: look actions up by type (opt-out history, undone opt-outs) ──
    """
    CREATE INDEX IF NOT EXISTS idx_actions_type_created ON actions(action_type, created_at);
    """,
    # ── v13: who approved an outbox row ('earlier': approved before this was
    # recorded; NOWEL RH : seul un humain nommé approuve, voir gate.NOT_A_HUMAN) ──
    """
    ALTER TABLE outbox ADD COLUMN approved_by TEXT DEFAULT '';
    UPDATE outbox SET approved_by = 'earlier' WHERE status IN ('approved', 'sending');
    """,
    # ── v14: each recipient's time zone, for the send window ──
    """
    -- An IANA name such as 'Europe/Oslo', worked out once from what Sellbird
    -- knows about the recipient. Empty until then.
    ALTER TABLE prospects ADD COLUMN timezone TEXT DEFAULT '';
    """,
    # ── v15: suppressions ──
    # Addresses and whole domains that are never emailed, whoever asks:
    # opt-outs, bounces, complaints, and what the user (or their agent)
    # adds. A suppressed domain covers its subdomains. Only the user removes
    # one. compliance.do_not_contact in sellbird.yaml is the hand-kept list;
    # this is the one Sellbird keeps itself.
    """
    CREATE TABLE IF NOT EXISTS suppressions (id TEXT PRIMARY KEY, kind TEXT NOT NULL,
      value TEXT NOT NULL, reason TEXT DEFAULT 'manual', source TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_suppressions_kind_value ON suppressions(kind, value);
    """,
    # ── v16: several sending inboxes ──
    # Inboxes the user already owns, besides the main mailbox (channels.email
    # .provider). The main mailbox is never a row: an outbox row or
    # conversation with mailbox_id '' is the main mailbox's, so an install
    # with one inbox is unchanged. Sign-ins and passwords live in the system
    # keychain; credential_ref names the entry and settings_json keeps only
    # public server settings. A campaign with rows in campaign_mailboxes
    # sends from those inboxes only ('' = the main mailbox).
    """
    CREATE TABLE IF NOT EXISTS mailboxes (id TEXT PRIMARY KEY, address TEXT NOT NULL UNIQUE,
      display_name TEXT DEFAULT '', provider TEXT NOT NULL, connection TEXT NOT NULL,
      state TEXT DEFAULT 'active', paused_reason TEXT DEFAULT '', cap_override INTEGER,
      credential_ref TEXT DEFAULT '', settings_json TEXT DEFAULT '{}',
      warmup_started_at TIMESTAMP, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS campaign_mailboxes (campaign_id TEXT NOT NULL,
      mailbox_id TEXT NOT NULL, PRIMARY KEY (campaign_id, mailbox_id));
    ALTER TABLE outbox ADD COLUMN mailbox_id TEXT DEFAULT '';
    ALTER TABLE conversations ADD COLUMN mailbox_id TEXT DEFAULT '';
    CREATE INDEX IF NOT EXISTS idx_outbox_mailbox_sent ON outbox(mailbox_id, status, sent_at);
    """,
    # ── v17: where each person stands, and where they came from ──
    # stage is one of sellbird.deals.STAGES and lead_source one of its
    # SOURCES. Every stage change is kept in stage_events, with who made it.
    # A meeting is a row of its own: the time is optional, because a booking
    # made on your own calendar link may only be known as "they booked".
    """
    ALTER TABLE prospects ADD COLUMN stage TEXT DEFAULT 'new';
    ALTER TABLE prospects ADD COLUMN stage_changed_at TIMESTAMP;
    ALTER TABLE prospects ADD COLUMN lead_source TEXT DEFAULT 'cold_email';
    UPDATE prospects SET stage = 'talking' WHERE status IN ('replied', 'interested', 'accepted_offer');
    UPDATE prospects SET stage = 'meeting_booked' WHERE status = 'meeting';
    UPDATE prospects SET stage = 'lost' WHERE status IN ('not_interested', 'opted_out', 'lost', 'bounced');
    CREATE INDEX IF NOT EXISTS idx_prospects_stage ON prospects(stage);
    CREATE TABLE IF NOT EXISTS stage_events (id TEXT PRIMARY KEY, prospect_id TEXT NOT NULL,
      from_stage TEXT DEFAULT '', to_stage TEXT NOT NULL, changed_by TEXT DEFAULT 'sellbird',
      reason TEXT DEFAULT '', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_stage_events_prospect ON stage_events(prospect_id, created_at);
    CREATE TABLE IF NOT EXISTS meetings (id TEXT PRIMARY KEY, prospect_id TEXT NOT NULL,
      starts_at TIMESTAMP, note TEXT DEFAULT '', recorded_by TEXT DEFAULT 'you',
      status TEXT DEFAULT 'booked', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_meetings_prospect ON meetings(prospect_id);
    """,
    # ── v18: events other tools can listen to (sellbird.events) ──
    # An event is written in the same transaction as the change it describes.
    # event_deliveries tracks each endpoint's copy: delivered, retrying or failed.
    """
    CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, type TEXT NOT NULL,
      payload_json TEXT DEFAULT '{}', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at);
    CREATE TABLE IF NOT EXISTS event_deliveries (event_id TEXT NOT NULL, endpoint TEXT NOT NULL,
      status TEXT DEFAULT 'retrying', attempts INTEGER DEFAULT 0, response_status INTEGER DEFAULT 0,
      error TEXT DEFAULT '', next_attempt_at TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (event_id, endpoint));
    """,
    # ── v19: consent for calls and texts, and texts themselves ──
    # consents is a record, never edited: a later no is a new row, and the
    # newest row for a phone and channel is the answer (sellbird.consent).
    # phone_blocks is the do-not-contact list for numbers. texts holds every
    # text in and out; an outbound one waits as pending_review until a
    # person approves it.
    """
    CREATE TABLE IF NOT EXISTS consents (id TEXT PRIMARY KEY, prospect_id TEXT DEFAULT '',
      phone TEXT NOT NULL, channel TEXT NOT NULL, status TEXT NOT NULL, source TEXT DEFAULT '',
      evidence TEXT DEFAULT '', recorded_by TEXT DEFAULT 'you',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_consents_phone ON consents(phone, channel, created_at);
    CREATE TABLE IF NOT EXISTS phone_blocks (phone TEXT PRIMARY KEY, reason TEXT DEFAULT 'manual',
      source TEXT DEFAULT '', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS texts (id TEXT PRIMARY KEY, prospect_id TEXT DEFAULT '',
      phone TEXT NOT NULL, direction TEXT NOT NULL, body TEXT DEFAULT '',
      status TEXT DEFAULT 'pending_review', error TEXT DEFAULT '', provider_sid TEXT DEFAULT '',
      drafted_by TEXT DEFAULT '', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, sent_at TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_texts_status ON texts(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_texts_phone ON texts(phone, created_at);
    """,
    # ── v20: the deal on a person, and what the agent did ──
    # A deal is three plain fields on the person, so the People list and the
    # person's page read them with no join. agent_requests is a record of
    # every call made with the agent's token: what it asked for and whether
    # it was let through. It holds no request body.
    """
    ALTER TABLE prospects ADD COLUMN deal_value INTEGER DEFAULT 0;
    ALTER TABLE prospects ADD COLUMN next_step TEXT DEFAULT '';
    ALTER TABLE prospects ADD COLUMN deal_notes TEXT DEFAULT '';
    CREATE TABLE IF NOT EXISTS agent_requests (id INTEGER PRIMARY KEY AUTOINCREMENT,
      method TEXT NOT NULL, path TEXT NOT NULL, status INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_agent_requests_time ON agent_requests(created_at);
    """,
    # ── v21: leads that came to you ──
    # One row each time someone reaches out: a form they filled in, or a lead
    # your agent or you added. The person is a prospect like any other; this
    # is the record of what they sent, kept as they typed it. dedup_key is
    # the notification email's id, so one email makes one lead.
    """
    CREATE TABLE IF NOT EXISTS leads (id TEXT PRIMARY KEY, prospect_id TEXT DEFAULT '',
      source TEXT DEFAULT 'form', via TEXT DEFAULT '', form_name TEXT DEFAULT '',
      email TEXT DEFAULT '', phone TEXT DEFAULT '', name TEXT DEFAULT '',
      message TEXT DEFAULT '', fields_json TEXT DEFAULT '{}', status TEXT DEFAULT 'new',
      note TEXT DEFAULT '', outbox_id TEXT DEFAULT '', conversation_id TEXT DEFAULT '',
      mailbox_id TEXT DEFAULT '', draft_tries INTEGER DEFAULT 0, dedup_key TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_leads_time ON leads(created_at);
    CREATE INDEX IF NOT EXISTS idx_leads_prospect ON leads(prospect_id);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_dedup ON leads(dedup_key) WHERE dedup_key != '';
    """,
    # ── v22: brand mentions ──
    # mention_watches is what to look for: your name, a competitor, or a
    # question buyers ask. One your agent proposes stays off until you turn
    # it on. mentions is what a check found, one row per address, with the
    # reply drafted for it (Sellbird never posts) and what you did about it.
    """
    CREATE TABLE IF NOT EXISTS mention_watches (id TEXT PRIMARY KEY, term TEXT NOT NULL,
      kind TEXT DEFAULT 'brand', active INTEGER DEFAULT 1, added_by TEXT DEFAULT 'you',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_mention_watches_term ON mention_watches(term COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS mentions (id TEXT PRIMARY KEY, watch_id TEXT DEFAULT '',
      term TEXT DEFAULT '', watch_kind TEXT DEFAULT 'brand', source TEXT NOT NULL, url TEXT NOT NULL,
      title TEXT DEFAULT '', body TEXT DEFAULT '', author TEXT DEFAULT '', posted_at TEXT DEFAULT '',
      hint TEXT DEFAULT '', kind TEXT DEFAULT '', status TEXT DEFAULT 'new', reply TEXT DEFAULT '',
      reply_by TEXT DEFAULT '', note TEXT DEFAULT '', prospect_id TEXT DEFAULT '',
      found_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_mentions_url ON mentions(url);
    CREATE INDEX IF NOT EXISTS idx_mentions_status ON mentions(status, found_at);
    """,
    # ── v23: social playbooks and post drafts ──
    # A playbook is a markdown file; social_playbooks only remembers which
    # ones you switched on. social_posts holds every drafted post. One waits
    # as pending_review until you approve it; Sellbird posts nothing itself.
    """
    CREATE TABLE IF NOT EXISTS social_playbooks (key TEXT PRIMARY KEY, active INTEGER DEFAULT 0,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS social_posts (id TEXT PRIMARY KEY, playbook TEXT DEFAULT '',
      platform TEXT NOT NULL, body TEXT NOT NULL, media_note TEXT DEFAULT '',
      status TEXT DEFAULT 'pending_review', drafted_by TEXT DEFAULT 'you', posted_url TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, approved_at TIMESTAMP, posted_at TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_social_posts_status ON social_posts(status, created_at);
    """,
    # ── v24 (NOWEL RH) : mêmes noms de tables que le schéma Postgres (Supabase) ──
    # docs/decisions/2026-12-01-architecture-portage-postgres.md. Les colonnes gardent leurs
    # noms ; seules les tables prennent les noms français du schéma supabase/migrations/.
    """
    ALTER TABLE companies RENAME TO comptes;
    ALTER TABLE prospects RENAME TO personnes;
    ALTER TABLE campaigns RENAME TO campagnes;
    ALTER TABLE campaign_mailboxes RENAME TO campagnes_boites;
    ALTER TABLE mailboxes RENAME TO boites_envoi;
    ALTER TABLE suppressions RENAME TO oppositions;
    ALTER TABLE meetings RENAME TO rendez_vous;
    ALTER TABLE leads RENAME TO demandes_entrantes;
    ALTER TABLE feedback RENAME TO retours;
    ALTER TABLE runs RENAME TO executions;
    ALTER TABLE actions RENAME TO actions_moteur;
    ALTER TABLE usage_events RENAME TO consommation;
    ALTER TABLE usage_log RENAME TO consommation_jour;
    ALTER TABLE events RENAME TO evenements_sortants;
    ALTER TABLE event_deliveries RENAME TO livraisons_evenements;
    ALTER TABLE processed_replies RENAME TO reponses_traitees;
    """,
    # ── v25 (NOWEL RH) : date de l'accord sur chaque message (outbox.valide_le), comme dans
    # le schéma Postgres, où aucun message n'est approuvé ni envoyé sans accord daté. ──
    """
    ALTER TABLE outbox ADD COLUMN valide_le TIMESTAMP;
    UPDATE outbox SET valide_le = updated_at WHERE status IN ('approved', 'sending', 'sent');
    """,
    # ── v26 (NOWEL RH) : états techniques du moteur, même nom que dans Postgres ──
    # docs/decisions/2026-12-01-reglages-moteur.md
    """
    ALTER TABLE settings RENAME TO reglages_moteur;
    """,
    # ── v27 (NOWEL RH) : la boîte principale d'une campagne est notée NULL (au lieu de ''),
    # comme dans Postgres (supabase/migrations/0013), où la référence vide n'existe pas. ──
    """
    CREATE TABLE campagnes_boites_v27 (campaign_id TEXT NOT NULL, mailbox_id TEXT);
    INSERT INTO campagnes_boites_v27 (campaign_id, mailbox_id)
      SELECT campaign_id, NULLIF(mailbox_id, '') FROM campagnes_boites;
    DROP TABLE campagnes_boites;
    ALTER TABLE campagnes_boites_v27 RENAME TO campagnes_boites;
    CREATE UNIQUE INDEX IF NOT EXISTS campagnes_boites_uq
      ON campagnes_boites (campaign_id, COALESCE(mailbox_id, ''));
    """,
    # ── v28 (NOWEL RH, phase 4) : exclusion et convention collective d'un compte, comme
    # dans Postgres (supabase/migrations/0002), lues par la garde avant envoi. idcc est une
    # liste JSON ('[]' : aucune convention déclarée). ──
    """
    ALTER TABLE comptes ADD COLUMN exclusion TEXT;
    ALTER TABLE comptes ADD COLUMN idcc TEXT DEFAULT '[]';
    ALTER TABLE comptes ADD COLUMN idcc_certitude TEXT DEFAULT 'hypothese';
    """,
    # ── v29 (NOWEL RH, phase 5) : identité SIRENE d'un compte, certitude et extrait d'un fait,
    # comme dans Postgres (supabase/migrations/0002). ──
    """
    ALTER TABLE comptes ADD COLUMN siren TEXT;
    ALTER TABLE comptes ADD COLUMN siret_siege TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS comptes_siren_uq ON comptes(siren) WHERE siren IS NOT NULL;
    ALTER TABLE observations ADD COLUMN certitude TEXT DEFAULT 'probable';
    ALTER TABLE observations ADD COLUMN extrait TEXT DEFAULT '';
    """,
    # ── v30 (NOWEL RH, phase 7 resserrée) : alertes, comme dans Postgres (0004) ──
    """
    CREATE TABLE IF NOT EXISTS alertes (
      id TEXT PRIMARY KEY, niveau TEXT NOT NULL, motif TEXT NOT NULL, compte_id TEXT,
      personne_id TEXT, signal_id TEXT, echeance TIMESTAMP, resolue_par TEXT, resolue_le TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS alertes_ouvertes_idx ON alertes(niveau, created_at);
    """,
    # ── v31 (NOWEL RH, phase 6) : modèle relationnel, comme dans Postgres (0002) : rôle d'achat,
    # pouvoir, influence, engagement, certitude et statut des personnes ; état de la relation d'un
    # compte ; relations entre personnes ; opportunités. ──
    """
    ALTER TABLE personnes ADD COLUMN role_achat TEXT;
    ALTER TABLE personnes ADD COLUMN pouvoir INTEGER;
    ALTER TABLE personnes ADD COLUMN influence INTEGER;
    ALTER TABLE personnes ADD COLUMN engagement INTEGER;
    ALTER TABLE personnes ADD COLUMN principal BOOLEAN DEFAULT 0;
    ALTER TABLE personnes ADD COLUMN statut_poste TEXT DEFAULT 'en_poste';
    ALTER TABLE personnes ADD COLUMN certitude TEXT DEFAULT 'hypothese';
    ALTER TABLE comptes ADD COLUMN etat_relation TEXT DEFAULT 'active';
    ALTER TABLE comptes ADD COLUMN date_reveil DATE;
    CREATE TABLE IF NOT EXISTS relations (
      id TEXT PRIMARY KEY, personne_a TEXT NOT NULL, personne_b TEXT NOT NULL, type TEXT NOT NULL,
      certitude TEXT DEFAULT 'hypothese', source TEXT DEFAULT '', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (personne_a, personne_b, type));
    CREATE TABLE IF NOT EXISTS opportunites (
      id TEXT PRIMARY KEY, compte_id TEXT NOT NULL, offre TEXT DEFAULT 'diagnostic_paie_30min',
      maturite TEXT DEFAULT 'inconnue', force_relation TEXT DEFAULT 'aucun_contact',
      douleur TEXT DEFAULT '', declencheur TEXT DEFAULT '', circuit_decision TEXT DEFAULT '',
      cout_actuel TEXT DEFAULT '', echeance TEXT DEFAULT '', echeance_date DATE,
      nb_bulletins INTEGER, prix_mensuel REAL, transmise_le TIMESTAMP, etape TEXT,
      motif_sans_suite TEXT DEFAULT '', close_le TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS opportunites_compte_idx ON opportunites(compte_id, created_at);
    """,
    # ── v32 (NOWEL RH, phase 7) : rendez-vous transmis (objectif, dossier de transmission, résultat)
    # et playbooks versionnés, comme dans Postgres (0003, 0004). ──
    """
    ALTER TABLE rendez_vous ADD COLUMN opportunite_id TEXT;
    ALTER TABLE rendez_vous ADD COLUMN objectif TEXT DEFAULT '';
    ALTER TABLE rendez_vous ADD COLUMN dossier_transmission TEXT;
    ALTER TABLE rendez_vous ADD COLUMN dossier_genere_le TIMESTAMP;
    ALTER TABLE rendez_vous ADD COLUMN resultat TEXT;
    ALTER TABLE rendez_vous ADD COLUMN resultat_note TEXT DEFAULT '';
    ALTER TABLE rendez_vous ADD COLUMN resultat_le TIMESTAMP;
    CREATE TABLE IF NOT EXISTS playbooks (
      id TEXT PRIMARY KEY, idcc TEXT NOT NULL, role_cible TEXT DEFAULT 'dirigeant', version INTEGER NOT NULL,
      actif BOOLEAN DEFAULT 0, axes TEXT DEFAULT '[]', arguments TEXT DEFAULT '[]', problematiques TEXT DEFAULT '[]',
      questions TEXT DEFAULT '[]', instructions TEXT DEFAULT '', prompt TEXT DEFAULT '', modeles TEXT DEFAULT '[]',
      sequence TEXT DEFAULT '[]', propose_par TEXT DEFAULT 'florian', justification TEXT DEFAULT '',
      valide_par TEXT, valide_le TIMESTAMP, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (idcc, role_cible, version));
    """,
    # ── v33 (NOWEL RH) : dernière activité d'une personne (purge des inactifs), comme 0018 ──
    """
    ALTER TABLE personnes ADD COLUMN derniere_activite TIMESTAMP;
    """,
    # ── v34 (NOWEL RH) : file LinkedIn manuelle du jour, comme 0021 ──
    """
    CREATE TABLE IF NOT EXISTS file_linkedin (
      id TEXT PRIMARY KEY, jour TEXT NOT NULL, personne_id TEXT NOT NULL REFERENCES personnes(id) ON DELETE CASCADE,
      raison TEXT NOT NULL CHECK (trim(raison) <> ''), message TEXT NOT NULL DEFAULT '',
      fait BOOLEAN NOT NULL DEFAULT 0, fait_le TIMESTAMP, fait_par TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (jour, personne_id));
    """,
]

# The deal on a person (set_deal) and the agent's request log.
DEAL_VALUE_MAX = 1_000_000_000
DEAL_TEXT_MAX = 300
DEAL_NOTES_MAX = 4000
AGENT_LOG_KEEP = 5000

# NOWEL RH : Codex retiré (inventaire n° 3). La colonne usage_log.codex_calls
# reste dans la migration v11 (les migrations ne sont jamais modifiées).
BRAIN_PROVIDERS = ("claude",)
_USAGE_LOG_COLUMN = {"claude": "claude_calls"}

# When a company was last profiled: the newer of the explicit check stamp
# (set on every attempt, reachable or not) and its latest profile observation
# (written by any path, including ones that never stamp the column).
_LAST_PROFILED_JOIN = """LEFT JOIN (
                       SELECT company_id, MAX(observed_at) AS last_seen
                       FROM observations WHERE collector = 'profile'
                       GROUP BY company_id
                   ) p ON p.company_id = c.id"""
_LAST_PROFILED = (
    "(CASE WHEN p.last_seen IS NULL OR c.profile_checked_at > p.last_seen"
    " THEN c.profile_checked_at ELSE p.last_seen END)"
)

# Column whitelists for dynamic UPDATEs (prevents SQL injection via kwargs).
_CAMPAIGN_COLUMNS = frozenset({
    "name", "channel",
    "sequence_json", "prospect_ids_json", "status",
})
_CONVERSATION_COLUMNS = frozenset({
    "prospect_id", "campaign_id", "channel",
    "thread_json", "intent", "stage", "status", "mailbox_id",
})


class StateManager:
    def __init__(self, db_path: str | None = None):
        if not db_path and os.environ.get("NRH_BASE"):
            # NOWEL RH : base de production désignée par l'environnement (« pg:postgres » pour
            # Supabase, adresse du serveur dans NRH_PG_DSN). Voir docs/phases/mise-en-service.md.
            db_path = os.environ["NRH_BASE"]
        if not db_path:
            # A bare StateManager() inside a home uses that home's database,
            # never the process default (a server's other workspaces).
            from sellbird.workspace_home import _HOME
            home = _HOME.get()
            db_path = str(home.db_path) if home is not None else str(DB_PATH)
        self.db_path = db_path

    @asynccontextmanager
    async def _connect(self):
        """Open a connection with sane concurrency settings.

        `timeout` maps to SQLite's busy handler, so writers wait for locks
        (e.g. while the dashboard holds a read) instead of erroring. The
        locator may also name a registered storage backend (sellbird.storage).
        """
        async with storage.connect(self.db_path, timeout=BUSY_TIMEOUT_SECONDS) as db:
            yield db

    async def init_db(self):
        """Create/upgrade the schema. Safe to call on every startup."""
        if storage.manages_schema(self.db_path):
            # A backend that owns its schema is only checked, never migrated here.
            await storage.check_schema(self.db_path)
            return
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        async with self._connect() as db:
            # WAL is persistent in the DB file: readers (dashboard) never
            # block the writer (agent) and vice versa.
            await db.execute("PRAGMA journal_mode=WAL")
            await db.execute("PRAGMA synchronous=NORMAL")

            async with db.execute("PRAGMA user_version") as cursor:
                (version,) = await cursor.fetchone()

            for target, script in enumerate(MIGRATIONS, start=1):
                if version < target:
                    await db.executescript(script)
                    await db.execute(f"PRAGMA user_version = {target}")
                    await db.commit()

    # ── Companies ──

    @staticmethod
    def _company_from_row(row: aiosqlite.Row) -> Company:
        d = dict(row)
        for json_col, field in (("tech_stack_json", "tech_stack"), ("signals_json", "signals")):
            raw = d.pop(json_col, None)
            try:
                parsed = json.loads(raw) if raw else []
            except (json.JSONDecodeError, TypeError):
                parsed = []
            d[field] = parsed if isinstance(parsed, list) else []
        return Company(**d)

    async def add_company(self, company: Company) -> str:
        """Insert a company, or return the id of the one already recorded.

        Identity is the normalised domain when there is one, and the
        provider's ``external_id`` when there isn't — a business with no
        website still has to dedup across re-runs, and for anyone selling
        websites those are the best prospects on the list.
        """
        if not company.id:
            company.id = _new_id()
        company.domain = _norm(company.domain)
        async with self._connect() as db:
            cursor = await db.execute(
                """INSERT INTO comptes
                   (id, name, domain, website, description, industry,
                    company_size, location, phone, source, source_url,
                    external_id, notes, tech_stack_json, signals_json,
                    created_at, updated_at)
                   VALUES (?, ?, NULLIF(?, ''), ?, ?, ?, ?, ?, ?, ?, ?, NULLIF(?, ''), ?, ?, ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (
                    company.id, company.name, company.domain, company.website,
                    company.description, company.industry, company.company_size,
                    company.location, company.phone, company.source,
                    company.source_url, company.external_id, company.notes,
                    json.dumps(company.tech_stack), json.dumps(company.signals),
                    company.created_at.isoformat(),
                    company.updated_at.isoformat(),
                ),
            )
            await db.commit()
            if cursor.rowcount == 0:
                # Uniqueness conflict: hand back the existing record's id.
                for column, value in (("domain", company.domain),
                                      ("external_id", company.external_id)):
                    if not value:
                        continue
                    async with db.execute(
                        f"SELECT id FROM comptes WHERE {column} = ?", (value,)
                    ) as cur:
                        row = await cur.fetchone()
                        if row:
                            company.id = row[0]
                            break
        return company.id

    async def update_company_signals(
        self,
        company_id: str,
        tech_stack: list[str] | None = None,
        new_signals: list[dict] | None = None,
    ):
        """Merge freshly-detected tech + signals into a company record.

        Signals are appended with dedup on (type, detail) so re-scans
        don't multiply the same finding.
        """
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT tech_stack_json, signals_json FROM comptes WHERE id = ?",
                (company_id,),
            ) as cursor:
                row = await cursor.fetchone()
            if not row:
                return

            def _load(raw):
                try:
                    parsed = json.loads(raw) if raw else []
                except (json.JSONDecodeError, TypeError):
                    parsed = []
                return parsed if isinstance(parsed, list) else []

            tech = _load(row["tech_stack_json"])
            signals = _load(row["signals_json"])

            for t in tech_stack or []:
                if t not in tech:
                    tech.append(t)
            seen = {(s.get("type"), s.get("detail")) for s in signals if isinstance(s, dict)}
            for s in new_signals or []:
                if not isinstance(s, dict):
                    continue
                if (s.get("type"), s.get("detail")) in seen:
                    continue
                signals.append(s)
                seen.add((s.get("type"), s.get("detail")))

            await db.execute(
                "UPDATE comptes SET tech_stack_json = ?, signals_json = ?, "
                "updated_at = ? WHERE id = ?",
                (json.dumps(tech), json.dumps(signals),
                 _utcnow().isoformat(), company_id),
            )
            await db.commit()

    async def get_company(self, company_id: str) -> Company | None:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM comptes WHERE id = ?", (company_id,)
            ) as cursor:
                row = await cursor.fetchone()
                return self._company_from_row(row) if row else None

    async def get_company_by_domain(self, domain: str) -> Company | None:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM comptes WHERE domain = ?", (_norm(domain),)
            ) as cursor:
                row = await cursor.fetchone()
                return self._company_from_row(row) if row else None

    async def get_company_by_external_id(self, external_id: str) -> Company | None:
        """Look a company up by its provider-stable id.

        The identity path for businesses with no website — which is exactly
        the cohort worth the most to anyone selling one.
        """
        if not external_id:
            return None
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM comptes WHERE external_id = ?", (external_id,)
            ) as cursor:
                row = await cursor.fetchone()
                return self._company_from_row(row) if row else None

    async def get_contacts_for_company(self, company_id: str) -> list[Prospect]:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM personnes WHERE company_id = ? ORDER BY score DESC",
                (company_id,),
            ) as cursor:
                rows = await cursor.fetchall()
                return [self._prospect_from_row(r) for r in rows]

    async def company_exists(self, domain: str) -> bool:
        async with self._connect() as db:
            async with db.execute(
                "SELECT 1 FROM comptes WHERE domain = ?", (_norm(domain),)
            ) as cursor:
                return bool(await cursor.fetchone())

    # ── Prospects (Contacts) ──

    @staticmethod
    def _prospect_from_row(row: aiosqlite.Row) -> Prospect:
        d = dict(row)
        d["email_verified"] = bool(d.get("email_verified", 0))
        d["phone_verified"] = bool(d.get("phone_verified", 0))
        d["email_status"] = d.get("email_status") or ""
        d["timezone"] = d.get("timezone") or ""
        return Prospect(**d)

    async def add_prospect(self, prospect: Prospect, *, lead_source: str = "") -> str:
        """Insert a prospect. Duplicates (same email or LinkedIn URL) are not
        re-inserted; the existing record's id is returned instead.
        ``lead_source`` is where they came from when it isn't cold outreach
        (a form, a mention): stored and announced in the same write."""
        lead_source = deals.clean_source(lead_source) if lead_source else deals.DEFAULT_SOURCE
        if not prospect.id:
            prospect.id = _new_id()
        prospect.email = _norm(prospect.email)
        prospect.linkedin_url = (prospect.linkedin_url or "").strip()
        async with self._connect() as db:
            cursor = await db.execute(
                """INSERT INTO personnes
                   (id, company_id, first_name, last_name, email, email_verified,
                    email_status, phone, phone_verified, linkedin_url, title,
                    seniority, department, source, source_url, status, score,
                    personalization_notes, company, industry, company_size,
                    created_at, updated_at)
                   VALUES (?, NULLIF(?, ''), ?, ?, NULLIF(?, ''), ?, ?, ?, ?, NULLIF(?, ''), ?, ?, ?, ?, ?,
                           ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (
                    prospect.id, prospect.company_id,
                    prospect.first_name, prospect.last_name,
                    prospect.email, bool(prospect.email_verified),
                    prospect.email_status,
                    prospect.phone, bool(prospect.phone_verified),
                    prospect.linkedin_url, prospect.title,
                    prospect.seniority, prospect.department,
                    prospect.source, prospect.source_url,
                    prospect.status, prospect.score,
                    prospect.personalization_notes,
                    prospect.company, prospect.industry, prospect.company_size,
                    prospect.created_at.isoformat(),
                    prospect.updated_at.isoformat(),
                ),
            )
            if cursor.rowcount == 1:
                if lead_source != deals.DEFAULT_SOURCE:
                    await db.execute("UPDATE personnes SET lead_source = ? WHERE id = ?",
                                     (lead_source, prospect.id))
                await self._insert_event(db, "lead.created", {"person": {
                    "id": prospect.id, "email": prospect.email,
                    "name": " ".join(x for x in (prospect.first_name, prospect.last_name) if x),
                    "title": prospect.title, "company": prospect.company, "stage": "new",
                    "source": lead_source}, "found_via": prospect.source})
            await db.commit()
            if cursor.rowcount == 0:
                # Unique-constraint conflict: resolve to the existing record.
                for column, value in (
                    ("email", prospect.email),
                    ("linkedin_url", prospect.linkedin_url),
                    ("id", prospect.id),
                ):
                    if not value:
                        continue
                    async with db.execute(
                        f"SELECT id FROM personnes WHERE {column} = ?", (value,)
                    ) as cur:
                        row = await cur.fetchone()
                        if row:
                            prospect.id = row[0]
                            break
        return prospect.id

    async def get_prospect(self, prospect_id: str) -> Prospect | None:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM personnes WHERE id = ?", (prospect_id,)
            ) as cursor:
                row = await cursor.fetchone()
                return self._prospect_from_row(row) if row else None

    async def get_prospects_by_status(self, status: str) -> list[Prospect]:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM personnes WHERE status = ? ORDER BY created_at DESC",
                (status,),
            ) as cursor:
                rows = await cursor.fetchall()
                return [self._prospect_from_row(r) for r in rows]

    async def set_prospect_timezone(self, prospect_id: str, zone: str):
        """Remember a recipient's time zone. Leaves updated_at alone: it
        isn't a change anyone made to the prospect."""
        async with self._connect() as db:
            await db.execute(
                "UPDATE personnes SET timezone = ? WHERE id = ?", (zone, prospect_id)
            )
            await db.commit()

    async def update_prospect_status(self, prospect_id: str, status: str):
        # An opt-out is permanent: nothing Sellbird does later (a reply, a
        # send, a retry) may move someone off it and back into outreach.
        async with self._connect() as db:
            await db.execute(
                "UPDATE personnes SET status = ?, updated_at = ? "
                "WHERE id = ? AND status IS DISTINCT FROM 'opted_out' "
                # A booked meeting outlives a later reply: they stay booked.
                "AND NOT (status = 'meeting' AND ? IN ('new', 'queued', 'contacted', 'replied', 'interested'))",
                (status, _utcnow().isoformat(), prospect_id, status),
            )
            await db.commit()
        # A status that says where they stand moves their stage with it.
        implied = deals.STAGE_FOR_STATUS.get(status)
        if implied:
            await self.set_stage(prospect_id, implied, reason=f"status: {status}")

    # ── Consent, the do-not-contact list for numbers, and texts ──

    async def prospect_id_for_phone(self, phone: str) -> str:
        """The person this number belongs to, matched on its last ten digits."""
        tail = "".join(ch for ch in phone if ch.isdigit())[-10:]
        if len(tail) < 7:
            return ""
        async with self._connect() as db:
            async with db.execute("SELECT id, phone FROM personnes WHERE phone != ''") as cursor:
                for pid, stored in await cursor.fetchall():
                    if "".join(ch for ch in (stored or "") if ch.isdigit())[-10:] == tail:
                        return pid
        return ""

    # ── Leads that came to you (sellbird.leads) ──

    async def add_lead(self, *, prospect_id: str = "", source: str = "form", via: str = "",
                       form_name: str = "", email: str = "", phone: str = "", name: str = "",
                       message: str = "", fields: dict | None = None, status: str = "new",
                       note: str = "", mailbox_id: str = "", dedup_key: str = "") -> str | None:
        """Record one lead. None when this notification was already recorded."""
        lead_id = _new_id()
        async with self._connect() as db:
            cursor = await db.execute(
                "INSERT INTO demandes_entrantes (id, prospect_id, source, via, form_name, email, phone, "
                "name, message, fields_json, status, note, mailbox_id, dedup_key, created_at) "
                "VALUES (?, NULLIF(?, ''), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULLIF(?, ''), NULLIF(?, ''), ?) "
                "ON CONFLICT DO NOTHING",
                (lead_id, prospect_id or "", source, via, form_name, _norm(email), phone, name, message,
                 json.dumps(fields or {}), status, note, mailbox_id or "", dedup_key or "",
                 _utcnow().isoformat()))
            await db.commit()
            nouveau = cursor.rowcount == 1
        if nouveau:
            await self.toucher_activite(prospect_id)
            # NOWEL RH (phase 7 resserrée) : toute demande entrante crée une alerte immédiate.
            qui = (name or email or phone or "inconnu").strip()
            await self.creer_alerte("immediat", f"Demande entrante ({form_name or source}) : {qui}",
                                    personne_id=prospect_id)
        return lead_id if nouveau else None

    @staticmethod
    def _lead_from_row(row) -> dict:
        lead = dict(row)
        try:
            lead["fields"] = json.loads(lead.pop("fields_json", None) or "{}")
        except (TypeError, ValueError):
            lead["fields"] = {}
        return lead

    async def get_leads(self, limit: int = 100) -> list[dict]:
        """Leads, newest first, each with its person's name and stage and how
        its answer stands in the Outbox."""
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    "SELECT l.*, p.first_name, p.last_name, p.company, p.stage, "
                    "o.status AS answer_status, o.sent_at AS answer_sent_at, o.error AS answer_note "
                    "FROM demandes_entrantes l LEFT JOIN personnes p ON p.id = l.prospect_id "
                    "LEFT JOIN outbox o ON o.id = l.outbox_id "
                    "ORDER BY l.created_at DESC, l.rowid DESC LIMIT ?", (limit,)) as cursor:
                return [self._lead_from_row(r) for r in await cursor.fetchall()]

    async def get_lead(self, lead_id: str) -> dict | None:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute("SELECT * FROM demandes_entrantes WHERE id = ?", (lead_id,)) as cursor:
                row = await cursor.fetchone()
        return self._lead_from_row(row) if row else None

    async def update_lead(self, lead_id: str, **fields) -> None:
        allowed = {"status", "note", "outbox_id", "conversation_id", "draft_tries", "prospect_id"}
        cols = [k for k in fields if k in allowed]
        if not cols:
            return
        async with self._connect() as db:
            await db.execute(f"UPDATE demandes_entrantes SET {', '.join(c + ' = ?' for c in cols)} WHERE id = ?",
                             (*[fields[c] for c in cols], lead_id))
            await db.commit()

    async def leads_waiting_for_a_draft(self, max_tries: int, limit: int = 20) -> list[dict]:
        """New leads with a person and an address but no answer drafted yet, oldest first."""
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    "SELECT * FROM demandes_entrantes WHERE status = 'new' AND COALESCE(outbox_id, '') = '' AND COALESCE(prospect_id, '') != '' "
                    "AND COALESCE(email, '') != '' AND draft_tries < ? ORDER BY created_at, rowid LIMIT ?",
                    (max_tries, limit)) as cursor:
                return [self._lead_from_row(r) for r in await cursor.fetchall()]

    async def count_lead_answers_since(self, since_iso: str) -> int:
        async with self._connect() as db:
            async with db.execute(
                    "SELECT COUNT(*) FROM demandes_entrantes WHERE COALESCE(outbox_id, '') != '' AND created_at >= ?",
                    (since_iso,)) as cursor:
                return (await cursor.fetchone())[0]

    async def count_leads_needing_you(self) -> int:
        """Leads nobody has answered or set aside: no draft, or one Sellbird could not read."""
        async with self._connect() as db:
            async with db.execute(
                    "SELECT COUNT(*) FROM demandes_entrantes WHERE status IN ('new', 'unreadable') "
                    "AND COALESCE(outbox_id, '') = ''") as cursor:
                return (await cursor.fetchone())[0]

    # ── Brand mentions (sellbird.mentions) ──

    async def add_mention_watch(self, term: str, kind: str = "brand", *, active: bool = True,
                                added_by: str = "you") -> str | None:
        """Start watching a term. None when it is already watched."""
        watch_id = _new_id()
        async with self._connect() as db:
            cursor = await db.execute(
                "INSERT OR IGNORE INTO mention_watches (id, term, kind, active, added_by, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (watch_id, term, kind, int(active), added_by, _utcnow().isoformat()))
            await db.commit()
            return watch_id if cursor.rowcount == 1 else None

    async def get_mention_watches(self, active_only: bool = False) -> list[dict]:
        where = "WHERE w.active = 1" if active_only else ""
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    "SELECT w.*, (SELECT COUNT(*) FROM mentions m WHERE m.watch_id = w.id) AS found "
                    f"FROM mention_watches w {where} ORDER BY w.created_at, w.rowid") as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def set_mention_watch_active(self, watch_id: str, active: bool) -> bool:
        async with self._connect() as db:
            cursor = await db.execute("UPDATE mention_watches SET active = ? WHERE id = ?",
                                      (int(active), watch_id))
            await db.commit()
            return cursor.rowcount == 1

    async def remove_mention_watch(self, watch_id: str) -> bool:
        """Stop watching a term. What it already found stays."""
        async with self._connect() as db:
            cursor = await db.execute("DELETE FROM mention_watches WHERE id = ?", (watch_id,))
            await db.commit()
            return cursor.rowcount == 1

    async def add_mention(self, *, watch_id: str, term: str, watch_kind: str, source: str, url: str,
                          title: str = "", body: str = "", author: str = "", posted_at: str = "",
                          hint: str = "") -> str | None:
        """Record one mention. None when that address was already recorded."""
        mention_id = _new_id()
        async with self._connect() as db:
            cursor = await db.execute(
                "INSERT OR IGNORE INTO mentions (id, watch_id, term, watch_kind, source, url, title, body, "
                "author, posted_at, hint, found_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (mention_id, watch_id, term, watch_kind, source, url, title, body, author, posted_at, hint,
                 _utcnow().isoformat()))
            await db.commit()
            return mention_id if cursor.rowcount == 1 else None

    async def get_mentions(self, status: str | None = None, limit: int = 100) -> list[dict]:
        where, params = ("WHERE status = ?", [status]) if status else ("", [])
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    f"SELECT * FROM mentions {where} ORDER BY found_at DESC, rowid DESC LIMIT ?",
                    (*params, limit)) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def get_mention(self, mention_id: str) -> dict | None:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute("SELECT * FROM mentions WHERE id = ?", (mention_id,)) as cursor:
                row = await cursor.fetchone()
        return dict(row) if row else None

    async def update_mention(self, mention_id: str, **fields) -> bool:
        allowed = {"kind", "status", "reply", "reply_by", "note", "prospect_id"}
        cols = [k for k in fields if k in allowed]
        if not cols:
            return False
        async with self._connect() as db:
            cursor = await db.execute(
                f"UPDATE mentions SET {', '.join(c + ' = ?' for c in cols)} WHERE id = ?",
                (*[fields[c] for c in cols], mention_id))
            await db.commit()
            return cursor.rowcount == 1

    async def count_mentions(self, status: str = "new") -> int:
        async with self._connect() as db:
            async with db.execute("SELECT COUNT(*) FROM mentions WHERE status = ?", (status,)) as cursor:
                return (await cursor.fetchone())[0]

    # ── Social playbooks and post drafts (sellbird.social) ──

    async def active_social_playbooks(self) -> set[str]:
        async with self._connect() as db:
            async with db.execute("SELECT key FROM social_playbooks WHERE active = 1") as cursor:
                return {row[0] for row in await cursor.fetchall()}

    async def set_social_playbook(self, key: str, active: bool) -> None:
        async with self._connect() as db:
            await db.execute(
                "INSERT INTO social_playbooks (key, active, updated_at) VALUES (?, ?, ?) "
                "ON CONFLICT(key) DO UPDATE SET active = excluded.active, updated_at = excluded.updated_at",
                (key, int(active), _utcnow().isoformat()))
            await db.commit()

    async def add_social_post(self, *, playbook: str, platform: str, body: str, media_note: str = "",
                              drafted_by: str = "you") -> str:
        post_id = _new_id()
        async with self._connect() as db:
            await db.execute(
                "INSERT INTO social_posts (id, playbook, platform, body, media_note, drafted_by, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (post_id, playbook, platform, body, media_note, drafted_by, _utcnow().isoformat()))
            await db.commit()
        return post_id

    async def get_social_posts(self, status: str | None = None, limit: int = 100) -> list[dict]:
        where, params = ("WHERE status = ?", [status]) if status else ("", [])
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    f"SELECT * FROM social_posts {where} ORDER BY created_at DESC, rowid DESC LIMIT ?",
                    (*params, limit)) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def get_social_post(self, post_id: str) -> dict | None:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute("SELECT * FROM social_posts WHERE id = ?", (post_id,)) as cursor:
                row = await cursor.fetchone()
        return dict(row) if row else None

    async def move_social_post(self, post_id: str, new: str, *, only_from: tuple[str, ...],
                               **fields) -> bool:
        """Move one post between statuses, only when it is in one of
        ``only_from``, setting any of body, media_note, posted_url and the
        time stamps in the same write."""
        allowed = {"body", "media_note", "posted_url", "approved_at", "posted_at"}
        cols = [k for k in fields if k in allowed]
        marks = ",".join("?" * len(only_from))
        async with self._connect() as db:
            cursor = await db.execute(
                f"UPDATE social_posts SET status = ?{''.join(', ' + c + ' = ?' for c in cols)} "
                f"WHERE id = ? AND status IN ({marks})",
                (new, *[fields[c] for c in cols], post_id, *only_from))
            await db.commit()
            return cursor.rowcount == 1

    async def count_social_posts(self, status: str = "pending_review") -> int:
        async with self._connect() as db:
            async with db.execute("SELECT COUNT(*) FROM social_posts WHERE status = ?", (status,)) as cursor:
                return (await cursor.fetchone())[0]

    # ── Events (sellbird.events) ──

    @staticmethod
    async def _insert_event(db, event_type: str, data: dict) -> str:
        """Write one event on an open connection, inside the caller's transaction."""
        event_id = "evt_" + _new_id().replace("-", "")
        await db.execute("INSERT INTO evenements_sortants (id, type, payload_json, created_at) VALUES (?, ?, ?, ?)",
                         (event_id, event_type, json.dumps(data, default=str), _utcnow().isoformat()))
        return event_id

    async def record_event(self, event_type: str, data: dict) -> str:
        async with self._connect() as db:
            event_id = await self._insert_event(db, event_type, data)
            await db.commit()
        return event_id

    async def person_for_event(self, prospect_id: str) -> dict:
        """The person block every event carries."""
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    "SELECT id, first_name, last_name, email, title, company, stage, lead_source "
                    "FROM personnes WHERE id = ?", (prospect_id,)) as cursor:
                row = await cursor.fetchone()
        if row is None:
            return {"id": prospect_id}
        return {"id": row["id"], "email": row["email"],
                "name": " ".join(x for x in (row["first_name"], row["last_name"]) if x),
                "title": row["title"], "company": row["company"],
                "stage": deals.clean_stage(row["stage"]) or "new",
                "source": row["lead_source"] or deals.DEFAULT_SOURCE}

    async def get_events(self, limit: int = 50) -> list[dict]:
        """Recent events, newest first, each with its deliveries."""
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute("SELECT * FROM evenements_sortants ORDER BY created_at DESC, rowid DESC LIMIT ?",
                                  (limit,)) as cursor:
                events = [dict(r) for r in await cursor.fetchall()]
            if not events:
                return []
            marks = ",".join("?" * len(events))
            async with db.execute(
                    f"SELECT * FROM livraisons_evenements WHERE event_id IN ({marks})",
                    [e["id"] for e in events]) as cursor:
                deliveries = [dict(r) for r in await cursor.fetchall()]
        for e in events:
            try:
                e["data"] = json.loads(e.pop("payload_json") or "{}")
            except (TypeError, ValueError):
                e["data"] = {}
            e["deliveries"] = [d for d in deliveries if d["event_id"] == e["id"]]
        return events

    async def webhook_first_seen(self, endpoint: str) -> str:
        """When this endpoint was first configured (now, the first time it is asked)."""
        key = "webhook_seen:" + endpoint
        seen = await self.get_setting(key)
        if not seen:
            seen = _utcnow().isoformat()
            await self.set_setting(key, seen)
        return seen

    async def events_due_for(self, endpoint: str, *, since: str = "", limit: int = 50) -> list[dict]:
        """Events this endpoint has not had yet and is due to be sent, oldest first."""
        now = _utcnow()
        floor = max(since or "", (now - timedelta(hours=72)).isoformat())
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    "SELECT e.*, COALESCE(d.attempts, 0) AS attempts FROM evenements_sortants e "
                    "LEFT JOIN livraisons_evenements d ON d.event_id = e.id AND d.endpoint = ? "
                    "WHERE e.created_at >= ? AND (d.event_id IS NULL OR "
                    "  (d.status = 'retrying' AND (d.next_attempt_at IS NULL OR d.next_attempt_at <= ?))) "
                    "ORDER BY e.created_at, e.rowid LIMIT ?",
                    (endpoint, floor, now.isoformat(), limit)) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def record_delivery(self, event_id: str, endpoint: str, *, status: str, attempts: int,
                              response_status: int = 0, error: str = "",
                              next_attempt_at: str | None = None) -> None:
        async with self._connect() as db:
            await db.execute(
                "INSERT INTO livraisons_evenements (event_id, endpoint, status, attempts, response_status, "
                "error, next_attempt_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) "
                "ON CONFLICT(event_id, endpoint) DO UPDATE SET status = excluded.status, "
                "attempts = excluded.attempts, response_status = excluded.response_status, "
                "error = excluded.error, next_attempt_at = excluded.next_attempt_at, "
                "updated_at = excluded.updated_at",
                (event_id, endpoint, status, attempts, response_status, error[:200],
                 next_attempt_at, _utcnow().isoformat()))
            await db.commit()

    # ── Stages and meetings (sellbird.deals) ──

    async def set_stage(self, prospect_id: str, stage: str, *, by: str = "sellbird",
                        reason: str = "", manual: bool = False) -> dict | None:
        """Move one person to ``stage``. Returns the change, or None when
        nothing changed.

        Sellbird's own moves (``manual`` False) only go forward and never
        leave "won" or "lost"; a person, or their agent, may set any stage."""
        stage = deals.clean_stage(stage)
        if not stage:
            return None
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    "SELECT stage, email, first_name, last_name, company, lead_source "
                    "FROM personnes WHERE id = ?", (prospect_id,)) as cursor:
                row = await cursor.fetchone()
            if row is None:
                return None
            current = deals.clean_stage(row["stage"]) or "new"
            if current == stage:
                return None
            if not manual and not deals.automatic_move_allowed(current, stage):
                return None
            now = _utcnow().isoformat()
            await db.execute(
                "UPDATE personnes SET stage = ?, stage_changed_at = ?, updated_at = ? WHERE id = ?",
                (stage, now, now, prospect_id))
            await db.execute(
                "INSERT INTO stage_events (id, prospect_id, from_stage, to_stage, changed_by, reason) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (_new_id(), prospect_id, current, stage, by, reason[:300]))
            await db.execute(
                "INSERT INTO actions_moteur (id, action_type, agent, details_json) VALUES (?, ?, ?, ?)",
                (_new_id(), "stage_change", "user" if manual else "main", json.dumps({
                    "prospect_id": prospect_id, "prospect_email": row["email"],
                    "from": current, "to": stage, "by": by, "reason": reason[:300]})))
            await self._insert_event(db, "stage.changed", {
                "person": {"id": prospect_id, "email": row["email"],
                           "name": " ".join(x for x in (row["first_name"], row["last_name"]) if x),
                           "company": row["company"], "stage": stage,
                           "source": row["lead_source"] or deals.DEFAULT_SOURCE},
                "from": current, "to": stage, "by": by, "reason": reason[:300]})
            await db.commit()
        return {"prospect_id": prospect_id, "email": row["email"],
                "name": " ".join(x for x in (row["first_name"], row["last_name"]) if x),
                "company": row["company"], "source": row["lead_source"] or deals.DEFAULT_SOURCE,
                "from": current, "to": stage, "by": by, "reason": reason}

    async def get_stage_events(self, prospect_id: str, limit: int = 50) -> list[dict]:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    "SELECT * FROM stage_events WHERE prospect_id = ? "
                    "ORDER BY created_at DESC, rowid DESC LIMIT ?", (prospect_id, limit)) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def set_deal(self, prospect_id: str, *, value: int | None = None,
                       next_step: str | None = None, notes: str | None = None) -> dict | None:
        """Change the deal on a person: what it is worth (whole units of the
        owner's currency), the next step and a note. Only the fields given
        change. Returns the three as they now stand, or None for nobody."""
        sets, params = [], []
        if value is not None:
            sets.append("deal_value = ?")
            params.append(max(0, min(int(value), DEAL_VALUE_MAX)))
        if next_step is not None:
            sets.append("next_step = ?")
            params.append(str(next_step).strip()[:DEAL_TEXT_MAX])
        if notes is not None:
            sets.append("deal_notes = ?")
            params.append(str(notes).strip()[:DEAL_NOTES_MAX])
        async with self._connect() as db:
            if sets:
                await db.execute(f"UPDATE personnes SET {', '.join(sets)}, updated_at = ? WHERE id = ?",
                                 (*params, _utcnow().isoformat(), prospect_id))
                await db.commit()
            async with db.execute("SELECT deal_value, next_step, deal_notes FROM personnes WHERE id = ?",
                                  (prospect_id,)) as cursor:
                row = await cursor.fetchone()
        if row is None:
            return None
        return {"value": row[0] or 0, "next_step": row[1] or "", "notes": row[2] or ""}

    async def person_record(self, prospect_id: str) -> dict | None:
        """Everything about one person in one read: who they are, the deal,
        every email written to them, every reply, their texts, their consent
        records, each stage move and each booked meeting."""
        async with self._connect() as db:
            db.row_factory = storage.ligne

            async def rows(sql: str, params: tuple) -> list[dict]:
                async with db.execute(sql, params) as cursor:
                    return [dict(r) for r in await cursor.fetchall()]

            found = await rows("SELECT * FROM personnes WHERE id = ?", (prospect_id,))
            if not found:
                return None
            person = found[0]
            emails = await rows(
                "SELECT id, campaign_id, step, kind, subject, body, status, send_at, sent_at, created_at"
                " FROM outbox WHERE prospect_id = ? ORDER BY COALESCE(sent_at, send_at, created_at)",
                (prospect_id,))
            conversations = await rows(
                "SELECT id, campaign_id, thread_json, intent, stage, status, updated_at"
                " FROM conversations WHERE prospect_id = ? ORDER BY created_at", (prospect_id,))
            # NOWEL RH : SMS, consentements et numéros bloqués retirés (inventaire n° 35).
            stages = await rows(
                "SELECT * FROM stage_events WHERE prospect_id = ? ORDER BY created_at, rowid", (prospect_id,))
            meetings = await rows(
                "SELECT * FROM rendez_vous WHERE prospect_id = ? ORDER BY created_at", (prospect_id,))
        for c in conversations:
            try:
                thread = json.loads(c.pop("thread_json") or "[]")
            except ValueError:
                thread = []
            c["thread"] = thread if isinstance(thread, list) else []
        return {"person": person, "emails": emails, "conversations": conversations,
                "stage_events": stages, "meetings": meetings,
                "suppressed": await self.is_suppressed(person.get("email") or "") or ""}

    async def log_agent_request(self, method: str, path: str, status: int) -> None:
        """One line for a call made with the agent's token. The oldest lines
        go once there are more than AGENT_LOG_KEEP."""
        async with self._connect() as db:
            await db.execute("INSERT INTO agent_requests (method, path, status) VALUES (?, ?, ?)",
                             (str(method)[:8], str(path)[:200], int(status)))
            await db.execute(
                "DELETE FROM agent_requests WHERE id <= (SELECT MAX(id) FROM agent_requests) - ?",
                (AGENT_LOG_KEEP,))
            await db.commit()

    async def get_agent_requests(self, limit: int = 100) -> list[dict]:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    "SELECT method, path, status, created_at FROM agent_requests ORDER BY id DESC LIMIT ?",
                    (int(limit),)) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def set_lead_source(self, prospect_id: str, source: str) -> str:
        source = deals.clean_source(source)
        async with self._connect() as db:
            await db.execute("UPDATE personnes SET lead_source = ?, updated_at = ? WHERE id = ?",
                             (source, _utcnow().isoformat(), prospect_id))
            await db.commit()
        return source

    async def record_booking(self, prospect_id: str, *, starts_at: str | None = None,
                             note: str = "", by: str = "you") -> dict | None:
        """A meeting was booked with this person. Their follow-ups stop, and
        so do the sequence emails queued for colleagues at their company;
        they move to "meeting booked".

        Returns the meeting with how many queued emails were cancelled, or
        None when there is no such person or they have opted out (an opt-out
        is never overwritten)."""
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute("SELECT status FROM personnes WHERE id = ?",
                                  (prospect_id,)) as cursor:
                row = await cursor.fetchone()
        if row is None or row["status"] == "opted_out":
            return None
        meeting_id = _new_id()
        async with self._connect() as db:
            await db.execute(
                "INSERT INTO rendez_vous (id, prospect_id, starts_at, note, recorded_by) VALUES (?, ?, ?, ?, ?)",
                (meeting_id, prospect_id, starts_at or None, note[:500], by))
            await db.commit()
        cancelled = await self.cancel_pending_outbox_for_prospect(prospect_id, reason=MEETING_BOOKED)
        cancelled += await self.stop_company(prospect_id)
        async with self._connect() as db:
            await db.execute("UPDATE personnes SET status = 'meeting', updated_at = ? WHERE id = ?",
                             (_utcnow().isoformat(), prospect_id))
            await db.commit()
        change = await self.set_stage(prospect_id, "meeting_booked", by=by, reason="meeting booked",
                                      manual=by != "sellbird")
        await self.record_event("meeting.booked", {
            "person": await self.person_for_event(prospect_id),
            "meeting": {"id": meeting_id, "starts_at": starts_at or None, "note": note[:500]},
            "by": by, "emails_cancelled": cancelled})
        await self.log_action("meeting_booked", "user" if by != "sellbird" else "handler", {
            "prospect_id": prospect_id, "meeting_id": meeting_id, "starts_at": starts_at or "",
            "cancelled": cancelled, "by": by})
        return {"id": meeting_id, "prospect_id": prospect_id, "starts_at": starts_at or "",
                "note": note[:500], "by": by, "cancelled": cancelled, "stage_change": change}

    async def get_meetings(self, limit: int = 100) -> list[dict]:
        """Booked meetings, newest first, with who they are with."""
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    "SELECT m.*, p.first_name, p.last_name, p.email, p.title, p.company "
                    "FROM rendez_vous m JOIN personnes p ON p.id = m.prospect_id "
                    "WHERE m.status = 'booked' ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?",
                    (limit,)) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def count_by_stage_and_source(self) -> dict:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                    "SELECT COALESCE(NULLIF(stage, ''), 'new') AS stage, "
                    "COALESCE(NULLIF(lead_source, ''), 'cold_email') AS source, COUNT(*) AS n "
                    "FROM personnes GROUP BY 1, 2") as cursor:
                rows = await cursor.fetchall()
        stages = dict.fromkeys(deals.STAGES, 0)
        sources: dict[str, int] = {}
        for r in rows:
            stages[deals.clean_stage(r["stage"]) or "new"] += r["n"]
            sources[r["source"]] = sources.get(r["source"], 0) + r["n"]
        return {"stages": stages, "sources": sources}

    async def undo_opt_out(self, prospect_id: str, details: dict | None = None) -> bool:
        """A human's undo of an opt-out: the one way off 'opted_out'.

        They go to 'replied', not back into the sequence: Sellbird sends
        nothing new on its own (the sender never stages 'replied'), and what
        the opt-out cancelled stays cancelled. Sellbird's first reply to them
        after this waits for approval, like every email (REVIEW_NEXT_REPLY_KEY).
        The status, that flag, lifting their opt-out suppression and the
        opt_out_undone log entry are one write (a bounce or a suppression the
        user added stays). False, and nothing written, when they weren't
        opted out."""
        async with self._connect() as db:
            cursor = await db.execute(
                "UPDATE personnes SET status = 'replied', updated_at = ? "
                "WHERE id = ? AND status = 'opted_out'",
                (_utcnow().isoformat(), prospect_id),
            )
            if cursor.rowcount != 1:
                await db.rollback()
                return False
            async with db.execute("SELECT email FROM personnes WHERE id = ?",
                                  (prospect_id,)) as cur:
                row = await cur.fetchone()
            if row and row[0]:
                await db.execute(
                    "DELETE FROM oppositions WHERE kind = 'address' AND value = ? "
                    "AND reason = 'opted_out'", (self.suppression_key("address", row[0]),))
            await db.execute(
                """INSERT INTO reglages_moteur (key, value, updated_at)
                   VALUES (?, '1', CURRENT_TIMESTAMP)
                   ON CONFLICT(key) DO UPDATE SET
                       value = excluded.value, updated_at = CURRENT_TIMESTAMP""",
                (REVIEW_NEXT_REPLY_KEY + prospect_id,),
            )
            await db.execute(
                "INSERT INTO actions_moteur (id, action_type, agent, details_json) VALUES (?, ?, ?, ?)",
                (_new_id(), "opt_out_undone", "dashboard",
                 json.dumps({"prospect_id": prospect_id, **(details or {})})),
            )
            await db.commit()
        # A person decided they are back in the conversation.
        await self.set_stage(prospect_id, "talking", by="you", reason="opt-out undone", manual=True)
        return True

    async def opt_out_history(self, prospect_id: str) -> list[dict]:
        """Every opt-out and undo recorded for this person, oldest first."""
        async with self._connect() as db:
            async with db.execute(
                "SELECT action_type, details_json, created_at FROM actions_moteur "
                "WHERE action_type IN ('opt_out', 'opt_out_undone') "
                "AND json_valid(details_json) "
                "AND json_extract(details_json, '$.prospect_id') = ? "
                "ORDER BY created_at, rowid",
                (prospect_id,),
            ) as cursor:
                rows = await cursor.fetchall()
        return [{**json.loads(d), "action": a, "at": str(at or "")} for a, d, at in rows]

    async def queue_prospect_if_unsent(self, prospect_id: str) -> bool:
        """Mark a prospect 'queued' unless something moved them on meanwhile.

        Conditional, so a status set while a campaign was being staged (the
        user marking them sent by hand, a reply) is never overwritten.
        """
        async with self._connect() as db:
            cursor = await db.execute(
                "UPDATE personnes SET status = 'queued', updated_at = ? "
                "WHERE id = ? AND status IN ('new', 'queued')",
                (_utcnow().isoformat(), prospect_id),
            )
            await db.commit()
            return cursor.rowcount > 0

    async def get_prospect_by_email(self, email: str) -> Prospect | None:
        """Look up a prospect by email address (indexed, case-insensitive)."""
        email = _norm(email)
        if not email:
            return None
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM personnes WHERE email = ?", (email,)
            ) as cursor:
                row = await cursor.fetchone()
                return self._prospect_from_row(row) if row else None

    async def update_prospect_email(
        self, prospect_id: str, email: str, email_status: str
    ):
        """Set a prospect's email + honesty status (verified/risky/guess/invalid)."""
        async with self._connect() as db:
            await db.execute(
                """UPDATE personnes
                   SET email = NULLIF(?, ''), email_status = ?, email_verified = ?, updated_at = ?
                   WHERE id = ?""",
                (
                    _norm(email), email_status,
                    email_status == "verified",
                    _utcnow().isoformat(), prospect_id,
                ),
            )
            await db.commit()

    # ── Email pattern cache (per-domain) ──

    async def get_email_pattern(self, domain: str) -> dict | None:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM email_patterns WHERE domain = ?", (_norm(domain),)
            ) as cursor:
                row = await cursor.fetchone()
                return dict(row) if row else None

    async def save_email_pattern(
        self,
        domain: str,
        pattern: str = "",
        source: str = "",
        confidence: float = 0.0,
        mx_type: str = "",
        is_catch_all: int | None = None,
    ):
        """Upsert what we've learned about a domain's email conventions.

        Only overwrites the stored pattern when the new one has equal or
        higher confidence; mx_type/is_catch_all always refresh.
        """
        domain = _norm(domain)
        if not domain:
            return
        async with self._connect() as db:
            await db.execute(
                """INSERT INTO email_patterns
                       (domain, pattern, source, confidence, mx_type, is_catch_all, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                   ON CONFLICT(domain) DO UPDATE SET
                       pattern = CASE WHEN excluded.confidence >= email_patterns.confidence
                                       AND excluded.pattern != ''
                                      THEN excluded.pattern ELSE email_patterns.pattern END,
                       source = CASE WHEN excluded.confidence >= email_patterns.confidence
                                      AND excluded.pattern != ''
                                     THEN excluded.source ELSE email_patterns.source END,
                       confidence = CASE WHEN excluded.confidence > email_patterns.confidence
                                        THEN excluded.confidence ELSE email_patterns.confidence END,
                       mx_type = CASE WHEN excluded.mx_type != ''
                                      THEN excluded.mx_type ELSE email_patterns.mx_type END,
                       is_catch_all = CASE WHEN excluded.is_catch_all != -1
                                           THEN excluded.is_catch_all
                                           ELSE email_patterns.is_catch_all END,
                       updated_at = CURRENT_TIMESTAMP""",
                (
                    domain, pattern, source, float(confidence), mx_type,
                    -1 if is_catch_all is None else int(is_catch_all),
                ),
            )
            await db.commit()

    # ── Outbox (approval ladder + native sending) ──

    async def add_outbox_item(
        self,
        *,
        prospect_id: str,
        to_email: str,
        subject: str,
        body: str,
        send_at: str,
        status: str = "pending_review",
        campaign_id: str = "",
        conversation_id: str = "",
        step: int = 1,
        kind: str = "sequence",
        provider: str = "",
        thread_ref: str = "",
        in_reply_to: str = "",
        approved_by: str = "",
        mailbox_id: str = "",
    ) -> str | None:
        """Queue one outgoing email. Returns its id, or None when the
        (campaign, prospect, step) slot already exists — the double-send guard.
        ``mailbox_id`` is the inbox it leaves from ('' = the main mailbox).

        NOWEL RH (phase 4) : un message créé déjà approuvé (ou envoyé) doit nommer
        l'humain qui l'a approuvé ; l'accord est daté. Sinon : refus."""
        from sellbird.gate import NOT_A_HUMAN
        item_id = _new_id()
        accord = status in ("approved", "sending", "sent")
        if accord and (approved_by or "").strip() in NOT_A_HUMAN:
            raise ValueError("an approved email must name the human who approved it "
                             f"(approved_by={approved_by!r})")
        async with self._connect() as db:
            cursor = await db.execute(
                """INSERT INTO outbox
                   (id, campaign_id, prospect_id, conversation_id, step, kind,
                    to_email, subject, body, status, send_at, provider,
                    thread_ref, in_reply_to, mailbox_id, approved_by, valide_le, sent_at)
                   VALUES (?, NULLIF(?, ''), NULLIF(?, ''), NULLIF(?, ''), ?, ?, ?, ?, ?, ?, ?, ?,
                           ?, ?, NULLIF(?, ''), ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (
                    item_id, campaign_id, prospect_id, conversation_id,
                    int(step), kind, _norm(to_email), subject, body,
                    status, send_at, provider, thread_ref, in_reply_to, mailbox_id or "",
                    approved_by or "", _utcnow().isoformat() if accord else None,
                    # NOWEL RH : un message créé « envoyé » porte sa date d'envoi (schéma cible).
                    (send_at or _utcnow().isoformat()) if status == "sent" else None,
                ),
            )
            await db.commit()
            return item_id if cursor.rowcount > 0 else None

    async def get_outbox(
        self,
        status: str | None = None,
        due_before: str | None = None,
        limit: int = 200,
        exclude_kind: str | None = None,
        skip_unready_follow_ups: bool = False,
        kind: str | None = None,
        follow_ups_only: bool = False,
    ) -> list[dict]:
        """skip_unready_follow_ups: leave out sequence follow-ups whose
        previous step hasn't gone out yet, so they can't fill the page.
        kind: only that kind ("sequence" for cold email).
        follow_ups_only: only sequence emails after the first step."""
        where, params = [], []
        if kind:
            where.append("kind = ?")
            params.append(kind)
        if status:
            where.append("status = ?")
            params.append(status)
        if due_before:
            where.append("(send_at IS NULL OR send_at <= ?)")
            params.append(due_before)
        if exclude_kind:
            where.append("(kind IS NULL OR kind != ?)")
            params.append(exclude_kind)
        if follow_ups_only:
            where.append("o.kind = 'sequence' AND o.step > 1")
        if skip_unready_follow_ups:
            where.append(
                "NOT (o.kind = 'sequence' AND o.step > 1 AND EXISTS ("
                "SELECT 1 FROM outbox p WHERE p.prospect_id = o.prospect_id "
                "AND p.campaign_id = o.campaign_id AND p.kind = 'sequence' "
                "AND p.step = o.step - 1 "
                "AND p.status IN ('pending_review', 'approved', 'sending')))")
        sql = "SELECT * FROM outbox o"
        if where:
            sql += " WHERE " + " AND ".join(where)
        sql += " ORDER BY send_at ASC, created_at ASC LIMIT ?"
        params.append(int(limit))
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(sql, params) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def get_texts_for_prospect(self, prospect_id: str, limit: int = 50) -> list[str]:
        """Everything Sellbird wrote for this person, which a reply may quote
        back: their Outbox emails (a sent one with its footer, whatever it
        said then) and the templates of campaigns they're in (Instantly and
        hand sends never pass through the Outbox; merge tags unfilled)."""
        texts: list[str] = []
        async with self._connect() as db:
            async with db.execute(
                "SELECT body FROM outbox WHERE prospect_id = ? "
                "ORDER BY created_at DESC LIMIT ?",
                (prospect_id, int(limit)),
            ) as cursor:
                texts += [r[0] or "" for r in await cursor.fetchall()]
            async with db.execute(
                "SELECT sequence_json, prospect_ids_json FROM campagnes "
                "WHERE CAST(prospect_ids_json AS TEXT) LIKE ? ORDER BY created_at DESC LIMIT ?",
                ("%" + prospect_id + "%", int(limit)),
            ) as cursor:
                rows = await cursor.fetchall()
        for sequence_json, ids_json in rows:
            try:
                if prospect_id not in json.loads(ids_json or "[]"):
                    continue
                texts += [str(step.get("body") or "") for step in json.loads(sequence_json or "[]")
                          if isinstance(step, dict)]
            except (json.JSONDecodeError, TypeError, AttributeError):
                continue
        return texts

    async def count_due_cold_outbox(
        self,
        due_before: str,
        stored_verdicts: tuple[str, str, str] | None = None,
        moved_back_prefix: str = "",
        has_cached_verdict: Callable[[dict], Awaitable[bool]] | None = None,
    ) -> int:
        """Approved cold email due by ``due_before``, leaving out follow-ups
        whose previous step hasn't gone out yet (as get_outbox's
        skip_unready_follow_ups does).

        stored_verdicts: (settings key prefix, inputs, checked after) of the
        compliance check's stored verdicts; email to an address with one
        still usable doesn't wait on the check, so it's left out.
        moved_back_prefix: also count approved cold email whose error starts
        with it (moved back by the check), due or not.
        has_cached_verdict: optional per-recipient cache check, for facts
        such as country that differ between recipients. Never calls an API."""
        due = "(o.send_at IS NULL OR o.send_at <= ?)"
        params: list = [due_before]
        if moved_back_prefix:
            due = f"({due} OR substr(COALESCE(o.error, ''), 1, ?) = ?)"
            params += [len(moved_back_prefix), moved_back_prefix]
        sql = ("SELECT COUNT(*) FROM outbox o WHERE o.status = 'approved' "
               f"AND o.kind = 'sequence' AND {due} "
               "AND NOT (o.step > 1 AND EXISTS ("
               "SELECT 1 FROM outbox p WHERE p.prospect_id = o.prospect_id "
               "AND p.campaign_id = o.campaign_id AND p.kind = 'sequence' "
               "AND p.step = o.step - 1 "
               "AND p.status IN ('pending_review', 'approved', 'sending')))")
        if stored_verdicts:
            # A verdict is stored as JSON under prefix + the lower-cased
            # address, with the facts it was decided on and when.
            sql += (" AND NOT EXISTS (SELECT 1 FROM reglages_moteur s "
                    "WHERE s.key = ? || lower(trim(o.to_email)) "
                    "AND CASE WHEN json_valid(s.value) "
                    "THEN json_extract(s.value, '$.inputs') END = ? "
                    "AND CASE WHEN json_valid(s.value) "
                    "THEN json_extract(s.value, '$.verdict') END "
                    "IN ('ok_to_email', 'consent_needed', 'blocked') "
                    "AND CASE WHEN json_valid(s.value) "
                    "THEN julianday(json_extract(s.value, '$.checked_at')) END >= julianday(?))")
            params += list(stored_verdicts)
        async with self._connect() as db:
            if has_cached_verdict is not None:
                db.row_factory = storage.ligne
                sql = sql.replace("SELECT COUNT(*)", "SELECT o.prospect_id, o.to_email", 1)
                async with db.execute(sql, params) as cursor:
                    items = [dict(row) for row in await cursor.fetchall()]
            else:
                async with db.execute(sql, params) as cursor:
                    return (await cursor.fetchone())[0]
        # Close the query connection before the callback reads recipient facts.
        waiting = 0
        for item in items:
            if not await has_cached_verdict(item):
                waiting += 1
        return waiting

    async def get_outbox_item(self, item_id: str) -> dict | None:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM outbox WHERE id = ?", (item_id,)
            ) as cursor:
                row = await cursor.fetchone()
                return dict(row) if row else None

    _OUTBOX_COLUMNS = frozenset({
        "status", "error", "message_id", "thread_ref", "sent_at",
        "subject", "body", "send_at", "provider", "mailbox_id",
    })

    async def update_outbox_item(self, item_id: str, **kwargs):
        fields = {k: v for k, v in kwargs.items() if k in self._OUTBOX_COLUMNS}
        if not fields:
            return
        # NOWEL RH : une référence de boîte vide (la boîte principale) est écrite NULL (Q8).
        sets = ", ".join(f"{k} = NULLIF(?, '')" if k == "mailbox_id" else f"{k} = ?" for k in fields)
        if fields.get("status") in ("approved", "sending", "sent"):
            # NOWEL RH : tout accord est daté ; sans auteur enregistré : « earlier »,
            # que la garde avant envoi refuse (gate.NOT_A_HUMAN).
            sets += (", valide_le = COALESCE(valide_le, ?),"
                     " approved_by = CASE WHEN approved_by = '' THEN 'earlier' ELSE approved_by END")
            fields["_valide_le"] = _utcnow().isoformat()
        if fields.get("status") == "sent" and "sent_at" not in fields:
            # NOWEL RH : un message envoyé porte sa date d'envoi (schéma cible).
            sets += ", sent_at = COALESCE(sent_at, ?)"
            fields["_sent_at"] = _utcnow().isoformat()
        async with self._connect() as db:
            await db.execute(
                f"UPDATE outbox SET {sets}, updated_at = ? WHERE id = ?",
                (*fields.values(), _utcnow().isoformat(), item_id),
            )
            await db.commit()

    async def claim_outbox_item(self, item_id: str) -> bool:
        """Take an approved item for sending: approved → sending, atomically.

        False when it is no longer approved and due (cancelled by a reply,
        bounce or hand send, rejected, rescheduled, or taken by another
        sender), so it must not go out now. Cancels never touch a claimed item: it is already on its way.
        """
        now = _utcnow().isoformat()
        async with self._connect() as db:
            cursor = await db.execute(
                "UPDATE outbox SET status = 'sending', updated_at = ? "
                "WHERE id = ? AND status = 'approved' "
                "AND (send_at IS NULL OR send_at <= ?)",
                (now, item_id, now),
            )
            await db.commit()
            return cursor.rowcount == 1

    async def fail_stale_sending_outbox(
        self, older_than: timedelta = STALE_SENDING_AFTER
    ) -> int:
        """Items claimed long ago and never finished (Sellbird stopped mid-send).

        Whether they went out is unknown, so they are never retried: they
        become failed with a note to check the Sent folder.
        """
        cutoff = (_utcnow() - older_than).isoformat()
        async with self._connect() as db:
            cursor = await db.execute(
                "UPDATE outbox SET status = 'failed', error = ?, updated_at = ? "
                "WHERE status = 'sending' AND datetime(updated_at) < datetime(?)",
                (STALE_SENDING_ERROR, _utcnow().isoformat(), cutoff),
            )
            await db.commit()
            return cursor.rowcount

    async def edit_outbox_draft(self, item_id: str, subject: str, body: str) -> int:
        """Rewrite a draft's subject and body — only while it awaits review.

        Atomic on status, like approve: an item already approved, sent or
        rejected is never changed. Editing never approves; that stays a
        separate, explicit step. Returns the number of rows changed (0/1).
        """
        async with self._connect() as db:
            cursor = await db.execute(
                "UPDATE outbox SET subject = ?, body = ?, updated_at = ? "
                "WHERE id = ? AND status = 'pending_review'",
                (subject, body, _utcnow().isoformat(), item_id),
            )
            await db.commit()
            return cursor.rowcount

    async def restore_hand_cancelled_outbox(self, prospect_id: str, reason: str) -> int:
        """Undo a cancel made with `reason`: those items go back for review.

        Always to pending_review, even if they were approved before: a human
        decides again. They're rescheduled from now with their original gaps,
        so a late undo never releases a whole sequence at once. Items
        cancelled for any other reason stay cancelled.
        """
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT id, send_at FROM outbox WHERE prospect_id = ? "
                "AND status = 'cancelled' AND error = ? ORDER BY send_at",
                (prospect_id, reason),
            ) as cursor:
                rows = [dict(r) for r in await cursor.fetchall()]
            if not rows:
                return 0
            now = _utcnow()

            def _at(value):
                try:
                    return datetime.fromisoformat(str(value))
                except (TypeError, ValueError):
                    return now
            first = _at(rows[0]["send_at"])
            for r in rows:
                send_at = now + max(timedelta(0), _at(r["send_at"]) - first)
                await db.execute(
                    "UPDATE outbox SET status = 'pending_review', error = '', send_at = ?, "
                    "updated_at = ? WHERE id = ?",
                    (send_at.isoformat(), now.isoformat(), r["id"]),
                )
            await db.commit()
            return len(rows)

    async def reject_outbox_item(self, item_id: str) -> int:
        """Reject an item still waiting to go out. Mail already on its way
        or sent is never relabelled. Returns rows changed (0/1)."""
        async with self._connect() as db:
            # A note that the check will try it again no longer applies.
            cursor = await db.execute(
                "UPDATE outbox SET status = 'rejected', updated_at = ?, "
                "error = CASE WHEN substr(COALESCE(error, ''), 1, ?) = ? "
                "OR substr(COALESCE(error, ''), 1, ?) = ? THEN '' ELSE error END "
                "WHERE id = ? AND status IN ('pending_review', 'approved')",
                (_utcnow().isoformat(), len(RECHECK_PREFIX), RECHECK_PREFIX,
                 len(UNKNOWN_HOLD_PREFIX), UNKNOWN_HOLD_PREFIX, item_id),
            )
            await db.commit()
            return cursor.rowcount

    async def approve_outbox(self, item_id: str | None = None) -> int:
        """Approve ONE pending item.

        A human's approval (dashboard or CLI): marked approved_by 'you' and
        dated (valide_le), and any reason it was held is cleared.

        NOWEL RH (Q3 du 30/11/2026) : « tout approuver » est supprimé ; chaque
        message est approuvé individuellement. Sans identifiant : refus."""
        if not item_id:
            raise ValueError("each email is approved one by one: an outbox item id is required")
        async with self._connect() as db:
            cursor = await db.execute(
                "UPDATE outbox SET status = 'approved', approved_by = 'you', error = '', valide_le = ?, "
                "updated_at = ? WHERE id = ? AND status = 'pending_review'",
                (_utcnow().isoformat(), _utcnow().isoformat(), item_id),
            )
            await db.commit()
            return cursor.rowcount

    async def note_sends_held(self, reason: str):
        """The heartbeat held sending this cycle. Keeps when it started."""
        now = _utcnow().isoformat()
        # A hold that went stale (Sellbird stopped) doesn't date a new one.
        since = ((await self.current_sends_held()) or {}).get("since") or now
        await self.set_setting(SENDS_HELD_KEY, json.dumps(
            {"since": since, "last_seen": now, "reason": str(reason)[:500]}))

    async def clear_sends_held(self):
        if await self.get_setting(SENDS_HELD_KEY):
            await self.delete_setting(SENDS_HELD_KEY)

    async def current_sends_held(self, max_age_hours: float = 12) -> dict | None:
        """The hold, unless Sellbird hasn't seen it for ``max_age_hours`` (it
        stopped, or the hold lifted without a cycle saying so)."""
        try:
            hold = json.loads(await self.get_setting(SENDS_HELD_KEY) or "null")
            seen = datetime.fromisoformat(hold["last_seen"])
        except (json.JSONDecodeError, TypeError, KeyError, ValueError):
            return None
        if _utcnow() - seen > timedelta(hours=max_age_hours):
            return None
        return hold

    async def count_held_for_review(self) -> int:
        """Emails held for a human's edit, still waiting."""
        async with self._connect() as db:
            async with db.execute(
                "SELECT COUNT(*) FROM outbox WHERE status = 'pending_review' AND error LIKE ?",
                (HELD_FOR_REVIEW + "%",),
            ) as cursor:
                return (await cursor.fetchone())[0]

    async def cancel_pending_outbox_for_prospect(
        self, prospect_id: str, reason: str = "stop_on_reply"
    ) -> int:
        """Stop-on-reply: cancel everything queued for a prospect who replied."""
        async with self._connect() as db:
            cursor = await db.execute(
                "UPDATE outbox SET status = 'cancelled', error = ?, updated_at = ? "
                "WHERE prospect_id = ? AND status IN ('pending_review', 'approved')",
                (reason, _utcnow().isoformat(), prospect_id),
            )
            await db.commit()
            return cursor.rowcount

    async def stop_company(self, prospect_id: str) -> int:
        """Someone replied: mark their company as answered and cancel the
        sequence emails queued for everyone else there. Replies Sellbird owes
        a colleague who wrote in themselves are not touched."""
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT first_name, last_name, email FROM personnes WHERE id = ?",
                (prospect_id,),
            ) as cursor:
                row = await cursor.fetchone()
            if row is None:
                return 0
            who = " ".join(x for x in (row["first_name"], row["last_name"]) if x) or row["email"]
            await db.execute(
                "INSERT INTO reglages_moteur (key, value, updated_at) VALUES (?, ?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                (COMPANY_STOP_KEY + prospect_id, who, _utcnow().isoformat()),
            )
            cursor = await db.execute(
                "UPDATE outbox SET status = 'cancelled', error = ?, updated_at = ? "
                "WHERE kind = 'sequence' AND status IN ('pending_review', 'approved') "
                "AND prospect_id IN (SELECT c.id FROM personnes c, personnes p "
                f"WHERE p.id = ? AND {_colleagues('p', 'c')})",
                (f"{COLLEAGUE_REPLIED} ({who})", _utcnow().isoformat(), prospect_id),
            )
            await db.commit()
            return cursor.rowcount

    # ── Suppressions: addresses and domains never emailed ──

    SUPPRESSION_KINDS = ("address", "domain")
    SUPPRESSION_REASONS = ("opted_out", "bounced", "complaint", "manual", "imported")

    @staticmethod
    def suppression_key(kind: str, value: str) -> str:
        """The stored value: a lower-cased address, or a bare lower-cased domain."""
        value = _norm(value)
        if kind == "domain":
            # "https://www.Example.org/contact", "pat@example.org" and "example.org." all mean example.org.
            value = value.split("@")[-1]
            for prefix in ("https://", "http://"):
                value = value.removeprefix(prefix)
            value = value.split("/")[0].split("?")[0].split("#")[0].split(":")[0]
            value = value.removeprefix("www.").strip(".")
            if "." not in value or " " in value:
                return ""
        return value

    async def add_suppression(self, kind: str, value: str, reason: str = "manual",
                              source: str = "") -> bool:
        """Suppress an address or a domain. True if it is new; adding twice is harmless."""
        if kind not in self.SUPPRESSION_KINDS:
            raise ValueError("kind must be address or domain")
        if reason not in self.SUPPRESSION_REASONS:
            reason = "manual"
        key = self.suppression_key(kind, value)
        if not key or (kind == "address" and "@" not in key):
            raise ValueError("not an address or domain")  # also a domain that normalises to nothing
        async with self._connect() as db:
            cursor = await db.execute(
                "INSERT INTO oppositions (id, kind, value, reason, source) VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT DO NOTHING",
                (uuid.uuid4().hex, kind, key, reason, source[:200]))
            await db.commit()
            return cursor.rowcount > 0

    async def suppressed_among(self, emails) -> dict[str, str]:
        """{email: reason} for each address that is suppressed, itself or by its domain. One query."""
        wanted = {_norm(e) for e in emails if _norm(e)}
        if not wanted:
            return {}

        def parents(domain: str) -> list[str]:
            """mail.sales.example.org -> itself, sales.example.org, example.org: a suppressed
            domain covers its subdomains."""
            labels = domain.split(".")
            return [".".join(labels[i:]) for i in range(len(labels) - 1)]
        domains = {d for e in wanted for d in parents(e.split("@")[-1])}
        keys = [("address", e) for e in wanted] + [("domain", d) for d in domains]
        found: dict[tuple[str, str], str] = {}
        async with self._connect() as db:
            for start in range(0, len(keys), 500):
                chunk = keys[start:start + 500]
                where = " OR ".join("(kind = ? AND value = ?)" for _ in chunk)
                params = [x for pair in chunk for x in pair]
                async with db.execute(f"SELECT kind, value, reason FROM oppositions WHERE {where}",
                                      params) as cursor:
                    for kind, value, reason in await cursor.fetchall():
                        found[(kind, value)] = reason
        out = {}
        for e in wanted:
            reason = found.get(("address", e)) or next(
                (found[("domain", d)] for d in parents(e.split("@")[-1]) if ("domain", d) in found), None)
            if reason:
                out[e] = reason
        return out

    async def is_suppressed(self, email: str) -> str | None:
        """The reason an address won't be emailed (itself or its domain), or None."""
        return (await self.suppressed_among([email])).get(_norm(email))

    async def list_suppressions(self, limit: int = 200, offset: int = 0) -> list[dict]:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT id, kind, value, reason, source, created_at FROM oppositions"
                " ORDER BY created_at DESC, id LIMIT ? OFFSET ?", (int(limit), int(offset))) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def remove_suppression(self, suppression_id: str) -> bool:
        async with self._connect() as db:
            cursor = await db.execute("DELETE FROM oppositions WHERE id = ?", (suppression_id,))
            await db.commit()
            return cursor.rowcount > 0


    async def colleague_who_replied(self, prospect_id: str) -> str | None:
        """The name of someone at this prospect's company who has replied,
        or None. A cold email to them is no longer cold: the company answered."""
        async with self._connect() as db:
            async with db.execute(
                "SELECT s.value FROM personnes p, personnes c, reglages_moteur s "
                f"WHERE p.id = ? AND s.key = '{COMPANY_STOP_KEY}' || c.id "
                f"AND {_colleagues('p', 'c')} LIMIT 1",
                (prospect_id,),
            ) as cursor:
                row = await cursor.fetchone()
        return row[0] if row else None

    async def count_outbox_sent(self) -> int:
        async with self._connect() as db:
            async with db.execute(
                "SELECT COUNT(*) FROM outbox WHERE status = 'sent'"
            ) as cursor:
                return (await cursor.fetchone())[0]

    async def count_outbox_sent_today(self, kind: str | None = None,
                                      since: str | None = None,
                                      mailbox_id: str | None = None) -> int:
        """Emails sent today (the UTC day, or since `since`, a naive UTC
        ISO time); only one kind ("sequence", "reply") if given, and only
        from one inbox if `mailbox_id` is given ('' = the main mailbox)."""
        if since:
            sql = "SELECT COUNT(*) FROM outbox WHERE status = 'sent' AND sent_at >= ?"
            params: tuple = (since,)
        else:
            sql = ("SELECT COUNT(*) FROM outbox WHERE status = 'sent' "
                   "AND date(sent_at) = date('now')")
            params = ()
        if kind:
            sql += " AND kind = ?"
            params += (kind,)
        if mailbox_id is not None:
            sql += " AND COALESCE(mailbox_id, '') = ?"
            params += (mailbox_id,)
        async with self._connect() as db:
            async with db.execute(sql, params) as cursor:
                return (await cursor.fetchone())[0]

    async def get_step_delay_days(self, campaign_id: str, step: int) -> int | None:
        """The campaign's planned wait before `step` (days after the step
        before it), or None when the campaign or step isn't known."""
        async with self._connect() as db:
            async with db.execute(
                "SELECT sequence_json FROM campagnes WHERE id = ?", (campaign_id or "",)
            ) as cursor:
                row = await cursor.fetchone()
        try:
            for s in json.loads((row[0] if row else None) or "[]"):
                if isinstance(s, dict) and int(s.get("step", 0)) == int(step):
                    return max(0, int(s.get("delay_days") or 0))
        except (json.JSONDecodeError, TypeError, ValueError):
            pass
        return None

    async def get_previous_step(self, item: dict) -> dict | None:
        """The email a sequence follow-up follows (same campaign and person,
        one step earlier), or None."""
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM outbox WHERE prospect_id = ? AND campaign_id = ? "
                "AND kind = 'sequence' AND step = ? ORDER BY created_at DESC LIMIT 1",
                (item["prospect_id"], item.get("campaign_id") or "", int(item["step"]) - 1),
            ) as cursor:
                row = await cursor.fetchone()
                return dict(row) if row else None

    async def find_outbox_by_message_id(self, message_id: str) -> dict | None:
        if not message_id:
            return None
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM outbox WHERE message_id = ?", (message_id,)
            ) as cursor:
                row = await cursor.fetchone()
                return dict(row) if row else None

    # ── Signal vocabulary (governed; user-confirmed before collection) ──

    async def upsert_signal_code(
        self,
        code: str,
        *,
        label: str = "",
        description: str = "",
        category: str = "",
        value_type: str = "text",
        collector: str = "",
        cost_note: str = "",
        confidence_floor: float = 0.0,
        status: str | None = None,
    ):
        """Register a signal in the vocabulary. Never downgrades a user's
        decision: an existing row's ``status`` is preserved unless explicitly
        passed, so re-seeding can't silently re-enable a rejected signal."""
        async with self._connect() as db:
            await db.execute(
                """INSERT INTO signal_codes
                       (code, label, description, category, value_type,
                        collector, cost_note, confidence_floor, status)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, 'proposed'))
                   ON CONFLICT(code) DO UPDATE SET
                       label = excluded.label,
                       description = excluded.description,
                       category = excluded.category,
                       value_type = excluded.value_type,
                       collector = excluded.collector,
                       cost_note = excluded.cost_note,
                       confidence_floor = excluded.confidence_floor,
                       status = COALESCE(?, signal_codes.status),
                       updated_at = CURRENT_TIMESTAMP""",
                (code, label, description, category, value_type, collector,
                 cost_note, float(confidence_floor), status, status),
            )
            await db.commit()

    async def get_signal_codes(self, status: str | None = None) -> list[dict]:
        sql = "SELECT * FROM signal_codes"
        params: list = []
        if status:
            sql += " WHERE status = ?"
            params.append(status)
        sql += " ORDER BY category, code"
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(sql, params) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def set_signal_status(self, code: str, status: str) -> bool:
        """Confirm / reject a proposed signal. Only confirmed signals are
        collected — Sellbird proposes, the user decides."""
        if status not in ("proposed", "confirmed", "rejected"):
            raise ValueError(f"invalid signal status: {status}")
        async with self._connect() as db:
            cursor = await db.execute(
                "UPDATE signal_codes SET status = ?, updated_at = CURRENT_TIMESTAMP "
                "WHERE code = ?",
                (status, code),
            )
            await db.commit()
            return cursor.rowcount > 0

    async def confirmed_signal_codes(self) -> set[str]:
        return {r["code"] for r in await self.get_signal_codes(status="confirmed")}

    # ── Observations (every fact is a row, never a column) ──

    async def add_observation(
        self,
        signal_code: str,
        *,
        company_id: str = "",
        prospect_id: str = "",
        collector: str = "",
        value_num: float | None = None,
        value_text: str = "",
        confidence: float = 1.0,
        evidence_url: str = "",
        run_id: str = "",
        observed_at: str | None = None,
    ) -> str:
        """Record one fact. Raises if signal_code isn't in the vocabulary —
        a typo must fail loudly rather than create a junk signal."""
        obs_id = _new_id()
        async with self._connect() as db:
            await db.execute(
                """INSERT INTO observations
                       (id, company_id, prospect_id, signal_code, collector,
                        value_num, value_text, confidence, evidence_url,
                        observed_at, run_id)
                   VALUES (?, NULLIF(?, ''), NULLIF(?, ''), ?, ?, ?, ?, ?, ?,
                           COALESCE(?, CURRENT_TIMESTAMP), NULLIF(?, ''))""",
                (obs_id, company_id, prospect_id, signal_code, collector,
                 value_num, value_text, float(confidence), evidence_url,
                 observed_at, run_id),
            )
            await db.commit()
        return obs_id

    async def add_observations(self, rows: list[dict], run_id: str = "") -> int:
        """Batch insert. Flushed per batch by callers — a long run that dies
        must not lose everything it observed."""
        if not rows:
            return 0
        payload = [
            (
                _new_id(), r.get("company_id", ""), r.get("prospect_id", ""),
                r["signal_code"], r.get("collector", ""), r.get("value_num"),
                r.get("value_text", ""), float(r.get("confidence", 1.0)),
                r.get("evidence_url", ""), r.get("observed_at"),
                r.get("run_id", run_id),
            )
            for r in rows
        ]
        async with self._connect() as db:
            await db.executemany(
                """INSERT INTO observations
                       (id, company_id, prospect_id, signal_code, collector,
                        value_num, value_text, confidence, evidence_url,
                        observed_at, run_id)
                   VALUES (?, NULLIF(?, ''), NULLIF(?, ''), ?, ?, ?, ?, ?, ?,
                           COALESCE(?, CURRENT_TIMESTAMP), NULLIF(?, ''))""",
                payload,
            )
            await db.commit()
        return len(payload)

    async def get_observations(
        self,
        company_id: str = "",
        signal_code: str = "",
        latest_only: bool = False,
        limit: int = 500,
    ) -> list[dict]:
        where, params = [], []
        if company_id:
            where.append("o.company_id = ?")
            params.append(company_id)
        if signal_code:
            where.append("o.signal_code = ?")
            params.append(signal_code)
        if latest_only:
            # Newest observation per (company, signal) — the current view of
            # the world, with history still on disk underneath.
            # NOWEL RH : SQL commun aux deux bases (le « GROUP BY » à colonnes libres de
            # SQLite n'existe pas en Postgres) ; à date égale, la dernière insérée.
            where.append(
                "o.rowid = (SELECT n.rowid FROM observations n "
                "WHERE COALESCE(n.company_id, '') = COALESCE(o.company_id, '') "
                "AND n.signal_code = o.signal_code "
                "ORDER BY n.observed_at DESC, n.rowid DESC LIMIT 1)"
            )
        sql = "SELECT o.* FROM observations o"
        if where:
            sql += " WHERE " + " AND ".join(where)
        sql += " ORDER BY o.observed_at DESC"
        sql += " LIMIT ?"
        params.append(int(limit))
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(sql, params) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    # A boolean signal is recorded either way: "checked, not running ads" is a
    # real finding, and a later flip from 0 to 1 is a real event. But a COHORT
    # asks who *has* the signal, so it must read the value, not merely the
    # presence of a row. Without this, "companies running Google Ads" silently
    # means "companies we checked for Google Ads" — which is everyone.
    #
    # `latest` is the current view of the world (newest observation per company
    # and signal, with history still on disk underneath). `positive` is the
    # subset where the finding is actually true — value_num IS NULL covers text
    # signals like INCUMBENT_AGENCY, where the row's existence IS the finding.
    # Rank signals are different: a company has one rank PER SEARCH PHRASE
    # (value_text), so "is it ranked" and "rank 11-30" read the newest row of
    # each phrase — #4 for one search and #18 for another is in range on the
    # second. Ties within one second (two searches in a run) go to the row
    # written last. A search that no longer finds the company writes 0 for
    # that phrase, which reads as absent. Rows from before phrases were
    # stored (empty value_text) stop counting once a phrased row exists.
    _RANK_CODES = "('SERP_RANK', 'IN_LOCAL_PACK', 'MAPS_RANK')"
    _CURRENT_CTE = f"""
    WITH latest AS (
        SELECT o.* FROM observations o
        JOIN (SELECT company_id, signal_code, MAX(observed_at) AS t
              FROM observations GROUP BY company_id, signal_code) newest
          ON newest.company_id = o.company_id
         AND newest.signal_code = o.signal_code
         AND newest.t = o.observed_at
        WHERE o.signal_code NOT IN {_RANK_CODES}
    ),
    ranked AS (
        SELECT o.* FROM observations o
        WHERE o.signal_code IN {_RANK_CODES}
          AND o.rowid = (
              SELECT n.rowid FROM observations n
              WHERE n.company_id = o.company_id
                AND n.signal_code = o.signal_code
                AND COALESCE(n.value_text, '') = COALESCE(o.value_text, '')
              ORDER BY n.observed_at DESC, n.rowid DESC LIMIT 1)
          AND NOT (COALESCE(o.value_text, '') = '' AND EXISTS (
              SELECT 1 FROM observations p
              WHERE p.company_id = o.company_id
                AND p.signal_code = o.signal_code
                AND COALESCE(p.value_text, '') != ''))
    ),
    positive AS (
        SELECT * FROM latest WHERE value_num IS NULL OR value_num != 0
        UNION ALL
        SELECT * FROM ranked WHERE value_num IS NOT NULL AND value_num != 0
    )
    """

    async def signal_counts(self) -> list[dict]:
        """How many entities actually carry each signal — the cohort sizes."""
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                self._CURRENT_CTE + """
                SELECT p.signal_code,
                       COALESCE(sc.label, p.signal_code) AS label,
                       sc.status AS status,
                       COUNT(DISTINCT p.company_id) AS companies,
                       COUNT(*) AS observations
                FROM positive p
                LEFT JOIN signal_codes sc ON sc.code = p.signal_code
                GROUP BY p.signal_code, sc.label, sc.status
                ORDER BY companies DESC"""
            ) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def cohort(
        self,
        require: list[str],
        exclude: list[str] | None = None,
        min_confidence: float = 0.0,
        limit: int = 500,
    ) -> list[str]:
        """Company IDs carrying ALL required signals and none excluded.

        Set intersection happens in SQL — doing it in application code over a
        capped SELECT silently returns the wrong cohort.
        """
        if not require:
            return []
        req_ph = ",".join("?" for _ in require)
        sql = self._CURRENT_CTE + (
            f"SELECT company_id FROM positive "
            f"WHERE signal_code IN ({req_ph}) AND COALESCE(company_id, '') != '' "
            "AND confidence >= ? "
            "GROUP BY company_id HAVING COUNT(DISTINCT signal_code) = ?"
        )
        params: list = [*require, float(min_confidence), len(set(require))]
        if exclude:
            exc_ph = ",".join("?" for _ in exclude)
            sql += (
                " AND company_id NOT IN ("
                f"SELECT company_id FROM positive WHERE signal_code IN ({exc_ph})"
                ")"
            )
            params.extend(exclude)
        sql += " LIMIT ?"
        params.append(int(limit))
        async with self._connect() as db:
            async with db.execute(sql, params) as cursor:
                return [row[0] for row in await cursor.fetchall()]

    async def ranked_company_ids(self, code: str, phrase: str) -> set[str]:
        """Companies currently ranked (or in the pack) for this search phrase."""
        async with self._connect() as db:
            async with db.execute(
                self._CURRENT_CTE + " SELECT DISTINCT company_id FROM positive "
                "WHERE signal_code = ? AND value_text = ? AND COALESCE(company_id, '') != ''",
                (code, phrase),
            ) as cursor:
                return {row[0] for row in await cursor.fetchall()}

    async def cohort_companies(self, require: list[str], exclude: list[str],
                               offset: int = 0, limit: int | None = None,
                               ranges: list[dict] | None = None) -> tuple[int, list[dict]]:
        """Count all matches and page company details in one read snapshot.

        ``ranges`` are numeric filters, ``[{"code", "min", "max"}]`` with
        either bound optional: organic rank 11-30 is
        ``{"code": "SERP_RANK", "min": 11, "max": 30}``. A range implies the
        signal is present, so a range alone is a cohort.
        """
        ranges = list(ranges or [])
        if not require and not ranges:
            return 0, []
        require = list(dict.fromkeys(require))
        exclude = list(dict.fromkeys(exclude))
        where, params = [], []
        if require:
            where.append(
                "id IN (SELECT company_id FROM positive WHERE COALESCE(company_id, '') != '' AND "
                f"signal_code IN ({','.join('?' for _ in require)}) "
                "AND confidence >= 0 GROUP BY company_id "
                "HAVING COUNT(DISTINCT signal_code) = ?)")
            params += [*require, len(require)]
        if exclude:
            where.append("id NOT IN (SELECT company_id FROM positive "
                         f"WHERE signal_code IN ({','.join('?' for _ in exclude)}))")
            params.extend(exclude)
        for r in ranges:
            # The same current, positive, confidence >= 0 view require uses.
            sub = ("id IN (SELECT company_id FROM positive WHERE signal_code = ? "
                   "AND value_num IS NOT NULL AND confidence >= 0")
            params.append(r["code"])
            if r.get("min") is not None:
                sub += " AND value_num >= ?"
                params.append(float(r["min"]))
            if r.get("max") is not None:
                sub += " AND value_num <= ?"
                params.append(float(r["max"]))
            where.append(sub + ")")
        base = (self._CURRENT_CTE +
                " SELECT {columns} FROM comptes WHERE " + " AND ".join(where))
        async with self._connect() as db:
            db.row_factory = storage.ligne
            await db.execute("BEGIN")
            async with db.execute(base.format(columns="COUNT(*)"), params) as cursor:
                size = (await cursor.fetchone())[0]
            sql = base.format(columns="id, name, domain, website, industry, location")
            sql += " ORDER BY LOWER(COALESCE(name, '')), id"
            page_params = list(params)
            if limit is not None:
                sql += " LIMIT ? OFFSET ?"
                page_params.extend([limit, offset])
            async with db.execute(sql, page_params) as cursor:
                return size, [dict(row) for row in await cursor.fetchall()]

    async def companies_needing_profile(
        self, limit: int = 100, stale_days: int = 90
    ) -> list[dict]:
        """Companies a profile run should visit next.

        Never checked, or last checked longer ago than ``stale_days`` —
        ordered nulls-first so it rotates through the whole backlog instead
        of retrying the same top-N-by-created_at companies every cycle.
        ``profile_checked_at`` is set on every attempt regardless of outcome
        (see ProfileCollector.run), so an unreachable site still counts as
        checked and rotates out instead of being retried forever. A profile
        observation written any other way still counts too, whichever is newer.

        Businesses with no domain are excluded — there is no site to read.
        They are not a failure, they are the NO_WEBSITE cohort.
        """
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                f"""SELECT c.id, c.name, c.domain
                   FROM comptes c
                   {_LAST_PROFILED_JOIN}
                   WHERE COALESCE(c.domain, '') != ''
                     AND ({_LAST_PROFILED} IS NULL
                          OR {_LAST_PROFILED} < datetime('now', ?))
                   ORDER BY {_LAST_PROFILED} IS NOT NULL, {_LAST_PROFILED}
                   LIMIT ?""",
                (f"-{int(stale_days)} days", int(limit)),
            ) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def count_companies_needing_profile(self, stale_days: int = 90) -> int:
        async with self._connect() as db:
            async with db.execute(
                f"""SELECT COUNT(*) FROM comptes c
                   {_LAST_PROFILED_JOIN}
                   WHERE COALESCE(c.domain, '') != ''
                     AND ({_LAST_PROFILED} IS NULL
                          OR {_LAST_PROFILED} < datetime('now', ?))""",
                (f"-{int(stale_days)} days",),
            ) as cursor:
                row = await cursor.fetchone()
                return row[0] if row else 0

    async def mark_company_profiled(self, company_id: str):
        """Record that a profile pass looked at this company, whether or
        not it was reachable — advances the rotation regardless."""
        async with self._connect() as db:
            await db.execute(
                """UPDATE comptes SET profile_checked_at = CURRENT_TIMESTAMP,
                       updated_at = CURRENT_TIMESTAMP WHERE id = ?""",
                (company_id,),
            )
            await db.commit()

    async def rename_company(self, company_id: str, name: str):
        """Set a company's name, and the copy each of its prospects carries."""
        async with self._connect() as db:
            await db.execute(
                "UPDATE comptes SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (name, company_id),
            )
            await db.execute(
                "UPDATE personnes SET company = ?, updated_at = CURRENT_TIMESTAMP "
                "WHERE company_id = ?",
                (name, company_id),
            )
            await db.commit()

    async def companies_needing_prospects(
        self, limit: int = 10, stale_days: int = 14
    ) -> list[dict]:
        """Companies with a domain, zero prospects, and no recent check.

        `sellbird discover` (and other company-only sources) can add companies
        without ever finding a named contact at them. This is what lets a
        prospecting pass go back and fill that in, instead of only ever
        looking at companies it stumbles into fresh in the same cycle.

        Ordered by ``prospects_checked_at`` (nulls first) rather than
        recency, so a backfill pass rotates through the whole backlog
        instead of retrying the same top-N-by-created_at companies every
        cycle — a company a team page didn't exist for last time is worth
        another look after ``stale_days``, not a permanent skip.
        """
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                """SELECT c.id, c.name, c.domain, c.industry
                   FROM comptes c
                   LEFT JOIN personnes p ON p.company_id = c.id
                   WHERE COALESCE(c.domain, '') != ''
                     AND (c.prospects_checked_at IS NULL
                          OR c.prospects_checked_at < datetime('now', ?))
                   GROUP BY c.id
                   HAVING COUNT(p.id) = 0
                   ORDER BY c.prospects_checked_at IS NOT NULL, c.prospects_checked_at
                   LIMIT ?""",
                (f"-{int(stale_days)} days", int(limit)),
            ) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    async def mark_prospects_checked(self, company_id: str):
        """Record that a prospect-backfill pass looked at this company,
        whether or not it found anyone — advances the rotation regardless."""
        async with self._connect() as db:
            await db.execute(
                """UPDATE comptes SET prospects_checked_at = CURRENT_TIMESTAMP,
                       updated_at = CURRENT_TIMESTAMP WHERE id = ?""",
                (company_id,),
            )
            await db.commit()

    # ── Run log (what ran, when, what it produced and cost) ──

    async def start_run(
        self, stage: str, provider: str = "", params: dict | None = None
    ) -> str:
        run_id = _new_id()
        async with self._connect() as db:
            await db.execute(
                "INSERT INTO executions (id, stage, provider, params_json, status) "
                "VALUES (?, ?, ?, ?, 'running')",
                (run_id, stage, provider, json.dumps(params or {})),
            )
            await db.commit()
        return run_id

    async def finish_run(
        self,
        run_id: str,
        status: str = "completed",
        records: int = 0,
        cost_usd: float = 0.0,
        error: str = "",
    ):
        async with self._connect() as db:
            await db.execute(
                "UPDATE executions SET status = ?, records = ?, cost_usd = ?, "
                "error = ?, ended_at = CURRENT_TIMESTAMP WHERE id = ?",
                (status, int(records), float(cost_usd), error[:500], run_id),
            )
            await db.commit()

    async def sweep_stale_runs(self, older_than_hours: int = 6) -> int:
        """A killed collector can't close its own run — never trust it to."""
        async with self._connect() as db:
            cursor = await db.execute(
                "UPDATE executions SET status = 'stale', ended_at = CURRENT_TIMESTAMP "
                "WHERE status = 'running' "
                "AND started_at < datetime('now', ?)",
                (f"-{int(older_than_hours)} hours",),
            )
            await db.commit()
            return cursor.rowcount

    async def get_runs(self, limit: int = 25) -> list[dict]:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM executions ORDER BY started_at DESC LIMIT ?", (int(limit),)
            ) as cursor:
                return [dict(r) for r in await cursor.fetchall()]

    # ── Settings (operational flags: kill switch, counters) ──

    FOOTER_HISTORY_KEY = "compliance_footer_history"

    async def remember_footer_lines(self, lines) -> None:
        """Keep every footer line Sellbird has sent under a cold email, so a
        reply quoting an old one (since reworded) is still known as ours."""
        lines = [l.strip() for l in lines if l and l.strip()]
        if not lines:
            return
        try:
            known = json.loads(await self.get_setting(self.FOOTER_HISTORY_KEY) or "[]")
        except (json.JSONDecodeError, TypeError):
            known = []
        if not isinstance(known, list):
            known = []
        merged = [l for l in known if isinstance(l, str)]
        merged += [l for l in lines if l not in merged]
        if merged != known:
            await self.set_setting(self.FOOTER_HISTORY_KEY, json.dumps(merged[-50:]))

    async def get_footer_history(self) -> list[str]:
        try:
            known = json.loads(await self.get_setting(self.FOOTER_HISTORY_KEY) or "[]")
        except (json.JSONDecodeError, TypeError):
            return []
        return [l for l in known if isinstance(l, str)] if isinstance(known, list) else []

    async def get_setting(self, key: str, default: str = "") -> str:
        async with self._connect() as db:
            async with db.execute(
                "SELECT value FROM reglages_moteur WHERE key = ?", (key,)
            ) as cursor:
                row = await cursor.fetchone()
                return row[0] if row else default

    async def retry_write_failed(self) -> int:
        """Give every 'write_failed' prospect another try. Returns how many."""
        async with self._connect() as db:
            cursor = await db.execute(
                "UPDATE personnes SET status = 'new', updated_at = ? "
                "WHERE status = 'write_failed'",
                (_utcnow().isoformat(),),
            )
            await db.commit()
            return cursor.rowcount

    async def retry_no_tip(self) -> int:
        """Put every prospect writer.require_tip skipped ('no_tip') back in
        line. Returns how many."""
        async with self._connect() as db:
            cursor = await db.execute(
                "UPDATE personnes SET status = 'new', updated_at = ? WHERE status = 'no_tip'",
                (_utcnow().isoformat(),),
            )
            await db.commit()
            return cursor.rowcount

    async def delete_setting(self, key: str):
        async with self._connect() as db:
            await db.execute("DELETE FROM reglages_moteur WHERE key = ?", (key,))
            await db.commit()

    async def set_setting(self, key: str, value: str):
        async with self._connect() as db:
            await db.execute(
                """INSERT INTO reglages_moteur (key, value, updated_at)
                   VALUES (?, ?, CURRENT_TIMESTAMP)
                   ON CONFLICT(key) DO UPDATE SET
                       value = excluded.value, updated_at = CURRENT_TIMESTAMP""",
                (key, str(value)),
            )
            await db.commit()

    async def increment_setting(self, key: str, by: int = 1) -> int:
        current = await self.get_setting(key, "0")
        try:
            value = int(current) + by
        except ValueError:
            value = by
        await self.set_setting(key, str(value))
        return value

    async def prospect_exists(
        self, email: str = "", linkedin_url: str = "",
        first_name: str = "", last_name: str = "", company: str = "",
    ) -> bool:
        async with self._connect() as db:
            if email:
                async with db.execute(
                    "SELECT 1 FROM personnes WHERE email = ?", (_norm(email),)
                ) as cursor:
                    if await cursor.fetchone():
                        return True
            if linkedin_url:
                async with db.execute(
                    "SELECT 1 FROM personnes WHERE linkedin_url = ?",
                    (linkedin_url.strip(),),
                ) as cursor:
                    if await cursor.fetchone():
                        return True
            # Name + company dedup (case-insensitive, expression-indexed)
            if first_name and last_name and company:
                async with db.execute(
                    """SELECT 1 FROM personnes
                       WHERE LOWER(first_name) = ? AND LOWER(last_name) = ?
                         AND LOWER(company) = ?""",
                    (first_name.lower(), last_name.lower(), company.lower()),
                ) as cursor:
                    if await cursor.fetchone():
                        return True
        return False

    async def count_writable_prospects(self) -> int:
        """New prospects the Writer can draft for (a deliverable email)."""
        marks = ",".join("?" for _ in WRITABLE_EMAIL_STATUSES)
        async with self._connect() as db:
            async with db.execute(
                f"""SELECT COUNT(*) FROM personnes p
                    WHERE status = 'new' AND COALESCE(email, '') != ''
                      AND email_status IN ({marks}) AND NOT {_company_answered('p')}""",
                WRITABLE_EMAIL_STATUSES,
            ) as cursor:
                return (await cursor.fetchone())[0]

    async def count_recent_unusable_prospects(self, hours: int = 24) -> int:
        """New prospects found in the last ``hours`` that the Writer can't use."""
        since = (_utcnow() - timedelta(hours=hours)).isoformat()
        marks = ",".join("?" for _ in WRITABLE_EMAIL_STATUSES)
        async with self._connect() as db:
            async with db.execute(
                f"""SELECT COUNT(*) FROM personnes
                    WHERE status = 'new'
                      AND NOT (COALESCE(email, '') != ''
                               AND COALESCE(email_status, '') IN ({marks}))
                      AND datetime(created_at) >= datetime(?)""",
                (*WRITABLE_EMAIL_STATUSES, since),
            ) as cursor:
                return (await cursor.fetchone())[0]

    async def count_prospects_by_status(self) -> dict[str, int]:
        async with self._connect() as db:
            async with db.execute(
                "SELECT status, COUNT(*) FROM personnes GROUP BY status"
            ) as cursor:
                rows = await cursor.fetchall()
                return {row[0]: row[1] for row in rows}

    # ── Feedback ──

    async def add_feedback(
        self, entity_type: str, entity_id: str, comment: str
    ) -> str:
        feedback_id = _new_id()
        async with self._connect() as db:
            await db.execute(
                """INSERT INTO retours (id, entity_type, entity_id, comment)
                   VALUES (?, ?, ?, ?)""",
                (feedback_id, entity_type, entity_id, comment),
            )
            await db.commit()
        return feedback_id

    async def get_feedback(
        self, entity_type: str, entity_id: str
    ) -> list[dict]:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                """SELECT * FROM retours
                   WHERE entity_type = ? AND entity_id = ?
                   ORDER BY created_at DESC""",
                (entity_type, entity_id),
            ) as cursor:
                rows = await cursor.fetchall()
                return [dict(r) for r in rows]

    async def get_all_feedback(self) -> list[dict]:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM retours ORDER BY created_at DESC LIMIT 100"
            ) as cursor:
                rows = await cursor.fetchall()
                return [dict(r) for r in rows]

    async def get_writing_feedback(
        self, prospect_ids: list[str] | tuple = (), limit: int = 10
    ) -> list[dict]:
        """What the owner said about past campaigns (newest first), plus
        anything said about these contacts: the Writer follows it.

        Each row: {"about": "campaign 'Denver roofers'" | "Dana Ruiz",
        "comment": ...}."""
        out: list[dict] = []
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                """SELECT f.comment, f.created_at, c.name FROM retours f
                   LEFT JOIN campagnes c ON c.id = f.entity_id
                   WHERE f.entity_type = 'campaign' AND TRIM(f.comment) != ''
                   ORDER BY f.created_at DESC LIMIT ?""",
                (int(limit),),
            ) as cursor:
                for r in await cursor.fetchall():
                    about = f"campaign '{r['name']}'" if r["name"] else "a past campaign"
                    out.append({"about": about, "comment": r["comment"],
                                "created_at": r["created_at"]})
            ids = [i for i in prospect_ids if i][:50]
            if ids:
                marks = ",".join("?" * len(ids))
                async with db.execute(
                    f"""SELECT f.comment, f.created_at, p.first_name, p.last_name FROM retours f
                        JOIN personnes p ON p.id = f.entity_id
                        WHERE f.entity_type = 'contact' AND f.entity_id IN ({marks})
                          AND TRIM(f.comment) != ''
                        ORDER BY f.created_at DESC LIMIT ?""",
                    (*ids, int(limit)),
                ) as cursor:
                    for r in await cursor.fetchall():
                        name = " ".join(x for x in (r["first_name"], r["last_name"]) if x)
                        out.append({"about": name or "this contact", "comment": r["comment"],
                                    "created_at": r["created_at"]})
        out.sort(key=lambda n: str(n.get("created_at") or ""), reverse=True)  # newest first
        return out

    # ── Reply Deduplication ──

    async def is_reply_processed(self, reply_id: str) -> bool:
        """Check if a reply has already been processed."""
        if not reply_id:
            return False
        async with self._connect() as db:
            async with db.execute(
                "SELECT 1 FROM reponses_traitees WHERE reply_id = ?", (reply_id,)
            ) as cursor:
                return bool(await cursor.fetchone())

    async def mark_reply_processed(self, reply_id: str):
        """Mark a reply as processed to avoid double-handling."""
        if not reply_id:
            return
        async with self._connect() as db:
            await db.execute(
                "INSERT INTO reponses_traitees (reply_id) VALUES (?) ON CONFLICT DO NOTHING",
                (reply_id,),
            )
            await db.commit()

    # ── Campaigns ──

    async def add_campaign(self, campaign: Campaign) -> str:
        if not campaign.id:
            campaign.id = _new_id()
        async with self._connect() as db:
            await db.execute(
                """INSERT INTO campagnes
                   (id, name, channel, sequence_json,
                    prospect_ids_json, status, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                (
                    campaign.id, campaign.name, campaign.channel,
                    campaign.sequence_json(),
                    json.dumps(campaign.prospect_ids), campaign.status,
                    campaign.created_at.isoformat(),
                ),
            )
            await db.commit()
        return campaign.id

    async def get_campaigns_by_status(self, status: str) -> list[Campaign]:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM campagnes WHERE status = ?", (status,)
            ) as cursor:
                rows = await cursor.fetchall()
                campaigns = []
                for r in rows:
                    d = dict(r)
                    d["sequence"] = Campaign.sequence_from_json(d.pop("sequence_json"))
                    d["prospect_ids"] = json.loads(d.pop("prospect_ids_json") or "[]")
                    campaigns.append(Campaign(**d))
                return campaigns

    async def update_campaign(self, campaign_id: str, **kwargs):
        """Update whitelisted campaign columns in a single atomic statement."""
        if not kwargs:
            return
        invalid = set(kwargs) - _CAMPAIGN_COLUMNS
        if invalid:
            raise ValueError(f"Invalid campaign column(s): {sorted(invalid)}")
        set_clause = ", ".join(f"{key} = ?" for key in kwargs)
        async with self._connect() as db:
            await db.execute(
                f"UPDATE campagnes SET {set_clause} WHERE id = ?",
                (*kwargs.values(), campaign_id),
            )
            await db.commit()

    # ── Conversations ──

    async def add_conversation(self, convo: Conversation) -> str:
        if not convo.id:
            convo.id = _new_id()
        async with self._connect() as db:
            await db.execute(
                """INSERT INTO conversations
                   (id, prospect_id, campaign_id, channel, thread_json,
                    intent, stage, status, created_at, updated_at)
                   VALUES (?, NULLIF(?, ''), NULLIF(?, ''), ?, ?, ?, ?, ?, ?, ?)""",
                (
                    convo.id, convo.prospect_id, convo.campaign_id,
                    convo.channel, convo.thread_json(), convo.intent,
                    convo.stage, convo.status, convo.created_at.isoformat(),
                    convo.updated_at.isoformat(),
                ),
            )
            await db.commit()
        return convo.id

    async def get_conversation(self, convo_id: str) -> Conversation | None:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM conversations WHERE id = ?", (convo_id,)
            ) as cursor:
                row = await cursor.fetchone()
                if not row:
                    return None
                d = dict(row)
                d["thread"] = Conversation.thread_from_json(d.pop("thread_json"))
                return Conversation(**d)

    async def get_conversations_by_status(self, status: str) -> list[Conversation]:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT * FROM conversations WHERE status = ?", (status,)
            ) as cursor:
                rows = await cursor.fetchall()
                convos = []
                for r in rows:
                    d = dict(r)
                    d["thread"] = Conversation.thread_from_json(d.pop("thread_json"))
                    convos.append(Conversation(**d))
                return convos

    async def update_conversation(self, convo_id: str, **kwargs):
        """Update whitelisted conversation columns atomically (bumps updated_at)."""
        if not kwargs:
            return
        invalid = set(kwargs) - _CONVERSATION_COLUMNS
        if invalid:
            raise ValueError(f"Invalid conversation column(s): {sorted(invalid)}")
        set_clause = ", ".join(f"{key} = ?" for key in kwargs)
        async with self._connect() as db:
            await db.execute(
                f"UPDATE conversations SET {set_clause}, updated_at = ? WHERE id = ?",
                (*kwargs.values(), _utcnow().isoformat(), convo_id),
            )
            await db.commit()

    # ── Actions Log ──

    async def enregistrer_entreprise_fr(self, *, siren: str, nom: str, idcc: list[str],
                                        idcc_certitude: str, siret_siege: str = "",
                                        industry: str = "", company_size: str = "",
                                        location: str = "", source_url: str = "") -> str:
        """NOWEL RH (phase 5) : crée ou met à jour un compte par son SIREN ; rend son id."""
        idcc_val = list(idcc) if storage.manages_schema(self.db_path) else json.dumps(list(idcc))
        async with self._connect() as db:
            async with db.execute("SELECT id FROM comptes WHERE siren = ?", (siren,)) as cur:
                row = await cur.fetchone()
            if row:
                cid = row[0]
                await db.execute(
                    "UPDATE comptes SET name = ?, siret_siege = NULLIF(?, ''), industry = ?, company_size = ?, "
                    "location = ?, idcc = ?, idcc_certitude = ?, source_url = ?, updated_at = ? WHERE id = ?",
                    (nom, siret_siege, industry, company_size, location, idcc_val, idcc_certitude,
                     source_url, _utcnow().isoformat(), cid))
            else:
                cid = _new_id()
                await db.execute(
                    "INSERT INTO comptes (id, name, siren, siret_siege, industry, company_size, location, "
                    "idcc, idcc_certitude, source, source_url) "
                    "VALUES (?, ?, ?, NULLIF(?, ''), ?, ?, ?, ?, ?, 'sirene', ?)",
                    (cid, nom, siren, siret_siege, industry, company_size, location, idcc_val,
                     idcc_certitude, source_url))
            await db.commit()
        return cid

    async def noter_fait(self, signal_code: str, *, company_id: str = "", prospect_id: str = "",
                         collector: str, evidence_url: str, certitude: str,
                         value_text: str = "", value_num: float | None = None, extrait: str = "") -> str:
        """NOWEL RH (phase 5) : un fait sourcé (lien de vérification) avec sa certitude."""
        if certitude not in ("verifie", "probable", "hypothese"):
            raise ValueError(f"certitude inconnue : {certitude!r}")
        if not evidence_url:
            raise ValueError("un fait sans source n'est pas enregistré")
        obs_id = _new_id()
        async with self._connect() as db:
            await db.execute(
                "INSERT INTO observations (id, company_id, prospect_id, signal_code, collector, value_num, "
                "value_text, confidence, evidence_url, certitude, extrait) "
                "VALUES (?, NULLIF(?, ''), NULLIF(?, ''), ?, ?, ?, ?, ?, ?, ?, ?)",
                (obs_id, company_id, prospect_id, signal_code, collector, value_num, value_text,
                 {"verifie": 1.0, "probable": 0.7, "hypothese": 0.4}[certitude], evidence_url,
                 certitude, extrait))
            await db.commit()
        return obs_id

    async def creer_alerte(self, niveau: str, motif: str, *, compte_id: str = "",
                           personne_id: str = "") -> str:
        """NOWEL RH : une alerte pour Florian (immediat, aujourdhui, semaine, information)."""
        if niveau not in ("immediat", "aujourdhui", "semaine", "information"):
            raise ValueError(f"niveau d'alerte inconnu : {niveau!r}")
        alerte_id = _new_id()
        async with self._connect() as db:
            await db.execute(
                "INSERT INTO alertes (id, niveau, motif, compte_id, personne_id, echeance) "
                "VALUES (?, ?, ?, NULLIF(?, ''), NULLIF(?, ''), ?)",
                (alerte_id, niveau, motif[:500], compte_id, personne_id,
                 _utcnow().isoformat() if niveau == "immediat" else None))
            await db.commit()
        return alerte_id

    async def alertes_ouvertes(self, limit: int = 100) -> list[dict]:
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT id, niveau, motif, compte_id, personne_id, created_at FROM alertes "
                "WHERE resolue_le IS NULL ORDER BY created_at DESC LIMIT ?", (int(limit),)) as cur:
                return [dict(r) for r in await cur.fetchall()]

    async def prospects_recrutement_paie(self) -> list[str]:
        """NOWEL RH : contacts à adresse vérifiée, encore jamais contactés, des comptes à IDCC
        1486 vérifiée qui recrutent en paie (fait OFFRE_EMPLOI_PAIE), sans procédure collective, en métropole."""
        async with self._connect() as db:
            async with db.execute(
                "SELECT p.id FROM personnes p JOIN comptes c ON c.id = p.company_id "
                "WHERE c.idcc_certitude = 'verifie' AND CAST(c.idcc AS TEXT) LIKE '%1486%' "
                "AND p.email_status = 'verified' AND p.status = 'new' "
                "AND c.location NOT LIKE '97%' AND c.location NOT LIKE '98%' "
                "AND EXISTS (SELECT 1 FROM observations o WHERE o.company_id = c.id "
                "            AND o.signal_code = 'OFFRE_EMPLOI_PAIE') "
                "AND NOT EXISTS (SELECT 1 FROM observations o WHERE o.company_id = c.id "
                "                AND o.signal_code = 'PROCEDURE_COLLECTIVE') "
                "ORDER BY p.created_at") as cur:
                return [r[0] for r in await cur.fetchall()]

    async def toucher_activite(self, personne_id: str) -> None:
        """NOWEL RH : une réponse, un envoi ou une demande entrante est une activité."""
        if not personne_id:
            return
        async with self._connect() as db:
            await db.execute("UPDATE personnes SET derniere_activite = ? WHERE id = ?",
                             (_utcnow().isoformat(), personne_id))
            await db.commit()

    # Données qui portent sur une personne, supprimées avec elle (la liste d'opposition n'en fait
    # pas partie : elle est tenue par adresse et par domaine, jamais purgée).
    _PURGE = (("outbox", "prospect_id"), ("conversations", "prospect_id"), ("demandes_entrantes", "prospect_id"),
              ("observations", "prospect_id"), ("relations", "personne_a"), ("relations", "personne_b"),
              ("rendez_vous", "prospect_id"), ("alertes", "personne_id"), ("file_linkedin", "personne_id"))

    async def purger_inactifs(self, mois: int = 24) -> int:
        """NOWEL RH : supprime les personnes sans activité depuis ``mois`` mois et ce qui les
        concerne ; journalisé (nombre, seuil, identifiants), sans données personnelles."""
        if mois < 1:
            raise ValueError("la durée de conservation est d'au moins un mois")
        seuil = (_utcnow() - timedelta(days=round(mois * 30.44))).isoformat()
        async with self._connect() as db:
            async with db.execute("SELECT id FROM personnes WHERE COALESCE(derniere_activite, created_at) < ?",
                                  (seuil,)) as cur:
                ids = [r[0] for r in await cur.fetchall()]
            if not ids:
                return 0
            if storage.manages_schema(self.db_path):
                await db.execute("SELECT set_config('nrh.purge', 'on', true)")
                for pid in ids:   # QA18 : données personnelles retirées du journal (0019)
                    await db.execute("SELECT public.effacer_personne_du_journal(?)", (pid,))
            marques = ", ".join("?" for _ in ids)
            for table, colonne in self._PURGE:
                await db.execute(f"DELETE FROM {table} WHERE {colonne} IN ({marques})", ids)
            await db.execute(f"DELETE FROM personnes WHERE id IN ({marques})", ids)
            await db.commit()
        await self.log_action("purge_contacts", "purge", {"nombre": len(ids), "seuil_mois": mois, "ids": ids})
        return len(ids)

    async def page_de_sourcing(self) -> int:
        """NOWEL RH : la page d'entreprises à lire au prochain sourcing (Postgres ; 1 sur SQLite)."""
        if not storage.manages_schema(self.db_path):
            return 1
        async with self._connect() as db:
            async with db.execute("SELECT valeur FROM parametres WHERE cle = 'sourcing_page'") as cur:
                row = await cur.fetchone()
        try:
            return max(1, int(json.loads(row[0]) if isinstance(row[0], str) else row[0])) if row else 1
        except (TypeError, ValueError):
            return 1

    async def noter_page_de_sourcing(self, page: int) -> None:
        if not storage.manages_schema(self.db_path):
            return
        async with self._connect() as db:
            await db.execute("INSERT INTO parametres (cle, valeur) VALUES ('sourcing_page', CAST(? AS jsonb)) "
                             "ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur, updated_at = now()",
                             (json.dumps(int(page)),))
            await db.commit()

    async def pied_de_message(self) -> str | None:
        """NOWEL RH (0017) : le pied de message enregistré par un administrateur (Postgres),
        seul ajout permis au texte approuvé à l'envoi ; « » s'il n'y en a pas. None sur SQLite
        (pas de règle en base : usage local)."""
        if not storage.manages_schema(self.db_path):
            return None
        async with self._connect() as db:
            async with db.execute("SELECT valeur FROM parametres WHERE cle = 'pied_de_message'") as cur:
                row = await cur.fetchone()
        if row is None:
            return ""
        valeur = row[0]
        if isinstance(valeur, str):
            try:
                valeur = json.loads(valeur)
            except json.JSONDecodeError:
                pass
        return valeur if isinstance(valeur, str) else ""

    async def compte_pour_envoi(self, company_id: str) -> dict | None:
        """NOWEL RH (phase 4) : ce que la garde avant envoi lit d'un compte (exclusion,
        conventions déclarées et leur certitude), ou None sans compte."""
        if not company_id:
            return None
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                "SELECT exclusion, idcc, idcc_certitude FROM comptes WHERE id = ?", (company_id,)
            ) as cursor:
                row = await cursor.fetchone()
        if row is None:
            return None
        idcc = row["idcc"]
        if isinstance(idcc, str):
            try:
                idcc = json.loads(idcc or "[]")
            except json.JSONDecodeError:
                idcc = [idcc]
        return {"exclusion": row["exclusion"] or "", "idcc": [str(i) for i in (idcc or [])],
                "idcc_certitude": row["idcc_certitude"] or "hypothese"}

    async def log_action(self, action_type: str, agent: str, details: dict | None = None):
        async with self._connect() as db:
            await db.execute(
                "INSERT INTO actions_moteur (id, action_type, agent, details_json) VALUES (?, ?, ?, ?)",
                (_new_id(), action_type, agent, json.dumps(details or {})),
            )
            await db.commit()

    # ── Analytics ──

    async def get_campaign_stats(self) -> list[dict]:
        """Get performance stats for each campaign (one indexed pass over conversations)."""
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(
                """SELECT c.id, c.name, c.status, c.prospect_ids_json,
                          COUNT(v.id) as reply_count,
                          SUM(CASE WHEN v.intent = 'interested' THEN 1 ELSE 0 END) as interested_count,
                          SUM(CASE WHEN v.intent = 'objection' THEN 1 ELSE 0 END) as objection_count,
                          SUM(CASE WHEN v.intent = 'not_interested' THEN 1 ELSE 0 END) as not_interested_count
                   FROM campagnes c
                   LEFT JOIN conversations v ON v.campaign_id = c.id
                   WHERE c.status IN ('active', 'completed')
                   GROUP BY c.id
                   ORDER BY c.created_at DESC"""
            ) as cursor:
                rows = await cursor.fetchall()
                stats = []
                for r in rows:
                    d = dict(r)
                    for key in ("interested_count", "objection_count", "not_interested_count"):
                        d[key] = d[key] or 0
                    prospect_ids = json.loads(d.get("prospect_ids_json") or "[]")
                    d["leads_count"] = len(prospect_ids)
                    d["reply_rate"] = (
                        round(d["reply_count"] / len(prospect_ids) * 100, 1)
                        if prospect_ids else 0
                    )
                    stats.append(d)
                return stats

    async def get_intent_distribution(self) -> dict[str, int]:
        """Count conversations by intent."""
        async with self._connect() as db:
            async with db.execute(
                "SELECT intent, COUNT(*) FROM conversations WHERE intent != '' GROUP BY intent"
            ) as cursor:
                rows = await cursor.fetchall()
                return {row[0]: row[1] for row in rows}

    async def get_stage_distribution(self) -> dict[str, int]:
        """Count conversations by sales stage."""
        async with self._connect() as db:
            async with db.execute(
                "SELECT stage, COUNT(*) FROM conversations WHERE stage != '' GROUP BY stage"
            ) as cursor:
                rows = await cursor.fetchall()
                return {row[0]: row[1] for row in rows}

    # ── Usage Tracking ──

    async def get_usage_today(self, provider: str = "claude") -> int:
        """Brain calls made today on one provider's subscription."""
        column = _USAGE_LOG_COLUMN[provider]
        today = date.today().isoformat()
        async with self._connect() as db:
            async with db.execute(
                f"SELECT {column} FROM consommation_jour WHERE date = ?", (today,)
            ) as cursor:
                row = await cursor.fetchone()
                return (row[0] or 0) if row else 0

    async def increment_usage(self, provider: str = "claude"):
        column = _USAGE_LOG_COLUMN[provider]
        today = date.today().isoformat()
        async with self._connect() as db:
            await db.execute(
                f"""INSERT INTO consommation_jour (id, date, {column})
                   VALUES (?, ?, 1)
                   ON CONFLICT(date) DO UPDATE SET {column} = consommation_jour.{column} + 1""",
                (_new_id(), today),
            )
            await db.commit()

    # ── Per-call usage accounting (usage_events) ──

    async def record_usage_event(
        self,
        *,
        agent: str = "",
        task: str = "",
        session_id: str = "",
        request_key: str = "",
        model: str = "",
        input_tokens: int = 0,
        output_tokens: int = 0,
        cache_read_tokens: int = 0,
        cache_creation_tokens: int = 0,
        cost_usd: float = 0.0,
        duration_ms: int = 0,
        num_turns: int = 0,
        is_error: bool = False,
        source: str = "result_json",
        created_at: str | None = None,
        provider: str = "claude",
    ) -> bool:
        """Insert one usage row (one model within one brain call).

        Returns False when the row was skipped as a duplicate (request_key
        uniqueness makes transcript reconciliation idempotent).
        """
        if provider not in BRAIN_PROVIDERS:
            raise ValueError(f"unknown brain provider: {provider!r}")
        async with self._connect() as db:
            cursor = await db.execute(
                """INSERT INTO consommation
                   (id, created_at, agent, task, session_id, request_key, model,
                    input_tokens, output_tokens, cache_read_tokens,
                    cache_creation_tokens, cost_usd, duration_ms, num_turns,
                    is_error, source, provider)
                   VALUES (?, COALESCE(?, CURRENT_TIMESTAMP), ?, ?, ?, NULLIF(?, ''), ?,
                           ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT DO NOTHING""",
                (
                    _new_id(), created_at, agent, task, session_id, request_key,
                    model, int(input_tokens or 0), int(output_tokens or 0),
                    int(cache_read_tokens or 0), int(cache_creation_tokens or 0),
                    float(cost_usd or 0.0), int(duration_ms or 0),
                    int(num_turns or 0), bool(is_error), source, provider,
                ),
            )
            await db.commit()
            return cursor.rowcount > 0

    _USAGE_SUM = (
        "COUNT(DISTINCT CASE WHEN session_id != '' THEN session_id ELSE id END) AS calls, "
        "SUM(input_tokens) AS input_tokens, "
        "SUM(output_tokens) AS output_tokens, "
        "SUM(cache_read_tokens) AS cache_read_tokens, "
        "SUM(cache_creation_tokens) AS cache_creation_tokens, "
        "SUM(cost_usd) AS cost_usd"
    )

    @staticmethod
    def _usage_row_to_dict(row: aiosqlite.Row) -> dict:
        d = dict(row)
        for key, value in d.items():
            if value is None and key != "period":
                d[key] = 0
        if "cost_usd" in d:
            d["cost_usd"] = round(float(d["cost_usd"] or 0.0), 6)
        return d

    async def _usage_grouped(self, group_expr: str, alias: str, days: int) -> list[dict]:
        sql = (
            f"SELECT {group_expr} AS {alias}, {self._USAGE_SUM} "
            f"FROM consommation "
            f"WHERE created_at >= datetime('now', ?) "
            f"GROUP BY {alias} ORDER BY cost_usd DESC"
        )
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(sql, (f"-{int(days)} days",)) as cursor:
                return [self._usage_row_to_dict(r) for r in await cursor.fetchall()]

    async def usage_by_agent(self, days: int = 30) -> list[dict]:
        return await self._usage_grouped(
            "CASE WHEN agent = '' THEN 'other' ELSE agent END", "agent", days
        )

    async def usage_by_task(self, days: int = 30) -> list[dict]:
        return await self._usage_grouped(
            "CASE WHEN task = '' THEN 'other' ELSE task END", "task", days
        )

    async def usage_by_model(self, days: int = 30) -> list[dict]:
        return await self._usage_grouped(
            "CASE WHEN model = '' THEN 'unknown' ELSE model END", "model", days
        )

    async def usage_by_provider(self, days: int = 30) -> list[dict]:
        return await self._usage_grouped("provider", "provider", days)

    async def usage_by_day(self, days: int = 30) -> list[dict]:
        sql = (
            f"SELECT date(created_at) AS day, {self._USAGE_SUM} "
            f"FROM consommation "
            f"WHERE created_at >= datetime('now', ?) "
            f"GROUP BY day ORDER BY day ASC"
        )
        async with self._connect() as db:
            db.row_factory = storage.ligne
            async with db.execute(sql, (f"-{int(days)} days",)) as cursor:
                return [self._usage_row_to_dict(r) for r in await cursor.fetchall()]

    async def usage_totals(self) -> dict:
        """Rollups for today / last 7 days / last 30 days (UTC)."""
        totals = {}
        async with self._connect() as db:
            db.row_factory = storage.ligne
            for label, where in (
                ("today", "date(created_at) = date('now')"),
                ("week", "created_at >= datetime('now', '-7 days')"),
                ("month", "created_at >= datetime('now', '-30 days')"),
            ):
                async with db.execute(
                    f"SELECT {self._USAGE_SUM} FROM consommation WHERE {where}"
                ) as cursor:
                    row = await cursor.fetchone()
                    totals[label] = self._usage_row_to_dict(row) if row else {}
        return totals

    # ── Summary for Decision Making ──

    async def get_state_summary(self) -> dict:
        prospect_counts = await self.count_prospects_by_status()
        today = date.today().isoformat()
        async with self._connect() as db:
            async with db.execute(
                """SELECT
                     SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END),
                     SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END)
                   FROM campagnes"""
            ) as cursor:
                row = await cursor.fetchone()
                draft_campaigns = row[0] or 0
                active_campaigns = row[1] or 0
            async with db.execute(
                "SELECT COUNT(*) FROM conversations WHERE status = 'open'"
            ) as cursor:
                open_conversations = (await cursor.fetchone())[0]
            async with db.execute(
                "SELECT COUNT(*) FROM conversations WHERE status = 'needs_human' AND intent = 'ooo'"
            ) as cursor:
                auto_reply_handoffs = (await cursor.fetchone())[0]
            async with db.execute(
                "SELECT claude_calls FROM consommation_jour WHERE date = ?", (today,)
            ) as cursor:
                usage_row = await cursor.fetchone()
                usage_today = (usage_row[0] or 0) if usage_row else 0

        return {
            "prospects": prospect_counts,
            # The 'new' prospects the Writer can act on. A guessed or invalid
            # address stays 'new' forever, so deciding from the raw count
            # would keep choosing write_campaign with nothing to write.
            "writable_prospects": await self.count_writable_prospects(),
            # Unusable ones found in the last day: the heartbeat pauses
            # prospecting for the day when these alone fill the backlog.
            "recent_unusable_prospects": await self.count_recent_unusable_prospects(),
            "draft_campaigns": draft_campaigns,
            "active_campaigns": active_campaigns,
            # The kill switch: native sending stages nothing while it's set.
            "sending_paused": bool(await self.get_setting("sending_paused")),
            "open_conversations": open_conversations,
            "auto_reply_handoffs": auto_reply_handoffs,
            "usage_today": usage_today,  # Claude calls (kept for compatibility)
            "usage_today_by_provider": {"claude": usage_today},
            # Companies discovered but not yet read. The heartbeat profiles
            # these every cycle — it is free, so it never competes with the
            # Claude budget the rest of the loop is rationing.
            "unprofiled": await self.count_companies_needing_profile(),
        }

