/* Élan commercial : action du moment, progression, victoires, célébrations, reprise de la tâche interrompue.
   Principes : récompenser les actions utiles et les résultats (pas le temps passé), ne jamais culpabiliser,
   toujours proposer une action possible, ne pas transformer une mauvaise nouvelle en bonne. */
window.GA = window.GA || {};

GA.elan = (function () {
  const { $, $$, esc, run, modal, fmtDate } = GA.ui;
  const UTILES = ['sms', 'appel', 'email', 'rdv', 'visite', 'proposition'];
  const LS_REPRISE = 'ga.reprise.v1';
  let cache = { ex: [], ev: [], t: 0 };

  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const jourDe = s => String(s || '').slice(0, 10);
  const lundi = () => { const d = new Date(); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return d; };
  const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const prenom = u => (u && u.nom ? u.nom.split(' ')[0] : '');

  async function charger(force) {
    if (!force && Date.now() - cache.t < 20000) return cache;
    const [ex, ev] = await Promise.all([GA.svc.listExchanges().catch(() => []), GA.svc.listEvenements().catch(() => [])]);
    cache = { ex, ev, t: Date.now() };
    return cache;
  }
  const invalider = () => { cache.t = 0; };

  // Actions utiles d'un utilisateur : échanges commerciaux, étapes franchies, interlocuteurs ajoutés.
  function actions(uid, d) {
    const out = [];
    for (const e of d.ex) if (e.auteur_id === uid && UTILES.includes(e.type)) out.push({ date: jourDe(e.date), kind: e.type, pid: e.prospect_id });
    for (const e of d.ev) {
      if (e.auteur_id !== uid) continue;
      if (e.type === 'statut' && e.apres && e.avant && e.apres.statut !== 'abandonne' && GA.pipe.ordre(e.apres.statut) > GA.pipe.ordre(e.avant.statut)) out.push({ date: jourDe(e.created_at), kind: 'etape', to: e.apres.statut, pid: e.prospect_id });
      if (e.type === 'contact_ajout') out.push({ date: jourDe(e.created_at), kind: 'contact', pid: e.prospect_id });
    }
    return out;
  }

  function stats(uid, d) {
    const a = actions(uid, d), l = lundi(), today = GA.svc.today();
    const jours = [...Array(7)].map((_, i) => { const k = iso(plus(l, i)); return { k, n: a.filter(x => x.date === k).length, lab: ['L', 'M', 'M', 'J', 'V', 'S', 'D'][i], today: k === today }; });
    const debutSem = iso(l), depuis30 = iso(plus(new Date(), -30));
    const sem = a.filter(x => x.date >= debutSem);
    const m30 = a.filter(x => x.date >= depuis30);
    const actifs30 = new Set(m30.map(x => x.date)).size;
    return {
      semaine: sem.length, jours, joursActifsSemaine: jours.filter(j => j.n).length, actifs30,
      contacts30: m30.filter(x => x.kind === 'contact' || (x.kind === 'etape' && x.to === 'interlocuteur')).length,
      rdv30: m30.filter(x => x.kind === 'rdv' || x.kind === 'visite').length,
      propositions30: m30.filter(x => x.kind === 'proposition').length,
      objectif: Math.max(1, +(GA.pipe.seuils().objectif_hebdo || 5)),
    };
  }

  // Victoires récentes de l'équipe (21 jours) : uniquement des avancées réelles.
  function victoires(d) {
    const depuis = iso(plus(new Date(), -21)), out = [];
    const nom = id => (GA.store.prospects.find(p => p.id === id) || {}).nom;
    const qui = id => prenom(GA.store.users.find(u => u.id === id));
    for (const e of d.ev) {
      if (jourDe(e.created_at) < depuis || !nom(e.prospect_id)) continue;
      if (e.type === 'statut' && e.apres && e.avant && GA.pipe.ordre(e.apres.statut) > GA.pipe.ordre(e.avant.statut) && GA.pipe.ordre(e.apres.statut) >= 3 && e.apres.statut !== 'abandonne') {
        const s = e.apres.statut;
        out.push({ t: e.created_at, pid: e.prospect_id, ic: s === 'signe' || s === 'installe' ? '★' : '↗', g: s === 'signe' || s === 'installe',
          txt: { interlocuteur: 'Contact identifié', discussion: 'Échange engagé', negociation: 'Négociation ouverte', accord: 'Accord obtenu', signe: 'Emplacement signé', installe: 'Distributeur installé' }[s] || GA.pipe.etape(s).label, qui: qui(e.auteur_id) });
      }
      if (e.type === 'contact_modif' && e.apres && ['interesse', 'tres_interesse'].includes(e.apres.interet) && (!e.avant || e.avant.interet !== e.apres.interet))
        out.push({ t: e.created_at, pid: e.prospect_id, ic: '♥', txt: (e.apres.nom || e.apres.entreprise || 'L’interlocuteur') + ' est intéressé', qui: qui(e.auteur_id) });
      if (e.type === 'proposition') out.push({ t: e.created_at, pid: e.prospect_id, ic: '€', txt: 'Proposition envoyée', qui: qui(e.auteur_id) });
    }
    for (const x of d.ex) if ((x.type === 'rdv' || x.type === 'visite') && jourDe(x.date) >= depuis && nom(x.prospect_id))
      out.push({ t: x.date + 'T12:00:00', pid: x.prospect_id, ic: '◷', txt: x.type === 'rdv' ? 'Rendez-vous réalisé' : 'Visite sur place', qui: qui(x.auteur_id) });
    return out.sort((a, b) => String(b.t).localeCompare(String(a.t))).map(v => Object.assign(v, { nom: nom(v.pid) }));
  }

  /* ---------- Action du moment ---------- */
  // Candidats classés : ce qui rapproche le plus vite d'une signature passe en premier.
  function meilleuresActions() {
    const me = GA.auth.current(), today = GA.svc.today();
    const mine = GA.store.prospects.filter(p => GA.pipe.estOuvert(p) && (p.responsable_id === me.id || !p.responsable_id));
    const out = [];
    const add = (p, poids, titre, pourquoi, cta) => out.push({ p, poids: poids + GA.pipe.rangSignature(p) / 10000, titre, pourquoi, cta });
    for (const p of mine) {
      const o = GA.pipe.ordre(p.statut), pr = GA.pipe.principal(p), due = !p.bloque && p.date_relance && p.date_relance <= today;
      const action = String(p.prochaine_action || '').trim();
      if (p.statut === 'signe') { add(p, 95, 'Planifier l’installation', 'Le contrat est signé : l’installation fait entrer le site dans le réseau.', 'ouvrir'); continue; }
      if (GA.pipe.aReexaminer(p)) { add(p, 60 + o, 'Reprendre le dossier mis en pause', 'La date de reprise prévue est arrivée.', 'ouvrir'); continue; }
      if (p.bloque) continue;
      if (due && o >= 5) { add(p, 90 + o, action || 'Relancer pour conclure', (o === 6 ? 'Accord obtenu' : 'Négociation ouverte') + ' : chaque relance rapproche de la signature.', 'fait'); continue; }
      if (due) { add(p, 70 + o, action || 'Relancer ' + (pr ? pr.nom || pr.entreprise : 'le contact'), p.date_relance < today ? 'Relance prévue le ' + fmtDate(p.date_relance) + ' : c’est le bon moment.' : 'Relance prévue aujourd’hui.', 'fait'); continue; }
      if (!action) { add(p, 50 + o * 2, 'Définir la prochaine étape', 'Une prochaine action claire, et le dossier avance tout seul dans les relances.', 'ouvrir'); continue; }
      if (pr && o >= 3 && pr.interet === 'non_exprime') add(p, 40 + o, 'Recueillir l’avis de ' + (pr.nom || pr.entreprise), 'Savoir s’il est intéressé suffit pour en faire une belle opportunité.', 'ouvrir');
      else if (o <= 2 && !GA.pipe.contactsDe(p).length) add(p, 20 + (GA.pipe.potentielInfo(p).niveau === 'fort' ? 10 : 0), 'Trouver qui décide', 'Propriétaire, exploitant ou gestionnaire : un nom suffit pour démarrer.', 'ouvrir');
      else add(p, 30 + o, action, p.date_relance ? 'Prévu le ' + fmtDate(p.date_relance) + ' : vous pouvez prendre de l’avance.' : 'Prochaine étape du dossier.', 'fait');
    }
    return out.sort((a, b) => b.poids - a.poids);
  }

  /* ---------- « C'est fait » : compte rendu rapide + suite ---------- */
  const SUITE = {
    repere: 'Identifier le propriétaire ou l’exploitant', qualifie: 'Appeler le décideur pour présenter le concept', interlocuteur: 'Obtenir un premier échange',
    discussion: 'Fixer un rendez-vous sur place', negociation: 'Envoyer ou ajuster la proposition', accord: 'Préparer la convention', signe: 'Planifier l’installation',
  };
  function fait(p, opts) {
    opts = opts || {};
    let type = opts.type || 'appel';
    const quick = [[1, 'Demain'], [3, '+3 j'], [7, '+1 sem.'], [14, '+2 sem.']];
    const s = GA.pipe.seuils();
    const suivante = GA.STATUTS.find(x => x.ordre === GA.pipe.ordre(p.statut) + 1 && x.ouvert);
    const m = modal(opts.titre || 'C’est fait 👍', `
      <p class="muted" style="margin-top:0"><b>${esc(p.nom)}</b>${p.prochaine_action ? ' · ' + esc(p.prochaine_action) : ''}</p>
      <form id="fa-form" novalidate>
        <div class="ex-types" id="fa-types">${GA.TYPES_ECHANGE.filter(t => t.key !== 'note').map(t => `<button type="button" class="chip ${t.key === type ? 'on' : ''}" data-type="${t.key}">${t.icon} ${t.label}</button>`).join('')}</div>
        <label class="fld"><span>En une phrase, ce qui s’est passé</span><textarea id="fa-text" rows="2" class="notes" placeholder="Ex. : le gérant est intéressé, il en parle à sa direction"></textarea></label>
        <label class="fld"><span>Et ensuite ?</span><input id="fa-next" value="${esc(SUITE[p.statut] || '')}"></label>
        <div class="two"><label class="fld"><span>Quand</span><input id="fa-date" type="date" value="${GA.pipe.plusJours(s.relance_jours)}"></label>
          <div class="quick" style="align-self:end;margin:0 0 12px">${quick.map(([n, l]) => `<button type="button" class="chip" data-add="${n}">${l}</button>`).join('')}</div></div>
        ${suivante && GA.perm.canEditProspect(GA.auth.current(), p) ? `<label class="chk"><input type="checkbox" id="fa-step"> Le dossier passe à « ${esc(suivante.label)} »</label>` : ''}
        <div class="modal-actions"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div>
      </form>`);
    $$('#fa-types .chip', m.el).forEach(c => c.addEventListener('click', () => { type = c.dataset.type; $$('#fa-types .chip', m.el).forEach(x => x.classList.toggle('on', x === c)); }));
    $$('[data-add]', m.el).forEach(b => b.addEventListener('click', () => { $('#fa-date', m.el).value = GA.pipe.plusJours(+b.dataset.add); }));
    $('#fa-text', m.el).focus();
    $('#fa-form', m.el).addEventListener('submit', async e => {
      e.preventDefault();
      const texte = $('#fa-text', m.el).value.trim(), next = $('#fa-next', m.el).value.trim(), date = $('#fa-date', m.el).value;
      if (!texte) { GA.ui.toast('Une phrase suffit pour garder la trace.', 'err'); return; }
      if (!next) { GA.ui.toast('Indiquez la suite, même courte.', 'err'); return; }
      const step = $('#fa-step', m.el) && $('#fa-step', m.el).checked;
      const ok = await run(async () => {
        await GA.svc.addExchange(p.id, { type, date: GA.svc.today(), commentaire: texte });
        if (step) {
          const manq = GA.pipe.manques(p, suivante.key);
          if (manq.length) { await GA.svc.updateProspect(p.id, { prochaine_action: next, date_relance: date }); return { manq }; }
          await GA.svc.changerEtape(p, suivante.key, { prochaine_action: next, date_relance: date, commentaire: '' });
          return { etape: suivante.key };
        }
        await GA.svc.updateProspect(p.id, { prochaine_action: next, date_relance: date });
        return {};
      });
      if (!ok) return;
      m.close(); invalider();
      await GA.app.reload({ keepPanel: true });
      if (ok.etape) celebrer(ok.etape, p);
      else {
        const st = stats(GA.auth.current().id, await charger(true));
        const ty = { rdv: 'Rendez-vous enregistré', visite: 'Visite enregistrée', proposition: 'Proposition envoyée', appel: 'Appel enregistré', email: 'Email enregistré' }[type] || 'Action enregistrée';
        if (ok.manq) GA.ui.toast(ty + '. Pour changer d’étape : ' + ok.manq.join(' ; '));
        else if (type === 'rdv' || type === 'proposition') levelup(ty + ' !', `${p.nom} avance · ${st.semaine} action${st.semaine > 1 ? 's' : ''} utile${st.semaine > 1 ? 's' : ''} cette semaine`);
        else GA.ui.toast(st.semaine >= st.objectif ? `${ty} · ${st.semaine} cette semaine, objectif atteint` : `${ty} · ${st.semaine}/${st.objectif} cette semaine`, 'win');
        pulse(p.id);
      }
      jalonsNouveaux();
      if (opts.apres) opts.apres();
    });
  }

  /* ---------- Célébrations ---------- */
  const MESSAGES = {
    qualifie: 'Emplacement qualifié. Prochaine étape : trouver qui décide.',
    interlocuteur: 'Contact identifié. Le plus dur est souvent de commencer.',
    discussion: 'Échange engagé : c’est ici que tout se joue.',
    negociation: 'Négociation ouverte. La signature se rapproche.',
    accord: 'Accord obtenu ! Plus qu’une signature.',
  };
  function celebrer(cible, p) {
    invalider(); pulse(p.id);
    if (cible === 'signe' || cible === 'installe') { fete(cible, p); jalonsNouveaux(); return; }
    if (MESSAGES[cible]) levelup(GA.pipe.etape(cible).label, (MESSAGES[cible] || '') + ' · ' + p.nom);
    else GA.ui.toast('Étape : ' + GA.pipe.etape(cible).label);
    jalonsNouveaux();
  }
  // Bandeau « niveau franchi » : plus marquant qu'une notification, réservé aux vraies avancées.
  function levelup(titre, sous) {
    document.querySelectorAll('.levelup').forEach(x => x.remove());
    const el = document.createElement('div');
    el.className = 'levelup';
    el.innerHTML = `<span class="ic">↑</span><div><b>${esc(titre)}</b><span>${esc(sous || '')}</span></div>`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3300);
  }
  function pulse(id) { try { sessionStorage.setItem('ga.pulse', id); } catch (e) {} }

  /* ---------- Jalons du réseau : acquis réels, jamais perdus ---------- */
  function jalons(d) {
    const uid = GA.auth.current().id, a = actions(uid, d);
    const P = GA.store.prospects, ex = d.ex;
    const atteint = min => P.some(p => GA.pipe.ordre(p.statut) >= min && p.statut !== 'abandonne') || d.ev.some(e => e.type === 'statut' && e.apres && GA.pipe.ordre(e.apres.statut) >= min && e.apres.statut !== 'abandonne');
    const dist = (GA.store.sites || []).filter(s => s.type === 'distributeur' && s.statut === 'en_service').length;
    return [
      { k: 'a1', l: 'Première action', ok: a.length >= 1 },
      { k: 'c1', l: 'Premier décideur trouvé', ok: (GA.store.contacts || []).length >= 1 },
      { k: 'r1', l: 'Premier rendez-vous', ok: ex.some(e => e.type === 'rdv' || e.type === 'visite') },
      { k: 'a10', l: '10 actions utiles', ok: a.length >= 10 },
      { k: 'p1', l: 'Première proposition', ok: ex.some(e => e.type === 'proposition') },
      { k: 'n1', l: 'Première négociation', ok: atteint(5) },
      { k: 'ac1', l: 'Premier accord', ok: atteint(6) },
      { k: 's1', l: 'Première signature', ok: atteint(7) },
      { k: 'a50', l: '50 actions utiles', ok: a.length >= 50 },
      { k: 'd2', l: '2e distributeur en service', ok: dist >= 2 },
      { k: 'a100', l: '100 actions utiles', ok: a.length >= 100 },
      { k: 'd5', l: 'Réseau de 5 distributeurs', ok: dist >= 5 },
    ];
  }
  const LS_JALONS = 'ga.jalons.vus';
  function jalonsVus() { try { return JSON.parse(localStorage.getItem(LS_JALONS) || 'null'); } catch (e) { return null; } }
  // Signale une seule fois chaque jalon nouvellement atteint (la première visite enregistre l'existant sans fête).
  async function jalonsNouveaux() {
    const d = await charger(true), js = jalons(d), vus = jalonsVus();
    const ok = js.filter(j => j.ok).map(j => j.k);
    try { localStorage.setItem(LS_JALONS, JSON.stringify(ok)); } catch (e) {}
    if (!vus) return [];
    const nouveaux = js.filter(j => j.ok && !vus.includes(j.k));
    if (nouveaux.length) setTimeout(() => levelup('Jalon atteint : ' + nouveaux[nouveaux.length - 1].l, 'Il reste acquis, quoi qu’il arrive.'), 1800);
    return nouveaux.map(j => j.k);
  }

  /* ---------- Retour après une pause : jamais de culpabilité ---------- */
  const LS_VISITE = 'ga.visite.v1';
  function retour() {
    let last = null;
    try { last = +localStorage.getItem(LS_VISITE) || null; localStorage.setItem(LS_VISITE, String(Date.now())); } catch (e) {}
    if (!last) return null;
    const jours = Math.floor((Date.now() - last) / 86400000);
    return jours >= 3 ? jours : null;
  }

  /* ---------- Appel → compte rendu : au retour dans l'application, on propose de noter l'échange ---------- */
  let appelEnCours = null;
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href^="tel:"][data-call]');
    if (a) appelEnCours = { id: a.dataset.call, t: Date.now() };
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !appelEnCours) return;
    const c = appelEnCours; appelEnCours = null;
    if (Date.now() - c.t < 4000) return;
    if (GA.appel && GA.appel.estOuvert()) return;
    const p = GA.store.prospects.find(x => x.id === c.id);
    if (p && GA.perm.canEditProspect(GA.auth.current(), p)) GA.appel.ouvrir(p, { retour: true });
  });
  function fete(cible, p) {
    const reduit = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const signes = GA.store.prospects.filter(x => x.statut === 'signe' || x.statut === 'installe').length;
    const el = document.createElement('div');
    el.className = 'celebr';
    const couleurs = ['#d9962b', '#2c5e24', '#d9432a', '#e8b24f', '#4b8138'];
    el.innerHTML = `${reduit ? '' : `<div class="confetti">${[...Array(70)].map(() => `<i style="left:${Math.random() * 100}%;background:${couleurs[Math.floor(Math.random() * 5)]};animation-duration:${2 + Math.random() * 2.5}s;animation-delay:${Math.random() * .6}s"></i>`).join('')}</div>`}
      <div class="box"><div class="big">${cible === 'signe' ? '🎉' : '🍕'}</div>
        <h2>${cible === 'signe' ? 'Emplacement signé !' : 'Distributeur installé !'}</h2>
        ${reseauSvg(p)}
        <p><b>${esc(p.nom)}</b><br>${cible === 'signe' ? `${signes} signature${signes > 1 ? 's' : ''} au compteur. Prochaine étape : planifier l’installation.` : 'Le site rejoint le réseau GRAFFAGNINO.'}</p>
        <button class="btn primary lg">Continuer</button></div>`;
    document.body.appendChild(el);
    const close = () => el.remove();
    el.querySelector('button').addEventListener('click', close);
    el.addEventListener('click', e => { if (e.target === el) close(); });
    setTimeout(close, 12000);
  }

  // Mini-carte du réseau : sites en service + le nouvel emplacement, à leurs positions réelles (projection simple).
  function reseauSvg(p) {
    const sites = (GA.store.sites || []).filter(s => s.lat != null && s.statut !== 'retire' && s.statut !== 'hypothetique' && !(s.prospect_id && s.prospect_id === p.id));
    if (p.lat == null || !sites.length) return '';
    const pts = [...sites.map(s => ({ lat: s.lat, lon: s.lon, nom: s.nom, labo: s.type === 'laboratoire' })), { lat: p.lat, lon: p.lon, nom: p.nom, neuf: true }];
    const la = pts.map(x => x.lat), lo = pts.map(x => x.lon);
    const pad = 0.01, x0 = Math.min(...lo) - pad, x1 = Math.max(...lo) + pad, y0 = Math.min(...la) - pad, y1 = Math.max(...la) + pad;
    const W = 300, H = 140, sx = v => 20 + (W - 40) * (v - x0) / ((x1 - x0) || 1), sy = v => 16 + (H - 32) * (1 - (v - y0) / ((y1 - y0) || 1));
    const dist = (GA.store.sites || []).filter(s => s.type === 'distributeur' && s.statut === 'en_service').length;
    return `<svg class="net" viewBox="0 0 ${W} ${H}" role="img" aria-label="Carte du réseau GRAFFAGNINO"><rect width="${W}" height="${H}" rx="16" fill="#f6f2ea"/>
      ${pts.filter(x => !x.neuf).map(x => `<circle cx="${sx(x.lon)}" cy="${sy(x.lat)}" r="${x.labo ? 6 : 7}" fill="${x.labo ? '#263F1F' : '#2f8a3b'}"/>`).join('')}
      <circle class="net-new" cx="${sx(p.lon)}" cy="${sy(p.lat)}" r="9" fill="#d9962b"/><circle cx="${sx(p.lon)}" cy="${sy(p.lat)}" r="16" fill="none" stroke="#d9962b" stroke-width="2" opacity=".5"/></svg>
      <p class="small muted" style="margin:6px 0 0">Réseau : ${dist} distributeur${dist > 1 ? 's' : ''} en service · le nouveau point en doré</p>`;
  }

  /* ---------- Reprise ---------- */
  function suivre(id) { try { localStorage.setItem(LS_REPRISE, JSON.stringify({ id, t: Date.now() })); } catch (e) {} }
  function reprise() {
    try {
      const r = JSON.parse(localStorage.getItem(LS_REPRISE) || 'null');
      if (!r || Date.now() - r.t > 7 * 86400000) return null;
      const p = GA.store.prospects.find(x => x.id === r.id);
      return p && GA.pipe.estOuvert(p) ? { p, t: r.t } : null;
    } catch (e) { return null; }
  }

  /* ---------- Raccourcis clavier (ordinateur) : / chercher · N nouvelle fiche · F c'est fait sur la fiche ouverte · V visite ---------- */
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || !GA.auth.current()) return;
    const t = e.target, tag = (t.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable || document.querySelector('.modal-wrap')) return;
    const k = e.key.toLowerCase();
    if (k === '/') { e.preventDefault(); GA.app.go('crm'); setTimeout(() => { const q = document.getElementById('crm-q'); if (q) q.focus(); }, 60); }
    else if (k === 'n') { e.preventDefault(); GA.app.go('crm'); GA.crmView.newProspect(); }
    else if (k === 'v') { e.preventDefault(); GA.visiteView.open(GA.panel.current() || undefined); }
    else if (k === 'f') { const p = GA.store.prospects.find(x => x.id === GA.panel.current()); if (p && GA.pipe.estOuvert(p)) { e.preventDefault(); fait(p); } }
  });

  /* ---------- Effets : progression animée depuis la dernière valeur vue, compteurs ---------- */
  const LS_PROG = 'ga.prog.vus';
  const vusProg = () => { try { return JSON.parse(sessionStorage.getItem(LS_PROG) || '{}'); } catch (e) { return {}; } };
  function progHtml(p, big) {
    const g = GA.pipe.progression(p), from = vusProg()[p.id];
    const start = from != null && from < g.pct ? from : g.pct;
    return `<div class="dprog ${big ? 'dprog-big' : ''}" data-prog="${esc(p.id)}" data-to="${g.pct}" data-from="${start}" title="${g.n}/${g.total} jalons${g.next ? ' · prochain : ' + esc(g.next) : ''}">
      <div class="tr"><span style="width:${start}%"></span></div><small>${g.n}/${g.total}</small></div>
      ${big ? `<div class="dprog-steps">${g.steps.map(s => `<span class="${s.ok ? 'ok' : s.l === g.next ? 'next' : ''}">${s.ok ? '✓ ' : ''}${esc(s.l)}</span>`).join('')}</div>` : ''}`;
  }
  function animer(root) {
    const vus = vusProg();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      (root || document).querySelectorAll('[data-prog]').forEach(el => {
        const to = +el.dataset.to, from = +el.dataset.from;
        el.querySelector('.tr span').style.width = to + '%';
        if (to > from && !el.querySelector('.gain')) el.insertAdjacentHTML('beforeend', '<span class="gain">+' + Math.max(1, Math.round((to - from) / 12.5)) + '</span>');
        vus[el.dataset.prog] = to;
      });
      try { sessionStorage.setItem(LS_PROG, JSON.stringify(vus)); } catch (e) {}
      (root || document).querySelectorAll('[data-count]').forEach(el => {
        const to = +el.dataset.count; if (!to) { el.textContent = '0'; return; }
        const t0 = performance.now(), d = 700;
        const step = now => { const k = Math.min(1, (now - t0) / d); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
        requestAnimationFrame(step);
      });
      let id = null; try { id = sessionStorage.getItem('ga.pulse'); sessionStorage.removeItem('ga.pulse'); } catch (e) {}
      if (id) (root || document).querySelectorAll(`.kcard[data-id="${CSS.escape(id)}"]`).forEach(c => c.classList.add('pulse'));
    }));
  }

  return { charger, invalider, actions, stats, victoires, meilleuresActions, fait, celebrer, levelup, suivre, reprise, prenom,
    jalons, jalonsNouveaux, jalonsVus, retour, progHtml, animer };
})();
