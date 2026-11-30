/* Briefing : 3 à 5 cartes, finies, construites uniquement à partir de données réelles.
   - relances dont c'est le jour (ou passées), avec ce qui a été dit la dernière fois ;
   - dossiers en pause dont la date de reprise est arrivée ;
   - avancées des collègues depuis la dernière visite (journal) ;
   - lieux d'étude pas encore examinés (« nouveau » seulement s'ils n'existaient dans aucune étude précédente) ;
   - dossier avancé sans prochaine étape.
   Chaque carte demande une décision ; « Plus tard » la retire pour la journée. Rien n'est inventé. */
window.GA = window.GA || {};

GA.briefing = (function () {
  const { esc, run, fmtDate } = GA.ui;
  const LS_VU = 'ga.brief.vu.v1', LS_VISITE = 'ga.brief.visite.v1', SS_PREC = 'ga.brief.prec';
  let ov = null, cartes = [], i = 0, bilan = [], enCours = false;

  // Dernière visite précédente : figée pour toute la session (la visite en cours n'efface pas « depuis »).
  function precedente() {
    try {
      let prec = sessionStorage.getItem(SS_PREC);
      if (prec == null) { prec = localStorage.getItem(LS_VISITE) || ''; sessionStorage.setItem(SS_PREC, prec); localStorage.setItem(LS_VISITE, String(Date.now())); }
      return prec ? +prec : null;
    } catch (e) { return null; }
  }
  const depuis = () => { const t = precedente(); return t ? new Date(t) : null; };
  function vus() { try { const v = JSON.parse(localStorage.getItem(LS_VU) || '{}'); return v.jour === GA.svc.today() ? v : { jour: GA.svc.today(), ids: [] }; } catch (e) { return { jour: GA.svc.today(), ids: [] }; } }
  function marquer(k) { const v = vus(); if (!v.ids.includes(k)) v.ids.push(k); try { localStorage.setItem(LS_VU, JSON.stringify(v)); } catch (e) {} }
  const LS_LIEUX = 'ga.brief.lieux.v1';
  function lieuxMontres() { try { return JSON.parse(localStorage.getItem(LS_LIEUX) || '[]'); } catch (e) { return []; } }
  function montrerLieu(id) { const l = lieuxMontres(); if (!l.includes(id)) l.push(id); try { localStorage.setItem(LS_LIEUX, JSON.stringify(l.slice(-500))); } catch (e) {} }

  function dernierEchange(ex, pid) { return ex.filter(e => e.prospect_id === pid).sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at))[0]; }
  const nomU = id => ((GA.store.users.find(u => u.id === id) || {}).nom || '').split(' ')[0];

  async function construire() {
    const me = GA.auth.current(), today = GA.svc.today(), d = await GA.elan.charger(), v = vus().ids, out = [];
    const mine = GA.store.prospects.filter(p => GA.pipe.estOuvert(p) && (p.responsable_id === me.id || !p.responsable_id) && GA.perm.canEditProspect(me, p));
    // 1. Relances du jour ou passées : les plus avancées d'abord.
    mine.filter(p => !p.bloque && p.date_relance && p.date_relance <= today && !v.includes('r:' + p.id))
      .sort((a, b) => GA.pipe.ordre(b.statut) - GA.pipe.ordre(a.statut) || a.date_relance.localeCompare(b.date_relance)).slice(0, 2)
      .forEach(p => out.push({ k: 'r:' + p.id, type: 'relance', p, e: dernierEchange(d.ex, p.id) }));
    // 2. Pause arrivée à échéance.
    const pz = mine.find(p => GA.pipe.aReexaminer(p) && !v.includes('z:' + p.id));
    if (pz) out.push({ k: 'z:' + pz.id, type: 'pause', p: pz });
    // 3. Avancée d'un collègue depuis la dernière visite (fait du journal).
    const t0 = depuis();
    if (t0) {
      const ev = d.ev.filter(e => e.auteur_id && e.auteur_id !== me.id && new Date(e.created_at) > t0 && e.type === 'statut' && e.apres && e.avant
        && GA.pipe.ordre(e.apres.statut) > GA.pipe.ordre(e.avant.statut) && GA.pipe.ordre(e.apres.statut) >= 3 && e.apres.statut !== 'abandonne')
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      const p = ev && GA.store.prospects.find(x => x.id === ev.prospect_id);
      if (ev && p && !v.includes('v:' + ev.id)) out.push({ k: 'v:' + ev.id, type: 'victoire', p, ev });
    }
    // 4. Lieu d'étude pas encore examiné.
    try {
      const et = (await GA.sourcing.listeEtudes()).find(x => x.statut === 'terminee');
      if (et) {
        const deja = lieuxMontres();
        const l = (await GA.sourcing.chargerEtude(et.id)).filter(x => !x.decision && !deja.includes(x.id) && !v.includes('l:' + x.id)
          && (!x.dims.logistique || x.dims.logistique.niveau !== 'hors') && (!x.dims.commercial || x.dims.commercial.niveau === 'a_ouvrir'))
          .sort((a, b) => (b.nouveau - a.nouveau) || (b.note || 0) - (a.note || 0))[0];
        if (l) out.push({ k: 'l:' + l.id, type: 'lieu', x: l, etude: et });
      }
    } catch (e) { /* sourcing indisponible : la carte n'apparaît pas */ }
    // 5. Dossier avancé sans prochaine étape.
    const sa = mine.filter(p => !p.bloque && GA.pipe.sansAction(p) && GA.pipe.ordre(p.statut) >= 3 && !v.includes('s:' + p.id)).sort((a, b) => GA.pipe.rangSignature(b) - GA.pipe.rangSignature(a))[0];
    if (sa) out.push({ k: 's:' + sa.id, type: 'etape', p: sa });
    return out.slice(0, 5);
  }

  /* ---------- Aperçu dans le Cockpit ---------- */
  const LIB = { relance: 'Relance', pause: 'Reprise', victoire: 'Avancée de l’équipe', lieu: 'Emplacement à examiner', etape: 'Prochaine étape' };
  function titre(c) {
    if (c.type === 'relance') { const pr = GA.pipe.principal(c.p); return `${pr ? esc(pr.nom || pr.entreprise) + ' · ' : ''}${esc(c.p.nom)}`; }
    if (c.type === 'pause') return `${esc(c.p.nom)} : la date de reprise est arrivée`;
    if (c.type === 'victoire') return `${esc(nomU(c.ev.auteur_id))} : ${esc(c.p.nom)} passe à « ${esc(GA.pipe.etape(c.ev.apres.statut).label)} »`;
    if (c.type === 'lieu') return `${esc((GA.TYPOLOGIES.find(t => t.key === c.x.typologie) || {}).icon || '')} ${esc(c.x.nom)}${c.x.commune ? ' · ' + esc(c.x.commune) : ''}`;
    return `${esc(c.p.nom)} : définir la suite`;
  }
  function phrase(n) {
    const t0 = depuis();
    if (!t0) return `${n} chose${n > 1 ? 's' : ''} à regarder aujourd’hui.`;
    const j = Math.floor((Date.now() - t0.getTime()) / 86400000);
    const quand = j < 1 ? 'Depuis votre dernière visite' : j === 1 ? 'Depuis hier' : j < 7 ? 'Depuis ' + t0.toLocaleDateString('fr-FR', { weekday: 'long' }) : 'Depuis le ' + fmtDate(t0.toISOString().slice(0, 10));
    return `${quand}, ${n} chose${n > 1 ? 's' : ''} à regarder.`;
  }
  async function apercu() {
    const cs = await construire();
    if (!enCours) cartes = cs;   // ne jamais modifier un briefing en cours
    if (!cs.length) return '';
    return `<section class="br-hero"><div class="br-txt"><div class="eyebrow">Votre briefing</div><h2>${esc(phrase(cs.length))}</h2>
        <ul class="br-list">${cs.map(c => `<li><span class="br-k br-${c.type}">${LIB[c.type]}</span>${titre(c)}</li>`).join('')}</ul></div>
      <div class="br-go"><button class="btn primary lg" data-briefing>Ouvrir mon briefing</button><span class="muted small">${cs.length} carte${cs.length > 1 ? 's' : ''} · environ ${Math.max(1, Math.round(cs.length * 0.7))} min</span></div></section>`;
  }

  /* ---------- Le briefing ---------- */
  function ouvrir() {
    if (!cartes.length) return;
    i = 0; bilan = []; enCours = true;
    if (!ov) { ov = document.createElement('div'); ov.className = 'br-ov'; document.body.appendChild(ov);
      document.addEventListener('keydown', e => { if (ov && !ov.hidden && e.key === 'Escape' && !document.querySelector('.modal-wrap') && !GA.appel.estOuvert()) fermer(); }); }
    ov.hidden = false; document.body.classList.add('ap-open');
    rendre();
  }
  function fermer() { enCours = false; if (ov) { ov.hidden = true; ov.innerHTML = ''; } document.body.classList.remove('ap-open'); if (location.hash === '#bord' || !location.hash) GA.dashboardView.render(); }

  function carteHtml(c) {
    const pr = c.p && GA.pipe.principal(c.p), tel = pr && pr.telephone;
    const tete = `<div class="br-head"><span class="br-k br-${c.type}">${LIB[c.type]}</span><span class="muted small">${i + 1} / ${cartes.length}</span></div>`;
    if (c.type === 'relance') {
      const due = c.p.date_relance === GA.svc.today() ? 'C’est aujourd’hui' : 'Prévu le ' + fmtDate(c.p.date_relance);
      return `${tete}<h2 class="br-t">${esc(c.p.prochaine_action || 'Reprendre contact')}</h2>
        <p class="br-s"><b>${esc(c.p.nom)}</b> · ${esc(GA.pipe.etape(c.p.statut).label)} · ${due}</p>
        ${c.e ? `<blockquote class="br-q"><span class="muted small">Dernier échange · ${fmtDate(c.e.date)}</span>${esc(c.e.commentaire || '')}</blockquote>` : '<p class="muted">Aucun échange enregistré pour ce dossier.</p>'}
        ${pr ? `<p class="br-s">Interlocuteur : <b>${esc(pr.nom || pr.entreprise)}</b>${pr.fonction ? ' · ' + esc(pr.fonction) : ''}${tel ? ' · ' + esc(pr.telephone) : ''}</p>` : ''}
        ${GA.elan.progHtml(c.p)}
        <div class="br-acts">${GA.pipe.contactsDe(c.p).some(x => x.telephone || x.email) ? '<button class="btn primary lg" data-a="appel">📞 Passer l’appel</button>' : '<button class="btn primary lg" data-a="fait">C’est fait</button>'}<button class="btn lg" data-a="ouvrir">Ouvrir le dossier</button><button class="btn ghost" data-a="plus-tard">Plus tard</button></div>`;
    }
    if (c.type === 'pause') return `${tete}<h2 class="br-t">Reprendre ${esc(c.p.nom)} ?</h2>
        <p class="br-s">Mis en pause : ${esc((GA.RAISONS_BLOCAGE.find(r => r.key === c.p.blocage_raison) || {}).label || 'raison non précisée')}${c.p.blocage_precision ? ' — ' + esc(c.p.blocage_precision) : ''}. Reprise prévue le ${fmtDate(c.p.reexamen_le)}.</p>
        <div class="br-acts"><button class="btn primary lg" data-a="reprendre">Reprendre le dossier</button><button class="btn lg" data-a="ouvrir">Ouvrir le dossier</button><button class="btn ghost" data-a="plus-tard">Plus tard</button></div>`;
    if (c.type === 'victoire') return `${tete}<h2 class="br-t">${esc(nomU(c.ev.auteur_id))} a fait avancer ${esc(c.p.nom)}</h2>
        <p class="br-s">${esc(GA.pipe.etape(c.ev.avant.statut).label)} → <b>${esc(GA.pipe.etape(c.ev.apres.statut).label)}</b> · ${fmtDate(c.ev.created_at.slice(0, 10))}</p>
        ${GA.elan.progHtml(c.p)}
        <div class="br-acts"><button class="btn primary lg" data-a="vu">Bien vu, suivant</button><button class="btn lg" data-a="ouvrir">Voir le dossier</button></div>`;
    if (c.type === 'lieu') {
      const x = c.x, d = x.dims || {}, t = GA.TYPOLOGIES.find(y => y.key === x.typologie) || {};
      const pre = (x.ev && x.ev.pre && x.ev.pre.criteres || []).filter(k => k.pts != null).sort((a, b) => b.s - a.s).slice(0, 3);
      return `${tete}<h2 class="br-t">${esc(t.icon || '')} ${esc(x.nom)}</h2>
        <p class="br-s">${esc(t.label || '')}${x.commune ? ' · ' + esc(x.commune) : ''} · ${x.nouveau ? '<b>absent de l’étude précédente</b>' : 'pas encore examiné'} · étude du ${fmtDate(String(c.etude.created_at).slice(0, 10))}</p>
        <div class="br-facts">${pre.map(k => `<div><b>${esc(k.val)}</b><span>${esc(k.lab)}</span></div>`).join('')}</div>
        <p class="br-s">${d.potentiel ? `Potentiel ${Math.round(d.potentiel.note)}/100 (${d.potentiel.complet ? 'analyse complète' : 'pré-score, à confirmer'})` : ''}${d.logistique ? ' · ' + esc(d.logistique.texte) : ''}</p>
        <p class="small muted">Qualité de l’information : ${esc(d.information ? d.information.texte : (x.preuve || '—'))}</p>
        <div id="br-acteurs"></div>
        <div class="br-acts"><button class="btn primary lg" data-a="decideur">Trouver qui décide</button><button class="btn lg" data-a="ecarter">Écarter</button><button class="btn ghost" data-a="plus-tard">Plus tard</button></div>`;
    }
    return `${tete}<h2 class="br-t">Quelle est la suite pour ${esc(c.p.nom)} ?</h2>
      <p class="br-s">${esc(GA.pipe.etape(c.p.statut).label)} · aucune prochaine étape n’est prévue.</p>${GA.elan.progHtml(c.p)}
      <div class="br-acts"><button class="btn primary lg" data-a="fait">Noter la suite</button><button class="btn lg" data-a="ouvrir">Ouvrir le dossier</button><button class="btn ghost" data-a="plus-tard">Plus tard</button></div>`;
  }

  function finHtml() {
    const n = GA.appel.candidats().length;
    const r = bilan.filter(b => b !== 'plus tard' && b !== 'vu');
    return `<div class="br-head"><span class="br-k br-fin">Briefing terminé</span></div>
      <h2 class="br-t">${r.length ? 'Belle reprise.' : 'Vous êtes à jour.'}</h2>
      ${r.length ? `<ul class="br-bilan">${r.map(b => `<li>✓ ${esc(b)}</li>`).join('')}</ul>` : '<p class="br-s">Les cartes reportées reviendront demain.</p>'}
      <div class="br-acts">${n ? `<button class="btn primary lg" data-a="serie">📞 Enchaîner des appels (${Math.min(3, n)} prêt${Math.min(3, n) > 1 ? 's' : ''})</button>` : ''}<button class="btn lg" data-a="fermer">Retour au Cockpit</button></div>
      <p class="small muted">La série est une proposition : vous pourrez vous arrêter, changer de contact ou la reprendre plus tard.</p>`;
  }

  function rendre() {
    const fin = i >= cartes.length;
    ov.innerHTML = `<div class="br-in"><header class="ap-top"><button class="icon-btn" data-fermer aria-label="Fermer">✕</button><span class="ap-ctx">Briefing</span><span class="grow"></span>
        <div class="br-dots">${cartes.map((_, k) => `<i class="${k < i ? 'ok' : k === i ? 'on' : ''}"></i>`).join('')}</div></header>
      <article class="br-card" key="${i}">${fin ? finHtml() : carteHtml(cartes[i])}</article></div>`;
    ov.querySelector('[data-fermer]').onclick = fermer;
    ov.querySelectorAll('[data-a]').forEach(b => b.onclick = () => agir(b.dataset.a, b));
    GA.elan.animer(ov);
  }
  function suivante(trace) { if (trace) bilan.push(trace); const c = cartes[i]; if (c) marquer(c.k); i++; rendre(); }

  async function agir(a, b) {
    const c = cartes[i];
    if (a === 'fermer') return fermer();
    if (a === 'serie') { fermer(); return GA.appel.lancerSerie([]); }
    if (a === 'plus-tard') return suivante('plus tard');
    if (a === 'vu') return suivante('vu');
    if (a === 'ouvrir') { const id = c.p ? c.p.id : null; marquer(c.k); fermer(); if (id) GA.app.openProspect(id); return; }
    if (a === 'appel') { marquer(c.k); const p = c.p; ov.hidden = true; await GA.appel.ouvrir(p); attendreAppel(() => { ov.hidden = false; document.body.classList.add('ap-open'); suivante('Appel à ' + p.nom); }); return; }
    if (a === 'fait') { GA.elan.fait(c.p, { apres: () => suivante('Suite notée : ' + c.p.nom) }); return; }
    if (a === 'reprendre') { marquer(c.k); fermer(); GA.app.openProspect(c.p.id); setTimeout(() => { const x = document.querySelector('[data-act="debloquer"]'); if (x) x.click(); }, 500); return; }
    if (a === 'ecarter') {
      b.disabled = true;
      if (await run(() => GA.sourcing.decider(c.etude.id, c.x.id, 'ecarte', 'Écarté depuis le briefing'))) { montrerLieu(c.x.id); suivante('Emplacement écarté : ' + c.x.nom); } else b.disabled = false;
      return;
    }
    if (a === 'decideur') {
      b.disabled = true; b.textContent = 'Recherche…';
      const box = ov.querySelector('#br-acteurs');
      const acts = await run(() => GA.sourcing.identifierActeurs(Object.assign({ etude_id: c.etude.id, sources: c.x.sources || [], infos: c.x.infos || {} }, c.x), t => { b.textContent = t; }));
      montrerLieu(c.x.id);
      if (!acts) { b.disabled = false; b.textContent = 'Réessayer'; return; }
      const CERT = { verifie: ['vérifié', 'ok'], probable: ['probable', ''], hypothese: ['hypothèse', 'warn'] };
      const ROLE = { proprietaire: 'Propriétaire', exploitant: 'Exploitant', gestionnaire: 'Gestionnaire', collectivite: 'Collectivité', enseigne: 'Enseigne' };
      box.innerHTML = acts.length ? `<div class="br-acteurs">${acts.map((x, k) => `<div class="br-act" style="animation-delay:${k * 0.25}s"><b>${esc(ROLE[x.role] || x.role)} : ${esc(x.nom)}</b>
          <span class="tag ${CERT[x.certitude] ? CERT[x.certitude][1] : ''}">${esc(CERT[x.certitude] ? CERT[x.certitude][0] : x.certitude)}</span>
          <small>${esc(x.source || '')}${x.infos && x.infos.dirigeants && x.infos.dirigeants.length ? ' · dirigeant public : ' + esc(x.infos.dirigeants[0].nom) : ''}</small></div>`).join('')}</div>`
        : '<p class="muted">Aucun acteur trouvé dans les sources publiques pour cet emplacement. Le repérage sur place reste la meilleure piste.</p>';
      const acts2 = ov.querySelector('.br-acts');
      acts2.innerHTML = `<button class="btn primary lg" data-a="creer">Créer l’opportunité CRM</button><button class="btn lg" data-a="ecarter">Écarter</button><button class="btn ghost" data-a="plus-tard">Plus tard</button>`;
      c.acteurs = acts;
      acts2.querySelectorAll('[data-a]').forEach(x => x.onclick = () => agir(x.dataset.a, x));
      return;
    }
    if (a === 'creer') {
      b.disabled = true;
      const p = await run(() => GA.sourcing.creerDossier(Object.assign({ etude_id: c.etude.id }, c.x), c.acteurs || []));
      if (!p) { b.disabled = false; return; }
      await GA.app.reload({ keepPanel: true });
      GA.elan.levelup('Nouvelle opportunité', c.x.nom + ' entre dans le pipeline');
      suivante('Opportunité CRM créée : ' + c.x.nom);
    }
  }
  // Revient au briefing quand le mode appel se ferme.
  function attendreAppel(fn) { const t = setInterval(() => { if (!GA.appel.estOuvert()) { clearInterval(t); fn(); } }, 300); }

  return { apercu, ouvrir, construire, precedente };
})();
