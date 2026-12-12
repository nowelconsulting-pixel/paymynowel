"""Fonctions de compatibilité (migration 0009) : même résultat que SQLite, forme par forme."""

import datetime as dt
import sqlite3

import pytest


def _sqlite(sql, *params):
    with sqlite3.connect(":memory:") as c:
        return c.execute(sql, params).fetchone()[0]


@pytest.mark.parametrize("texte", ['{"checked_at": "2026-03-01T10:00:00"}', "pas du json", "", '["x"]'])
def test_json_valid_et_json_extract_comme_sqlite(s, texte):
    s.comme("service_role")
    assert s.un("select public.json_valid(%s)", (texte,)) == _sqlite("select json_valid(?)", texte)
    attendu = _sqlite("select CASE WHEN json_valid(?) THEN json_extract(?, '$.checked_at') END", texte, texte)
    assert s.un("select public.json_extract(%s, '$.checked_at')", (texte,)) == attendu


@pytest.mark.parametrize("quand", ["2026-03-01 10:00:00", "2026-03-01T10:00:00.250000", "2026-12-31T23:59:59"])
def test_julianday_comme_sqlite(s, quand):
    s.comme("service_role")
    assert s.un("select public.julianday(%s)", (quand,)) == pytest.approx(_sqlite("select julianday(?)", quand), abs=1e-6)


@pytest.mark.parametrize("decalage", ["-7 days", "-30 days", "+15 minutes", "-2 hours", ""])
def test_datetime_now_decale_comme_sqlite(s, decalage):
    s.comme("service_role")
    pg = s.un("select extract(epoch from (now() - public.datetime('now', %s)))", (decalage,))
    lite = _sqlite("select (julianday('now') - julianday(datetime('now', ?))) * 86400", decalage or "+0 seconds")
    assert float(pg) == pytest.approx(lite, abs=2)


def test_les_deux_formats_de_date_se_comparent_comme_dans_sqlite(s):
    s.comme("service_role")
    # SQLite mélange « AAAA-MM-JJ HH:MM:SS » et « AAAA-MM-JJTHH:MM:SS » : datetime() les rend comparables.
    a, b = "2026-01-01 10:00:00", "2026-01-01T09:00:00"
    assert s.un("select public.datetime(%s) > public.datetime(%s)", (a, b)) is True
    assert _sqlite("select datetime(?) > datetime(?)", a, b) == 1


def test_date_now_est_natif_et_en_utc(s):
    s.comme("service_role")
    s.ex("set local time zone 'UTC'")
    assert s.un("select date('now')") == dt.datetime.now(dt.timezone.utc).date()
