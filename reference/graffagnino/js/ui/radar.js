/* Radar de territoire : les emplacements identifiés par une étude, un par un, pour décider vite et découvrir qui décide.
   Données réelles uniquement : photo de rue Panoramax (ou vue aérienne IGN, toujours signalée comme telle), faits du pré-score,
   niveau de preuve, « absent de l'étude précédente » seulement si c'est vrai. Les acteurs révélés portent leur niveau de certitude.
   Décisions enregistrées dans l'étude (sélectionné / à voir sur place / écarté) ; « Créer l'opportunité CRM » passe par le sourcing (pas de double saisie).
   Gestes : → sélectionner, ← passer, ↑ à voir sur place ; glisser la carte sur téléphone. */
window.GA = window.GA || {};

GA.radar = (function () {
  const { esc, run, fmtDate } = GA.ui;
  const PANORAMAX = 'https://api.panoramax.xyz/api';
  let ov = null, st = null;
  const T = k => GA.TYPOLOGIES.find(t => t.key === k) || { icon: '📍', label: 'Emplacement' };
  const PREUVE = { A: 'source officielle', B: 'OpenStreetMap, avec nom', C: 'OpenStreetMap, sans nom', D: 'hypothèse' };
  const CERT = { verifie: ['vérifié', 'ok'], probable: ['probable', ''], hypothese: ['hypothèse', 'warn'] };
  const ROLE = { proprietaire: 'Propriétaire', exploitant: 'Exploitant', gestionnaire: 'Gestionnaire', collectivite: 'Collectivité', enseigne: 'Enseigne' };

  function tuileIgn(lat, lon, z) {
    const n = 2 ** z, x = Math.floor((lon + 180) / 360 * n), r = lat * Math.PI / 180;
    const y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n);
    return `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&FORMAT=image/jpeg`;
  }
  const photos = {};
  async function photo(x) {
    if (x.id in photos) return photos[x.id];
    photos[x.id] = null;
    try {
      const r = await fetch(`${PANORAMAX}/search?limit=1&place_position=${x.lon},${x.lat}&place_distance=0-120`);
      const d = r.ok ? await r.json() : {};
      const f = d.features && d.features[0];
      if (f && f.assets && (f.assets.sd || f.assets.thumb)) photos[x.id] = { src: (f.assets.sd || f.assets.thumb).href, date: (f.properties && f.properties.datetime || '').slice(0, 10), lien: `https://api.panoramax.xyz/#focus=pic&pic=${f.id}` };
    } catch (e) { /* Panoramax indisponible : vue aérienne */ }
    return photos[x.id];
  }

  /* ---------- Ouverture ---------- */
  function ouvrir(etude, lieux) {
    const file = lieux.filter(x => !x.decision && (!x.dims.commercial || x.dims.commercial.niveau === 'a_ouvrir'))
      .sort((a, b) => ((b.dims.logistique && b.dims.logistique.niveau !== 'hors') - (a.dims.logistique && a.dims.logistique.niveau !== 'hors')) || (b.nouveau - a.nouveau) || (b.note || 0) - (a.note || 0));
    if (!file.length) { GA.ui.toast('Tous les emplacements de cette étude ont déjà été examinés.'); return; }
    const parCommune = {};
    lieux.forEach(x => { const c = x.commune || 'Sans commune'; (parCommune[c] = parCommune[c] || { total: 0, vus: 0 }).total++; if (x.decision) parCommune[c].vus++; });
    st = { etude, lieux, file, i: 0, parCommune, garde: [], place: [], passe: [], acteurs: {} };
    if (!ov) {
      ov = document.createElement('div'); ov.className = 'br-ov rd-ov'; document.body.appendChild(ov);
      document.addEventListener('keydown', clavier);
    }
    ov.hidden = false; document.body.classList.add('ap-open');
    rendre();
  }
  function fermer() {
    if (ov) { ov.hidden = true; ov.innerHTML = ''; }
    document.body.classList.remove('ap-open');
    const e = st && st.etude; st = null;
    if (e && location.hash === '#opp') GA.sourcingView.ouvrir(e.id);
  }
  function clavier(e) {
    if (!ov || ov.hidden || !st || document.querySelector('.modal-wrap')) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target.tagName || ''))) return;
    if (e.key === 'Escape') return fermer();
    const x = st.file[st.i]; if (!x || st.revele) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); garder(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); passer(''); }
    if (e.key === 'ArrowUp') { e.preventDefault(); surPlace(); }
  }

  /* ---------- Rendu ---------- */
  function entete() {
    const x = st.file[st.i], c = x ? (x.commune || 'Sans commune') : null, pc = c && st.parCommune[c];
    return `<header class="ap-top"><button class="icon-btn" data-fermer aria-label="Fermer">✕</button><span class="ap-ctx">Radar · ${esc(st.etude.nom || 'Étude')}</span><span class="grow"></span>
      <span class="rd-count">${pc ? `${esc(c)} · ${pc.vus} examiné${pc.vus > 1 ? 's' : ''} sur ${pc.total}` : ''}</span><span class="chip">${st.file.length - st.i} à voir</span></header>`;
  }
  function carteHtml(x) {
    const crit = ((x.ev && x.ev.pre && x.ev.pre.criteres) || []).filter(k => k.pts != null).sort((a, b) => b.s - a.s).slice(0, 3);
    const pot = x.dims.potentiel || { note: x.prescore };
    const t = T(x.typologie);
    return `<article class="rd-card" id="rd-card">
      <div class="rd-photo" id="rd-photo" style="background-image:url('${tuileIgn(x.lat, x.lon, 18)}')"><span class="rd-src" id="rd-src">Vue aérienne IGN</span>
        <div class="rd-name"><span class="chip">${t.icon} ${esc(t.label)}</span>${x.nouveau ? '<span class="chip l">absent de l’étude précédente</span>' : ''}<h2>${esc(x.nom)}</h2><p>${esc([x.adresse, x.commune].filter(Boolean).join(', '))}</p></div></div>
      <div class="rd-body">
        <div class="rd-facts">${crit.map(k => `<div><b>${esc(k.val)}</b><span>${esc(k.lab)}</span></div>`).join('') || '<p class="muted">Pas de détail de pré-score pour cet emplacement.</p>'}</div>
        <div class="rd-pot"><div class="row"><span class="eyebrow">Potentiel</span><b>${pot.note != null ? Math.round(pot.note) : '—'}<small>/100</small></b></div>
          <div class="gauge"><span style="width:${Math.max(0, Math.min(100, pot.note || 0))}%"></span></div>
          <p class="small muted">${pot.complet ? 'Analyse complète (8 critères).' : 'Pré-score local, à confirmer par l’analyse complète.'}${x.dims.logistique ? ' · ' + esc(x.dims.logistique.texte) : ''}</p>
          <p class="small muted">Qualité de l’information : ${esc(PREUVE[x.preuve] || '—')}${(x.sources || []).length ? ' · ' + (x.sources || []).map(s => esc(s.src)).join(', ') : ''}</p></div>
        <div id="rd-reveal"></div>
      </div></article>`;
  }
  function actionsHtml() {
    if (st.revele) return `<div class="rd-acts"><button class="btn lg" data-a="suivant">Carte suivante</button><button class="btn primary lg" data-a="creer">Créer l’opportunité CRM</button></div>`;
    return `<div class="rd-acts rd-3"><button class="rd-b rd-pass" data-a="passer" title="Passer (←)"><span>✕</span>Passer</button>
      <button class="rd-b" data-a="place" title="À voir sur place (↑)"><span>◎</span>Sur place</button>
      <button class="rd-b rd-keep" data-a="garder" title="Sélectionner (→)"><span>✓</span>Sélectionner</button></div>
      <p class="rd-hint">Clavier : ← passer · ↑ sur place · → sélectionner${'ontouchstart' in window ? ' · ou glissez la carte' : ''}</p>`;
  }
  function finHtml() {
    const lien = x => `https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lon}`;
    return `<div class="br-card"><div class="br-head"><span class="br-k br-fin">Territoire parcouru</span></div>
      <h2 class="br-t">${st.garde.length ? 'Belle exploration.' : 'Exploration terminée.'}</h2>
      <p class="br-s">${st.garde.length} sélectionné${st.garde.length > 1 ? 's' : ''} · ${st.place.length} à voir sur place · ${st.passe.length} passé${st.passe.length > 1 ? 's' : ''}.</p>
      ${st.garde.length ? `<h3 class="ap-h">Emplacements sélectionnés</h3><div class="opp-list">${st.garde.map(x => `<div class="opp-it"><span class="stg" style="--c:#2f8a3b">${T(x.typologie).icon}</span><span><span class="t">${esc(x.nom)}</span><span class="s">${esc(x.commune || '')}${x.dossier ? ' · opportunité CRM créée' : st.acteurs[x.id] && st.acteurs[x.id].length ? ' · ' + st.acteurs[x.id].length + ' acteur(s) identifié(s)' : ''}</span></span></div>`).join('')}</div>` : ''}
      ${st.place.length ? `<h3 class="ap-h">Ma tournée sur place</h3><div class="opp-list">${st.place.map(x => `<a class="opp-it" href="${lien(x)}" target="_blank" rel="noopener"><span class="stg" style="--c:#c79100">◎</span><span><span class="t">${esc(x.nom)}</span><span class="s">${esc([x.adresse, x.commune].filter(Boolean).join(', '))}</span></span><span class="r">Itinéraire ↗</span></a>`).join('')}</div>` : ''}
      <div class="br-acts"><button class="btn primary lg" data-a="fermer">Revenir à l’étude</button></div></div>`;
  }
  function rendre() {
    const x = st.file[st.i];
    ov.innerHTML = `<div class="br-in rd-in">${entete()}${x ? carteHtml(x) + actionsHtml() : finHtml()}</div>`;
    ov.querySelector('[data-fermer]').onclick = fermer;
    ov.querySelectorAll('[data-a]').forEach(b => b.onclick = () => agir(b.dataset.a, b));
    if (x) { chargerPhoto(x); glisser(); }
  }
  async function chargerPhoto(x) {
    const p = await photo(x);
    if (!p || !st || st.file[st.i] !== x) return;
    const el = ov.querySelector('#rd-photo'); if (!el) return;
    const img = new Image();
    img.onload = () => { el.style.backgroundImage = `url('${p.src}')`; const s = ov.querySelector('#rd-src'); if (s) s.innerHTML = `Photo de rue Panoramax${p.date ? ' · ' + esc(fmtDate(p.date)) : ''} · <a href="${esc(p.lien)}" target="_blank" rel="noopener">voir ↗</a>`; };
    img.src = p.src;
  }
  // Glisser la carte (téléphone) : au-delà de 90 px, garder ou passer.
  function glisser() {
    const c = ov.querySelector('#rd-card'); if (!c) return;
    let x0 = null, dx = 0;
    c.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || st.revele) return; x0 = e.clientX; dx = 0; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', e => { if (x0 == null) return; dx = e.clientX - x0; c.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`; c.classList.toggle('rd-yes', dx > 60); c.classList.toggle('rd-no', dx < -60); });
    const fin = () => { if (x0 == null) return; x0 = null; c.style.transform = ''; c.classList.remove('rd-yes', 'rd-no'); if (dx > 90) garder(); else if (dx < -90) passer(''); };
    c.addEventListener('pointerup', fin); c.addEventListener('pointercancel', fin);
  }

  /* ---------- Décisions ---------- */
  function avancer() {
    const x = st.file[st.i]; if (x) { const pc = st.parCommune[x.commune || 'Sans commune']; if (pc) pc.vus++; }
    const c0 = x && (x.commune || 'Sans commune');
    st.i++; st.revele = false;
    const n = st.file[st.i];
    if (x && c0 && st.parCommune[c0] && st.parCommune[c0].vus >= st.parCommune[c0].total) GA.elan.levelup(c0 + ' exploré', n && n.commune && n.commune !== c0 ? 'Prochaine commune : ' + n.commune : 'Toutes ses opportunités ont été examinées');
    rendre();
  }
  async function decider(x, d, motif) { return run(() => GA.sourcing.decider(st.etude.id, x.id, d, motif)); }
  async function passer(motif) {
    const x = st.file[st.i];
    if (motif === '') {   // motif facultatif, proposé en un geste
      const r = ov.querySelector('.rd-acts');
      r.outerHTML = `<div class="rd-acts rd-motifs"><span class="muted small">Pourquoi ? (facultatif)</span>${['Potentiel insuffisant', 'Emplacement inadapté', 'Doublon ou emplacement inexistant', 'Déjà connu'].map(m => `<button class="chip" data-m="${esc(m)}">${esc(m)}</button>`).join('')}<button class="btn" data-m="-">Passer sans motif</button></div>`;
      ov.querySelectorAll('[data-m]').forEach(b => b.onclick = () => passer(b.dataset.m === '-' ? null : b.dataset.m));
      return;
    }
    if (await decider(x, 'ecarte', motif || 'Passé dans le radar')) { st.passe.push(x); x.decision = 'ecarte'; avancer(); }
  }
  async function surPlace() {
    const x = st.file[st.i];
    if (await decider(x, 'attente', 'À voir sur place')) { st.place.push(x); x.decision = 'attente'; GA.ui.toast('Ajouté à la tournée sur place'); avancer(); }
  }
  async function garder() {
    const x = st.file[st.i];
    if (!(await decider(x, 'retenu', 'Sélectionné dans le radar'))) return;
    x.decision = 'retenu'; st.garde.push(x); st.revele = true;
    const acts = ov.querySelector('.rd-acts, .rd-motifs'); if (acts) acts.outerHTML = actionsHtml();
    const hint = ov.querySelector('.rd-hint'); if (hint) hint.remove();
    ov.querySelectorAll('[data-a]').forEach(b => b.onclick = () => agir(b.dataset.a, b));
    const box = ov.querySelector('#rd-reveal');
    box.innerHTML = '<div class="rd-search"><span class="rd-spin"></span> Qui décide ? Recherche dans SIRENE, le cadastre et les fichiers de la DGFiP…</div>';
    const a = await GA.sourcing.identifierActeurs(Object.assign({ etude_id: st.etude.id, sources: x.sources || [], infos: x.infos || {} }, x)).catch(() => null);
    if (!st || st.file[st.i] !== x) return;
    st.acteurs[x.id] = a || [];
    box.innerHTML = a == null ? '<p class="muted">Les sources publiques ne répondent pas pour l’instant. Vous pourrez relancer la recherche depuis le détail de l’emplacement.</p>'
      : !a.length ? '<p class="muted">Aucun acteur trouvé dans les sources publiques pour cet emplacement. Le repérage sur place reste la meilleure piste.</p>'
      : `<h3 class="ap-h">Qui décide ?</h3><div class="br-acteurs">${a.map((y, k) => `<div class="br-act" style="animation-delay:${k * 0.22}s"><b>${esc(ROLE[y.role] || y.role)} : ${esc(y.nom)}</b>
          <span class="tag ${(CERT[y.certitude] || [])[1] || ''}">${esc((CERT[y.certitude] || [y.certitude])[0])}</span><small>${esc(y.source || '')}${y.infos && y.infos.dirigeants && y.infos.dirigeants.length ? ' · dirigeant public : ' + esc(y.infos.dirigeants[0].nom) : ''}</small></div>`).join('')}</div>`;
    if (a && a.length) GA.elan.levelup(a.length + ' acteur' + (a.length > 1 ? 's' : '') + ' trouvé' + (a.length > 1 ? 's' : ''), x.nom + ' · créez l’opportunité CRM pour les appeler');
  }
  async function agir(a, b) {
    const x = st && st.file[st.i];
    if (a === 'fermer') return fermer();
    if (a === 'passer') return passer('');
    if (a === 'place') return surPlace();
    if (a === 'garder') return garder();
    if (a === 'suivant') return avancer();
    if (a === 'creer') {
      b.disabled = true;
      const p = await run(() => GA.sourcing.creerDossier(Object.assign({ etude_id: st.etude.id }, x), st.acteurs[x.id] || []));
      if (!p) { b.disabled = false; return; }
      x.dossier = p.id;
      await GA.app.reload({ keepPanel: true });
      GA.elan.levelup('Nouvelle opportunité', x.nom + ' entre dans le pipeline');
      avancer();
    }
  }

  return { ouvrir, fermer };
})();
