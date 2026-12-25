# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Séquence « recrutement paie » (phase 7 resserrée) : un seul gabarit, en français.

Cible : entreprises IDCC 1486 (bureaux d'études techniques, cabinets d'ingénieurs-conseils,
sociétés de conseil, dite Syntec), de 10 à 49 salariés, à convention vérifiée, sans procédure
collective, qui publient une offre d'emploi paie. Offre : un diagnostic paie de 30 minutes.

Aucun modèle de langue : le texte est fixe, seules les variables de fusion du Sender sont
remplies. L'accroche ({{personalization}}) cite l'annonce paie de l'entreprise : une raison vraie,
propre à chaque prospect, tirée du fait OFFRE_EMPLOI_PAIE. Chaque message attend l'accord de Florian dans l'écran de validation.
Texte à relire par Florian avant la mise en service (questions-en-attente, QA15).
"""

from __future__ import annotations

from sellbird.models.campaign import Campaign, EmailStep

NOM_CAMPAGNE = "Recrutement paie IDCC 1486"

SEQUENCE_RECRUTEMENT_PAIE = [
    EmailStep(step=1, delay_days=0, subject="Votre recrutement en paie", body=(
        "Bonjour {{first_name}} {{last_name}},\n\n"
        "{{personalization}} Pendant un recrutement, les bulletins doivent "
        "continuer de sortir justes et à l'heure, avec les règles propres à la convention Syntec.\n\n"
        "NOWEL RH prend en charge la paie des cabinets de 10 à 49 salariés relevant de cette "
        "convention. Je vous propose un diagnostic paie de 30 minutes, sans engagement : nous "
        "regardons ensemble vos bulletins et vos points de vigilance.\n\n"
        "Seriez-vous disponible la semaine prochaine ?\n\n"
        "Cordialement,")),
    EmailStep(step=2, delay_days=4, subject="Re: Votre recrutement en paie", body=(
        "Bonjour {{first_name}} {{last_name}},\n\n"
        "Un mot de plus sur votre recrutement en paie : le temps de trouver la bonne personne, "
        "nous pouvons assurer la paie de {{company}}, ou simplement vérifier vos derniers bulletins pendant le "
        "diagnostic de 30 minutes.\n\n"
        "Un créneau vous conviendrait-il ?\n\n"
        "Cordialement,")),
    EmailStep(step=3, delay_days=5, subject="Re: Votre recrutement en paie", body=(
        "Bonjour {{first_name}} {{last_name}},\n\n"
        "Je ne veux pas encombrer votre messagerie : c'est mon dernier message à ce sujet. Si le "
        "diagnostic paie vous intéresse plus tard, il suffit de répondre à cet e-mail.\n\n"
        "Cordialement,")),
]


async def campagne_recrutement_paie(state) -> str | None:
    """Crée la campagne (brouillon) pour les contacts qui y ont droit ; None s'il n'y en a pas.

    Le Sender la met en file : chaque message est créé « à valider »."""
    personnes = await state.prospects_recrutement_paie()
    if not personnes:
        return None
    await _noter_accroches(state, personnes)
    campagne = Campaign(id="", name=NOM_CAMPAGNE, channel="email",
                        sequence=list(SEQUENCE_RECRUTEMENT_PAIE), prospect_ids=personnes, status="draft")
    return await state.add_campaign(campagne)


def accroche(intitule: str) -> str:
    """La première phrase du message : l'annonce paie de l'entreprise, sinon le simple fait qu'elle recrute."""
    intitule = " ".join((intitule or "").split())[:90]
    return f"J'ai vu votre annonce « {intitule} »." if intitule else "J'ai vu que vous recrutez en paie."


async def _noter_accroches(state, personnes: list[str]) -> None:
    """Range dans personalization_notes l'accroche tirée de la dernière offre paie du compte."""
    async with state._connect() as db:
        for pid in personnes:
            async with db.execute(
                "SELECT o.extrait FROM personnes p JOIN observations o ON o.company_id = p.company_id "
                "WHERE p.id = ? AND o.signal_code = 'OFFRE_EMPLOI_PAIE' ORDER BY o.observed_at DESC LIMIT 1",
                (pid,)) as cur:
                ligne = await cur.fetchone()
            await db.execute("UPDATE personnes SET personalization_notes = ? WHERE id = ?",
                             (accroche(ligne[0] if ligne else ""), pid))
        await db.commit()
