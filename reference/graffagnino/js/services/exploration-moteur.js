/* Exploration d'un secteur dessiné sur la carte, exécutée sur le serveur (worker/etudes.mjs), étape par étape.
   Chaque étape est enregistrée par le worker (état de reprise, progression) ; les pistes sont écrites en base dès qu'elles
   sont trouvées. Une interruption ne fait perdre que l'étape en cours.

   Découpage : le secteur est divisé en cellules d'environ 250 m. Les cellules sont interrogées par blocs (une requête
   OpenStreetMap par bloc, avec une marge de contexte), puis les pistes trouvées sont vérifiées une à une
   (itinéraire IGN, PLU, parcelle et propriétaire).

   Mesure de la découverte (réelle, jamais liée au temps écoulé) :
   - une cellule vaut 0 tant qu'elle n'est pas interrogée, 0,5 quand elle est interrogée, 1 quand toutes ses pistes sont vérifiées
     (une cellule interrogée sans piste vaut 1) ;
   - « zone découverte » = moyenne des cellules (couverture géographique) ;
   - « richesse des informations » = part des faits vérifiés ou probables dans les pistes (distincte de la couverture). */
window.GA = window.GA || {};

GA.exploMoteur = (function () {
  const X = () => GA.exploration, M = () => GA.moteur, S = () => GA.sourcing;
  const CELLULE = 250, BLOC = 2, MARGE = 250, LOT_VERIF = 3, SIGNAUX_MAX = 800;
  const d = (a, b, c, e) => S().dist(a, b, c, e);
  const dans = (b, la, lo) => la >= b.s && la <= b.n && lo >= b.w && lo <= b.e;
  const marge = (b, m) => { const dl = m / 111320, dk = dl / Math.cos(b.s * Math.PI / 180); return { s: b.s - dl, w: b.w - dk, n: b.n + dl, e: b.e + dk }; };

  function grille(b) {
    const a = X().aireBbox(b), nx = Math.max(1, Math.min(12, Math.round(a.w / CELLULE))), ny = Math.max(1, Math.min(12, Math.round(a.h / CELLULE)));
    const dx = (b.e - b.w) / nx, dy = (b.n - b.s) / ny, cellules = [], blocs = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) cellules.push({ s: b.s + j * dy, w: b.w + i * dx, n: b.s + (j + 1) * dy, e: b.w + (i + 1) * dx, st: 0 });
    for (let bj = 0; bj < ny; bj += BLOC) for (let bi = 0; bi < nx; bi += BLOC) {
      const idx = [];
      for (let j = bj; j < Math.min(ny, bj + BLOC); j++) for (let i = bi; i < Math.min(nx, bi + BLOC); i++) idx.push(j * nx + i);
      const cs = idx.map(k => cellules[k]);
      blocs.push({ idx, bb: { s: Math.min(...cs.map(c => c.s)), w: Math.min(...cs.map(c => c.w)), n: Math.max(...cs.map(c => c.n)), e: Math.max(...cs.map(c => c.e)) } });
    }
    return { nx, ny, cellules, blocs };
  }
  const celluleDe = (t, la, lo) => {
    const b = t.bbox, i = Math.min(t.nx - 1, Math.max(0, Math.floor((lo - b.w) / (b.e - b.w) * t.nx))), j = Math.min(t.ny - 1, Math.max(0, Math.floor((la - b.s) / (b.n - b.s) * t.ny)));
    return j * t.nx + i;
  };
  // Catégorie d'un signal affiché sur la carte (les signaux restent des indices : jamais une fiche).
  function categorie(g) {
    const t = g.type || '';
    if (/^(fast_food|restaurant|cafe|bar|pub)$/.test(t)) return 'restauration';
    if (/^(supermarket|hypermarket|mall|department_store|doityourself|hardware|garden_centre|furniture)$/.test(t)) return 'grande_surface';
    if (t === 'fuel') return 'station';
    if (/^(fitness_centre|sports_centre|cinema|bowling_alley|stadium|theatre)$/.test(t)) return 'loisirs';
    return 'commerce';
  }
  const STRATEGIQUES = /^(fast_food|supermarket|hypermarket|mall|fuel|fitness_centre|cinema)$/;

  /* ---------- Une étape ---------- */
  async function pas(e) {
    const p = e.params || {};
    let t = e.etat && e.etat.phase ? e.etat : null;
    const R = await M().getReglages();
    if (!t) {
      const g = grille(p.bbox);
      t = e.etat = { v: 1, phase: 'osm', bbox: p.bbox, nx: g.nx, ny: g.ny, cellules: g.cellules, blocs: g.blocs, bi: 0,
        ctx: { gens: [], pizzas: [], arrets: [], zones: [], routes: [], giratoires: [], barrieres: [] }, vus: [], cles: [], pos: [], signaux: [], verifies: [], nPistes: 0,
        sources: { osm: { blocs_ok: 0, blocs_indispo: [] } }, journal: [] };
      const [gf, pk] = await Promise.all([M().loadOpt('data/gares.json'), M().loadOpt('data/parkings.json')]);
      t.locaux = { gares: ((gf && gf.gares) || []).filter(([, a, o]) => dans(t.bbox, a, o)).map(([nom, lat, lon, freq]) => ({ nom, lat, lon, freq })),
        parkings: ((pk && pk.parkings) || []).filter(([a, o]) => dans(t.bbox, a, o)).map(([lat, lon, cap, nom]) => ({ lat, lon, cap, nom })) };
      return { etape: `Secteur découpé en ${g.cellules.length} cellules à découvrir` };
    }
    if (t.phase === 'osm') {
      // Un bloc resté sans réponse d'OpenStreetMap est réessayé une fois, à la fin.
      const ib = t.reessai ? t.file[0] : t.bi, bloc = t.blocs[ib];
      let els = null;
      try { els = await M().overpass(X().requete(0, 0, marge(bloc.bb, MARGE))); t.sources.osm.blocs_ok++; }
      catch (err) { t.sources.osm.blocs_indispo.push(ib); if (t.reessai) t.journal.push(`Bloc ${ib + 1} : OpenStreetMap indisponible après un nouvel essai (${String(err.message || err).slice(0, 80)})`); }
      let nouvelles = [];
      if (els) {
        // Contexte (commerces, concurrence, routes, arrêts) : cumulé et dédoublonné, conservé pour la reprise.
        const vus = new Set(t.vus);
        const frais = els.filter(x => !vus.has(x.type[0] + x.id));
        frais.forEach(x => vus.add(x.type[0] + x.id)); t.vus = [...vus];
        // Contexte : seulement les objets nouveaux. Pistes : tous les objets du bloc (une place vue dans la marge du bloc
        // précédent n'y a pas été retenue, car elle était hors de ce bloc) ; les doublons sont écartés par leur clé.
        const c = X().construire(null, frais, { gares: [], parkings: [] }).ctx;
        const b = X().construire(null, els, { gares: [], parkings: [] });
        t.ctx.gens.push(...c.gens.map(g => ({ lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6), nom: g.nom, type: g.type, oh: g.oh, nomme: g.nomme })));
        t.ctx.pizzas.push(...c.pizzas); t.ctx.arrets.push(...c.arrets); t.ctx.zones.push(...c.zones);
        (t.ctx.giratoires = t.ctx.giratoires || []).push(...c.giratoires); (t.ctx.barrieres = t.ctx.barrieres || []).push(...c.barrieres);
        t.ctx.routes.push(...c.routes.map(r => ({ classe: r.classe, ref: r.ref, nom: r.nom, geom: r.geom.filter((_, k, a) => k % Math.max(1, Math.ceil(a.length / 25)) === 0 || k === a.length - 1).map(q => ({ lat: +q.lat.toFixed(6), lon: +q.lon.toFixed(6) })) })));
        // Signaux visibles sur la carte (dans le secteur seulement).
        for (const g of c.gens) if (dans(t.bbox, g.lat, g.lon) && t.signaux.length < SIGNAUX_MAX) t.signaux.push([+g.lat.toFixed(5), +g.lon.toFixed(5), categorie(g), g.nomme === false ? '' : g.nom, STRATEGIQUES.test(g.type) ? 1 : 0]);
        for (const z of c.pizzas) if (dans(t.bbox, z.lat, z.lon) && t.signaux.length < SIGNAUX_MAX) t.signaux.push([+z.lat.toFixed(5), +z.lon.toFixed(5), 'concurrence', z.nom, 0]);
        for (const z of c.zones) if (dans(t.bbox, z.lat, z.lon)) t.signaux.push([+z.lat.toFixed(5), +z.lon.toFixed(5), 'zone_activite', z.nom, z.nom ? 1 : 0]);
        // Pistes du bloc : dans le secteur, pas déjà trouvées (une même place peut déborder sur deux blocs).
        const cles = new Set(t.cles);
        const proche = q => t.pos.some(([la, lo, n]) => n === q.nature && d(la, lo, q.lat, q.lon) < (q.nature === 'parking' ? 50 : 30));
        nouvelles = b.pistes.filter(q => dans(bloc.bb, q.lat, q.lon) && dans(t.bbox, q.lat, q.lon) && !cles.has(q.cle) && !proche(q));
        // Gares et grands parkings officiels (fichiers locaux) du bloc.
        const L0 = t.locaux || { gares: [], parkings: [] };
        const loc = { gares: (L0.gares || []).filter(x => dans(bloc.bb, x.lat, x.lon)), parkings: (L0.parkings || []).filter(x => dans(bloc.bb, x.lat, x.lon)) };
        if (loc.gares.length || loc.parkings.length) {
          const l = X().construire(null, [], loc).pistes.filter(q => !cles.has(q.cle) && !proche(q));
          for (const q of l) { const o = nouvelles.find(n => n.nature === 'parking' && q.nature === 'parking' && d(n.lat, n.lon, q.lat, q.lon) < 60); if (o) { o.bnls = q.bnls; o.posCert = 'verifie'; } else nouvelles.push(q); }
        }
        const tmja = await M().loadOpt('data/tmja.json');
        let carreaux = null;
        try { const cc = await M().loadOpt('data/carreaux/95.json'); if (cc && cc.carreaux.some(x => dans(marge(t.bbox, 1000), x[0], x[1]))) carreaux = cc.carreaux; } catch (err) {}
        const lab = X().laboRef(R), laboDe = X().laboPour(lab, R);
        nouvelles.forEach(q => { X().enrichirLocal(q, t.ctx, tmja, carreaux, laboDe(q)); q.dims = X().dimensions(q, laboDe(q)); q.verifs = X().verifications(q); });
        if (nouvelles.length) { await X().enregistrerLieux(nouvelles); await X().sauver(nouvelles, e.id); }
        nouvelles.forEach(q => { t.cles.push(q.cle); t.pos.push([+q.lat.toFixed(5), +q.lon.toFixed(5), q.nature]); });
        t.nPistes += nouvelles.length;
      }
      // Les cellules du bloc sont découvertes (0,5) ; sans piste, elles sont entièrement découvertes (1).
      const avecPiste = new Set(t.pos.map(([la, lo]) => celluleDe(t, la, lo)));
      bloc.idx.forEach(k => { t.cellules[k].st = els ? (avecPiste.has(k) ? 1 : 2) : 0; t.cellules[k].indispo = !els; });
      if (t.reessai) t.file.shift(); else t.bi++;
      if (!t.reessai && t.bi >= t.blocs.length && t.sources.osm.blocs_indispo.length) { t.reessai = true; t.file = t.sources.osm.blocs_indispo.slice(); t.sources.osm.blocs_indispo = []; }
      else if (t.bi >= t.blocs.length && (!t.reessai || !t.file.length)) { t.phase = 'verif'; t.ordre = null; }
      return { etape: t.reessai ? `Nouvel essai des blocs restés sans réponse (${t.file.length} restant${t.file.length > 1 ? 's' : ''})` : `Exploration du secteur : bloc ${t.bi} sur ${t.blocs.length}${nouvelles.length ? ' · ' + nouvelles.length + ' nouvelle(s) piste(s)' : ''}` };
    }
    if (t.phase === 'verif') {
      const pistes = await X().charger(e);
      if (!t.ordre) t.ordre = pistes.slice().sort((a, b) => b.dims.potentiel.note - a.dims.potentiel.note).map(q => q.id);
      const faits = new Set(t.verifies);
      const lot = t.ordre.filter(id => !faits.has(id)).slice(0, LOT_VERIF).map(id => pistes.find(q => q.id === id)).filter(Boolean);
      const lab = X().laboRef(R), laboDe = X().laboPour(lab, R);
      for (const q of lot) {
        await X().verifier(q, R);
        q.dims = X().dimensions(q, laboDe(q)); q.verifs = X().verifications(q);
        await X().sauver([q], e.id);
        t.verifies.push(q.id);
      }
      majCellules(t, pistes);
      if (t.verifies.length >= t.ordre.length) t.phase = 'fin';
      return { etape: `Vérifications : ${Math.min(t.verifies.length, t.ordre.length)} piste(s) sur ${t.ordre.length}${lot[0] ? ' · ' + lot[0].nom : ''}` };
    }
    if (t.phase === 'fin') {
      const pistes = await X().charger(e);
      majCellules(t, pistes);
      const par = {}; pistes.forEach(q => { par[q.nature] = (par[q.nature] || 0) + 1; });
      const prog = progression(e, '');
      const synthese = { nb: pistes.length, analyses: t.verifies.length, decouverte: prog.decouverte, richesse: prog.richesse, par_nature: par,
        signaux: t.signaux.length, livrables: pistes.filter(q => q.dims.logistique.niveau !== 'faible').length, sources: t.sources, avertissements: t.journal, exploration: 'terminee' };
      t.phase = 'terminee'; t.synthese = synthese;
      return { etape: 'Secteur entièrement découvert', fini: true, synthese };
    }
    return { etape: 'Terminée', fini: true, synthese: t.synthese || {} };
  }
  function majCellules(t, pistes) {
    const faits = new Set(t.verifies), parCellule = {};
    pistes.forEach(q => { const k = celluleDe(t, q.lat, q.lon); (parCellule[k] = parCellule[k] || []).push(q); });
    t.cellules.forEach((c, k) => { if (c.st === 1 && (parCellule[k] || []).every(q => faits.has(q.id))) c.st = 2; });
    // Richesse : faits vérifiés ou probables (calculée ici pour la synthèse et la progression).
    let ok = 0, tot = 0; pistes.forEach(q => (q.faits || []).forEach(f => { tot++; if (f.cert === 'verifie' || f.cert === 'probable') ok++; }));
    t.richesse = tot ? Math.round(100 * ok / tot) : 0;
  }

  /* ---------- Progression réelle ---------- */
  function progression(e, etape) {
    const t = e.etat || {}, cs = t.cellules || [];
    const val = c => c.st === 2 ? 1 : c.st === 1 ? 0.5 : 0;
    const decouverte = cs.length ? Math.round(100 * cs.reduce((s, c) => s + val(c), 0) / cs.length) : 0;
    const fini = t.phase === 'terminee';
    // Une cellule que la source n'a pas pu interroger reste non découverte, même quand l'étude est terminée.
    return { pct: fini ? 100 : Math.min(99, decouverte), decouverte: fini ? decouverte : Math.min(99, decouverte), richesse: t.richesse || 0, etape: etape || (fini ? 'Secteur entièrement découvert' : ''),
      zones_total: cs.length, zones_faites: cs.filter(c => c.st >= 1).length, zones_indisponibles: cs.filter(c => c.indispo).length,
      detectes: t.nPistes || 0, traites: (t.verifies || []).length, analyses_faites: (t.verifies || []).length, analyses_total: (t.ordre || []).length, unite: 'cellules' };
  }

  return { pas, progression, grille, CELLULE };
})();
