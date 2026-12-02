# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Dossier de transmission d'une page, généré la veille de chaque rendez-vous (phase 7).

Contenu : compte (SIREN, convention, effectif, lien de vérification), rendez-vous et objectif
écrit, maturité et force de la relation, grille de qualification (avec un avertissement si le
nombre de bulletins est inconnu, QA16), personnes et rôles, relations, faits sourcés, questions
du playbook actif. Enregistré dans rendez_vous.dossier_transmission ; une alerte prévient Florian.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from sellbird import parcours, playbooks, storage

ROLES = {"utilisateur": "utilisateur", "relais": "relais interne", "prescripteur": "prescripteur",
         "evaluateur_economique": "évaluateur économique", "porteur": "porteur du projet",
         "decideur": "décideur", "opposant": "opposant", "expert_comptable": "expert-comptable"}


def _maintenant() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


async def construire(state, rdv_id: str) -> dict:
    async with state._connect() as db:
        async with db.execute("SELECT id, prospect_id, starts_at, objectif, opportunite_id FROM rendez_vous "
                              "WHERE id = ?", (rdv_id,)) as cur:
            rdv = await cur.fetchone()
    if rdv is None:
        raise ValueError(f"rendez-vous inconnu : {rdv_id}")
    _, personne_id, debut, objectif, op_id = rdv
    personne = await state.get_prospect(personne_id)
    cid = personne.company_id
    async with state._connect() as db:
        async with db.execute("SELECT name, siren, idcc, idcc_certitude, company_size, location, source_url "
                              "FROM comptes WHERE id = ?", (cid,)) as cur:
            c = await cur.fetchone()
        async with db.execute("SELECT * FROM opportunites WHERE id = ?", (op_id,)) as cur:
            row = await cur.fetchone()
            op = dict(zip([d[0] for d in cur.description], row)) if row else {}
        async with db.execute("SELECT signal_code, value_text, value_num, certitude, evidence_url, observed_at "
                              "FROM observations WHERE company_id = ? ORDER BY observed_at DESC", (cid,)) as cur:
            faits = [dict(zip(("code", "valeur", "nombre", "certitude", "source", "date"), r))
                     for r in await cur.fetchall()]
    idcc = c[2]
    if isinstance(idcc, str):
        try:
            idcc = json.loads(idcc or "[]")
        except json.JSONDecodeError:
            idcc = [idcc]
    avertissements = []
    if op.get("nb_bulletins") in (None, ""):
        avertissements.append("Nombre de bulletins par mois inconnu : à demander pendant le rendez-vous (seuil : 10).")
    pb = await playbooks.actif(state, "1486")
    personnes = await parcours.personnes_du_compte(state, cid)
    noms = {p["id"]: f"{p['first_name']} {p['last_name']}".strip() for p in personnes}
    return {
        "genere_le": _maintenant().isoformat(),
        "compte": {"nom": c[0], "siren": c[1] or "", "idcc": list(idcc or []), "certitude_idcc": c[3] or "",
                   "effectif": c[4] or "", "commune": c[5] or "", "verifier": c[6] or ""},
        "rendez_vous": {"debut": str(debut or ""), "avec": f"{personne.first_name} {personne.last_name}",
                        "fonction": personne.title, "objectif": objectif or ""},
        "parcours": {"maturite": op.get("maturite", ""), "force_relation": op.get("force_relation", "")},
        "grille": {k: op.get(k) or "" for k in parcours.GRILLE} | {"nb_bulletins": op.get("nb_bulletins")},
        "personnes": [{"nom": noms[p["id"]], "fonction": p["title"], "role": ROLES.get(p["role_achat"] or "", ""),
                       "engagement": p["engagement"] or 0} for p in personnes],
        "relations": [{"de": noms.get(r["personne_a"], "?"), "vers": noms.get(r["personne_b"], "?"),
                       "type": r["type"], "certitude": r["certitude"]}
                      for r in await parcours.relations_du_compte(state, cid)],
        "faits": faits[:12],
        "questions": (pb or {}).get("questions", [])[:5],
        "avertissements": avertissements,
    }


def en_texte(d: dict) -> str:
    """Le dossier sur une page (Markdown)."""
    c, r, g = d["compte"], d["rendez_vous"], d["grille"]
    lignes = [f"# Dossier de transmission — {c['nom']}",
              f"Rendez-vous le {r['debut'][:16].replace('T', ' à ')} avec {r['avec']} ({r['fonction']}).",
              f"**Objectif accepté** : {r['objectif']}", "",
              f"SIREN {c['siren']} · IDCC {', '.join(c['idcc'])} ({c['certitude_idcc']}) · {c['effectif']} · {c['commune']} · [vérifier]({c['verifier']})",
              f"Maturité : {d['parcours']['maturite']} · relation : {d['parcours']['force_relation']}", "",
              "## Grille", *[f"- {k.replace('_', ' ')} : {v if v not in (None, '') else '—'}" for k, v in g.items()]]
    if d["avertissements"]:
        lignes += ["", "## À vérifier", *[f"- {a}" for a in d["avertissements"]]]
    lignes += ["", "## Personnes", *[f"- {p['nom']}, {p['fonction']} : {p['role'] or 'rôle inconnu'}" for p in d["personnes"]]]
    if d["relations"]:
        lignes += ["", "## Relations", *[f"- {x['de']} → {x['vers']} ({x['type']}, {x['certitude']})" for x in d["relations"]]]
    lignes += ["", "## Faits sourcés", *[f"- {f['code']} : {f['valeur'] or f['nombre'] or ''} ({f['certitude']}, {f['source']})"
                                        for f in d["faits"]]]
    if d["questions"]:
        lignes += ["", "## Questions du playbook", *[f"- {q}" for q in d["questions"]]]
    return "\n".join(lignes)


async def generer_la_veille(state, maintenant: datetime | None = None) -> list[str]:
    """Génère le dossier des rendez-vous des 36 prochaines heures qui n'en ont pas encore."""
    t = maintenant or _maintenant()
    async with state._connect() as db:
        async with db.execute("SELECT id, prospect_id FROM rendez_vous WHERE dossier_genere_le IS NULL "
                              "AND opportunite_id IS NOT NULL AND starts_at > ? AND starts_at <= ?",
                              (t.isoformat(), (t + timedelta(hours=36)).isoformat())) as cur:
            dus = [tuple(r) for r in await cur.fetchall()]
    faits = []
    for rdv_id, personne_id in dus:
        d = await construire(state, rdv_id)
        valeur = json.dumps({**d, "texte": en_texte(d)}, ensure_ascii=False, default=str)
        cast = "CAST(? AS JSONB)" if storage.manages_schema(state.db_path) else "?"
        async with state._connect() as db:
            await db.execute(f"UPDATE rendez_vous SET dossier_transmission = {cast}, dossier_genere_le = ? WHERE id = ?",
                             (valeur, _maintenant().isoformat(), rdv_id))
            await db.commit()
        await state.creer_alerte("aujourdhui", f"Dossier de transmission prêt : rendez-vous avec "
                                 f"{d['rendez_vous']['avec']} ({d['compte']['nom']})", personne_id=personne_id)
        faits.append(rdv_id)
    return faits
