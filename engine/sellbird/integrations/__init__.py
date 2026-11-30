# Modifié par NOWEL RH, 2026-11-30 (voir CHANGELOG-NOWEL-RH.md).
"""External integrations: LinkedIn, email discovery, calendar.

Submodules are intentionally NOT imported here so that optional heavy
dependencies (playwright, dnspython, aiosmtplib) are only loaded by the
agents that actually use them.
"""

__all__ = ["linkedin", "email_finder", "calendar"]
