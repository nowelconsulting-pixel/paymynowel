# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Enrichissement d'une entreprise sourcée : site, personne à contacter, adresse vérifiée.

- personne : dirigeant (président, gérant) ou RAF, depuis les dirigeants publiés ;
- site : nom de domaine déduit du nom de l'entreprise (nom.fr, nom.com, nom-avec-tirets…),
  retenu seulement s'il reçoit du courrier (enregistrement MX, simple requête DNS) ;
- adresse e-mail : déduite du site (motifs prénom.nom…), puis vérifiée par Reoon. Prêt à
  brancher : sans REOON_API_KEY, l'adresse reste « à vérifier » (certitude « hypothese »),
  et rien n'est envoyé à une adresse non vérifiée (garde existante sur email_status).
"""

from __future__ import annotations

import os
import re
import unicodedata
from dataclasses import dataclass
from typing import Awaitable, Callable

from sellbird.sourcing_fr.recherche_entreprises import Entreprise, dirigeant_cible


@dataclass
class Contact:
    prenom: str
    nom: str
    fonction: str
    email: str = ""
    email_status: str = "guess"          # verified | risky | invalid | guess (vocabulaire du moteur)
    certitude: str = "hypothese"


def _ascii(texte: str) -> str:
    return unicodedata.normalize("NFKD", texte or "").encode("ascii", "ignore").decode().lower()


def adresses_probables(prenom: str, nom: str, domaine: str) -> list[str]:
    p = re.sub(r"[^a-z]", "", _ascii(prenom.split()[0] if prenom else ""))
    n = re.sub(r"[^a-z]", "", _ascii(nom))
    if not (p and n and domaine):
        return []
    return [f"{p}.{n}@{domaine}", f"{p[0]}{n}@{domaine}", f"{p}@{domaine}", f"{n}@{domaine}"]


_FORMES = re.compile(r"\b(sas|sasu|sarl|sa|eurl|sci|snc|selarl|scop|groupe|france)\b")


def domaines_probables(nom: str) -> list[str]:
    """Les noms de domaine qu'une entreprise de ce nom a probablement, du plus au moins probable."""
    texte = re.sub(r"\([^)]*\)", " ", _ascii(nom))                 # « NOM (SIGLE) » : le sigle à part
    bases = []
    for partie in [texte] + ([texte.split(" - ")[0]] if " - " in texte else []):   # « MIIP - MADE IN IP » : aussi « miip »
        mots = re.sub(r"[^a-z0-9]+", " ", _FORMES.sub(" ", partie)).split()
        if mots:
            bases += ["".join(mots), "-".join(mots)]
    return [f"{b}.{tld}" for b in dict.fromkeys(bases) for tld in ("fr", "com")]


def _recoit_du_courrier(domaine: str) -> bool:
    from sellbird.deliverability import LookupFailed, _resolve
    try:
        return bool(_resolve(domaine, "MX"))
    except LookupFailed:
        return False


async def trouver_domaine(entreprise: Entreprise, recoit=_recoit_du_courrier) -> str:
    """Le premier domaine probable qui reçoit du courrier, ou « » : l'adresse sera ensuite vérifiée par Reoon,
    un domaine d'une autre entreprise du même nom ne donne donc pas d'adresse vérifiée."""
    import asyncio
    for d in domaines_probables(entreprise.nom):
        if await asyncio.to_thread(recoit, d):
            return d
    return ""


Verificateur = Callable[[str], Awaitable[dict | None]]


async def contact(entreprise: Entreprise, domaine: str = "",
                  verifier: Verificateur | None = None) -> Contact | None:
    """La personne à contacter, avec la meilleure adresse que l'on peut affirmer."""
    d = dirigeant_cible(entreprise)
    if d is None:
        return None
    prenom = (d.prenoms or "").split()[0].title() if d.prenoms else ""
    c = Contact(prenom=prenom, nom=d.nom.title(), fonction=d.qualite)
    candidates = adresses_probables(prenom, d.nom, domaine)
    if not candidates:
        return c
    c.email = candidates[0]
    if verifier is None:
        return c                                   # Reoon non branché : adresse à vérifier
    for adresse in candidates:
        verdict = await verifier(adresse)
        statut = (verdict or {}).get("status", "")
        if statut in ("safe", "valid") and not (verdict or {}).get("catch_all"):
            c.email, c.email_status, c.certitude = adresse, "verified", "verifie"
            return c
        if statut == "catch_all" or (verdict or {}).get("catch_all"):
            c.email, c.email_status, c.certitude = adresse, "risky", "probable"
    return c


def verificateur_reoon() -> Verificateur | None:
    """Le vérificateur Reoon du moteur, si la clé est fournie ; sinon None (prêt à brancher)."""
    cle = os.getenv("REOON_API_KEY", "").strip()
    if not cle:
        return None
    from sellbird.integrations.email_finder import verify_reoon

    async def verifier(adresse: str):
        return await verify_reoon(adresse, cle)
    return verifier
