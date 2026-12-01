# Créé par NOWEL RH, 2026-11-30 (voir CHANGELOG-NOWEL-RH.md).
"""Normalisation des numéros de téléphone (format E.164).

Repris tel quel de ``sellbird/consent.py`` (Sellbird 0.5.0, AGPL-3.0) lors du
retrait des SMS et des consentements (inventaire n° 35) : les demandes
entrantes (``leads.py``) s'en servent pour rapprocher un numéro d'une personne.
"""

from __future__ import annotations

import re


def normalise_phone(value, default_country: str = "1") -> str:
    """A number in E.164 form ("+13035550119"), or '' when it isn't one.

    A number without a country code is read as ``default_country``'s."""
    raw = str(value or "").strip()
    if not raw:
        return ""
    plus = raw.startswith("+")
    digits = re.sub(r"\D", "", raw)
    if raw.startswith("00") and not plus:
        digits, plus = digits[2:], True
    if not plus:
        cc = re.sub(r"\D", "", str(default_country or "1"))
        if cc == "1" and len(digits) == 11 and digits.startswith("1"):
            digits = digits[1:]
        if cc == "1" and len(digits) != 10:
            return ""
        digits = cc + digits.lstrip("0") if cc != "1" else cc + digits
    if not 8 <= len(digits) <= 15 or digits.startswith("0"):
        return ""
    return "+" + digits
