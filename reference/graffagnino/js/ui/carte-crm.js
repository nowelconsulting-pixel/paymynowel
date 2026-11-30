/* Carte › mode « Opportunités CRM » — chargé DANS le cadre de la carte par js/ui/map-view.js, après carte-ajouts.js.
   carte/carte.html n'est pas modifiée. Ce mode masque réellement tout le reste (zones, études, réseau, pilote, panneau des zones) :
   les marqueurs CRM vivent dans leurs propres plans Leaflet, les autres plans sont cachés le temps du mode, rien n'est supprimé.
   Données : uniquement les dossiers déjà chargés par l'application depuis Supabase (droits d'accès inchangés) ; aucune écriture
   pendant le filtrage. Tournée : sélection, ordre estimé à vol d'oiseau, itinéraire, fiches une à une. */
(function () {
  if (window.__gaCrm) return;
  const GA = window.parent && window.parent.GA;
  if (!GA || typeof map === 'undefined') return;
  const esc = GA.ui.esc, fmtDate = GA.ui.fmtDate;
  const LS_MODE = 'ga.carte.mode', LS_F = 'ga.carte.filtres.v1', LS_T = 'ga.carte.tournee.v1';
  const lire = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const VIDE = { etapes: [], reperes: [], potentiels: [], typos: [], resp: [], actions: [] };
  let mode = lire(LS_MODE, 'complete'), F = Object.assign(JSON.parse(JSON.stringify(VIDE)), lire(LS_F, {})), tournee = lire(LS_T, []), parcours = null;

  /* ---------- Styles (identité « Four à bois ») ---------- */
  const font = document.createElement('link'); font.rel = 'stylesheet';
  font.href = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght,SOFT@9..144,600,100&family=Inter:wght@400;600;700&display=swap';
  document.head.appendChild(font);
  const css = document.createElement('style');
  css.textContent = `
  :root{--gc-ink:#1d2a1c;--gc-mute:#6a6e62;--gc-faint:#9c9a8f;--gc-line:#e9e3d8;--gc-bg:#faf8f4;--gc-card:#fff;--gc-green:#2c5e24;--gc-gold:#d9962b;--gc-tomato:#d9432a}
  .ga-mode{display:flex;background:#fff;border:1px solid #d9d2c4;border-radius:10px;padding:3px;box-shadow:0 2px 8px #1d2a1c22;flex:none}
  .ga-mode button{border:0;background:none;border-radius:7px;padding:0 11px;height:28px;font:600 12.5px Inter,system-ui,sans-serif;color:var(--gc-mute);cursor:pointer;white-space:nowrap}
  .ga-mode button.on{background:var(--gc-green);color:#fff}
  body.ga-crm #side,body.ga-crm .leaflet-control-layers,body.ga-crm #status{display:none!important}
  body.ga-crm .leaflet-overlay-pane,body.ga-crm .leaflet-marker-pane,body.ga-crm .leaflet-shadow-pane,body.ga-crm .leaflet-tooltip-pane{display:none!important}
  body.ga-crm .ga-add{display:none}
  .gc-panel{position:absolute;z-index:1000;right:12px;top:58px;bottom:24px;width:350px;display:flex;flex-direction:column;background:var(--gc-bg);border:1px solid var(--gc-line);border-radius:18px;box-shadow:0 18px 40px -14px #1d2a1c55;font:13px/1.45 Inter,system-ui,sans-serif;color:var(--gc-ink);overflow:hidden}
  .gc-panel[hidden]{display:none!important}
  .gc-head{padding:14px 16px 10px;border-bottom:1px solid var(--gc-line);background:#fff;display:grid;gap:2px}
  .gc-head b{font:600 19px/1.15 Fraunces,Georgia,serif}
  .gc-head small{color:var(--gc-mute)}
  .gc-tog{display:none}
  .gc-body{overflow:auto;padding:10px 14px 16px;display:grid;gap:12px;align-content:start}
  .gc-g h4{margin:0 0 6px;font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--gc-faint)}
  .gc-chips{display:flex;flex-wrap:wrap;gap:5px}
  .gc-chip{border:1px solid var(--gc-line);background:#fff;border-radius:999px;padding:4px 10px;font:600 12px Inter,system-ui,sans-serif;color:var(--gc-ink);cursor:pointer;display:inline-flex;gap:6px;align-items:center}
  .gc-chip i{width:9px;height:9px;border-radius:50%;background:var(--c,#999);display:inline-block}
  .gc-chip span{color:var(--gc-faint);font-weight:600}
  .gc-chip.on{background:var(--gc-green);border-color:var(--gc-green);color:#fff}
  .gc-chip.on span{color:#dfe9da}
  .gc-chip:disabled{opacity:.45;cursor:default}
  .gc-reset{border:0;background:none;color:var(--gc-green);font:600 12.5px Inter,sans-serif;cursor:pointer;padding:0;justify-self:start}
  .gc-list{display:grid;gap:6px}
  .gc-it{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;background:#fff;border:1px solid var(--gc-line);border-radius:12px;padding:8px 10px;cursor:pointer}
  .gc-it:hover{border-color:#d4ccbd}
  .gc-it .t,.gc-it .s{display:block}
  .gc-it .t{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .gc-it .s{color:var(--gc-mute);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .gc-it input{width:18px;height:18px;accent-color:var(--gc-green)}
  .gc-dot{width:12px;height:12px;border-radius:50%;background:var(--c);border:2px solid #fff;box-shadow:0 0 0 1px #0002}
  .gc-tour{background:#fff;border:1px solid var(--gc-line);border-radius:14px;padding:12px;display:grid;gap:8px}
  .gc-tour b{font:600 15px Fraunces,Georgia,serif}
  .gc-btns{display:flex;flex-wrap:wrap;gap:6px}
  .gc-btn{border:1px solid var(--gc-line);background:#fff;border-radius:10px;padding:7px 11px;font:600 12.5px Inter,sans-serif;color:var(--gc-ink);cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:5px}
  .gc-btn.p{background:var(--gc-green);border-color:var(--gc-green);color:#fff}
  .gc-btn:disabled{opacity:.45;cursor:default}
  .gc-note{color:var(--gc-mute);font-size:12px;margin:0}
  .gc-legend{display:grid;gap:5px;font-size:12px;color:var(--gc-mute)}
  .gc-legend div{display:flex;gap:8px;align-items:center}
  details.gc-g summary{cursor:pointer;font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--gc-faint);font-weight:700}
  /* Marqueurs */
  .gc-m{width:20px;height:20px;border-radius:50%;background:var(--c);border:2.5px solid #fff;box-shadow:0 2px 6px #1d2a1c55;position:relative;box-sizing:border-box;display:grid;place-items:center;color:#fff;font:800 11px Inter,sans-serif}
  .gc-m.belle{box-shadow:0 0 0 3px var(--gc-gold),0 2px 6px #1d2a1c55}
  .gc-m.win{width:26px;height:26px;font-size:13px}
  .gc-m.off{opacity:.55;width:16px;height:16px}
  .gc-m.due::after{content:"";position:absolute;top:-4px;right:-4px;width:9px;height:9px;border-radius:50%;background:var(--gc-tomato);border:2px solid #fff}
  .gc-m.sel{outline:3px solid #1d2a1c;outline-offset:1px}
  .gc-num{position:absolute;top:-13px;left:50%;transform:translateX(-50%);background:#1d2a1c;color:#fff;border-radius:999px;font:800 10px Inter,sans-serif;padding:1px 5px}
  .gc-cl{width:38px;height:38px;border-radius:50%;background:#fff;border:3px solid var(--gc-green);display:grid;place-items:center;font:800 13px Inter,sans-serif;color:var(--gc-green);box-shadow:0 3px 10px #1d2a1c44;box-sizing:border-box}
  .gc-cl.belle{border-color:var(--gc-gold)}
  .gc-pop{font:13px/1.45 Inter,system-ui,sans-serif;color:var(--gc-ink);min-width:240px;display:grid;gap:5px}
  .gc-pop h3{margin:0;font:600 17px/1.2 Fraunces,Georgia,serif}
  .gc-pop .m{color:var(--gc-mute);font-size:12px}
  .gc-pill{display:inline-block;padding:1px 9px;border-radius:999px;font-size:11.5px;font-weight:700;color:var(--c);background:color-mix(in srgb,var(--c) 12%,#fff);border:1px solid color-mix(in srgb,var(--c) 25%,#fff)}
  .gc-pop dl{margin:2px 0;display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-size:12.5px}
  .gc-pop dt{color:var(--gc-faint)} .gc-pop dd{margin:0}
  .gc-pop .gc-btns{margin-top:4px}
  .leaflet-popup-content-wrapper{border-radius:16px}
  @media (max-width:760px){
    .gc-panel{left:8px;right:8px;width:auto;top:auto;bottom:78px;max-height:66%;border-radius:20px}
    .gc-panel.ferme .gc-body{display:none}
    .gc-tog{display:inline-flex;position:absolute;right:12px;top:12px}
    .ga-mode button{padding:0 8px;font-size:12px}
  }`;
  document.head.appendChild(css);

  /* ---------- Plans dédiés : visibles dans les deux vues, seuls visibles en mode CRM ---------- */
  map.createPane('gaCrm').style.zIndex = 640;
  map.createPane('gaCrmTip').style.zIndex = 660;
  const couche = L.layerGroup([], { pane: 'gaCrm' });
  let marqueurs = {};
  const trace = L.layerGroup([], { pane: 'gaCrm' });

  /* ---------- Sélecteur de vue ---------- */
  const bar = document.querySelector('.ga-bar');
  const sw = document.createElement('div'); sw.className = 'ga-mode'; sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Vue de la carte');
  sw.innerHTML = '<button type="button" data-m="complete">Vue complète</button><button type="button" data-m="crm">Opportunités CRM</button>';
  if (bar) bar.insertBefore(sw, bar.firstChild); else document.getElementById('map').appendChild(sw);
  sw.querySelectorAll('button').forEach(b => b.addEventListener('click', () => basculer(b.dataset.m)));
  const panel = document.createElement('div'); panel.className = 'gc-panel' + (window.innerWidth <= 760 ? ' ferme' : ''); panel.hidden = true;
  document.getElementById('map').appendChild(panel);
  L.DomEvent.disableClickPropagation(panel); L.DomEvent.disableScrollPropagation(panel);

  /* ---------- Règles (uniquement des informations présentes dans le CRM) ---------- */
  const today = () => GA.svc.today();
  const potNiv = p => { const f = GA.pipe.potentiel(p); if (!f) return 'mesurer'; return f.total >= GA.pipe.seuils().potentiel_eleve ? 'fort' : f.total >= 45 ? 'moyen' : 'faible'; };
  const POT = [['fort', 'Fort potentiel'], ['moyen', 'Potentiel intermédiaire'], ['faible', 'Potentiel faible'], ['mesurer', 'Potentiel à mesurer']];
  const ACTIONS = [
    ['contacter', 'À contacter', p => GA.pipe.estOuvert(p) && !p.bloque && GA.pipe.ordre(p.statut) <= 3],
    ['relancer', 'À relancer', p => GA.pipe.enRetard(p) || (GA.pipe.estOuvert(p) && !p.bloque && p.date_relance === today())],
    ['rdv', 'Rendez-vous à organiser ou prévu', p => GA.pipe.estOuvert(p) && /rendez-vous|rdv|visite/i.test(p.prochaine_action || '')],
    ['nego', 'En négociation', p => p.statut === 'negociation' || p.statut === 'accord'],
    ['pause', 'En pause', p => !!p.bloque],
    ['sansaction', 'Sans prochaine action', p => GA.pipe.sansAction(p)],
  ];
  const aRelancer = ACTIONS[1][2];
  const typoLab = k => k ? ((GA.TYPOLOGIES.find(t => t.key === k) || {}).label || k) : 'Non renseignée';
  const respDe = p => p.responsable_id || '__none';
  const passe = (p, sauf) => {
    if (sauf !== 'etapes' && F.etapes.length && !F.etapes.includes(p.statut)) return false;
    if (sauf !== 'reperes' && F.reperes.length && !F.reperes.includes(GA.pipe.categorie(p))) return false;
    if (sauf !== 'potentiels' && F.potentiels.length && !F.potentiels.includes(potNiv(p))) return false;
    if (sauf !== 'typos' && F.typos.length && !F.typos.includes(p.typologie || '')) return false;
    if (sauf !== 'resp' && F.resp.length && !F.resp.includes(respDe(p))) return false;
    if (sauf !== 'actions' && F.actions.length && !F.actions.some(k => ACTIONS.find(a => a[0] === k)[2](p))) return false;
    return true;
  };
  const geo = p => p.lat != null && p.lon != null && isFinite(p.lat) && isFinite(p.lon);

  /* ---------- Marqueurs et regroupement ---------- */
  function icone(p, num) {
    const s = GA.pipe.etape(p.statut), win = p.statut === 'signe' || p.statut === 'installe';
    const cls = ['gc-m', win ? 'win' : '', p.statut === 'abandonne' ? 'off' : '', GA.pipe.categorie(p) === 'belle' ? 'belle' : '', aRelancer(p) ? 'due' : '', num ? 'sel' : ''].join(' ');
    return L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -12],
      html: `<div class="${cls}" style="--c:${s.color}">${p.statut === 'signe' ? '★' : p.statut === 'installe' ? '✓' : ''}${num ? `<span class="gc-num">${num}</span>` : ''}</div>` });
  }
  function regrouper(items) {
    const z = map.getZoom(), R = z >= 16 ? 0 : 42, out = [];
    items.forEach(p => {
      const pt = map.project([p.lat, p.lon], z);
      const c = R && out.find(g => Math.abs(g.x - pt.x) < R && Math.abs(g.y - pt.y) < R);
      if (c) { c.items.push(p); c.x = (c.x * (c.items.length - 1) + pt.x) / c.items.length; c.y = (c.y * (c.items.length - 1) + pt.y) / c.items.length; }
      else out.push({ x: pt.x, y: pt.y, items: [p] });
    });
    return out;
  }
  function dessiner() {
    couche.clearLayers(); trace.clearLayers(); marqueurs = {};
    if (mode !== 'crm') return;
    const vis = visibles().filter(geo);
    regrouper(vis).forEach(g => {
      if (g.items.length === 1) {
        const p = g.items[0], n = tournee.indexOf(p.id) + 1;
        marqueurs[p.id] = L.marker([p.lat, p.lon], { icon: icone(p, n || 0), pane: 'gaCrm', title: p.nom, zIndexOffset: n ? 500 : 0 })
          .bindPopup(() => fiche(p), { maxWidth: 320 }).on('popupopen', e => lierFiche(e.popup.getElement(), p)).addTo(couche);
      } else {
        const ll = map.unproject([g.x, g.y], map.getZoom()), belle = g.items.some(p => GA.pipe.categorie(p) === 'belle');
        L.marker(ll, { pane: 'gaCrm', icon: L.divIcon({ className: '', iconSize: [38, 38], iconAnchor: [19, 19], html: `<div class="gc-cl ${belle ? 'belle' : ''}">${g.items.length}</div>` }) })
          .bindTooltip(g.items.length + ' opportunités proches · cliquer pour zoomer', { pane: 'gaCrmTip' })
          .on('click', () => map.fitBounds(L.latLngBounds(g.items.map(p => [p.lat, p.lon])).pad(0.3), { maxZoom: 17 })).addTo(couche);
      }
    });
    const pts = tournee.map(id => GA.store.prospects.find(p => p.id === id)).filter(p => p && geo(p));
    if (pts.length > 1) L.polyline(pts.map(p => [p.lat, p.lon]), { pane: 'gaCrm', color: '#2c5e24', weight: 3, opacity: .7, dashArray: '6 8', interactive: false }).addTo(trace);
  }
  map.on('zoomend', () => { if (mode === 'crm') dessiner(); });

  /* ---------- Fiche synthétique ---------- */
  const itineraire = p => /iPhone|iPad|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document
    ? `https://maps.apple.com/?daddr=${p.lat},${p.lon}` : `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`;
  function fiche(p) {
    const s = GA.pipe.etape(p.statut), k = GA.pipe.categorie(p), c = k && GA.pipe.CATEGORIES[k], pot = GA.pipe.potentiel(p);
    const pr = GA.pipe.principal(p), u = GA.store.users.find(x => x.id === p.responsable_id);
    const due = aRelancer(p), n = tournee.indexOf(p.id) + 1;
    return `<div class="gc-pop"><h3>${esc(p.nom)}</h3><div class="m">${esc([p.adresse, p.commune].filter(Boolean).join(', ') || 'Adresse non renseignée')}</div>
      <div><span class="gc-pill" style="--c:${s.color}">${esc(s.label)}</span> ${c ? `<span class="gc-pill" style="--c:${c.color}">${esc(c.label)}</span>` : ''}</div>
      <dl>${pot ? `<dt>Potentiel</dt><dd>${pot.total}/100 <span class="m">(${esc(pot.source)})</span></dd>` : '<dt>Potentiel</dt><dd class="m">à mesurer</dd>'}
        <dt>Interlocuteur</dt><dd>${pr ? esc(pr.nom || pr.entreprise) + (pr.telephone ? ` · <a href="tel:${esc(pr.telephone.replace(/\s/g, ''))}">${esc(pr.telephone)}</a>` : '') : '<span class="m">à identifier</span>'}</dd>
        <dt>Prochaine action</dt><dd>${p.prochaine_action ? esc(p.prochaine_action) : '<span class="m">à définir</span>'}</dd>
        <dt>Relance</dt><dd>${p.date_relance ? (due ? '<b style="color:#d9432a">' + fmtDate(p.date_relance) + ' · à relancer</b>' : fmtDate(p.date_relance)) : '<span class="m">—</span>'}</dd>
        <dt>Responsable</dt><dd>${u ? esc(u.nom) : '<span class="m">non attribué</span>'}</dd></dl>
      <div class="gc-btns"><button class="gc-btn p" data-ouvrir>Ouvrir le dossier</button><a class="gc-btn" href="${itineraire(p)}" target="_blank" rel="noopener">Itinéraire ↗</a>
        <button class="gc-btn" data-tour>${n ? 'Retirer de la tournée' : '+ Tournée'}</button></div></div>`;
  }
  function lierFiche(el, p) {
    if (!el) return;
    const o = el.querySelector('[data-ouvrir]'); if (o) o.onclick = () => GA.panel.open(p.id);
    const t = el.querySelector('[data-tour]'); if (t) t.onclick = () => { basculerTournee(p.id); map.closePopup(); };
  }

  /* ---------- Tournée ---------- */
  function basculerTournee(id) {
    const i = tournee.indexOf(id);
    if (i >= 0) tournee.splice(i, 1); else tournee.push(id);
    ecrire(LS_T, tournee); rendre();
  }
  const dist = (a, b) => { const R = Math.PI / 180, x = (b.lon - a.lon) * R * Math.cos((a.lat + b.lat) / 2 * R), y = (b.lat - a.lat) * R; return Math.sqrt(x * x + y * y) * 6371; };
  function depart() { const l = (GA.store.sites || []).find(s => s.type === 'laboratoire' && s.lat != null); return l ? { lat: l.lat, lon: l.lon, nom: l.nom } : null; }
  function optimiser() {
    const pts = tournee.map(id => GA.store.prospects.find(p => p.id === id)).filter(p => p && geo(p));
    if (pts.length < 3) return;
    let cur = depart() || pts[0]; const reste = pts.slice(), ordre = [];
    while (reste.length) { reste.sort((a, b) => dist(cur, a) - dist(cur, b)); cur = reste.shift(); ordre.push(cur); }
    // Amélioration 2-opt (quelques passes) : décroise les trajets.
    const tot = o => o.reduce((s, p, i) => s + (i ? dist(o[i - 1], p) : (depart() ? dist(depart(), p) : 0)), 0);
    for (let k = 0, mieux = true; mieux && k < 30; k++) { mieux = false;
      for (let i = 0; i < ordre.length - 1; i++) for (let j = i + 1; j < ordre.length; j++) {
        const essai = ordre.slice(0, i).concat(ordre.slice(i, j + 1).reverse(), ordre.slice(j + 1));
        if (tot(essai) + 1e-9 < tot(ordre)) { ordre.splice(0, ordre.length, ...essai); mieux = true; } } }
    tournee = ordre.map(p => p.id).concat(tournee.filter(id => !ordre.some(p => p.id === id)));
    ecrire(LS_T, tournee); rendre();
  }
  function lienTournee() {
    const pts = tournee.map(id => GA.store.prospects.find(p => p.id === id)).filter(p => p && geo(p)).slice(0, 10);
    if (!pts.length) return '#';
    const last = pts[pts.length - 1], mid = pts.slice(0, -1).map(p => p.lat + ',' + p.lon).join('|');
    const d = depart();
    return `https://www.google.com/maps/dir/?api=1${d ? `&origin=${d.lat},${d.lon}` : ''}&destination=${last.lat},${last.lon}${mid ? '&waypoints=' + encodeURIComponent(mid) : ''}&travelmode=driving`;
  }
  function ficheSuivante(dir) {
    const ids = tournee.filter(id => GA.store.prospects.some(p => p.id === id));
    if (!ids.length) return;
    parcours = parcours == null ? 0 : Math.max(0, Math.min(ids.length - 1, parcours + dir));
    const p = GA.store.prospects.find(x => x.id === ids[parcours]);
    if (geo(p)) map.flyTo([p.lat, p.lon], Math.max(map.getZoom(), 15), { duration: .5 });
    GA.panel.open(p.id); rendre();
  }

  /* ---------- Panneau ---------- */
  function visibles() { return GA.store.prospects.filter(p => passe(p)); }
  function chips(cle, options) {
    return `<div class="gc-chips">${options.map(([k, l, color]) => {
      const n = GA.store.prospects.filter(p => passe(p, cle) && (cle === 'etapes' ? p.statut === k : cle === 'reperes' ? GA.pipe.categorie(p) === k : cle === 'potentiels' ? potNiv(p) === k : cle === 'typos' ? (p.typologie || '') === k : cle === 'resp' ? respDe(p) === k : ACTIONS.find(a => a[0] === k)[2](p))).length;
      const on = F[cle].includes(k);
      return `<button type="button" class="gc-chip ${on ? 'on' : ''}" data-f="${cle}" data-k="${esc(k)}" ${!n && !on ? 'disabled' : ''}>${color ? `<i style="--c:${color}"></i>` : ''}${esc(l)} <span>${n}</span></button>`;
    }).join('')}</div>`;
  }
  function rendre() {
    if (mode !== 'crm') { panel.hidden = true; dessiner(); return; }
    panel.hidden = false;
    const P = GA.store.prospects, vis = visibles(), g = vis.filter(geo), sans = vis.filter(p => !geo(p));
    const typosDispo = [...new Set(P.map(p => p.typologie || ''))].sort((a, b) => typoLab(a).localeCompare(typoLab(b)));
    const users = GA.store.users.filter(u => P.some(p => p.responsable_id === u.id));
    const actif = Object.keys(VIDE).some(k => F[k].length);
    const ids = tournee.filter(id => P.some(p => p.id === id));
    const ouvert = !panel.classList.contains('ferme');
    panel.innerHTML = `<div class="gc-head"><b>${g.length} opportunité${g.length > 1 ? 's' : ''} sur la carte</b>
        <small>${sans.length ? `${sans.length} dossier${sans.length > 1 ? 's' : ''} filtré${sans.length > 1 ? 's' : ''} sans coordonnées · ` : ''}${P.length} dossiers au total</small>
        <button class="gc-btn gc-tog" data-tog>${ouvert ? 'Réduire' : 'Filtres'}</button></div>
      <div class="gc-body">
        ${ids.length ? `<div class="gc-tour"><b>Tournée · ${ids.length} lieu${ids.length > 1 ? 'x' : ''}</b>
          <p class="gc-note">Ordre estimé à vol d’oiseau${depart() ? ', départ du laboratoire' : ''}. Google Maps calcule le trajet réel (10 étapes au plus).</p>
          <div class="gc-btns">${ids.length > 2 ? '<button class="gc-btn" data-opt>Optimiser l’ordre</button>' : ''}<a class="gc-btn p" href="${lienTournee()}" target="_blank" rel="noopener">Itinéraire de la tournée ↗</a>
            <button class="gc-btn" data-prev ${parcours == null || parcours <= 0 ? 'disabled' : ''}>‹</button><button class="gc-btn" data-next>${parcours == null ? 'Ouvrir les fiches une à une' : `Fiche ${parcours + 1}/${ids.length} ›`}</button>
            <button class="gc-btn" data-vider>Vider</button></div></div>` : ''}
        ${actif ? '<button class="gc-reset" data-reset>Effacer les filtres</button>' : ''}
        <div class="gc-g"><h4>Action commerciale</h4>${chips('actions', ACTIONS.map(a => [a[0], a[1]]))}</div>
        <div class="gc-g"><h4>Étape</h4>${chips('etapes', GA.STATUTS.map(s => [s.key, s.label, s.color]))}</div>
        <div class="gc-g"><h4>Repère</h4>${chips('reperes', Object.entries(GA.pipe.CATEGORIES).map(([k, c]) => [k, c.label, c.color]))}</div>
        <div class="gc-g"><h4>Potentiel géographique</h4>${chips('potentiels', POT)}</div>
        <div class="gc-g"><h4>Typologie</h4>${chips('typos', typosDispo.map(k => [k, typoLab(k)]))}</div>
        <div class="gc-g"><h4>Responsable</h4>${chips('resp', [...users.map(u => [u.id, u.nom]), ['__none', 'Non attribués']])}</div>
        <div class="gc-g"><h4>Sur la carte · cochez pour la tournée</h4><div class="gc-list">${g.sort((a, b) => GA.pipe.rangSignature(b) - GA.pipe.rangSignature(a)).map(p => { const s = GA.pipe.etape(p.statut); return `<div class="gc-it" data-id="${esc(p.id)}"><span class="gc-dot" style="--c:${s.color}"></span>
          <span><span class="t">${esc(p.nom)}</span><span class="s">${esc(s.label)}${p.commune ? ' · ' + esc(p.commune) : ''}${p.prochaine_action ? ' · ' + esc(p.prochaine_action) : ''}</span></span>
          <input type="checkbox" data-sel="${esc(p.id)}" ${tournee.includes(p.id) ? 'checked' : ''} aria-label="Ajouter à la tournée"></div>`; }).join('') || '<p class="gc-note">Aucune opportunité ne correspond à ces filtres.</p>'}</div></div>
        ${sans.length ? `<details class="gc-g"><summary>Non géolocalisés (${sans.length})</summary><p class="gc-note">Ces dossiers restent dans le CRM ; ajoutez une adresse dans la fiche pour les placer sur la carte.</p>
          <div class="gc-list">${sans.map(p => `<div class="gc-it" data-ouvrir="${esc(p.id)}"><span class="gc-dot" style="--c:${GA.pipe.etape(p.statut).color}"></span><span><span class="t">${esc(p.nom)}</span><span class="s">${esc(GA.pipe.etape(p.statut).label)}${p.commune ? ' · ' + esc(p.commune) : ''}</span></span><span class="s">Ouvrir</span></div>`).join('')}</div></details>` : ''}
        <details class="gc-g"><summary>Légende</summary><div class="gc-legend" style="margin-top:8px">
          <div><span class="gc-dot" style="--c:#2f6fd8"></span>Couleur = étape du dossier (celle du Pipeline)</div>
          <div><span class="gc-m win" style="--c:#2f8a3b;display:inline-grid">★</span>Signé · <span class="gc-m win" style="--c:#1e6b34;display:inline-grid">✓</span>Installé</div>
          <div><span class="gc-m belle" style="--c:#2f6fd8;display:inline-grid"></span>Anneau doré : belle opportunité</div>
          <div><span class="gc-m due" style="--c:#2f6fd8;display:inline-grid"></span>Point tomate : à relancer</div>
          <div><span class="gc-m off" style="--c:#8a8f98;display:inline-grid"></span>Atténué : sans suite</div>
          <div><span class="gc-cl" style="width:26px;height:26px;font-size:11px">5</span>Groupe d’opportunités proches : cliquer pour zoomer</div></div></details>
      </div>`;
    panel.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const a = F[b.dataset.f], k = b.dataset.k, i = a.indexOf(k); if (i >= 0) a.splice(i, 1); else a.push(k); ecrire(LS_F, F); rendre(); });
    const r = panel.querySelector('[data-reset]'); if (r) r.onclick = () => { F = JSON.parse(JSON.stringify(VIDE)); ecrire(LS_F, F); rendre(); };
    const tg = panel.querySelector('[data-tog]'); if (tg) tg.onclick = () => { panel.classList.toggle('ferme'); rendre(); };
    panel.querySelectorAll('[data-sel]').forEach(c => { c.onclick = e => e.stopPropagation(); c.onchange = () => basculerTournee(c.dataset.sel); });
    panel.querySelectorAll('.gc-it[data-id]').forEach(it => it.onclick = () => { const p = GA.store.prospects.find(x => x.id === it.dataset.id); if (!p) return; map.flyTo([p.lat, p.lon], Math.max(map.getZoom(), 16), { duration: .5 }); setTimeout(() => ouvrirPopup(p.id), 650); });
    panel.querySelectorAll('[data-ouvrir]').forEach(it => it.onclick = () => GA.panel.open(it.dataset.ouvrir));
    const o = panel.querySelector('[data-opt]'); if (o) o.onclick = optimiser;
    const nx = panel.querySelector('[data-next]'); if (nx) nx.onclick = () => ficheSuivante(1);
    const pv = panel.querySelector('[data-prev]'); if (pv) pv.onclick = () => ficheSuivante(-1);
    const v = panel.querySelector('[data-vider]'); if (v) v.onclick = () => { tournee = []; parcours = null; ecrire(LS_T, tournee); rendre(); };
    dessiner();
  }
  function ouvrirPopup(id) { const m = marqueurs[id]; if (m) m.openPopup(); }

  /* ---------- Bascule de vue ---------- */
  function basculer(m, opts) {
    mode = m === 'crm' ? 'crm' : 'complete'; ecrire(LS_MODE, mode);
    sw.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    document.body.classList.toggle('ga-crm', mode === 'crm');
    map.closePopup();
    if (mode === 'crm') { couche.addTo(map); trace.addTo(map); } else { couche.remove(); trace.remove(); }
    setTimeout(() => {
      map.invalidateSize();
      rendre();
      if (mode === 'crm' && !(opts && opts.garderVue)) { const g = visibles().filter(geo); if (g.length) map.fitBounds(L.latLngBounds(g.map(p => [p.lat, p.lon])).pad(0.2), { maxZoom: 15, paddingTopLeft: [20, 60], paddingBottomRight: window.innerWidth > 760 ? [370, 20] : [10, 220] }); }
    }, 30);
  }

  // Rafraîchissement quand l'application recharge le CRM (après une modification dans une fiche).
  const f0 = window.__gaFiches && window.__gaFiches.refresh;
  if (window.__gaFiches) window.__gaFiches.refresh = function () { if (f0) f0(); if (mode === 'crm') rendre(); };
  window.__gaCrm = { basculer, mode: () => mode, filtrer(f) { F = Object.assign(JSON.parse(JSON.stringify(VIDE)), f || {}); ecrire(LS_F, F); basculer('crm'); }, rendre };
  basculer(mode, { garderVue: false });
})();
