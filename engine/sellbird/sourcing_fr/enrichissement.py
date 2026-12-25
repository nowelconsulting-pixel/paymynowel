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


async def adresse(prenom: str, nom: str, domaine: str,
                  verifier: Verificateur | None = None) -> tuple[str, str]:
    """La meilleure adresse que l'on peut affirmer et son statut (vocabulaire du moteur).

    Les adresses nominatives d'abord, puis contact@ du site : dans une entreprise de 10 à 49
    salariés, l'adresse générale arrive souvent au dirigeant."""
    nominatives = adresses_probables(prenom, nom, domaine)
    if not nominatives:
        return "", "guess"
    if verifier is None:
        return nominatives[0], "guess"               # Reoon non branché : adresse à vérifier
    meilleure = (nominatives[0], "invalid")
    for a in nominatives + [f"contact@{domaine}"]:
        verdict = await verifier(a) or {}
        statut = verdict.get("status", "")
        if statut in ("safe", "valid") and not verdict.get("catch_all"):
            return a, "verified"
        if verdict.get("catch_all") or statut == "catch_all":
            return a, "risky"                          # domaine qui accepte tout : inutile d'essayer la suite
        if statut not in ("invalid", "disabled", "spamtrap"):
            meilleure = (meilleure[0], "guess")        # sans réponse (quota, panne) : à revérifier plus tard
    return meilleure


async def contact(entreprise: Entreprise, domaine: str = "",
                  verifier: Verificateur | None = None) -> Contact | None:
    """La personne à contacter, avec la meilleure adresse que l'on peut affirmer."""
    d = dirigeant_cible(entreprise)
    if d is None:
        return None
    prenom = (d.prenoms or "").split()[0].title() if d.prenoms else ""
    c = Contact(prenom=prenom, nom=d.nom.title(), fonction=d.qualite)
    c.email, c.email_status = await adresse(prenom, d.nom, domaine, verifier)
    c.certitude = {"verified": "verifie", "risky": "probable"}.get(c.email_status, "hypothese")
    return c


async def completer(state, verifier: Verificateur | None) -> int:
    """Les sites saisis à la main dans le cockpit (« À compléter ») : l'adresse de la personne y est cherchée
    puis vérifiée, une fois par site. Rend le nombre d'adresses vérifiées."""
    if verifier is None:
        return 0
    async with state._connect() as db:
        async with db.execute(
            "SELECT p.id, p.first_name, p.last_name, c.domain FROM personnes p JOIN comptes c ON c.id = p.company_id "
            "WHERE c.domain IS NOT NULL AND c.domain <> '' AND p.email_status <> 'verified' AND p.status = 'new' "
            "AND LOWER(COALESCE(p.email, '')) NOT LIKE '%@' || LOWER(c.domain)") as cur:
            a_faire = await cur.fetchall()
    trouvees = 0
    for pid, prenom, nom, domaine in a_faire:
        email, statut = await adresse(prenom or "", nom or "", domaine.strip().lower(), verifier)
        if not email:
            continue
        async with state._connect() as db:
            await db.execute("UPDATE personnes SET email = ?, email_status = ?, email_verified = ? WHERE id = ?",
                             (email, statut, statut == "verified", pid))
            await db.commit()
        trouvees += statut == "verified"
    return trouvees


def verificateur_reoon() -> Verificateur | None:
    """Le vérificateur Reoon du moteur, si la clé est fournie ; sinon None (prêt à brancher)."""
    cle = os.getenv("REOON_API_KEY", "").strip()
    if not cle:
        return None
    from sellbird.integrations.email_finder import verify_reoon

    async def verifier(adresse: str):
        return await verify_reoon(adresse, cle)
    return verifier
