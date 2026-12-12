/* Règles du pipeline commercial V2 : étapes, conditions d'entrée, avancement, potentiel, matrice de priorisation.
   Deux dimensions séparées, jamais additionnées :
   - potentiel géographique (score du moteur, profil de la typologie, terrain, malus de proximité du réseau) ;
   - avancement commercial (étape, contact principal : pouvoir et intérêt, blocage, prochaine action). */
window.GA = window.GA || {};

GA.pipe = (function () {
  const etape = key => GA.STATUTS.find(s => s.key === key) || GA.STATUTS[0];
  const ordre = key => etape(key).ordre;
  const estOuvert = p => etape(p.statut).ouvert;
  const contactsDe = p => (GA.store.contacts || []).filter(c => c.prospect_id === p.id);
  const principal = p => contactsDe(p).find(c => c.principal) || null;
  const seuils = () => Object.assign({ potentiel_eleve: 60, immobile_jours: 21, relance_jours: 7, reexamen_jours: 30, objectif_hebdo: 5 }, GA.store.seuils || {});
  const jours = iso => iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : null;

  // Ce qu'il manque pour entrer dans une étape (vide = possible).
  function manques(p, cible) {
    const m = [];
    const cs = contactsDe(p), pr = principal(p);
    const o = ordre(cible);
    if (cible === 'abandonne') return m;
    if (o >= 2 && (p.lat == null || p.lon == null) && !p.zone_id) m.push('positionner l’emplacement (carte ou adresse) ou le rattacher à une zone');
    if (o >= 3 && !cs.some(c => (c.nom || c.entreprise) && (c.telephone || c.email))) m.push('au moins un contact avec un téléphone ou un email');
    if (o >= 4 && !pr) m.push('désigner le contact principal');
    return m;
  }

  // Potentiel géographique : analyse de la fiche (profil de sa typologie), sinon score de sa zone (moteur v2), sinon inconnu.
  function potentiel(p) {
    const a = p.analyse || (p.zone_id && GA.store.zonesV2 && GA.store.zonesV2[p.zone_id]) || null;
    if (!a || a.etude) return null;
    const f = GA.moteur.scoreFinal(a, p, p.typologie);
    return f ? Object.assign(f, { source: p.analyse ? 'fiche' : 'zone ' + p.zone_id }) : null;
  }

  // Dossier « avancé » : échange en cours ou au-delà, intérêt exprimé, interlocuteur avec pouvoir, pas en pause.
  // Les raisons sont formulées comme la prochaine chose à obtenir.
  function avancement(p) {
    const raisons = [];
    const pr = principal(p);
    if (ordre(p.statut) < 4) raisons.push('obtenir un premier échange');
    if (!pr) raisons.push('désigner le contact principal');
    else {
      if (!['interesse', 'tres_interesse'].includes(pr.interet)) raisons.push('faire exprimer l’intérêt de ' + (pr.nom || pr.entreprise || 'l’interlocuteur'));
      if (pr.pouvoir === 'sans_pouvoir') raisons.push('atteindre le décideur');
    }
    if (p.bloque) raisons.push('reprendre après la pause (' + ((GA.RAISONS_BLOCAGE.find(r => r.key === p.blocage_raison) || {}).label || 'raison non précisée').toLowerCase() + ')');
    return { avance: raisons.length === 0, raisons };
  }

  // Repère d'action (aide à la décision, pas un jugement) : où en est la relation commerciale.
  // Le potentiel géographique est affiché à part (potentielInfo) et n'entre pas dans ce repère.
  const CATEGORIES = {
    belle:      { label: 'Belle opportunité', color: '#2f8a3b', aide: 'Interlocuteur intéressé, qui décide ou influence la décision, et aucune pause : le dossier peut aboutir.' },
    developper: { label: 'À développer',      color: '#2f6fd8', aide: 'La relation est engagée : prochaine étape, obtenir l’intérêt et le bon décideur.' },
    decouvrir:  { label: 'À découvrir',       color: '#7d6bd6', aide: 'Emplacement repéré : trouver qui décide et prendre contact.' },
  };
  // Hors repère : Signé, Installé, Sans suite.
  function categorie(p) {
    if (!['repere', 'qualifie', 'interlocuteur', 'discussion', 'negociation', 'accord'].includes(p.statut)) return null;
    if (avancement(p).avance) return 'belle';
    return ordre(p.statut) >= 3 || contactsDe(p).length ? 'developper' : 'decouvrir';
  }
  // Progression d'un dossier : 8 jalons réels, du repérage à l'installation. Chaque fait acquis fait avancer la barre
  // (un contact trouvé, un intérêt exprimé…), sans attendre le changement d'étape.
  function progression(p) {
    const o = ordre(p.statut), pr = principal(p), cs = contactsDe(p);
    const interet = pr && ['interesse', 'tres_interesse'].includes(pr.interet);
    const steps = [
      ['Repéré', true],
      ['Décideur trouvé', !!pr || cs.length > 0 || o >= 3],
      ['Premier échange', o >= 4],
      ['Intérêt exprimé', !!interet || o >= 5],
      ['Négociation', o >= 5],
      ['Accord', o >= 6],
      ['Signé', o >= 7 && p.statut !== 'abandonne'],
      ['Installé', p.statut === 'installe'],
    ].map(([l, ok]) => ({ l, ok: p.statut === 'abandonne' ? false : ok }));
    const n = steps.filter(s => s.ok).length;
    const next = steps.find(s => !s.ok);
    return { pct: Math.round(100 * n / steps.length), n, total: steps.length, steps, next: next ? next.l : null };
  }

  // Potentiel géographique, présenté sans jugement : un potentiel non mesuré n'est jamais « faible ».
  function potentielInfo(p) {
    const f = potentiel(p);
    if (!f) return { niveau: 'inconnu', label: 'Potentiel à mesurer', total: null };
    return f.total >= seuils().potentiel_eleve ? { niveau: 'fort', label: 'Fort potentiel', total: f.total, source: f.source } : { niveau: 'moyen', label: 'Potentiel ' + f.total + '/100', total: f.total, source: f.source };
  }

  const sansAction = p => estOuvert(p) && !String(p.prochaine_action || '').trim();
  const enRetard = p => estOuvert(p) && !p.bloque && p.date_relance && p.date_relance < GA.svc.today();
  const aReexaminer = p => p.bloque && p.reexamen_le && p.reexamen_le <= GA.svc.today();
  const immobile = p => estOuvert(p) && !(p.bloque && p.reexamen_le && p.reexamen_le > GA.svc.today()) && jours(p.updated_at) >= seuils().immobile_jours;
  const plusJours = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  // Tri « le plus proche de la signature » : étape, intérêt du contact principal, potentiel.
  function rangSignature(p) {
    const pr = principal(p), pot = potentiel(p);
    const interet = pr ? ['non_exprime', 'reserve', 'interesse', 'tres_interesse'].indexOf(pr.interet) : 0;
    return ordre(p.statut) * 1000 + (p.bloque ? 0 : 200) + interet * 50 + (pot ? pot.total : 0) / 2;
  }

  return { etape, ordre, estOuvert, contactsDe, principal, manques, potentiel, potentielInfo, progression, avancement, categorie, CATEGORIES, seuils,
    sansAction, enRetard, aReexaminer, immobile, jours, plusJours, rangSignature };
})();
