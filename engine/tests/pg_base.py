# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Bases Postgres de test : une base vierge par appel, préparée par les migrations Supabase
du dépôt (supabase/tests/compat_supabase.sql puis supabase/migrations/). Serveur local :
NRH_PG_DSN (par défaut host=localhost port=54329 user=postgres). Aucun projet distant."""

import uuid
from pathlib import Path

import psycopg
import pytest

from sellbird.storage_pg import dsn_for

DEPOT = Path(__file__).resolve().parents[2]
COMPAT = DEPOT / "supabase" / "tests" / "compat_supabase.sql"
MIGRATIONS = sorted((DEPOT / "supabase" / "migrations").glob("[0-9][0-9][0-9][0-9]_*.sql"))
_CREEES: list[str] = []


def serveur_disponible() -> bool:
    try:
        with psycopg.connect(dsn_for("postgres"), connect_timeout=2):
            return True
    except psycopg.Error:
        return False


def exige_postgres():
    if not serveur_disponible():
        pytest.skip("PostgreSQL local indisponible (voir tests/README.md à la racine du dépôt)")


def nouvelle_base(prefixe: str = "nrh_moteur") -> str:
    nom = f"{prefixe}_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(dsn_for("postgres"), autocommit=True) as c:
        c.execute(f'create database "{nom}"')
    with psycopg.connect(dsn_for(nom), autocommit=True) as c:
        c.execute(COMPAT.read_text(encoding="utf-8"))
        for m in MIGRATIONS:
            c.execute(m.read_text(encoding="utf-8"))
    _CREEES.append(nom)
    return nom


def supprimer_bases():
    if not _CREEES:
        return
    with psycopg.connect(dsn_for("postgres"), autocommit=True) as c:
        while _CREEES:
            c.execute(f'drop database if exists "{_CREEES.pop()}" with (force)')
