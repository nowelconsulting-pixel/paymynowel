"""Schéma Supabase de NOWEL RH (phase 2) : rejouabilité, droits, journal, gardes, intégrité."""

import subprocess
import uuid

import psycopg
import pytest

from .conftest import COMPAT, DSN, INTEGRITE, MIGRATIONS, creer_utilisateur, jouer, _serveur


def refuse(s, sql, params=None, motif=None):
    """La requête doit échouer (erreur SQL), sans casser la transaction du test."""
    with pytest.raises(psycopg.Error) as e:
        with s.conn.transaction():
            s.ex(sql, params)
    if motif:
        assert motif in str(e.value), str(e.value)
    return e.value


def compte(s, **cols):
    s.comme("service_role")
    cols.setdefault("name", "Exemple Conseil")
    cles = ", ".join(cols)
    return s.un(f"insert into public.comptes ({cles}) values ({', '.join(['%s'] * len(cols))}) returning id",
                tuple(cols.values()))


def personne(s, compte_id, email, **cols):
    s.comme("service_role")
    return s.un("insert into public.personnes (company_id, first_name, email, principal) "
                "values (%s, 'Alex', %s, %s) returning id", (compte_id, email, cols.get("principal", False)))


def brouillon(s, personne_id, email):
    s.comme("service_role")
    return s.un("insert into public.outbox (prospect_id, to_email, subject, body) "
                "values (%s, %s, 'Diagnostic paie', 'Bonjour') returning id", (personne_id, email))


# ── Migrations ──

def test_toutes_les_migrations_sont_numerotees_et_en_transaction():
    assert [m.name[:4] for m in MIGRATIONS] == [f"{i:04d}" for i in range(1, len(MIGRATIONS) + 1)]
    for m in MIGRATIONS:
        texte = m.read_text(encoding="utf-8").lower()
        assert "\nbegin;" in texte and texte.rstrip().endswith("commit;"), m.name


def _empreinte(nom):
    schema = subprocess.run(["pg_dump", "--schema-only", "--no-owner", "-d", DSN + f" dbname={nom}"],
                            capture_output=True, text=True, check=True).stdout
    # pg_dump 16.10+ écrit un jeton aléatoire (\restrict / \unrestrict) à chaque export.
    # Lignes triées : revoke puis grant réordonne les droits dans l'export sans les changer.
    schema = sorted(l for l in schema.splitlines() if not l.startswith(("\\restrict", "\\unrestrict")))
    with psycopg.connect(DSN + f" dbname={nom}") as c:
        lignes = c.execute("select (select count(*) from public.evenements), "
                           "(select count(*) from public.parametres)").fetchone()
    return schema, lignes


def test_migrations_sur_base_vierge_puis_rejouees_sans_effet():
    nom = "nrh_rejeu_" + uuid.uuid4().hex[:8]
    with _serveur() as srv:
        srv.execute(f'create database "{nom}"')
    try:
        with psycopg.connect(DSN + f" dbname={nom}", autocommit=True) as c:
            jouer(c, COMPAT)
            for m in MIGRATIONS:
                jouer(c, m)
        avant = _empreinte(nom)
        with psycopg.connect(DSN + f" dbname={nom}", autocommit=True) as c:
            jouer(c, COMPAT)
            for m in MIGRATIONS:
                jouer(c, m)
        assert _empreinte(nom) == avant
    finally:
        with _serveur() as srv:
            srv.execute(f'drop database if exists "{nom}" with (force)')


def test_version_du_schema_et_budget_initial(s):
    s.comme("postgres")
    assert s.un("select valeur from public.parametres where cle = 'schema_version'") == len(MIGRATIONS)
    assert s.un("select valeur from public.parametres where cle = 'budget_mois_eur'") == 20


def test_rls_active_sur_chaque_table(s):
    s.comme("postgres")
    sans = s.ex("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace "
                "where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity").fetchall()
    assert sans == []


# ── Droits ──

def test_anon_ne_voit_rien(s):
    compte(s)
    s.comme("anon")
    refuse(s, "select * from public.comptes")
    refuse(s, "select * from public.evenements")


def test_un_utilisateur_lecture_ne_peut_rien_ecrire(s):
    uid = creer_utilisateur(s, "lecture@example.test", role="lecture")
    cid = compte(s)
    s.comme("authenticated", uid)
    assert s.un("select count(*) from public.comptes") == 1           # il lit
    refuse(s, "insert into public.comptes (name) values ('X')")
    assert s.ex("update public.comptes set notes = 'x' where id = %s", (cid,)).rowcount == 0
    refuse(s, "insert into public.retours (comment) values ('x')")
    refuse(s, "insert into public.exchanges (compte_id, type, commentaire, auteur_id) values (%s, 'note', 'x', %s)",
           (cid, uid))


def test_le_resultat_d_un_rendez_vous_s_enregistre_depuis_le_cockpit_mais_pas_en_lecture(s):
    # Même requête que le cockpit (supabase-repository.enregistrerResultat) : update résultat, note, date.
    cid = compte(s)
    pid = personne(s, cid, "marc@example.test")
    s.comme("service_role")
    rid = s.un("insert into public.rendez_vous (prospect_id, starts_at, objectif) "
               "values (%s, now() + interval '1 day', 'Diagnostic') returning id", (pid,))
    maj = ("update public.rendez_vous set resultat = 'bon', resultat_note = 'ok', resultat_le = now() "
           "where id = %s returning resultat")
    lecteur = creer_utilisateur(s, "lecture@example.test", role="lecture")
    s.comme("authenticated", lecteur)
    assert s.un("select count(*) from public.rendez_vous") == 1       # il voit le rendez-vous
    assert s.ex(maj, (rid,)).fetchall() == []                         # mais la RLS ne l'écrit pas
    refuse(s, "insert into public.rendez_vous (prospect_id) values (%s)", (pid,))
    assert s.un("select resultat from public.rendez_vous where id = %s", (rid,)) is None
    ecrivain = creer_utilisateur(s, "user@example.test", role="user")
    s.comme("authenticated", ecrivain)
    assert s.ex(maj, (rid,)).fetchall() == [("bon",)]
    refuse(s, "update public.rendez_vous set resultat = 'excellent', resultat_le = now() where id = %s", (rid,))
    refuse(s, "update public.rendez_vous set resultat = 'bon', resultat_le = null where id = %s", (rid,))


def test_la_pause_des_envois_est_reservee_a_l_administrateur_et_journalisee(s):
    admin = creer_utilisateur(s, "florian@example.test", role="admin")
    simple = creer_utilisateur(s, "user@example.test", role="user")
    s.comme("authenticated", simple)
    refuse(s, "select public.pause_envois(true, 'x')", motif="administrateur")
    refuse(s, "insert into public.reglages_moteur (key, value) values ('sending_paused', 'x')")
    s.comme("anon")
    refuse(s, "select public.pause_envois(true, 'x')")
    s.comme("authenticated", admin)
    s.ex("select public.pause_envois(true, 'Vérification des messages')")
    assert s.un("select value from public.reglages_moteur where key = 'sending_paused'") == "Vérification des messages"
    s.ex("select public.pause_envois(false)")
    assert s.un("select value from public.reglages_moteur where key = 'sending_paused'") == ""
    s.comme("postgres")
    assert s.ex("select type, auteur_id::text, commentaire from public.evenements where entite = 'reglages_moteur' order by type desc").fetchall() \
        == [("envois_repris", admin, ""), ("envois_pause", admin, "Vérification des messages")]


def test_la_file_linkedin_se_coche_a_la_main_dix_par_jour_au_plus(s):
    cid = compte(s)
    pids = [personne(s, cid, f"p{i}@example.test") for i in range(11)]
    s.comme("service_role")
    ids = [s.un("insert into public.file_linkedin (jour, personne_id, raison, message) values (current_date, %s, 'Recrute en paie', 'Bonjour') returning id",
                (p,)) for p in pids[:10]]
    refuse(s, "insert into public.file_linkedin (jour, personne_id, raison) values (current_date, %s, 'x')", (pids[10],), motif="10 personnes")
    refuse(s, "insert into public.file_linkedin (jour, personne_id, raison) values (current_date, %s, '  ')", (pids[0],))
    lecteur = creer_utilisateur(s, "lecture@example.test", role="lecture")
    s.comme("authenticated", lecteur)
    assert s.un("select count(*) from public.file_linkedin") == 10
    coche = "update public.file_linkedin set fait = true, fait_le = now(), fait_par = %s where id = %s returning id"
    assert s.ex(coche, (lecteur, ids[0])).fetchall() == []             # lecture : rien ne se coche
    admin = creer_utilisateur(s, "florian@example.test", role="admin")
    s.comme("authenticated", admin)
    assert len(s.ex(coche, (admin, ids[0])).fetchall()) == 1
    refuse(s, "update public.file_linkedin set message = 'autre' where id = %s", (ids[1],))      # seul « fait » se modifie
    refuse(s, "insert into public.file_linkedin (jour, personne_id, raison) values (current_date, %s, 'x')", (pids[10],))
    refuse(s, "update public.file_linkedin set fait = true where id = %s", (ids[1],))          # fait sans date : refusé
    refuse(s, "delete from public.file_linkedin where id = %s", (ids[1],))


def test_seul_un_administrateur_active_un_playbook_et_l_ancienne_version_se_desactive(s):
    admin = creer_utilisateur(s, "florian@example.test", role="admin")
    simple = creer_utilisateur(s, "user@example.test", role="user")
    s.comme("service_role")
    v1, v2 = [s.un("insert into public.playbooks (idcc, version) values ('1486', %s) returning id", (n,)) for n in (1, 2)]
    s.comme("authenticated", simple)
    # Restaurer une version depuis le cockpit : une copie inactive, non validée ; rien n'est activé.
    s.ex("insert into public.playbooks (idcc, version, propose_par, justification, valide_par, valide_le) "
         "values ('1486', 3, 'florian', 'Restauration de la version 1', %s, now())", (simple,))
    assert s.ex("select actif, valide_par from public.playbooks where version = 3").fetchall() == [(False, None)]
    refuse(s, "select public.activer_playbook(%s)", (v1,), motif="administrateur")
    refuse(s, "update public.playbooks set actif = true where id = %s", (v1,), motif="administrateur")
    s.comme("authenticated", admin)
    s.ex("select public.activer_playbook(%s)", (v1,))
    s.ex("select public.activer_playbook(%s)", (v2,))
    assert s.ex("select version, actif, valide_par::text from public.playbooks where version < 3 order by version").fetchall() \
        == [(1, False, admin), (2, True, admin)]
    s.comme("postgres")
    assert s.un("select count(*) from public.evenements where entite = 'playbooks' and type = 'playbooks_modif'") >= 3


def test_ecran_administration_les_droits_de_chaque_role(s):
    admin = creer_utilisateur(s, "florian@example.test", role="admin")
    simple = creer_utilisateur(s, "user@example.test", role="user")
    lecteur = creer_utilisateur(s, "lecture@example.test", role="lecture")
    s.comme("service_role")
    bid = s.un("insert into public.boites_envoi (address, provider) values ('f@nowel.example', 'google') returning id")
    ajout = "insert into public.oppositions (kind, value, reason) values ('domain', 'refus.example', 'manuel') returning id"
    plafond = "update public.boites_envoi set cap_override = 15, paused_reason = 'test' where id = %s returning id"
    s.comme("authenticated", lecteur)
    refuse(s, ajout)
    assert s.ex(plafond, (bid,)).fetchall() == []
    s.comme("authenticated", simple)
    oid = s.un(ajout)                                                  # tout utilisateur qui écrit enregistre une opposition…
    assert s.ex("delete from public.oppositions where id = %s returning id", (oid,)).fetchall() == []   # …seul l'admin la retire
    assert s.ex(plafond, (bid,)).fetchall() == []                      # boîtes et plafonds : admin seulement
    assert s.ex("update public.profiles set role = 'admin' where id = %s", (simple,)).rowcount == 0
    s.comme("authenticated", admin)
    assert len(s.ex(plafond, (bid,)).fetchall()) == 1
    assert len(s.ex("delete from public.oppositions where id = %s returning id", (oid,)).fetchall()) == 1
    assert s.ex("update public.profiles set role = 'lecture' where id = %s returning id", (simple,)).rowcount == 1


def test_un_utilisateur_inactif_ne_lit_rien(s):
    uid = creer_utilisateur(s, "parti@example.test", actif=False)
    compte(s)
    s.comme("authenticated", uid)
    assert s.un("select count(*) from public.comptes") == 0


@pytest.mark.parametrize("table, colonnes", [
    ("observations", "(company_id, signal_code) values (%s, 'X')"),
    ("signaux", "(compte_id, code, niveau) values (%s, 'X', 'faible')"),
    ("messages", "(conversation_id, sens) values (%s, 'recu')"),
    ("executions", "(stage) values ('x') --%s"),
    ("consommation", "(agent) values ('x') --%s"),
    ("actions_moteur", "(action_type) values ('x') --%s"),
    ("campagnes", "(name) values ('x') --%s"),
    ("evenements", "(type) values ('x') --%s"),
])
def test_le_navigateur_ne_peut_pas_ecrire_dans_les_tables_du_moteur(s, table, colonnes):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    cid = compte(s)
    s.comme("authenticated", uid)
    refuse(s, f"insert into public.{table} {colonnes}", (cid,))


def test_le_journal_est_inalterable_meme_pour_le_moteur(s):
    compte(s, name="Journalisée")
    s.comme("service_role")
    eid = s.un("select id from public.evenements where entite = 'comptes' limit 1")
    refuse(s, "update public.evenements set commentaire = 'x' where id = %s", (eid,), motif="inaltérable")
    refuse(s, "delete from public.evenements where id = %s", (eid,), motif="inaltérable")
    s.comme("postgres")
    refuse(s, "delete from public.evenements where id = %s", (eid,), motif="inaltérable")


def test_l_effacement_d_une_personne_purgee_retire_ses_donnees_du_journal_et_rien_d_autre(s):
    """QA18 : par la fonction dédiée seulement, au moteur seul ; l'événement, son type et sa date restent."""
    cid = compte(s)
    pid = personne(s, cid, "alex@exemple.test")
    autre = personne(s, cid, "sam@exemple.test")
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    s.comme("authenticated", uid)
    refuse(s, "select public.effacer_personne_du_journal(%s)", (pid,))
    s.comme("postgres")
    s.ex("select set_config('nrh.effacement', 'on', true)")      # le réglage seul ne suffit pas
    refuse(s, "update public.evenements set commentaire = 'x' where entite_id = %s", (pid,), motif="inaltérable")
    refuse(s, "update public.evenements set apres = apres || '{\"email\": \"faux@x\"}' where entite_id = %s",
           (pid,), motif="inaltérable")
    s.ex("select set_config('nrh.effacement', 'off', true)")
    avant = s.un("select created_at from public.evenements where type = 'personnes_ajout' and entite_id = %s", (pid,))
    assert s.un("select public.effacer_personne_du_journal(%s)", (pid,)) >= 1
    ev = s.ex("select type, created_at, apres from public.evenements where entite_id = %s order by created_at",
              (pid,)).fetchall()
    ajout = next(e for e in ev if e[0] == "personnes_ajout")
    assert ajout[1] == avant and "email" not in ajout[2] and "first_name" not in ajout[2]
    assert ajout[2]["donnees_effacees"] is True and ajout[2]["id"] == pid
    assert any(e[0] == "personnes_effacement_journal" for e in ev)
    assert s.un("select apres->>'email' from public.evenements where type = 'personnes_ajout' "
                "and entite_id = %s", (autre,)) == "sam@exemple.test"          # les autres, intacts
    refuse(s, "update public.evenements set commentaire = 'x' where entite_id = %s", (pid,), motif="inaltérable")


def test_le_journal_ne_peut_pas_etre_alimente_par_l_api(s):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    s.comme("authenticated", uid)
    refuse(s, "select public.journal(null, 'x', 'x', 'x', null, null)")


def test_le_dernier_administrateur_est_protege(s):
    uid = creer_utilisateur(s, "seul@example.test", role="admin")
    s.comme("postgres")
    refuse(s, "update public.profiles set role = 'user' where id = %s", (uid,), motif="administrateur")


# ── Journal ──

def test_une_correction_de_florian_est_journalisee_avec_son_auteur(s):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    cid = compte(s)
    s.comme("authenticated", uid)
    s.ex("update public.comptes set notes = 'Échéance contrat : juin' where id = %s", (cid,))
    s.comme("postgres")
    ev = s.ex("select type, auteur_id::text, acteur, compte_id, apres->>'notes' from public.evenements "
              "where entite = 'comptes' and type = 'comptes_modif'").fetchall()
    assert ev == [("comptes_modif", uid, "utilisateur", cid, "Échéance contrat : juin")]


def test_une_action_du_moteur_est_journalisee(s):
    s.comme("service_role")
    s.ex("insert into public.actions_moteur (action_type, agent) values ('prospect', 'scout')")
    s.comme("postgres")
    assert s.un("select acteur from public.evenements where type = 'moteur_prospect'") == "moteur"


# ── File de validation (outbox) ──

def test_l_accord_de_florian_est_enregistre_qui_et_quand(s):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    cid = compte(s)
    pid = personne(s, cid, "dg@exemple.test")
    oid = brouillon(s, pid, "dg@exemple.test")
    s.comme("authenticated", uid)
    s.ex("update public.outbox set status = 'approved' where id = %s", (oid,))
    approuve, quand = s.ex("select approved_by, valide_le from public.outbox where id = %s", (oid,)).fetchone()
    assert approuve == uid and quand is not None


def test_aucun_message_approuve_ou_envoye_sans_accord(s):
    cid = compte(s)
    pid = personne(s, cid, "dg@exemple.test")
    oid = brouillon(s, pid, "dg@exemple.test")
    s.comme("service_role")
    refuse(s, "update public.outbox set status = 'sent', sent_at = now() where id = %s", (oid,))
    refuse(s, "update public.outbox set status = 'approved' where id = %s", (oid,))


@pytest.mark.parametrize("etiquette", ["you", "autopilot", "earlier", "florian@example.test"])
def test_le_moteur_n_approuve_jamais(s, etiquette):
    """0016 : règle positive. Seul un utilisateur authentifié, actif, admin ou user, approuve ;
    l'auteur et la date sont posés par la base, quoi que le moteur écrive."""
    cid = compte(s)
    pid = personne(s, cid, "dg@exemple.test")
    oid = brouillon(s, pid, "dg@exemple.test")
    s.comme("service_role")
    refuse(s, "update public.outbox set status = 'approved', approved_by = %s, valide_le = now() "
              "where id = %s", (etiquette, oid), motif="Seul un utilisateur authentifié")
    refuse(s, "insert into public.outbox (prospect_id, to_email, subject, body, status, approved_by, valide_le) "
              "values (%s, 'dg@exemple.test', 's', 'b', 'approved', %s, now())", (pid, etiquette),
           motif="Seul un utilisateur authentifié")


@pytest.mark.parametrize("role,actif", [("lecture", True), ("user", False)])
def test_un_utilisateur_lecture_ou_inactif_n_approuve_pas(s, role, actif):
    uid = creer_utilisateur(s, "invite@example.test", role=role, actif=actif)
    cid = compte(s)
    pid = personne(s, cid, "dg@exemple.test")
    oid = brouillon(s, pid, "dg@exemple.test")
    s.comme("service_role", uid)
    refuse(s, "update public.outbox set status = 'approved' where id = %s", (oid,),
           motif="Seul un utilisateur authentifié")


def test_l_accord_est_pose_par_la_base_et_les_transitions_sont_controlees(s):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    cid = compte(s)
    pid = personne(s, cid, "dg@exemple.test")
    oid = brouillon(s, pid, "dg@exemple.test")
    s.comme("service_role")
    refuse(s, "update public.outbox set status = 'sending' where id = %s", (oid,), motif="depuis « approuvé »")
    refuse(s, "insert into public.outbox (prospect_id, to_email, subject, body, status, approved_by, valide_le, sent_at) "
              "values (%s, 'dg@exemple.test', 's', 'b', 'sent', 'x', now(), now())", (pid,), motif="créé au statut")
    s.comme("authenticated", uid)
    s.ex("update public.outbox set status = 'approved', approved_by = 'quelqu''un d''autre' where id = %s", (oid,))
    s.comme("service_role")
    assert s.un("select approved_by from public.outbox where id = %s", (oid,)) == uid
    refuse(s, "update public.outbox set status = 'sent', sent_at = now() where id = %s", (oid,),
           motif="depuis « en cours d")
    s.ex("update public.outbox set approved_by = 'moteur' where id = %s", (oid,))     # ne se réécrit pas
    assert s.un("select approved_by from public.outbox where id = %s", (oid,)) == uid
    # Le moteur réécrit un message approuvé : il retourne à la validation, accord effacé.
    s.ex("update public.outbox set body = 'Bonjour, autre version' where id = %s", (oid,))
    assert s.un("select status || '|' || approved_by || '|' || coalesce(valide_le::text, '') "
                "from public.outbox where id = %s", (oid,)) == "pending_review||"
    s.comme("authenticated", uid)
    s.ex("update public.outbox set status = 'approved' where id = %s", (oid,))
    s.comme("service_role")
    s.ex("update public.outbox set status = 'sending' where id = %s", (oid,))
    refuse(s, "update public.outbox set body = 'encore' where id = %s", (oid,), motif="ne change plus de contenu")
    s.ex("update public.outbox set status = 'approved' where id = %s", (oid,))        # remise en file
    assert s.un("select approved_by from public.outbox where id = %s", (oid,)) == uid
    s.ex("update public.outbox set status = 'sending' where id = %s", (oid,))
    s.ex("update public.outbox set status = 'sent', sent_at = now() where id = %s", (oid,))
    refuse(s, "update public.outbox set status = 'failed' where id = %s", (oid,), motif="depuis « en cours d")


def test_seule_une_personne_active_un_playbook(s):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    s.comme("service_role")
    s.ex("insert into public.playbooks (idcc, version, propose_par, valide_par, valide_le) "
         "values ('1486', 1, 'agent', %s, now())", (uid,))           # proposé : inactif, sans validation
    assert s.un("select coalesce(valide_par::text, '') || '|' || coalesce(valide_le::text, '') "
                "from public.playbooks where version = 1") == "|"
    refuse(s, "update public.playbooks set actif = true where version = 1", motif="Seul un administrateur authentifié")
    s.comme("service_role", uid)
    s.ex("update public.playbooks set actif = true where version = 1")
    assert s.un("select valide_par::text from public.playbooks where version = 1") == uid


def test_le_journal_ne_se_vide_pas(s):
    for role in ("service_role", "authenticated", "postgres"):
        s.comme(role)
        refuse(s, "truncate public.evenements")


def test_les_fonctions_de_compatibilite_sont_reservees_au_moteur(s):
    s.comme("service_role")
    assert s.un("select public.instr('a@b', '@')") == 2
    for role in ("authenticated", "anon"):
        s.comme(role)
        refuse(s, "select public.instr('a@b', '@')", motif="permission")
        refuse(s, "select public.json_valid('{}')", motif="permission")


def test_le_navigateur_n_envoie_pas_et_ne_retouche_pas_un_message_envoye(s):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    cid = compte(s)
    pid = personne(s, cid, "dg@exemple.test")
    oid = brouillon(s, pid, "dg@exemple.test")
    s.comme("authenticated", uid)
    refuse(s, "update public.outbox set status = 'sent', sent_at = now() where id = %s", (oid,), motif="moteur")
    s.ex("update public.outbox set status = 'approved' where id = %s", (oid,))
    s.comme("service_role")
    s.ex("update public.outbox set status = 'sending' where id = %s", (oid,))
    s.ex("update public.outbox set status = 'sent', sent_at = now() where id = %s", (oid,))
    s.comme("authenticated", uid)
    refuse(s, "update public.outbox set body = 'autre' where id = %s", (oid,), motif="ne se modifie plus")


def test_un_rejet_demande_un_motif_et_une_modification_garde_la_version(s):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    cid = compte(s)
    pid = personne(s, cid, "dg@exemple.test")
    oid = brouillon(s, pid, "dg@exemple.test")
    s.comme("authenticated", uid)
    refuse(s, "update public.outbox set status = 'rejected' where id = %s", (oid,), motif="motif")
    s.ex("update public.outbox set body = 'Bonjour Madame' where id = %s", (oid,))
    assert s.un("select versions->0->>'body' from public.outbox where id = %s", (oid,)) == "Bonjour"
    s.ex("update public.outbox set status = 'rejected', motif_rejet = 'Ton trop commercial' where id = %s", (oid,))


@pytest.mark.parametrize("bloquage", ["adresse", "domaine", "desinscrite", "exclu"])
def test_aucun_accord_vers_une_opposition_une_desinscription_ou_un_compte_exclu(s, bloquage):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    cid = compte(s)
    pid = personne(s, cid, "dg@exemple.test")
    oid = brouillon(s, pid, "dg@exemple.test")
    s.comme("service_role")
    if bloquage == "adresse":
        s.ex("insert into public.oppositions (kind, value) values ('address', 'DG@exemple.test')")
    elif bloquage == "domaine":
        s.ex("insert into public.oppositions (kind, value) values ('domain', 'exemple.test')")
    elif bloquage == "desinscrite":
        s.ex("update public.personnes set desinscrite = true where id = %s", (pid,))
    else:
        s.ex("update public.comptes set exclusion = 'client' where id = %s", (cid,))
    s.comme("authenticated", uid)
    refuse(s, "update public.outbox set status = 'approved' where id = %s", (oid,), motif="Envoi refusé")


# ── Contraintes métier ──

def test_contraintes_des_comptes_et_des_personnes(s):
    cid = compte(s, siren="123456789")
    refuse(s, "insert into public.comptes (name, siren) values ('Doublon', '123456789')")
    refuse(s, "insert into public.comptes (name, siren) values ('Faux', '12A')")
    refuse(s, "insert into public.comptes (name, etat_relation) values ('Dort', 'sommeil')")
    personne(s, cid, "a@exemple.test", principal=True)
    refuse(s, "insert into public.personnes (company_id, first_name, principal) values (%s, 'B', true)", (cid,))
    refuse(s, "insert into public.personnes (first_name, email) values ('C', 'A@exemple.test')")
    refuse(s, "insert into public.personnes (title) values ('DRH')")      # ni nom, ni entreprise, ni adresse, ni numéro
    # 0012 : un numéro seul suffit (demande entrante par téléphone, comme le moteur l'accepte).
    s.ex("insert into public.personnes (phone) values ('0102030405')")
    s.ex("update public.comptes set exclusion = 'refus' where id = %s", (cid,))
    assert s.un("select exclusion_le is not null from public.comptes where id = %s", (cid,))


def test_opportunites_etape_apres_transmission_et_motif_sans_suite(s):
    cid = compte(s)
    refuse(s, "insert into public.opportunites (compte_id, etape) values (%s, 'proposition')", (cid,))
    oid = s.un("insert into public.opportunites (compte_id, transmise_le, etape) values (%s, now(), 'rendez_vous') "
               "returning id", (cid,))
    refuse(s, "update public.opportunites set etape = 'sans_suite' where id = %s", (oid,))
    s.ex("update public.opportunites set etape = 'sans_suite', motif_sans_suite = 'Contrat renouvelé' where id = %s", (oid,))


def test_une_seule_version_active_de_playbook_par_idcc_et_role(s):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    s.comme("service_role", uid)
    s.ex("insert into public.playbooks (idcc, version, actif, valide_le) values ('1486', 1, true, now())")
    refuse(s, "insert into public.playbooks (idcc, version, actif, valide_le) values ('1486', 2, true, now())")
    # 0016 : la date de validation est posée par la base, à l'activation.
    assert s.un("select valide_le is not null from public.playbooks where idcc = '1486' and actif")


def test_une_seule_tache_active_par_cle(s):
    s.comme("service_role")
    s.ex("insert into public.taches (type, cle) values ('recherche', 'sirene:1486')")
    refuse(s, "insert into public.taches (type, cle) values ('recherche', 'sirene:1486')")
    s.ex("update public.taches set statut = 'terminee' where cle = 'sirene:1486'")
    s.ex("insert into public.taches (type, cle) values ('recherche', 'sirene:1486')")


def test_un_signal_immediat_cree_une_alerte(s):
    cid = compte(s)
    s.comme("service_role")
    s.ex("insert into public.signal_codes (code, niveau_defaut) values ('DEMANDE_DEVIS', 'immediat')")
    sid = s.un("insert into public.signaux (compte_id, code, niveau, action_recommandee) "
               "values (%s, 'DEMANDE_DEVIS', 'immediat', 'Rappeler aujourd''hui') returning id", (cid,))
    assert s.ex("select niveau, motif from public.alertes where signal_id = %s", (sid,)).fetchall() == \
        [("immediat", "Rappeler aujourd'hui")]


def test_un_fait_reference_un_code_connu(s):
    cid = compte(s)
    s.comme("service_role")
    refuse(s, "insert into public.observations (company_id, signal_code) values (%s, 'INCONNU')", (cid,))


# ── Contrôle d'intégrité ──

def _integrite(s):
    s.comme("postgres")
    return {c: n for c, _, n in s.ex(INTEGRITE.read_text(encoding="utf-8")).fetchall()}


def test_le_controle_d_integrite_est_au_vert_puis_detecte_un_probleme(s):
    cid = compte(s)
    personne(s, cid, "dg@exemple.test")
    assert set(_integrite(s).values()) == {0}
    s.comme("postgres")
    s.ex("alter table public.alertes disable trigger alertes_journal")
    s.ex("insert into public.signal_codes (code) values ('FORMULAIRE')")
    sid = s.un("insert into public.signaux (compte_id, code, niveau) values (%s, 'FORMULAIRE', 'immediat') returning id", (cid,))
    s.ex("delete from public.alertes where signal_id = %s", (sid,))
    assert _integrite(s)["signal immédiat sans alerte"] == 1


def test_l_integrite_detecte_un_accord_sans_profil(s):
    cid = compte(s)
    pid = personne(s, cid, "dg@exemple.test")
    s.comme("postgres")
    s.ex("alter table public.outbox disable trigger outbox_garde")
    s.ex("insert into public.outbox (prospect_id, to_email, subject, body, status, approved_by, valide_le) "
         "values (%s, 'dg@exemple.test', 's', 'b', 'approved', 'you', now())", (pid,))
    assert _integrite(s)["accord qui ne correspond à aucun profil"] == 1


def _message_en_cours_d_envoi(s, uid, body="Bonjour, voici notre proposition."):
    cid = compte(s)
    pid = personne(s, cid, "dg@exemple.test")
    oid = brouillon(s, pid, "dg@exemple.test")
    s.comme("postgres")
    s.ex("update public.outbox set body = %s where id = %s", (body, oid))
    s.comme("authenticated", uid)
    s.ex("update public.outbox set status = 'approved' where id = %s", (oid,))
    s.comme("service_role")
    s.ex("update public.outbox set status = 'sending' where id = %s", (oid,))
    return oid


PIED = "NOWEL RH, 1 rue Exemple, 75000 Paris\nPour ne plus recevoir nos messages, répondez « stop »."


def test_a_l_envoi_seul_le_pied_configure_s_ajoute(s):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    s.comme("service_role")
    refuse(s, "insert into public.parametres (cle, valeur) values ('pied_de_message', to_jsonb(%s::text))",
           (PIED,), motif="administrateur")
    s.comme("authenticated", uid)
    s.ex("insert into public.parametres (cle, valeur) values ('pied_de_message', to_jsonb(%s::text)) "
         "on conflict (cle) do update set valeur = excluded.valeur", (PIED,))
    oid = _message_en_cours_d_envoi(s, uid)
    s.comme("service_role")
    for autre in ("\n\n" + PIED + "\nPS : cliquez ici http://exemple.test", "\n\nCliquez ici http://exemple.test",
                  "\n\n" + PIED.replace("stop", "non"), " " + PIED):
        refuse(s, "update public.outbox set status = 'sent', sent_at = now(), body = body || %s where id = %s",
               (autre, oid), motif="seul le pied de message configuré")
    s.ex("update public.outbox set status = 'sent', sent_at = now(), body = body || %s where id = %s",
         ("\n\n" + PIED, oid))


def test_sans_pied_configure_rien_ne_s_ajoute_et_la_prise_en_main_ne_change_rien(s):
    uid = creer_utilisateur(s, "florian@example.test", role="admin")
    oid = _message_en_cours_d_envoi(s, uid)
    s.comme("service_role")
    refuse(s, "update public.outbox set status = 'sent', sent_at = now(), body = body || %s where id = %s",
           ("\n\n" + PIED, oid), motif="seul le pied de message configuré")
    s.ex("update public.outbox set status = 'sent', sent_at = now() where id = %s", (oid,))
    cid = compte(s)
    pid = personne(s, cid, "raf@exemple.test")
    autre = brouillon(s, pid, "raf@exemple.test")
    s.comme("authenticated", uid)
    s.ex("update public.outbox set status = 'approved' where id = %s", (autre,))
    s.comme("service_role")
    refuse(s, "update public.outbox set status = 'sending', body = 'autre texte' where id = %s", (autre,),
           motif="prise en main")
