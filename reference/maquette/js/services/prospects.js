/* Règles métier (miroir de GA.svc et GA.pipe de GRAFFAGNINO, adaptés au pipeline NOWEL RH du doc 09). Sans DOM. */
window.GA = window.GA || {};

GA.pipe = (function () {
  const R = () => GA.repo;
  const contactsDe = id => R().lister('contacts', { prospect_id: id });
  const principal = id => contactsDe(id).find(c => c.principal) || null;
  const statut = k => GA.STATUTS.find(s => s.key === k) || GA.STATUTS[0];

  // Conditions d'entrée d'étape (doc 09, § 6) — même rôle que GA.pipe.manques() de GRAFFAGNINO.
  function manques(p, cible) {
    const o = statut(cible).ordre, m = [];
    if (cible === 'perdu') return m;
    const cs = contactsDe(p.id);
    if (o >= 2 && (!p.effectif || !p.naf)) m.push('Renseigner l’effectif et le secteur');
    if (o >= 3 && !cs.some(c => c.email || c.telephone)) m.push('Un contact avec téléphone ou e-mail');
    if (o >= 4 && !cs.some(c => c.principal)) m.push('Désigner un contact principal');
    if (o >= 5 && (!p.paie || !p.paie.organisation || p.paie.organisation === 'inconnue')) m.push('Renseigner l’organisation actuelle de la paie');
    if (o >= 6 && !R().lister('exchanges', { prospect_id: p.id }).some(x => x.type === 'proposition')) m.push('Enregistrer un échange de type « Proposition »');
    return m;
  }

  // Priorité : ordonne seulement (A / B / C). Les dimensions restent affichées séparément (pas de note unique).
  function priorite(p) {
    const w = R().getParametre('ponderations'), s = p.score || {};
    let tot = 0, pw = 0;
    GA.DIMENSIONS.forEach(d => { if (s[d.key]) { tot += s[d.key][0] * (w[d.key] || 0); pw += (w[d.key] || 0); } });
    return pw ? Math.round(tot / pw) : 0;
  }
  const classe = p => { const v = priorite(p); return v >= 82 ? 'A' : v >= 68 ? 'B' : 'C'; };
  const ouvert = p => statut(p.statut).ouvert;
  const today = () => new Date().toISOString().slice(0, 10);
  const enRetard = p => ouvert(p) && p.date_relance && p.date_relance < today();
  const aujourdHui = p => ouvert(p) && p.date_relance === today();
  return { manques, priorite, classe, principal, contactsDe, statut, ouvert, enRetard, aujourdHui, today };
})();

GA.svc = (function () {
  const R = () => GA.repo;
  const moi = () => GA.app && GA.app.user ? GA.app.user.id : 'u1';

  function changerEtape(p, cible, extra) {
    const m = GA.pipe.manques(p, cible);
    if (m.length) throw new Error('Conditions manquantes : ' + m.join(' · '));
    if (cible === 'perdu' && !(extra && extra.motif_abandon)) throw new Error('Le motif est obligatoire pour « Sans suite ».');
    const avant = GA.pipe.statut(p.statut).label;
    R().updateProspect(p.id, Object.assign({ statut: cible, statut_depuis: GA.pipe.today() }, extra || {}));
    R().journaliser(p.id, moi(), 'statut', 'Étape : ' + avant + ' → ' + GA.pipe.statut(cible).label + '.');
  }
  function modifierChamp(p, patch, libelle) {
    R().updateProspect(p.id, patch);
    R().journaliser(p.id, moi(), 'modif', libelle || 'Fiche modifiée.');
  }
  function ajouterEchange(p, type, commentaire) {
    if (!commentaire) throw new Error('Le commentaire est obligatoire.');
    R().addExchange({ prospect_id: p.id, type, commentaire, auteur: moi() });
  }
  // Validation humaine obligatoire : aucun envoi réel dans la maquette.
  function decider(m, decision, opts) {
    opts = opts || {};
    const patch = { statut: decision, decide_le: new Date().toISOString(), decide_par: moi() };
    if (decision === 'rejete') { if (!opts.motif) throw new Error('Indiquez un motif de rejet.'); patch.motif = opts.motif; patch.motif_precision = opts.precision || ''; }
    R().modifier('emails', m.id, patch);
    const lbl = { approuve: 'approuvé (envoi simulé)', rejete: 'rejeté — ' + (opts.motif || ''), a_corriger: 'renvoyé en correction' }[decision];
    R().journaliser(m.prospect_id, moi(), 'validation', 'E-mail « ' + m.objet + ' » ' + lbl + '.');
    if (decision === 'approuve') {
      R().lister('conversations').filter(c => c.email_id === m.id).forEach(c => R().modifier('conversations', c.id, { statut: 'clos' }));
      R().addExchange({ prospect_id: m.prospect_id, type: 'email', commentaire: 'E-mail « ' + m.objet + ' » approuvé — envoi simulé (maquette).', auteur: moi() });
      const p = R().prospect(m.prospect_id);
      if (p && GA.pipe.statut(p.statut).ordre < 3 && GA.pipe.contactsDe(p.id).some(c => c.email)) R().updateProspect(p.id, { statut: 'contact' });
    }
  }
  function enregistrerVersion(m, objet, corps) {
    if (objet === m.objet && corps === m.corps) return false;
    const v = (m.versions || []).length + 1;
    const versions = (m.versions || []).concat([{ v, auteur: moi(), date: new Date().toISOString(), objet, corps }]);
    R().modifier('emails', m.id, { objet, corps, versions });
    return true;
  }
  return { changerEtape, modifierChamp, ajouterEchange, decider, enregistrerVersion };
})();
