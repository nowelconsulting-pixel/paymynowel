# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Accès direct à la base d'un test, en passant par StateManager.

Beaucoup de tests préparent ou vérifient des lignes en SQL brut. Ils ouvraient le fichier
SQLite eux-mêmes : sur le banc Postgres (NRH_BACKEND=pg), ils lisaient un fichier vide au lieu
de la base du moteur. Ici, l'emplacement de la base est résolu par StateManager, exactement
comme pour le moteur : SQLite reste SQLite (même comportement qu'avant), Postgres est servi
par psycopg avec les mêmes lignes que le moteur (storage.Ligne).
"""

import os
import sqlite3

import pytest

from sellbird import storage
from sellbird.state import StateManager


def emplacement(chemin) -> str:
    """Le locator que le moteur utilise pour ce chemin de base (pg:… sur le banc Postgres)."""
    return StateManager(str(chemin)).db_path


# Tests des migrations SQLite elles-mêmes (base « d'avant » construite à la main) : ils n'ont
# pas d'équivalent sur Postgres, dont le schéma vient de supabase/migrations.
sqlite_seulement = pytest.mark.skipif(
    os.environ.get("NRH_BACKEND") == "pg",
    reason="teste une migration SQLite du moteur ; le schéma Postgres vient de supabase/migrations",
)


class _Curseur:
    def __init__(self, cur):
        self._cur = cur
        self.rowcount = cur.rowcount
        self.description = cur.description
        noms = [d.name for d in cur.description] if cur.description else []
        from sellbird.storage_pg import Row
        self._lignes = [Row(noms, r) for r in cur.fetchall()] if cur.description else []

    def fetchone(self):
        return self._lignes.pop(0) if self._lignes else None

    def fetchall(self):
        lignes, self._lignes = self._lignes, []
        return lignes

    def __iter__(self):
        return iter(self.fetchall())


class _ConnexionPg:
    """Connexion synchrone de la forme de sqlite3 (execute, commit, with) sur Postgres."""

    def __init__(self, nom: str):
        import psycopg

        from sellbird.storage_pg import dsn_for
        self._c = psycopg.connect(dsn_for(nom))
        _OUVERTES.append(self._c)
        self._c.execute("SET TIME ZONE 'UTC'")
        self.row_factory = None

    def execute(self, sql, params=()):
        from sellbird.storage_pg import to_pyformat
        cur = self._c.cursor()
        cur.execute(to_pyformat(sql) if params else sql, tuple(params) if params else None)
        return _Curseur(cur)

    def executemany(self, sql, seq):
        for params in seq:
            self.execute(sql, params)

    def executescript(self, script):
        self._c.execute(script)

    def commit(self):
        self._c.commit()

    def rollback(self):
        self._c.rollback()

    def close(self):
        self._c.close()

    def __enter__(self):
        return self

    def __exit__(self, typ, *_):
        # Comme sqlite3 : « with conn » valide ou annule, mais ne ferme pas la connexion.
        if typ is None:
            self._c.commit()
        else:
            self._c.rollback()


_OUVERTES: list = []


def fermer_tout() -> None:
    """Ferme les connexions Postgres restées ouvertes (appelé après chaque test du banc)."""
    while _OUVERTES:
        try:
            _OUVERTES.pop().close()
        except Exception:
            pass


def connexion(chemin, *args, **kwargs):
    """Remplace sqlite3.connect(chemin) dans un test."""
    loc = emplacement(chemin)
    if loc.startswith("pg:"):
        return _ConnexionPg(loc[3:])
    return sqlite3.connect(loc, *args, **kwargs)


def connexion_async(chemin, *args, **kwargs):
    """Remplace aiosqlite.connect(chemin) dans un test (« async with »)."""
    return storage.connect(emplacement(chemin))
