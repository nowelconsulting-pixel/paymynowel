# Modifié par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Sourcing d'une page d'entreprises IDCC 1486 de 10 à 49 salariés, jusqu'à la base.

Pour chaque entreprise : BODACC (procédure collective → pas de prospection), compte et faits
sourcés (IDCC vérifiée, tranche d'effectif), offre d'emploi paie (si France Travail est branché),
personne à contacter (dirigeant ou RAF) avec son adresse si on peut l'affirmer.
Aucun message n'est écrit ni envoyé ici.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import httpx

from sellbird import parcours
from sellbird.models.prospect import Prospect
from sellbird.signals import seed_signal_catalog
from sellbird.sourcing_fr import bodacc, enrichissement, recherche_entreprises
from sellbird.sourcing_fr.adzuna import Adzuna
from sellbird.sourcing_fr.france_travail import FranceTravail, rattacher


@dataclass
class Rapport:
    trouvees: int = 0
    enregistrees: int = 0
    ecartees_procedure: list[str] = field(default_factory=list)
    avec_offre_paie: list[str] = field(default_factory=list)
    contacts: int = 0
    domaines: int = 0             # entreprises dont le site (domaine qui reçoit du courrier) a été trouvé
    reoon: dict = field(default_factory=dict)   # verdicts de Reoon (« sans réponse » : quota atteint ou panne)
    page_lue: int = 0             # entreprises de la page de la cible (0 : la liste est parcourue)
    depuis_offres: int = 0        # entreprises de la cible retrouvées à partir d'une offre d'emploi paie
    france_travail: str = "non branché"
    adzuna: str = "non branché"


MAX_NOMS_PAR_CYCLE = 60    # recherches par nom d'employeur, à 7 appels par seconde au plus


def _panne(err: Exception) -> str:
    """La panne d'une source, sans l'adresse appelée : celle d'Adzuna porte la clé dans ses paramètres."""
    if isinstance(err, httpx.HTTPStatusError):
        return f"en erreur : HTTP {err.response.status_code}"
    if isinstance(err, httpx.HTTPError):
        return f"en erreur : {type(err).__name__}"
    return f"en erreur : {err}"


async def sourcer(state, *, idcc: str = "1486", page: int = 1, client=None, client_bodacc=None,
                  france_travail: FranceTravail | None = None, adzuna: Adzuna | None = None,
                  verifier=None, trouver_site=None) -> Rapport:
    await seed_signal_catalog(state)
    rapport = Rapport()
    if verifier is not None:
        verifier_brut = verifier

        async def verifier(adresse):                       # même vérificateur, verdicts comptés pour le rapport
            v = await verifier_brut(adresse)
            cle = (v or {}).get("status") or "sans réponse"
            rapport.reoon[cle] = rapport.reoon.get(cle, 0) + 1
            return v
    offres = []
    ft = france_travail or FranceTravail()
    # Une source d'offres en panne n'arrête pas le sourcing : le rapport (et le journal du cycle) dit pourquoi.
    if ft.branche:
        try:
            offres = await ft.offres_paie()
            rapport.france_travail = f"{len(offres)} offres paie lues"
        except Exception as err:
            rapport.france_travail = _panne(err)
    az = adzuna or Adzuna()
    if az.branche:
        try:
            lues = await az.offres_paie()
            offres += lues
            rapport.adzuna = f"{len(lues)} offres paie lues"
        except Exception as err:
            rapport.adzuna = _panne(err)
    # D'abord les entreprises qui recrutent en paie (retrouvées depuis les offres), puis une page de la cible :
    # les premières passent en tête, et ce sont les seules dont l'adresse est vérifiée par Reoon (quota quotidien).
    offres_de: dict[str, list] = {}
    entreprises = []
    noms = list(dict.fromkeys(o.entreprise for o in offres if o.entreprise))[:MAX_NOMS_PAR_CYCLE]
    for nom in noms:
        e = await recherche_entreprises.par_nom(nom, idcc=idcc, client=client)
        if e is None:
            continue
        if e.siren not in offres_de:
            entreprises.append(e)
        offres_de.setdefault(e.siren, []).extend(o for o in offres if o.entreprise == nom)
    rapport.depuis_offres = len(entreprises)
    vus = set(offres_de)
    de_la_page = await recherche_entreprises.chercher(idcc=idcc, page=page, client=client)
    rapport.page_lue = len(de_la_page)
    entreprises += [e for e in de_la_page if e.siren not in vus]
    rapport.trouvees = len(entreprises)
    for e in entreprises:
        annonces = await bodacc.annonces(e.siren, client=client_bodacc)
        procedure = bodacc.procedure_collective_recente(annonces)
        cid = await state.enregistrer_entreprise_fr(
            siren=e.siren, nom=e.nom, idcc=e.idcc, idcc_certitude="verifie", siret_siege=e.siret_siege,
            industry=e.naf, company_size=e.effectif, location=f"{e.code_postal} {e.ville}".strip(),
            source_url=e.lien)
        rapport.enregistrees += 1
        await state.noter_fait("IDCC_DECLAREE", company_id=cid, collector="recherche_entreprises",
                               evidence_url=e.lien, certitude="verifie", value_text=",".join(e.idcc))
        await state.noter_fait("TRANCHE_EFFECTIF", company_id=cid, collector="recherche_entreprises",
                               evidence_url=e.lien, certitude="verifie", value_text=e.effectif)
        if procedure:
            await state.noter_fait("PROCEDURE_COLLECTIVE", company_id=cid, collector="bodacc",
                                   evidence_url=procedure.lien, certitude="verifie", value_num=1,
                                   extrait=f"Publiée le {procedure.date}")
            rapport.ecartees_procedure.append(e.siren)
            continue
        siennes = offres_de.get(e.siren) or rattacher(offres, e.siren, e.nom)
        if siennes:
            await state.noter_fait("OFFRE_EMPLOI_PAIE", company_id=cid, collector=siennes[0].source,
                                   evidence_url=siennes[0].lien, certitude="verifie",
                                   value_num=len(siennes), extrait=siennes[0].intitule)
            rapport.avec_offre_paie.append(e.siren)
            await parcours.signal_recu(state, cid, "OFFRE_EMPLOI_PAIE")
        domaine = (await trouver_site(e)) if trouver_site else ""
        rapport.domaines += bool(domaine)
        c = await enrichissement.contact(e, domaine=domaine, verifier=verifier if siennes else None)
        if c is None:
            continue
        pid = await state.add_prospect(Prospect(
            first_name=c.prenom, last_name=c.nom, title=c.fonction, company=e.nom, company_id=cid,
            email=c.email, email_status=c.email_status, email_verified=c.email_status == "verified",
            source="sirene"))
        rapport.contacts += 1
        if pid:
            # Phase 6 : rôle d'achat déduit de la fonction publiée (RNE), relations, deux axes.
            await parcours.qualifier_personne(state, pid)
            await parcours.relations_depuis_faits(state, cid)
            await parcours.recalculer(state, cid)
    return rapport
