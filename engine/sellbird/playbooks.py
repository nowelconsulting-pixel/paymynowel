# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Playbooks versionnés par convention collective (phase 7).

Un playbook (axes, arguments, problématiques, questions, instructions) est proposé en version
inactive ; seule une personne l'active (Postgres : trigger garde_playbook, migration 0016). Sur
SQLite (usage local), `activer` le fait au nom de l'opérateur. Les axes conventionnels sont des
QUESTIONS à vérifier avec le prospect, jamais des constats.
"""

from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timezone

from sellbird import storage

SECTIONS = {"axes": "axes", "arguments": "arguments", "problematiques": "problematiques",
            "problématiques": "problematiques", "questions": "questions"}
LISTES = ("axes", "arguments", "problematiques", "questions")


def lire_texte(texte: str) -> dict:
    """Sections Markdown (## Axes, ## Arguments, ## Problématiques, ## Questions, ## Instructions)
    → listes ; une puce par élément. Le reste d'une section « Instructions » est gardé tel quel."""
    out = {k: [] for k in LISTES}
    out["instructions"] = ""
    courant = None
    for ligne in (texte or "").splitlines():
        titre = re.match(r"^##\s+(.+?)\s*$", ligne)
        if titre:
            nom = titre.group(1).strip().lower()
            courant = "instructions" if nom.startswith("instruction") else SECTIONS.get(nom)
            continue
        if courant == "instructions":
            out["instructions"] += ligne + "\n"
        elif courant and re.match(r"^\s*[-*]\s+\S", ligne):
            out[courant].append(re.sub(r"^\s*[-*]\s+", "", ligne).strip())
    out["instructions"] = out["instructions"].strip()
    return out


def _json(v):
    if isinstance(v, str):
        try:
            return json.loads(v or "[]")
        except json.JSONDecodeError:
            return []
    return v or []


async def proposer_version(state, texte: str, *, idcc: str = "1486", role_cible: str = "dirigeant",
                           propose_par: str = "agent", justification: str = "") -> dict:
    """Nouvelle version (inactive) du playbook de cette convention et de ce rôle."""
    contenu = lire_texte(texte)
    if not any(contenu[k] for k in LISTES):
        raise ValueError("texte de playbook vide : aucune section reconnue")
    async with state._connect() as db:
        async with db.execute("SELECT COALESCE(MAX(version), 0) FROM playbooks WHERE idcc = ? AND role_cible = ?",
                              (idcc, role_cible)) as cur:
            version = int((await cur.fetchone())[0]) + 1
        pid = uuid.uuid4().hex[:12]
        vals = [json.dumps(contenu[k], ensure_ascii=False) for k in LISTES]
        if storage.manages_schema(state.db_path):
            cols = ", ".join("CAST(? AS JSONB)" for _ in LISTES)
        else:
            cols = ", ".join("?" for _ in LISTES)
        await db.execute(
            f"INSERT INTO playbooks (id, idcc, role_cible, version, actif, axes, arguments, problematiques, questions, "
            f"instructions, propose_par, justification) VALUES (?, ?, ?, ?, ?, {cols}, ?, ?, ?)",
            (pid, idcc, role_cible, version, False, *vals, contenu["instructions"], propose_par, justification))
        await db.commit()
    await state.log_action("playbook_propose", "playbooks", {"id": pid, "idcc": idcc, "version": version})
    return {"id": pid, "version": version, **contenu}


async def restaurer(state, playbook_id: str) -> dict:
    """Restaure une ancienne version : une NOUVELLE version inactive, copie de l'ancienne. Rien ne change
    pour les messages tant qu'une personne ne l'active pas (aucun prompt modifié sans validation)."""
    async with state._connect() as db:
        async with db.execute("SELECT idcc, role_cible, version FROM playbooks WHERE id = ?", (playbook_id,)) as cur:
            src = await cur.fetchone()
        if src is None:
            raise ValueError(f"playbook inconnu : {playbook_id}")
        async with db.execute("SELECT COALESCE(MAX(version), 0) FROM playbooks WHERE idcc = ? AND role_cible = ?",
                              (src[0], src[1])) as cur:
            version = int((await cur.fetchone())[0]) + 1
        pid = uuid.uuid4().hex[:12]
        await db.execute(
            "INSERT INTO playbooks (id, idcc, role_cible, version, actif, axes, arguments, problematiques, questions, "
            "instructions, prompt, modeles, sequence, propose_par, justification) "
            "SELECT ?, idcc, role_cible, ?, ?, axes, arguments, problematiques, questions, instructions, prompt, "
            "modeles, sequence, 'florian', ? FROM playbooks WHERE id = ?",
            (pid, version, False, f"Restauration de la version {src[2]}", playbook_id))
        await db.commit()
    await state.log_action("playbook_restaure", "playbooks", {"id": pid, "depuis": playbook_id, "version": version})
    return {"id": pid, "version": version}


async def activer(state, playbook_id: str) -> None:
    """Active une version (et désactive l'autre). Sur Postgres, refusé au moteur : c'est
    l'affaire d'une personne, depuis le cockpit."""
    maintenant = datetime.now(timezone.utc).replace(tzinfo=None).isoformat()
    async with state._connect() as db:
        async with db.execute("SELECT idcc, role_cible FROM playbooks WHERE id = ?", (playbook_id,)) as cur:
            row = await cur.fetchone()
        if row is None:
            raise ValueError(f"playbook inconnu : {playbook_id}")
        await db.execute("UPDATE playbooks SET actif = ? WHERE idcc = ? AND role_cible = ? AND actif = ?",
                         (False, row[0], row[1], True))
        if storage.manages_schema(state.db_path):
            # Postgres : valide_par et valide_le sont posés par la base, pour une personne seulement.
            await db.execute("UPDATE playbooks SET actif = ? WHERE id = ?", (True, playbook_id))
        else:
            await db.execute("UPDATE playbooks SET actif = ?, valide_par = 'you', valide_le = ? WHERE id = ?",
                             (True, maintenant, playbook_id))
        await db.commit()


async def actif(state, idcc: str = "1486", role_cible: str = "dirigeant") -> dict | None:
    async with state._connect() as db:
        async with db.execute("SELECT id, version, axes, arguments, problematiques, questions, instructions "
                              "FROM playbooks WHERE idcc = ? AND role_cible = ? AND actif = ? "
                              "ORDER BY version DESC LIMIT 1", (idcc, role_cible, True)) as cur:
            row = await cur.fetchone()
    if row is None:
        return None
    return {"id": row[0], "version": row[1], **{k: _json(row[2 + i]) for i, k in enumerate(LISTES)},
            "instructions": row[6] or ""}
