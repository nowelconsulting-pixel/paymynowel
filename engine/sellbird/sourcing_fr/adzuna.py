# Créé par NOWEL RH, 2026-12-02 (voir CHANGELOG-NOWEL-RH.md).
"""Second capteur du signal « recrutement paie » : API Adzuna, offres d'emploi en France.

Prêt à brancher : sans identifiants (ADZUNA_APP_ID et ADZUNA_APP_KEY, fournis par Florian,
jamais dans le dépôt), l'adaptateur est désactivé et le dit. Jusque-là, il n'est exercé qu'en
test, avec un transport simulé : aucun appel réel.

Adzuna ne donne pas de SIRET : une offre est rattachée à une entreprise par son nom.
"""

from __future__ import annotations

import os

import httpx

from sellbird.sourcing_fr.france_travail import _PAIE, MOTS_CLES, Offre, par_un_cabinet
from sellbird.sourcing_fr.limiteur import LIMITEUR

RECHERCHE = "https://api.adzuna.com/v1/api/jobs/fr/search/1"


class Adzuna:
    def __init__(self, app_id: str | None = None, app_key: str | None = None,
                 transport: httpx.AsyncBaseTransport | None = None, limiteur=LIMITEUR):
        self.app_id = app_id if app_id is not None else os.getenv("ADZUNA_APP_ID", "")
        self.app_key = app_key if app_key is not None else os.getenv("ADZUNA_APP_KEY", "")
        self._transport = transport
        self._limiteur = limiteur

    @property
    def branche(self) -> bool:
        return bool(self.app_id and self.app_key)

    async def offres_paie(self) -> list[Offre]:
        """Les offres d'emploi paie en cours en France."""
        if not self.branche:
            raise RuntimeError("Adzuna n'est pas branché : identifiants manquants (ADZUNA_APP_ID, ADZUNA_APP_KEY).")
        offres: dict[str, Offre] = {}
        async with httpx.AsyncClient(timeout=20, transport=self._transport) as client:
            for mots in MOTS_CLES:
                await self._limiteur.attendre()
                r = await client.get(RECHERCHE, params={
                    "app_id": self.app_id, "app_key": self.app_key, "what_phrase": mots,
                    "results_per_page": 50, "max_days_old": 60})
                r.raise_for_status()
                for o in r.json().get("results") or []:
                    if not _PAIE.search(o.get("title") or ""):
                        continue
                    if par_un_cabinet((o.get("company") or {}).get("display_name") or "", o.get("description") or ""):
                        continue
                    oid = f"adzuna-{o['id']}"
                    offres[oid] = Offre(
                        id=oid, intitule=o.get("title") or "",
                        entreprise=(o.get("company") or {}).get("display_name") or "", siret="",
                        date=o.get("created") or "", lien=o.get("redirect_url") or "", source="adzuna")
        return list(offres.values())
