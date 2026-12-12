# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Adaptateur Postgres (sellbird/storage_pg.py) : forme aiosqlite, aucune traduction de SQL."""

import pytest

from sellbird import storage
from sellbird.storage_pg import SCHEMA_VERSION, Row, to_pyformat
from tests.pg_base import exige_postgres, nouvelle_base, supprimer_bases


def test_marqueurs_et_pourcentages_hors_chaines():
    assert to_pyformat("select ? where a like '%?%' and b = ?") == "select %s where a like '%%?%%' and b = %s"
    assert to_pyformat('select "?" , ?') == 'select "?" , %s'
    assert to_pyformat("select 5 % 2, ?") == "select 5 %% 2, %s"


def test_une_ligne_se_lit_comme_aiosqlite_row():
    r = Row(["id", "n"], ["a", 2])
    assert r["id"] == "a" and r[1] == 2 and dict(r) == {"id": "a", "n": 2} and tuple(r) == ("a", 2)


@pytest.fixture(scope="module")
def base():
    exige_postgres()
    nom = nouvelle_base()
    yield "pg:" + nom
    supprimer_bases()


@pytest.mark.asyncio
async def test_lecture_ecriture_dates_json_et_contraintes(base):
    async with storage.connect(base) as db:
        await db.execute("INSERT INTO comptes (id, name, signals_json) VALUES (?, ?, ?)",
                         ("c1", "Exemple Conseil", '["x"]'))
        await db.commit()
        async with db.execute("SELECT id, signals_json, created_at FROM comptes WHERE id = ?", ("c1",)) as cur:
            row = await cur.fetchone()
        assert row["id"] == "c1" and row["signals_json"] == '["x"]'
        assert isinstance(row["created_at"], str) and "T" in row["created_at"]
        # Une violation de contrainte lève storage.IntegrityError et n'annule que cette requête.
        with pytest.raises(storage.IntegrityError):
            await db.execute("INSERT INTO comptes (id, name) VALUES (?, ?)", ("c1", "Doublon"))
        cur = await db.execute("UPDATE comptes SET notes = ? WHERE id = ?", ("ok", "c1"))
        assert cur.rowcount == 1
        await db.commit()
    async with storage.connect(base) as db:
        assert (await (await db.execute("SELECT notes FROM comptes WHERE id = 'c1'")).fetchone())[0] == "ok"


@pytest.mark.asyncio
async def test_sans_commit_rien_n_est_garde(base):
    async with storage.connect(base) as db:
        await db.execute("INSERT INTO comptes (id, name) VALUES (?, ?)", ("c2", "Temporaire"))
    async with storage.connect(base) as db:
        assert await (await db.execute("SELECT 1 FROM comptes WHERE id = 'c2'")).fetchall() == []


@pytest.mark.asyncio
async def test_le_schema_est_verifie_jamais_migre(base):
    assert storage.manages_schema(base)
    await storage.check_schema(base)
    async with storage.connect(base) as db:
        await db.execute("UPDATE parametres SET valeur = '6' WHERE cle = 'schema_version'")
        await db.commit()
    with pytest.raises(RuntimeError, match="schema 6"):
        await storage.check_schema(base)
    async with storage.connect(base) as db:
        await db.execute("UPDATE parametres SET valeur = ? WHERE cle = 'schema_version'", (str(SCHEMA_VERSION),))
        await db.commit()
