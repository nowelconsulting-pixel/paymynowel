/* Fiche entreprise — centre de connaissance du prospect (reprend record-panel.js + pipeline-ui.js de GRAFFAGNINO, en pleine page). */
GA.views.fiche = (function () {
  const { esc, idccChip, statutPill, prio, cert, enrich, scoreBars, $, $$, fmtDate, fmtRel, label, opts, acteur, echeance, nl2br, pill } = GA.ui;
  const R = () => GA.repo;
  let onglet = 'analyse';

  function titre(param) { const p = R().prospect(param.split('--')[0]); return '<span>03 — Prospects ·</span> ' + esc(p ? p.nom : 'Fiche'); }

  function render(el, param) {
    const [id, tab] = param.split('--');
    if (tab) onglet = tab;
    const p = R().prospect(id);
    if (!p) { el.innerHTML = '<div class="empty">Fiche introuvable.</div>'; return; }
    const ordre = R().listProspects().slice().sort((a, b) => GA.pipe.priorite(b) - GA.pipe.priorite(a));
    const i = ordre.indexOf(p), prev = ordre[i - 1], next = ordre[i + 1];
    const s = GA.pipe.statut(p.statut);
    const princ = GA.pipe.principal(p.id);
    const nbEm = R().lister('emails', { prospect_id: p.id }).filter(m => m.statut === 'a_valider').length;

    el.innerHTML = `
    <div class="fiche-h">
      <div class="row wrap">
        <button class="btn sm ghost" data-go="prospects">← Prospects</button><span class="grow"></span>
        <span class="small muted">${i + 1} / ${ordre.length} par priorité</span>
        <button class="icon-btn" ${prev ? `data-go="fiche-${prev.id}"` : 'disabled'} title="Fiche précédente (←)">‹</button>
        <button class="icon-btn" ${next ? `data-go="fiche-${next.id}"` : 'disabled'} title="Fiche suivante (→)">›</button>
      </div>
      <div class="row wrap" style="margin-top:6px;align-items:flex-start">
        <div class="grow"><div class="row wrap">${prio(p)}<h1>${esc(p.nom)}</h1>${idccChip(p.idcc)}${statutPill(p.statut)}${p.statut === 'perdu' ? pill(label(GA.MOTIFS_ABANDON, p.motif_abandon), '#9aa1ab', 'plain') : ''}</div>
          <div class="fiche-meta"><span>SIREN <b class="mono">${esc(p.siren)}</b></span><span><b>${p.effectif}</b> salariés</span><span>${esc(p.naf)} ${esc(p.naf_libelle)}</span>
            <span>${esc(p.commune)} (${esc(p.dep)})</span>${p.site ? `<span>${esc(p.site)}</span>` : ''}<span>Confiance ${cert(p.confiance)}</span><span>Enrichissement ${enrich(p.enrichissement)}</span></div></div>
        <div class="row wrap">
          <button class="btn" id="add-x">+ Échange</button>
          <button class="btn accent" id="mk-mail">${nbEm ? 'E-mail en attente de validation' : 'Préparer un e-mail avec Claude'}</button>
        </div>
      </div>
      <div class="stepper">${GA.STATUTS.map(x => `<button data-step="${x.key}" class="${x.key === p.statut ? 'cur' : (x.key === 'client' && p.statut === 'client') ? 'win' : x.ordre < s.ordre && p.statut !== 'perdu' ? 'done' : x.key === 'perdu' ? 'lost' : ''}" title="Passer à « ${esc(x.label)} »">${esc(x.court)}</button>`).join('')}</div>
      <div class="fiche-next"><span class="ic o">→</span><div class="grow"><span class="small muted">Prochaine action</span><div><b>${esc(p.prochaine_action || 'Aucune prochaine action — à définir')}</b>
        ${p.date_relance ? `<span class="${GA.pipe.enRetard(p) ? 'danger-t' : 'muted'}"> · ${esc(fmtDate(p.date_relance))} (${esc(echeance(p.date_relance))})</span>` : ''}</div></div>
        ${princ ? `<div class="small"><span class="muted">Contact principal</span><br><b>${esc(princ.nom)}</b> · ${esc(princ.fonction)}</div>` : '<span class="warn">Aucun contact principal</span>'}
        <button class="btn sm" id="edit-na">Modifier</button></div>
    </div>
    <div class="tabs" id="f-tabs">${[['identite', 'Identité'], ['analyse', 'Analyse IA'], ['contacts', 'Contacts'], ['paie', 'Paie actuelle'], ['commercial', 'Commercial'], ['historique', 'Historique']]
      .map(t => `<button data-tab="${t[0]}" class="${onglet === t[0] ? 'on' : ''}">${t[1]}${t[0] === 'contacts' ? ` <span class="badge">${GA.pipe.contactsDe(p.id).length}</span>` : ''}</button>`).join('')}</div>
    <div id="f-b"></div>`;

    GA.ui.tabs($('#f-tabs', el), t => { onglet = t; history.replaceState(null, '', '#fiche-' + p.id + '--' + t); corps($('#f-b', el), p); });
    $$('[data-go]', el).forEach(b => b.onclick = () => GA.app.go(b.dataset.go));
    $$('[data-step]', el).forEach(b => b.onclick = () => etape(p, b.dataset.step));
    $('#edit-na', el).onclick = () => prochaine(p);
    $('#add-x', el).onclick = () => echange(p);
    $('#mk-mail', el).onclick = () => nbEm ? GA.app.go('validation--' + R().lister('emails', { prospect_id: p.id }).find(m => m.statut === 'a_valider').id) : preparer(p);
    corps($('#f-b', el), p);
    document.onkeydown = e => {
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || $('.modal-wrap,.cmdk')) return;
      if (e.key === 'ArrowLeft' && prev) GA.app.go('fiche-' + prev.id);
      if (e.key === 'ArrowRight' && next) GA.app.go('fiche-' + next.id);
    };
  }

  function corps(b, p) {
    ({ identite, analyse, contacts, paie, commercial, historique })[onglet](b, p);
    $$('[data-go]', b).forEach(x => x.onclick = () => GA.app.go(x.dataset.go));
  }

  function identite(b, p) {
    b.innerHTML = `<div class="grid g-2"><div class="card"><div class="card-h"><h2>Identité</h2><span class="grow"></span>${cert('verifie')}<span class="small muted">SIRENE</span></div><div class="card-b"><dl class="kv">
      <dt>Raison sociale</dt><dd>${esc(p.nom)}</dd><dt>Forme juridique</dt><dd>${esc(p.forme)}</dd><dt>SIREN</dt><dd class="mono">${esc(p.siren)}</dd><dt>SIRET (siège)</dt><dd class="mono">${esc(p.siret)}</dd>
      <dt>Adresse</dt><dd>${esc(p.adresse)}<br>${esc(p.cp)} ${esc(p.commune)}</dd><dt>Code NAF</dt><dd>${esc(p.naf)} — ${esc(p.naf_libelle)}</dd>
      <dt>Effectif</dt><dd>${p.effectif} salariés <span class="muted">(${esc(label(GA.TRANCHES_EFFECTIF, p.tranche))})</span></dd>
      <dt>Convention collective</dt><dd>${idccChip(p.idcc)} ${cert(p.confiance === 'hypothese' ? 'hypothese' : 'probable')}</dd>
      <dt>Site internet</dt><dd>${p.site ? esc(p.site) : '<span class="muted">Non trouvé</span>'}</dd></dl></div></div>
      <div class="card"><div class="card-h"><h2>Origine</h2></div><div class="card-b"><dl class="kv">
      <dt>Source</dt><dd>${acteur('sellbird')}</dd><dt>Découverte</dt><dd>${esc(fmtRel(p.decouverte_le))}</dd><dt>Enrichissement</dt><dd>${enrich(p.enrichissement)}</dd>
      <dt>Responsable</dt><dd>${acteur(p.responsable_id)}</dd><dt>Dernière mise à jour</dt><dd>${esc(fmtRel(p.updated_at))}</dd></dl>
      ${p.confiance === 'hypothese' ? '<div class="warn" style="margin-top:10px">La convention collective est une hypothèse (déduite du code NAF). Claude ne rédigera pas d’e-mail avant confirmation.</div>' : ''}
      ${p.enrichissement === 'echec' ? '<div class="warn" style="margin-top:10px">Le site n’a pas pu être exploré. Vérifiez manuellement ou relancez depuis Agents IA.</div>' : ''}</div></div></div>`;
  }

  function analyse(b, p) {
    const a = p.analyse || {};
    b.innerHTML = `<div class="grid g-side"><div class="stack">
      <div class="card"><div class="card-h"><span class="brief-ic" style="width:22px;height:22px;font-size:12px">✳</span><h2>Analyse de Claude</h2><span class="grow"></span>${cert(a.confiance)}</div><div class="card-b">
        <p style="font-size:14px">${esc(a.resume)}</p><dl class="kv" style="margin-top:10px"><dt>Activité</dt><dd>${esc(a.activite || '—')}</dd><dt>Organisation présumée</dt><dd>${esc(a.organisation || '—')}</dd>
        <dt>Opportunité détectée</dt><dd>${esc(a.opportunites || '—')}</dd></dl>
        ${p.angle ? `<div style="margin-top:12px"><div class="small muted" style="margin-bottom:4px">Angle d’approche proposé</div><div class="angle">${esc(p.angle)}</div></div>` : ''}</div></div>
      <div class="card"><div class="card-h"><h2>Actualités et signaux commerciaux</h2><span class="badge">${(a.signaux || []).length}</span></div>
        ${(a.signaux || []).map(s => `<div class="signal"><div class="force" title="Force du signal">${[1, 2, 3].map(n => `<i class="${n <= s.force ? 'on' : ''}"></i>`).join('')}</div>
          <div><b>${esc(s.texte)}</b><div class="small muted">${esc(s.source)} · ${esc(fmtDate(s.date))}</div></div>${cert(s.certitude)}</div>`).join('') || '<div class="empty">Aucun signal détecté pour l’instant.</div>'}</div></div>
      <div class="stack"><div class="card"><div class="card-h"><h2>Scoring multidimensionnel</h2></div><div class="card-b">${scoreBars(p)}
        <div class="note" style="margin-top:10px">Pas de note unique : chaque dimension garde sa certitude. La priorité ${prio(p)} sert seulement à ordonner les listes.</div></div></div>
        <div class="card"><div class="card-h"><h2>Sources utilisées</h2></div><ul class="list">${(a.sources || []).map(s => `<li><span class="ic">↗</span><span>${esc(s)}</span></li>`).join('')}</ul></div></div></div>`;
  }

  function contacts(b, p) {
    const cs = GA.pipe.contactsDe(p.id);
    const rolesAttendus = ['dirigeant', 'drh', 'raf', 'responsable_paie', 'expert_comptable'];
    b.innerHTML = `<div class="grid g-side"><div class="card"><div class="card-h"><h2>Interlocuteurs</h2><span class="grow"></span><button class="btn sm primary" id="c-add">+ Contact</button></div>
      ${cs.map(c => { const i = GA.INTERETS.find(x => x.key === c.interet); return `<div class="contact"><span class="av" style="background:${c.pouvoir === 'decideur' ? 'var(--navy-2)' : 'var(--grey)'}">${esc(GA.ui.initials(c.nom))}</span>
        <div><div class="row wrap"><b>${esc(c.nom)}</b>${c.principal ? '<span class="pill plain" style="--c:var(--orange-d)">★ Principal</span>' : ''}${cert(c.certitude)}</div>
          <div class="small">${esc(c.fonction)} · <span class="muted">${esc(label(GA.ROLES_CONTACT, c.role))}</span></div>
          <div class="small muted">${esc(c.email || 'e-mail inconnu')} ${c.telephone ? '· ' + esc(c.telephone) : ''} · source : ${esc(c.source === 'sellbird' ? 'Sellbird' : 'saisie')}</div></div>
        <div class="col" style="align-items:flex-end;gap:4px"><span class="small"><span class="muted">Pouvoir</span> <b>${esc(label(GA.POUVOIRS, c.pouvoir))}</b></span>${pill(i.label, i.color)}
          ${c.principal ? '' : `<button class="link small" data-princ="${c.id}">Définir comme principal</button>`}</div></div>`; }).join('') || '<div class="empty">Aucun contact identifié.</div>'}</div>
      <div class="card"><div class="card-h"><h2>Cartographie de la décision</h2></div><ul class="list">${rolesAttendus.map(r => { const c = cs.find(x => x.role === r);
        return `<li><span class="ic ${c ? 'g' : ''}">${c ? '✓' : '·'}</span><div class="grow"><b>${esc(label(GA.ROLES_CONTACT, r))}</b><div class="small muted">${c ? esc(c.nom) : 'Non identifié'}</div></div>${c ? cert(c.certitude) : ''}</li>`; }).join('')}</ul></div></div>`;
    $('#c-add', b).onclick = () => nouveauContact(p);
    $$('[data-princ]', b).forEach(x => x.onclick = () => {
      cs.forEach(c => R().modifier('contacts', c.id, { principal: c.id === x.dataset.princ }));
      R().journaliser(p.id, GA.app.user.id, 'contact_modif', 'Contact principal modifié.');
      GA.ui.toast('Contact principal défini', 'ok'); GA.app.refresh();
    });
  }

  function paie(b, p) {
    const q = p.paie || {};
    b.innerHTML = `<div class="grid g-side"><div class="card"><div class="card-h"><h2>Organisation actuelle de la paie</h2><span class="grow"></span><span class="small muted">Modifications tracées dans l’historique</span></div><div class="card-b">
      <div class="grid g-2" style="gap:0 14px">
        <label class="fld"><span>Organisation actuelle</span><select id="q-org">${opts(GA.PAIE_ORGANISATION, q.organisation)}</select></label>
        <label class="fld"><span>Complexité de la paie</span><select id="q-cx">${opts(GA.PAIE_COMPLEXITE, q.complexite, 'Non évaluée')}</select></label>
        <label class="fld"><span>Logiciel utilisé</span><input id="q-log" value="${esc(q.logiciel || '')}"></label>
        <label class="fld"><span>Prestataire</span><input id="q-pre" value="${esc(q.prestataire || '')}"></label>
        <label class="fld"><span>Échéance contractuelle</span><input type="date" id="q-ech" value="${esc(q.echeance || '')}"></label>
        <label class="fld"><span>Bulletins par mois</span><input type="number" id="q-nb" value="${esc(p.nb_bulletins || '')}"></label></div>
      <div class="fld"><span>Irritants exprimés ou détectés</span><div class="row wrap">${GA.PAIE_IRRITANTS.map(x => `<label class="check chip"><input type="checkbox" data-irr="${x.key}" ${(q.irritants || []).includes(x.key) ? 'checked' : ''}> ${x.label}</label>`).join('')}</div></div>
      <button class="btn primary" id="q-save">Enregistrer</button></div></div>
      <div class="stack"><div class="card"><div class="card-h"><h2>Axes ${esc(GA.IDCC[p.idcc] ? GA.IDCC[p.idcc].court : '')} à vérifier</h2></div><ul class="list">
        ${((R().getParametre('regles')[p.idcc] || {}).axes || []).map(a => `<li><span class="ic">?</span><div><b>${esc(a.titre)}</b><div class="small muted">${esc(a.texte)}</div></div></li>`).join('')}</ul></div>
        ${q.echeance ? `<div class="warn">Fin d’engagement le <b>${esc(fmtDate(q.echeance))}</b> (${esc(echeance(q.echeance))}) : la relance est calée 3 mois avant.</div>` : ''}</div></div>`;
    $('#q-save', b).onclick = () => {
      const np = { organisation: $('#q-org', b).value, complexite: $('#q-cx', b).value, logiciel: $('#q-log', b).value, prestataire: $('#q-pre', b).value,
        echeance: $('#q-ech', b).value || null, irritants: $$('[data-irr]:checked', b).map(x => x.dataset.irr) };
      GA.svc.modifierChamp(p, { paie: np, nb_bulletins: +$('#q-nb', b).value || null }, 'Paie actuelle mise à jour.');
      GA.ui.toast('Paie actuelle enregistrée', 'ok');
    };
  }

  function commercial(b, p) {
    b.innerHTML = `<div class="grid g-2"><div class="card"><div class="card-h"><h2>Potentiel et scoring</h2><span class="grow"></span>${prio(p)}</div><div class="card-b">${scoreBars(p)}</div></div>
      <div class="card"><div class="card-h"><h2>Approche</h2></div><div class="card-b">
        <label class="fld"><span>Angle d’approche (proposé par Claude, modifiable)</span><textarea id="c-angle">${esc(p.angle)}</textarea></label>
        <div class="grid g-2" style="gap:0 14px"><label class="fld"><span>Prix proposé (€ HT / bulletin)</span><input type="number" id="c-mt" value="${esc(p.montant || '')}"></label>
        <label class="fld"><span>Bulletins / mois</span><input type="number" id="c-nb" value="${esc(p.nb_bulletins || '')}"></label></div>
        ${p.montant && p.nb_bulletins ? `<div class="note">Valeur annuelle estimée : <b>${(p.montant * p.nb_bulletins * 12).toLocaleString('fr-FR')} € HT</b></div>` : ''}
        <div class="row" style="margin-top:10px"><button class="btn primary" id="c-save">Enregistrer</button></div></div></div>
      <div class="card"><div class="card-h"><h2>Statut pipeline</h2></div><div class="card-b"><dl class="kv"><dt>Étape</dt><dd>${statutPill(p.statut)}</dd><dt>Depuis le</dt><dd>${esc(fmtDate(p.statut_depuis))}</dd>
        <dt>Conditions pour l’étape suivante</dt><dd>${(() => { const nx = GA.STATUTS.find(x => x.ordre === GA.pipe.statut(p.statut).ordre + 1 && x.ouvert !== false) || GA.STATUTS.find(x => x.key === 'client'); const m = GA.pipe.manques(p, nx.key); return m.length ? m.map(x => '• ' + esc(x)).join('<br>') : '<span style="color:var(--green-d)">Toutes remplies</span>'; })()}</dd></dl></div></div>
      <div class="card"><div class="card-h"><h2>Prochaine action</h2></div><div class="card-b"><p><b>${esc(p.prochaine_action || '—')}</b></p><p class="muted">${p.date_relance ? esc(fmtDate(p.date_relance)) : 'Pas de date de relance'}</p><button class="btn" id="c-na">Modifier</button></div></div></div>`;
    $('#c-save', b).onclick = () => { GA.svc.modifierChamp(p, { angle: $('#c-angle', b).value, montant: +$('#c-mt', b).value || null, nb_bulletins: +$('#c-nb', b).value || null }, 'Approche commerciale modifiée.'); GA.ui.toast('Enregistré', 'ok'); commercial(b, p); };
    $('#c-na', b).onclick = () => prochaine(p);
  }

  function historique(b, p, filtre) {
    filtre = filtre || '';
    const ex = R().lister('exchanges', { prospect_id: p.id }).map(x => ({ date: x.date, cat: x.type === 'appel' ? 'appels' : x.type === 'rdv' ? 'rdv' : x.type === 'email' ? 'emails' : 'humain', acteur: x.auteur, txt: (GA.TYPES_ECHANGE.find(t => t.key === x.type) || {}).label + ' — ' + x.commentaire }));
    const ev = R().lister('evenements', { prospect_id: p.id }).map(x => ({ date: x.date, cat: /^(claude|sellbird|qualif|redac|reponses)$/.test(x.acteur) ? 'claude' : 'humain', acteur: x.acteur, txt: x.texte }));
    const jo = R().db.journal.filter(j => j.prospect_id === p.id).map(j => ({ date: j.date, cat: 'claude', acteur: j.agent, txt: j.texte }));
    const em = R().lister('emails', { prospect_id: p.id }).map(m => ({ date: m.cree_le, cat: 'emails', acteur: 'redac', txt: 'E-mail préparé : « ' + m.objet + ' » (' + { a_valider: 'à valider', approuve: 'approuvé', rejete: 'rejeté', a_corriger: 'à corriger' }[m.statut] + ')' }));
    const all = ex.concat(ev, jo, em).sort((a, c) => new Date(c.date) - new Date(a.date)).filter(x => !filtre || x.cat === filtre);
    b.innerHTML = `<div class="card"><div class="card-h"><h2>Historique</h2><span class="grow"></span>
      <div class="seg" id="h-f">${[['', 'Tout'], ['emails', 'E-mails'], ['appels', 'Appels'], ['rdv', 'Rendez-vous'], ['claude', 'Actions de Claude'], ['humain', 'Modifications humaines']].map(f => `<button data-hf="${f[0]}" class="${filtre === f[0] ? 'on' : ''}">${f[1]}</button>`).join('')}</div>
      <button class="btn sm primary" id="h-add">+ Échange</button></div>
      <ul class="tl hist">${all.map(x => `<li><time>${esc(fmtDate(x.date))} ${GA.ui.fmtHeure(x.date)}</time><span>${acteur(x.acteur)}</span><div>${esc(x.txt)}</div></li>`).join('') || '<li><span></span><span></span><div class="muted">Rien pour ce filtre.</div></li>'}</ul></div>`;
    $$('[data-hf]', b).forEach(x => x.onclick = () => historique(b, p, x.dataset.hf));
    $('#h-add', b).onclick = () => echange(p);
  }

  // Fenêtres d'action (mêmes règles que GA.svc.changerEtape / abandonner de GRAFFAGNINO).
  function etape(p, cible) {
    if (cible === p.statut) return;
    if (cible === 'perdu') {
      const m = GA.ui.modal('Classer « Sans suite »', `<label class="fld"><span>Motif (obligatoire)</span><select id="mo">${opts(GA.MOTIFS_ABANDON, '', 'Choisir un motif')}</select></label>
        <label class="fld"><span>Date de reprise de contact (facultatif)</span><input type="date" id="mr"></label>`, { foot: '<button class="btn" data-close>Annuler</button><button class="btn danger" id="ok">Classer sans suite</button>' });
      $('#ok', m.el).onclick = () => {
        GA.ui.run(() => GA.svc.changerEtape(p, 'perdu', { motif_abandon: $('#mo', m.el).value, date_relance: $('#mr', m.el).value || null }), 'Dossier classé sans suite');
        if (p.statut === 'perdu') { m.close(); GA.app.refresh(); }
      };
      return;
    }
    const manque = GA.pipe.manques(p, cible);
    if (manque.length) return GA.ui.modal('Conditions à remplir', `<p>Pour passer à <b>${esc(GA.pipe.statut(cible).label)}</b> :</p><ul>${manque.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="muted small">Règle reprise du pipeline GRAFFAGNINO (conditions d’entrée d’étape).</p>`);
    GA.ui.run(() => GA.svc.changerEtape(p, cible), 'Étape : ' + GA.pipe.statut(cible).label);
    GA.app.refresh();
  }
  function prochaine(p) {
    const m = GA.ui.modal('Prochaine action', `<label class="fld"><span>Action</span><input id="na" value="${esc(p.prochaine_action)}"></label><label class="fld"><span>Date de relance</span><input type="date" id="nd" value="${esc(p.date_relance || '')}"></label>`,
      { foot: '<button class="btn" data-close>Annuler</button><button class="btn primary" id="ok">Enregistrer</button>' });
    $('#ok', m.el).onclick = () => { GA.svc.modifierChamp(p, { prochaine_action: $('#na', m.el).value, date_relance: $('#nd', m.el).value || null }, 'Prochaine action modifiée.'); m.close(); GA.app.refresh(); };
  }
  function echange(p) {
    const m = GA.ui.modal('Nouvel échange', `<label class="fld"><span>Type</span><select id="xt">${opts(GA.TYPES_ECHANGE, 'appel')}</select></label><label class="fld"><span>Compte rendu (obligatoire)</span><textarea id="xc"></textarea></label>`,
      { foot: '<button class="btn" data-close>Annuler</button><button class="btn primary" id="ok">Ajouter</button>' });
    $('#ok', m.el).onclick = () => { if (GA.ui.run(() => GA.svc.ajouterEchange(p, $('#xt', m.el).value, $('#xc', m.el).value.trim()), 'Échange ajouté') !== undefined) { m.close(); onglet = 'historique'; GA.app.refresh(); } };
  }
  function nouveauContact(p) {
    const m = GA.ui.modal('Nouveau contact', `<div class="grid g-2" style="gap:0 12px"><label class="fld"><span>Nom</span><input id="cn"></label><label class="fld"><span>Fonction</span><input id="cf"></label>
      <label class="fld"><span>Rôle</span><select id="cr">${opts(GA.ROLES_CONTACT, 'dirigeant')}</select></label><label class="fld"><span>Pouvoir</span><select id="cp">${opts(GA.POUVOIRS, 'a_confirmer')}</select></label>
      <label class="fld"><span>E-mail</span><input id="ce" type="email"></label><label class="fld"><span>Téléphone</span><input id="ct"></label></div>`,
      { foot: '<button class="btn" data-close>Annuler</button><button class="btn primary" id="ok">Ajouter</button>' });
    $('#ok', m.el).onclick = () => {
      const nom = $('#cn', m.el).value.trim(); if (!nom) return GA.ui.toast('Le nom est obligatoire', 'err');
      R().inserer('contacts', { prospect_id: p.id, nom, fonction: $('#cf', m.el).value, role: $('#cr', m.el).value, pouvoir: $('#cp', m.el).value, interet: 'non_exprime',
        principal: !GA.pipe.contactsDe(p.id).length, email: $('#ce', m.el).value, telephone: $('#ct', m.el).value, source: 'saisie', certitude: 'verifie' });
      R().journaliser(p.id, GA.app.user.id, 'contact_ajout', 'Contact ajouté : ' + nom + '.');
      m.close(); GA.ui.toast('Contact ajouté', 'ok'); GA.app.refresh();
    };
  }
  function preparer(p) {
    const c = GA.pipe.principal(p.id);
    if (p.confiance === 'hypothese') return GA.ui.modal('Claude attend votre confirmation', '<p>La convention collective de cette entreprise n’est pas confirmée. Claude ne rédige pas d’e-mail sur une hypothèse : confirmez l’IDCC dans l’onglet Identité ou Paie actuelle.</p>');
    if (!c || !c.email) return GA.ui.modal('Destinataire manquant', '<p>Aucun contact principal avec une adresse e-mail. Ajoutez ou désignez un contact avant de demander un e-mail.</p>');
    const regle = R().getParametre('regles')[p.idcc];
    const corps = 'Bonjour ' + c.nom.split(' ')[0] + ',\n\n' + (p.analyse.signaux[0] ? 'J’ai remarqué : ' + p.analyse.signaux[0].texte.toLowerCase() + '.\n\n' : '') + (p.angle ? p.angle + '\n\n' : '') + (regle ? regle.arguments[0] + '.\n\n' : '') + 'Seriez-vous disponible pour un échange de 20 minutes ?\n\nBien cordialement,\n\nFlorian H.\nNOWEL RH — La Paie Augmentée';
    const m = R().inserer('emails', { prospect_id: p.id, contact_id: c.id, statut: 'a_valider', etape: 'Premier contact', cree_le: new Date().toISOString(), objet: p.nom + ' : ' + (p.angle || 'votre paie').split(' ').slice(0, 6).join(' ') + '…', corps,
      intel: { probleme: p.analyse.opportunites, arguments: regle ? regle.arguments.slice(0, 2) : [] } });
    m.versions = [{ v: 1, auteur: 'claude', date: m.cree_le, objet: m.objet, corps: m.corps }];
    R().db.journal.unshift({ date: m.cree_le, agent: 'redac', type: 'email', texte: 'E-mail préparé à la demande de ' + GA.app.user.nom, prospect_id: p.id });
    GA.ui.toast('Claude a préparé un e-mail — il attend votre validation', 'ok');
    GA.app.go('validation--' + m.id);
  }
  return { titre, render };
})();
