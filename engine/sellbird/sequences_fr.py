# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Séquence « recrutement paie » (phase 7 resserrée) : un seul gabarit, en français.

Cible : entreprises IDCC 1486 (bureaux d'études techniques, cabinets d'ingénieurs-conseils,
sociétés de conseil, dite Syntec), de 10 à 49 salariés, à convention vérifiée, sans procédure
collective, qui publient une offre d'emploi paie. Offre : un diagnostic paie de 30 minutes.

Aucun modèle de langue : le texte est fixe, seules les variables de fusion du Sender sont
remplies. Chaque message attend l'accord de Florian dans l'écran de validation.
Texte à relire par Florian avant la mise en service (questions-en-attente, QA15).
"""

from __future__ import annotations

from sellbird.models.campaign import Campaign, EmailStep

NOM_CAMPAGNE = "Recrutement paie IDCC 1486"

SEQUENCE_RECRUTEMENT_PAIE = [
    EmailStep(step=1, delay_days=0, subject="Votre recrutement en paie", body=(
        "Bonjour {{first_name}} {{last_name}},\n\n"
        "J'ai vu que {{company}} recrute en paie. Pendant un recrutement, les bulletins doivent "
        "continuer de sortir justes et à l'heure, avec les règles propres à la convention Syntec.\n\n"
        "NOWEL RH prend en charge la paie des cabinets de 10 à 49 salariés relevant de cette "
        "convention. Je vous propose un diagnostic paie de 30 minutes, sans engagement : nous "
        "regardons ensemble vos bulletins et vos points de vigilance.\n\n"
        "Seriez-vous disponible la semaine prochaine ?\n\n"
        "Bien cordialement,")),
    EmailStep(step=2, delay_days=4, subject="Re: Votre recrutement en paie", body=(
        "Bonjour {{first_name}} {{last_name}},\n\n"
        "Je me permets de revenir vers vous. Le temps de trouver la bonne personne, nous pouvons "
        "assurer la paie de {{company}}, ou simplement vérifier vos derniers bulletins pendant le "
        "diagnostic de 30 minutes.\n\n"
        "Un créneau vous conviendrait-il ?\n\n"
        "Bien cordialement,")),
    EmailStep(step=3, delay_days=5, subject="Re: Votre recrutement en paie", body=(
        "Bonjour {{first_name}} {{last_name}},\n\n"
        "Je ne veux pas encombrer votre messagerie : c'est mon dernier message à ce sujet. Si le "
        "diagnostic paie vous intéresse plus tard, il suffit de répondre à cet e-mail.\n\n"
        "Bien cordialement,")),
]


async def campagne_recrutement_paie(state) -> str | None:
    """Crée la campagne (brouillon) pour les contacts qui y ont droit ; None s'il n'y en a pas.

    Le Sender la met en file : chaque message est créé « à valider »."""
    personnes = await state.prospects_recrutement_paie()
    if not personnes:
        return None
    campagne = Campaign(id="", name=NOM_CAMPAGNE, channel="email",
                        sequence=list(SEQUENCE_RECRUTEMENT_PAIE), prospect_ids=personnes, status="draft")
    return await state.add_campaign(campagne)
