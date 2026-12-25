# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Signal « offre d'emploi paie » : API Offres d'emploi v2 de France Travail.

Prêt à brancher : sans identifiants (FRANCE_TRAVAIL_CLIENT_ID et FRANCE_TRAVAIL_CLIENT_SECRET,
fournis par Florian, jamais dans le dépôt), l'adaptateur est désactivé et le dit. Jusque-là,
il n'est exercé qu'en test, avec un transport simulé : aucun appel réel.

Une offre compte si son intitulé parle de paie (gestionnaire de paie, assistant RH paie…).
Elle est rattachée à une entreprise par son SIRET quand l'offre le donne, sinon par son nom.
"""

from __future__ import annotations

import os
import re
import unicodedata
from dataclasses import dataclass

import httpx

from sellbird.sourcing_fr.limiteur import LIMITEUR

JETON = "https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=%2Fpartenaire"
RECHERCHE = "https://api.francetravail.io/partenaire/offresdemploi/v2/offres/search"
PORTEE = "api_offresdemploiv2 o2dsoffre"
MOTS_CLES = ("gestionnaire paie", "assistant paie", "assistante RH paie", "responsable paie")
_PAIE = re.compile(r"\bpaie\b|\bpayroll\b", re.IGNORECASE)
# Annonce passée par un cabinet de recrutement ou une agence d'intérim : l'employeur final n'est pas nommé.
_CABINET_TEXTE = re.compile(r"notre client|pour le compte d|cabinet de recrutement|agence d.(?:emploi|int[ée]rim)|"
                            r"mission d.int[ée]rim|en int[ée]rim", re.IGNORECASE)
_CABINET_NOM = re.compile(r"int[ée]rim|recrutement|recruitment|recruiting|staffing|\bhays\b|robert half|expectra|"
                          r"adecco|randstad|manpower|page personnel|michael page|robert walters|\bfed\b|\bspring\b|"
                          r"synergie|\bcrit\b|proman|\bstart people|\bactual\b|samsic emploi|\bmenway\b", re.IGNORECASE)


def par_un_cabinet(entreprise: str, description: str = "") -> bool:
    """L'annonce vient d'un cabinet de recrutement ou d'une agence d'intérim (shortcut: liste de noms à compléter
    quand un nouveau cabinet passe le filtre)."""
    return bool(_CABINET_NOM.search(entreprise or "") or _CABINET_TEXTE.search(description or ""))


@dataclass
class Offre:
    id: str
    intitule: str
    entreprise: str
    siret: str
    date: str
    lien: str
    source: str = "france_travail"


def _normaliser(nom: str) -> str:
    nom = unicodedata.normalize("NFKD", nom or "").encode("ascii", "ignore").decode().lower()
    nom = re.sub(r"\b(sas|sasu|sarl|sa|eurl|sci|snc)\b", " ", nom)
    return re.sub(r"[^a-z0-9]+", " ", nom).strip()


class FranceTravail:
    def __init__(self, client_id: str | None = None, client_secret: str | None = None,
                 transport: httpx.AsyncBaseTransport | None = None, limiteur=LIMITEUR):
        self.client_id = client_id if client_id is not None else os.getenv("FRANCE_TRAVAIL_CLIENT_ID", "")
        self.client_secret = (client_secret if client_secret is not None
                              else os.getenv("FRANCE_TRAVAIL_CLIENT_SECRET", ""))
        self._transport = transport
        self._limiteur = limiteur
        self._jeton = ""

    @property
    def branche(self) -> bool:
        return bool(self.client_id and self.client_secret)

    async def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=20, transport=self._transport)

    async def _authentifier(self, client: httpx.AsyncClient) -> str:
        await self._limiteur.attendre()
        r = await client.post(JETON, data={"grant_type": "client_credentials", "client_id": self.client_id,
                                           "client_secret": self.client_secret, "scope": PORTEE})
        if r.status_code >= 400:  # la réponse dit pourquoi (invalid_client, invalid_scope…) et ne contient aucun secret
            raise RuntimeError(f"France Travail refuse l'accès ({r.status_code}) : {r.text[:300]}")
        return r.json()["access_token"]

    async def offres_paie(self, departement: str = "") -> list[Offre]:
        """Les offres d'emploi paie en cours (toute la France, ou un département)."""
        if not self.branche:
            raise RuntimeError("France Travail n'est pas branché : identifiants manquants "
                               "(FRANCE_TRAVAIL_CLIENT_ID, FRANCE_TRAVAIL_CLIENT_SECRET).")
        offres: dict[str, Offre] = {}
        async with await self._client() as client:
            self._jeton = self._jeton or await self._authentifier(client)
            for mots in MOTS_CLES:
                params = {"motsCles": mots, "range": "0-149"}
                if departement:
                    params["departement"] = departement
                await self._limiteur.attendre()
                r = await client.get(RECHERCHE, params=params,
                                     headers={"Authorization": f"Bearer {self._jeton}"})
                if r.status_code == 204:
                    continue
                r.raise_for_status()
                for o in r.json().get("resultats") or []:
                    if not _PAIE.search(o.get("intitule") or ""):
                        continue
                    ent = o.get("entreprise") or {}
                    if par_un_cabinet(ent.get("nom") or "", o.get("description") or ""):
                        continue
                    offres[o["id"]] = Offre(
                        id=o["id"], intitule=o.get("intitule") or "", entreprise=ent.get("nom") or "",
                        siret=str(ent.get("siret") or o.get("siret") or ""), date=o.get("dateCreation") or "",
                        lien=(o.get("origineOffre") or {}).get("urlOrigine")
                        or f"https://candidat.francetravail.fr/offres/recherche/detail/{o['id']}")
        return list(offres.values())


def rattacher(offres: list[Offre], siren: str, nom: str) -> list[Offre]:
    """Les offres de cette entreprise : même SIREN (début du SIRET), sinon même nom normalisé."""
    cible = _normaliser(nom)
    return [o for o in offres if (o.siret[:9] == siren) or (cible and _normaliser(o.entreprise) == cible)]
