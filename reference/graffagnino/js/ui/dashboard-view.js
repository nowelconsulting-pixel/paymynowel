/* Cockpit : mon objectif, mon action du moment, mes opportunités, mes victoires, ma progression.
   Une seule action principale (l'action du moment). La vue d'équipe détaillée reste disponible, repliée.
   Aucune probabilité de signature : des faits (étapes, intérêt, dates) et le potentiel géographique à part. */
window.GA = window.GA || {};

GA.dashboardView = (function () {
  const { $, $$, esc, avatar, zoneChip, run, fmtDate } = GA.ui;
  let data = { ex: [], ev: [] }, idx = 0, decouverte = null, absence, brief = '', etudes = [];
  let nbLieux = null;   // lieux uniques du référentiel des études (null si non lisible)

  const joursAvant = iso => iso ? Math.ceil((new Date(iso + 'T23:59:59').getTime() - Date.now()) / 86400000) : null;
  const gagne = p => p.statut === 'signe' || p.statut === 'installe';
  const plur = (n, s, p) => n + ' ' + (n > 1 ? (p || s + 's') : s);
  const typoIc = p => (GA.TYPOLOGIES.find(t => t.key === p.typologie) || {}).icon || '';
  const tel = (c, pid) => c && c.telephone ? `<a href="tel:${esc(c.telephone.replace(/\s/g, ''))}" data-call="${esc(pid || '')}">📞 Appeler</a>` : c && c.email ? `<a href="mailto:${esc(c.email)}">✉ Écrire</a>` : '';

  /* A. Mon objectif */
  function objectifHtml(P) {
    const o = (GA.store.objectifs || []).find(x => x.statut === 'actif') || (GA.store.objectifs || []).find(x => x.statut === 'atteint');
    const list = o ? P.filter(p => p.objectif_id === o.id || !p.objectif_id) : P;
    const cible = o ? Math.max(1, o.cible || 1) : 1;
    const signes = list.filter(gagne).length, pct = Math.min(100, Math.round(100 * signes / cible));
    const ouverts = list.filter(GA.pipe.estOuvert);
    const n = min => ouverts.filter(p => GA.pipe.ordre(p.statut) >= min).length;
    const etapes = [['Opportunités en cours', ouverts.length], ['Échanges engagés', n(4)], ['Négociations ouvertes', n(5)], ['Accords obtenus', n(6)]];
    const cle = ouverts.filter(p => p.prochaine_action).sort((a, b) => GA.pipe.rangSignature(b) - GA.pipe.rangSignature(a))[0];
    const j = o && joursAvant(o.date_cible);
    if (!o) return `<section class="ck-goal"><div class="eyebrow">Mon objectif</div><h2>Fixez votre prochain objectif</h2>
      <p class="foot">Un objectif de signatures donne le cap au cockpit. ${GA.perm.isAdmin(GA.auth.current()) ? '<button class="link" data-admin="objectifs">Définir un objectif →</button>' : 'Demandez-le à l’administrateur.'}</p></section>`;
    return `<section class="ck-goal"><div class="eyebrow">Mon objectif${o.date_cible ? ' · repère ' + fmtDate(o.date_cible) + (j >= 0 ? ' (' + plur(j, 'jour') + ')' : '') : ''}</div>
      <h2>${esc(o.nom)}</h2>
      <div class="ck-goal-row"><div class="ring" style="--p:${Math.max(pct, signes ? pct : 3)}"><div><b><span data-count="${signes}">${signes}</span>/${cible}</b><small>signé${cible > 1 ? 's' : ''}</small></div></div>
        <div class="ck-path">${etapes.map(([l, v]) => `<div class="stp ${v ? 'ok' : ''}"><i>${v ? '✓' : '·'}</i>${l}<b>${v}</b></div>`).join('')}</div></div>
      <div class="foot">${signes >= cible ? 'Objectif atteint 🎉 Bravo. La prospection continue : pensez au prochain objectif.'
        : cle ? `Prochaine étape importante : <button class="link" data-open="${esc(cle.id)}">${esc(cle.prochaine_action)} · ${esc(cle.nom)}</button>${cle.date_relance ? ' · ' + fmtDate(cle.date_relance) : ''}`
        : 'Chaque emplacement repéré est un point de départ.'}</div></section>`;
  }

  /* B. Mon action du moment */
  function maintenantHtml() {
    const c = GA.elan.meilleuresActions();
    if (!c.length) return `<section class="ck-now"><div class="eyebrow">Mon action du moment</div><h2>Trouver de nouveaux emplacements</h2>
      <p class="why">Aucune action en attente sur vos dossiers. Une étude d’implantation identifie en quelques minutes les meilleurs emplacements autour du laboratoire.</p>
      <div class="acts"><button class="btn primary lg" data-route="opp">Lancer une étude</button><button class="btn lg" data-new>Ajouter un emplacement</button></div></section>`;
    const a = c[idx % c.length], p = a.p, pr = GA.pipe.principal(p), pot = GA.pipe.potentielInfo(p);
    return `<section class="ck-now"><div class="eyebrow">Mon action du moment</div>
      <h2>${esc(a.titre)}</h2>
      <p class="why">${typoIc(p)} <b>${esc(p.nom)}</b> · ${esc(GA.pipe.etape(p.statut).label)}${pot.niveau === 'fort' ? ' · <span class="pot fort">★ Fort potentiel</span>' : ''}<br>${esc(a.pourquoi)}</p>
      ${pr ? `<div class="who">${avatar({ nom: pr.nom || pr.entreprise })}<div><b>${esc(pr.nom || pr.entreprise)}</b>${pr.fonction || (pr.nom && pr.entreprise) ? `<div class="small muted">${esc(pr.fonction || pr.entreprise)}</div>` : ''}</div>${tel(pr, p.id)}</div>` : ''}
      ${GA.elan.progHtml(p)}<div style="height:14px"></div>
      <div class="acts">${GA.pipe.contactsDe(p).some(x => x.telephone || x.email) && a.cta === 'fait' ? `<button class="btn primary lg" data-appel="${esc(p.id)}">📞 Passer l’appel</button><button class="btn lg" data-fait="${esc(p.id)}">C’est fait</button>`
        : a.cta === 'fait' ? `<button class="btn primary lg" data-fait="${esc(p.id)}">C’est fait</button><button class="btn lg" data-open="${esc(p.id)}">Ouvrir le dossier</button>`
        : `<button class="btn primary lg" data-open="${esc(p.id)}">Ouvrir le dossier</button>`}
        ${c.length > 1 ? `<button class="btn ghost alt" data-autre>Autre idée ↻ <span class="muted small">${(idx % c.length) + 1}/${c.length}</span></button>` : ''}</div>
      ${GA.appel.candidats().length > 1 ? `<button class="link ck-serie" data-serie>Ou enchaîner quelques appels (${Math.min(3, GA.appel.candidats().length)} prêts) · libre de s’arrêter à tout moment</button>` : ''}</section>`;
  }

  /* C. Mes opportunités */
  function opportunitesHtml(P) {
    const me = GA.auth.current();
    const list = P.filter(p => GA.pipe.estOuvert(p) && !p.bloque).sort((a, b) => (b.responsable_id === me.id) - (a.responsable_id === me.id) || GA.pipe.rangSignature(b) - GA.pipe.rangSignature(a)).slice(0, 5);
    const pause = P.filter(p => GA.pipe.estOuvert(p) && p.bloque).length;
    return `<section class="ck-sec"><header><h2>Mes opportunités</h2><span class="muted small">les plus proches de la signature</span><button class="link" data-route="crm">Tout le pipeline →</button></header>
      ${list.length ? `<div class="opp-list">${list.map(p => {
        const s = GA.pipe.etape(p.statut), k = GA.pipe.categorie(p), pot = GA.pipe.potentielInfo(p);
        return `<button class="opp-it" data-open="${esc(p.id)}"><span class="stg" style="--c:${s.color}">${typoIc(p) || s.ordre}</span>
          <span><span class="t">${esc(p.nom)}</span><span class="s">${GA.pipe.progression(p).next ? 'Prochaine marche : ' + esc(GA.pipe.progression(p).next) : esc(s.label)}${p.prochaine_action ? ' · ' + esc(p.prochaine_action) : ''}</span>${GA.elan.progHtml(p)}</span>
          <span class="r">${k === 'belle' ? `<span class="focus" style="--c:${GA.pipe.CATEGORIES.belle.color}">Belle opportunité</span>` : `<span class="pot ${pot.niveau}">${pot.niveau === 'fort' ? '★ ' : ''}${esc(pot.label)}</span>`}
          ${p.date_relance ? `<div>${fmtDate(p.date_relance)}</div>` : ''}</span></button>`; }).join('')}</div>`
        : '<div class="wins-empty">Vos opportunités apparaîtront ici dès le premier emplacement repéré.</div>'}
      ${pause ? `<p class="small muted" style="margin:10px 0 0">${plur(pause, 'dossier')} en pause, à reprendre à la date prévue (<button class="link" data-goto='${JSON.stringify({ vue: 'ouverts', etat: 'bloque' })}'>voir</button>).</p>` : ''}</section>`;
  }

  /* D. Mes victoires */
  // Carnet de route : l'histoire réelle du développement, datée à partir des données (jamais reconstituée).
  function premieresFois() {
    const out = [], P = GA.store.prospects;
    const min = (l, f) => l.map(f).filter(Boolean).sort()[0];
    const add = (d, txt, ic) => { if (d) out.push({ d: String(d).slice(0, 10), txt, ic }); };
    (GA.store.sites || []).filter(s => s.type === 'distributeur' && s.date_installation).forEach(s => add(s.date_installation, 'Distributeur installé : ' + s.nom, '★'));
    add(min(etudes, e => e.statut === 'terminee' && e.created_at), 'Première étude d’implantation', '◎');
    add(min(P, p => p.created_at), 'Premier dossier de prospection', '＋');
    add(min(data.ex.filter(e => e.type === 'rdv' || e.type === 'visite' || /^Rendez-vous fixé/.test(e.commentaire || '')), e => e.date), 'Premier rendez-vous', '◷');
    add(min(data.ex.filter(e => e.type === 'proposition'), e => e.date), 'Première proposition envoyée', '€');
    const premier = min => { const e = data.ev.filter(x => x.type === 'statut' && x.apres && GA.pipe.ordre(x.apres.statut) >= min && x.apres.statut !== 'abandonne').map(x => x.created_at).sort()[0]; return e; };
    add(premier(5), 'Première négociation ouverte', '↗'); add(premier(6), 'Premier accord', '✓'); add(premier(7), 'Première signature', '★');
    return out.sort((a, b) => b.d.localeCompare(a.d));
  }
  function victoiresHtml() {
    const v = GA.elan.victoires(data).slice(0, 4), h = premieresFois();
    return `<section class="ck-sec"><header><h2>Carnet de route</h2><span class="muted small">l’histoire du réseau, à partir de vos données</span></header>
      ${v.length ? `<h3 class="eyebrow" style="margin:0 0 10px">Ces 3 dernières semaines</h3><ul class="wins">${v.map(x => `<li><span class="ic ${x.g ? '' : 'g'}">${x.ic}</span><div><b>${esc(x.txt)}</b> · <button class="link" data-open="${esc(x.pid)}">${esc(x.nom)}</button>
        <small>${fmtDate(String(x.t).slice(0, 10))}${x.qui ? ' · ' + esc(x.qui) : ''}</small></div></li>`).join('')}</ul>` : ''}
      ${h.length ? `<h3 class="eyebrow" style="margin:18px 0 10px">Les grandes étapes</h3><ol class="carnet">${h.map(x => `<li><span class="ic">${x.ic}</span><div><b>${esc(x.txt)}</b><small>${fmtDate(x.d)}</small></div></li>`).join('')}</ol>`
        : '<div class="wins-empty">Les grandes étapes du réseau s’inscriront ici : première étude, premier rendez-vous, première signature…</div>'}</section>`;
  }

  /* E. Le réseau prend forme */
  // Réalisations commerciales cumulées de toute l'équipe, lues dans le CRM : rien ne baisse, rien ne mesure la présence.
  const ETAPES_OUVERTES = ['repere', 'qualifie', 'interlocuteur', 'discussion', 'negociation', 'accord'];
  const pasDeReponse = e => /^Pas de réponse/i.test(e.commentaire || '');
  function reseauChiffres(P) {
    const C = GA.store.contacts || [], today = GA.svc.today();
    const ex = data.ex.filter(e => P.some(p => p.id === e.prospect_id));
    // Emplacements repérés : référentiel des études (lieux uniques) + dossiers créés hors étude.
    const emplacements = (nbLieux != null ? nbLieux : 0) + P.filter(p => !p.lieu_id || nbLieux == null).length;
    // Contacts établis : interlocuteurs qui ont répondu (intérêt exprimé), et à défaut un interlocuteur par site
    // où un échange réel a eu lieu (appel abouti, rendez-vous, visite, proposition, ou étape « Échange » franchie).
    const repondu = C.filter(c => ['reserve', 'interesse', 'tres_interesse'].includes(c.interet));
    const avecRepondu = new Set(repondu.map(c => c.prospect_id));
    const echange = new Set(ex.filter(e => ['rdv', 'visite', 'proposition'].includes(e.type) || (e.type === 'appel' && !pasDeReponse(e))).map(e => e.prospect_id));
    P.forEach(p => { const s = p.statut === 'abandonne' ? p.statut_avant_abandon : p.statut; if (GA.pipe.ordre(s) >= 4) echange.add(p.id); });
    const contacts = repondu.length + [...echange].filter(id => !avecRepondu.has(id)).length;
    const opportunites = P.filter(p => ETAPES_OUVERTES.includes(p.statut)).length;
    const visites = ex.filter(e => e.type === 'visite' && String(e.date).slice(0, 10) <= today).length;
    return { emplacements, contacts, opportunites, visites };
  }
  // Dernière avancée : l'événement commercial positif le plus récent, tel qu'il est enregistré.
  function derniereAvancee(P) {
    const nom = id => (P.find(p => p.id === id) || {}).nom, out = [];
    const add = (t, ic, titre, quoi, pid) => { if (t) out.push({ t: String(t), ic, titre, quoi, pid }); };
    const ETAPE = { interlocuteur: ['◉', 'Décideur identifié'], discussion: ['☎', 'Échange engagé'], negociation: ['↗', 'Négociation engagée'], accord: ['✓', 'Accord obtenu'], signe: ['★', 'Implantation signée'], installe: ['★', 'Distributeur installé'] };
    for (const e of data.ev) {
      if (!nom(e.prospect_id)) continue;
      if (e.type === 'statut' && e.apres && e.avant && ETAPE[e.apres.statut] && GA.pipe.ordre(e.apres.statut) > GA.pipe.ordre(e.avant.statut))
        add(e.created_at, ETAPE[e.apres.statut][0], ETAPE[e.apres.statut][1], nom(e.prospect_id), e.prospect_id);
      if (e.type === 'creation') add(e.created_at, '⌖', 'Nouvel emplacement repéré', nom(e.prospect_id), e.prospect_id);
      if (e.type === 'contact_ajout' && e.apres && (e.apres.pouvoir === 'decideur' || ['decideur', 'proprietaire', 'directeur'].includes(e.apres.role)))
        add(e.created_at, '◉', 'Décideur identifié', (e.apres.nom || e.apres.entreprise ? (e.apres.nom || e.apres.entreprise) + ' · ' : '') + nom(e.prospect_id), e.prospect_id);
      if (e.type === 'contact_modif' && e.apres && ['interesse', 'tres_interesse'].includes(e.apres.interet) && (!e.avant || e.avant.interet !== e.apres.interet))
        add(e.created_at, '♥', 'Intérêt exprimé', nom(e.prospect_id), e.prospect_id);
    }
    const premier = {};
    [...data.ex].sort((a, b) => String(a.created_at || a.date).localeCompare(String(b.created_at || b.date))).forEach(x => {
      if (!nom(x.prospect_id)) return;
      const t = x.created_at || x.date + 'T12:00:00';
      if (x.type === 'visite') add(t, '⌖', 'Visite réalisée', nom(x.prospect_id), x.prospect_id);
      else if (/^Rendez-vous fixé/.test(x.commentaire || '')) add(t, '◷', 'Rendez-vous obtenu', nom(x.prospect_id), x.prospect_id);
      else if (x.type === 'rdv') add(t, '◷', 'Rendez-vous réalisé', nom(x.prospect_id), x.prospect_id);
      else if (x.type === 'proposition') add(t, '€', 'Proposition envoyée', nom(x.prospect_id), x.prospect_id);
      else if (x.type === 'appel' && !pasDeReponse(x) && !premier[x.prospect_id]) add(t, '☎', 'Premier contact établi', nom(x.prospect_id), x.prospect_id);
      if (x.type !== 'note' && !pasDeReponse(x)) premier[x.prospect_id] = true;
    });
    const et = etudes.filter(e => e.statut === 'terminee' && e.synthese && e.synthese.nb);
    et.forEach(e => add(e.termine_le || e.updated_at || e.created_at, '◎', 'Emplacements identifiés', plur(e.synthese.nb, 'emplacement') + ' · ' + ((e.params && e.params.centre && e.params.centre.label) ? 'autour de ' + e.params.centre.label : e.nom), null));
    return out.sort((a, b) => b.t.localeCompare(a.t))[0] || null;
  }
  function progressionHtml(P) {
    const n = reseauChiffres(P), a = derniereAvancee(P);
    const ind = [['emplacements', n.emplacements, 'Emplacements repérés'], ['contacts', n.contacts, 'Contacts établis'], ['opportunites', n.opportunites, 'Opportunités ouvertes'], ['visites', n.visites, 'Visites réalisées']];
    return `<section class="ck-sec rf"><header><h2>Le réseau prend forme</h2><span class="muted small">ce que l’équipe a construit, à partir du CRM</span></header>
      <div class="rf-grid">${ind.map(([k, v, l]) => `<div class="rf-ind rf-${k}"><b data-count="${v}">${v}</b><span>${l}</span></div>`).join('')}</div>
      ${a ? `<div class="rf-last"><span class="rf-ic" aria-hidden="true">${a.ic}</span><div><span class="eyebrow">La dernière avancée</span>
          <b>${esc(a.titre)}</b><span class="rf-quoi">${a.pid ? `<button class="link" data-open="${esc(a.pid)}">${esc(a.quoi)}</button>` : esc(a.quoi)}</span>
          <small>${fmtDate(a.t.slice(0, 10))}</small></div></div>`
        : `<div class="rf-last rf-start"><span class="rf-ic" aria-hidden="true">◎</span><div><span class="eyebrow">La première avancée</span>
          <b>Le réseau commence ici</b><span class="rf-quoi">Lancez une étude d’implantation ou repérez un premier emplacement : il apparaîtra ici.</span></div></div>`}
      <p class="rf-fin">Chaque emplacement identifié rapproche le réseau de sa prochaine implantation.</p></section>`;
  }

  function metriquesHtml(P) {
    const s = GA.elan.stats(GA.auth.current().id, data), signes = P.filter(gagne).length;
    const max = Math.max(1, ...s.jours.map(j => j.n));
    return `<div class="ck-metrics">
      <div class="ck-metric hl"><b data-count="${s.semaine}">${s.semaine}</b><span>actions utiles cette semaine</span>
        <div class="spark">${s.jours.map(j => `<i class="${j.n ? 'on' : ''}" style="height:${j.n ? 6 + 24 * j.n / max : 3}px"></i>`).join('')}</div></div>
      <div class="ck-metric"><b data-count="${s.contacts30}">${s.contacts30}</b><span>décideurs trouvés · 30 j</span></div>
      <div class="ck-metric"><b data-count="${s.rdv30}">${s.rdv30}</b><span>rendez-vous et visites · 30 j</span></div>
      <div class="ck-metric"><b data-count="${signes}">${signes}</b><span>signature${signes > 1 ? 's' : ''} au total</span></div></div>`;
  }

  // Découverte : le lieu le plus prometteur pas encore exploré de la dernière étude de sourcing.
  function decouverteHtml() {
    if (decouverte === null) return '';
    if (!decouverte) return `<section class="ck-sec"><header><h2>À explorer</h2></header>
      <button class="pepite" data-route="opp" style="width:100%"><span class="eyebrow">Nouveau territoire</span><span class="t">Lancez une étude d’implantation</span>
      <span class="s">En quelques minutes : supermarchés, stations, gares et parkings autour du laboratoire, classés et prêts à explorer.</span><span class="go">Trouver des emplacements →</span></button></section>`;
    const x = decouverte, typo = GA.TYPOLOGIES.find(t => t.key === x.typologie) || {};
    return `<section class="ck-sec"><header><h2>À explorer</h2><span class="muted small">${decouverte.reste} emplacements encore à examiner dans la dernière étude</span></header>
      <button class="pepite" data-lieu="${esc(x.id)}" data-etude="${esc(x.etude_id)}" style="width:100%"><span class="eyebrow">Pépite à découvrir</span>
        <span class="n">${x.note != null ? Math.round(x.note) : '—'}<small>/100</small></span>
        <span class="t">${typo.icon || ''} ${esc(x.nom)}</span><span class="s">${esc([typo.label, x.commune].filter(Boolean).join(' · '))}${x.dims && x.dims.logistique ? ' · ' + esc(x.dims.logistique.texte.replace(/ \(.*\)$/, '')) : ''}</span>
        <span class="go">Trouver son décideur →</span></button></section>`;
  }
  async function chargerDecouverte() {
    try {
      etudes = await GA.sourcing.listeEtudes();
      const e = etudes.find(x => x.statut === 'terminee');
      if (!e) { decouverte = false; return; }
      const ls = (await GA.sourcing.chargerEtude(e.id)).filter(x => !x.decision && (!x.dims.logistique || x.dims.logistique.niveau !== 'hors') && (!x.dims.commercial || x.dims.commercial.niveau === 'a_ouvrir'));
      ls.sort((a, b) => (b.note || 0) - (a.note || 0));
      decouverte = ls[0] ? Object.assign(ls[0], { reste: ls.length }) : false;
    } catch (err) { decouverte = false; }
  }

  /* Vue d'équipe (repliée) */
  function entonnoirHtml(P) {
    const etapes = GA.STATUTS.filter(s => s.key !== 'abandonne');
    const max = Math.max(1, ...etapes.map(s => P.filter(p => p.statut === s.key).length));
    const bars = etapes.map(s => { const n = P.filter(p => p.statut === s.key).length; return `<button class="bar-row" data-goto='${JSON.stringify({ statut: s.key })}' title="Voir ces dossiers">
      <span class="bar-l">${esc(s.label)}</span><span class="bar-t"><span class="bar" style="width:${n ? Math.max(2, 100 * n / max) : 0}%;background:${s.color}"></span></span><span class="bar-n">${n}</span></button>`; }).join('');
    const ab = P.filter(p => p.statut === 'abandonne');
    const motifs = GA.MOTIFS_ABANDON.map(m => [m, ab.filter(p => p.motif_abandon === m.key).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
    return `<section class="card"><h2>Pipeline par étape</h2><div class="bars">${bars}</div>
      <div class="muted small" style="margin-top:10px"><button class="link" data-goto='${JSON.stringify({ statut: 'abandonne' })}'>${plur(ab.length, 'dossier')} sans suite</button>${motifs.length ? ' · ' + motifs.map(([m, n]) => esc(m.label.toLowerCase()) + ' : ' + n).join(' · ') : ''}</div></section>`;
  }
  function equipeHtml(P) {
    const since = (() => { const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().slice(0, 10); })();
    const ex30 = data.ex.filter(e => e.date >= since);
    const users = GA.store.users.filter(u => u.actif || P.some(p => p.responsable_id === u.id));
    const rows = [...users.map(u => ({ u, list: P.filter(p => p.responsable_id === u.id), ex: ex30.filter(e => e.auteur_id === u.id).length })),
      { u: null, list: P.filter(p => !p.responsable_id), ex: null }].filter(r => r.u || r.list.length);
    const body = rows.map(({ u, list, ex }) => { const o = list.filter(GA.pipe.estOuvert); return `<tr>
      <td class="t-user">${avatar(u)} ${u ? esc(u.nom) : '<span class="muted">Non attribués</span>'}</td>
      <td>${o.length}</td><td>${o.filter(p => GA.pipe.categorie(p) === 'belle').length}</td><td>${list.filter(gagne).length}</td>
      <td>${o.filter(GA.pipe.enRetard).length}</td><td>${o.filter(GA.pipe.sansAction).length}</td><td>${ex == null ? '' : ex}</td></tr>`; }).join('');
    const zones = {};
    P.forEach(p => { if (p.zone_id) (zones[p.zone_id] = zones[p.zone_id] || []).push(p); });
    const zrows = Object.entries(zones).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([id, list]) => {
      const z = GA.svc.zone(id), zs = GA.store.zonesV2 && GA.store.zonesV2[id];
      const best = list.filter(p => p.statut !== 'abandonne').sort((a, b) => GA.pipe.ordre(b.statut) - GA.pipe.ordre(a.statut))[0];
      return `<tr data-zone="${esc(id)}" tabindex="0"><td>${zoneChip(id)}</td><td>${z ? esc(z.nom) : ''}</td><td>${zs ? zs.score : '—'}</td><td>${list.length}</td><td>${best ? GA.ui.statutPill(best.statut) : '<span class="muted">—</span>'}</td></tr>`;
    }).join('');
    const dist = (GA.store.sites || []).filter(x => x.type === 'distributeur' && x.statut === 'en_service');
    return `<details class="ck-team"><summary>Vue d’ensemble de l’équipe, des zones et du réseau</summary>
      <div class="bord-grid">${entonnoirHtml(P)}
        <section class="card"><h2>Par responsable</h2><div class="table-wrap"><table class="crm-table stat-table"><thead><tr><th>Responsable</th><th>En cours</th><th>Belles opp.</th><th>Signés</th><th>À relancer</th><th>Étape à définir</th><th>Échanges 30 j</th></tr></thead>
          <tbody>${body || '<tr><td colspan="7" class="muted">Aucun dossier.</td></tr>'}</tbody></table></div>
          <p class="small muted" style="margin:12px 0 0">Réseau : ${plur(dist.length, 'distributeur')} en service${dist.length ? ' (' + dist.map(d => esc(d.nom)).join(', ') + ')' : ''}.</p></section></div>
      <section class="card"><h2>Par zone de la carte</h2><div class="table-wrap"><table class="crm-table stat-table zone-table"><thead><tr><th>Zone</th><th>Nom</th><th>Score v2</th><th>Dossiers</th><th>Le plus avancé</th></tr></thead>
        <tbody>${zrows || '<tr><td colspan="5" class="muted">Aucun dossier rattaché à une zone.</td></tr>'}</tbody></table></div></section></details>`;
  }

  function render() {
    const P = GA.store.prospects, me = GA.auth.current();
    const h = new Date().getHours();
    $('#bord-title').textContent = (h < 18 ? 'Bonjour' : 'Bonsoir') + (GA.elan.prenom(me) ? ' ' + GA.elan.prenom(me) : '');
    const ouverts = P.filter(GA.pipe.estOuvert).length;
    $('#bord-sub').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + plur(ouverts, 'opportunité') + ' en cours';
    const r = GA.elan.reprise();
    if (absence === undefined) absence = GA.elan.retour();
    const team = $('#bord-body details.ck-team'), teamOpen = team && team.open;
    const nAFaire = GA.elan.meilleuresActions().length;
    $('#bord-body').innerHTML = `<div class="ck">
      ${brief}
      ${brief ? '' : absence ? `<div class="ck-resume ck-welcome"><span class="ic">↺</span><div><b>Content de vous revoir.</b> ${nAFaire ? `${plur(nAFaire, 'action est prête', 'actions sont prêtes')} : on reprend par la plus utile, juste en dessous.` : 'Une étude de sourcing est un bon point de départ.'}</div></div>`
        : r ? `<div class="ck-resume"><span class="ic">↩</span><div>Reprendre là où vous en étiez : <b>${esc(r.p.nom)}</b></div><button class="btn" data-open="${esc(r.p.id)}">Reprendre</button></div>` : ''}
      <div class="ck-hero">${objectifHtml(P)}${maintenantHtml()}</div>
      ${metriquesHtml(P)}
      <div class="ck-grid">${opportunitesHtml(P)}<div class="ck-col">${decouverteHtml()}${progressionHtml(P)}${victoiresHtml()}</div></div>
      ${equipeHtml(P)}
      <p class="hint kbd-hint">Raccourcis : <kbd>/</kbd> chercher · <kbd>N</kbd> nouvelle fiche · <kbd>V</kbd> visite · <kbd>F</kbd> « c’est fait » sur la fiche ouverte</p></div>`;
    if (teamOpen) $('#bord-body details.ck-team').open = true;
    bind();
    GA.elan.animer($('#bord-body'));
  }

  function bind() {
    const b = $('#bord-body');
    $$('[data-goto]', b).forEach(x => x.addEventListener('click', () => { GA.crmView.setFilters(JSON.parse(x.dataset.goto)); GA.app.go('crm'); }));
    $$('[data-route]', b).forEach(x => x.addEventListener('click', () => GA.app.go(x.dataset.route)));
    $$('[data-open]', b).forEach(x => x.addEventListener('click', () => GA.app.openProspect(x.dataset.open)));
    $$('[data-admin]', b).forEach(x => x.addEventListener('click', () => GA.adminView.ouvrir(x.dataset.admin)));
    $$('[data-new]', b).forEach(x => x.addEventListener('click', () => { GA.app.go('crm'); GA.crmView.newProspect(); }));
    $$('[data-lieu]', b).forEach(x => x.addEventListener('click', async () => {
      GA.opportunitesView.etudes(); GA.app.go('opp'); await GA.sourcingView.ouvrir(x.dataset.etude); GA.sourcingView.detail(x.dataset.lieu);
    }));
    const autre = $('[data-autre]', b); if (autre) autre.addEventListener('click', () => { idx++; render(); });
    $$('[data-briefing]', b).forEach(x => x.addEventListener('click', () => GA.briefing.ouvrir()));
    $$('[data-appel]', b).forEach(x => x.addEventListener('click', () => { const p = GA.store.prospects.find(y => y.id === x.dataset.appel); if (p) GA.appel.ouvrir(p); }));
    $$('[data-serie]', b).forEach(x => x.addEventListener('click', () => GA.appel.lancerSerie([])));
    $$('[data-fait]', b).forEach(x => x.addEventListener('click', () => {
      const p = GA.store.prospects.find(y => y.id === x.dataset.fait);
      if (p) GA.elan.fait(p, { apres: () => { idx = 0; load(); } });
    }));
    $$('tr[data-zone]', b).forEach(r => {
      const go = () => { GA.crmView.setZoneFilter(r.dataset.zone); GA.app.go('crm'); };
      r.addEventListener('click', go); r.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    });
  }

  async function load() {
    const [d, br] = await Promise.all([GA.elan.charger(), GA.briefing.apercu().catch(() => ''), chargerDecouverte(),
      (GA.repo.compter ? GA.repo.compter('lieux') : Promise.resolve(null)).then(n => { nbLieux = n; }, () => { nbLieux = null; })]);
    data = d; brief = br;
    if (location.hash === '#bord' || !location.hash) render();
    GA.elan.jalonsNouveaux();
  }

  async function exportExcel(e) {
    const b = e && e.currentTarget; if (b) b.disabled = true;
    const n = await run(() => GA.exportCrm());
    if (n != null) GA.ui.toast('Export Excel : ' + n + ' dossier(s)');
    if (b) b.disabled = false;
  }

  return {
    init() { $('#bord-export').addEventListener('click', exportExcel); },
    render() { render(); load(); },
    exportExcel,
  };
})();
