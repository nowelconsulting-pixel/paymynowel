# Modifié par NOWEL RH, 2026-11-30 (voir CHANGELOG-NOWEL-RH.md).
# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Backend Postgres (Supabase) du moteur, sous le préfixe ``pg:``.

Le schéma est défini par les migrations Supabase (``supabase/migrations/``) : ce backend ne
migre jamais, il vérifie la version attendue (``check_schema``). Les requêtes du moteur sont
écrites pour fonctionner sur SQLite et sur Postgres (docs/decisions/
2026-12-01-architecture-portage-postgres.md). L'adaptateur ci-dessous ne fait que des
adaptations de forme, jamais de traduction de SQL :

- marqueurs ``?`` → ``%s`` (hors chaînes littérales) et ``%`` littéral doublé ;
- lignes lisibles par nom et par position, comme ``aiosqlite.Row`` ;
- dates rendues en texte ISO (UTC, sans fuseau) et JSON rendu en texte, comme SQLite les
  rend au moteur ;
- chaque requête dans un point de sauvegarde : une erreur n'annule que cette requête, comme
  sous SQLite ; violation de contrainte → ``storage.IntegrityError``.

Locator : ``pg:<base>``. Adresse du serveur : variable d'environnement ``NRH_PG_DSN``
(par défaut ``host=localhost port=54329 user=postgres``, le serveur local de développement).
Pour le pooler Supabase en mode transaction, les requêtes préparées en cache sont désactivées
(``prepare_threshold=None``).
"""

from __future__ import annotations

import datetime as _dt
import json
import os
from decimal import Decimal
from typing import Any, Iterable

import psycopg

from sellbird import storage

SCHEMA_VERSION = 18         # parametres.schema_version attendue (dernière migration Supabase)
DEFAULT_DSN = "host=localhost port=54329 user=postgres"


def dsn_for(name: str) -> str:
    base = os.environ.get("NRH_PG_DSN", DEFAULT_DSN)
    return f"{base} dbname={name}" if name else base


def to_pyformat(sql: str) -> str:
    """``?`` → ``%s`` et ``%`` → ``%%``, hors chaînes et identifiants entre guillemets."""
    out, quote = [], None
    for ch in sql:
        if quote:
            out.append("%%" if ch == "%" else ch)
            if ch == quote:
                quote = None
            continue
        if ch in ("'", '"'):
            quote = ch
            out.append(ch)
        elif ch == "?":
            out.append("%s")
        elif ch == "%":
            out.append("%%")
        else:
            out.append(ch)
    return "".join(out)


def _value(v: Any) -> Any:
    if isinstance(v, _dt.datetime):
        if v.tzinfo is not None:
            v = v.astimezone(_dt.timezone.utc).replace(tzinfo=None)
        return v.isoformat()
    if isinstance(v, _dt.date):
        return v.isoformat()
    if isinstance(v, (dict, list)):
        return json.dumps(v)
    if isinstance(v, Decimal):
        return float(v)
    return v


def Row(names, values):
    """Ligne commune aux deux bases (storage.Ligne), valeurs mises en forme comme SQLite."""
    return storage.Ligne(names, [_value(v) for v in values])


class Cursor:
    def __init__(self, rows: list, rowcount: int, description):
        self._rows, self.rowcount, self.description = rows, rowcount, description
        self.lastrowid = None

    async def fetchone(self):
        return self._rows.pop(0) if self._rows else None

    async def fetchall(self):
        rows, self._rows = self._rows, []
        return rows

    async def fetchmany(self, size: int = 1):
        rows, self._rows = self._rows[:size], self._rows[size:]
        return rows

    def __aiter__(self):
        return self

    async def __anext__(self):
        if not self._rows:
            raise StopAsyncIteration
        return self._rows.pop(0)

    async def close(self):
        self._rows = []


class _Execution:
    """Résultat de ``execute`` : attendable et utilisable avec ``async with``, comme aiosqlite."""

    def __init__(self, conn: "Connection", sql: str, params):
        self._conn, self._sql, self._params = conn, sql, params
        self._cursor: Cursor | None = None

    async def _run(self) -> Cursor:
        if self._cursor is None:
            self._cursor = await self._conn._run(self._sql, self._params)
        return self._cursor

    def __await__(self):
        return self._run().__await__()

    async def __aenter__(self) -> Cursor:
        return await self._run()

    async def __aexit__(self, *exc):
        if self._cursor is not None:
            await self._cursor.close()


class Connection:
    """Connexion de la forme d'aiosqlite au-dessus de ``psycopg.AsyncConnection``."""

    def __init__(self, conn: psycopg.AsyncConnection):
        self._conn = conn
        self.row_factory = None     # accepté pour compatibilité ; les lignes sont toujours des Row
        self._n = 0

    async def _run(self, sql: str, params) -> Cursor:
        query = to_pyformat(sql) if params else sql
        self._n += 1
        point = f"nrh_{self._n}"
        async with self._conn.cursor() as cur:
            await cur.execute(f"SAVEPOINT {point}")
            try:
                await cur.execute(query, tuple(params) if params else None)
            except psycopg.Error as e:
                await cur.execute(f"ROLLBACK TO SAVEPOINT {point}")
                await cur.execute(f"RELEASE SAVEPOINT {point}")
                if isinstance(e, psycopg.errors.IntegrityError):
                    raise storage.IntegrityError(str(e).split("\n")[0]) from e
                raise
            rows: list = []
            if cur.description:
                names = [d.name for d in cur.description]
                rows = [Row(names, r) for r in await cur.fetchall()]
            rowcount = cur.rowcount
            description = cur.description
            await cur.execute(f"RELEASE SAVEPOINT {point}")
        return Cursor(rows, rowcount, description)

    def execute(self, sql: str, params: Iterable[Any] | None = None) -> _Execution:
        return _Execution(self, sql, list(params) if params else None)

    async def executemany(self, sql: str, seq_of_params: Iterable[Iterable[Any]]):
        total = 0
        for params in seq_of_params:
            total += max((await self._run(sql, list(params))).rowcount, 0)
        return Cursor([], total, None)

    async def executescript(self, script: str):
        await self._run(script, None)

    async def commit(self):
        await self._conn.commit()

    async def rollback(self):
        await self._conn.rollback()

    async def close(self):
        await self._conn.close()


class PgBackend:
    """Backend ``pg:`` pour ``sellbird.storage`` (schéma géré par les migrations Supabase)."""

    async def connect(self, name: str, *, timeout: float):
        conn = await psycopg.AsyncConnection.connect(
            dsn_for(name), prepare_threshold=None, connect_timeout=max(1, int(timeout)))
        await conn.execute("SET TIME ZONE 'UTC'")
        await conn.commit()
        return Connection(conn)

    async def check_schema(self, name: str) -> None:
        async with await psycopg.AsyncConnection.connect(dsn_for(name), prepare_threshold=None) as conn:
            try:
                row = await (await conn.execute(
                    "select valeur from public.parametres where cle = 'schema_version'")).fetchone()
            except psycopg.Error as e:
                raise RuntimeError(f"Postgres database '{name}' has no NOWEL RH schema: {e}") from e
        version = int(row[0]) if row else 0
        if version < SCHEMA_VERSION:
            raise RuntimeError(f"Postgres database '{name}' is at schema {version}; "
                               f"{SCHEMA_VERSION} is expected (supabase/migrations/).")

    def exists(self, name: str) -> bool:
        try:
            with psycopg.connect(dsn_for(name), connect_timeout=3):
                return True
        except psycopg.Error:
            return False


# Verrou « un seul moteur » (PROMPT_MAITRE § 6.2) : clé fixe de pg_try_advisory_lock. Le verrou
# appartient à la session : il tombe quand sa connexion se ferme, même si le processus meurt.
CLE_VERROU_MOTEUR = 1486_3043


def verrou_moteur(locator: str):
    """Prend le verrou du moteur sur la base Postgres du locator ``pg:<base>``.

    Rend la connexion qui le tient (à fermer pour le relâcher), ou ``False`` si un autre
    moteur le tient déjà. Connexion synchrone et dédiée : elle vit le temps du moteur.
    """
    _, nom = storage.split(locator)
    conn = psycopg.connect(dsn_for(nom), autocommit=True)
    if conn.execute("select pg_try_advisory_lock(%s)", (CLE_VERROU_MOTEUR,)).fetchone()[0]:
        return conn
    conn.close()
    return False


def register() -> None:
    """Enregistre le backend sous ``pg:`` (idempotent)."""
    storage.register_backend("pg", PgBackend())
