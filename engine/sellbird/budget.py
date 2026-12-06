# Créé par NOWEL RH, 2026-12-06 (voir CHANGELOG-NOWEL-RH.md).
"""Budget de l'API Claude (décision Q10) : le moteur s'arrête avant de dépasser, jamais après.

Règles, dans l'ordre (une seule porte : Brain.think) :
1. budget du mois atteint (paramètre budget_mois_eur, 20 € au départ) : plus aucun appel ;
2. reconduction « non » : plus aucun appel à partir du mois suivant celui où elle a été vue « non » ;
3. plafond du jour atteint : plafond saisi (budget_plafond_jour_eur) ou calculé (budget restant au début
   du jour / jours restants, aujourd'hui compris) ;
4. à partir de 80 % du plafond du jour (budget_seuil_priorite_reponses) : seule la lecture des réponses
   (agent « handler ») continue.
Les tâches sans modèle (recherche SIRENE, lecture des sites, envois validés) ne passent pas par là.
Un budget illisible bloque : mieux vaut un cycle sans modèle qu'une dépense non vue. Taux dollar-euro
absent : 1 dollar compte pour 1 euro (on surestime, donc on s'arrête plus tôt).
"""

from __future__ import annotations

import calendar
import json
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sellbird import storage

PARIS = ZoneInfo("Europe/Paris")
PRIORITAIRE = "handler"
DEFAUTS = {"budget_mois_eur": 20.0, "budget_reconduction": True, "budget_plafond_jour_eur": None,
           "budget_seuil_priorite_reponses": 0.8, "taux_usd_eur": 1.0}


async def _parametres(state) -> dict:
    p = dict(DEFAUTS)
    if not storage.manages_schema(state.db_path):          # SQLite : usage local, valeurs par défaut
        return p
    async with state._connect() as db:
        async with db.execute("SELECT cle, valeur FROM parametres WHERE cle IN (%s)" % ", ".join("?" for _ in DEFAUTS),
                              tuple(DEFAUTS)) as cur:
            for cle, valeur in await cur.fetchall():
                v = json.loads(valeur) if isinstance(valeur, str) else valeur
                if v is not None and not (cle == "taux_usd_eur" and not v):
                    p[cle] = v
                elif cle == "budget_plafond_jour_eur":
                    p[cle] = None
    return p


async def _depense_eur(state, depuis: str, taux: float) -> float:
    async with state._connect() as db:
        async with db.execute("SELECT COALESCE(SUM(cost_usd), 0) FROM consommation WHERE created_at >= ?", (depuis,)) as cur:
            return float((await cur.fetchone())[0] or 0) * taux


async def etat(state, maintenant: datetime | None = None) -> dict:
    """Où en est le budget : dépenses du mois et du jour, plafond du jour, et si les appels sont permis."""
    maintenant = (maintenant or datetime.now(PARIS)).astimezone(PARIS)
    p = await _parametres(state)
    taux = float(p["taux_usd_eur"])
    jour = maintenant.date()
    debut_mois, debut_jour = jour.replace(day=1).isoformat(), jour.isoformat()
    mois = await _depense_eur(state, debut_mois, taux)
    aujourd_hui = await _depense_eur(state, debut_jour, taux)
    restants = calendar.monthrange(jour.year, jour.month)[1] - jour.day + 1
    budget = float(p["budget_mois_eur"])
    plafond = float(p["budget_plafond_jour_eur"]) if p["budget_plafond_jour_eur"] is not None \
        else max(0.0, (budget - (mois - aujourd_hui)) / restants)
    return {"mois_eur": mois, "jour_eur": aujourd_hui, "budget_eur": budget, "plafond_jour_eur": plafond,
            "seuil": float(p["budget_seuil_priorite_reponses"]), "reconduction": bool(p["budget_reconduction"]),
            "mois": f"{jour.year}-{jour.month:02d}"}


async def _arret_au_mois_suivant(state, e: dict) -> bool:
    """Reconduction « non » : on retient le mois où on l'a vue, les appels s'arrêtent au mois suivant."""
    if e["reconduction"]:
        if await state.get_setting("budget_mois_arret"):
            await state.set_setting("budget_mois_arret", "")
        return False
    vu = await state.get_setting("budget_mois_arret")
    if not vu:
        await state.set_setting("budget_mois_arret", e["mois"])
        return False
    return e["mois"] > vu


async def autoriser(state, agent: str = "", maintenant: datetime | None = None) -> tuple[bool, str]:
    """(permis, raison). La raison est vide quand l'appel est permis."""
    try:
        e = await etat(state, maintenant)
        raison = ""
        if e["mois_eur"] >= e["budget_eur"]:
            raison = f"budget du mois atteint ({e['mois_eur']:.2f} € sur {e['budget_eur']:.2f} €)"
        elif await _arret_au_mois_suivant(state, e):
            raison = "reconduction du budget refusée pour ce mois"
        elif e["jour_eur"] >= e["plafond_jour_eur"]:
            raison = f"plafond du jour atteint ({e['jour_eur']:.2f} € sur {e['plafond_jour_eur']:.2f} €)"
        elif e["jour_eur"] >= e["seuil"] * e["plafond_jour_eur"] and agent != PRIORITAIRE:
            raison = "fin de plafond du jour : seule la lecture des réponses continue"
    except Exception as exc:                                    # illisible : on ne dépense pas
        return False, f"budget illisible ({type(exc).__name__})"
    if raison:
        jour = (maintenant or datetime.now(PARIS)).astimezone(PARIS).date().isoformat()
        try:
            if await state.get_setting("budget_alerte_jour") != f"{jour}:{raison[:20]}":     # une alerte par jour et par cause
                await state.set_setting("budget_alerte_jour", f"{jour}:{raison[:20]}")
                await state.creer_alerte("aujourdhui", f"Appels au modèle suspendus : {raison}.")
        except Exception:
            pass
    return not raison, raison
