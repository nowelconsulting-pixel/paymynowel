# Modifié par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
# Créé par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md).
"""Accès direct à la base d'un test, en passant par StateManager.

Beaucoup de tests préparent ou vérifient des lignes en SQL brut. Ils ouvraient le fichier
SQLite eux-mêmes : sur le banc Postgres (NRH_BACKEND=pg), ils lisaient un fichier vide au lieu
de la base du moteur. Ici, l'emplacement de la base est résolu par StateManager, exactement
comme pour le moteur : SQLite reste SQLite (même comportement qu'avant), Postgres est servi
par psycopg avec les mêmes lignes que le moteur (storage.Ligne).
"""

import contextlib
import os
import sqlite3

import pytest

from sellbird import storage
from sellbird.state import StateManager


def emplacement(chemin) -> str:
    """Le locator que le moteur utilise pour ce chemin de base (pg:… sur le banc Postgres)."""
    return StateManager(str(chemin)).db_path


# Tests propres à SQLite (migrations, données d'avant une migration, emplacement ou absence du
# fichier de base) : ils n'ont pas d'équivalent sur Postgres, dont le schéma vient de
# supabase/migrations.
sqlite_seulement = pytest.mark.skipif(
    os.environ.get("NRH_BACKEND") == "pg",
    reason="propre à SQLite (migration, données d'avant une migration, fichier de base) ; sans équivalent sur Postgres",
)


# Les tests écrivent parfois en SQL brut un état « historique » : un message déjà envoyé sans
# accord enregistré, rattaché à une campagne ou une personne fictives. SQLite l'accepte ;
# le schéma cible le refuse, à raison. Pour ces seules écritures directes des tests (repérées
# par le réglage de session nrh.banc_direct, posé uniquement par cette connexion), le banc
# complète la ligne avant les contrôles : références vides mises à NULL, campagne ou personne
# manquante créée, accord humain daté (« you ») sur un message approuvé ou envoyé. Les écritures
# du moteur ne sont jamais complétées : elles restent soumises à toutes les règles.
BANC_SQL = """
create or replace function public.nrh_banc_completer() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('nrh.banc_direct', true), '') <> 'on' then
    return new;
  end if;
  if tg_table_name in ('outbox', 'conversations', 'observations') then
    new.prospect_id := nullif(new.prospect_id, '');
    if new.prospect_id is not null then
      insert into public.personnes (id, first_name, status) values (new.prospect_id, 'Personne de test', 'banc')
      on conflict do nothing;
    end if;
  end if;
  if tg_table_name in ('outbox', 'conversations') then
    new.campaign_id := nullif(new.campaign_id, '');
    if new.campaign_id is not null then
      insert into public.campagnes (id, name, status) values (new.campaign_id, 'Campagne de test', 'completed')
      on conflict do nothing;
    end if;
  end if;
  if tg_table_name = 'personnes' then
    if new.first_name = '' and new.last_name = '' and new.company = ''
       and new.company_id is null and new.email is null then
      new.company := 'Entreprise de test';
    end if;
    -- Une personne déjà créée à vide par le banc (référencée avant d'être insérée) est
    -- complétée au lieu d'être insérée une seconde fois.
    if tg_op = 'INSERT' and exists (select 1 from public.personnes
                                    where id = new.id and first_name = 'Personne de test') then
      execute (
        select format('update public.personnes t set (%s) = (select %s from jsonb_populate_record(null::public.personnes, $1) r) where t.id = $2',
                      string_agg(quote_ident(column_name), ', '), string_agg('r.' || quote_ident(column_name), ', '))
        from information_schema.columns
        where table_schema = 'public' and table_name = 'personnes' and column_name <> 'id'
      ) using to_jsonb(new), new.id;
      return null;
    end if;
  end if;
  if tg_table_name in ('personnes', 'observations') then
    new.company_id := nullif(new.company_id, '');
    if new.company_id is not null then
      insert into public.comptes (id, name) values (new.company_id, 'Compte de test')
      on conflict do nothing;
    end if;
  end if;
  if tg_table_name = 'outbox' then
    new.conversation_id := nullif(new.conversation_id, '');
    if new.status in ('approved', 'sending', 'sent') then
      if coalesce(new.approved_by, '') = '' then
        new.approved_by := 'you';   -- l'accord humain que le test affirme (0015 refuse « earlier »)
      end if;
      new.valide_le := coalesce(new.valide_le, now());
    end if;
    if new.status = 'sent' and new.sent_at is null then
      new.sent_at := coalesce(new.send_at, now());
    end if;
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['outbox', 'conversations', 'personnes', 'observations'] loop
    execute format('drop trigger if exists nrh_banc_completer on public.%I', t);
    execute format('create trigger nrh_banc_completer before insert or update on public.%I '
                   'for each row execute function public.nrh_banc_completer()', t);
    -- Les écritures directes des tests passent en mode « replica » (voir _ConnexionPg) : seuls
    -- les triggers ENABLE ALWAYS s'y appliquent.
    execute format('alter table public.%I enable always trigger nrh_banc_completer', t);
  end loop;
  alter table public.comptes enable always trigger comptes_exclusion;
end $$;
"""

# Tests du tableau de bord Sellbird qui portent sur ce qui n'existe pas dans le schéma cible
# (fichier SQLite, table agent_requests, compteur Codex) : échec attendu sur Postgres (QA7,
# tableau de bord retiré en phase 8). Les autres tests du tableau de bord sont classés par
# le banc (conftest.py) seulement s'ils lisent SQLite par le tableau de bord.
tableau_de_bord = pytest.mark.xfail(
    os.environ.get("NRH_BACKEND") == "pg",
    reason="QA7 : tableau de bord Sellbird non porté sur Postgres (retiré en phase 8)",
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
        self._c.execute("SET nrh.banc_direct = 'on'")
        # Un test qui prépare un état (un message déjà envoyé, par exemple) écrit en dehors des
        # gardes de la file de validation (0016) : ce n'est pas le moteur qui agit.
        self._c.execute("SET session_replication_role = replica")
        self._c.commit()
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


@contextlib.asynccontextmanager
async def connexion_async(chemin, *args, **kwargs):
    """Remplace aiosqlite.connect(chemin) dans un test (« async with »)."""
    loc = emplacement(chemin)
    async with storage.connect(loc) as db:
        if loc.startswith("pg:"):
            await db.execute("SET nrh.banc_direct = 'on'")   # écriture directe d'un test
            await db.execute("SET session_replication_role = replica")
        yield db
