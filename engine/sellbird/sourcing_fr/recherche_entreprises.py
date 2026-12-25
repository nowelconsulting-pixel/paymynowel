# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""API Recherche d'entreprises (https://recherche-entreprises.api.gouv.fr), publique, sans clé.

Filtres vérifiés le 01/12/2026 : ``id_convention_collective`` (IDCC), ``tranche_effectif_salarie``
(codes INSEE : 11 = 10 à 19 salariés, 12 = 20 à 49), ``etat_administratif=A`` (active).
La liste des IDCC vient des déclarations sociales (DSN) : une IDCC présente est un fait vérifié
par cette source officielle.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field

import httpx

from sellbird.sourcing_fr.limiteur import LIMITEUR

URL = "https://recherche-entreprises.api.gouv.fr/search"
FICHE = "https://annuaire-entreprises.data.gouv.fr/entreprise/{siren}"
TRANCHES = {"11": "10 à 19 salariés", "12": "20 à 49 salariés"}
QUALITES_CIBLES = ("président", "gérant", "directeur général", "directeur administratif",
                   "directeur financier", "responsable administratif")


@dataclass
class Dirigeant:
    nom: str
    prenoms: str
    qualite: str


@dataclass
class Entreprise:
    siren: str
    nom: str
    idcc: list[str]
    tranche: str
    naf: str
    adresse: str
    code_postal: str
    ville: str
    siret_siege: str
    date_creation: str
    dirigeants: list[Dirigeant] = field(default_factory=list)
    diffusible: bool = True

    @property
    def lien(self) -> str:
        return FICHE.format(siren=self.siren)

    @property
    def effectif(self) -> str:
        return TRANCHES.get(self.tranche, self.tranche)


def lire(resultat: dict) -> Entreprise:
    siege = resultat.get("siege") or {}
    comp = resultat.get("complements") or {}
    dirigeants = [
        Dirigeant(nom=d.get("nom") or "", prenoms=d.get("prenoms") or "", qualite=d.get("qualite") or "")
        for d in (resultat.get("dirigeants") or []) if d.get("type_dirigeant") == "personne physique"
    ]
    return Entreprise(
        siren=resultat["siren"], nom=resultat.get("nom_complet") or "",
        idcc=list(comp.get("liste_idcc") or siege.get("liste_idcc") or []),
        tranche=resultat.get("tranche_effectif_salarie") or siege.get("tranche_effectif_salarie") or "",
        naf=resultat.get("activite_principale") or "", adresse=siege.get("adresse") or "",
        code_postal=siege.get("code_postal") or "", ville=siege.get("libelle_commune") or "",
        siret_siege=siege.get("siret") or "", date_creation=resultat.get("date_creation") or "",
        dirigeants=dirigeants, diffusible=(resultat.get("statut_diffusion") or "O") == "O",
    )


def agence_d_emploi(naf: str) -> bool:
    """NAF 78 : placement, intérim, mise à disposition de personnel. Souvent en Syntec, jamais l'employeur final."""
    return (naf or "").startswith("78.")


def outre_mer(code_postal: str) -> bool:
    """Codes postaux 97x et 98x : départements et collectivités d'outre-mer (prospection en métropole seulement, décision de Florian)."""
    return code_postal.strip().startswith(("97", "98"))


async def chercher(idcc: str = "1486", tranches=("11", "12"), page: int = 1, par_page: int = 25,
                   client: httpx.AsyncClient | None = None, limiteur=LIMITEUR, essais: int = 3) -> list[Entreprise]:
    """Une page d'entreprises actives de cette IDCC et de ces tranches d'effectif.

    Les entreprises non diffusibles, d'outre-mer, ou dont l'IDCC demandée n'apparaît pas sont écartées.
    Reprise sur erreur : 429 et 5xx retentés ``essais`` fois, avec attente croissante.
    """
    params = {"id_convention_collective": idcc, "tranche_effectif_salarie": ",".join(tranches),
              "etat_administratif": "A", "page": page, "per_page": par_page}
    propre = client is None
    client = client or httpx.AsyncClient(timeout=20)
    try:
        for essai in range(essais):
            await limiteur.attendre()
            try:
                reponse = await client.get(URL, params=params)
            except httpx.TransportError:
                await asyncio.sleep(1 + 2 * essai)
                continue
            if reponse.status_code == 429 or reponse.status_code >= 500:
                await asyncio.sleep(1 + 2 * essai)
                continue
            reponse.raise_for_status()
            trouvees = [lire(r) for r in reponse.json().get("results") or []]
            return [e for e in trouvees if e.diffusible and idcc in e.idcc and e.tranche in tranches
                    and not outre_mer(e.code_postal) and not agence_d_emploi(e.naf)]
        raise RuntimeError(f"API Recherche d'entreprises indisponible après {essais} essais")
    finally:
        if propre:
            await client.aclose()


async def par_nom(nom: str, idcc: str = "1486", tranches=("11", "12"), client: httpx.AsyncClient | None = None,
                  limiteur=LIMITEUR) -> Entreprise | None:
    """L'entreprise qui porte ce nom (celui d'une offre d'emploi), si elle est dans la cible :
    cette IDCC, ces tranches d'effectif, active, diffusible, en métropole. None sinon.

    Le nom doit correspondre (après normalisation) au nom officiel ou y figurer en mots entiers :
    une recherche floue qui renverrait une autre entreprise est écartée. La recherche se fait sans filtre
    de taille : si l'entreprise qui porte ce nom est trop grande, l'offre est la sienne, pas celle d'une
    petite homonyme ou filiale de la cible."""
    from sellbird.sourcing_fr.france_travail import _normaliser
    cible = _normaliser(nom)
    if len(cible) < 3:
        return None
    params = {"q": nom, "id_convention_collective": idcc, "etat_administratif": "A", "page": 1, "per_page": 5}
    propre = client is None
    client = client or httpx.AsyncClient(timeout=20)
    try:
        await limiteur.attendre()
        try:
            reponse = await client.get(URL, params=params)
        except httpx.TransportError:
            return None
        if reponse.status_code >= 400:
            return None
        lues = [lire(r) for r in reponse.json().get("results") or []]
        exactes = [e for e in lues if _normaliser(e.nom) == cible]
        proches = [e for e in lues if f" {cible} " in f" {_normaliser(e.nom)} "]
        e = (exactes or proches or [None])[0]               # celle qui porte le nom, quelle que soit sa taille
        if e and e.diffusible and idcc in e.idcc and e.tranche in tranches \
                and not outre_mer(e.code_postal) and not agence_d_emploi(e.naf):
            return e
        return None
    finally:
        if propre:
            await client.aclose()


def dirigeant_cible(entreprise: Entreprise) -> Dirigeant | None:
    """Le dirigeant à qui écrire : président, gérant ou directeur administratif et financier."""
    for qualite in QUALITES_CIBLES:
        for d in entreprise.dirigeants:
            if qualite in d.qualite.lower():
                return d
    return entreprise.dirigeants[0] if entreprise.dirigeants else None
