# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Échantillon réel d'entreprises IDCC 1486 de 10 à 49 salariés, pour vérification humaine.

    python -m sellbird.sourcing_fr.echantillon 30 ../docs/phases/phase-5-echantillon.md

Appels réels : API Recherche d'entreprises et BODACC seulement (publics, sans clé, 7 appels/s).
Rien n'est écrit en base. Les noms des dirigeants ne sont pas recopiés (seule leur qualité).
"""

import asyncio
import sys
from datetime import date

from sellbird.sourcing_fr import bodacc, recherche_entreprises


async def echantillon(n: int) -> list[dict]:
    lignes, page = [], 1
    while len(lignes) < n and page <= 20:
        for e in await recherche_entreprises.chercher(page=page, essais=12):
            if len(lignes) >= n:
                break
            try:
                procedure = bodacc.procedure_collective_recente(await bodacc.annonces(e.siren, essais=12))
            except Exception:
                procedure = "indisponible"
                await asyncio.sleep(5)
            d = recherche_entreprises.dirigeant_cible(e)
            lignes.append({"e": e, "procedure": procedure, "contact": d.qualite if d else "aucun dirigeant publié"})
        page += 1
    return lignes


def tableau(lignes: list[dict]) -> str:
    out = ["| N° | Entreprise | SIREN | IDCC (certitude) | Effectif (INSEE) | Commune | NAF | Personne à contacter | BODACC | Vérifier | Exact ? |",
           "|---|---|---|---|---|---|---|---|---|---|---|"]
    for i, l in enumerate(lignes, 1):
        e = l["e"]
        if l["procedure"] == "indisponible":
            bod = "non vérifié (BODACC indisponible)"
        elif l["procedure"]:
            bod = f"[procédure collective {l['procedure'].date}]({l['procedure'].lien})"
        else:
            bod = "aucune procédure (36 mois)"
        out.append(f"| {i} | {e.nom} | {e.siren} | {', '.join(e.idcc)} (vérifiée, DSN) | {e.effectif} | "
                   f"{e.code_postal} {e.ville} | {e.naf} | {l['contact']} | {bod} | [fiche]({e.lien}) | ☐ |")
    return "\n".join(out)


def main() -> None:
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 30
    sortie = sys.argv[2] if len(sys.argv) > 2 else ""
    lignes = asyncio.run(echantillon(n))
    texte = tableau(lignes)
    if sortie:
        with open(sortie, "w", encoding="utf-8") as f:
            f.write(ENTETE.format(date=date.today().strftime("%d/%m/%Y"), n=len(lignes)) + texte + "\n" + PIED)
    print(texte)


ENTETE = """# Phase 5 — Échantillon réel (IDCC 1486, 10 à 49 salariés)

Généré le {date} par `python -m sellbird.sourcing_fr.echantillon` : {n} entreprises actives et diffusibles,
dans l'ordre rendu par l'API Recherche d'entreprises (filtres `id_convention_collective=1486`,
`tranche_effectif_salarie=11,12`, `etat_administratif=A`), puis contrôlées au BODACC.

**Critère d'acceptation (PROMPT_MAITRE § 11, phase 5) : au moins 90 % des faits exacts, vérification
manuelle consignée. État : ⏳ en attente de Florian.** Pour chaque ligne, ouvrir la fiche, vérifier
l'IDCC, l'effectif, la commune et la qualité du dirigeant, puis cocher « Exact ? » (☑) ou noter l'écart.

Sources et certitudes :
- IDCC : liste des conventions déclarées en DSN, publiée par l'API (certitude « vérifiée ») ;
- effectif, commune, NAF : répertoire SIRENE (INSEE) via l'API ;
- personne à contacter : dirigeants publiés (RNE) ; seule la qualité est recopiée ici ;
- BODACC : annonces de procédure collective des 36 derniers mois (une entreprise concernée n'est pas prospectée) ;
- offre d'emploi paie (France Travail) et adresse vérifiée (Reoon) : non branchés à cette date.

"""
PIED = """
## Vérification de Florian

| Faits vérifiés | Exacts | Taux | Date | Commentaire |
|---|---|---|---|---|
| | | | | |
"""

if __name__ == "__main__":
    main()
