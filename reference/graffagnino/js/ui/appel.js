/* Mode appel : passer de l'intention à l'appel, puis noter le résultat en un geste.
   Tout ce qui est écrit va dans les données existantes (échanges, interlocuteurs, dossier) : aucune double saisie.
   Les séries d'appels sont une proposition : on peut s'arrêter, changer de contact ou reprendre plus tard.
   Aucun chiffre commercial inventé : l'accroche ne s'appuie que sur ce que le dossier contient. */
window.GA = window.GA || {};

GA.appel = (function () {
  const { esc, run, fmtDate } = GA.ui;
  let ov = null, etat = null;

  const joignable = c => c && (c.telephone || c.email);
  const telDe = c => String(c.telephone || '').replace(/[^\d+]/g, '');
  const nomC = c => c ? (c.nom || c.entreprise || 'l’interlocuteur') : 'l’interlocuteur';
  const lab = (l, k) => (l.find(x => x.key === k) || {}).label || '';
  const typoLab = { supermarche: 'votre parking', station: 'votre station', gare: 'le parvis de la gare', commercial: 'votre zone commerciale', parking: 'votre parking', loisirs: 'votre site', hotel: 'votre établissement' };
  const pourquoiTypo = { supermarche: 'pour vos clients en fin de journée, quand ils repartent avec leurs courses', station: 'pour vos clients qui passent à toute heure', gare: 'pour les voyageurs du soir', commercial: 'pour les clients de la zone en soirée', parking: 'pour les usagers du parking le soir', loisirs: 'pour vos visiteurs en soirée', hotel: 'pour vos clients le soir' };
  const OBJECTIF = {
    repere: 'trouver qui décide pour cet emplacement', qualifie: 'parler à la personne qui décide', interlocuteur: 'obtenir un rendez-vous de 20 minutes sur place',
    discussion: 'fixer la visite ou convenir de l’envoi d’une proposition', negociation: 'avancer sur les conditions et lever les dernières questions', accord: 'fixer la date de signature', signe: 'planifier l’installation',
  };
  const OBJECTIONS = [
    ['Je n’ai pas le temps.', 'Proposer un rendez-vous court, au jour qu’il choisit.'],
    ['Ce n’est pas moi qui décide.', 'Demander le nom et le moyen de joindre la personne qui décide ; l’ajouter ensuite aux interlocuteurs.'],
    ['Envoyez-moi un email.', 'Accepter, et convenir d’une date pour en reparler.'],
    ['Combien ça me rapporte ?', 'Ne pas improviser de chiffre : proposer d’en parler au rendez-vous, sur la base des conditions GRAFFAGNINO.'],
  ];

  // Ce que l'on sait de la fiabilité d'un contact : jamais présenté comme plus certain qu'il ne l'est.
  function fiabilite(c) {
    if (!c) return '';
    if (c.source === 'sourcing') { const m = /certitude : (\w+)/.exec(c.notes || ''); return `<span class="tag warn" title="${esc(c.notes || '')}">identifié par le sourcing · ${esc(m ? m[1] : 'à confirmer')}</span>`; }
    if (c.source === 'migration_v1') return '<span class="tag">repris de la V1</span>';
    if (c.pouvoir === 'a_confirmer') return '<span class="tag">pouvoir à confirmer</span>';
    return '';
  }

  /* ---------- Candidats d'une série : dossiers ouverts, joignables, à faire en premier ---------- */
  function candidats(exclure) {
    const me = GA.auth.current(), today = GA.svc.today();
    return GA.store.prospects.filter(p => GA.pipe.estOuvert(p) && !p.bloque && p.statut !== 'signe' && GA.perm.canEditProspect(me, p)
        && (p.responsable_id === me.id || !p.responsable_id) && !(exclure || []).includes(p.id)
        && GA.pipe.contactsDe(p).some(c => c.telephone))
      .filter(p => !p.date_relance || p.date_relance <= today)   // un dossier planifié plus tard n'est pas relancé avant l'heure
      .map(p => ({ p, du: p.date_relance && p.date_relance <= today }))
      .sort((a, b) => (b.du - a.du) || GA.pipe.rangSignature(b.p) - GA.pipe.rangSignature(a.p))
      .map(x => x.p);
  }

  async function echangesDe(p) { try { return (await GA.svc.listExchanges(p.id)).sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at)); } catch (e) { return []; } }
  function tentatives(ex) { let n = 0; for (const e of ex) { if (e.type === 'appel' && /^Pas de réponse/.test(e.commentaire || '')) n++; else break; } return n; }

  /* ---------- Ouverture ---------- */
  async function ouvrir(p, opts) {
    opts = opts || {};
    const cs = GA.pipe.contactsDe(p).filter(joignable).sort((a, b) => (b.principal - a.principal) || (!!b.telephone - !!a.telephone));
    const c = cs.find(x => x.id === opts.contactId) || cs[0] || null;
    etat = { p, c, cs, ex: await echangesDe(p), etape: opts.retour ? 'resultat' : 'prep', serie: opts.serie || null, fait: opts.fait || 0, resultat: null, debut: null };
    if (!ov) {
      ov = document.createElement('div'); ov.className = 'ap-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
      document.body.appendChild(ov);
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && ov && !ov.hidden && !document.querySelector('.modal-wrap')) fermer(); });
    }
    ov.hidden = false; document.body.classList.add('ap-open');
    rendre();
  }
  function fermer() { if (ov) { ov.hidden = true; ov.innerHTML = ''; } document.body.classList.remove('ap-open'); etat = null; }
  const estOuvert = () => !!(ov && !ov.hidden && etat);

  /* ---------- Rendu ---------- */
  function rendre() {
    const { p, c, cs, ex, etape, serie } = etat;
    const s = GA.pipe.etape(p.statut), typo = GA.TYPOLOGIES.find(t => t.key === p.typologie);
    const ed = GA.perm.canEditProspect(GA.auth.current(), p);
    const n = tentatives(ex);
    const prep = `
      <div class="ap-who">
        <div class="ap-av">${esc(nomC(c).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?')}</div>
        <div class="ap-id"><h2>${esc(nomC(c))}</h2>
          <p>${esc([c && c.fonction, c && c.nom && c.entreprise].filter(Boolean).join(' · ') || lab(GA.ROLES_CONTACT, c && c.role))}</p>
          <div class="ap-tags">${c ? `<span class="tag">${esc(lab(GA.ROLES_CONTACT, c.role))}</span><span class="tag">${esc(lab(GA.POUVOIRS, c.pouvoir))}</span>` : ''}${fiabilite(c)}</div></div>
      </div>
      ${cs.length > 1 ? `<div class="ap-cs">${cs.map(x => `<button class="chip ${x === c ? 'on' : ''}" data-c="${esc(x.id)}">${esc(nomC(x))}</button>`).join('')}</div>` : ''}
      ${c && c.telephone ? `<a class="ap-call" href="tel:${esc(telDe(c))}" data-appeler>📞 Appeler <span>${esc(c.telephone)}</span></a>`
        : c && c.email ? `<a class="ap-call" href="mailto:${esc(c.email)}" data-ecrire>✉ Écrire à ${esc(c.email)}</a>` : '<div class="bandeau warn">Aucun numéro ni email pour ce dossier. Ajoutez un interlocuteur depuis la fiche.</div>'}
      <div class="ap-alt">${c && c.telephone ? `<button class="link" data-copier>Copier le numéro</button>` : ''}${c && c.email ? `<a class="link" href="mailto:${esc(c.email)}?subject=${encodeURIComponent('GRAFFAGNINO · ' + p.nom)}&body=${encodeURIComponent(mail(p, c))}" data-ecrire>Préférer un email</a>` : ''}
        ${c && c.telephone ? `<a class="link" href="sms:${esc(telDe(c))}?&body=${encodeURIComponent(sms(p, c))}" data-ecrire>Envoyer un SMS</a>` : ''}
        ${n ? `<span class="muted small">${n} tentative${n > 1 ? 's' : ''} sans réponse jusqu’ici</span>` : ''}</div>
      <section class="ap-box"><h3>Objectif de l’appel</h3><p>${esc(OBJECTIF[p.statut] || 'faire avancer le dossier')}.</p></section>
      <section class="ap-box"><h3>Pour entrer en matière</h3>
        <p>« Bonjour, ${esc(GA.elan.prenom(GA.auth.current()) || '')} de GRAFFAGNINO : nous préparons des pizzas artisanales dans notre laboratoire de Baillet-en-France. Je vous appelle au sujet de ${esc(typoLab[p.typologie] || 'votre emplacement')}${p.commune ? ' à ' + esc(p.commune) : ''}. »</p>
        <p class="muted">« Nous aimerions y installer un distributeur de pizzas ${esc(pourquoiTypo[p.typologie] || 'pour vos clients en soirée')}. Auriez-vous quelques minutes pour en parler ? »</p>
        <p class="hint">Phrases à adapter : elles ne citent que ce que le dossier contient.</p></section>
      <details class="ap-box"><summary>Objections fréquentes</summary>${OBJECTIONS.map(([q, r]) => `<p><b>${esc(q)}</b><br><span class="muted">${esc(r)}</span></p>`).join('')}</details>
      <section class="ap-box"><h3>Ce que l’on sait</h3>
        <p><b>${typo ? typo.icon + ' ' : ''}${esc(p.nom)}</b> · ${esc(s.label)}${p.commune ? ' · ' + esc(p.commune) : ''}</p>
        ${p.prochaine_action ? `<p class="muted">Prévu : ${esc(p.prochaine_action)}${p.date_relance ? ' (' + fmtDate(p.date_relance) + ')' : ''}</p>` : ''}
        ${ex.slice(0, 2).map(e => `<p class="ap-ex"><span class="muted small">${fmtDate(e.date)} · ${esc((GA.TYPES_ECHANGE.find(t => t.key === e.type) || {}).label || e.type)}</span><br>${esc(e.commentaire || '')}</p>`).join('') || '<p class="muted">Aucun échange enregistré pour l’instant.</p>'}
      </section>`;
    const res = etat.resultat ? apresHtml() : `
      <button class="link ap-back" data-retour>← Revenir à la préparation</button>
      <h3 class="ap-h">Comment s’est passé l’appel ?</h3>
      ${ed ? `<div class="ap-out">
        <button class="ap-o" data-o="absent"><b>Pas de réponse</b><small>nouvel essai dans 2 jours</small></button>
        <button class="ap-o" data-o="rappeler"><b>À rappeler</b><small>vous choisissez quand</small></button>
        <button class="ap-o" data-o="interesse"><b>Intéressé</b><small>l’intérêt est noté au contact</small></button>
        <button class="ap-o ap-rdv" data-o="rdv"><b>Rendez-vous obtenu</b><small>date et heure</small></button>
      </div>
      <div class="ap-detail" id="ap-detail"></div>
      <label class="fld"><span>En une phrase (facultatif)</span><input id="ap-note" placeholder="Ex. : rappeler après 17 h, il en parle à sa direction"></label>`
        : '<p class="muted">Ce dossier est en lecture seule pour vous.</p>'}`;
    ov.innerHTML = `<div class="ap-in">
      <header class="ap-top"><button class="icon-btn" data-fermer aria-label="Fermer">✕</button>
        <span class="ap-ctx">${serie ? `Série d’appels · ${etat.fait + 1} sur ${etat.fait + serie.length + 1}` : 'Mode appel'}</span>
        <span class="grow"></span>${serie ? '<button class="btn ghost" data-stop>Arrêter là</button>' : ''}<button class="btn ghost" data-fiche>Ouvrir la fiche</button></header>
      <div class="ap-grid ${etape === 'resultat' ? 'is-res' : ''}">
        <div class="ap-prep">${prep}</div>
        <div class="ap-res">${res}${etape === 'prep' && !etat.resultat ? '<button class="btn block ap-noter" data-noter>Noter le résultat</button>' : ''}</div>
      </div></div>`;
    lier();
  }

  function mail(p, c) {
    return `Bonjour${c && c.nom ? ' ' + c.nom : ''},\n\nJe me permets de vous contacter au sujet de ${typoLab[p.typologie] || 'votre emplacement'}${p.commune ? ' à ' + p.commune : ''}. GRAFFAGNINO prépare des pizzas artisanales dans son laboratoire de Baillet-en-France et souhaiterait y installer un distributeur.\n\nSeriez-vous disponible pour un court échange ?\n\nBien cordialement,\n${(GA.auth.current() || {}).nom || ''}`;
  }
  function sms(p, c) { return `Bonjour${c && c.nom ? ' ' + c.nom : ''}, ${(GA.auth.current() || {}).nom || ''} de GRAFFAGNINO (pizzas artisanales, Baillet-en-France). Je souhaiterais vous parler d'un distributeur de pizzas sur ${typoLab[p.typologie] || 'votre emplacement'}. Quand puis-je vous appeler ?`; }

  /* ---------- Interactions ---------- */
  function lier() {
    const q = s => ov.querySelector(s), qa = s => [...ov.querySelectorAll(s)];
    q('[data-fermer]').onclick = fermer;
    q('[data-fiche]').onclick = () => { const id = etat.p.id; fermer(); GA.app.openProspect(id); };
    const stop = q('[data-stop]'); if (stop) stop.onclick = () => finSerie(true);
    qa('[data-c]').forEach(b => b.onclick = () => { etat.c = etat.cs.find(x => x.id === b.dataset.c); rendre(); });
    const ap = q('[data-appeler]');
    if (ap) ap.addEventListener('click', () => { etat.debut = Date.now(); setTimeout(passerResultat, 600); });
    qa('[data-ecrire]').forEach(a => a.addEventListener('click', () => setTimeout(passerResultat, 600)));
    const cp = q('[data-copier]');
    if (cp) cp.onclick = () => { const t = etat.c.telephone; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => GA.ui.toast('Numéro copié')).catch(() => GA.ui.toast(t)); };
    const nt = q('[data-noter]'); if (nt) nt.onclick = passerResultat;
    const rt = q('[data-retour]'); if (rt) rt.onclick = () => { etat.etape = 'prep'; const g = ov.querySelector('.ap-grid'); if (g) g.classList.remove('is-res'); };
    qa('[data-o]').forEach(b => b.onclick = () => choisir(b.dataset.o, b));
    qa('[data-suivant]').forEach(b => b.onclick = () => suivant(b.dataset.suivant));
    const autre = q('[data-autre]'); if (autre) autre.onclick = choisirAutre;
    const fin = q('[data-fin]'); if (fin) fin.onclick = () => finSerie(false);
    const ics = q('[data-ics]'); if (ics) ics.onclick = telechargerIcs;
    const serieBtn = q('[data-serie]'); if (serieBtn) serieBtn.onclick = () => lancerSerie(etat ? [etat.p.id] : []);
  }

  // Passe à la saisie du résultat sans reconstruire l'écran (une sélection en cours n'est jamais perdue).
  function passerResultat() {
    if (!etat || etat.etape === 'resultat') return;
    etat.etape = 'resultat';
    const g = ov.querySelector('.ap-grid'); if (g) g.classList.add('is-res');
    const n = ov.querySelector('[data-noter]'); if (n) n.remove();
    const h = ov.querySelector('.ap-res .ap-h'); if (h) h.scrollIntoView({ block: 'nearest' });
  }

  function choisir(o, b) {
    ov.querySelectorAll('[data-o]').forEach(x => x.classList.toggle('on', x === b));
    const d = ov.querySelector('#ap-detail');
    const chips = (pfx, list) => `<div class="quick">${list.map(([n, l]) => `<button type="button" class="chip" data-${pfx}="${n}">${l}</button>`).join('')}</div>`;
    if (o === 'absent') d.innerHTML = `<p class="muted small">Prochain essai le ${fmtDate(GA.pipe.plusJours(2))}, à un autre moment de la journée. Rien n’est perdu : la plupart des décideurs se joignent en plusieurs essais.</p><button class="btn primary block" data-valider>Enregistrer</button>`;
    if (o === 'rappeler') d.innerHTML = `<label class="fld"><span>Rappeler le</span><input type="date" id="ap-date" value="${GA.pipe.plusJours(3)}"></label>${chips('j', [[1, 'Demain'], [3, '+3 j'], [7, '+1 sem.'], [14, '+2 sem.']])}<button class="btn primary block" data-valider>Enregistrer</button>`;
    if (o === 'interesse') d.innerHTML = `<label class="fld"><span>Prochaine étape</span><input id="ap-next" value="Fixer un rendez-vous sur place"></label><label class="fld"><span>Pour le</span><input type="date" id="ap-date" value="${GA.pipe.plusJours(3)}"></label><button class="btn primary block" data-valider>Enregistrer</button>`;
    if (o === 'rdv') d.innerHTML = `<div class="two"><label class="fld"><span>Date du rendez-vous *</span><input type="date" id="ap-date" value="${GA.pipe.plusJours(3)}"></label><label class="fld"><span>Heure *</span><input type="time" id="ap-heure" value="10:00"></label></div>
      <label class="fld"><span>Lieu</span><input id="ap-lieu" value="${esc([etat.p.adresse, etat.p.commune].filter(Boolean).join(', ') || 'Sur place')}"></label><button class="btn primary block" data-valider>Enregistrer le rendez-vous</button>`;
    d.querySelectorAll('[data-j]').forEach(x => x.onclick = () => { d.querySelector('#ap-date').value = GA.pipe.plusJours(+x.dataset.j); });
    d.querySelector('[data-valider]').onclick = e => enregistrer(o, e.currentTarget);
  }

  async function enregistrer(o, btn) {
    const { p, c } = etat;
    const v = id => { const x = ov.querySelector(id); return x ? x.value.trim() : ''; };
    const note = v('#ap-note'), date = v('#ap-date'), heure = v('#ap-heure');
    if ((o === 'rappeler' || o === 'interesse' || o === 'rdv') && !date) { GA.ui.toast('Choisissez une date.', 'err'); return; }
    if (o === 'rdv' && !heure) { GA.ui.toast('Indiquez l’heure du rendez-vous.', 'err'); return; }
    btn.disabled = true;
    const qui = nomC(c), n = tentatives(etat.ex) + 1;
    const hFr = heure ? heure.replace(':', ' h ') .replace(' h 00', ' h') : '';
    const ok = await run(async () => {
      let com, next, rel, etapeVisee = null;
      if (o === 'absent') { com = `Pas de réponse (tentative ${n})`; next = p.prochaine_action || `Rappeler ${qui}`; rel = GA.pipe.plusJours(2); }
      if (o === 'rappeler') { com = `À rappeler le ${fmtDate(date)}`; next = `Rappeler ${qui}`; rel = date; }
      if (o === 'interesse') { com = `${qui} est intéressé`; next = v('#ap-next') || 'Fixer un rendez-vous sur place'; rel = date; if (GA.pipe.ordre(p.statut) < 4) etapeVisee = 'discussion'; }
      if (o === 'rdv') { com = `Rendez-vous fixé le ${fmtDate(date)} à ${hFr}${v('#ap-lieu') ? ' · ' + v('#ap-lieu') : ''}`; next = `Rendez-vous sur place le ${fmtDate(date)} à ${hFr}`; rel = date; if (GA.pipe.ordre(p.statut) < 4) etapeVisee = 'discussion'; }
      await GA.svc.addExchange(p.id, { type: c && !c.telephone && c.email ? 'email' : 'appel', date: GA.svc.today(), commentaire: com + (note ? ' — ' + note : '') });
      if (c && (o === 'interesse' || o === 'rdv') && !['interesse', 'tres_interesse'].includes(c.interet)) await GA.svc.saveContact(p, { interet: 'interesse' }, c.id);
      await GA.app.reload({ keepPanel: true });
      const frais = GA.store.prospects.find(x => x.id === p.id) || p;
      let manq = [];
      if (etapeVisee) { manq = GA.pipe.manques(frais, etapeVisee); if (!manq.length) await GA.svc.changerEtape(frais, etapeVisee, { prochaine_action: next, date_relance: rel, commentaire: '' }); }
      if (!etapeVisee || manq.length) await GA.svc.updateProspect(p.id, { prochaine_action: next, date_relance: rel });
      return { etape: etapeVisee && !manq.length ? etapeVisee : null, manq };
    });
    if (!ok) { btn.disabled = false; return; }
    await GA.app.reload({ keepPanel: true });
    GA.elan.invalider();
    etat.p = GA.store.prospects.find(x => x.id === p.id) || p;
    etat.ex = await echangesDe(etat.p);
    etat.resultat = { o, date, heure: hFr, lieu: v('#ap-lieu'), etape: ok.etape, manq: ok.manq };
    if (o === 'rdv') GA.elan.levelup('Rendez-vous obtenu', `${etat.p.nom} · ${fmtDate(date)} à ${hFr}`);
    else if (ok.etape) GA.elan.celebrer(ok.etape, etat.p);
    else if (o === 'interesse') GA.elan.levelup('Intérêt noté', `${qui} · ${etat.p.nom} gagne une marche`);
    else GA.ui.toast(o === 'absent' ? `Tentative ${n} notée · nouvel essai le ${fmtDate(GA.pipe.plusJours(2))}` : 'Rappel planifié', 'win');
    try { sessionStorage.setItem('ga.pulse', p.id); } catch (e) {}
    GA.elan.jalonsNouveaux();
    rendre();
  }

  /* ---------- Après le résultat : préparation du rendez-vous, suite libre ---------- */
  function apresHtml() {
    const r = etat.resultat, p = etat.p, reste = etat.serie ? etat.serie.filter(id => GA.store.prospects.some(x => x.id === id)) : null;
    const prochains = reste ? reste.map(id => GA.store.prospects.find(x => x.id === id)) : candidats([p.id]).slice(0, 3);
    const rdv = r.o === 'rdv' ? `<div class="ap-rdvcard"><div class="eyebrow">Rendez-vous</div><b>${fmtDate(r.date)} · ${esc(r.heure)}</b><span>${esc(r.lieu || '')}</span>
      <button class="btn" data-ics>Ajouter à mon agenda</button></div>
      <section class="ap-box"><h3>Pour préparer le rendez-vous</h3><ul class="ap-check">
        <li>Qui : ${esc(nomC(etat.c))}${etat.c && etat.c.fonction ? ' (' + esc(etat.c.fonction) + ')' : ''}${etat.c && etat.c.pouvoir !== 'decideur' ? ' · vérifier qui signe' : ''}</li>
        <li>Repérer sur place : emplacement précis, électricité, éclairage, passage le soir.</li>
        <li>Objectif : convenir des conditions et de la suite (proposition, date).</li>
        ${GA.pipe.potentiel(p) ? `<li>Potentiel de l’emplacement : ${GA.pipe.potentiel(p).total}/100 (${esc(GA.pipe.potentiel(p).source)}).</li>` : ''}
      </ul></section>` : '';
    const msg = { absent: 'Tentative notée.', rappeler: 'Rappel planifié.', interesse: 'Intérêt noté.', rdv: 'Rendez-vous enregistré.' }[r.o];
    return `<div class="ap-done"><div class="ap-ok">✓</div><h3 class="ap-h">${msg}</h3>
      <p class="muted">Échange ajouté à l’historique${r.etape ? ' · étape « ' + esc(GA.pipe.etape(r.etape).label) + ' »' : ''}. Prochaine étape : ${esc(p.prochaine_action || '—')}.</p>
      ${r.manq && r.manq.length ? `<p class="small muted">Pour changer d’étape plus tard : ${esc(r.manq.join(' ; '))}.</p>` : ''}</div>
      ${rdv}${GA.elan.progHtml(p, true)}
      <div class="ap-next">${prochains.length ? `<h3 class="ap-h">${etat.serie ? 'Appel suivant' : 'D’autres appels sont prêts'}</h3>
        ${prochains.slice(0, etat.serie ? 1 : 3).map(x => { const pr = GA.pipe.principal(x) || GA.pipe.contactsDe(x).find(c => c.telephone); return `<button class="opp-it" data-suivant="${esc(x.id)}"><span class="stg" style="--c:${GA.pipe.etape(x.statut).color}">📞</span><span><span class="t">${esc(x.nom)}</span><span class="s">${esc(pr ? nomC(pr) : '')} · ${esc(x.prochaine_action || GA.pipe.etape(x.statut).label)}</span></span><span class="r">${x.date_relance ? fmtDate(x.date_relance) : ''}</span></button>`; }).join('')}
        <div class="ap-acts">${etat.serie ? `<button class="btn" data-autre>Choisir un autre contact</button><button class="btn ghost" data-fin>Arrêter là</button>` : `<button class="btn ghost" data-fermer2>Terminer</button>`}</div>`
        : '<p class="muted">Aucun autre appel prêt pour l’instant.</p><div class="ap-acts"><button class="btn primary" data-fermer2>Terminer</button></div>'}</div>`;
  }
  function suivant(id) {
    const p = GA.store.prospects.find(x => x.id === id); if (!p) return;
    const serie = etat.serie ? etat.serie.filter(x => x !== id) : null, fait = etat.fait + 1;
    ouvrir(p, { serie: serie || [], fait });
  }
  function choisirAutre() {
    const deja = [etat.p.id, ...(etat.serie || [])];
    const l = candidats(deja.slice(0, 1)).slice(0, 8);
    ov.querySelector('.ap-next').innerHTML = `<h3 class="ap-h">Choisir le prochain appel</h3>${l.map(x => `<button class="opp-it" data-suivant="${esc(x.id)}"><span class="stg" style="--c:${GA.pipe.etape(x.statut).color}">📞</span><span><span class="t">${esc(x.nom)}</span><span class="s">${esc(GA.pipe.etape(x.statut).label)}${x.prochaine_action ? ' · ' + esc(x.prochaine_action) : ''}</span></span><span class="r">${x.date_relance ? fmtDate(x.date_relance) : ''}</span></button>`).join('')}<div class="ap-acts"><button class="btn ghost" data-fin>Arrêter là</button></div>`;
    lier();
  }
  function finSerie(sansResultat) {
    const n = etat ? etat.fait + (etat.resultat ? 1 : 0) : 0;
    fermer();
    if (n) GA.ui.toast(`Série terminée : ${n} appel${n > 1 ? 's' : ''} noté${n > 1 ? 's' : ''}. Vous reprendrez quand vous voudrez.`, 'win');
    if (location.hash === '#bord') GA.dashboardView.render();
  }
  function lancerSerie(exclure) {
    const l = candidats(exclure).slice(0, 3);
    if (!l.length) { GA.ui.toast('Aucun dossier avec un numéro de téléphone à appeler pour l’instant.', 'err'); return; }
    ouvrir(l[0], { serie: l.slice(1).map(x => x.id), fait: 0 });
  }

  function telechargerIcs() {
    const r = etat.resultat, p = etat.p;
    const hm = /(\d{1,2})\D+(\d{0,2})/.exec(r.heure || '10 h') || [0, 10, 0];
    const h = +hm[1], m = +(hm[2] || 0);
    const d = r.date.replace(/-/g, ''), pad = x => String(x).padStart(2, '0');
    const fin = new Date(r.date + 'T' + pad(h) + ':' + pad(m) + ':00'); fin.setMinutes(fin.getMinutes() + 45);
    const dt = (x, hh, mm) => x + 'T' + pad(hh) + pad(mm) + '00';
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GRAFFAGNINO//Prospection//FR', 'BEGIN:VEVENT', 'UID:' + p.id + '-' + d + '@graffagnino',
      'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', 'DTSTART:' + dt(d, h, m), 'DTEND:' + dt(d, fin.getHours(), fin.getMinutes()),
      'SUMMARY:' + ('RDV GRAFFAGNINO · ' + p.nom).replace(/[,;]/g, ' '), 'LOCATION:' + String(r.lieu || '').replace(/[,;]/g, ' '),
      'DESCRIPTION:' + ('Rendez-vous avec ' + nomC(etat.c)).replace(/[,;]/g, ' '), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'rendez-vous-' + d + '.ics';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // Délégation des boutons « Terminer » générés après le résultat.
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-fermer2]')) { fermer(); if (location.hash === '#bord') GA.dashboardView.render(); } });

  return { ouvrir, fermer, estOuvert, candidats, lancerSerie };
})();
