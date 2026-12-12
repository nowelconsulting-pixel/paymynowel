/* Dépôt de données de DÉMONSTRATION, en mémoire.
   Il expose les mêmes noms de méthodes que js/data/supabase-repository.js de GRAFFAGNINO
   (listProspects, updateProspect, addExchange, lister, inserer, modifier, supprimer, getParametre, setParametre)
   pour pouvoir être remplacé par le vrai dépôt Supabase sans réécrire les écrans.
   Aucune requête réseau. Les modifications sont conservées pendant la session (sessionStorage si disponible). */
window.GA = window.GA || {};

GA.repo = (function () {
  const KEY = GA.config.sessionKey;
  let db;
  try { const s = sessionStorage.getItem(KEY); if (s) db = JSON.parse(s); } catch (e) { /* stockage indisponible */ }
  if (!db) db = JSON.parse(JSON.stringify(GA.demo));
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* ignoré */ } };
  const uid = p => p + Math.random().toString(36).slice(2, 8);

  function lister(table, filtre) {
    const rows = db[table] || [];
    return filtre ? rows.filter(r => Object.keys(filtre).every(k => r[k] === filtre[k])) : rows.slice();
  }
  function inserer(table, row) { const r = Object.assign({ id: uid(table[0]) }, row); (db[table] = db[table] || []).unshift(r); save(); return r; }
  function modifier(table, id, patch) { const r = (db[table] || []).find(x => x.id === id); if (r) Object.assign(r, patch); save(); return r; }
  function supprimer(table, id) { db[table] = (db[table] || []).filter(x => x.id !== id); save(); }

  // Journal automatique : dans l'application réelle, il est écrit par trigger SQL (evenements), jamais par l'interface.
  function journaliser(prospect_id, acteur, type, texte) {
    db.evenements.unshift({ id: uid('e'), prospect_id, date: new Date().toISOString(), acteur, type, texte }); save();
  }

  return {
    get db() { return db; },
    lister, inserer, modifier, supprimer, journaliser,
    listProspects: () => db.prospects,
    prospect: id => db.prospects.find(p => p.id === id),
    updateProspect: (id, patch) => { const r = modifier('prospects', id, Object.assign({ updated_at: new Date().toISOString() }, patch)); return r; },
    addExchange: x => inserer('exchanges', Object.assign({ date: new Date().toISOString() }, x)),
    getParametre: k => db[k],
    setParametre: (k, v) => { db[k] = v; save(); },
    reinitialiser: () => { try { sessionStorage.removeItem(KEY); } catch (e) { /* ignoré */ } db = JSON.parse(JSON.stringify(GA.demo)); },
  };
})();
