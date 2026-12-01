# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md). Repris du module de mode d'envoi
# de Sellbird 0.5.0 (AGPL-3.0), dont le reste est retiré en phase 4 (inventaire n° 21).
"""Why sending is held, in plain words, for Today and `sellbird status`."""


SIGNATURE_HOLD_PREFIX = "email signature: "


def held_message(hold: dict, waiting: int) -> tuple[str, str]:
    """What Today and `sellbird status` say while sending is held because
    replies couldn't all be read or handled: (title, detail)."""
    reason = str(hold.get("reason") or "replies couldn't all be read").strip().rstrip(".")
    low = reason.lower()
    emails = "1 email is waiting" if waiting == 1 else f"{waiting} emails are waiting"
    if low.startswith(SIGNATURE_HOLD_PREFIX):
        return ("Sellbird isn't sending: your email logo can't be used",
                f"{reason[len(SIGNATURE_HOLD_PREFIX):]}. Fix the file, or clear "
                f"channels.email.signature.logo to send plain text. {emails}.")
    if low.startswith("a reply from"):
        # The inbox was read; handling one reply failed. Its text and the
        # sender's address are no guide to a fix, so match nothing in it.
        title = "Sellbird isn't sending: it couldn't handle a reply"
        fix = "Sellbird tries again every cycle; if this lasts, check the log."
    else:
        title = "Sellbird isn't sending: it couldn't read your inbox"
        # Only the providers' own messages name a fix.
        if "sellbird gmail auth" in low:
            fix = "Run `sellbird gmail auth` to sign in again."
        elif "sellbird microsoft auth" in low:
            fix = "Run `sellbird microsoft auth` to sign in again."
        elif "refusing a partial read" in low:
            fix = ("The mailbox got more mail in the last week than Sellbird reads, so it can't "
                   "be sure it saw every reply. Send from a dedicated mailbox, or archive old mail.")
        else:
            fix = "Sellbird tries again every cycle; if this lasts, check the log."
    return (title,
            f"{reason}. {fix} {emails}: replies are read first, so an opt-out "
            f"stops its follow-up before anything goes. Held since "
            f"{str(hold.get('since', '?'))[:16].replace('T', ' ')} UTC.")
