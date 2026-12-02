# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Modèle relationnel et parcours (phase 6, version utile au pilote). Remplace `deals.py`.

- Plusieurs personnes par compte, chacune avec un rôle dans l'achat, un pouvoir, une influence,
  un engagement et une certitude (B-methode-commerciale.md, « carte des acteurs »).
- Relations entre personnes (hiérarchique, fonctionnelle, influence, opposition), alimentées par
  les faits.
- Avant la transmission au closer, aucune étape : la progression est CALCULÉE sur deux axes,
  maturité de l'opportunité × force de la relation. Personne ne « déplace une carte ».
- Après la transmission seulement : le pipeline du socle (rendez-vous, proposition, négociation,
  client, sans suite avec motif).
- Cycles longs : états de relation (active, veille, sommeil avec date de réveil, close), réveil
  3 mois avant une échéance connue ou sur nouveau signal, transfert quand un interlocuteur part.

`deals.py` ne sert plus qu'au tableau de bord Sellbird, retiré en phase 8 (décision du 01/12/2026).
"""

from __future__ import annotations

import json
import re
import unicodedata
import uuid
from datetime import date, datetime, timezone

ROLES = ("utilisateur", "relais", "prescripteur", "evaluateur_economique", "porteur", "decideur",
         "opposant", "expert_comptable")
MATURITES = ("inconnue", "besoin_probable", "besoin_exprime", "pret")
FORCES = ("aucun_contact", "contact_secondaire", "porteur_engage", "decideur_engage")
ETATS = ("active", "veille", "sommeil", "close")
ETAPES = ("rendez_vous", "proposition", "negociation", "client", "sans_suite")
CERTITUDES = ("verifie", "probable", "hypothese")
# Signaux qui rendent un besoin probable (B-methode-commerciale.md, signaux forts et immédiats).
SIGNAUX_BESOIN = ("OFFRE_EMPLOI_PAIE",)

# Fonction (titre) → rôle d'achat, pouvoir et influence par défaut (0 à 3). Le premier motif qui
# correspond l'emporte ; l'ordre va du plus précis au plus général.
_ROLES_PAR_FONCTION = [
    (r"expert[- ]?comptable|cabinet comptable", "expert_comptable", 1, 2),
    (r"\b(daf|raf)\b|directeur administratif|directrice administrative|responsable administratif|"
     r"responsable administrative|directeur financier|directrice financiere", "evaluateur_economique", 2, 2),
    (r"\bdrh\b|directeur des ressources humaines|directrice des ressources humaines", "porteur", 2, 2),
    (r"responsable (des )?ressources humaines|responsable rh|charge(e)? rh", "prescripteur", 1, 2),
    (r"gestionnaire (de )?paie|comptable paie|responsable paie", "utilisateur", 0, 1),
    (r"assistant(e)? (rh|de direction|administrative)|office manager", "relais", 0, 1),
    (r"president|presidente|gerant|gerante|directeur general|directrice generale|\bpdg\b|\bceo\b|"
     r"fondateur|fondatrice|associe gerant", "decideur", 3, 3),
]


def _plat(texte: str) -> str:
    return unicodedata.normalize("NFKD", texte or "").encode("ascii", "ignore").decode().lower()


def role_depuis_fonction(fonction: str) -> tuple[str, int, int] | None:
    """(rôle, pouvoir, influence) déduits d'une fonction, ou None si elle ne dit rien."""
    f = _plat(fonction)
    for motif, role, pouvoir, influence in _ROLES_PAR_FONCTION:
        if re.search(motif, f):
            return role, pouvoir, influence
    return None


def _maintenant() -> str:
    return datetime.now(timezone.utc).replace(tzinfo=None).isoformat()


def _id() -> str:
    return uuid.uuid4().hex[:12]


def trois_mois_avant(echeance: date) -> date:
    mois = echeance.month - 3
    annee = echeance.year + (mois - 1) // 12
    mois = (mois - 1) % 12 + 1
    from calendar import monthrange
    return date(annee, mois, min(echeance.day, monthrange(annee, mois)[1]))


def _date(valeur) -> date | None:
    if not valeur:
        return None
    if isinstance(valeur, date):
        return valeur if not isinstance(valeur, datetime) else valeur.date()
    return date.fromisoformat(str(valeur)[:10])


# ── Personnes ───────────────────────────────────────────────────────────────

async def qualifier_personne(state, personne_id: str, *, role: str | None = None, pouvoir: int | None = None,
                             influence: int | None = None, certitude: str = "probable") -> dict:
    """Rôle d'achat, pouvoir, influence et certitude d'une personne. Sans rôle donné, il est
    déduit de sa fonction (certitude « probable » au plus)."""
    p = await state.get_prospect(personne_id)
    if p is None:
        raise ValueError(f"personne inconnue : {personne_id}")
    if role is None:
        deduit = role_depuis_fonction(p.title)
        if deduit is None:
            return {"role_achat": None}
        role, pd, inf = deduit
        pouvoir = pd if pouvoir is None else pouvoir
        influence = inf if influence is None else influence
        certitude = "probable" if certitude == "verifie" else certitude
    if role not in ROLES or certitude not in CERTITUDES:
        raise ValueError(f"rôle ou certitude invalide : {role!r}, {certitude!r}")
    for v in (pouvoir, influence):
        if v is not None and not 0 <= int(v) <= 3:
            raise ValueError("pouvoir et influence vont de 0 à 3")
    async with state._connect() as db:
        await db.execute("UPDATE personnes SET role_achat = ?, pouvoir = ?, influence = ?, certitude = ?, "
                         "updated_at = ? WHERE id = ?",
                         (role, pouvoir, influence, certitude, _maintenant(), personne_id))
        await db.commit()
    return {"role_achat": role, "pouvoir": pouvoir, "influence": influence, "certitude": certitude}


async def personnes_du_compte(state, compte_id: str, *, parties: bool = False) -> list[dict]:
    sql = ("SELECT id, first_name, last_name, title, email, role_achat, pouvoir, influence, engagement, "
           "principal, statut_poste, certitude FROM personnes WHERE company_id = ?")
    if not parties:
        sql += " AND COALESCE(statut_poste, 'en_poste') = 'en_poste'"
    async with state._connect() as db:
        async with db.execute(sql + " ORDER BY created_at", (compte_id,)) as cur:
            noms = [d[0] for d in cur.description]
            return [dict(zip(noms, r)) for r in await cur.fetchall()]


async def noter_engagement(state, personne_id: str, niveau: int) -> None:
    """L'engagement ne baisse jamais par ce chemin (0 aucun, 1 a ouvert, 2 a répondu, 3 rendez-vous)."""
    async with state._connect() as db:
        await db.execute("UPDATE personnes SET engagement = ? WHERE id = ? AND COALESCE(engagement, 0) < ?",
                         (int(niveau), personne_id, int(niveau)))
        await db.commit()
    await state.toucher_activite(personne_id)


# ── Relations ───────────────────────────────────────────────────────────────

async def ajouter_relation(state, personne_a: str, personne_b: str, type_: str, *,
                           certitude: str = "hypothese", source: str = "") -> bool:
    if type_ not in ("hierarchique", "fonctionnelle", "influence", "opposition"):
        raise ValueError(f"type de relation inconnu : {type_!r}")
    if personne_a == personne_b:
        raise ValueError("une relation relie deux personnes différentes")
    async with state._connect() as db:
        cur = await db.execute(
            "INSERT INTO relations (id, personne_a, personne_b, type, certitude, source) VALUES (?, ?, ?, ?, ?, ?) "
            "ON CONFLICT DO NOTHING", (_id(), personne_a, personne_b, type_, certitude, source))
        await db.commit()
        return cur.rowcount == 1


async def relations_du_compte(state, compte_id: str) -> list[dict]:
    async with state._connect() as db:
        async with db.execute(
                "SELECT r.personne_a, r.personne_b, r.type, r.certitude, r.source FROM relations r "
                "JOIN personnes a ON a.id = r.personne_a WHERE a.company_id = ? ORDER BY r.created_at",
                (compte_id,)) as cur:
            noms = [d[0] for d in cur.description]
            return [dict(zip(noms, r)) for r in await cur.fetchall()]


async def relations_depuis_faits(state, compte_id: str) -> int:
    """Relations déduites des rôles connus : chacun rend compte au décideur (hiérarchique,
    probable) ; l'expert-comptable influence le décideur. Rend le nombre de relations ajoutées."""
    personnes = await personnes_du_compte(state, compte_id)
    decideurs = [p for p in personnes if p["role_achat"] == "decideur"]
    if not decideurs:
        return 0
    chef = decideurs[0]["id"]
    ajoutees = 0
    for p in personnes:
        if p["id"] == chef or not p["role_achat"]:
            continue
        if p["role_achat"] == "expert_comptable":
            ajoutees += await ajouter_relation(state, p["id"], chef, "influence", certitude="probable",
                                               source="rôle d'achat : expert-comptable du compte")
        else:
            ajoutees += await ajouter_relation(state, p["id"], chef, "hierarchique", certitude="probable",
                                               source=f"fonction publiée : {p['title'] or p['role_achat']}")
    return ajoutees


# ── Les deux axes ───────────────────────────────────────────────────────────

def calculer_force(personnes: list[dict]) -> str:
    """Force de la relation : qui, dans le compte, est engagé (a répondu ou plus)."""
    engages = [p for p in personnes if (p.get("engagement") or 0) >= 2]
    if any(p.get("role_achat") == "decideur" for p in engages):
        return "decideur_engage"
    if any(p.get("role_achat") in ("porteur", "evaluateur_economique") for p in engages):
        return "porteur_engage"
    if engages or any((p.get("engagement") or 0) >= 1 for p in personnes):
        return "contact_secondaire"
    return "aucun_contact"


BULLETINS_MINIMUM = 10     # QA16 : un « bon rendez-vous » vise au moins 10 bulletins par mois


def calculer_maturite(opportunite: dict, signaux: set[str], force: str) -> str:
    """Maturité (QA16, Florian le 01/12/2026) : prête pour le closer quand le prospect a formulé
    sa douleur, que le circuit de décision est connu, qu'un porteur ou le dirigeant est engagé et
    que le nombre de bulletins, s'il est connu, atteint 10 (inconnu, il ne bloque pas : le dossier
    de transmission le signale). Besoin exprimé dès qu'il a formulé sa douleur ; besoin probable
    sur un signal fort ou un déclencheur connu."""
    douleur = bool((opportunite.get("douleur") or "").strip())
    bulletins = opportunite.get("nb_bulletins")
    assez = bulletins is None or bulletins == "" or int(bulletins) >= BULLETINS_MINIMUM
    if (douleur and (opportunite.get("circuit_decision") or "").strip()
            and force in ("porteur_engage", "decideur_engage") and assez):
        return "pret"
    if douleur:
        return "besoin_exprime"
    if signaux & set(SIGNAUX_BESOIN) or (opportunite.get("declencheur") or "").strip():
        return "besoin_probable"
    return "inconnue"


async def _signaux(state, compte_id: str) -> set[str]:
    async with state._connect() as db:
        async with db.execute("SELECT DISTINCT signal_code FROM observations WHERE company_id = ?",
                              (compte_id,)) as cur:
            return {r[0] for r in await cur.fetchall()}


# ── Opportunités ────────────────────────────────────────────────────────────

async def _opportunite(state, op_id: str) -> dict:
    async with state._connect() as db:
        async with db.execute("SELECT * FROM opportunites WHERE id = ?", (op_id,)) as cur:
            row = await cur.fetchone()
            if row is None:
                raise ValueError(f"opportunité inconnue : {op_id}")
            return dict(zip([d[0] for d in cur.description], row))


async def opportunite_ouverte(state, compte_id: str) -> dict:
    """L'opportunité en cours du compte (non close), créée si besoin. Plusieurs opportunités se
    succèdent dans le temps pour un même compte."""
    async with state._connect() as db:
        async with db.execute("SELECT id FROM opportunites WHERE compte_id = ? AND close_le IS NULL "
                              "ORDER BY created_at DESC LIMIT 1", (compte_id,)) as cur:
            row = await cur.fetchone()
        if row is None:
            op_id = _id()
            await db.execute("INSERT INTO opportunites (id, compte_id) VALUES (?, ?)", (op_id, compte_id))
            await db.commit()
        else:
            op_id = row[0]
    return await _opportunite(state, op_id)


GRILLE = ("douleur", "declencheur", "circuit_decision", "cout_actuel", "echeance")


async def noter_grille(state, op_id: str, **grille) -> dict:
    """Grille de qualification (douleur, déclencheur, circuit, coût actuel, échéance, et le
    nombre de bulletins par mois s'il est connu) ; recalcule les deux axes."""
    champs = {k: str(v) for k, v in grille.items() if k in GRILLE}
    if grille.get("nb_bulletins") not in (None, ""):
        champs["nb_bulletins"] = int(grille["nb_bulletins"])
    if grille.get("echeance_date"):
        champs["echeance_date"] = str(grille["echeance_date"])[:10]
    if champs:
        sets = ", ".join(f"{k} = ?" for k in champs)
        async with state._connect() as db:
            await db.execute(f"UPDATE opportunites SET {sets}, updated_at = ? WHERE id = ?",
                             (*champs.values(), _maintenant(), op_id))
            await db.commit()
    op = await _opportunite(state, op_id)
    await recalculer(state, op["compte_id"])
    return await _opportunite(state, op_id)


async def recalculer(state, compte_id: str) -> tuple[str, str]:
    """Recalcule les deux axes de l'opportunité ouverte du compte, à partir des faits."""
    op = await opportunite_ouverte(state, compte_id)
    force = calculer_force(await personnes_du_compte(state, compte_id))
    maturite = calculer_maturite(op, await _signaux(state, compte_id), force)
    async with state._connect() as db:
        await db.execute("UPDATE opportunites SET maturite = ?, force_relation = ?, updated_at = ? WHERE id = ?",
                         (maturite, force, _maintenant(), op["id"]))
        await db.commit()
    return maturite, force


async def transmettre(state, op_id: str, *, personne_id: str, debut: str, objectif: str) -> dict:
    """Transmission au closer : un rendez-vous avec une personne du compte, à une date, et un
    objectif écrit accepté par le prospect (QA16). Seulement pour une opportunité prête."""
    op = await _opportunite(state, op_id)
    maturite, _ = await recalculer(state, op["compte_id"])
    if maturite != "pret":
        raise ValueError(f"opportunité pas prête pour le closer (maturité : {maturite})")
    if not (objectif or "").strip():
        raise ValueError("la transmission exige l'objectif écrit accepté par le prospect")
    p = await state.get_prospect(personne_id)
    if p is None or p.company_id != op["compte_id"]:
        raise ValueError("le rendez-vous est pris avec une personne du compte")
    rdv = _id()
    async with state._connect() as db:
        await db.execute("UPDATE opportunites SET transmise_le = ?, etape = 'rendez_vous', updated_at = ? "
                         "WHERE id = ? AND transmise_le IS NULL", (_maintenant(), _maintenant(), op_id))
        await db.execute("INSERT INTO rendez_vous (id, prospect_id, starts_at, note, recorded_by, opportunite_id, objectif) "
                         "VALUES (?, ?, ?, '', 'parcours', ?, ?)", (rdv, personne_id, debut, op_id, objectif.strip()))
        await db.commit()
    await noter_engagement(state, personne_id, 3)
    await state.log_action("opportunite_transmise", "parcours",
                           {"opportunite": op_id, "compte": op["compte_id"], "rendez_vous": rdv})
    return {**await _opportunite(state, op_id), "rendez_vous_id": rdv}


async def changer_etape(state, op_id: str, etape: str, *, motif: str = "") -> dict:
    """Pipeline du socle, APRÈS la transmission seulement. « Sans suite » exige un motif."""
    if etape not in ETAPES:
        raise ValueError(f"étape inconnue : {etape!r}")
    op = await _opportunite(state, op_id)
    if not op.get("transmise_le"):
        raise ValueError("aucune étape avant la transmission au closer : la progression est calculée")
    if etape == "sans_suite" and not motif.strip():
        raise ValueError("« sans suite » demande un motif")
    close = _maintenant() if etape in ("client", "sans_suite") else None
    async with state._connect() as db:
        await db.execute("UPDATE opportunites SET etape = ?, motif_sans_suite = ?, close_le = COALESCE(?, close_le), "
                         "updated_at = ? WHERE id = ?", (etape, motif.strip(), close, _maintenant(), op_id))
        await db.commit()
    return await _opportunite(state, op_id)


# ── États de la relation et réveils ─────────────────────────────────────────

async def etat_du_compte(state, compte_id: str) -> tuple[str, date | None]:
    async with state._connect() as db:
        async with db.execute("SELECT etat_relation, date_reveil FROM comptes WHERE id = ?", (compte_id,)) as cur:
            row = await cur.fetchone()
    return (row[0] or "active"), _date(row[1])


async def changer_etat(state, compte_id: str, etat: str, *, date_reveil: date | None = None, motif: str = "") -> None:
    """active, veille, sommeil (date de réveil obligatoire) ou close (refus explicite respecté)."""
    if etat not in ETATS:
        raise ValueError(f"état inconnu : {etat!r}")
    if etat == "sommeil" and date_reveil is None:
        raise ValueError("un compte en sommeil a une date de réveil")
    async with state._connect() as db:
        await db.execute("UPDATE comptes SET etat_relation = ?, date_reveil = ?, updated_at = ? WHERE id = ?",
                         (etat, date_reveil.isoformat() if etat == "sommeil" else None, _maintenant(), compte_id))
        await db.commit()
    await state.log_action("etat_relation", "parcours", {"compte": compte_id, "etat": etat, "motif": motif,
                                                          "date_reveil": date_reveil.isoformat() if date_reveil else ""})


async def noter_echeance(state, compte_id: str, echeance: date) -> date:
    """Échéance contractuelle connue (fin d'engagement chez le prestataire actuel) : le compte
    dort jusqu'à 3 mois avant, puis se réveille. Rend la date de réveil."""
    op = await opportunite_ouverte(state, compte_id)
    async with state._connect() as db:
        await db.execute("UPDATE opportunites SET echeance_date = ?, updated_at = ? WHERE id = ?",
                         (echeance.isoformat(), _maintenant(), op["id"]))
        await db.commit()
    reveil = trois_mois_avant(echeance)
    await changer_etat(state, compte_id, "sommeil", date_reveil=reveil, motif=f"échéance du {echeance.isoformat()}")
    return reveil


async def reveiller(state, aujourd_hui: date | None = None) -> list[str]:
    """Réveille les comptes en sommeil dont la date de réveil est passée ; une alerte pour chacun."""
    jour = (aujourd_hui or date.today()).isoformat()
    async with state._connect() as db:
        async with db.execute("SELECT id, name, date_reveil FROM comptes WHERE etat_relation = 'sommeil' "
                              "AND date_reveil IS NOT NULL AND date_reveil <= ?", (jour,)) as cur:
            dus = [tuple(r) for r in await cur.fetchall()]
    for cid, nom, reveil in dus:
        await changer_etat(state, cid, "active", motif="réveil programmé")
        await state.creer_alerte("aujourdhui", f"Réveil du compte {nom} (prévu le {str(reveil)[:10]}) : échéance proche",
                                 compte_id=cid)
    return [cid for cid, _, _ in dus]


async def signal_recu(state, compte_id: str, code: str) -> bool:
    """Un nouveau signal réveille un compte en veille ou en sommeil (jamais un compte clos)."""
    etat, _ = await etat_du_compte(state, compte_id)
    if etat not in ("veille", "sommeil"):
        return False
    await changer_etat(state, compte_id, "active", motif=f"nouveau signal {code}")
    await state.creer_alerte("aujourdhui", f"Compte réveillé par un nouveau signal ({code})", compte_id=compte_id)
    return True


# ── Départ d'un interlocuteur ───────────────────────────────────────────────

async def transferer(state, partant_id: str, successeur_id: str) -> dict:
    """L'interlocuteur part : il passe « partie », son successeur reprend son rôle, son pouvoir, son
    influence et ses relations ; les messages qui lui étaient destinés et pas encore partis sont
    annulés ; l'historique est gardé (journal) et Florian est alerté."""
    partant = await state.get_prospect(partant_id)
    successeur = await state.get_prospect(successeur_id)
    if partant is None or successeur is None:
        raise ValueError("personne inconnue")
    if partant.company_id != successeur.company_id:
        raise ValueError("le successeur doit appartenir au même compte")
    async with state._connect() as db:
        async with db.execute("SELECT role_achat, pouvoir, influence, principal, certitude FROM personnes WHERE id = ?",
                              (partant_id,)) as cur:
            role, pouvoir, influence, principal, certitude = await cur.fetchone()
        await db.execute("UPDATE personnes SET statut_poste = 'partie', principal = ?, updated_at = ? WHERE id = ?",
                         (False, _maintenant(), partant_id))
        await db.execute("UPDATE personnes SET role_achat = COALESCE(role_achat, ?), pouvoir = COALESCE(pouvoir, ?), "
                         "influence = COALESCE(influence, ?), principal = ?, updated_at = ? WHERE id = ?",
                         (role, pouvoir, influence, bool(principal), _maintenant(), successeur_id))
        annules = await db.execute(
            "UPDATE outbox SET status = 'cancelled', error = ?, updated_at = ? "
            "WHERE prospect_id = ? AND status IN ('pending_review', 'a_corriger', 'approved')",
            ("interlocuteur parti", _maintenant(), partant_id))
        n_annules = annules.rowcount
        async with db.execute("SELECT personne_a, personne_b, type, certitude, source FROM relations "
                              "WHERE personne_a = ? OR personne_b = ?", (partant_id, partant_id)) as cur:
            liens = [tuple(r) for r in await cur.fetchall()]
        await db.commit()
    for a, b, t, c, s in liens:
        a2 = successeur_id if a == partant_id else a
        b2 = successeur_id if b == partant_id else b
        if a2 != b2:
            await ajouter_relation(state, a2, b2, t, certitude=c, source=f"repris de {partant_id} ({s})")
    historique = {"partant": partant_id, "successeur": successeur_id, "role_achat": role,
                  "messages_annules": n_annules, "relations_reprises": len(liens)}
    await state.log_action("transfert_relation", "parcours", historique)
    await state.creer_alerte(
        "aujourdhui", f"{partant.first_name} {partant.last_name} a quitté {partant.company} : "
                      f"relation transférée à {successeur.first_name} {successeur.last_name}",
        compte_id=partant.company_id, personne_id=successeur_id)
    if partant.company_id:
        await recalculer(state, partant.company_id)
    return historique


def resume(op: dict) -> str:
    return json.dumps({k: op.get(k) for k in ("maturite", "force_relation", "etape")}, ensure_ascii=False)
