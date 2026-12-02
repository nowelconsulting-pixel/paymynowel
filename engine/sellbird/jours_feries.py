# Créé par NOWEL RH, 2026-12-02 (voir CHANGELOG-NOWEL-RH.md).
"""Jours fériés français (API publique Nager.Date, sans clé) : aucun envoi ni relance ces jours-là.

Les messages dus restent dans la file et partent au premier jour ouvré suivant : le Sender ne
les touche pas, il attend. La liste de l'année est gardée en base (reglages_moteur) : un appel par
an. Si l'API ne répond pas et que rien n'est en cache, les 8 fériés à date fixe servent de repli.
"""

from __future__ import annotations

import json
from datetime import date

import httpx

URL = "https://date.nager.at/api/v3/PublicHolidays/{annee}/FR"
# shortcut: le repli ignore les fériés mobiles (lundi de Pâques, Ascension, lundi de Pentecôte) ;
# suffisant quand Nager.Date est injoignable un jour donné, à étendre si l'API devient indisponible durablement.
FIXES = ("01-01", "05-01", "05-08", "07-14", "08-15", "11-01", "11-11", "12-25")


async def feries(state, annee: int, client: httpx.AsyncClient | None = None) -> set[str]:
    cle = f"feries:FR:{annee}"
    garde = await state.get_setting(cle)
    if garde:
        return set(json.loads(garde))
    propre = client is None
    client = client or httpx.AsyncClient(timeout=15)
    try:
        r = await client.get(URL.format(annee=annee))
        r.raise_for_status()
        # Seuls les fériés nationaux (counties vide) : l'Alsace-Moselle a les siens, hors pilote.
        jours = sorted(j["date"] for j in r.json() if not j.get("counties"))
    except (httpx.HTTPError, ValueError, KeyError):
        return {f"{annee}-{d}" for d in FIXES}          # rien en cache : repli, et on réessaiera
    finally:
        if propre:
            await client.aclose()
    await state.set_setting(cle, json.dumps(jours))
    return set(jours)


async def est_ferie(state, jour: date, client: httpx.AsyncClient | None = None) -> bool:
    return jour.isoformat() in await feries(state, jour.year, client)
