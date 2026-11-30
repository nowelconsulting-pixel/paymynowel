/* Moteur d'exécution d'une étude d'implantation, par étapes reprenables — utilisé par le worker serveur (worker/etudes.mjs).
   Chaque appel à pas() fait UNE étape courte, puis l'appelant enregistre l'état (etudes.etat) et la progression : une
   interruption à n'importe quel moment reprend à l'étape suivante, sans perdre ni dupliquer les résultats (écritures par
   clés uniques : lieux.cle, etude_lieux (etude_id, lieu_id)).
   Étapes : découpage du territoire en zones → OpenStreetMap zone par zone (une zone indisponible n'arrête pas l'étude)
   → sources officielles (carburants, gares, parkings) → fusion des doublons et enregistrement → pré-score par lots
   → analyse complète des meilleurs emplacements livrables → synthèse. */
window.GA = window.GA || {};

GA.etudeMoteur = (function () {
  const S = () => GA.sourcing, M = () => GA.moteur;
  const TUILE = 5000;          // côté d'une zone d'analyse (m)
  const LOT = 50;              // emplacements pré-scorés par étape
  const PAR_OSM = 3, PAR_ANALYSE = 4;   // requêtes simultanées (limites des services publics respectées)
  const POIDS = { osm: 40, officiel: 5, fusion: 5, prescore: 25, analyse: 25 };
  const VIE = '^(restaurant|fast_food|cafe|bar|pharmacy|bank|post_office|doctors|school|college)$';

  // Zones carrées de 5 km qui touchent le cercle d'étude.
  function tuiles(c, rayon) {
    const dLat = TUILE / 111320, dLon = TUILE / (111320 * Math.cos(c.lat * Math.PI / 180));
    const n = Math.ceil(rayon / TUILE), out = [];
    for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
      const s = c.lat + i * dLat, w = c.lon + j * dLon, b = { s, w, n: s + dLat, e: w + dLon };
      const pl = Math.min(Math.max(c.lat, b.s), b.n), po = Math.min(Math.max(c.lon, b.w), b.e);   // point le plus proche du centre
      if (S().dist(c.lat, c.lon, pl, po) <= rayon) out.push(b);
    }
    return out;
  }
  const bb = (b, m) => { const dLat = m / 111320, dLon = m / (111320 * Math.cos(b.s * Math.PI / 180)); return `${(b.s - dLat).toFixed(5)},${(b.w - dLon).toFixed(5)},${(b.n + dLat).toFixed(5)},${(b.e + dLon).toFixed(5)}`; };

  async function zoneOsm(etat, b, typos) {
    const box = bb(b, 0), pz = bb(b, 1000), vb = bb(b, 500);
    const sel = typos.flatMap(k => (S().OSM[k] || []).map(f => `${f}(${box});`)).join('');
    const q = `[out:json][timeout:120];(${sel}nwr["cuisine"~"pizza"](${pz});nwr["vending"~"pizza"](${pz}););out tags center;(node["shop"](${vb});node["amenity"~"${VIE}"](${vb}););out skel;`;
    const els = await M().overpass(q);
    let n = 0;
    for (const e of els) {
      const t = e.tags, lat = e.lat != null ? e.lat : e.center && e.center.lat, lon = e.lon != null ? e.lon : e.center && e.center.lon;
      if (lat == null) continue;
      if (!t) { etat.vie[e.type[0] + e.id] = [+lat.toFixed(5), +lon.toFixed(5)]; continue; }
      if (/pizza/.test(t.cuisine || '') || /pizza/.test(t.vending || '')) { etat.pizzas[e.type[0] + e.id] = { lat, lon, nom: t.name || 'Pizza', distributeur: !!t.vending }; if (!S().typoDe(t)) continue; }
      const typo = S().typoDe(t); if (!typo || !typos.includes(typo)) continue;
      if (typo === 'parking' && t.access && /private|customers|no/.test(t.access) && !t.park_ride) continue;
      const cap = +t.capacity || null;
      if (typo === 'parking' && cap != null && cap < 40) continue;
      const nom = S().nomOsm(t, typo), cle = 'osm:' + e.type[0] + e.id;
      if (!etat.brut[cle]) n++;
      etat.brut[cle] = { cle, nom: nom || (GA.TYPOLOGIES.find(x => x.key === typo) || {}).label, typologie: typo, lat, lon, adresse: S().adresseOsm(t), commune: t['addr:city'] || '', preuve: nom ? 'B' : 'C',
        sources: [{ src: 'OpenStreetMap', id: e.type + '/' + e.id }],
        infos: { osm: { shop: t.shop, brand: t.brand, capacity: cap, parking: t.parking, park_ride: t.park_ride, opening_hours: t.opening_hours, leisure: t.leisure, amenity: t.amenity, tourism: t.tourism, stars: t.stars, operator: t.operator } } };
    }
    return n;
  }

  // Écrit les lignes d'étude (évaluation complète quand le pré-score est connu, sinon les données du lieu seules).
  async function ecrire(e, ls, precedentes) {
    for (let i = 0; i < ls.length; i += 200) await GA.repo.upserter('etude_lieux', ls.slice(i, i + 200).map(l => ({ etude_id: e.id, lieu_id: l.id,
      prescore: l.ev && l.ev.pre ? l.ev.pre.total : null, raison: l.ev && l.ev.pre ? S().raison(l, l.ev) : '',
      evaluation: { lieu: { nom: l.nom, typologie: l.typologie, lat: l.lat, lon: l.lon, adresse: l.adresse, commune: l.commune, preuve: l.preuve, sources: l.sources, infos: l.infos },
        pre: l.ev && l.ev.pre || null, analyse: l.ev && l.ev.analyse || null, dims: l.ev && l.ev.pre ? S().dimensions(l, l.ev) : { logistique: S().logistique(l) },
        nouveau: precedentes ? precedentes.size > 0 && !precedentes.has(l.id) : false } })), 'etude_id,lieu_id');
  }

  async function contexteCarreaux(etat) {
    const carreaux = [], couverts = [];
    for (const d of etat.deps || []) { if (!M().DEPS_CARREAUX.includes(d)) continue; const x = await M().loadOpt(`data/carreaux/${d}.json`); if (x) { carreaux.push(...x.carreaux); couverts.push(d); } }
    return { carreaux, couverts, vie: Object.values(etat.vie || {}) };
  }

  /* ---------- Une étape ---------- */
  async function pas(e) {
    if (e.params && e.params.type === 'exploration' && GA.exploMoteur) return GA.exploMoteur.pas(e);   // secteur dessiné sur la carte
    const p = e.params || {}, c = p.centre, rayon = Math.round((p.rayon_km || 10) * 1000), typos = p.typologies || [];
    let etat = e.etat && e.etat.phase ? e.etat : null;
    if (!etat) {
      etat = e.etat = { v: 1, phase: 'osm', tuiles: tuiles(c, rayon), ti: 0, brut: {}, pizzas: {}, vie: {}, sources: { osm: { zones_ok: 0, zones_indispo: [], trouves: 0 } }, journal: [] };
      return { etape: 'Découpage du territoire en ' + etat.tuiles.length + ' zones' };
    }
    await M().getReglages();
    if (etat.phase === 'osm') {
      // Plusieurs zones interrogées en même temps ; une zone indisponible est réessayée une fois à la fin.
      const o = etat.sources.osm;
      if (!etat.file) etat.file = etat.tuiles.map((_, i) => i).slice(etat.ti);
      const lot = etat.file.splice(0, PAR_OSM);
      const res = await Promise.allSettled(lot.map(i => zoneOsm(etat, etat.tuiles[i], typos)));
      res.forEach((r, k) => {
        const i = lot[k];
        if (r.status === 'fulfilled') { o.zones_ok++; o.trouves += r.value; o.zones_indispo = o.zones_indispo.filter(x => x !== i); }
        else { if (!o.zones_indispo.includes(i)) o.zones_indispo.push(i); if (etat.reessai) etat.journal.push(`Zone ${i + 1} : OpenStreetMap indisponible (${String(r.reason && r.reason.message || r.reason).slice(0, 80)})`); }
      });
      if (!etat.reessai) etat.ti += lot.length;
      if (!etat.file.length) {
        if (o.zones_indispo.length && !etat.reessai) { etat.reessai = true; etat.file = [...o.zones_indispo]; }
        else etat.phase = 'officiel';
      }
      return { etape: etat.reessai ? 'Nouvel essai des zones momentanément indisponibles' : 'Recherche des emplacements, zone ' + etat.ti + ' sur ' + etat.tuiles.length };
    }
    if (etat.phase === 'officiel') {
      if (typos.includes('station')) {
        try { const l = await S().detecterCarburants(c, rayon); l.forEach(x => { etat.brut[x.cle] = x; }); etat.sources.carburants = { ok: true, trouves: l.length }; }
        catch (err) { etat.sources.carburants = { ok: false, erreur: String(err.message || err).slice(0, 120) }; etat.journal.push('Prix des carburants indisponible'); }
      }
      try { const l = await S().detecterLocaux(c, rayon, typos); l.forEach(x => { etat.brut[x.cle] = x; }); etat.sources.locales = { ok: true, trouves: l.length }; }
      catch (err) { etat.sources.locales = { ok: false, erreur: String(err.message || err).slice(0, 120) }; }
      etat.phase = 'fusion';
      return { etape: 'Sources officielles : stations-service, gares, parkings' };
    }
    if (etat.phase === 'fusion') {
      const lieux = S().fusionner(Object.values(etat.brut)).filter(l => S().dist(c.lat, c.lon, l.lat, l.lon) <= rayon);
      const saved = [];
      for (let i = 0; i < lieux.length; i += 200) {
        saved.push(...await GA.repo.upserter('lieux', lieux.slice(i, i + 200).map(l => ({ cle: l.cle, nom: String(l.nom || '').slice(0, 200), typologie: l.typologie, lat: l.lat, lon: l.lon,
          adresse: l.adresse || '', commune: l.commune || '', niveau_preuve: l.preuve, sources: l.sources, infos: l.infos, updated_at: new Date().toISOString() })), 'cle'));
      }
      const id = Object.fromEntries(saved.map(r => [r.cle, r.id]));
      etat.lieux = lieux.filter(l => id[l.cle]).map(l => Object.assign(l, { id: id[l.cle] }));
      await ecrire(e, etat.lieux, null);
      etat.brut = {};   // fusionné et enregistré : inutile de le garder
      // Départements couverts (population INSEE).
      const deps = new Set();
      for (const [a, o] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const la = c.lat + a * rayon / 111000, lo = c.lon + o * rayon / (111000 * Math.cos(c.lat * Math.PI / 180));
        try { const r = await M().getJson(`https://geo.api.gouv.fr/communes?lat=${la}&lon=${lo}&fields=codeDepartement`, 3); if (r[0]) deps.add(r[0].codeDepartement); } catch (err) { /* point en mer ou service lent */ }
      }
      etat.deps = [...deps]; etat.pi = 0; etat.phase = 'prescore';
      return { etape: etat.lieux.length + ' emplacements enregistrés après suppression des doublons' };
    }
    if (etat.phase === 'prescore') {
      GA.etudeMoteur._ctx = GA.etudeMoteur._ctx && GA.etudeMoteur._ctx.id === e.id ? GA.etudeMoteur._ctx : { id: e.id, v: await contexteCarreaux(etat) };
      const ctx = GA.etudeMoteur._ctx.v, pizzas = Object.values(etat.pizzas || {});
      if (!etat.precedentes) etat.precedentes = [...await S().anterieures(e.id, c, rayon)];
      const prec = new Set(etat.precedentes);
      const lot = etat.lieux.slice(etat.pi, etat.pi + LOT);
      lot.forEach(l => { l.ev = { pre: S().prescore(l, ctx, pizzas) }; });
      await ecrire(e, lot, prec);
      etat.pi += lot.length;
      if (etat.pi >= etat.lieux.length) {
        etat.top = etat.lieux.filter(l => S().logistique(l).niveau !== 'hors').sort((a, b) => b.ev.pre.total - a.ev.pre.total).slice(0, p.profondeur || 0).map(l => l.id);
        etat.ai = 0; etat.analyses_ok = 0; etat.phase = etat.top.length ? 'analyse' : 'fin';
      }
      return { etape: 'Pré-score des emplacements : ' + Math.min(etat.pi, etat.lieux.length) + ' sur ' + etat.lieux.length };
    }
    if (etat.phase === 'analyse') {
      // Plusieurs analyses complètes en même temps (chacune est enregistrée dès qu'elle est finie).
      const lot = etat.top.slice(etat.ai, etat.ai + PAR_ANALYSE).map(id => etat.lieux.find(x => x.id === id)).filter(Boolean);
      await Promise.all(lot.map(async l => {
        try {
          const a = await M().analyser(l.lat, l.lon, () => {});
          l.ev.analyse = a;
          if (!l.adresse || !l.commune) { try { const r = await M().getJson(`${S().REVERSE}?limit=1&lat=${l.lat}&lon=${l.lon}`, 2); const q = r.features && r.features[0] && r.features[0].properties; if (q) { l.adresse = l.adresse || q.name || ''; l.commune = l.commune || q.city || ''; } } catch (err) {} }
          await ecrire(e, [l], new Set(etat.precedentes || []));
          l.ev.analyse = { labo: a.labo, conforme: a.conforme };   // enregistrée : on n'en garde que la distance dans l'état
          etat.analyses_ok++;
        } catch (err) { if (l.ev) delete l.ev.analyse; etat.journal.push(`Analyse complète impossible pour ${l.nom} (${String(err.message || err).slice(0, 80)})`); }
      }));
      etat.ai += Math.max(1, lot.length);
      if (etat.ai >= etat.top.length) etat.phase = 'fin';
      return { etape: 'Analyse complète : ' + Math.min(etat.ai, etat.top.length) + ' sur ' + etat.top.length + (lot.length ? ' · ' + lot.map(l => l.nom).join(', ') : '') };
    }
    if (etat.phase === 'fin') {
      const L = etat.lieux || [], prec = new Set(etat.precedentes || []);
      const synthese = { nb: L.length, analyses: etat.analyses_ok || 0, par_typo: {}, livrables: L.filter(l => S().logistique(l, l.ev && l.ev.analyse).niveau === 'ok').length,
        nouveaux: prec.size ? L.filter(l => !prec.has(l.id)).length : null, pizzas: Object.keys(etat.pizzas || {}).length, sources: etat.sources,
        population: (etat.deps || []).filter(d => M().DEPS_CARREAUX.includes(d)).length ? 'carreaux ' + etat.deps.filter(d => M().DEPS_CARREAUX.includes(d)).join(', ') : 'non disponible',
        avertissements: etat.journal || [] };
      L.forEach(l => { synthese.par_typo[l.typologie] = (synthese.par_typo[l.typologie] || 0) + 1; });
      etat.phase = 'terminee'; etat.synthese = synthese;
      return { etape: 'Synthèse de l’étude', fini: true, synthese };
    }
    return { etape: 'Terminée', fini: true, synthese: etat.synthese || {} };
  }

  // Progression réelle : part des étapes effectivement terminées, pondérée par leur durée habituelle.
  function progression(e, etape) {
    if (e.params && e.params.type === 'exploration' && GA.exploMoteur) return GA.exploMoteur.progression(e, etape);
    const t = e.etat || {}, p = e.params || {}, ph = t.phase;
    const nz = (t.tuiles || []).length, nl = (t.lieux || []).length, na = (t.top || []).length;
    const ordre = ['osm', 'officiel', 'fusion', 'prescore', 'analyse', 'fin', 'terminee'];
    const k = ordre.indexOf(ph);
    const poids = Object.assign({}, POIDS); if (!(p.profondeur > 0)) { poids.prescore += poids.analyse; poids.analyse = 0; }
    let fait = 0;
    if (k > 0 || ph === 'osm') fait += poids.osm * (k > 0 ? 1 : (nz ? (t.ti || 0) / nz : 0));
    if (k > 1) fait += poids.officiel;
    if (k > 2) fait += poids.fusion;
    if (k > 3) fait += poids.prescore; else if (ph === 'prescore' && nl) fait += poids.prescore * (t.pi || 0) / nl;
    if (k > 4) fait += poids.analyse; else if (ph === 'analyse' && na) fait += poids.analyse * (t.ai || 0) / na;
    const total = Object.values(poids).reduce((a, b) => a + b, 0);
    return {
      pct: ph === 'terminee' ? 100 : Math.min(99, Math.floor(100 * fait / total)), etape: etape || '',
      zones_total: nz, zones_faites: Math.min(t.ti || 0, nz), zones_indisponibles: ((t.sources && t.sources.osm && t.sources.osm.zones_indispo) || []).length,
      detectes: nl || Object.keys(t.brut || {}).length, traites: ph === 'prescore' ? (t.pi || 0) : k > 3 ? nl : 0,
      analyses_faites: t.ai || 0, analyses_total: na,
    };
  }

  return { pas, progression, tuiles };
})();
