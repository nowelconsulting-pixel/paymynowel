/* Dépôt de données Supabase : authentification (Supabase Auth) et tables du socle. NOWEL RH : listes de colonnes à aligner sur le schéma de la phase 2 (comptes, personnes). */
window.GA = window.GA || {};

GA.createSupabaseRepository = function (client) {
  // Champs texte d'une fiche renvoyés '' plutôt que null, comme l'attend l'interface.
  const TEXTES = ['adresse', 'commune', 'proprietaire_nom', 'proprietaire_type', 'decideur_nom',
    'decideur_fonction', 'telephone', 'email', 'prochaine_action', 'date_relance', 'notes', 'reexamen_le', 'date_accord',
    'date_signature', 'date_installation', 'blocage_raison', 'blocage_precision', 'motif_abandon_precision', 'modele_eco',
    'montant_unite', 'electricite', 'emplacement_precis', 'conditions_particulieres', 'typologie'];
  // Colonnes date, identifiant ou nombre : une valeur vide est enregistrée comme null.
  const NULLABLES = ['date_relance', 'responsable_id', 'reexamen_le', 'date_accord', 'date_signature', 'date_installation',
    'secteur_id', 'objectif_id', 'motif_abandon', 'statut_avant_abandon', 'montant', 'duree_mois'];
  const PROFIL = ['nom', 'fonction', 'telephone', 'role', 'actif'];
  const BUCKET = 'documents';
  const MOTEUR_ABSENT = 'Moteur de score pas encore activé : exécutez supabase/004_moteur.sql dans Supabase.';
  const DOCS_ABSENTS = 'Photos et documents pas encore activés : exécutez supabase/002_documents_visites.sql dans Supabase.';

  function fromDb(p) {
    if (!p) return null;
    const o = { ...p };
    for (const k of TEXTES) if (o[k] == null) o[k] = '';
    return o;
  }
  // Valeurs vides → null pour les colonnes date, identifiant et responsable.
  function toDb(d) {
    const o = { ...d };
    for (const k of NULLABLES) if (k in o && (o[k] === '' || o[k] === undefined)) o[k] = null;
    delete o.id; delete o.created_at; delete o.updated_at;
    return o;
  }

  function message(error) {
    const m = (error && (error.message || error.error_description)) || String(error);
    if (/invalid login credentials/i.test(m)) return 'Email ou mot de passe incorrect.';
    if (/email not confirmed/i.test(m)) return 'Adresse email non confirmée : demandez à l’administrateur de confirmer le compte.';
    if (/row-level security|permission denied/i.test(m)) return 'Action non autorisée pour votre rôle.';
    if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Connexion au serveur impossible. Vérifiez votre connexion internet.';
    if (/jwt expired|invalid jwt/i.test(m)) return 'Votre session a expiré : reconnectez-vous.';
    if (/'(analyse|terrain_\w+)' column|column .*\b(analyse|terrain_\w+)\b/i.test(m)) return 'Moteur de score pas encore activé : exécutez supabase/004_moteur.sql dans Supabase.';
    if (/could not find the table|relation .* does not exist|schema cache/i.test(m)) return 'Base de données à mettre à jour : exécutez supabase/006_v2_crm_sourcing.sql dans Supabase.';
    if (/prospects_abandon_motif/.test(m)) return 'Choisissez un motif d’abandon.';
    if (/contacts_un_principal/.test(m)) return 'Il y a déjà un contact principal sur cette fiche.';
    if (/duplicate key/.test(m)) return 'Cet élément existe déjà.';
    if (/'(lat|lon)' column|column .*\b(lat|lon)\b/i.test(m)) return 'Position des fiches pas encore activée : exécutez supabase/003_position_fiches.sql dans Supabase.';
    return m;
  }
  // Exécute une requête Supabase et renvoie ses données, ou lève une erreur lisible.
  async function q(promise) {
    const { data, error } = await promise;
    if (error) throw new Error(message(error));
    return data;
  }
  const one = rows => { if (!rows || !rows.length) throw new Error('Action non autorisée ou fiche introuvable.'); return rows[0]; };

  return {
    isPersistent: () => true,
    client,

    /* ---- Authentification ---- */
    async authenticate(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email: String(email).trim().toLowerCase(), password });
      if (error) return { error: message(error) };
      return this.profileForSession(data.user);
    },
    async restoreSession() {
      const { data } = await client.auth.getSession();
      if (!data || !data.session) return { user: null };
      return this.profileForSession(data.session.user);
    },
    async profileForSession(authUser) {
      const { data, error } = await client.from('profiles').select('*').eq('id', authUser.id).maybeSingle();
      if (error) { await client.auth.signOut(); return { error: message(error) }; }
      if (!data) { await client.auth.signOut(); return { error: 'Ce compte n’a pas de profil. Contactez l’administrateur.' }; }
      if (!data.actif) { await client.auth.signOut(); return { error: 'Ce compte est désactivé. Contactez un administrateur.' }; }
      return { user: data };
    },
    async signOut() { await client.auth.signOut(); },
    onSignedOut(fn) { client.auth.onAuthStateChange(evt => { if (evt === 'SIGNED_OUT') fn(); }); },

    /* ---- Utilisateurs ---- */
    // Les comptes se créent dans Supabase (Authentication → Users) : la création depuis le navigateur
    // demanderait la clé de service, qui ne doit jamais quitter le serveur.
    async listUsers() { return q(client.from('profiles').select('*').order('nom')); },
    async getUser(id) { return q(client.from('profiles').select('*').eq('id', id).maybeSingle()); },
    async createUser() { throw new Error('Créez le compte dans Supabase : Authentication → Users → Add user.'); },
    async updateUser(id, patch) {
      const d = {}; for (const k of PROFIL) if (k in patch) d[k] = patch[k];
      return one(await q(client.from('profiles').update(d).eq('id', id).select()));
    },

    /* ---- Fiches de prospection ---- */
    async listProspects() { return (await q(client.from('prospects').select('*').order('updated_at', { ascending: false }))).map(fromDb); },
    async getProspect(id) { return fromDb(await q(client.from('prospects').select('*').eq('id', id).maybeSingle())); },
    async createProspect(data) { return fromDb(one(await q(client.from('prospects').insert(toDb(data)).select()))); },
    async updateProspect(id, patch) { return fromDb(one(await q(client.from('prospects').update(toDb(patch)).eq('id', id).select()))); },
    async deleteProspect(id) {
      // Fichiers de la fiche : supprimés du stockage avant la fiche (les lignes suivent en cascade).
      const docs = await client.from('documents').select('chemin').eq('prospect_id', id);
      if (!docs.error && docs.data && docs.data.length) await client.storage.from(BUCKET).remove(docs.data.map(d => d.chemin));
      const rows = await q(client.from('prospects').delete().eq('id', id).select('id'));
      if (!rows.length) throw new Error('Action non autorisée ou fiche introuvable.');
    },

    /* ---- Historique des échanges ---- */
    async listExchanges(prospectId) {
      let req = client.from('exchanges').select('*');
      if (prospectId) req = req.eq('prospect_id', prospectId);
      return q(req.order('date', { ascending: false }));
    },
    async addExchange(data) { return one(await q(client.from('exchanges').insert(toDb(data)).select())); },
    async deleteExchange(id) {
      const rows = await q(client.from('exchanges').delete().eq('id', id).select('id'));
      if (!rows.length) throw new Error('Action non autorisée ou échange introuvable.');
    },

    /* ---- Tables V2 (contacts, journal, réseau, secteurs, objectifs, sourcing) : accès générique ---- */
    async jeton() { const { data } = await client.auth.getSession(); return data && data.session ? data.session.access_token : null; },
    async compter(table) {
      const { count, error } = await client.from(table).select('id', { count: 'exact', head: true });
      if (error) throw new Error(error.message);
      return count;
    },
    async schemaVersion() {
      const { data, error } = await client.from('parametres').select('valeur').eq('cle', 'schema_version').maybeSingle();
      if (error) return 0;
      return data ? +data.valeur || 0 : 0;
    },
    async lister(table, { eq, order, asc } = {}) {
      let req = client.from(table).select('*');
      if (eq) for (const [k, v] of Object.entries(eq)) req = req.eq(k, v);
      if (order) req = req.order(order, { ascending: !!asc });
      return q(req);
    },
    async inserer(table, row) { return one(await q(client.from(table).insert(toDb(row)).select())); },
    async modifier(table, id, patch, cle = 'id') { return one(await q(client.from(table).update(toDb(patch)).eq(cle, id).select())); },
    async supprimer(table, id, cle = 'id') {
      const rows = await q(client.from(table).delete().eq(cle, id).select());
      if (!rows.length) throw new Error('Action non autorisée ou élément introuvable.');
    },
    async upserter(table, rows, onConflict) {
      if (!rows.length) return [];
      return q(client.from(table).upsert(rows.map(toDb), { onConflict }).select());
    },
    async supprimerLien(table, filtres) {
      let req = client.from(table).delete();
      for (const [k, v] of Object.entries(filtres)) req = req.eq(k, v);
      return q(req.select());
    },

    /* ---- Réglages partagés (table parametres) ---- */
    async getParametre(cle) {
      const { data, error } = await client.from('parametres').select('valeur').eq('cle', cle).maybeSingle();
      if (error) throw new Error(message(error));
      return data ? data.valeur : null;
    },
    async setParametre(cle, valeur) {
      const { error } = await client.from('parametres').upsert({ cle, valeur, updated_at: new Date().toISOString() });
      if (error) throw new Error(/could not find the table|does not exist/i.test(error.message) ? MOTEUR_ABSENT : message(error));
    },

    /* ---- Photos et documents (table documents + stockage privé « documents ») ---- */
    async listDocuments(prospectId) {
      const { data, error } = await client.from('documents').select('*').eq('prospect_id', prospectId).order('created_at', { ascending: false });
      if (error) {
        if (/could not find the table|does not exist/i.test(error.message)) throw new Error(DOCS_ABSENTS);
        throw new Error(message(error));
      }
      return data;
    },
    async uploadDocument({ prospect_id, exchange_id, file, nom, categorie }) {
      const ext = (String(nom).match(/\.[a-z0-9]{1,5}$/i) || [''])[0].toLowerCase();
      const chemin = prospect_id + '/' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + ext;
      const up = await client.storage.from(BUCKET).upload(chemin, file, { contentType: file.type || undefined, upsert: false });
      if (up.error) {
        if (/bucket not found/i.test(up.error.message)) throw new Error(DOCS_ABSENTS);
        if (/mime type|not supported/i.test(up.error.message)) throw new Error('Type de fichier non accepté : ' + nom);
        if (/exceeded|too large|maximum allowed size/i.test(up.error.message)) throw new Error('Fichier trop lourd (20 Mo maximum) : ' + nom);
        throw new Error(message(up.error));
      }
      try {
        return one(await q(client.from('documents').insert({
          prospect_id, exchange_id: exchange_id || null, chemin, nom, type_mime: file.type || '', taille: file.size || 0, categorie: categorie || 'autre',
        }).select()));
      } catch (e) { await client.storage.from(BUCKET).remove([chemin]); throw e; }
    },
    async deleteDocument(doc) {
      const rows = await q(client.from('documents').delete().eq('id', doc.id).select('id'));
      if (!rows.length) throw new Error('Action non autorisée ou document introuvable.');
      await client.storage.from(BUCKET).remove([doc.chemin]);
    },
    /* ---- Validation des messages (NOWEL RH, C.3) ----
       L'accord est posé par la base (trigger garde_outbox, migration 0016) : qui et quand. */
    async messagesAValider() {
      return q(client.from('outbox')
        .select('id, status, kind, step, to_email, subject, body, error, send_at, created_at, justification, versions, ' +
                'personne:personnes(first_name, last_name, title, company, company_id)')
        .in('status', ['pending_review', 'a_corriger']).order('created_at', { ascending: true }).limit(200));
    },
    async approuverMessage(id) {
      return one(await q(client.from('outbox').update({ status: 'approved', error: '' })
        .eq('id', id).in('status', ['pending_review', 'a_corriger']).select('id, status, approved_by, valide_le')));
    },
    async rejeterMessage(id, motif) {
      if (!String(motif || '').trim()) throw new Error('Un rejet demande un motif.');
      return one(await q(client.from('outbox').update({ status: 'rejected', motif_rejet: motif.trim() })
        .eq('id', id).in('status', ['pending_review', 'a_corriger']).select('id, status')));
    },
    async corrigerMessage(id, subject, body) {
      return one(await q(client.from('outbox').update({ subject, body, status: 'pending_review' })
        .eq('id', id).in('status', ['pending_review', 'a_corriger']).select('id, status, subject, body')));
    },
    async alertesOuvertes() {
      return q(client.from('alertes')
        .select('id, niveau, motif, created_at, compte_id, personne_id, compte:comptes(name), personne:personnes(first_name, last_name)')
        .is('resolue_le', null).order('created_at', { ascending: false }).limit(100));
    },
    async resoudreAlerte(id, uid) {
      return one(await q(client.from('alertes').update({ resolue_par: uid, resolue_le: new Date().toISOString() })
        .eq('id', id).is('resolue_le', null).select('id')));
    },

    /* ---- Cockpit pilote (phase 8 réduite) : Maintenant, fiche compte, budget ---- */
    async compterMessagesAValider() {
      const { count, error } = await client.from('outbox').select('id', { count: 'exact', head: true })
        .in('status', ['pending_review', 'a_corriger']);
      if (error) throw new Error(message(error));
      return count || 0;
    },
    async rendezVousProches() {
      const fin = new Date(Date.now() + 2 * 86400000).toISOString();
      return q(client.from('rendez_vous').select('id, starts_at, objectif, dossier_genere_le, personne:personnes(first_name, last_name, company, company_id)')
        .gte('starts_at', new Date().toISOString()).lte('starts_at', fin).order('starts_at'));
    },
    // Transmission : rendez-vous sans résultat (passés ou à venir), avec leur dossier.
    async rendezVousATransmettre() {
      return q(client.from('rendez_vous').select('id, starts_at, objectif, dossier_transmission, dossier_genere_le, personne:personnes(first_name, last_name, company, company_id)')
        .is('resultat', null).order('starts_at'));
    },
    async enregistrerResultat(id, resultat, note) {
      return one(await q(client.from('rendez_vous').update({ resultat, resultat_note: note || '', resultat_le: new Date().toISOString() }).eq('id', id).select()));
    },
    // Supervision : date (ISO) de la dernière exécution réussie du moteur, ou null.
    async derniereExecution() {
      const r = await q(client.from('reglages_moteur').select('value').eq('key', 'derniere_execution_reussie').maybeSingle());
      return r ? r.value : null;
    },
    // « À surveiller » : changements de maturité des opportunités sur 14 jours (journal), avec le nom du compte.
    async comptesQuiMontent() {
      const depuis = new Date(Date.now() - 14 * 86400000).toISOString();
      const ev = await q(client.from('evenements').select('compte_id, avant, apres, created_at')
        .eq('entite', 'opportunites').eq('type', 'opportunites_modif').gte('created_at', depuis).order('created_at', { ascending: false }).limit(200));
      const ids = [...new Set(ev.map(e => e.compte_id).filter(Boolean))];
      const noms = ids.length ? await q(client.from('comptes').select('id, name').in('id', ids)) : [];
      return ev.map(e => ({ ...e, nom: (noms.find(n => n.id === e.compte_id) || {}).name || '' }));
    },
    // « En arrière-plan » : ce que les agents ont fait depuis 24 h (comptes seulement, aucune donnée personnelle).
    async activiteArrierePlan() {
      const depuis = new Date(Date.now() - 86400000).toISOString();
      const n = async (t, col) => { const { count, error } = await client.from(t).select('id', { count: 'exact', head: true }).gte(col, depuis); if (error) throw new Error(message(error)); return count || 0; };
      const [executions, faits, messages] = await Promise.all([n('executions', 'started_at'), n('observations', 'observed_at'), n('outbox', 'created_at')]);
      return { executions, faits, messages };
    },
    // Administration (administrateur : la base refuse les écritures des autres rôles).
    async boitesEnvoi() {
      return q(client.from('boites_envoi').select('id, address, display_name, provider, state, paused_reason, cap_override, warmup_started_at').order('address'));
    },
    async modifierBoite(id, patch) {
      const d = {}; for (const k of ['cap_override', 'paused_reason']) if (k in patch) d[k] = patch[k];
      return one(await q(client.from('boites_envoi').update(d).eq('id', id).select()));
    },
    async oppositions() { return q(client.from('oppositions').select('id, kind, value, reason, created_at').order('created_at', { ascending: false }).limit(200)); },
    async ajouterOpposition(kind, value) {
      return one(await q(client.from('oppositions').insert({ kind, value: String(value).trim().toLowerCase(), reason: 'manuel' }).select()));
    },
    async retirerOpposition(id) {
      return one(await q(client.from('oppositions').delete().eq('id', id).select()));
    },
    // Écran Agents : dernières exécutions du moteur et état de la pause globale des envois.
    async executionsRecentes() {
      return q(client.from('executions').select('id, stage, agent, status, records, error, started_at, ended_at')
        .order('started_at', { ascending: false }).limit(30));
    },
    async pauseEnvois() {
      const r = await q(client.from('reglages_moteur').select('value').eq('key', 'sending_paused').maybeSingle());
      return r ? r.value : '';
    },
    // Administrateur seulement (vérifié et journalisé par la base : migration 0020).
    async definirPauseEnvois(pause, motif) {
      const { error } = await client.rpc('pause_envois', { p_pause: pause, p_motif: motif || '' });
      if (error) throw new Error(message(error));
      return true;
    },
    // « À compléter » : dirigeants des comptes qui recrutent en paie, sans adresse vérifiée ni profil LinkedIn.
    async aCompleter() {
      const offres = await q(client.from('observations').select('company_id, extrait, evidence_url')
        .eq('signal_code', 'OFFRE_EMPLOI_PAIE').order('observed_at', { ascending: false }));
      const ids = [...new Set(offres.map(o => o.company_id))];
      if (!ids.length) return [];
      const [comptes, personnes] = await Promise.all([
        q(client.from('comptes').select('id, name, location, domain').in('id', ids)),
        q(client.from('personnes').select('id, company_id, first_name, last_name, title, email, email_status, linkedin_url')
          .in('company_id', ids).eq('status', 'new').neq('email_status', 'verified'))]);
      const compte = Object.fromEntries(comptes.map(c => [c.id, c]));
      return personnes.filter(p => !p.linkedin_url).map(p => ({
        personne: p, compte: compte[p.company_id] || {}, offre: offres.find(o => o.company_id === p.company_id) }));
    },
    async noterSite(compteId, domaine) {
      return one(await q(client.from('comptes').update({ domain: domaine || null }).eq('id', compteId).select('id')));
    },
    async noterLinkedin(personneId, url) {
      return one(await q(client.from('personnes').update({ linkedin_url: url }).eq('id', personneId).select('id')));
    },
    // File LinkedIn manuelle du jour : lecture et case « fait » seulement (migration 0021).
    async fileLinkedin(jour) {
      return q(client.from('file_linkedin').select('id, raison, message, fait, personne:personnes(first_name, last_name, company, title, linkedin_url)')
        .eq('jour', jour).order('created_at'));
    },
    async cocherLinkedin(id, fait, userId) {
      return one(await q(client.from('file_linkedin').update({ fait, fait_le: fait ? new Date().toISOString() : null, fait_par: fait ? userId : null }).eq('id', id).select()));
    },
    // Playbooks : toutes les versions ; l'activation passe par la base, réservée à l'administrateur (migration 0022).
    async playbooks() {
      return q(client.from('playbooks').select('id, idcc, role_cible, version, actif, axes, arguments, problematiques, questions, instructions, sequence, propose_par, justification, valide_le, created_at')
        .order('idcc').order('role_cible').order('version', { ascending: false }));
    },
    // Restaure une ancienne version : une nouvelle version inactive ; seul un administrateur l'active.
    async restaurerPlaybook(id) {
      const src = one(await q(client.from('playbooks').select('*').eq('id', id)));
      const [{ version }] = await q(client.from('playbooks').select('version').eq('idcc', src.idcc).eq('role_cible', src.role_cible).order('version', { ascending: false }).limit(1));
      const copie = { ...src, version: version + 1, actif: false, propose_par: 'florian', justification: `Restauration de la version ${src.version}`, valide_par: null, valide_le: null };
      delete copie.id; delete copie.created_at;
      return one(await q(client.from('playbooks').insert(copie).select('id, version')));
    },
    async activerPlaybook(id) {
      const { error } = await client.rpc('activer_playbook', { p_id: id });
      if (error) throw new Error(message(error));
      return true;
    },
    async chercherComptes(texte) {
      let r = client.from('comptes').select('id, name, siren, company_size, location, etat_relation, idcc, idcc_certitude')
        .order('updated_at', { ascending: false }).limit(50);
      const t = String(texte || '').trim();
      if (t) r = /^\d{9}$/.test(t) ? r.eq('siren', t) : r.ilike('name', `%${t}%`);
      return q(r);
    },
    async ficheCompte(id) {
      const [compte, personnes, faits, opportunites, journal, messages, rdv] = await Promise.all([
        q(client.from('comptes').select('*').eq('id', id).maybeSingle()),
        q(client.from('personnes').select('id, first_name, last_name, title, email, email_status, role_achat, pouvoir, influence, engagement, principal, statut_poste, certitude')
          .eq('company_id', id).order('created_at')),
        q(client.from('observations').select('id, signal_code, value_text, value_num, certitude, evidence_url, extrait, observed_at, collector')
          .eq('company_id', id).order('observed_at', { ascending: false }).limit(50)),
        q(client.from('opportunites').select('*').eq('compte_id', id).order('created_at', { ascending: false })),
        q(client.from('evenements').select('id, created_at, entite, type, acteur, commentaire').eq('compte_id', id)
          .order('created_at', { ascending: false }).limit(30)),
        q(client.from('outbox').select('id, status, step, kind, subject, to_email, sent_at, created_at, personne:personnes!inner(company_id)')
          .eq('personne.company_id', id).order('created_at', { ascending: false }).limit(30)),
        q(client.from('rendez_vous').select('id, starts_at, objectif, resultat, dossier_transmission, personne:personnes!inner(company_id, first_name, last_name)')
          .eq('personne.company_id', id).order('starts_at', { ascending: false })),
      ]);
      if (!compte) throw new Error('Compte introuvable.');
      return { compte, personnes, faits, opportunites, journal, messages, rdv };
    },
    // Grille de qualification : seulement ces champs ; la maturité est recalculée par le moteur.
    async enregistrerGrille(opportuniteId, grille) {
      const champs = {};
      for (const k of ['douleur', 'declencheur', 'circuit_decision', 'cout_actuel', 'echeance']) if (k in grille) champs[k] = String(grille[k] || '');
      if ('nb_bulletins' in grille) champs.nb_bulletins = grille.nb_bulletins === '' || grille.nb_bulletins == null ? null : Number(grille.nb_bulletins);
      return one(await q(client.from('opportunites').update(champs).eq('id', opportuniteId).select('*')));
    },
    async budget() {
      const debut = new Date(); debut.setUTCDate(1); debut.setUTCHours(0, 0, 0, 0);
      const [lignes, params, rdv] = await Promise.all([
        q(client.from('consommation').select('cost_usd, agent, task, created_at').gte('created_at', debut.toISOString())),
        q(client.from('parametres').select('cle, valeur').in('cle', ['budget_mois_eur', 'budget_reconduction', 'taux_usd_eur'])),
        client.from('rendez_vous').select('id', { count: 'exact', head: true }).gte('created_at', debut.toISOString()),
      ]);
      if (rdv.error) throw new Error(message(rdv.error));
      const p = Object.fromEntries((params || []).map(x => [x.cle, x.valeur]));
      return { lignes: lignes || [], budgetMoisEur: Number(p.budget_mois_eur ?? 20), reconduction: p.budget_reconduction !== false,
               tauxUsdEur: p.taux_usd_eur == null ? null : Number(p.taux_usd_eur), rendezVous: rdv.count || 0 };
    },
    async enregistrerParametre(cle, valeur) {
      return one(await q(client.from('parametres').upsert({ cle, valeur }).select('cle')));
    },

    // Liens temporaires (1 heure) : le stockage est privé.
    async documentUrls(chemins) {
      if (!chemins.length) return {};
      const { data, error } = await client.storage.from(BUCKET).createSignedUrls(chemins, 3600);
      if (error) throw new Error(message(error));
      return Object.fromEntries((data || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl]));
    },
  };
};
