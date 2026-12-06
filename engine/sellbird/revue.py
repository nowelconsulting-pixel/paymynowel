# Créé par NOWEL RH, 2026-12-06 (voir CHANGELOG-NOWEL-RH.md).
"""Revue du lundi (phase 9) : une alerte « cette semaine » qui résume les sept derniers jours.

Sans modèle ni appel externe : des comptages de la base. Une revue par semaine ISO, à partir du
lundi (heure de Paris), le premier cycle qui la voit ; relancer le cycle n'en crée pas une seconde.
Elle ne modifie ni playbook ni prompt : les propositions de changement passent toujours par une
validation de Florian (playbooks.activer, 0022).
"""

from __future__ import annotations

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

PARIS = ZoneInfo("Europe/Paris")


def cle_semaine(maintenant: datetime) -> str:
    a, s, _ = maintenant.astimezone(PARIS).isocalendar()
    return f"{a}-W{s:02d}"


async def _un(state, sql: str, params: tuple = ()) -> float:
    async with state._connect() as db:
        async with db.execute(sql, params) as cur:
            return float((await cur.fetchone())[0] or 0)


async def statistiques(state, maintenant: datetime) -> dict:
    depuis = (maintenant - timedelta(days=7)).replace(tzinfo=None).isoformat()
    aujourd_hui = maintenant.astimezone(PARIS).date()
    dans_7_jours = (aujourd_hui + timedelta(days=7)).isoformat()
    envoyes = int(await _un(state, "SELECT COUNT(*) FROM outbox WHERE status = 'sent' AND sent_at >= ?", (depuis,)))
    rdv = int(await _un(state, "SELECT COUNT(*) FROM rendez_vous WHERE created_at >= ?", (depuis,)))
    cout = await _un(state, "SELECT COALESCE(SUM(cost_usd), 0) FROM consommation WHERE created_at >= ?", (depuis,))
    reveils = int(await _un(state, "SELECT COUNT(*) FROM comptes WHERE date_reveil >= ? AND date_reveil <= ?",
                            (aujourd_hui.isoformat(), dans_7_jours)))
    alertes = int(await _un(state, "SELECT COUNT(*) FROM alertes WHERE resolue_le IS NULL AND niveau <> 'information'"))
    return {"envoyes": envoyes, "rendez_vous": rdv, "cout_usd": round(cout, 2),
            "cout_par_rdv_usd": round(cout / rdv, 2) if rdv else None, "reveils": reveils, "alertes_ouvertes": alertes}


def texte(s: dict) -> str:
    cpr = f"{s['cout_par_rdv_usd']} $ par rendez-vous" if s["cout_par_rdv_usd"] is not None else "aucun rendez-vous obtenu"
    return (f"Revue de la semaine : {s['envoyes']} message(s) envoyé(s), {s['rendez_vous']} rendez-vous, "
            f"coût du modèle {s['cout_usd']} $ ({cpr}). À venir : {s['reveils']} réveil(s) de compte ; "
            f"{s['alertes_ouvertes']} alerte(s) ouverte(s).")


async def faire(state, maintenant: datetime | None = None) -> bool:
    """Crée la revue de la semaine si elle n'existe pas encore. Renvoie True si elle vient d'être créée."""
    maintenant = maintenant or datetime.now(PARIS)
    cle = cle_semaine(maintenant)
    if await state.get_setting("revue_semaine") == cle:
        return False
    await state.set_setting("revue_semaine", cle)        # d'abord : un échec plus bas ne la fera pas doubler
    await state.creer_alerte("semaine", texte(await statistiques(state, maintenant)))
    await state.log_action("revue_hebdomadaire", "revue", {"semaine": cle})
    return True
