# Modifié par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Deterministic pre-send gate — the last line before an email leaves.

LLM instructions are a floor, not a guarantee. Every outgoing email passes
these non-LLM checks at send time; a failure blocks the send and records
why, so a bad generation can never reach a prospect. This is the pattern
the surviving commercial AI-SDR vendors converged on after the 2025
autonomous-agent flameouts: constraints in the prompt, verification in
code.
"""

import re
import unicodedata
from dataclasses import dataclass, field

# Spam-filter and AI-tell phrases that must never appear in outgoing mail.
# Mirrors prompts/writer.md; enforced here because prompts can be ignored.
BANNED_PHRASES = (
    "act now", "buy now", "click here", "click below", "limited time",
    "limited offer", "exclusive deal", "special offer", "risk-free",
    "no obligation", "100% free", "make money", "double your",
    "guaranteed results", "winner", "congratulations",
    "i hope this finds you well", "hope this email finds you well",
    "i hope this email finds you", "picture this", "what if i told you",
    "in today's fast-paced world", "game-changer", "game changer",
    "cutting-edge solution", "revolutionize your", "unlock your",
    "supercharge your", "as an ai", "i'm an ai", "i am an ai",
    "as a language model",
)

MAX_SUBJECT_LEN = 90
MAX_BODY_WORDS = 220        # hard ceiling; sequences aim far lower
MAX_LINKS = 1

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")
MERGE_TAG_RE = re.compile(r"\{\{\s*\w+\s*\}\}|\{\s*\w+\s*\}(?!\})")
URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)

DELIVERABLE_STATUSES = {"verified", "risky"}


@dataclass
class GateResult:
    ok: bool
    reasons: list[str] = field(default_factory=list)

    def __bool__(self):
        return self.ok


# Characters that survive .strip() and make an entry quietly match nothing.
_INVISIBLE_RE = re.compile("[\u00ad\u200b-\u200d\u2060\ufeff]")
_DNC_DOMAIN_RE = re.compile(r"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$")
_DNC_LOCAL_RE = re.compile(r"^[a-z0-9._%+'-]+$")


def _clean_text(raw) -> str:
    text = unicodedata.normalize("NFKC", str(raw or ""))
    return _INVISIBLE_RE.sub("", text).replace("\u3002", ".")


def _dnc_domain(value: str) -> str:
    domain = value.split(":", 1)[0].strip().strip(".")
    if domain.startswith("www."):
        domain = domain[4:]
    try:
        domain = domain.encode("idna").decode("ascii")
    except UnicodeError:
        return ""
    return domain if _DNC_DOMAIN_RE.match(domain) else ""


def do_not_contact_entry(raw) -> str:
    """One do-not-contact entry as an address or a bare domain, or "" when
    it names neither.

    People paste what the browser shows, so "https://www.acme.example/about",
    "mailto:jane@acme.example", "*.acme.example", "*@acme.example" and
    "acme.example:443" all reduce to what they name. Left alone, each would
    quietly match nothing. An international domain becomes its ASCII form,
    the one recipient addresses carry.
    """
    entry = _clean_text(raw).strip().lower()
    entry = re.sub(r"^(?:[a-z][a-z0-9+.-]*://|mailto:)", "", entry)
    entry = re.split(r"[/?#]", entry, maxsplit=1)[0]
    entry = re.sub(r"^(?:\*@|\*\.|@)", "", entry)
    if "@" in entry:
        local, _, domain = entry.rpartition("@")
        domain = _dnc_domain(domain)
        if not domain or not _DNC_LOCAL_RE.match(local):
            return ""
        return f"{local}@{domain}"
    return _dnc_domain(entry)


def do_not_contact_entries(raw) -> list[str]:
    """Every entry one configured string holds. Commas, semicolons and spaces
    separate entries; "Jane Doe <jane@acme.example>" is that address.
    Raises ValueError for a piece that is neither an address nor a domain:
    an entry that silently matches nothing leaves the user believing a
    company is protected when it isn't."""
    text = _clean_text(raw)
    parts = re.findall(r"<([^<>\s]+@[^<>\s]+)>", text) or re.split(r"[\s,;]+", text)
    found = []
    for part in parts:
        if not part.strip():
            continue
        entry = do_not_contact_entry(part)
        if not entry:
            raise ValueError(f"'{part.strip()}' is not an email address or a domain")
        found.append(entry)
    return found


def do_not_contact_match(to_email: str, entries) -> str:
    """The do-not-contact entry ``to_email`` matches, or "".

    An entry with an "@" is one address, plus-tags included ("jane@" also
    covers "jane+news@"). Anything else is a domain and covers its
    subdomains, matched on a label boundary so "acme.example" blocks
    "mail.acme.example" without also blocking "notacme.example" — a suffix
    test without that boundary is the classic way a blocklist overreaches.

    Entries are expected already normalised by ComplianceConfig; this
    normalises anyway so a hand-built tuple behaves the same way.
    """
    address = (to_email or "").strip().lower()
    if "@" not in address or not entries:
        return ""
    local, _, host = address.rpartition("@")
    host = _host(host)
    base_local = local.split("+", 1)[0]
    for raw in entries:
        entry = do_not_contact_entry(raw)
        if not entry:
            continue
        if "@" in entry:
            e_local, _, e_host = entry.rpartition("@")
            if e_host == host and e_local in (local, base_local):
                return entry
        elif host == entry or host.endswith("." + entry):
            return entry
    return ""


def do_not_contact_domain_match(domain: str, entries) -> str:
    """The do-not-contact entry ``domain`` belongs to, or "".

    Only domain entries count here. An address entry bars one mailbox, not
    the company behind it: "jane@acme.example" says don't email Jane, so
    acme.example stays discoverable and a colleague can still be reached.
    Excluding a whole company on the strength of one address would shrink
    the pool in a way nobody asked for, and silently.

    The domain test is the one in ``do_not_contact_match``: a label
    boundary, so "acme.example" covers "mail.acme.example" and leaves
    "notacme.example" — a different company — alone.
    """
    host = _host(domain or "")
    if not host or "@" in host or not entries:
        return ""
    for raw in entries:
        entry = do_not_contact_entry(raw)
        if not entry or "@" in entry:
            continue
        if host == entry or host.endswith("." + entry):
            return entry
    return ""


def pre_send_check(
    to_email: str,
    subject: str,
    body: str,
    prospect=None,
    allow_risky: bool = False,
    kind: str = "sequence",
    postal_address: str = "",
    do_not_contact=(),
) -> GateResult:
    """Run every deterministic check. Returns ok=False with reasons on any hit.

    postal_address: when set, a cold (sequence) email must carry it (CAN-SPAM).
    do_not_contact: addresses and domains that must never be emailed at all.
    """
    reasons: list[str] = []
    subject = (subject or "").strip()
    body = (body or "").strip()
    to_email = (to_email or "").strip().lower()

    # Recipient sanity
    if not EMAIL_RE.match(to_email):
        reasons.append(f"invalid recipient address '{to_email}'")
    # Deliberately not limited to kind == "sequence": a reply is still contact,
    # and a list that lets automated replies through is not a do-not-contact
    # list. The operator can still answer by hand.
    blocked = do_not_contact_match(to_email, do_not_contact)
    if blocked:
        reasons.append(f"'{blocked}' is on the do-not-contact list")
    if prospect is not None:
        if (prospect.email or "").strip().lower() != to_email:
            reasons.append("recipient does not match the prospect record")
        allowed = DELIVERABLE_STATUSES if allow_risky else {"verified"}
        # Replies go back to someone who emailed US — deliverability proven.
        if kind == "sequence" and (prospect.email_status or "guess") not in allowed:
            reasons.append(
                f"email_status '{prospect.email_status or 'guess'}' is not deliverable"
            )

    # Content sanity
    if not subject:
        reasons.append("empty subject")
    if not body:
        reasons.append("empty body")
    if len(subject) > MAX_SUBJECT_LEN:
        reasons.append(f"subject too long ({len(subject)} > {MAX_SUBJECT_LEN})")
    word_count = len(body.split())
    if word_count > MAX_BODY_WORDS:
        reasons.append(f"body too long ({word_count} words > {MAX_BODY_WORDS})")

    # Unrendered merge tags — the classic mass-mail embarrassment
    leftover = MERGE_TAG_RE.findall(subject + " " + body)
    if leftover:
        reasons.append(f"unrendered merge tags: {sorted(set(leftover))[:3]}")

    # Banned phrases (spam triggers + AI tells)
    lowered = (subject + " " + body).lower()
    hits = [p for p in BANNED_PHRASES if p in lowered]
    if hits:
        reasons.append(f"banned phrases: {hits[:3]}")

    # Link budget: cold email with links goes to spam
    links = URL_RE.findall(body)
    if len(links) > MAX_LINKS:
        reasons.append(f"too many links ({len(links)} > {MAX_LINKS})")

    if kind == "sequence" and postal_address.strip() and postal_address.strip() not in body:
        reasons.append("postal address footer missing")

    # No HTML — Sellbird sends plain text only
    if re.search(r"<\s*(html|body|div|table|img|a)\b", body, re.IGNORECASE):
        reasons.append("HTML markup in body (plain text only)")

    return GateResult(ok=not reasons, reasons=reasons)


def _host(value: str) -> str:
    h = (value or "").strip().strip(".").lower()
    return h[4:] if h.startswith("www.") else h


# ── Contrôle humain (NOWEL RH, phase 4) ────────────────────────────────────
#
# Aucun message ne part sans accord humain enregistré (qui, quand) : le pilote
# automatique de Sellbird et sa relecture des messages que personne n'avait
# validés sont retirés (inventaire n° 21, docs/decisions/2026-12-01-controle-humain.md).

# Étiquettes qui ne nomment pas un humain : « earlier » = accord dont l'auteur n'est pas connu.
NOT_A_HUMAN = frozenset({"", "autopilot", "earlier"})

NO_HUMAN_APPROVAL = "aucun accord humain enregistré (qui et quand)"
NO_INFORMATION_NOTICE = "sans mention d'information (ligne d'opposition absente)"
ACCOUNT_EXCLUDED = "compte exclu"
IDCC_NOT_CONFIRMED = "convention collective non confirmée"
IDCC_REQUIRED = "prospection réservée aux comptes à convention collective vérifiée"
FOOTER_MISMATCH = "pied de message différent de celui enregistré (mention d'information)"


def human_approval_problem(item: dict) -> str:
    """Pourquoi l'accord de ce message n'est pas un accord humain enregistré, ou ""."""
    who = str(item.get("approved_by") or "").strip()
    if who in NOT_A_HUMAN or not item.get("valide_le"):
        return f"{NO_HUMAN_APPROVAL} (approved_by={who or 'vide'})"
    return ""


def human_control_problems(item: dict, outgoing_body: str, opt_out_line: str,
                           account: dict | None = None,
                           idcc_required: bool = False) -> list[tuple[str, str]]:
    """Ce qui interdit l'envoi au titre du contrôle humain, en (statut, motif).

    - sans accord humain enregistré : le message revient « à valider » ;
    - sans mention d'information : un message de prospection doit porter la ligne
      d'opposition (compliance.opt_out_line) ; il revient « à valider » ;
    - compte exclu (client, refus, concurrent) : le message est annulé ;
    - convention déclarée mais non vérifiée : le message serait fondé sur une convention
      non confirmée ; il revient « à valider » ;
    - avec ``idcc_required`` (QA12) : un message de prospection vers un compte sans IDCC
      vérifiée revient « à valider ».
    Les oppositions (adresse ou domaine) sont contrôlées avant, par Sender._blocked.
    """
    problems: list[tuple[str, str]] = []
    approval = human_approval_problem(item)
    if approval:
        problems.append(("pending_review", approval))
    if item.get("kind", "sequence") == "sequence":
        line = (opt_out_line or "").strip()
        if not line or line not in (outgoing_body or ""):
            problems.append(("pending_review", NO_INFORMATION_NOTICE))
    if idcc_required and item.get("kind", "sequence") == "sequence" and not (
            account and account.get("idcc") and account.get("idcc_certitude") == "verifie"):
        # QA12 : en prospection sortante, seulement un compte à IDCC vérifiée.
        problems.append(("pending_review", IDCC_REQUIRED))
    if account:
        if account.get("exclusion"):
            problems.append(("cancelled", f"{ACCOUNT_EXCLUDED} ({account['exclusion']})"))
        if account.get("idcc") and account.get("idcc_certitude") != "verifie":
            problems.append(("pending_review",
                             f"{IDCC_NOT_CONFIRMED} ({', '.join(account['idcc'])} : "
                             f"{account.get('idcc_certitude') or 'hypothese'})"))
    return problems
