# Créé par NOWEL RH, 2026-12-06 (voir CHANGELOG-NOWEL-RH.md).
"""File LinkedIn manuelle : 5 à 10 personnes par jour, raison et message préparés, mêmes garde-fous
que la prospection par e-mail, une personne une seule fois. Jamais d'envoi ni d'appel externe."""

import pytest

from sellbird import file_linkedin
from sellbird.models.conversation import Conversation  # noqa: F401
from sellbird.models.prospect import Prospect
from tests.test_outbox_native import state  # noqa: F401


async def _personne(state, n, *, idcc="verifie", exclusion=None, status="new", statut_poste="en_poste", email=None):
    cid = await state.enregistrer_entreprise_fr(siren=f"{100000000 + n}", nom=f"Cabinet {n}", idcc=["1486"],
                                                idcc_certitude=idcc)
    if exclusion:
        async with state._connect() as db:
            await db.execute("UPDATE comptes SET exclusion = ? WHERE id = ?", (exclusion, cid))
            await db.commit()
    pid = await state.add_prospect(Prospect(first_name=f"Prénom{n}", last_name="Nom", title="Dirigeant",
                                            company=f"Cabinet {n}", company_id=cid, status=status,
                                            email=email or f"p{n}@cabinet{n}.example",
                                            linkedin_url=f"https://www.linkedin.com/in/p{n}"))
    if statut_poste != "en_poste":
        async with state._connect() as db:
            await db.execute("UPDATE personnes SET statut_poste = ? WHERE id = ?", (statut_poste, pid))
            await db.commit()
    return pid, cid


async def _file(state, jour):
    async with state._connect() as db:
        async with db.execute("SELECT personne_id, raison, message, fait FROM file_linkedin WHERE jour = ? "
                              "ORDER BY personne_id", (jour,)) as cur:
            return await cur.fetchall()


@pytest.mark.asyncio
async def test_la_file_du_jour_compte_dix_personnes_au_plus_une_seule_fois(state):  # noqa: F811
    ids = [(await _personne(state, n))[0] for n in range(14)]
    assert await file_linkedin.preparer(state, jour="2026-12-07") == 10
    assert await file_linkedin.preparer(state, jour="2026-12-07") == 0           # idempotent
    lundi = {r[0] for r in await _file(state, "2026-12-07")}
    assert len(lundi) == 10 and lundi <= set(ids)
    assert await file_linkedin.preparer(state, jour="2026-12-08") == 4           # les 4 restantes, jamais deux fois
    mardi = {r[0] for r in await _file(state, "2026-12-08")}
    assert mardi == set(ids) - lundi
    assert await file_linkedin.preparer(state, jour="2026-12-09") == 0


@pytest.mark.asyncio
async def test_seules_les_personnes_eligibles_entrent_dans_la_file(state):  # noqa: F811
    bonne, _ = await _personne(state, 1)
    await _personne(state, 2, idcc="hypothese")                                  # convention non vérifiée (QA12)
    await _personne(state, 3, exclusion="client")                                # compte exclu
    await _personne(state, 4, status="opted_out")                                # désinscrite
    await _personne(state, 5, statut_poste="partie")                             # partie de l'entreprise
    await _personne(state, 6, email="refus@opposee.example")
    await state.add_suppression("domain", "opposee.example", "manual")           # opposition sur son domaine
    assert await file_linkedin.preparer(state, jour="2026-12-07") == 1
    ligne = (await _file(state, "2026-12-07"))[0]
    assert ligne[0] == bonne and "1486" in ligne[1] and ligne[3] in (0, False)


@pytest.mark.asyncio
async def test_la_raison_vient_du_signal_et_le_message_reste_court_et_a_relire(state):  # noqa: F811
    pid, cid = await _personne(state, 1)
    await state.upsert_signal_code("recrutement_paie", label="Recrutement paie", status="confirmed")
    await state.add_observation(company_id=cid, signal_code="recrutement_paie", collector="adzuna", value_text="x")
    await file_linkedin.preparer(state, jour="2026-12-07")
    _, raison, message, _ = (await _file(state, "2026-12-07"))[0]
    assert raison == "Signal : Recrutement paie"
    assert message.startswith("Bonjour Prénom1,") and "Recrutement paie" in message and len(message) <= 300
    assert "@" not in message and "http" not in message                         # rien d'autre qu'un texte à relire


def test_le_jour_est_celui_de_paris_pas_celui_d_utc():
    from datetime import datetime, timezone
    minuit_paris = datetime(2026, 12, 6, 23, 30, tzinfo=timezone.utc)           # 00 h 30 le 07/12 à Paris
    assert file_linkedin.jour_de_paris(minuit_paris) == "2026-12-07"


@pytest.mark.asyncio
async def test_la_purge_d_une_personne_retire_aussi_sa_ligne_de_file(state):  # noqa: F811
    from tests import base_directe
    pid, _ = await _personne(state, 1)
    await file_linkedin.preparer(state, jour="2026-12-07")
    async with base_directe.connexion_async(state.db_path) as db:
        await db.execute("UPDATE personnes SET created_at = '2023-01-01T09:00:00' WHERE id = ?", (pid,))
        await db.commit()
    assert await state.purger_inactifs(24) == 1
    assert await _file(state, "2026-12-07") == []
