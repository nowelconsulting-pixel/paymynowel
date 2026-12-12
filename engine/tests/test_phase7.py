# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Phase 7 — lecteur de réponses, playbook versionné, dossier de transmission, consignes en
français. Le modèle est simulé : aucun appel à l'API Claude, aucun e-mail réel."""

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from sellbird import dossier, lecteur, parcours, playbooks
from sellbird.integrations.mail_provider import InboundMessage
from sellbird.models.prospect import Prospect
from sellbird.signals import seed_signal_catalog
from sellbird.trainer import amorcer_playbook
from tests.test_outbox_native import FakeProvider, StubBrain, make_handler, state  # noqa: F401

DEPLOY = Path(__file__).resolve().parent.parent / "deploy"
REPONSE = ("Bonjour, notre gestionnaire de paie part fin janvier et les bulletins sortent souvent en retard. "
           "Nous faisons 18 bulletins par mois. Combien coûterait votre service ? "
           "C'est moi qui décide, après avis de notre expert-comptable.")


class LecteurSimule(StubBrain):
    """Rend le JSON du lecteur pour la lecture, le comportement de StubBrain sinon."""
    def __init__(self, lu: dict, **k):
        super().__init__(**k)
        self.lu = lu
        self.lectures = 0

    async def think(self, prompt, session_id=None, agent="", task=""):
        if task == "lire_reponse":
            self.lectures += 1
            assert "<untrusted" in prompt          # la réponse est passée comme donnée
            return "Voici :\n" + json.dumps(self.lu, ensure_ascii=False)
        return await super().think(prompt, session_id, agent, task)


LU = {"douleur": "les bulletins sortent souvent en retard", "declencheur": "notre gestionnaire de paie part fin janvier",
      "circuit_decision": "C'est moi qui décide, après avis de notre expert-comptable", "cout_actuel": "",
      "echeance": "", "echeance_date": "", "nb_bulletins": 18,
      "signaux": [{"code": "QUESTION_PRIX", "extrait": "Combien coûterait votre service ?"},
                  {"code": "DEMANDE_DEVIS", "extrait": "Envoyez-moi un devis"},          # inventé : écarté
                  {"code": "INCONNU", "extrait": "Bonjour"}]}                          # hors liste : écarté


def test_le_lecteur_n_accepte_que_ce_que_le_prospect_a_ecrit():
    lu = lecteur.analyser("blabla " + json.dumps(LU, ensure_ascii=False) + " fin", REPONSE)
    assert [s["code"] for s in lu["signaux"]] == ["QUESTION_PRIX"]
    assert lu["nb_bulletins"] == 18 and lu["douleur"]
    assert lecteur.analyser("pas de json", REPONSE)["signaux"] == []
    assert lecteur.analyser(json.dumps({"echeance_date": "fin juin", "nb_bulletins": "x"}), REPONSE)["echeance_date"] == ""


async def _contact(state, email="marc@conseil-a.example", fonction="Président"):
    await seed_signal_catalog(state)
    cid = await state.enregistrer_entreprise_fr(siren="111111111", nom="Conseil A", idcc=["1486"],
                                                idcc_certitude="verifie",
                                                source_url="https://annuaire-entreprises.data.gouv.fr/entreprise/111111111")
    pid = await state.add_prospect(Prospect(first_name="Marc", last_name="Dupont", title=fonction, company="Conseil A",
                                            company_id=cid, email=email, email_status="verified",
                                            email_verified=True, status="contacted"))
    await parcours.qualifier_personne(state, pid)
    return cid, pid


@pytest.mark.asyncio
async def test_une_reponse_remplit_la_grille_classe_les_signaux_et_alerte_dans_le_meme_cycle(state):  # noqa: F811
    cid, pid = await _contact(state)
    provider = FakeProvider()
    provider.inbound = [InboundMessage(provider_id="r1", from_email="marc@conseil-a.example",
                                       subject="Re: Votre recrutement en paie", body=REPONSE)]
    handler = make_handler(state, provider)
    handler.brain = LecteurSimule(LU)
    await handler._run_native()
    assert handler.brain.lectures == 1
    op = await parcours.opportunite_ouverte(state, cid)
    assert op["douleur"] == LU["douleur"] and op["nb_bulletins"] == 18 and "expert-comptable" in op["circuit_decision"]
    assert (op["maturite"], op["force_relation"]) == ("pret", "decideur_engage")
    faits = {f["signal_code"]: f for f in await state.get_observations(company_id=cid)}
    assert faits["QUESTION_PRIX"]["evidence_url"] == "reponse:r1" and "DEMANDE_DEVIS" not in faits
    motifs = [a["motif"] for a in await state.alertes_ouvertes()]
    assert any(m.startswith("Question de prix") for m in motifs)          # signal immédiat : alerte
    assert all(r["status"] == "pending_review" for r in await state.get_outbox())   # rien ne part


@pytest.mark.asyncio
async def test_le_playbook_1486_est_amorce_depuis_un_texte_et_active_par_une_personne(state):  # noqa: F811
    v1 = await amorcer_playbook(state, DEPLOY / "playbook-1486.md")
    assert v1["version"] == 1 and len(v1["axes"]) == 6 and len(v1["questions"]) == 5
    assert all(a.endswith("?") for a in v1["axes"])                      # des questions, jamais des constats
    assert await playbooks.actif(state) is None                          # proposé, pas actif
    if state.db_path.startswith("pg:"):
        with pytest.raises(Exception, match="Seul un administrateur authentifié"):
            await playbooks.activer(state, v1["id"])                     # le moteur n'active jamais
        return
    await playbooks.activer(state, v1["id"])
    assert (await playbooks.actif(state))["version"] == 1
    v2 = await amorcer_playbook(state, DEPLOY / "playbook-1486.md")
    assert v2["version"] == 2 and (await playbooks.actif(state))["version"] == 1
    with pytest.raises(ValueError):
        await playbooks.proposer_version(state, "rien d'utile")


@pytest.mark.asyncio
async def test_le_dossier_de_transmission_est_genere_la_veille(state):  # noqa: F811
    cid, pid = await _contact(state)
    op = await parcours.opportunite_ouverte(state, cid)
    await parcours.noter_engagement(state, pid, 2)
    await parcours.noter_grille(state, op["id"], douleur="Bulletins en retard", circuit_decision="Le président décide")
    demain = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=20)
    op = await parcours.transmettre(state, op["id"], personne_id=pid, debut=demain.isoformat(),
                                    objectif="Décider d'un diagnostic complet")
    assert await dossier.generer_la_veille(state, demain - timedelta(days=3)) == []
    assert await dossier.generer_la_veille(state) == [op["rendez_vous_id"]]
    assert await dossier.generer_la_veille(state) == []               # une seule fois
    d = await dossier.construire(state, op["rendez_vous_id"])
    texte = dossier.en_texte(d)
    assert "Conseil A" in texte and "Décider d'un diagnostic complet" in texte
    assert "Nombre de bulletins par mois inconnu" in texte              # QA16 : signalé, pas bloquant
    assert d["personnes"][0]["role"] == "décideur"
    assert any("Dossier de transmission prêt" in a["motif"] for a in await state.alertes_ouvertes())


def test_les_consignes_et_guides_sont_en_francais_quand_la_langue_est_fr():
    from sellbird.brain import Brain
    from sellbird.config import BrainConfig
    fr = Brain(None, BrainConfig(langue="fr"))
    assert "NOWEL RH" in fr.load_prompt("handler", stage="qualification", booking="diagnostic")
    assert "diagnostic paie de 30 minutes" in fr.load_skill("offer_strategy")
    assert "convention Syntec" in fr.load_prompt("system", company_name="NOWEL RH", product_description="paie")
    assert "NOWEL RH" not in Brain(None).load_prompt("handler", stage="x", booking="y")   # défaut inchangé
    from sellbird.config import load_config
    assert load_config(str(DEPLOY / "sellbird.nowel-rh.yaml")).brain.langue == "fr"


def test_le_jeu_de_reponses_de_reference_est_complet():
    """Critère de phase 7 mesuré à la mise en service (vrai modèle) : 20 réponses de référence,
    au moins 90 % bien classées. Ici, seulement la forme du jeu."""
    jeu = json.loads((Path(__file__).parent / "donnees" / "reponses_reference.json").read_text(encoding="utf-8"))
    assert len(jeu) == 20 and all({"texte", "intention", "signaux"} <= set(r) for r in jeu)
    for r in jeu:
        for s in r["signaux"]:
            assert s in lecteur.SIGNAUX
