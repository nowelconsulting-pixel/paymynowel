# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Enrichissement d'une entreprise sourcée : site, personne à contacter, adresse vérifiée.

- personne : dirigeant (président, gérant) ou RAF, depuis les dirigeants publiés ;
- site : fourni par une fonction de recherche injectée (le moteur garde ses collecteurs ;
  aucune recherche réelle tant que la mise en service n'est pas faite) ;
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
