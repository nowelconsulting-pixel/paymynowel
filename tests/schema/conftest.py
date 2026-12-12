"""Base PostgreSQL de test pour le schéma NOWEL RH.

Chaque session de tests crée une base vierge sur le serveur local (NRH_PG_DSN, par défaut
host=localhost port=54329 user=postgres), y joue la couche de compatibilité Supabase puis les
migrations, et la supprime à la fin. Aucun projet Supabase distant n'est jamais contacté.
"""

import os
import uuid
from pathlib import Path

import psycopg
import pytest

RACINE = Path(__file__).resolve().parents[2]
MIGRATIONS = sorted((RACINE / "supabase" / "migrations").glob("[0-9][0-9][0-9][0-9]_*.sql"))
COMPAT = RACINE / "supabase" / "tests" / "compat_supabase.sql"
INTEGRITE = RACINE / "supabase" / "checks" / "integrite.sql"
DSN = os.environ.get("NRH_PG_DSN", "host=localhost port=54329 user=postgres")


def _serveur():
    try:
        return psycopg.connect(DSN + " dbname=postgres", autocommit=True, connect_timeout=3)
    except psycopg.OperationalError as e:
        pytest.skip(f"PostgreSQL local indisponible ({e.__class__.__name__}) : voir tests/README.md")


def jouer(conn, fichier: Path):
    conn.execute(fichier.read_text(encoding="utf-8"))


@pytest.fixture(scope="session")
def base():
    """Nom d'une base vierge où compatibilité et migrations ont été jouées une fois."""
    nom = "nrh_test_" + uuid.uuid4().hex[:8]
    with _serveur() as s:
        s.execute(f'create database "{nom}"')
    try:
        with psycopg.connect(DSN + f" dbname={nom}", autocommit=True) as c:
            jouer(c, COMPAT)
            for m in MIGRATIONS:
                jouer(c, m)
        yield nom
    finally:
        with _serveur() as s:
            s.execute(f'drop database if exists "{nom}" with (force)')


@pytest.fixture
def db(base):
    """Connexion administrateur (propriétaire) ; chaque test tourne dans une transaction annulée."""
    with psycopg.connect(DSN + f" dbname={base}") as c:
        yield c
        c.rollback()


class Session:
    """Agit comme le navigateur (rôle authenticated + jeton d'un utilisateur), le moteur
    (service_role) ou un visiteur (anon), dans la transaction du test."""

    def __init__(self, conn):
        self.conn = conn

    def comme(self, role: str, uid: str | None = None):
        self.conn.execute("reset role")
        self.conn.execute("select set_config('request.jwt.claim.sub', %s, true)", (uid or "",))
        if role != "postgres":
            self.conn.execute(f"set local role {role}")
        return self

    def ex(self, sql, params=None):
        return self.conn.execute(sql, params)

    def un(self, sql, params=None):
        row = self.conn.execute(sql, params).fetchone()
        return row[0] if row and len(row) == 1 else row


@pytest.fixture
def s(db):
    return Session(db)


def creer_utilisateur(s: Session, email: str, role: str = "user", actif: bool = True) -> str:
    s.comme("postgres")
    uid = s.un("insert into auth.users (email) values (%s) returning id::text", (email,))
    s.ex("update public.profiles set role = %s, actif = %s where id = %s", (role, actif, uid))
    return uid
