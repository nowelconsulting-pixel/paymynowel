/* 05 — Validation rapide des e-mails (inspirée de Superhuman, navigation au clavier).
   Point de contrôle humain obligatoire : aucun e-mail ne part sans « Approuver ». Dans la maquette, l'envoi est simulé. */
GA.views.validation = (function () {
  const { esc, idccChip, statutPill, cert, $, $$, fmtRel, fmtDate, label, nl2br, acteur, opts } = GA.ui;
  const R = () => GA.repo;
  let vue = 'a_valider', courant = null, apercu = false, traites = 0, debut = null;

  const file = () => R().lister('emails').filter(m => m.statut === vue).sort((a, b) => new Date(a.cree_le) - new Date(b.cree_le));
  const pending = () => R().lister('emails', { statut: 'a_valider' });

  function render(el, param) {
    if (param && param.startsWith('m')) { const m = R().lister('emails').find(x => x.id === param); if (m) { vue = m.statut === 'a_corriger' ? 'a_corriger' : m.statut === 'a_valider' ? 'a_valider' : vue; courant = m.id; } }
    if (!debut) debut = Date.now();
    const n = k => R().lister('emails', { statut: k }).length;
    el.innerHTML = `
      <div class="val-top">
        <div class="seg" id="v-seg">${[['a_valider', 'À valider', n('a_valider')], ['a_corriger', 'Brouillons à corriger', n('a_corriger')], ['approuve', 'Approuvés', n('approuve')], ['rejete', 'Rejetés', n('rejete')], ['historique', 'Historique des décisions', '']]
          .map(s => `<button data-v="${s[0]}" class="${vue === s[0] ? 'on' : ''}">${s[1]}${s[2] !== '' ? ` · ${s[2]}` : ''}</button>`).join('')}</div>
        <div class="queue-prog" id="v-prog"></div>
        <span class="pill plain" style="--c:var(--orange-d)">Mode maquette : aucun envoi réel</span>
        <button class="btn sm ghost" id="v-help">Raccourcis <kbd>?</kbd></button>
      </div>
      <div id="v-body"></div>`;
    $$('[data-v]', el).forEach(b => b.onclick = () => { vue = b.dataset.v; courant = null; render(el, ''); });
    $('#v-help', el).onclick = aide;
    corps($('#v-body', el), el);
  }

  function progression(el) {
    const p = $('#v-prog', el); if (!p) return;
    const reste = pending().length, tot = reste + traites;
    p.innerHTML = vue === 'a_valider' && tot ? `<span class="prog g"><i style="width:${tot ? traites / tot * 100 : 0}%"></i></span><span class="small nowrap"><b>${traites}</b> traité${traites > 1 ? 's' : ''} · <b>${reste}</b> restant${reste > 1 ? 's' : ''}</span>` : '';
  }

  function corps(b, el) {
    progression(el);
    if (vue === 'historique') return historique(b);
    if (vue === 'approuve' || vue === 'rejete') return liste(b);
    const q = file();
    if (!q.length) {
      const min = Math.max(1, Math.round((Date.now() - debut) / 60000));
      b.innerHTML = `<div class="card done-screen"><div><div class="big">✓</div><h1>File vide</h1><p class="muted">${traites ? `${traites} e-mail${traites > 1 ? 's' : ''} traité${traites > 1 ? 's' : ''} en ${min} min. ` : ''}Claude vous préviendra dès qu’un nouvel e-mail sera prêt.</p>
        <div class="row" style="justify-content:center;margin-top:10px"><button class="btn" data-go="conversations">Voir les conversations</button><button class="btn primary" data-go="cockpit">Retour au cockpit</button></div></div></div>`;
      $$('[data-go]', b).forEach(x => x.onclick = () => GA.app.go(x.dataset.go));
      document.onkeydown = null; return;
    }
    if (!courant || !q.find(m => m.id === courant)) courant = q[0].id;
    const m = q.find(x => x.id === courant), idx = q.indexOf(m);
    const p = R().prospect(m.prospect_id), cs = GA.pipe.contactsDe(p.id), dest = cs.find(c => c.id === m.contact_id);
    const regle = R().getParametre('regles')[p.idcc] || {};
    const a = p.analyse || {};

    b.innerHTML = `
      <div class="qlist" style="display:flex;overflow-x:auto;margin-bottom:10px">${q.map((x, i) => { const px = R().prospect(x.prospect_id); return `<div class="qitem ${x.id === courant ? 'on' : ''}" data-q="${x.id}" style="border-bottom:0;border-right:1px solid var(--line-2);min-width:190px">
        <span class="xs muted mono">${i + 1}</span><span><b>${esc(px.nom)}</b><br><span class="xs muted">${esc(x.etape)}</span></span>${idccChip(px.idcc)}</div>`; }).join('')}</div>
      <div class="val">
        <section>
          <div class="sec-h">Entreprise <span class="grow"></span><span class="mono">${idx + 1}/${q.length}</span></div>
          <div class="sec-b">
            <div class="blk"><h2 style="font-size:16px">${esc(p.nom)}</h2><div class="row wrap" style="margin-top:6px">${idccChip(p.idcc)}${statutPill(p.statut)}</div>
              <dl class="kv" style="grid-template-columns:90px 1fr;margin-top:10px;font-size:12.5px"><dt>Effectif</dt><dd>${p.effectif} salariés</dd><dt>Commune</dt><dd>${esc(p.commune)} (${esc(p.dep)})</dd>
              <dt>Activité</dt><dd>${esc(p.naf_libelle)}</dd><dt>SIREN</dt><dd class="mono">${esc(p.siren)}</dd><dt>Site</dt><dd>${esc(p.site || '—')}</dd></dl></div>
            <div class="blk"><h4>Contacts</h4>${cs.map(c => `<div style="padding:5px 0;border-bottom:1px solid var(--line-2);font-size:12.5px"><b>${esc(c.nom)}</b> ${c.id === m.contact_id ? '<span class="pill plain" style="--c:var(--blue)">Destinataire</span>' : ''}<br>
              <span class="muted">${esc(c.fonction)} · ${esc(label(GA.POUVOIRS, c.pouvoir))}</span> ${cert(c.certitude)}</div>`).join('') || '<div class="warn">Aucun contact identifié</div>'}</div>
            <div class="blk"><h4>À savoir</h4><ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.6">
              <li>Paie : <b>${esc(label(GA.PAIE_ORGANISATION, (p.paie || {}).organisation))}</b></li>
              ${(p.paie || {}).echeance ? `<li>Échéance contrat : <b>${esc(fmtDate(p.paie.echeance))}</b></li>` : ''}
              <li>Confiance des informations : ${cert(p.confiance)}</li>
              <li>Déjà contacté : <b>${R().lister('exchanges', { prospect_id: p.id }).some(x => x.type === 'email') ? 'oui' : 'non'}</b></li></ul></div>
            <button class="btn sm" data-go="fiche-${p.id}">Ouvrir la fiche complète</button>
          </div>
        </section>
        <section>
          <div class="sec-h"><span class="actor ag-claude"><b>✳</b></span> Intelligence commerciale</div>
          <div class="sec-b">
            <div class="blk"><h4>Résumé de l’analyse</h4><p>${esc(a.resume)}</p></div>
            <div class="blk"><h4>Signaux détectés</h4>${(a.signaux || []).map(s => `<div style="display:flex;gap:8px;align-items:flex-start;margin-bottom:6px;font-size:12.5px"><span class="force">${[1, 2, 3].map(n => `<i class="${n <= s.force ? 'on' : ''}"></i>`).join('')}</span><span class="grow">${esc(s.texte)}<br><span class="muted xs">${esc(s.source)}</span></span>${cert(s.certitude)}</div>`).join('') || '<span class="muted small">Aucun</span>'}</div>
            <div class="blk"><h4>Problématique probable</h4><p>${esc((m.intel || {}).probleme || a.opportunites)}</p></div>
            <div class="blk"><h4>Angle commercial retenu</h4><div class="angle">${esc(p.angle)}</div></div>
            <div class="blk"><h4>Arguments ${esc(GA.IDCC[p.idcc] ? GA.IDCC[p.idcc].label : '')}</h4><ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.6">${((m.intel || {}).arguments || []).map(x => `<li><b>${esc(x)}</b></li>`).join('')}
              ${(regle.arguments || []).filter(x => !((m.intel || {}).arguments || []).includes(x)).slice(0, 2).map(x => `<li class="muted">${esc(x)}</li>`).join('')}</ul></div>
            <div class="note">Axes conventionnels formulés comme des questions : à vérifier selon la situation réelle de l’entreprise.</div>
          </div>
        </section>
        <section>
          <div class="sec-h">E-mail · ${esc(m.etape)} <span class="grow"></span>
            <select class="fsel" id="v-ver" title="Historique des versions" style="height:24px;font-size:11.5px">${(m.versions || []).slice().reverse().map(v => `<option value="${v.v}">v${v.v} · ${v.auteur === 'claude' ? 'Claude' : 'vous'} · ${esc(fmtRel(v.date))}</option>`).join('')}</select>
            <div class="seg"><button id="v-ed" class="${apercu ? '' : 'on'}" style="height:24px;font-size:11.5px">Modifier</button><button id="v-pv" class="${apercu ? 'on' : ''}" style="height:24px;font-size:11.5px">Aperçu <kbd style="margin-left:2px">P</kbd></button></div></div>
          ${m.note ? `<div class="warn" style="margin:10px 14px 0">${esc(m.note)}</div>` : ''}
          <div class="mail-f"><label>À</label><select id="v-to" class="fsel" style="border:0;font-weight:600;margin-right:10px">${cs.filter(c => c.email).map(c => `<option value="${c.id}" ${c.id === m.contact_id ? 'selected' : ''}>${esc(c.nom)} &lt;${esc(c.email)}&gt;</option>`).join('') || '<option value="">Aucun destinataire avec e-mail</option>'}</select></div>
          <div class="mail-f"><label>Objet</label><input id="v-obj" value="${esc(m.objet)}"></div>
          ${apercu ? `<div class="mail-preview"><div class="paper"><div class="small muted" style="margin-bottom:10px">De : Florian H. &lt;florian@nowel-rh.example&gt;<br>À : ${esc(dest ? dest.nom + ' <' + dest.email + '>' : '—')}<br>Objet : <b>${esc(m.objet)}</b></div>${nl2br(m.corps)}</div></div>`
            : `<textarea class="mail-body" id="v-body-t" spellcheck="true">${esc(m.corps)}</textarea>`}
          <div class="val-actions">
            <button class="btn success" id="v-ok" ${dest && dest.email ? '' : 'disabled'}>✓ Approuver <kbd>A</kbd></button>
            <button class="btn danger" id="v-ko">Rejeter <kbd>R</kbd></button>
            <button class="btn" id="v-save">Enregistrer <kbd>Ctrl S</kbd></button>
            ${vue === 'a_corriger' ? '<button class="btn primary" id="v-back">Remettre en validation</button>' : '<button class="btn ghost" id="v-fix" title="Renvoyer à Claude avec une consigne">Demander une correction à Claude</button>'}
            <span class="grow"></span><span class="dirty" id="v-dirty" hidden>Modifications non enregistrées</span>
            <span class="small muted"><kbd>J</kbd> <kbd>K</kbd> suivant / précédent</span>
          </div>
        </section>
      </div>`;

    const obj = $('#v-obj', b), body = $('#v-body-t', b);
    const dirty = () => { const d = obj.value !== m.objet || (body && body.value !== m.corps); $('#v-dirty', b).hidden = !d; return d; };
    obj.oninput = dirty; if (body) body.oninput = dirty;
    const sauver = silencieux => { const ok = GA.svc.enregistrerVersion(m, obj.value, body ? body.value : m.corps); if (!silencieux) GA.ui.toast(ok ? 'Version enregistrée (v' + m.versions.length + ')' : 'Aucune modification', ok ? 'ok' : ''); dirty(); return ok; };
    const aller = d => { const i = q.indexOf(m) + d; if (i >= 0 && i < q.length) { if (dirty()) sauver(true); courant = q[i].id; corps(b, el); } };
    const approuver = () => {
      if (!(dest && dest.email)) return GA.ui.toast('Aucun destinataire avec e-mail', 'err');
      if (dirty()) sauver(true);
      GA.svc.decider(m, 'approuve'); traites++;
      GA.ui.toast('Approuvé — envoi simulé à ' + dest.nom, 'ok'); suivant(q, idx); corps(b, el); GA.app.chrome();
    };
    const rejeter = () => {
      const md = GA.ui.modal('Motif du rejet', `<div class="col">${GA.MOTIFS_REJET_EMAIL.map((x, i) => `<label class="check"><input type="radio" name="mr" value="${esc(x)}" ${i === 0 ? 'checked' : ''}> <span>${i + 1}. ${esc(x)}</span></label>`).join('')}</div>
        <label class="fld" style="margin-top:10px"><span>Précision pour Claude (il en tiendra compte)</span><textarea id="mp" placeholder="Ex. : ne pas mentionner la levée de fonds, info non confirmée"></textarea></label>`,
        { foot: '<button class="btn" data-close>Annuler</button><button class="btn danger" id="mok">Rejeter <kbd>Entrée</kbd></button>' });
      $$('[name=mr]', md.el)[0].focus();
      md.el.addEventListener('keydown', e => { if (/^[1-7]$/.test(e.key) && e.target.tagName !== 'TEXTAREA') { $$('[name=mr]', md.el)[+e.key - 1].checked = true; } if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') $('#mok', md.el).click(); });
      $('#mok', md.el).onclick = () => {
        GA.svc.decider(m, 'rejete', { motif: $('[name=mr]:checked', md.el).value, precision: $('#mp', md.el).value }); traites++;
        md.close(); GA.ui.toast('Rejeté — motif transmis à Claude', ''); suivant(q, idx); corps(b, el); GA.app.chrome();
      };
    };
    $('#v-ok', b).onclick = approuver; $('#v-ko', b).onclick = rejeter; $('#v-save', b).onclick = () => sauver();
    $('#v-ed', b).onclick = () => { apercu = false; corps(b, el); }; $('#v-pv', b).onclick = () => { if (dirty()) sauver(true); apercu = true; corps(b, el); };
    $('#v-to', b).onchange = e => R().modifier('emails', m.id, { contact_id: e.target.value });
    $('#v-ver', b).onchange = e => { const v = m.versions.find(x => x.v === +e.target.value); obj.value = v.objet; if (body) body.value = v.corps; dirty(); GA.ui.toast('Version v' + v.v + ' chargée — enregistrez pour la conserver', ''); };
    const fix = $('#v-fix', b); if (fix) fix.onclick = () => {
      const md = GA.ui.modal('Demander une correction à Claude', '<label class="fld"><span>Consigne</span><textarea id="fc">Plus court, et ne mentionne pas le prix.</textarea></label>', { foot: '<button class="btn" data-close>Annuler</button><button class="btn primary" id="fok">Envoyer à Claude</button>' });
      $('#fok', md.el).onclick = () => { GA.svc.decider(m, 'a_corriger'); R().modifier('emails', m.id, { note: 'Consigne : ' + $('#fc', md.el).value }); traites++; md.close(); GA.ui.toast('Renvoyé à Claude (simulation)', ''); suivant(q, idx); corps(b, el); GA.app.chrome(); };
    };
    const back = $('#v-back', b); if (back) back.onclick = () => { if (dirty()) sauver(true); R().modifier('emails', m.id, { statut: 'a_valider', note: '' }); GA.ui.toast('Remis dans la file de validation', 'ok'); corps(b, el); GA.app.chrome(); };
    $$('[data-q]', b).forEach(x => x.onclick = () => { if (dirty()) sauver(true); courant = x.dataset.q; corps(b, el); });
    $$('[data-go]', b).forEach(x => x.onclick = () => GA.app.go(x.dataset.go));
    const cur = $('.qitem.on', b); if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });

    document.onkeydown = e => {
      if ($('.modal-wrap,.cmdk')) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); sauver(); return; }
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { if (k === 'escape') document.activeElement.blur(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === 'j' || k === 'arrowdown') { e.preventDefault(); aller(1); }
      else if (k === 'k' || k === 'arrowup') { e.preventDefault(); aller(-1); }
      else if (k === 'a') { e.preventDefault(); approuver(); }
      else if (k === 'r') { e.preventDefault(); rejeter(); }
      else if (k === 'e') { e.preventDefault(); if (apercu) { apercu = false; corps(b, el); } const t = $('#v-body-t', b); if (t) { t.focus(); t.setSelectionRange(0, 0); } }
      else if (k === 'p') { e.preventDefault(); if (dirty()) sauver(true); apercu = !apercu; corps(b, el); }
      else if (e.key === '?') aide();
    };
  }
  function suivant(q, idx) { const reste = q.filter(x => x.id !== courant); courant = reste[Math.min(idx, reste.length - 1)] ? reste[Math.min(idx, reste.length - 1)].id : null; }

  function liste(b) {
    const ms = file().reverse();
    b.innerHTML = `<div class="card"><table class="tbl"><thead><tr><th>Entreprise</th><th>Objet</th><th>Destinataire</th><th>Décision</th>${vue === 'rejete' ? '<th>Motif</th>' : ''}<th>Versions</th><th></th></tr></thead>
      <tbody>${ms.map(m => { const p = R().prospect(m.prospect_id), c = R().lister('contacts').find(x => x.id === m.contact_id); return `<tr class="click" data-m="${m.id}"><td><b>${esc(p.nom)}</b></td><td>${esc(m.objet)}</td><td class="small">${esc(c ? c.nom : '—')}</td>
        <td class="small nowrap">${acteur(m.decide_par)} · ${esc(fmtRel(m.decide_le))}</td>${vue === 'rejete' ? `<td class="small"><b>${esc(m.motif)}</b><br><span class="muted">${esc(m.motif_precision || '')}</span></td>` : ''}
        <td class="small">${(m.versions || []).length}</td><td>${vue === 'approuve' ? '<span class="pill plain" style="--c:var(--green-d)">Envoi simulé</span>' : ''}</td></tr>`; }).join('') || '<tr><td colspan="7" class="empty">Rien ici pour le moment.</td></tr>'}</tbody></table></div>`;
    $$('[data-m]', b).forEach(tr => tr.onclick = () => detail(R().lister('emails').find(x => x.id === tr.dataset.m)));
  }
  function detail(m) {
    GA.ui.modal(m.objet, `<div class="small muted" style="margin-bottom:8px">${esc(R().prospect(m.prospect_id).nom)} · ${esc(m.etape)}</div><div class="msg">${esc(m.corps)}</div>
      <h4 style="margin:14px 0 6px">Historique des versions</h4><ul class="tl" style="padding:0">${(m.versions || []).map(v => `<li><time>v${v.v}</time><div>${v.auteur === 'claude' ? acteur('claude') : acteur(v.auteur)} · ${esc(fmtRel(v.date))} — « ${esc(v.objet)} »</div></li>`).join('')}</ul>`, { wide: true });
  }
  function historique(b) {
    const ms = R().lister('emails').filter(m => m.decide_le).sort((a, c) => new Date(c.decide_le) - new Date(a.decide_le));
    const lbl = { approuve: ['Approuvé', 'var(--green-d)'], rejete: ['Rejeté', 'var(--red)'], a_corriger: ['Renvoyé en correction', 'var(--orange-d)'] };
    b.innerHTML = `<div class="card"><table class="tbl"><thead><tr><th>Date</th><th>Décision</th><th>Par</th><th>Entreprise</th><th>Objet</th><th>Motif</th></tr></thead>
      <tbody>${ms.map(m => `<tr class="click" data-m="${m.id}"><td class="small nowrap">${esc(fmtDate(m.decide_le))} ${GA.ui.fmtHeure(m.decide_le)}</td><td>${GA.ui.pill(lbl[m.statut] ? lbl[m.statut][0] : m.statut, lbl[m.statut] ? lbl[m.statut][1] : 'var(--grey)')}</td>
        <td>${acteur(m.decide_par)}</td><td>${esc(R().prospect(m.prospect_id).nom)}</td><td class="small">${esc(m.objet)}</td><td class="small">${esc(m.motif || '')}</td></tr>`).join('')}</tbody></table>
      <div class="note" style="margin:10px">Chaque décision est inscrite dans le journal de l’entreprise (table evenements du socle CRM).</div></div>`;
    $$('[data-m]', b).forEach(tr => tr.onclick = () => detail(R().lister('emails').find(x => x.id === tr.dataset.m)));
  }
  function aide() {
    GA.ui.modal('Raccourcis clavier', `<table class="tbl"><tbody>${[['J ou ↓', 'E-mail suivant'], ['K ou ↑', 'E-mail précédent'], ['A', 'Approuver (envoi simulé)'], ['R', 'Rejeter avec un motif (1–7 pour choisir, Entrée pour valider)'],
      ['E', 'Modifier le corps du message'], ['P', 'Basculer aperçu / édition'], ['Ctrl S', 'Enregistrer une nouvelle version'], ['Échap', 'Quitter le champ en cours'], ['Ctrl K', 'Rechercher une entreprise']]
      .map(r => `<tr><td style="width:120px"><kbd>${r[0]}</kbd></td><td>${r[1]}</td></tr>`).join('')}</tbody></table>`);
  }
  function quitter() { /* rien à libérer : document.onkeydown est remis à zéro par app.js */ }
  return { titre: '05 — Validation <span>· point de contrôle humain</span>', render, quitter };
})();
