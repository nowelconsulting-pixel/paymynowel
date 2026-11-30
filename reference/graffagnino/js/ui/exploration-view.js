/* « Explorer cette zone » : les micro-emplacements d'une zone apparaissent sur la carte au fil de l'exploration,
   classés selon la dimension choisie (jamais une note globale), avec leur fiche : faits et certitude, prochaines
   vérifications, interlocuteurs potentiels. Garder / écarter / créer l'opportunité CRM restent des décisions de l'utilisateur.
   Moteur : js/services/exploration.js. */
window.GA = window.GA || {};

GA.explorationView = (function () {
  const { esc, run } = GA.ui;
  const X = () => GA.exploration;
  let ov = null, st = null, carte = null, couche = null, marqueurs = {}, rendu = 0, brume = null, cellules = [], signaux = null, nSignaux = 0;

  const DIMS = [
    ['potentiel', 'Potentiel commercial', 'P'], ['physique', 'Qualité physique', 'Q'], ['logistique', 'Faisabilité logistique', 'L'],
    ['technique', 'Technique et réglementaire', 'T'], ['decideur', 'Accès au décideur', 'D'], ['information', 'Qualité des informations', 'I'],
  ];
  const NIV = { fort: 3, moyen: 2, faible: 1, inconnu: 0 };
  const NIV_LAB = { fort: 'Fort', moyen: 'Moyen', faible: 'Faible', inconnu: 'Inconnu' };
  const CERT_CLS = { verifie: 'ok', probable: 'pb', estime: 'es', inconnu: 'in' };
  const FILTRES = [['tous', 'Toutes'], ['parking', 'Parkings'], ['abords', 'Abords d’enseigne'], ['station', 'Stations'], ['tester', 'À tester'], ['gardees', 'Gardées']];

  /* ---------- Ouverture ---------- */
  // Zone de la carte : même exploration serveur qu'un secteur dessiné (carré couvrant le rayon de la zone).
  async function ouvrir(zoneId, opts = {}) {
    const zone = GA.ZONES.find(z => z.id === zoneId);
    if (!zone) { GA.ui.toast('Zone introuvable.', 'err'); return; }
    const r = await run(() => X().explorerZone(zone, { relancer: !!opts.relancer }), opts.relancer ? 'Nouvelle exploration lancée sur le serveur' : '');
    if (!r) return;
    if (!r.reutilisee && !opts.relancer) GA.ui.toast('Exploration lancée sur le serveur : elle continue même si vous quittez l’application.', 'win');
    return ouvrirEtude(r.etude.id);
  }
  // Secteur dessiné sur la carte : l'exploration tourne sur le serveur ; cet écran lit son état réel en base.
  async function ouvrirEtude(id) {
    if (st && st.signal) st.signal.stop = true;
    const e = await GA.sourcing.etudeParId(id).catch(() => null);
    if (!e || !e.params || e.params.type !== 'exploration') { GA.ui.toast('Exploration introuvable.', 'err'); return; }
    const zr = e.params.zone_id && GA.ZONES.find(z => z.id === e.params.zone_id);
    const b = e.params.bbox || (zr ? X().bboxZone(zr) : X().bboxZone(e.params.centre)), a = X().aireBbox(b);
    st = { mode: 'etude', etudeId: id, bbox: b, ancienne: !e.params.bbox, zone: { id: e.params.zone_id || 'Secteur', nom: e.nom, com: (zr ? zr.com + ' · ' : '') + surfaceTxt(a.m2), lat: (b.s + b.n) / 2, lon: (b.w + b.e) / 2 },
      etat: null, row: e, sel: null, tri: 'potentiel', filtre: 'tous', signal: { stop: false }, vue: 'liste', acteurs: {}, connus: null, vus: lireVus(id), file: [] };
    if (!ov) { ov = document.createElement('div'); ov.className = 'ex-ov'; document.body.appendChild(ov); document.addEventListener('keydown', clavier); }
    ov.hidden = false; document.body.classList.add('ap-open');
    coquille();
    suivre(st);
  }
  const surfaceTxt = m2 => m2 >= 1e6 ? (m2 / 1e6).toFixed(2).replace('.', ',') + ' km²' : Math.round(m2 / 1e4) + ' ha';
  async function suivre(s) {
    while (st === s && !s.signal.stop) {
      try { await chargerEtude(s); } catch (err) { s.erreur = String(err.message || err); }
      if (st !== s) return;
      // Redessiner seulement si quelque chose a changé : un bouton ne disparaît pas sous le doigt toutes les 4 secondes.
      const r = s.row || {}, sig = [r.statut, r.activite_le, JSON.stringify(r.progression || {}), s.etat ? s.etat.pistes.length : 0, s.etat ? s.etat.pistes.map(p => p.decision).join('') : '', s.erreur].join('|');
      if (sig !== s.sig) { s.sig = sig; planifier(); }
      const actif = s.row && (s.row.statut === 'en_attente' || s.row.statut === 'en_cours');
      await new Promise(r => setTimeout(r, actif ? (document.visibilityState === 'visible' ? 4000 : 15000) : 20000));
    }
  }
  async function chargerEtude(s) {
    const e = await GA.sourcing.etudeParId(s.etudeId);
    const pistes = await X().charger(e);
    s.row = e; s.erreur = null;
    const g = e.progression || {};
    s.etat = { etude: e, pistes, fini: e.statut === 'terminee', sources: (e.etat && e.etat.sources) || {},
      etape: e.statut === 'en_attente' ? 'En attente de prise en charge par le serveur' : e.statut === 'pause' ? 'En pause : reprenez quand vous voulez' : e.statut === 'echec' ? 'En erreur : ' + (e.erreur || 'erreur inconnue') : (g.etape || 'Exploration en cours') };
    recompenses(s);
  }

  /* ---------- Paliers de découverte (réels, jamais liés au temps passé) ---------- */
  const lireVus = id => { try { return JSON.parse(localStorage.getItem('ga.decouverte.' + id) || '[]'); } catch (e) { return []; } };
  const ecrireVus = (id, v) => { try { localStorage.setItem('ga.decouverte.' + id, JSON.stringify(v)); } catch (e) {} };
  function paliers(s) {
    const e = s.row || {}, t = e.etat || {}, g = e.progression || {}, P = (s.etat && s.etat.pistes) || [], out = [];
    const dec = g.decouverte || 0, cs = t.cellules || [];
    if (cs.some(c => c.st >= 1)) out.push(['secteur1', 'Premier secteur découvert', 'Le brouillard se lève sur le terrain']);
    const ens = (t.signaux || []).find(x => x[4] && x[3]);
    if (ens) out.push(['enseigne', 'Première enseigne stratégique détectée', ens[3]]);
    if (P.length >= 10) out.push(['empl10', '10 micro-emplacements identifiés', 'De quoi préparer une vraie tournée']);
    [25, 50, 75, 100].forEach(n => { if (dec >= n) out.push(['d' + n, `Zone découverte à ${n} %`, n === 100 ? 'Tout le secteur est cartographié' : 'Le territoire se dévoile']); });
    const verifie = p => (p.faits || []).some(f => f.k === 'route' && f.cert === 'verifie');
    const fort = P.find(p => verifie(p) && p.dims.potentiel.niveau === 'fort' && p.dims.physique.niveau === 'fort' && p.dims.logistique.niveau === 'fort');
    if (fort) out.push(['fort', 'Emplacement à fort potentiel', fort.nom]);
    const qual = P.find(p => verifie(p) && p.dims.logistique.niveau !== 'faible' && ['moyen', 'fort'].includes(p.dims.decideur.niveau) && p.dims.decideur.cert === 'probable' && p.decision !== 'ecarte');
    if (qual) out.push(['qualifiable', 'Première opportunité commerciale qualifiable', qual.nom + ' : interlocuteur identifié']);
    if (P.some(p => p.decision === 'retenu')) out.push(['garde', 'Première piste gardée', 'Elle rejoint votre sélection']);
    return out;
  }
  function recompenses(s) {
    const tous = paliers(s), nouveaux = tous.filter(([k]) => !s.vus.includes(k));
    s.paliers = tous;
    if (!nouveaux.length) return;
    s.vus = s.vus.concat(nouveaux.map(x => x[0])); ecrireVus(s.etudeId, s.vus);
    if (!GA.elan || !GA.elan.levelup) return;
    if (nouveaux.length > 3) { GA.elan.levelup(`${nouveaux.length} nouvelles découvertes`, nouveaux.slice(0, 3).map(x => x[1]).join(' · ')); return; }
    nouveaux.forEach(([, titre, sous], i) => setTimeout(() => { if (st === s) GA.elan.levelup(titre, sous); }, i * 1900));
  }
  function decouverteHtml() {
    const e = st.row || {}, g = e.progression || {}, t = e.etat || {}, cs = t.cellules || [];
    const dec = g.decouverte || 0, rich = g.richesse || 0;
    const relancer = e.params && e.params.zone_id && (e.statut === 'terminee' || e.statut === 'echec') ? '<button class="btn ghost" data-relancer>Relancer l’exploration</button>' : '';
    if (st.ancienne) return `<div class="ex-dec"><span class="ex-dec-l">Exploration du ${new Date(e.created_at).toLocaleDateString('fr-FR')}</span>
        <span class="small">Réalisée avant l’exécution sur le serveur : ses pistes restent consultables, sans mesure de découverte.</span><div class="ex-dec-a">${relancer}</div></div>`;
    const STAT = { en_attente: ['En attente', 'warn'], en_cours: ['En cours', 'ok'], terminee: ['Terminée', ''], pause: ['En pause', 'warn'], echec: ['En erreur', 'out'] }[e.statut] || [e.statut, ''];
    return `<div class="ex-dec"><div class="ex-dec-v"><span class="ex-dec-l">Zone découverte</span><b>${dec} %</b></div>
        <div class="ex-dec-b" aria-hidden="true"><span style="width:${dec}%"></span></div>
        <div class="ex-dec-m"><span>${cs.filter(c => c.st >= 1).length} / ${cs.length} cellules explorées</span><span>${(st.etat ? st.etat.pistes.length : 0)} micro-emplacements</span><span>${(t.signaux || []).length} signaux</span><span>Richesse des informations ${rich} %</span></div>
        <div class="ex-dec-a"><span class="tag ${STAT[1]}">${STAT[0]}</span>
          ${e.statut === 'en_cours' || e.statut === 'en_attente' ? '<button class="btn ghost" data-pause>Mettre en pause</button>' : ''}${e.statut === 'pause' || e.statut === 'echec' ? '<button class="btn" data-reprendre>Reprendre</button>' : ''}${relancer}
          <span class="muted small">Exécutée sur le serveur : vous pouvez quitter cet écran.</span></div></div>
      ${st.paliers && st.paliers.length ? `<div class="ex-paliers" aria-label="Paliers franchis">${st.paliers.map(([k, titre]) => `<span class="ex-pal">${esc(titre)}</span>`).join('')}</div>` : ''}
      <p class="ex-note">Découverte : chaque cellule compte 0 tant qu’elle n’est pas explorée, ½ quand elle est explorée, 1 quand toutes ses pistes sont vérifiées. La richesse mesure à part la part de faits vérifiés ou probables.</p>`;
  }

  function fermer() {
    if (st && st.signal) st.signal.stop = true;
    if (carte) { carte.remove(); carte = null; couche = null; marqueurs = {}; }
    if (ov) { ov.hidden = true; ov.innerHTML = ''; }
    document.body.classList.remove('ap-open'); st = null;
  }
  function clavier(e) {
    if (!ov || ov.hidden || !st || document.querySelector('.modal-wrap')) return;
    if (e.key === 'Escape') { if (st.sel) { st.sel = null; rendreTout(); } else fermer(); }
  }
  function planifier() { if (rendu) return; rendu = requestAnimationFrame(() => { rendu = 0; rendreTout(); }); }

  /* ---------- Structure ---------- */
  function coquille() {
    const z = st.zone;
    ov.innerHTML = `<div class="ex-in">
      <header class="ex-top"><button class="icon-btn" data-fermer aria-label="Fermer l’exploration">✕</button>
        <div class="ex-tt"><span class="eyebrow">${st.mode === 'etude' ? 'Exploration de secteur' : 'Explorer cette zone'}</span><b>${esc(z.nom)}</b><span class="muted small">${esc(z.com || '')}${st.mode === 'etude' ? '' : ' · rayon ' + X().RAYON + ' m'}</span></div>
        <div class="ex-etat" id="ex-etat" role="status" aria-live="polite"></div>
        <button class="btn ghost" id="ex-relancer" hidden>Relancer l’exploration</button></header>
      <div class="ex-vues" role="tablist" aria-label="Affichage"><button role="tab" data-vue="liste" class="on">Liste</button><button role="tab" data-vue="carte">Carte</button></div>
      <div class="ex-body"><section class="ex-panneau" id="ex-panneau" aria-label="Micro-emplacements"></section>
        <div class="ex-carte"><div id="ex-map" aria-label="Carte des micro-emplacements"></div>
          <div class="ex-fonds"><button data-fond="photo" class="on">Photo aérienne</button><button data-fond="plan">Plan</button></div>
          <div class="ex-leg"><span><i class="lv fort"></i>potentiel fort</span><span><i class="lv moyen"></i>moyen</span><span><i class="lv faible"></i>faible</span><span><i class="lv crm"></i>déjà au CRM</span>${st.mode === 'etude' ? '<span><i class="lv sig"></i>signal</span><span><i class="lv brume"></i>non exploré</span>' : ''}</div></div></div></div>`;
    ov.querySelector('[data-fermer]').addEventListener('click', fermer);
    ov.querySelector('#ex-relancer').addEventListener('click', async () => {
      if (!await GA.ui.confirmBox('Relancer l’exploration', 'Interroger à nouveau les sources pour cette zone ? L’exploration actuelle et vos décisions restent enregistrées.', 'Relancer')) return;
      ouvrir(st.zone.id, { relancer: true });
    });
    ov.querySelectorAll('[data-vue]').forEach(b => b.addEventListener('click', () => {
      st.vue = b.dataset.vue; ov.querySelectorAll('[data-vue]').forEach(x => x.classList.toggle('on', x === b));
      ov.querySelector('.ex-body').dataset.vue = st.vue; if (carte) setTimeout(() => carte.invalidateSize(), 50);
    }));
    ov.querySelector('.ex-body').dataset.vue = 'liste';
    initCarte();
    rendreTout();
  }

  /* ---------- Carte (Leaflet, déjà chargée par l'application) ---------- */
  const FONDS = {
    photo: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg',
    plan: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png',
  };
  function initCarte() {
    if (!window.L) return;
    const z = st.zone;
    carte = L.map(ov.querySelector('#ex-map'), { zoomControl: true, attributionControl: true }).setView([z.lat, z.lon], 16);
    if (st.mode === 'etude') carte.fitBounds([[st.bbox.s, st.bbox.w], [st.bbox.n, st.bbox.e]], { padding: [20, 20] });
    let fond = L.tileLayer(FONDS.photo, { maxZoom: 19, attribution: 'IGN Géoplateforme' }).addTo(carte);
    ov.querySelectorAll('[data-fond]').forEach(b => b.addEventListener('click', () => {
      carte.removeLayer(fond); fond = L.tileLayer(FONDS[b.dataset.fond], { maxZoom: 19, attribution: 'IGN Géoplateforme' }).addTo(carte);
      ov.querySelectorAll('[data-fond]').forEach(x => x.classList.toggle('on', x === b));
    }));
    if (st.mode === 'etude') {
      L.rectangle([[st.bbox.s, st.bbox.w], [st.bbox.n, st.bbox.e]], { color: '#ffffff', weight: 2.5, dashArray: '6 6', fill: false, interactive: false }).addTo(carte);
      brume = L.layerGroup().addTo(carte); cellules = []; signaux = L.layerGroup().addTo(carte); nSignaux = 0;
    } else L.circle([z.lat, z.lon], { radius: X().RAYON, color: '#ffffff', weight: 2, dashArray: '6 6', fill: false }).addTo(carte);
    couche = L.layerGroup().addTo(carte); marqueurs = {};
    // Dossiers CRM déjà ouverts dans la zone : on les voit pour ne pas les redécouvrir.
    for (const p of GA.store.prospects || []) {
      if (p.lat == null) continue;
      if (st.mode === 'etude' ? !(p.lat >= st.bbox.s && p.lat <= st.bbox.n && p.lon >= st.bbox.w && p.lon <= st.bbox.e) : GA.sourcing.dist(z.lat, z.lon, p.lat, p.lon) > X().RAYON + 200) continue;
      L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'ex-crm', html: '', iconSize: [14, 14] }), title: 'Dossier CRM : ' + p.nom })
        .bindTooltip('Dossier CRM : ' + esc(p.nom)).on('click', () => GA.app.openProspect(p.id)).addTo(carte);
    }
  }
  // Brouillard : une cellule non explorée est voilée ; il se dissipe quand elle est explorée, puis disparaît quand elle est vérifiée.
  const COUL_SIG = { restauration: '#d9432a', grande_surface: '#2f6fd8', station: '#d9962b', loisirs: '#7d6bd6', commerce: '#6a6e62', concurrence: '#8a1f12', zone_activite: '#1d2a1c' };
  function majBrume() {
    if (!carte || st.mode !== 'etude' || !st.row) return;
    const t = st.row.etat || {}, cs = t.cellules || [];
    if (cs.length && cellules.length !== cs.length) {
      brume.clearLayers();
      cellules = cs.map(c => L.rectangle([[c.s, c.w], [c.n, c.e]], { stroke: true, color: '#1d2a1c', weight: 0.6, opacity: 0.25, fillColor: '#1d2a1c', fillOpacity: 0.62, interactive: false, className: 'ex-brume' }).addTo(brume));
    }
    cs.forEach((c, k) => { const r = cellules[k]; if (r) r.setStyle({ fillOpacity: c.st === 2 ? 0 : c.st === 1 ? 0.2 : 0.62, opacity: c.st === 2 ? 0.12 : 0.25 }); });
    const sig = t.signaux || [];
    for (let i = nSignaux; i < sig.length; i++) {
      const [la, lo, cat, nom] = sig[i];
      const m = L.circleMarker([la, lo], { radius: cat === 'zone_activite' ? 7 : 4, color: '#ffffff', weight: 1.2, fillColor: COUL_SIG[cat] || '#6a6e62', fillOpacity: 0.95, className: nSignaux ? 'ex-sig-new' : '' });
      if (nom) m.bindTooltip(esc(nom) + ' · ' + esc(cat.replace('_', ' ')));
      m.addTo(signaux);
    }
    nSignaux = sig.length;
  }
  function majCarte(liste) {
    if (!carte) return;
    majBrume();
    const initial = !st.connus; st.connus = st.connus || new Set();
    const vus = new Set();
    liste.forEach((p, i) => {
      const k = cle(p); vus.add(k);
      const niv = p.dims.potentiel.niveau, on = st.sel && st.sel === k, dec = p.decision === 'retenu' ? ' garde' : p.decision === 'ecarte' ? ' ecarte' : '';
      const html = `<span>${i + 1}</span>`, neuf = !initial && !st.connus.has(k), cls = `ex-pin ${niv}${on ? ' on' : ''}${dec}${neuf ? ' pop' : ''}`;
      st.connus.add(k);
      let m = marqueurs[k];
      if (!m) {
        m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: cls, html, iconSize: [28, 28] }), title: p.nom, keyboard: true })
          .bindTooltip(esc(p.nom)).on('click', () => { st.sel = k; rendreTout(); }).addTo(couche);
        marqueurs[k] = m;
      } else m.setIcon(L.divIcon({ className: cls, html, iconSize: [28, 28] }));
      m.setZIndexOffset(on ? 1000 : 0);
    });
    Object.keys(marqueurs).forEach(k => { if (!vus.has(k)) { couche.removeLayer(marqueurs[k]); delete marqueurs[k]; } });
  }

  /* ---------- Liste ---------- */
  function cle(p) { return p.cle || p.id || (p.lat + ',' + p.lon); }
  function trier(pistes) {
    const k = st.tri;
    const val = p => k === 'potentiel' ? p.dims.potentiel.note : k === 'information' ? p.dims.information.part : NIV[p.dims[k].niveau] * 100 + p.dims.potentiel.note / 100;
    return pistes.filter(p => st.filtre === 'tous' || (st.filtre === 'tester' ? X().NATURES[p.nature].tester : st.filtre === 'gardees' ? p.decision === 'retenu' : p.nature === st.filtre))
      .sort((a, b) => (a.decision === 'ecarte') - (b.decision === 'ecarte') || val(b) - val(a));
  }
  function pastilles(p) {
    return `<span class="ex-dims">${DIMS.map(([k, lab, c]) => `<i class="dm ${p.dims[k].niveau}" title="${esc(lab)} : ${NIV_LAB[p.dims[k].niveau]}">${c}</i>`).join('')}</span>`;
  }
  function etatHtml() {
    const e = st.etat;
    if (st.erreur) return `<span class="ex-err">Exploration interrompue : ${esc(st.erreur)}</span>`;
    if (!e) return '<span class="ex-spin" aria-hidden="true"></span><span>Préparation…</span>';
    return `${e.fini ? '<span class="ex-ok" aria-hidden="true">✓</span>' : '<span class="ex-spin" aria-hidden="true"></span>'}<span>${esc(e.etape)}</span>`;
  }
  function listeHtml(liste) {
    const e = st.etat, total = e ? e.pistes.length : 0;
    const so = e && e.sources && e.sources.osm;
    const osmKo = so && (st.mode === 'etude' ? (so.blocs_indispo || []).length > 0 && e.fini : !so.ok);
    return `<div class="ex-tools">
        <label class="ex-tri"><span>Classer par</span><select id="ex-tri">${DIMS.map(([k, lab]) => `<option value="${k}" ${st.tri === k ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select></label>
        <div class="ex-chips" role="group" aria-label="Filtrer">${FILTRES.map(([k, lab]) => `<button class="chip ${st.filtre === k ? 'on' : ''}" data-f="${k}">${esc(lab)}</button>`).join('')}</div></div>
      <p class="ex-note">Six dimensions séparées, sans note globale. Le potentiel commercial privilégie l’activité du soir (70 % des pizzas de Baillet vendues après 18 h) sans écarter les autres profils.</p>
      ${osmKo ? `<div class="bandeau warn small">${st.mode === 'etude' ? `OpenStreetMap n’a pas répondu pour ${so.blocs_indispo.length} bloc(s), même après un nouvel essai : ces cellules restent non découvertes.` : `OpenStreetMap n’a pas répondu (${esc(so.erreur || '')}) : seules les données locales sont affichées. Relancez l’exploration plus tard.`}</div>` : ''}
      ${!total && !(e && e.fini) && !st.erreur && st.mode !== 'etude' ? `<div class="ex-attente"><span class="ex-spin" aria-hidden="true"></span><div><b>Recherche des parkings, enseignes, stations et accès de la zone</b><span class="muted small">OpenStreetMap répond en 10 à 30 secondes. Les pistes s’afficheront ici et sur la carte ; les vérifications (route, PLU, propriétaire) suivent une à une, pendant que vous consultez les premières.</span></div></div>` : ''}
      ${!total && st.mode === 'etude' && !(e && e.fini) ? '<div class="ex-attente"><span class="ex-spin" aria-hidden="true"></span><div><b>Le serveur explore le secteur, cellule par cellule</b><span class="muted small">Les micro-emplacements apparaissent ici et sur la carte au fur et à mesure. Vous pouvez quitter cet écran ou fermer l’application : l’exploration continue.</span></div></div>' : ''}
      ${!total && e && e.fini ? `<div class="empty-state"><p>Les sources ne permettent pas d’identifier un emplacement précis ici.</p><p class="muted">Ce qui manque : parkings, enseignes ou stations cartographiés dans un rayon de ${X().RAYON} m. Vérification proposée : un passage sur place pour repérer parkings, entrées et commerces ouverts le soir, puis « + Emplacement » sur la carte.</p></div>` : ''}
      <ol class="ex-list">${liste.map((p, i) => `<li><button class="ex-row${p.decision === 'ecarte' ? ' off' : ''}" data-k="${esc(cle(p))}">
        <span class="ex-rang ${p.dims.potentiel.niveau}">${i + 1}</span>
        <span class="ex-rt"><b>${esc(p.nom)}</b><span class="muted small">${esc(X().NATURES[p.nature].lab)}${X().NATURES[p.nature].tester ? ' · <em>à tester</em>' : ''}${p.decision === 'retenu' ? ' · <strong class="ex-g">gardée</strong>' : p.decision === 'ecarte' ? ' · écartée' : ''}</span>${pastilles(p)}</span>
        <span class="ex-pot"><b>${p.dims.potentiel.note}</b><small>potentiel</small></span></button></li>`).join('')}</ol>
      ${total ? `<p class="muted small">${total} micro-emplacement(s) dans la zone${liste.length !== total ? ', ' + liste.length + ' affiché(s)' : ''}. Rien n’est ajouté au CRM sans votre décision.</p>` : ''}`;
  }

  /* ---------- Fiche ---------- */
  function ficheHtml(p) {
    const N = X().NATURES[p.nature], F = p.faits || [];
    const acteurs = st.acteurs[p.id];
    const ROLE = { proprietaire: 'Propriétaire', exploitant: 'Exploitant', gestionnaire: 'Gestionnaire', collectivite: 'Collectivité', enseigne: 'Enseigne' };
    const interloc = [];
    const fg = F.find(f => f.k === 'gestionnaire'), fp = F.find(f => f.k === 'proprietaire');
    if (fg && fg.cert !== 'inconnu') interloc.push(['Exploitant ou gestionnaire', fg.val, fg.cert, fg.src]);
    if (p.parcelle && p.parcelle.proprietaires && p.parcelle.proprietaires.length) p.parcelle.proprietaires.forEach(o => interloc.push(['Propriétaire foncier', o.nom + (o.forme ? ' (' + o.forme + ')' : ''), 'probable', 'DGFiP, parcelle ' + p.parcelle.idu]));
    else if (fp) interloc.push(['Propriétaire foncier', fp.val, fp.cert, fp.src]);
    const itin = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`;
    return `<div class="ex-fiche">
      <button class="link" data-retour>← Toutes les pistes</button>
      <div class="ex-fh"><div><span class="eyebrow">${esc(N.lab)}${N.tester ? ' · typologie à tester' : ''}</span><h2>${esc(p.nom)}</h2>
        <span class="muted small">${esc([p.commune, p.parcelle && p.parcelle.adresse].filter(Boolean).join(' · ') || st.zone.com || '')} · ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</span></div>
        <div class="ex-pot big"><b>${p.dims.potentiel.note}</b><small>potentiel</small></div></div>
      <div class="ex-acts">
        <button class="btn ${p.decision === 'retenu' ? 'on' : 'primary'}" data-dec="retenu">${p.decision === 'retenu' ? '✓ Gardée' : 'Garder cette piste'}</button>
        <button class="btn" data-dec="ecarte">${p.decision === 'ecarte' ? 'Écartée' : 'Écarter'}</button>
        <button class="btn" data-crm ${p.decision === 'ecarte' ? 'disabled' : ''}>Créer l’opportunité CRM</button>
        <a class="btn ghost" href="${itin}" target="_blank" rel="noopener">Itinéraire</a></div>
      <h3 class="ex-h3">Pourquoi cet emplacement</h3>
      <div class="ex-dgrid">${DIMS.map(([k, lab]) => { const x = p.dims[k]; return `<div class="ex-dim ${x.niveau}"><span class="ex-dl">${esc(lab)}</span><b>${NIV_LAB[x.niveau]}${k === 'potentiel' ? ' · ' + x.note + '/100' : ''}</b><span class="ex-dt">${esc(x.texte || '')}</span><span class="ex-c ${CERT_CLS[x.cert] || 'in'}">${esc(X().CERT[x.cert] || x.cert)}</span></div>`; }).join('')}</div>
      <h3 class="ex-h3">Ce que l’on sait</h3>
      <dl class="ex-faits">${F.map(f => `<div><dt>${esc(f.lab)}</dt><dd>${esc(f.val)}<span class="ex-c ${CERT_CLS[f.cert]}">${esc(X().CERT[f.cert])}</span>${f.src ? `<small>${esc(f.src)}</small>` : ''}</dd></div>`).join('')}</dl>
      <h3 class="ex-h3">Prochaines vérifications</h3>
      <ul class="ex-verifs">${(p.verifs || []).map(v => `<li>${esc(v)}</li>`).join('')}</ul>
      <h3 class="ex-h3">Interlocuteurs potentiels</h3>
      <ul class="ex-inter">${interloc.map(([r, n, c, s]) => `<li><b>${esc(r)}</b> · ${esc(n)} <span class="ex-c ${CERT_CLS[c] || 'in'}">${esc(X().CERT[c] || c)}</span><small>${esc(s || '')}</small></li>`).join('') || '<li class="muted">Aucun interlocuteur identifié pour l’instant.</li>'}
        ${acteurs ? acteurs.map(a => `<li><b>${esc(ROLE[a.role] || a.role)}</b> · ${esc(a.nom)} <span class="ex-c ${a.certitude === 'verifie' ? 'ok' : a.certitude === 'probable' ? 'pb' : 'es'}">${esc(a.certitude === 'hypothese' ? 'Hypothèse' : X().CERT[a.certitude] || a.certitude)}</span><small>${esc(a.source || '')}</small></li>`).join('') : ''}</ul>
      ${p.id && !acteurs ? '<button class="btn" data-acteurs>Identifier les acteurs (SIRENE, cadastre, commune)</button>' : ''}
      <p class="muted small">Disponibilité de l’espace, autorisation et conformité au PLU ne sont jamais considérées comme acquises : elles se vérifient sur place et auprès des interlocuteurs.</p></div>`;
  }

  function objetSourcing(p) {
    const N = X().NATURES[p.nature];
    return { id: p.id, etude_id: st.etat.etude.id, nom: p.nom, lat: p.lat, lon: p.lon, typologie: N.typo, adresse: p.adresse || '', commune: p.commune || (p.parcelle && p.parcelle.commune) || '',
      prescore: p.dims.potentiel.note, dims: p.dims, raison: 'Exploration de zone ' + st.zone.id + ' : ' + DIMS.map(([k, lab]) => lab.toLowerCase() + ' ' + NIV_LAB[p.dims[k].niveau].toLowerCase()).join(', '),
      ev: {}, infos: { osm: p.tags || {} } };
  }

  /* ---------- Rendu et événements ---------- */
  function rendreTout() {
    if (!st || !ov || ov.hidden) return;
    const et = ov.querySelector('#ex-etat'); if (et) et.innerHTML = etatHtml();
    const rel = ov.querySelector('#ex-relancer'); if (rel) rel.hidden = !(st.etat && st.etat.reutilisee);
    const pistes = st.etat ? st.etat.pistes : [];
    const liste = trier(pistes);
    const pan = ov.querySelector('#ex-panneau');
    const p = st.sel && pistes.find(x => cle(x) === st.sel);
    const scroll = pan.scrollTop;
    pan.innerHTML = p ? ficheHtml(p) : (st.mode === 'etude' ? decouverteHtml() : '') + listeHtml(liste);
    if (!p) pan.scrollTop = scroll;
    majCarte(liste);
    lier(pan, p);
  }
  function lier(pan, p) {
    const rl = pan.querySelector('[data-relancer]'); if (rl) rl.addEventListener('click', async () => {
      if (!await GA.ui.confirmBox('Relancer l’exploration', 'Explorer à nouveau cette zone sur le serveur ? L’exploration actuelle et vos décisions restent enregistrées.', 'Relancer')) return;
      ouvrir(st.row.params.zone_id, { relancer: true });
    });
    const pz = pan.querySelector('[data-pause]'); if (pz) pz.addEventListener('click', async () => { if (await run(() => GA.sourcing.pause(st.etudeId), 'Exploration mise en pause : elle s’arrête après l’étape en cours')) { await chargerEtude(st); rendreTout(); } });
    const rp = pan.querySelector('[data-reprendre]'); if (rp) rp.addEventListener('click', async () => { if (await run(() => GA.sourcing.reprendre(st.etudeId), 'Exploration relancée : le serveur reprend là où elle s’était arrêtée')) { await chargerEtude(st); rendreTout(); const s = st; if (!s.suivi) { s.suivi = true; } } });
    const tri = pan.querySelector('#ex-tri'); if (tri) tri.addEventListener('change', e => { st.tri = e.target.value; rendreTout(); });
    pan.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { st.filtre = b.dataset.f; rendreTout(); }));
    pan.querySelectorAll('.ex-row').forEach(b => b.addEventListener('click', () => {
      st.sel = b.dataset.k; rendreTout(); pan.scrollTop = 0;
      const x = (st.etat.pistes || []).find(q => cle(q) === st.sel); if (x && carte) carte.panTo([x.lat, x.lon]);
    }));
    const ret = pan.querySelector('[data-retour]'); if (ret) ret.addEventListener('click', () => { st.sel = null; rendreTout(); });
    if (!p) return;
    pan.querySelectorAll('[data-dec]').forEach(b => b.addEventListener('click', async () => {
      if (!p.id) { GA.ui.toast('Cette piste n’est pas encore enregistrée : patientez quelques secondes.', 'err'); return; }
      const dec = p.decision === b.dataset.dec ? '' : b.dataset.dec;
      const ok = await run(() => GA.sourcing.decider(st.etat.etude.id, p.id, dec, dec === 'ecarte' ? 'Écartée lors de l’exploration de zone' : ''), dec === 'retenu' ? 'Piste gardée' : dec === 'ecarte' ? 'Piste écartée' : 'Décision retirée');
      if (ok) { p.decision = dec; rendreTout(); }
    }));
    const ac = pan.querySelector('[data-acteurs]'); if (ac) ac.addEventListener('click', async () => {
      ac.disabled = true;
      const r = await run(() => GA.sourcing.identifierActeurs(objetSourcing(p), t => { ac.textContent = t; }));
      if (r) { st.acteurs[p.id] = r; rendreTout(); } else { ac.disabled = false; ac.textContent = 'Identifier les acteurs (SIRENE, cadastre, commune)'; }
    });
    const crm = pan.querySelector('[data-crm]'); if (crm) crm.addEventListener('click', async () => {
      if (!p.id) return;
      if (!await GA.ui.confirmBox('Créer l’opportunité CRM', `Créer le dossier « ${p.nom} » dans le CRM, au statut « À découvrir », avec les éléments de l’exploration et les interlocuteurs identifiés ?`, 'Créer le dossier')) return;
      const dossier = await run(() => GA.sourcing.creerDossier(objetSourcing(p), st.acteurs[p.id] || []), 'Opportunité CRM créée');
      if (dossier) { p.decision = 'retenu'; await GA.app.reload().catch(() => {}); rendreTout(); }
    });
  }

  return { ouvrir, ouvrirEtude, fermer };
})();
