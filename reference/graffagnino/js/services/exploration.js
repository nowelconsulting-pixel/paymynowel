/* Exploration d'implantation : depuis une zone, repérer les micro-emplacements physiques où poser un distributeur.
   Réutilise les sources et briques existantes (OpenStreetMap via moteur.overpass, fichiers locaux, prix des carburants,
   itinéraire IGN, PLU du Géoportail de l'urbanisme, cadastre + DGFiP personnes morales, identification des acteurs).

   Principes :
   - lecture progressive : fichiers locaux tout de suite, OpenStreetMap ensuite (une seule requête par exploration),
     puis vérifications une à une (route, PLU, parcelle), chacune enregistrée dès qu'elle est obtenue ;
   - aucune note globale : six dimensions séparées, chacune avec son niveau de certitude ;
   - chaque fait est marqué vérifié, probable, estimé ou inconnu, avec sa source ; jamais de disponibilité foncière,
     d'autorisation ou de conformité au PLU présentée comme acquise ;
   - stockage dans les tables existantes (etudes, lieux, etude_lieux) : aucune migration ; rien n'entre dans le CRM
     sans décision de l'utilisateur. */
window.GA = window.GA || {};

GA.exploration = (function () {
  const VERSION = 'explo-1';
  const RAYON = 700;                 // m autour du centre de la zone
  const SECTEUR_MAX_M2 = 4e6;        // 4 km² au plus pour un secteur dessiné sur la carte
  const VALIDITE_J = 30;             // une exploration plus récente est réutilisée telle quelle
  const M = () => GA.moteur, S = () => GA.sourcing;
  const APICARTO = 'https://apicarto.ign.fr/api/cadastre/parcelle';
  const GPU = 'https://apicarto.ign.fr/api/gpu/zone-urba';
  const d = (a, b, c, e) => S().dist(a, b, c, e);
  const fr = n => Math.round(n).toLocaleString('fr-FR');

  /* ---------- Faits et certitude ---------- */
  const CERT = { verifie: 'Vérifié', probable: 'Probable', estime: 'Estimé', inconnu: 'Inconnu' };
  const fait = (k, lab, val, cert, src) => ({ k, lab, val, cert, src: src || '' });

  /* ---------- Natures de micro-emplacements ---------- */
  const NATURES = {
    parking: { lab: 'Parking', typo: 'parking' },
    abords: { lab: 'Abords d’enseigne', typo: 'commercial' },
    station: { lab: 'Abords de station-service', typo: 'station' },
    recharge: { lab: 'Bornes de recharge', typo: 'autre', tester: true },
    lavage: { lab: 'Station de lavage', typo: 'autre', tester: true },
    giratoire: { lab: 'Giratoire d’accès', typo: 'autre', tester: true },
    gare: { lab: 'Gare', typo: 'gare' },
  };
  const ANCRES = /^(supermarket|hypermarket|doityourself|hardware|garden_centre|mall|department_store|furniture|sports)$/;
  const GENERATEURS = /^(fast_food|restaurant|cafe|bar|pub|pharmacy|cinema|bank|post_office|fuel|theatre)$/;

  // Zone : cercle autour d'un point, ou rectangle {s,w,n,e} (secteur dessiné sur la carte, marge de contexte comprise).
  function requete(lat, lon, bb) {
    const a = bb ? `(${bb.s.toFixed(6)},${bb.w.toFixed(6)},${bb.n.toFixed(6)},${bb.e.toFixed(6)})` : `(around:${RAYON},${lat},${lon})`;
    return `[out:json][timeout:90];(
nwr["amenity"~"^(fuel|charging_station|car_wash|fast_food|restaurant|cafe|bar|pub|pharmacy|cinema|bank|post_office|vending_machine|theatre)$"]${a};
nwr["shop"]${a};
nwr["leisure"~"^(fitness_centre|sports_centre|bowling_alley|stadium)$"]${a};
nwr["landuse"~"^(retail|commercial|industrial)$"]${a};
node["highway"="bus_stop"]${a};
node["amenity"="parking_entrance"]${a};
node["barrier"="height_restrictor"]${a};
nwr["cuisine"~"pizza"]${bb ? pz(bb) : `(around:1200,${lat},${lon})`};
nwr["vending"~"pizza"]${bb ? pz(bb) : `(around:1200,${lat},${lon})`};
);out tags center;
(nwr["amenity"="parking"]${a};way["junction"="roundabout"]${a};way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"]${a};);out tags geom;`;
  }
  const pz = bb => { const m = 1000 / 111320, k = m / Math.cos(bb.s * Math.PI / 180); return `(${(bb.s - m).toFixed(6)},${(bb.w - k).toFixed(6)},${(bb.n + m).toFixed(6)},${(bb.e + k).toFixed(6)})`; };
  const centre = e => e.center ? [e.center.lat, e.center.lon] : e.lat != null ? [e.lat, e.lon]
    : e.geometry && e.geometry.length ? [e.geometry.reduce((s, p) => s + p.lat, 0) / e.geometry.length, e.geometry.reduce((s, p) => s + p.lon, 0) / e.geometry.length] : null;
  const nomDe = t => t.name || t.brand || t.operator || '';

  /* ---------- Construction des pistes à partir d'OpenStreetMap et des fichiers locaux ---------- */
  function construire(zone, els, locaux) {
    const ctx = { gens: [], pizzas: [], routes: [], arrets: [], zones: [], giratoires: [], barrieres: [] };
    const pistes = [];
    for (const e of els) {
      const t = e.tags || {}, c = centre(e); if (!c) continue;
      const [la, lo] = c;
      if (/pizza/.test(t.cuisine || '') || /pizza/.test(t.vending || '')) { ctx.pizzas.push({ lat: la, lon: lo, nom: nomDe(t) || 'Pizza', distributeur: !!t.vending }); continue; }
      if (t.highway === 'bus_stop') { ctx.arrets.push({ lat: la, lon: lo }); continue; }
      if (t.barrier === 'height_restrictor') { ctx.barrieres.push({ lat: la, lon: lo, h: t.maxheight || '' }); continue; }
      if (t.landuse) { ctx.zones.push({ lat: la, lon: lo, nom: t.name || '', type: t.landuse }); continue; }
      if (t.highway && e.geometry && !t.junction) { ctx.routes.push({ classe: t.highway, ref: t.ref || '', nom: t.name || '', geom: e.geometry }); continue; }
      const cle = 'osm:' + e.type[0] + e.id, base = { cle, lat: la, lon: lo, osm: e.type + '/' + e.id, tags: t };
      if (t.amenity === 'parking') {
        const aire = e.geometry && e.type === 'way' ? M().aire(e.geometry) : 0;
        // Contour simplifié : distances au bord (pas au centre), parcelles traversées.
        const geom = e.geometry && e.type === 'way' ? e.geometry.filter((_, k, a) => k % Math.max(1, Math.ceil(a.length / 16)) === 0).map(q => [+q.lat.toFixed(6), +q.lon.toFixed(6)]) : null;
        pistes.push(Object.assign(base, { nature: 'parking', aire, geom, nomOsm: t.name || '', posCert: 'probable' }));
      } else if (t.junction === 'roundabout') {
        ctx.giratoires.push({ lat: la, lon: lo });
      } else if (t.amenity === 'fuel') {
        pistes.push(Object.assign(base, { nature: 'station', nomOsm: nomDe(t), posCert: 'probable' }));
        ctx.gens.push({ lat: la, lon: lo, nom: nomDe(t) || 'Station-service', type: 'fuel', oh: t.opening_hours || '' });
      } else if (t.amenity === 'charging_station') {
        pistes.push(Object.assign(base, { nature: 'recharge', nomOsm: nomDe(t), posCert: 'probable' }));
      } else if (t.amenity === 'car_wash') {
        pistes.push(Object.assign(base, { nature: 'lavage', nomOsm: nomDe(t), posCert: 'probable' }));
      } else if (t.amenity === 'vending_machine') {
        ctx.gens.push({ lat: la, lon: lo, nom: 'Distributeur automatique' + (t.vending ? ' (' + t.vending + ')' : ''), type: 'vending', oh: '' });
      } else {
        const type = t.shop || t.amenity || t.leisure || '';
        const nom = nomDe(t);
        ctx.gens.push({ lat: la, lon: lo, nom: nom || type, type, oh: t.opening_hours || '', nomme: !!nom });
        if (nom && (ANCRES.test(t.shop || '') || /^(fast_food|cinema)$/.test(t.amenity || '') || /^(fitness_centre|sports_centre|bowling_alley)$/.test(t.leisure || '')))
          pistes.push(Object.assign(base, { cle: 'explo:abords:' + e.type[0] + e.id, nature: 'abords', nomOsm: nom, ancre: type, posCert: 'estime' }));
      }
    }
    for (const g of locaux.gares) pistes.push({ cle: 'sncf:' + g.nom, lat: g.lat, lon: g.lon, nature: 'gare', nomOsm: 'Gare de ' + g.nom, tags: {}, posCert: 'verifie', freq: g.freq });
    for (const p of locaux.parkings) {
      const x = pistes.find(q => q.nature === 'parking' && d(q.lat, q.lon, p.lat, p.lon) < 60);
      if (x) { x.bnls = p; x.posCert = 'verifie'; continue; }
      pistes.push({ cle: 'bnls:' + p.lat.toFixed(5) + ',' + p.lon.toFixed(5), lat: p.lat, lon: p.lon, nature: 'parking', nomOsm: p.nom ? 'Parking ' + p.nom : '', tags: {}, bnls: p, posCert: 'verifie' });
    }
    // Les petits parkings voisins forment souvent un même espace : on garde le plus grand de chaque groupe de 50 m.
    const gardes = [];
    pistes.sort((a, b) => (b.aire || 0) - (a.aire || 0));
    for (const p of pistes) {
      if (p.nature === 'parking' && !p.bnls && p.aire && p.aire < 250) continue;
      if (gardes.some(q => q.nature === p.nature && d(q.lat, q.lon, p.lat, p.lon) < (p.nature === 'parking' ? 50 : 30))) continue;
      gardes.push(p);
    }
    return { pistes: gardes, ctx };
  }

  /* ---------- Faits calculés localement ---------- */
  function distRoute(lat, lon, r) {
    let best = Infinity;
    for (let i = 1; i < r.geom.length; i++) best = Math.min(best, M().segDist(lat, lon, r.geom[i - 1].lat, r.geom[i - 1].lon, r.geom[i].lat, r.geom[i].lon));
    return best;
  }
  function distBord(p, la, lo) {
    if (!p.geom || p.geom.length < 3) return d(p.lat, p.lon, la, lo);
    let m = Infinity;
    for (let i = 0; i < p.geom.length; i++) { const a = p.geom[i], b = p.geom[(i + 1) % p.geom.length]; m = Math.min(m, M().segDist(la, lo, a[0], a[1], b[0], b[1])); }
    return m;
  }
  function enrichirLocal(p, ctx, tmja, carreaux, labo) {
    const t = p.tags || {}, F = [];
    const nature = NATURES[p.nature];
    const proches = ctx.gens.filter(g => d(p.lat, p.lon, g.lat, g.lon) <= 200);
    const nommes = proches.filter(g => g.nomme !== false && g.type !== 'vending');
    const dist = g => distBord(p, g.lat, g.lon);
    const ancre = ctx.gens.filter(g => g.nomme && (ANCRES.test(g.type) || GENERATEURS.test(g.type) || g.type === 'car_repair' || g.type === 'electronics'))
      .map(g => ({ g, m: dist(g) })).sort((a, b) => a.m - b.m)[0];
    // Enseignes qui bordent l'emplacement (pour rapprocher plus tard propriétaire et enseigne).
    p.voisins = ctx.gens.filter(g => g.nomme).map(g => ({ nom: g.nom, m: Math.round(dist(g)) })).filter(x => x.m <= 60).sort((a, b) => a.m - b.m).slice(0, 6);
    // Nom lisible : nom propre, sinon rattaché à l'enseigne la plus proche.
    let nom = p.nomOsm;
    if (p.nature === 'abords') nom = 'Abords de ' + p.nomOsm;
    else if (p.nature === 'station') nom = 'Station-service' + (p.nomOsm ? ' ' + p.nomOsm : '');
    else if (!nom) nom = nature.lab + (ancre && ancre.m <= 60 ? ' à côté de ' + ancre.g.nom : ' sans nom');
    if (p.nature === 'parking') { const pl = (p.bnls && p.bnls.cap) || +t.capacity || (p.aire ? Math.round(p.aire / 25) : 0); if (pl) nom += ` (${p.bnls || +t.capacity ? '' : '≈ '}${pl} places)`; }
    p.nom = nom;
    F.push(fait('position', 'Position', `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`, p.posCert,
      p.posCert === 'estime' ? 'Centre du bâtiment de l’enseigne (OpenStreetMap) : l’entrée et le parvis restent à repérer sur place' : p.posCert === 'verifie' ? 'Source officielle' : 'Objet cartographié dans OpenStreetMap'));
    F.push(fait('nature', 'Nature du lieu', nature.lab + (p.nature === 'parking' ? (t.access === 'customers' ? ' réservé aux clients' : t.access === 'private' ? ' privé' : t.parking === 'multi-storey' ? ' en ouvrage' : t.parking === 'underground' ? ' souterrain' : '') : ''), p.posCert === 'verifie' ? 'verifie' : 'probable', p.bnls ? 'Base nationale des lieux de stationnement' : 'OpenStreetMap'));
    // Justification
    const just = [];
    if (ancre && ancre.m <= 250) just.push(`${ancre.g.nom} à ${fr(ancre.m)} m${p.geom ? ' du bord' : ''}`);
    if (p.nature === 'recharge') just.push('temps d’attente de 20 à 40 min pendant la recharge (typologie à tester)');
    if (p.nature === 'lavage') just.push('clients immobilisés quelques minutes (typologie à tester)');
    if (p.nature === 'giratoire') just.push('point de passage obligé de la zone : visibilité');
    F.push(fait('signal', 'Ce qui justifie l’intérêt', just.join(' · ') || 'aucun générateur nommé à 250 m', just.length ? 'probable' : 'inconnu', 'OpenStreetMap'));
    // Accès et visibilité
    const grandes = ctx.routes.filter(r => /motorway|trunk|primary|secondary/.test(r.classe)).map(r => ({ r, m: distRoute(p.lat, p.lon, r) })).sort((a, b) => a.m - b.m)[0];
    let trafic = null;
    if (tmja) for (const [route, a1, o1, a2, o2, v] of tmja.troncons) {
      if (Math.abs(a1 - p.lat) > 0.02 && Math.abs(a2 - p.lat) > 0.02) continue;
      const m = M().segDist(p.lat, p.lon, a1, o1, a2, o2);
      if (m <= 500 && (!trafic || v > trafic.v)) trafic = { route, v, m };
    }
    F.push(fait('visibilite', 'Accès et visibilité', grandes ? `${grandes.r.ref || grandes.r.nom || 'axe principal'} à ${fr(grandes.m)} m` : 'pas d’axe principal à 700 m', grandes ? 'estime' : 'inconnu', 'Calcul sur le tracé des routes (OpenStreetMap) ; visibilité réelle à constater sur place'));
    const gir = (ctx.giratoires || []).map(g => d(p.lat, p.lon, g.lat, g.lon)).filter(m => m <= 150).sort((a, b) => a - b)[0];
    if (gir != null) F.push(fait('giratoire', 'Point de passage', `giratoire d’accès à ${fr(gir)} m : flux de la zone visible`, 'estime', 'OpenStreetMap'));
    if (trafic) F.push(fait('trafic', 'Trafic routier', `${trafic.route} : ${fr(trafic.v)} véhicules par jour, à ${fr(trafic.m)} m`, 'verifie', 'DGITM, trafic moyen journalier annuel'));
    // Stationnement
    let places = null;
    if (p.bnls && p.bnls.cap) { places = p.bnls.cap; F.push(fait('stationnement', 'Stationnement', fr(places) + ' places', 'verifie', 'Base nationale des lieux de stationnement')); }
    else if (+t.capacity) { places = +t.capacity; F.push(fait('stationnement', 'Stationnement', fr(places) + ' places', 'probable', 'OpenStreetMap (capacité déclarée)')); }
    else if (p.aire) { places = Math.round(p.aire / 25); F.push(fait('stationnement', 'Stationnement', `environ ${fr(places)} places (${fr(p.aire)} m²)`, 'estime', 'Surface du parking ÷ 25 m² par place')); }
    else if (p.nature === 'station') F.push(fait('stationnement', 'Stationnement', 'arrêt possible sur l’emprise de la station', 'estime', 'Configuration habituelle d’une station-service'));
    else if (p.nature === 'giratoire') F.push(fait('stationnement', 'Stationnement', 'arrêt sur la chaussée interdit : nécessite un parking ou une contre-allée voisine', 'probable', 'Code de la route'));
    else F.push(fait('stationnement', 'Stationnement', 'non renseigné', 'inconnu', ''));
    // Environnement commercial et soirée
    F.push(fait('environnement', 'Environnement commercial', nommes.length ? `${nommes.length} commerce(s) ou service(s) à 200 m : ${nommes.slice(0, 4).map(g => g.nom).join(', ')}` : 'aucun commerce cartographié à 200 m', nommes.length ? 'probable' : 'estime', 'OpenStreetMap'));
    const avecHoraires = proches.filter(g => g.oh), soir = avecHoraires.filter(g => M().ouvertApres(g.oh, 20.25));
    F.push(fait('soir', 'Activité en soirée', avecHoraires.length ? (soir.length ? `${soir.length} lieu(x) ouvert(s) après 20 h à 200 m : ${soir.slice(0, 3).map(g => g.nom).join(', ')}` : `aucun des ${avecHoraires.length} lieu(x) aux horaires connus n’est ouvert après 20 h`) : 'horaires non renseignés autour', avecHoraires.length ? 'probable' : 'inconnu', 'Horaires OpenStreetMap'));
    // Concurrence
    const conc = ctx.pizzas.map(z => ({ z, m: d(p.lat, p.lon, z.lat, z.lon) })).filter(x => x.m <= 1000).sort((a, b) => a.m - b.m);
    F.push(fait('concurrence', 'Concurrence pizza', conc.length ? `${conc.length} à 1 km, la plus proche : ${conc[0].z.nom} à ${fr(conc[0].m)} m${conc.some(x => x.z.distributeur) ? ' (dont un distributeur)' : ''}` : 'aucune cartographiée à 1 km', conc.length ? 'probable' : 'estime', 'OpenStreetMap ; l’absence sur la carte ne prouve pas l’absence sur le terrain'));
    // Habitants
    let hab = null;
    if (carreaux) { hab = 0; for (const c of carreaux) { if (Math.abs(c[0] - p.lat) > 0.008) continue; if (d(p.lat, p.lon, c[0], c[1]) <= 800) hab += c[2]; } F.push(fait('habitants', 'Habitants à 800 m', fr(hab), 'estime', 'INSEE, carroyage 200 m')); }
    const arrets = ctx.arrets.filter(a => d(p.lat, p.lon, a.lat, a.lon) <= 300).length;
    if (arrets) F.push(fait('bus', 'Arrêts de bus à 300 m', String(arrets), 'probable', 'OpenStreetMap'));
    // Distance au laboratoire : estimation en attendant l'itinéraire
    if (labo) F.push(fait('route', 'Distance au laboratoire', `environ ${(labo.km * 1.3).toFixed(1).replace('.', ',')} km (à vol d’oiseau ${labo.km.toFixed(1).replace('.', ',')} km)`, 'estime', 'Estimation, en attente de l’itinéraire IGN'));
    // Gestion : seulement ce que la source dit du lieu lui-même. Une enseigne voisine n'est jamais présentée comme gestionnaire.
    const gest = t.operator || t.brand || (p.nature === 'abords' ? p.nomOsm : '');
    F.push(fait('gestionnaire', 'Exploitant ou gestionnaire', gest ? gest + (p.nature === 'abords' ? ' (abords de son propre bâtiment ; gestion des espaces extérieurs à confirmer)' : '') : 'non identifié', gest ? 'probable' : 'inconnu', gest ? 'OpenStreetMap (exploitant ou enseigne déclarés sur le lieu)' : 'Aucune source ne l’indique'));
    if (!gest && ancre && ancre.m <= 60) F.push(fait('voisin', 'Enseigne attenante', `${ancre.g.nom}, à ${fr(ancre.m)} m — une proximité ne prouve ni la propriété ni la gestion`, 'estime', 'OpenStreetMap'));
    // Gabarit d'accès (véhicule de livraison)
    let barriere = false;
    if (p.nature === 'parking') {
      const bs = (ctx.barrieres || []).filter(b => distBord(p, b.lat, b.lon) <= 25);
      barriere = bs.length > 0 || !!t.maxheight;
      F.push(fait('gabarit', 'Gabarit d’accès', barriere ? `accès limité en hauteur${t.maxheight ? ' (' + t.maxheight + ' m)' : ''}${bs.length ? ' : ' + bs.length + ' barrière(s) de gabarit cartographiée(s)' : ''} — vérifier le passage du véhicule de livraison` : 'aucune barrière de hauteur cartographiée (à constater sur place)', barriere ? 'probable' : 'estime', 'OpenStreetMap'));
    }
    F.push(fait('proprietaire', 'Propriétaire foncier', 'en cours de recherche', 'inconnu', 'Cadastre + DGFiP (personnes morales)'));
    F.push(fait('plu', 'Urbanisme (PLU)', 'en cours de recherche', 'inconnu', 'Géoportail de l’urbanisme'));
    F.push(fait('foncier', 'Disponibilité de l’espace', 'non connue : à vérifier avec le propriétaire ou le gestionnaire', 'inconnu', 'Aucune source ne l’établit'));
    F.push(fait('electricite', 'Raccordement électrique', 'non connu : à vérifier sur place', 'inconnu', ''));
    p.faits = F;
    p.mesures = { nommes: nommes.length, soir: avecHoraires.length ? soir.length : null, conc500: conc.filter(x => x.m <= 500).length, conc1000: conc.length, hab, trafic: trafic && trafic.v, axe: grandes ? grandes.m : null, places, arrets, gest: !!gest, barriere };
    return p;
  }

  /* ---------- Six dimensions, sans note globale ---------- */
  const palier = (v, paliers) => { for (const [s, n] of paliers) if (v >= s) return n; return 0; };
  const niveau = n => n == null ? 'inconnu' : n >= 0.66 ? 'fort' : n >= 0.4 ? 'moyen' : 'faible';
  function dimensions(p, labo) {
    const m = p.mesures, F = Object.fromEntries(p.faits.map(f => [f.k, f]));
    // Potentiel commercial : l'activité du soir pèse le plus (70 % des ventes de Baillet après 18 h), sans exclure le reste.
    const parts = [];
    if (m.soir != null) parts.push([35, palier(m.soir, [[3, 1], [2, 0.75], [1, 0.5], [0, 0.15]])]);
    parts.push([25, palier(m.nommes, [[10, 1], [5, 0.75], [2, 0.5], [1, 0.3], [0, 0.1]])]);
    if (m.hab != null) parts.push([20, palier(m.hab, [[6000, 1], [3000, 0.75], [1500, 0.5], [500, 0.3], [0, 0.1]])]);
    parts.push([20, Math.min(1, (m.trafic ? (m.trafic >= 40000 ? 0.7 : 0.5) : 0.2) + (m.arrets ? 0.2 : 0) + (m.axe != null && m.axe < 150 ? 0.2 : 0))]);
    const w = parts.reduce((s, x) => s + x[0], 0);
    let pot = parts.reduce((s, x) => s + x[0] * x[1], 0) / w;
    pot = Math.max(0, pot - Math.min(0.2, m.conc500 * 0.08 + (m.conc1000 - m.conc500) * 0.03));
    const potentiel = { note: Math.round(pot * 100), niveau: niveau(pot), cert: 'estime',
      texte: [F.soir && F.soir.val, F.environnement.val, F.concurrence.val].filter(Boolean).join(' · '), couverture: Math.round(100 * w / 100) };
    // Qualité physique
    let q = null, qt = '';
    if (p.nature === 'parking') { const pl = m.places; q = pl == null ? 0.4 : pl >= 80 ? 0.85 : pl >= 30 ? 0.65 : 0.4; if (/private/.test((p.tags || {}).access || '')) q -= 0.2; qt = (F.stationnement || {}).val || ''; }
    else if (p.nature === 'station') { q = 0.65; qt = 'emprise de station, arrêt facile'; }
    else if (p.nature === 'abords') { q = 0.55; qt = 'parvis ou abords à repérer : position estimée'; }
    else if (p.nature === 'recharge') { q = 0.55; qt = 'arrêt de longue durée sur place'; }
    else if (p.nature === 'lavage') { q = 0.5; qt = 'arrêt de courte durée'; }
    else if (p.nature === 'giratoire') { q = 0.2; qt = 'pas d’arrêt possible sur l’anneau : seulement un abord'; }
    else if (p.nature === 'gare') { q = 0.6; qt = 'parvis de gare, domaine du gestionnaire'; }
    if (q != null && m.axe != null && m.axe < 60) { q = Math.min(1, q + 0.1); qt += ' · en bord d’axe principal'; }
    if (m.barriere) { q -= 0.15; qt += ' · barrière de hauteur : accès du véhicule de livraison à vérifier'; }
    const physique = { niveau: niveau(q), cert: p.posCert === 'estime' ? 'estime' : 'probable', texte: qt };
    // Faisabilité logistique (distance au laboratoire)
    const lr = p.route;
    const max = (labo && labo.max) || 10;
    const logistique = lr ? { niveau: lr.km <= max ? (lr.km <= max * 0.8 ? 'fort' : 'moyen') : 'faible', cert: 'verifie', texte: `${String(lr.km).replace('.', ',')} km par la route, ${lr.min} min (limite ${max} km)` }
      : labo ? { niveau: labo.km * 1.3 <= max ? 'moyen' : 'faible', cert: 'estime', texte: `environ ${(labo.km * 1.3).toFixed(1).replace('.', ',')} km estimés (limite ${max} km)` } : { niveau: 'inconnu', cert: 'inconnu', texte: 'aucun laboratoire déclaré' };
    // Faisabilité technique et réglementaire : jamais « conforme » sans preuve
    const plu = p.plu;
    const technique = !plu ? { niveau: 'inconnu', cert: 'inconnu', texte: 'PLU en cours de recherche · raccordement électrique à vérifier' }
      : plu.type ? { niveau: /^U/.test(plu.type) ? 'moyen' : 'faible', cert: 'probable', texte: `${plu.libelle || plu.type} (${plu.sens}) · règlement à lire avant toute démarche · électricité à vérifier` }
      : { niveau: 'inconnu', cert: 'inconnu', texte: plu.texte || 'zonage non trouvé' };
    if (p.nature === 'giratoire') { technique.niveau = 'faible'; technique.texte += ' · domaine public routier : autorisation d’occupation nécessaire'; }
    // Accès au décideur
    const pr = p.parcelle && p.parcelle.proprietaires && p.parcelle.proprietaires[0];
    const decideur = p.concorde ? { niveau: 'fort', cert: 'probable', texte: `${p.concorde} : propriétaire de la parcelle et enseigne attenante — interlocuteur probable (magasin, puis service immobilier)` }
      : pr ? { niveau: 'moyen', cert: 'probable', texte: `${pr.nom}, propriétaire de la parcelle — pas forcément le décideur : bailleur, gestionnaire ou locataire à identifier${m.gest ? ' · ' + F.gestionnaire.val : ''}` }
      : m.gest ? { niveau: 'moyen', cert: F.gestionnaire.cert, texte: F.gestionnaire.val }
      : p.nature === 'giratoire' ? { niveau: 'moyen', cert: 'probable', texte: 'Commune ou Département' }
      : { niveau: 'faible', cert: 'inconnu', texte: 'aucun interlocuteur identifié pour l’instant' };
    // Qualité des informations
    const n = p.faits.length, ok = p.faits.filter(f => f.cert === 'verifie' || f.cert === 'probable').length;
    const information = { niveau: niveau(ok / n), cert: 'verifie', texte: `${ok} fait(s) vérifié(s) ou probable(s) sur ${n}`, part: Math.round(100 * ok / n) };
    return { potentiel, physique, logistique, technique, decideur, information };
  }

  function verifications(p) {
    const F = Object.fromEntries(p.faits.map(f => [f.k, f])), v = [];
    if (p.posCert === 'estime') v.push('Repérer sur place l’entrée ou le parvis exact (la position est le centre du bâtiment).');
    v.push('Constater la visibilité depuis l’axe et le flux à 18 h–21 h, le créneau qui fait 70 % des ventes de Baillet.');
    if (F.soir.cert === 'inconnu') v.push('Relever les horaires du soir des commerces voisins.');
    if (!p.parcelle || !p.parcelle.proprietaires || !p.parcelle.proprietaires.length) v.push('Identifier le propriétaire : relevé cadastral ou gestionnaire de la zone.');
    if (F.gestionnaire.cert !== 'probable' && !p.concorde) v.push('Identifier qui gère cet espace (accueil du magasin, syndic ou gestionnaire de la zone, mairie) : le propriétaire n’est pas forcément le décideur.');
    if (p.mesures && p.mesures.barriere) v.push('Vérifier que le véhicule de livraison passe sous la barrière de hauteur.');
    if (p.parcelle && p.parcelle.autres && p.parcelle.autres.length) v.push('Le parking s’étend sur plusieurs parcelles : repérer sur laquelle poser le distributeur.');
    if (!p.plu || !p.plu.type) v.push('Vérifier l’urbanisme auprès de la mairie (zonage non obtenu).');
    else v.push(`Lire le règlement de la zone ${p.plu.type} du PLU (implantation, enseigne, emprise).`);
    v.push('Repérer un point de raccordement électrique et l’emprise disponible (environ 2 m²).');
    if (p.nature === 'giratoire') v.push('Demander à la commune ou au Département une autorisation d’occupation du domaine public.');
    return v;
  }
  const raisonP = p => {
    const x = p.dims, morceaux = [];
    if (x.potentiel.niveau !== 'faible') morceaux.push(`potentiel ${x.potentiel.niveau}`);
    if (p.mesures.soir) morceaux.push(`${p.mesures.soir} lieu(x) ouvert(s) le soir`);
    if (p.mesures.places) morceaux.push(`${fr(p.mesures.places)} places`);
    if (NATURES[p.nature].tester) morceaux.push('typologie à tester');
    return morceaux.join(' · ');
  };

  /* ---------- Persistance (tables existantes) ---------- */
  function ligne(p, etudeId) {
    const nat = NATURES[p.nature];
    return { etude_id: etudeId, lieu_id: p.id, prescore: p.dims.potentiel.note, raison: raisonP(p),
      evaluation: { lieu: { nom: p.nom, typologie: nat.typo, lat: p.lat, lon: p.lon, adresse: p.adresse || '', commune: p.commune || '', preuve: p.posCert === 'verifie' ? 'A' : p.posCert === 'estime' ? 'C' : 'B', sources: [{ src: p.bnls ? 'Base nationale des lieux de stationnement' : 'OpenStreetMap', id: p.osm || '' }], infos: { osm: p.tags || {} } },
        pre: null, analyse: null, nouveau: false,
        dims: { logistique: { niveau: p.dims.logistique.niveau === 'faible' ? 'hors' : 'ok', texte: p.dims.logistique.texte } },
        exploration: { v: VERSION, nature: p.nature, nom: p.nom, posCert: p.posCert, faits: p.faits, mesures: p.mesures, dims: p.dims, verifs: p.verifs, route: p.route || null, plu: p.plu || null, parcelle: p.parcelle || null, tags: p.tags || {}, aire: p.aire || 0, geom: p.geom || null, voisins: p.voisins || [], concorde: p.concorde || '' } } };
  }
  async function enregistrerLieux(pistes) {
    const rows = pistes.map(p => ({ cle: p.cle, nom: String(p.nom).slice(0, 200), typologie: NATURES[p.nature].typo, lat: p.lat, lon: p.lon, adresse: p.adresse || '', commune: p.commune || '',
      niveau_preuve: p.posCert === 'verifie' ? 'A' : p.posCert === 'estime' ? 'C' : 'B', sources: [{ src: p.bnls ? 'Base nationale des lieux de stationnement' : 'OpenStreetMap', id: p.osm || '' }], infos: { osm: p.tags || {} }, updated_at: new Date().toISOString() }));
    const out = [];
    for (let i = 0; i < rows.length; i += 100) out.push(...await GA.repo.upserter('lieux', rows.slice(i, i + 100), 'cle'));
    const id = Object.fromEntries(out.map(r => [r.cle, r.id]));
    pistes.forEach(p => { p.id = id[p.cle]; });
  }
  const sauver = (pistes, etudeId) => GA.repo.upserter('etude_lieux', pistes.filter(p => p.id).map(p => ligne(p, etudeId)), 'etude_id,lieu_id');

  async function existante(zoneId) {
    const es = (await GA.repo.lister('etudes', { order: 'created_at' })).filter(e => e.params && e.params.type === 'exploration' && e.params.zone_id === zoneId);
    return es[0] || null;
  }
  // Recharge une exploration enregistrée : rien n'est redemandé aux sources.
  async function charger(etude) {
    const rows = await GA.repo.lister('etude_lieux', { eq: { etude_id: etude.id } });
    return rows.filter(r => r.evaluation && r.evaluation.exploration).map(r => {
      const x = r.evaluation.exploration, l = r.evaluation.lieu || {};
      return { id: r.lieu_id, etude_id: etude.id, cle: '', nature: x.nature, nom: x.nom, lat: l.lat, lon: l.lon, adresse: l.adresse, commune: l.commune, posCert: x.posCert, tags: x.tags, aire: x.aire,
        faits: x.faits, mesures: x.mesures, dims: x.dims, verifs: x.verifs, route: x.route, plu: x.plu, parcelle: x.parcelle, geom: x.geom || null, voisins: x.voisins || [], concorde: x.concorde || '', decision: r.decision || '', decision_motif: r.decision_motif || '' };
    });
  }

  /* ---------- Parcelles traversées et rapprochement propriétaire / enseigne ---------- */
  // Deux sommets du contour, les plus éloignés du centre : un parking peut déborder sur une autre parcelle (souvent la voirie).
  async function parcellesDuContour(p) {
    const pts = p.geom.map(q => ({ q, m: d(p.lat, p.lon, q[0], q[1]) })).sort((a, b) => b.m - a.m).slice(0, 2).map(x => x.q);
    const autres = [];
    for (const [la, lo] of pts) {
      try {
        const r = await M().getJson(APICARTO + '?geom=' + encodeURIComponent(JSON.stringify({ type: 'Point', coordinates: [lo, la] })), 2);
        const f = r.features && r.features[0], idu = f ? f.properties.idu : '';
        if (idu === p.parcelle.idu || autres.some(a => a.idu === idu)) continue;
        if (!idu) { if (!autres.some(a => !a.idu)) autres.push({ idu: '', proprietaires: [], note: 'voirie ou domaine non cadastré' }); continue; }
        const data = await M().loadOpt('data/parcelles-pm/' + f.properties.code_insee + '.json'), info = data && data.parcelles[idu.slice(5)];
        autres.push({ idu, proprietaires: ((info && info.o) || []).map(o => ({ siren: o[0] || null, nom: o[1] })) });
      } catch (e) { /* point non vérifié */ }
    }
    p.parcelle.autres = autres;
    if (autres.length) {
      const f = p.faits.find(x => x.k === 'proprietaire');
      if (f) f.val += ` · le contour déborde aussi sur ${autres.map(a => a.idu ? `la parcelle ${a.idu}${a.proprietaires.length ? ' (' + a.proprietaires.map(o => o.nom).join(', ') + ')' : ''}` : 'une partie non cadastrée (voirie probable)').join(' et ')}`;
    }
  }
  const norm = s => String(s || '').toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '');
  // Propriétaire personne morale dont le nom contient celui d'une enseigne qui borde le parking : exploitant probable.
  function rapprocher(p) {
    const prs = (p.parcelle && p.parcelle.proprietaires) || [];
    const v = (p.voisins || []).find(x => norm(x.nom).length >= 4 && prs.some(o => norm(o.nom).includes(norm(x.nom))));
    if (!v) return;
    p.concorde = v.nom;
    if (p.nature === 'parking' && / sans nom| à côté de /.test(p.nom)) p.nom = p.nom.replace(/ (sans nom|à côté de [^(]+?)( \(|$)/, ' de ' + v.nom + '$2');
    majFait(p, 'gestionnaire', `${v.nom} : propriétaire de la parcelle (DGFiP) et enseigne attenante (OpenStreetMap, à ${v.m} m) — exploitant probable du parking`, 'probable', 'Rapprochement DGFiP et OpenStreetMap ; à confirmer auprès du magasin');
    p.faits = p.faits.filter(f => f.k !== 'voisin');
  }

  /* ---------- Vérifications une à une (route, PLU, parcelle) ---------- */
  function majFait(p, k, val, cert, src) { const f = p.faits.find(x => x.k === k); if (f) Object.assign(f, { val, cert, src }); else p.faits.push(fait(k, k, val, cert, src)); }
  async function verifier(p, R) {
    if (!p.route) {
      try {
        const l = await M().distanceLabo(p.lat, p.lon, R);
        if (l) { p.route = l; majFait(p, 'route', `${String(l.km).replace('.', ',')} km par la route, ${l.min} min (${l.site})`, 'verifie', 'Itinéraire IGN (Géoplateforme)'); }
      } catch (e) { /* service indisponible : l'estimation reste affichée */ }
    }
    if (!p.plu) {
      try {
        const r = await M().getJson(GPU + '?geom=' + encodeURIComponent(JSON.stringify({ type: 'Point', coordinates: [p.lon, p.lat] })), 2);
        const f = r.features && r.features[0];
        if (f) {
          const t = f.properties.typezone || '';
          const sens = { U: 'zone urbaine', AUc: 'à urbaniser', AUs: 'à urbaniser, fermée', A: 'zone agricole', N: 'zone naturelle' }[t] || t;
          p.plu = { type: t, libelle: f.properties.libelle || '', libelong: f.properties.libelong || '', sens, source: 'Géoportail de l’urbanisme' };
          majFait(p, 'plu', `zone ${f.properties.libelle || t} (${sens})${f.properties.libelong ? ' : ' + f.properties.libelong : ''} — compatibilité non établie, règlement à lire`, 'probable', 'Géoportail de l’urbanisme (document numérisé)');
        } else { p.plu = { type: '', texte: 'aucun document d’urbanisme numérisé à ce point' }; majFait(p, 'plu', p.plu.texte + ' : à demander en mairie', 'inconnu', 'Géoportail de l’urbanisme'); }
      } catch (e) { /* réessayé à la prochaine ouverture */ }
    }
    if (!p.parcelle) {
      try {
        const r = await M().getJson(APICARTO + '?geom=' + encodeURIComponent(JSON.stringify({ type: 'Point', coordinates: [p.lon, p.lat] })), 2);
        const f = r.features && r.features[0];
        if (f) {
          const pr = f.properties, data = await M().loadOpt('data/parcelles-pm/' + pr.code_insee + '.json');
          const info = data && data.parcelles[pr.idu.slice(5)];
          const proprietaires = ((info && info.o) || []).map(o => ({ siren: o[0] || null, nom: o[1], forme: o[3] || o[2] || '', droit: o[4] || '' }));
          p.parcelle = { idu: pr.idu, commune: pr.nom_com || '', surface: info && info.c || null, adresse: info && info.a || '', proprietaires };
          if (!p.commune && pr.nom_com) p.commune = pr.nom_com;
          majFait(p, 'proprietaire', proprietaires.length ? `${proprietaires.map(o => o.nom).join(', ')} — parcelle ${pr.idu}${info && info.c ? ', ' + fr(info.c) + ' m²' : ''}` : data ? `parcelle ${pr.idu} : propriétaire non publié (personne physique ou absent du fichier des personnes morales)` : `parcelle ${pr.idu} : fichier des propriétaires non disponible pour cette commune`,
            proprietaires.length ? 'probable' : 'inconnu', proprietaires.length ? 'DGFiP, fichier des personnes morales ; vérifier que la parcelle est bien celle de l’emplacement' : 'Cadastre (API Carto)');
        } else { p.parcelle = { idu: '', proprietaires: [] }; majFait(p, 'proprietaire', 'aucune parcelle cadastrale au point (voirie ou domaine public probable)', 'estime', 'Cadastre (API Carto)'); }
        if (p.geom && p.geom.length >= 3 && p.parcelle) await parcellesDuContour(p);
        rapprocher(p);
      } catch (e) { /* réessayé à la prochaine ouverture */ }
    }
  }

  // Laboratoire : celui du réseau (Administration), sinon celui des réglages du moteur.
  function laboRef(R) {
    let lab = null;
    try { lab = S().labos()[0] || null; } catch (e) { /* aucun laboratoire dans le réseau */ }
    if (!lab) { const s = ((R && R.sites) || []).find(x => x.laboratoire); if (s) lab = { ...s, distance_max_km: R.distanceMaxKm }; }
    return lab;
  }
  const laboPour = (lab, R) => p => lab ? { km: d(p.lat, p.lon, lab.lat, lab.lon) / 1000, max: lab.distance_max_km || (R && R.distanceMaxKm) || 10 } : null;

  /* ---------- Secteur dessiné sur la carte : étude exécutée sur le serveur ---------- */
  const aireBbox = b => { const h = d(b.s, b.w, b.n, b.w), w = d(b.s, b.w, b.s, b.e); return { h, w, m2: h * w }; };
  async function lancerSecteur({ bbox, nom, zone = null, relancer = false }) {
    if (GA.repo.schemaVersion && (await GA.repo.schemaVersion()) < 7) throw new Error('La base doit d’abord être mise à jour : exécutez supabase/007_etudes_serveur.sql dans Supabase (SQL Editor).');
    const a = aireBbox(bbox);
    if (a.m2 < 20000) throw new Error('Secteur trop petit : dessinez au moins 2 hectares.');
    if (a.m2 > SECTEUR_MAX_M2) throw new Error(`Secteur trop grand : ${(a.m2 / 1e6).toFixed(1).replace('.', ',')} km², la limite est ${SECTEUR_MAX_M2 / 1e6} km².`);
    const centre = { lat: (bbox.s + bbox.n) / 2, lon: (bbox.w + bbox.e) / 2, label: nom };
    const cle = zone ? 'zone:' + zone.id : 'secteur:' + [bbox.s, bbox.w, bbox.n, bbox.e].map(x => x.toFixed(4)).join(',');
    try {
      const e = await GA.repo.inserer('etudes', { nom, statut: 'en_attente', synthese: {}, etat: {}, lance_le: new Date().toISOString(),
        progression: { pct: 0, decouverte: 0, etape: 'En attente de prise en charge par le serveur' },
        params: Object.assign({ type: 'exploration', mode: 'secteur', bbox, centre, rayon_km: Math.round(Math.hypot(a.h, a.w) / 2) / 1000, typologies: [], surface_m2: Math.round(a.m2), version: VERSION, cle },
          zone ? { origine: 'zone', zone_id: zone.id, zone_nom: zone.nom } : { origine: 'carte' }) });
      GA.sourcing.reveiller();
      return e;
    } catch (err) {
      if (/etudes_une_active|duplicate/i.test(String(err.message || err))) throw new Error(zone ? 'Cette zone est déjà en cours d’exploration : suivez-la dans Trouver.' : 'Ce secteur est déjà en cours d’exploration : suivez-le dans Trouver.');
      throw err;
    }
  }

  const bboxZone = z => { const dl = RAYON / 111320, dk = dl / Math.cos(z.lat * Math.PI / 180); return { s: z.lat - dl, w: z.lon - dk, n: z.lat + dl, e: z.lon + dk }; };
  // Explorer une zone de la carte : réutilise l'exploration en cours ou récente (moins de 30 jours), sinon en lance une sur le serveur.
  async function explorerZone(zone, { relancer = false } = {}) {
    const prev = await existante(zone.id).catch(() => null);
    const actif = prev && ['en_attente', 'en_cours', 'pause'].includes(prev.statut);
    const recente = prev && (Date.now() - new Date(prev.created_at).getTime()) / 864e5 < VALIDITE_J;
    if (prev && (actif || (recente && !relancer))) return { etude: prev, reutilisee: true };
    const e = await lancerSecteur({ bbox: bboxZone(zone), nom: `Exploration ${zone.id} · ${zone.nom}`, zone, relancer });
    return { etude: e, reutilisee: false };
  }

  return { explorerZone, bboxZone, existante, charger, dimensions, verifications, construire, enrichirLocal, CERT, NATURES, RAYON, VALIDITE_J, VERSION,
    // Briques partagées avec le moteur serveur des secteurs (exploration-moteur.js) et la carte
    requete, verifier, enregistrerLieux, sauver, laboRef, laboPour, lancerSecteur, aireBbox, SECTEUR_MAX_M2 };
})();
