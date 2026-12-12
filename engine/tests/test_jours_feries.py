# Créé par NOWEL RH, 2026-12-02 (voir CHANGELOG-NOWEL-RH.md).
"""Aucun envoi ni relance un jour férié ; report au jour ouvré suivant. API Nager.Date simulée."""

from datetime import date, datetime

import httpx
import pytest

import sellbird.agents.sender as sender_mod
from sellbird import jours_feries
from tests.test_outbox_native import FakeProvider, _now_iso, make_sender, seed_prospect, state  # noqa: F401

pytestmark = pytest.mark.jours_feries
REPONSE = [{"date": "2027-05-13", "localName": "Ascension", "counties": None},
           {"date": "2027-12-25", "localName": "Noël", "counties": None},
           {"date": "2027-12-26", "localName": "Saint-Étienne", "counties": ["FR-57", "FR-67", "FR-68"]}]


def _client(appels, statut=200):
    def repondre(req):
        appels.append(str(req.url))
        return httpx.Response(statut, json=REPONSE)
    return httpx.AsyncClient(transport=httpx.MockTransport(repondre))


@pytest.mark.asyncio
async def test_les_feries_nationaux_sont_lus_une_fois_par_an_puis_gardes(state):  # noqa: F811
    appels = []
    assert await jours_feries.est_ferie(state, date(2027, 5, 13), _client(appels)) is True     # férié mobile
    assert await jours_feries.est_ferie(state, date(2027, 12, 26), _client(appels)) is False   # Alsace-Moselle seulement
    assert await jours_feries.est_ferie(state, date(2027, 5, 14), _client(appels)) is False
    assert appels == ["https://date.nager.at/api/v3/PublicHolidays/2027/FR"]                    # en cache ensuite


@pytest.mark.asyncio
async def test_api_injoignable_repli_sur_les_feries_fixes_sans_cache(state):  # noqa: F811
    appels = []
    assert await jours_feries.est_ferie(state, date(2028, 7, 14), _client(appels, 503)) is True
    assert not await state.get_setting("feries:FR:2028")                                         # on réessaiera


@pytest.mark.asyncio
async def test_rien_ne_part_un_jour_ferie_et_tout_part_le_jour_ouvre_suivant(state, monkeypatch):  # noqa: F811
    await state.set_setting("feries:FR:2027", '["2027-12-25"]')
    pid = await seed_prospect(state)
    await state.add_outbox_item(prospect_id=pid, to_email="jane@acme.com", subject="hello",
                                body="A short, plain note. Question?", send_at="2026-11-30T08:00:00",
                                status="approved", approved_by="you", campaign_id="c1", step=1)

    class Horloge(datetime):
        jour = datetime(2027, 12, 25, 10, 0)

        @classmethod
        def now(cls, tz=None):
            return cls.jour.replace(tzinfo=tz) if tz else cls.jour
    monkeypatch.setattr(sender_mod, "datetime", Horloge)
    provider = FakeProvider()
    await make_sender(state, provider)._drain_due()
    assert provider.sent == []
    assert (await state.get_outbox())[0]["status"] == "approved"            # il attend, sans erreur
    Horloge.jour = datetime(2027, 12, 27, 10, 0)
    await make_sender(state, provider)._drain_due()
    assert [m["to"] for m in provider.sent] == ["jane@acme.com"]
