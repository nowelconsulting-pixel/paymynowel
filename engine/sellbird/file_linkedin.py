# Créé par NOWEL RH, 2026-12-06 (voir CHANGELOG-NOWEL-RH.md).
"""File LinkedIn manuelle du jour : 5 à 10 personnes, la raison, un message préparé.

Le moteur ne fait QUE remplir la file (table file_linkedin). Il n'ouvre jamais LinkedIn, n'envoie
rien et n'appelle aucun service : Florian ouvre le profil, relit le message, l'envoie lui-même
et coche « fait » dans le cockpit. Mêmes garde-fous que la prospection par e-mail : compte non
exclu et actif, convention vérifiée (QA12), personne en poste, ni désinscrite ni refusée, ni
opposition sur son adresse ; une personne n'entre qu'une fois dans la file.
"""

from __future__ import annotations

import json
from datetime import datetime
from zoneinfo import ZoneInfo

from sellbird import storage
from sellbird.state import _new_id

MIN, MAX = 5, 10
PARIS = ZoneInfo("Europe/Paris")
REFUSES = ("opted_out", "bounced", "lost", "not_interested", "unsubscribed")
LIMITE_MESSAGE = 300          # longueur d'une note d'invitation LinkedIn


def jour_de_paris(maintenant: datetime | None = None) -> str:
    return (maintenant or datetime.now(PARIS)).astimezone(PARIS).date().isoformat()


def message(prenom: str, entreprise: str, signal: str) -> str:
    """Texte court, à relire : le signal est un fait observé, jamais une affirmation sur la personne."""
    base = f"Bonjour {prenom}, " if prenom else "Bonjour, "
    fait = f"j'ai relevé chez {entreprise} un point lié à la paie ({signal}). " if signal else \
        f"je m'occupe de paie et de conventions collectives et j'ai pensé à {entreprise}. "
    return (base + fait + "Seriez-vous ouvert à un échange de 15 minutes ? Bien cordialement")[:LIMITE_MESSAGE]


async def _candidats(state) -> list[dict]:
    async with state._connect() as db:
        db.row_factory = storage.ligne
        async with db.execute(
            "SELECT p.id, p.first_name, p.email, p.status, p.statut_poste, p.score, p.company_id, c.name AS compte, "
            "c.exclusion, c.etat_relation, c.idcc, c.idcc_certitude FROM personnes p JOIN comptes c ON c.id = p.company_id "
            "WHERE p.linkedin_url IS NOT NULL AND p.linkedin_url <> '' AND c.idcc_certitude = 'verifie' "
            "AND p.id NOT IN (SELECT personne_id FROM file_linkedin)"
        ) as cur:
            lignes = [dict(r) for r in await cur.fetchall()]
    return [r for r in lignes
            if r["status"] not in REFUSES and (r["statut_poste"] or "en_poste") == "en_poste"
            and not r["exclusion"] and (r["etat_relation"] or "active") == "active"
            and str(r["idcc"] or "").strip("[]{}\" ")]


async def _signaux(state, comptes: list[str]) -> dict[str, str]:
    """Le signal le plus récent de chaque compte (libellé du code), pour la raison du jour."""
    trouves: dict[str, str] = {}
    for i in range(0, len(comptes), 400):                  # par lots : SQLite limite le nombre de paramètres
        lot = comptes[i:i + 400]
        marques = ", ".join("?" for _ in lot)
        async with state._connect() as db:
            async with db.execute(
                f"SELECT o.company_id, COALESCE(NULLIF(s.label, ''), o.signal_code) FROM observations o "
                f"JOIN signal_codes s ON s.code = o.signal_code WHERE o.company_id IN ({marques}) "
                f"ORDER BY o.observed_at", lot
            ) as cur:
                trouves.update({cid: libelle for cid, libelle in await cur.fetchall()})   # le dernier gagne
    return trouves


async def preparer(state, *, jour: str | None = None, taille: int = MAX) -> int:
    """Remplit la file du jour (idempotent : rien si elle l'est déjà). Renvoie le nombre ajouté."""
    jour = jour or jour_de_paris()
    taille = max(MIN, min(MAX, taille))
    async with state._connect() as db:
        async with db.execute("SELECT COUNT(*) FROM file_linkedin WHERE jour = ?", (jour,)) as cur:
            if (await cur.fetchone())[0]:
                return 0
    candidats = []
    for c in await _candidats(state):
        if c["email"] and await state.is_suppressed(c["email"]):
            continue
        candidats.append(c)
    signaux = await _signaux(state, sorted({c["company_id"] for c in candidats}))
    candidats.sort(key=lambda c: (c["company_id"] not in signaux, -(c["score"] or 0), c["id"]))
    retenus = candidats[:taille]
    async with state._connect() as db:
        for c in retenus:
            signal = signaux.get(c["company_id"], "")
            raison = f"Signal : {signal}" if signal else f"Convention {_idcc(c['idcc'])} vérifiée, personne en poste"
            await db.execute(
                "INSERT INTO file_linkedin (id, jour, personne_id, raison, message) VALUES (?, ?, ?, ?, ?)",
                (_new_id(), jour, c["id"], raison,
                 message(c["first_name"] or "", c["compte"], signal)))
        await db.commit()
    await state.log_action("file_linkedin", "file_linkedin", {"jour": jour, "nombre": len(retenus)})
    return len(retenus)


def _idcc(brut) -> str:
    if isinstance(brut, str):
        try:
            brut = json.loads(brut.replace("{", "[").replace("}", "]") or "[]")
        except json.JSONDecodeError:
            brut = [brut]
    return ", ".join(str(i) for i in brut or [])

