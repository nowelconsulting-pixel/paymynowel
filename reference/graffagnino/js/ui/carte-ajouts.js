/* Ajouts de l'application à la carte verrouillée — chargé DANS le cadre de la carte par js/ui/map-view.js.
   carte/carte.html n'est pas modifiée : ce script utilise la carte Leaflet qu'elle a créée (« map »)
   et dialogue avec l'application (window.parent.GA, même site).
   - barre de recherche d'adresse (géocodeur IGN) ;
   - « + Emplacement » : clic sur la carte → marqueur → création d'une fiche positionnée ;
   - calque « Fiches CRM » : toutes les fiches positionnées, couleur de l'étape, clic → ouvrir la fiche ;
   - calque « Réseau et concurrents » : laboratoires, distributeurs (rayon du malus de proximité), concurrents déclarés ;
   - calque « Étude de sourcing » : lieux d'une étude affichée depuis Opportunités. */
(function () {
  if (window.__gaAjouts) return;
  window.__gaAjouts = true;
  const GA = window.parent && window.parent.GA;
  if (!GA || typeof map === 'undefined') return;
  const GEO = 'https://data.geopf.fr/geocodage';
  const esc = GA.ui.esc;

  /* ---- Styles ---- */
  const css = document.createElement('style');
  css.textContent = `
  .ga-bar{position:absolute;z-index:1001;top:10px;left:50%;transform:translateX(-50%);display:flex;gap:6px;width:min(520px,calc(100% - 120px));font:13px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  .ga-search{position:relative;flex:1}
  .ga-search input{width:100%;box-sizing:border-box;height:36px;border:1px solid #c9ced6;border-radius:8px;padding:0 12px;font-size:14px;box-shadow:0 2px 8px #0002;background:#fff}
  .ga-sugg{position:absolute;top:40px;left:0;right:0;background:#fff;border:1px solid #c9ced6;border-radius:8px;box-shadow:0 6px 18px #0003;overflow:hidden}
  .ga-sugg button{display:block;width:100%;text-align:left;border:0;background:#fff;padding:8px 12px;cursor:pointer;font:inherit}
  .ga-sugg button:hover,.ga-sugg button.on{background:#f1f3f5}
  .ga-add{height:36px;border:0;border-radius:8px;padding:0 14px;background:#263F1F;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 8px #0003;white-space:nowrap}
  .ga-add.on{background:#f08c00}
  .ga-hint{position:absolute;z-index:1001;top:54px;left:50%;transform:translateX(-50%);background:#1d2430;color:#fff;border-radius:6px;padding:5px 10px;font:12.5px system-ui,sans-serif}
  .leaflet-container.ga-adding{cursor:crosshair}
  .ga-pop{font:13px system-ui,sans-serif;min-width:220px}
  .ga-pop b{font-size:14px}
  .ga-pop input{width:100%;box-sizing:border-box;border:1px solid #c9ced6;border-radius:6px;padding:6px 8px;margin:6px 0;font-size:14px}
  .ga-pop .muted{color:#5d6675;font-size:12px}
  .ga-pop button{border:0;border-radius:6px;padding:6px 10px;background:#263F1F;color:#fff;cursor:pointer;font:600 12.5px system-ui,sans-serif;margin-top:4px}
  .ga-pop button.sec{background:#fff;color:#1d2430;border:1px solid #c9ced6}
  .ga-pin{width:16px;height:16px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:2px solid #fff;box-shadow:0 1px 4px #0006}
  @media (max-width:760px){.ga-bar{width:calc(100% - 70px);left:auto;right:10px;transform:none}}`;
  document.head.appendChild(css);

  /* ---- Barre : recherche + ajout ---- */
  const bar = document.createElement('div');
  bar.className = 'ga-bar';
  bar.innerHTML = `<div class="ga-search"><input type="search" placeholder="Rechercher une adresse, une ville, un lieu…" aria-label="Rechercher un lieu"><div class="ga-sugg" hidden></div></div>
    <button class="ga-add" type="button" title="Cliquez ensuite sur la carte pour placer un emplacement">+ Emplacement</button>`;
  document.getElementById('map').appendChild(bar);
  L.DomEvent.disableClickPropagation(bar); L.DomEvent.disableScrollPropagation(bar);
  const input = bar.querySelector('input'), sugg = bar.querySelector('.ga-sugg'), addBtn = bar.querySelector('.ga-add');
  let found = null, items = [], sel = -1, timer = null;

  async function search(q) {
    try {
      const r = await fetch(GEO + '/search?limit=6&q=' + encodeURIComponent(q));
      const d = await r.json();
      return (d.features || []).map(f => ({ label: f.properties.label, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], type: f.properties.type }));
    } catch (e) { return []; }
  }
  function showSugg() {
    sugg.hidden = !items.length;
    sugg.innerHTML = items.map((it, i) => `<button type="button" class="${i === sel ? 'on' : ''}" data-i="${i}">${esc(it.label)}</button>`).join('');
    sugg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => choose(items[+b.dataset.i])));
  }
  function choose(it) {
    if (!it) return;
    sugg.hidden = true; input.value = it.label;
    map.flyTo([it.lat, it.lon], it.type === 'municipality' ? 14 : 18, { duration: 0.8 });
    if (found) map.removeLayer(found);
    found = L.marker([it.lat, it.lon]).addTo(map);
    found.bindPopup(newForm(it.lat, it.lon, it.type === 'municipality' ? '' : it.label)).openPopup();
    bindForm(found, it.lat, it.lon);
  }
  input.addEventListener('input', () => {
    clearTimeout(timer); const q = input.value.trim();
    if (q.length < 3) { items = []; showSugg(); return; }
    timer = setTimeout(async () => { items = await search(q); sel = -1; showSugg(); }, 250);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); showSugg(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); showSugg(); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(items[sel >= 0 ? sel : 0]); }
    else if (e.key === 'Escape') { sugg.hidden = true; }
  });

  /* ---- Ajout d'un emplacement ---- */
  let adding = false, hint = null;
  function setAdding(on) {
    adding = on; addBtn.classList.toggle('on', on); addBtn.textContent = on ? 'Annuler' : '+ Emplacement';
    map.getContainer().classList.toggle('ga-adding', on);
    if (on && !hint) { hint = document.createElement('div'); hint.className = 'ga-hint'; hint.textContent = 'Cliquez sur la carte à l’endroit de l’emplacement'; document.getElementById('map').appendChild(hint); }
    if (!on && hint) { hint.remove(); hint = null; }
  }
  addBtn.addEventListener('click', () => setAdding(!adding));

  function nearestZone(lat, lon) {
    let best = null;
    GA.ZONES.forEach(z => { const d = GA.entreprises.distanceM(lat, lon, z.lat, z.lon); if (!best || d < best.d) best = { z, d }; });
    return best;
  }
  function newForm(lat, lon, label) {
    const nz = nearestZone(lat, lon);
    const zoneTxt = nz && nz.d <= 1500 ? `Zone la plus proche : <b>${esc(nz.z.id)}</b> ${esc(nz.z.nom)} (${nz.d} m)` : 'Hors des 57 zones de l’étude';
    return `<form class="ga-pop" data-new><b>Nouvel emplacement</b>
      <div class="muted" data-addr>${label ? esc(label) : 'Recherche de l’adresse…'}</div>
      <input name="nom" placeholder="Nom de l’emplacement (ex. : parking face à…)" required>
      <div class="muted">${zoneTxt}</div>
      <button type="submit">Créer la fiche</button> <button type="button" class="sec" data-cancel>Annuler</button></form>`;
  }
  async function reverse(lat, lon) {
    try {
      const r = await fetch(`${GEO}/reverse?lat=${lat}&lon=${lon}&limit=1`);
      const f = ((await r.json()).features || [])[0];
      if (f && GA.entreprises.distanceM(lat, lon, f.geometry.coordinates[1], f.geometry.coordinates[0]) < 150)
        return { adresse: f.properties.name || '', commune: f.properties.city || '', label: f.properties.label };
      // Loin de toute adresse (champ, bord de route) : on garde au moins la commune.
      const geom = JSON.stringify({ type: 'Point', coordinates: [lon, lat] });
      const r2 = await fetch('https://apicarto.ign.fr/api/limites-administratives/commune?geom=' + encodeURIComponent(geom));
      const c = ((await r2.json()).features || [])[0];
      return c ? { adresse: '', commune: c.properties.nom_com, label: 'Sans adresse · ' + c.properties.nom_com } : null;
    } catch (e) { return null; }
  }
  function bindForm(marker, lat, lon) {
    let addr = null;
    const onOpen = async () => {
      const el = marker.getPopup().getElement(); if (!el) return;
      const form = el.querySelector('[data-new]'); if (!form || form.dataset.bound) return;
      form.dataset.bound = '1';
      form.querySelector('input').focus();
      form.querySelector('[data-cancel]').addEventListener('click', () => { map.removeLayer(marker); if (marker === found) found = null; });
      reverse(lat, lon).then(a => { addr = a; const t = form.querySelector('[data-addr]'); if (t) t.textContent = a ? a.label : 'Adresse non trouvée'; });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const nom = form.querySelector('input').value.trim();
        if (!nom) { form.querySelector('input').focus(); return; }
        const nz = nearestZone(lat, lon);
        const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Création…';
        const p = await GA.ui.run(() => GA.svc.createProspect({
          nom, lat, lon, zone_id: nz && nz.d <= 1500 ? nz.z.id : '',
          adresse: addr ? addr.adresse : '', commune: addr ? addr.commune : (nz && nz.d <= 1500 ? nz.z.com : ''),
        }), 'Fiche créée : ' + nom);
        if (p) {
          map.removeLayer(marker); if (marker === found) found = null; await GA.app.reload(); GA.app.openProspect(p.id);
          // Score calculé en arrière-plan (sans bloquer) ; visible ensuite dans la fiche et dans Opportunités.
          GA.scoreView.analyserFiche(p).then(async () => { await GA.app.reload({ keepPanel: true }); if (GA.panel.current() === p.id) GA.panel.open(p.id); }).catch(() => {});
        }
        else { btn.disabled = false; btn.textContent = 'Créer la fiche'; }
      });
    };
    marker.on('popupopen', onOpen);
    if (marker.isPopupOpen()) onOpen();
  }
  map.on('click', e => {
    if (!adding) return;
    setAdding(false);
    const { lat, lng } = e.latlng;
    const mk = L.marker([lat, lng], { draggable: false }).addTo(map);
    mk.bindPopup(newForm(lat, lng, ''), { closeOnClick: false }).openPopup();
    bindForm(mk, lat, lng);
  });

  /* ---- Calque des fiches CRM positionnées ---- */
  const layer = L.layerGroup().addTo(map);
  function pinIcon(color) {
    return L.divIcon({ className: '', html: `<div class="ga-pin" style="background:${color}"></div>`, iconSize: [16, 16], iconAnchor: [8, 18], popupAnchor: [0, -16] });
  }
  function refresh() {
    layer.clearLayers();
    (GA.store.prospects || []).filter(p => p.lat != null && p.lon != null).forEach(p => {
      const s = GA.ui.statut(p.statut);
      const mk = L.marker([p.lat, p.lon], { icon: pinIcon(s.color), title: p.nom, opacity: p.statut === 'abandonne' ? 0.45 : 1 }).addTo(layer);
      const f = GA.pipe ? GA.pipe.potentiel(p) : null;
      mk.bindPopup(`<div class="ga-pop"><b>${esc(p.nom)}</b><div class="muted">${esc(s.label)}${p.zone_id ? ' · zone ' + esc(p.zone_id) : ''}${p.commune ? ' · ' + esc(p.commune) : ''}</div>
        ${f ? `<div style="margin-top:4px">Score <b>${f.total}</b>/100 · priorité ${f.priorite}</div>` : ''}
        ${p.prochaine_action ? `<div style="margin-top:4px">${esc(p.prochaine_action)}</div>` : ''}<button type="button" data-open>Ouvrir la fiche</button>
        ${GA.perm.canDeleteProspect(GA.auth.current(), p) ? ' <button type="button" class="sec" data-del style="color:#c92a2a">Supprimer</button>' : ''}</div>`);
      mk.on('popupopen', () => {
        const el = mk.getPopup().getElement();
        const b = el.querySelector('[data-open]'); if (b) b.onclick = () => GA.app.openProspect(p.id);
        const d = el.querySelector('[data-del]'); if (d) d.onclick = async () => {
          if (!await GA.ui.confirmBox('Supprimer la fiche', `Supprimer « ${p.nom} » et son historique ? Cette action est définitive.`, 'Supprimer', true)) return;
          if (await GA.ui.run(() => GA.svc.deleteProspect(p.id).then(() => true), 'Fiche supprimée')) { map.closePopup(); await GA.app.reload(); }
        };
      });
    });
  }
  /* ---- Réseau (laboratoires, distributeurs installés) et concurrents déclarés ---- */
  const reseau = L.layerGroup().addTo(map);
  const sq = (bg, txt) => L.divIcon({ className: '', html: `<div class="ga-site" style="background:${bg}">${txt}</div>`, iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -10] });
  function refreshReseau() {
    reseau.clearLayers();
    const R = GA.moteur && GA.moteur.reglagesSync ? GA.moteur.reglagesSync() : { proximite: [] };
    const rayon = Math.max(0, ...(R.proximite || []).map(x => x.km)) * 1000;
    (GA.store.sites || []).filter(s => s.lat != null && s.lon != null && s.statut !== 'retire').forEach(s => {
      const labo = s.type === 'laboratoire', hyp = s.statut === 'hypothetique';
      L.marker([s.lat, s.lon], { icon: sq(labo ? '#263F1F' : hyp ? '#9aa1ab' : '#c2255c', labo ? 'L' : 'D'), title: s.nom, zIndexOffset: 500 }).addTo(reseau)
        .bindPopup(`<div class="ga-pop"><b>${esc(s.nom)}</b><div class="muted">${labo ? 'Laboratoire · livraison jusqu’à ' + (s.distance_max_km || 10) + ' km' : 'Distributeur ' + esc(String(s.statut).replace('_', ' '))}${s.commune ? ' · ' + esc(s.commune) : ''}</div>${s.infos ? `<div style="margin-top:4px">${esc(s.infos)}</div>` : ''}</div>`);
      if (!labo && !hyp && rayon) L.circle([s.lat, s.lon], { radius: rayon, color: '#c2255c', weight: 1, dashArray: '4 4', fill: false, interactive: false }).addTo(reseau);
    });
    (GA.store.concurrents || []).filter(c => c.lat != null && c.lon != null).forEach(c => {
      L.marker([c.lat, c.lon], { icon: sq('#495057', '×'), title: c.nom }).addTo(reseau)
        .bindPopup(`<div class="ga-pop"><b>${esc(c.nom)}</b><div class="muted">Concurrent${c.type ? ' · ' + esc(c.type) : ''}${c.commune ? ' · ' + esc(c.commune) : ''}</div>${c.notes ? `<div style="margin-top:4px">${esc(c.notes)}</div>` : ''}</div>`);
    });
  }

  /* ---- Lieux d'une étude de sourcing (affichés depuis Opportunités) ---- */
  const etude = L.layerGroup().addTo(map);
  function showLieux(list, opts) {
    etude.clearLayers();
    (list || []).forEach(x => {
      const c = x.decision === 'ecarte' ? '#adb5bd' : x.decision === 'retenu' ? '#2b8a3e' : (x.color || '#1f6fd1');
      L.circleMarker([x.lat, x.lon], { radius: 7, color: '#fff', weight: 2, fillColor: c, fillOpacity: .95 }).addTo(etude)
        .bindTooltip(`${esc(x.nom)}${x.note != null ? ' · ' + x.note + '/100' : ''}`)
        .on('click', () => { if (opts && opts.onClick) opts.onClick(x.id); });
    });
    if (opts && opts.centre) L.circle([opts.centre.lat, opts.centre.lon], { radius: opts.centre.rayon, color: '#1f6fd1', weight: 1, fill: false, dashArray: '6 6', interactive: false }).addTo(etude);
    if (list && list.length && (!opts || opts.fit !== false)) map.fitBounds(L.latLngBounds(list.map(x => [x.lat, x.lon])).pad(0.15));
  }

  if (L.control && L.control.layers) L.control.layers(null, { 'Fiches CRM': layer, 'Réseau et concurrents': reseau, 'Étude d’implantation': etude }, { position: 'bottomleft', collapsed: true }).addTo(map);
  const css2 = document.createElement('style');
  css2.textContent = '.ga-site{width:22px;height:22px;border-radius:6px;border:2px solid #fff;box-shadow:0 1px 4px #0006;color:#fff;font:700 12px/18px system-ui,sans-serif;text-align:center}';
  document.head.appendChild(css2);

  /* ---- Explorer un secteur : rectangle dessiné sur la carte → étude exécutée sur le serveur ---- */
  (function secteur() {
    const st2 = document.createElement('style');
    st2.textContent = `.ga-sect{position:absolute;z-index:1001;left:10px;bottom:24px;width:min(340px,calc(100% - 20px));box-sizing:border-box;background:#fff;border-radius:14px;box-shadow:0 10px 30px #0004;padding:14px;font:13px system-ui,sans-serif;color:#1d2a1c;display:flex;flex-direction:column;gap:8px}
    .ga-sect b{font-size:15px}.ga-sect .l{display:flex;justify-content:space-between;gap:8px}.ga-sect .w{color:#8a5a00}.ga-sect .err{color:#b3261e}
    .ga-sect input{height:38px;border:1px solid #d8d2c6;border-radius:9px;padding:0 10px;font:inherit}
    .ga-sect .r{display:flex;gap:6px;flex-wrap:wrap}.ga-sect button{min-height:40px;border-radius:10px;border:1px solid #d8d2c6;background:#fff;padding:0 12px;font:600 13px system-ui,sans-serif;cursor:pointer}
    .ga-sect button.p{background:#2c5e24;border-color:#2c5e24;color:#fff;flex:1 1 100%}.ga-sect .r button:not(.p){flex:1}.ga-sect button:disabled{opacity:.5;cursor:not-allowed}
    .ga-coin{width:16px!important;height:16px!important;margin:-8px 0 0 -8px!important;border-radius:50%;background:#fff;border:3px solid #2c5e24;box-shadow:0 1px 4px #0006;cursor:grab}
    .leaflet-container.ga-dessin{cursor:crosshair}.ga-add.sect{background:#7a4b00}.ga-add.sect.on{background:#f08c00}
    @media (max-width:760px){.ga-bar{flex-wrap:wrap;row-gap:6px}.ga-bar .ga-search{flex:1 1 100%}.ga-add{flex:1 1 auto}.ga-add.sect .t{display:none}.ga-sect{bottom:70px}}`;
    document.head.appendChild(st2);
    const btn = document.createElement('button');
    btn.className = 'ga-add sect'; btn.type = 'button'; btn.innerHTML = '▭<span class="t"> Explorer un secteur</span>'; btn.setAttribute('aria-label', 'Explorer un secteur');
    btn.title = 'Dessinez un rectangle sur la carte, puis lancez son exploration';
    bar.appendChild(btn);
    let actif = false, rect = null, coins = [], depart = null, panel = null;
    const cont = map.getContainer();
    const bornes = () => { const b = rect.getBounds(); return { s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() }; };
    function nettoyer() {
      if (rect) map.removeLayer(rect); coins.forEach(c => map.removeLayer(c)); rect = null; coins = [];
      if (panel) panel.remove(); panel = null;
    }
    function quitter() { actif = false; btn.classList.remove('on'); cont.classList.remove('ga-dessin'); map.dragging.enable(); depart = null; }
    btn.onclick = () => {
      if (actif) { quitter(); nettoyer(); return; }
      nettoyer(); actif = true; btn.classList.add('on'); cont.classList.add('ga-dessin'); map.dragging.disable();
      GA.ui.toast('Faites glisser sur la carte pour dessiner le secteur à explorer.');
    };
    cont.addEventListener('pointerdown', ev => {
      if (!actif || ev.button > 0 || ev.target.closest('.ga-bar,.ga-sect,.leaflet-control')) return;
      depart = map.mouseEventToLatLng(ev); ev.preventDefault();
      if (rect) map.removeLayer(rect);
      rect = L.rectangle([depart, depart], { color: '#f08c00', weight: 2.5, fillColor: '#f08c00', fillOpacity: 0.12, interactive: false }).addTo(map);
    });
    cont.addEventListener('pointermove', ev => { if (actif && depart && rect) rect.setBounds([depart, map.mouseEventToLatLng(ev)]); });
    cont.addEventListener('pointerup', () => {
      if (!actif || !depart || !rect) return;
      depart = null; quitter();
      const b = bornes();
      if (Math.abs(b.n - b.s) < 1e-5 || Math.abs(b.e - b.w) < 1e-5) { nettoyer(); return; }
      poignees(); afficher();
    });
    // Ajuster la sélection : quatre coins déplaçables.
    function poignees() {
      coins.forEach(c => map.removeLayer(c)); coins = [];
      const b = bornes(), pts = [[b.s, b.w], [b.s, b.e], [b.n, b.e], [b.n, b.w]];
      pts.forEach((pt, i) => {
        const m = L.marker(pt, { draggable: true, icon: L.divIcon({ className: 'ga-coin', iconSize: [16, 16] }), keyboard: true, title: 'Déplacer ce coin' }).addTo(map);
        m.on('drag', () => { const o = pts[(i + 2) % 4], p2 = m.getLatLng(); rect.setBounds([o, [p2.lat, p2.lng]]); afficher(); });
        m.on('dragend', () => poignees());
        coins.push(m);
      });
    }
    function afficher() {
      const b = bornes(), a = GA.exploration.aireBbox(b), km2 = a.m2 / 1e6;
      const R = GA.moteur, labos = (GA.store.sites || []).filter(s => s.type === 'laboratoire' && s.lat != null);
      const lab = labos[0], c = { lat: (b.s + b.n) / 2, lon: (b.w + b.e) / 2 };
      const dl = lab ? GA.sourcing.dist(c.lat, c.lon, lab.lat, lab.lon) / 1000 : null, max = lab ? lab.distance_max_km || 10 : 10;
      const trop = a.m2 > GA.exploration.SECTEUR_MAX_M2, petit = a.m2 < 20000;
      const surf = km2 >= 1 ? km2.toFixed(2).replace('.', ',') + ' km²' : Math.round(a.m2 / 1e4) + ' ha';
      let neuf = false;
      if (!panel) {
        panel = document.createElement('div'); panel.className = 'ga-sect'; neuf = true;
        document.getElementById('map').appendChild(panel); L.DomEvent.disableClickPropagation(panel); L.DomEvent.disableScrollPropagation(panel);
      }
      const touche = panel.dataset.touche === '1';
      const nomDefaut = panel.querySelector('input') ? panel.querySelector('input').value : 'Secteur du ' + new Date().toLocaleDateString('fr-FR');
      panel.innerHTML = `<b>Secteur sélectionné</b>
        <div class="l"><span>Superficie</span><strong>${surf}</strong></div>
        <div class="l"><span>Dimensions</span><span>${Math.round(a.w)} m × ${Math.round(a.h)} m</span></div>
        ${dl != null ? `<div class="l ${dl > max ? 'w' : ''}"><span>Centre à vol d’oiseau du laboratoire</span><span>${dl.toFixed(1).replace('.', ',')} km${dl > max ? ' (au-delà de ' + max + ' km par la route : livraison à vérifier)' : ''}</span></div>` : ''}
        ${trop ? `<div class="err">Trop grand : la limite est ${GA.exploration.SECTEUR_MAX_M2 / 1e6} km². Réduisez la sélection en déplaçant un coin.</div>` : petit ? '<div class="err">Trop petit : au moins 2 hectares.</div>' : '<div>Ajustez les coins si besoin, puis lancez l’exploration. Elle continue sur le serveur, même si vous fermez l’application.</div>'}
        <label style="display:flex;flex-direction:column;gap:4px">Nom de l’étude<input value="${esc(nomDefaut)}"></label>
        <div class="r"><button class="p" data-go ${trop || petit ? 'disabled' : ''}>Explorer cette zone</button><button data-redo>Redessiner</button><button data-x>Annuler</button></div>`;
      const inp = panel.querySelector('input');
      inp.addEventListener('input', () => { panel.dataset.touche = '1'; });
      // Nom par défaut : la commune au centre du secteur (tant que l'utilisateur n'a rien saisi).
      if (!touche && (neuf || panel.dataset.centre !== c.lat.toFixed(3) + ',' + c.lon.toFixed(3))) {
        panel.dataset.centre = c.lat.toFixed(3) + ',' + c.lon.toFixed(3);
        GA.moteur.getJson(`https://geo.api.gouv.fr/communes?lat=${c.lat}&lon=${c.lon}&fields=nom`, 2).then(r => {
          if (r && r[0] && panel && panel.dataset.touche !== '1') { const i = panel.querySelector('input'); if (i) i.value = `Secteur ${r[0].nom} · ${new Date().toLocaleDateString('fr-FR')}`; }
        }).catch(() => {});
      }
      panel.querySelector('[data-x]').onclick = nettoyer;
      panel.querySelector('[data-redo]').onclick = () => { nettoyer(); btn.click(); };
      panel.querySelector('[data-go]').onclick = async ev => {
        const go = ev.currentTarget; go.disabled = true; go.textContent = 'Création de l’étude…';
        const nom = panel.querySelector('input').value.trim() || nomDefaut;
        const e = await GA.ui.run(() => GA.exploration.lancerSecteur({ bbox: bornes(), nom }), 'Étude créée dans Trouver : l’exploration démarre sur le serveur');
        if (!e) { go.disabled = false; go.textContent = 'Explorer cette zone'; return; }
        nettoyer();
        GA.explorationView.ouvrirEtude(e.id);
      };
    }
  })();

  /* ---- « Explorer cette zone » dans la fiche d'une zone de la carte ---- */
  if (typeof markers !== 'undefined') map.on('popupopen', e => {
    const id = Object.keys(markers).find(k => markers[k] === e.popup._source);
    if (!id || !GA.explorationView) return;
    const el = e.popup.getElement() && e.popup.getElement().querySelector('.pop');
    if (!el || el.querySelector('.ga-explo')) return;
    const b = document.createElement('button'); b.className = 'ga-explo'; b.type = 'button'; b.textContent = 'Explorer cette zone';
    b.title = 'Repérer les micro-emplacements physiques de la zone';
    b.onclick = () => GA.explorationView.ouvrir(id);
    el.appendChild(b); e.popup._updateLayout(); e.popup._updatePosition();
  });

  window.__gaFiches = { refresh() { refresh(); refreshReseau(); }, showLieux, focus(p) { if (p.lat != null) { map.flyTo([p.lat, p.lon], 17, { duration: 0.6 }); } } };
  refresh(); refreshReseau();
})();
