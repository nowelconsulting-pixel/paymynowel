# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Lecteur de réponses (phase 7) : remplit la grille de qualification et classe les signaux.

À chaque réponse d'un contact, le modèle relève ce que le prospect dit lui-même (douleur,
déclencheur, circuit de décision, coût actuel, échéance, nombre de bulletins) et les signaux
d'une liste fermée, chacun avec un extrait copié mot pour mot. Un signal dont l'extrait n'est
pas dans la réponse est écarté (garde contre l'invention). Un signal immédiat crée une alerte.
Rien n'est envoyé : la réponse au prospect reste un brouillon à valider.
"""

from __future__ import annotations

import json
import re
import unicodedata

from sellbird import parcours
from sellbird.untrusted import UNTRUSTED_RULE, fence

SIGNAUX = {
    "DEMANDE_DEVIS": ("immediat", "Demande de devis"),
    "QUESTION_PRIX": ("immediat", "Question de prix"),
    "INSATISFACTION_PRESTATAIRE": ("immediat", "Insatisfaction envers le prestataire actuel"),
    "PROJET_EXTERNALISATION": ("immediat", "Projet d'externalisation de la paie"),
    "ECHEANCE_CONTRAT": ("fort", "Échéance du contrat actuel"),
}
_GRILLE = ("douleur", "declencheur", "circuit_decision", "cout_actuel", "echeance")


def _plat(texte: str) -> str:
    texte = unicodedata.normalize("NFKC", texte or "").replace("’", "'")
    return re.sub(r"\s+", " ", texte).strip().lower()


def analyser(sortie: str, reponse: str) -> dict:
    """Le JSON du modèle, nettoyé : champs connus seulement, signaux de la liste fermée dont
    l'extrait figure vraiment dans la réponse."""
    m = re.search(r"\{.*\}", sortie or "", re.DOTALL)
    try:
        brut = json.loads(m.group(0)) if m else {}
    except json.JSONDecodeError:
        brut = {}
    lu = {k: str(brut.get(k) or "").strip()[:500] for k in _GRILLE}
    date_txt = str(brut.get("echeance_date") or "").strip()
    lu["echeance_date"] = date_txt if re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_txt) else ""
    try:
        n = brut.get("nb_bulletins")
        lu["nb_bulletins"] = int(n) if n not in (None, "") and 0 <= int(n) < 100000 else None
    except (TypeError, ValueError):
        lu["nb_bulletins"] = None
    texte = _plat(reponse)
    signaux, vus = [], set()
    for s in brut.get("signaux") or []:
        if not isinstance(s, dict):
            continue
        code, extrait = str(s.get("code") or "").upper(), str(s.get("extrait") or "").strip()
        if code in SIGNAUX and extrait and _plat(extrait) in texte and code not in vus:
            vus.add(code)
            signaux.append({"code": code, "extrait": extrait[:300]})
    lu["signaux"] = signaux
    return lu


def consigne(prospect, reponse: str, brain=None) -> str:
    gabarit = brain.load_prompt("lecteur") if brain is not None else ""
    entete = f"Réponse de {prospect.first_name} {prospect.last_name} ({prospect.title}, {prospect.company}) :"
    return f"{gabarit}\n\n{UNTRUSTED_RULE}\n\n{fence(entete + chr(10) + reponse, 'their reply')}"


async def lire(brain, state, prospect, reponse: str, *, source: str) -> dict:
    """Lit une réponse et met à jour la base. Rend ce qui a été lu."""
    sortie = await brain.think(consigne(prospect, reponse, brain), session_id="nowel-lecteur",
                               agent="handler", task="lire_reponse")
    lu = analyser(sortie or "", reponse)
    cid = getattr(prospect, "company_id", "") or ""
    if cid:
        op = await parcours.opportunite_ouverte(state, cid)
        champs = {k: lu[k] for k in _GRILLE if lu[k]}
        if lu["nb_bulletins"] is not None:
            champs["nb_bulletins"] = lu["nb_bulletins"]
        if lu["echeance_date"]:
            champs["echeance_date"] = lu["echeance_date"]
        if champs:
            await parcours.noter_grille(state, op["id"], **champs)
    for s in lu["signaux"]:
        niveau, libelle = SIGNAUX[s["code"]]
        await state.noter_fait(s["code"], company_id=cid, prospect_id=prospect.id, collector="lecteur",
                               evidence_url=source, certitude="probable", value_text=s["extrait"],
                               extrait=s["extrait"])
        if niveau == "immediat":
            await state.creer_alerte("immediat", f"{libelle} : « {s['extrait']} » ({prospect.company})",
                                     compte_id=cid, personne_id=prospect.id)
        if cid:
            await parcours.signal_recu(state, cid, s["code"])
    if cid and lu["signaux"]:
        await parcours.recalculer(state, cid)
    return lu
