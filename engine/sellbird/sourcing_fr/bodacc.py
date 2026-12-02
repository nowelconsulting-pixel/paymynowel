# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Annonces BODACC (https://bodacc-datadila.opendatasoft.com), publiques, sans clé.

Usage : écarter une entreprise sous procédure collective récente (on n'écrit pas à une
entreprise en redressement ou en liquidation), et garder le lien de vérification.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import date, timedelta

import httpx

from sellbird.sourcing_fr.limiteur import LIMITEUR

URL = "https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records"


@dataclass
class Annonce:
    id: str
    famille: str
    date: str
    lien: str


async def annonces(siren: str, client: httpx.AsyncClient | None = None, limiteur=LIMITEUR,
                   essais: int = 5) -> list[Annonce]:
    if not (siren.isdigit() and len(siren) == 9):
        raise ValueError(f"SIREN invalide : {siren!r}")
    params = {"where": f'registre like "{siren}"', "limit": 50, "order_by": "dateparution desc",
              "select": "id,familleavis,dateparution,url_complete"}
    propre = client is None
    client = client or httpx.AsyncClient(timeout=25)
    try:
        for essai in range(essais):
            await limiteur.attendre()
            try:
                reponse = await client.get(URL, params=params)
            except httpx.TransportError:
                if essai == essais - 1:
                    raise
                await asyncio.sleep(1 + 2 * essai)
                continue
            if reponse.status_code == 429 or reponse.status_code >= 500:
                await asyncio.sleep(1 + 2 * essai)
                continue
            break
        reponse.raise_for_status()
        return [Annonce(id=r["id"], famille=r.get("familleavis") or "", date=r.get("dateparution") or "",
                        lien=r.get("url_complete") or "") for r in reponse.json().get("results") or []]
    finally:
        if propre:
            await client.aclose()


def procedure_collective_recente(liste: list[Annonce], depuis_mois: int = 36, aujourd_hui: date | None = None):
    """La procédure collective publiée depuis ``depuis_mois`` mois, la plus récente, ou None."""
    limite = (aujourd_hui or date.today()) - timedelta(days=30 * depuis_mois)
    for a in liste:
        if a.famille == "collective" and a.date and date.fromisoformat(a.date) >= limite:
            return a
    return None
