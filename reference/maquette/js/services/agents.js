/* Simulation des agents (aucune connexion réelle à Sellbird ni à Claude).
   Reproduit le principe de la file « etudes » de GRAFFAGNINO : statut, progression, reprise, pause. */
window.GA = window.GA || {};

GA.agents = (function () {
  const R = () => GA.repo;
  let timer = null, abonnes = [];
  const nom = id => (R().lister('agents').find(a => a.id === id) || { nom: id }).nom;
  const MSG = [
    ['sellbird', 'decouverte', 'Lot traité : {n} entreprises trouvées'],
    ['sellbird', 'enrichissement', 'Site exploré : mentions légales et page équipe lues'],
    ['qualif', 'analyse', 'Contrôle effectif / IDCC effectué sur un lot de {n}'],
    ['claude', 'decision', 'File de priorités mise à jour'],
  ];

  function tick() {
    const db = R().db;
    let change = false;
    db.taches.forEach(t => {
      const ag = db.agents.find(a => a.id === t.agent);
      if (t.statut !== 'en_cours' || (ag && ag.statut === 'pause')) return;
      t.progression = Math.min(100, t.progression + 2 + Math.floor(Math.random() * 5));
      if (t.recherche_id) { const r = db.recherches.find(x => x.id === t.recherche_id); if (r) { r.progression = t.progression; if (Math.random() < .3) { r.trouvees++; } } }
      if (t.progression >= 100) {
        t.statut = 'terminee'; t.fin = new Date().toISOString();
        if (t.recherche_id) { const r = db.recherches.find(x => x.id === t.recherche_id); if (r) r.statut = 'terminee'; }
        db.journal.unshift({ date: t.fin, agent: t.agent, type: 'fin', texte: 'Tâche terminée : ' + t.mission, prospect_id: t.prospect_id, recherche_id: t.recherche_id });
        const suiv = db.taches.find(x => x.statut === 'en_attente' && x.agent === t.agent);
        if (suiv) { suiv.statut = 'en_cours'; suiv.debut = new Date().toISOString(); }
      }
      change = true;
    });
    if (Math.random() < .25) {
      const [agent, type, txt] = MSG[Math.floor(Math.random() * MSG.length)];
      const a = db.agents.find(x => x.id === agent);
      if (a && a.statut !== 'pause') {
        db.journal.unshift({ date: new Date().toISOString(), agent, type, texte: txt.replace('{n}', 2 + Math.floor(Math.random() * 6)) });
        a.derniere = new Date().toISOString(); a.traitees++;
        change = true;
      }
    }
    if (db.journal.length > 120) db.journal.length = 120;
    if (change) abonnes.forEach(f => { try { f(); } catch (e) { /* écran fermé */ } });
  }
  function demarrer() { if (!timer) timer = setInterval(tick, 3500); }
  function abonner(f) { abonnes.push(f); return () => { abonnes = abonnes.filter(x => x !== f); }; }

  function basculer(id) {
    const a = R().db.agents.find(x => x.id === id);
    a.statut = a.statut === 'pause' ? 'actif' : 'pause';
    R().db.journal.unshift({ date: new Date().toISOString(), agent: id, type: 'controle', texte: a.statut === 'pause' ? 'Mis en pause par ' + GA.app.user.nom : 'Repris par ' + GA.app.user.nom });
  }
  function relancer(tid) {
    const t = R().db.taches.find(x => x.id === tid);
    t.statut = 'en_cours'; t.erreur = ''; t.progression = Math.max(5, t.progression); t.debut = new Date().toISOString();
    R().db.journal.unshift({ date: t.debut, agent: t.agent, type: 'controle', texte: 'Tâche relancée : ' + t.mission, prospect_id: t.prospect_id });
  }
  function lancerRecherche(nomR, criteres) {
    const r = R().inserer('recherches', { nom: nomR, criteres, statut: 'en_cours', progression: 0, trouvees: 0, nouvelles: 0, lancee_le: new Date().toISOString() });
    R().inserer('taches', { agent: 'sellbird', mission: 'Recherche « ' + nomR + ' »', recherche_id: r.id, statut: 'en_cours', progression: 0, debut: new Date().toISOString() });
    R().db.journal.unshift({ date: new Date().toISOString(), agent: 'sellbird', type: 'decouverte', texte: 'Recherche lancée : ' + nomR, recherche_id: r.id });
    return r;
  }
  return { demarrer, abonner, basculer, relancer, lancerRecherche, nom };
})();
