/* 04 — Pipeline : Kanban / tableau / rendez-vous / relances (reprend crm-view.js + relances-view.js du socle). */
GA.views.pipeline = (function () {
  const { esc, idccChip, statutPill, prio, $, $$, fmtDate, echeance, acteur, label } = GA.ui;
  const R = () => GA.repo;
  let vue = 'kanban', idcc = '';

  function render(el, param) {
    if (param) vue = param;
    const ps = R().listProspects().filter(p => !idcc || p.idcc === idcc);
    const ouverts = ps.filter(p => GA.pipe.ouvert(p) && p.montant && p.nb_bulletins);
    const valeur = ouverts.reduce((a, p) => a + p.montant * p.nb_bulletins * 12, 0);
    el.innerHTML = `<div class="page-h"><div><h1>Pipeline</h1><div class="sub">${ps.filter(GA.pipe.ouvert).length} dossiers ouverts · valeur annuelle des propositions chiffrées : <b>${valeur.toLocaleString('fr-FR')} € HT</b></div></div><span class="grow"></span>
      <select class="fsel ${idcc ? 'on' : ''}" id="p-idcc"><option value="">Toutes les IDCC</option>${Object.keys(GA.IDCC).map(k => `<option value="${k}" ${idcc === k ? 'selected' : ''}>${GA.IDCC[k].label}</option>`).join('')}</select>
      <div class="seg" id="p-v">${[['kanban', 'Kanban'], ['tableau', 'Tableau'], ['rdv', 'Rendez-vous'], ['relances', 'Relances']].map(v => `<button data-v="${v[0]}" class="${vue === v[0] ? 'on' : ''}">${v[1]}</button>`).join('')}</div></div>
      <div id="p-b"></div>`;
    $$('[data-v]', el).forEach(b => b.onclick = () => { vue = b.dataset.v; history.replaceState(null, '', '#pipeline--' + vue); render(el); });
    $('#p-idcc', el).onchange = e => { idcc = e.target.value; render(el); };
    const b = $('#p-b', el);
    ({ kanban, tableau, rdv, relances })[vue](b, ps, el);
  }

  function kanban(b, ps, el) {
    b.innerHTML = `<div class="kanban">${GA.STATUTS.map(s => { const l = ps.filter(p => p.statut === s.key).sort((a, c) => GA.pipe.priorite(c) - GA.pipe.priorite(a));
      return `<div class="kcol" data-col="${s.key}"><div class="kcol-h" style="--c:${s.color}">${esc(s.label)}<span class="badge" style="margin-left:auto">${l.length}</span></div><div class="kcol-b">
        ${l.map(p => `<div class="kcard" draggable="true" data-id="${p.id}"><b>${esc(p.nom)}</b><div class="row">${prio(p)}${idccChip(p.idcc)}<span class="xs muted">${p.effectif} sal.</span></div>
          ${p.prochaine_action ? `<div class="na">${esc(p.prochaine_action)}${p.date_relance ? ` <span class="${GA.pipe.enRetard(p) ? 'late' : ''}">· ${esc(echeance(p.date_relance))}</span>` : ''}</div>` : ''}</div>`).join('')}</div></div>`; }).join('')}</div>
      <div class="note">Glissez une carte pour changer d’étape : les conditions d’entrée du socle s’appliquent, et « Sans suite » exige un motif.</div>`;
    let drag = null;
    $$('.kcard', b).forEach(c => { c.ondragstart = e => { drag = c.dataset.id; e.dataTransfer.effectAllowed = 'move'; }; c.onclick = () => GA.app.go('fiche-' + c.dataset.id); });
    $$('.kcol', b).forEach(col => {
      col.ondragover = e => { e.preventDefault(); col.classList.add('over'); };
      col.ondragleave = () => col.classList.remove('over');
      col.ondrop = e => {
        e.preventDefault(); col.classList.remove('over');
        const p = R().prospect(drag), cible = col.dataset.col; if (!p || p.statut === cible) return;
        if (cible === 'perdu') {
          const m = GA.ui.modal('Classer « Sans suite » — ' + p.nom, `<label class="fld"><span>Motif (obligatoire)</span><select id="mo">${GA.ui.opts(GA.MOTIFS_ABANDON, '', 'Choisir un motif')}</select></label>`, { foot: '<button class="btn" data-close>Annuler</button><button class="btn danger" id="ok">Confirmer</button>' });
          $('#ok', m.el).onclick = () => { GA.ui.run(() => GA.svc.changerEtape(p, 'perdu', { motif_abandon: $('#mo', m.el).value }), 'Classé sans suite'); if (p.statut === 'perdu') { m.close(); render(el); } };
          return;
        }
        const mq = GA.pipe.manques(p, cible);
        if (mq.length) return GA.ui.modal('Impossible de passer à « ' + GA.pipe.statut(cible).label + ' »', `<p><b>${esc(p.nom)}</b> — il manque :</p><ul>${mq.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`, { foot: `<button class="btn" data-close>Fermer</button><button class="btn primary" onclick="location.hash='#fiche-${p.id}'">Compléter la fiche</button>` });
        GA.ui.run(() => GA.svc.changerEtape(p, cible), p.nom + ' → ' + GA.pipe.statut(cible).label);
        render(el);
      };
    });
  }

  function tableau(b, ps) {
    b.innerHTML = `<div class="card"><div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>Entreprise</th><th>IDCC</th><th>Étape</th><th>Depuis</th><th class="num">Bulletins</th><th class="num">€ / bulletin</th><th class="num">Valeur annuelle</th><th>Responsable</th><th>Prochaine action</th></tr></thead>
      <tbody>${ps.slice().sort((a, c) => GA.pipe.statut(c.statut).ordre - GA.pipe.statut(a.statut).ordre).map(p => `<tr class="click" data-id="${p.id}"><td>${prio(p)}</td><td><b>${esc(p.nom)}</b></td><td>${idccChip(p.idcc)}</td><td>${statutPill(p.statut)}</td>
        <td class="small">${esc(fmtDate(p.statut_depuis))}</td><td class="num">${p.nb_bulletins || '—'}</td><td class="num">${p.montant || '—'}</td><td class="num">${p.montant && p.nb_bulletins ? (p.montant * p.nb_bulletins * 12).toLocaleString('fr-FR') + ' €' : '—'}</td>
        <td>${acteur(p.responsable_id)}</td><td class="small">${esc(p.prochaine_action || '—')}</td></tr>`).join('')}</tbody></table></div></div>`;
    $$('tr[data-id]', b).forEach(tr => tr.onclick = () => GA.app.go('fiche-' + tr.dataset.id));
  }

  function rdv(b, ps) {
    const ids = ps.map(p => p.id);
    const rdvs = R().lister('exchanges').filter(x => x.type === 'rdv' && ids.includes(x.prospect_id));
    const prevus = ps.filter(p => p.statut === 'rdv');
    b.innerHTML = `<div class="grid g-2"><div class="card"><div class="card-h"><h2>Rendez-vous à venir</h2></div><ul class="list">${prevus.map(p => `<li class="click" data-id="${p.id}"><span class="ic g">◷</span><div class="grow"><b>${esc(p.nom)}</b><div class="small muted">${esc(p.prochaine_action)}</div></div><span class="small">${esc(echeance(p.date_relance))}</span></li>`).join('') || '<li class="muted">Aucun</li>'}</ul></div>
      <div class="card"><div class="card-h"><h2>Rendez-vous enregistrés</h2></div><ul class="list">${rdvs.map(x => `<li class="click" data-id="${x.prospect_id}"><span class="ic">◷</span><div class="grow"><b>${esc(R().prospect(x.prospect_id).nom)}</b><div class="small muted">${esc(x.commentaire)}</div></div><span class="small muted">${esc(fmtDate(x.date))}</span></li>`).join('') || '<li class="muted">Aucun</li>'}</ul>
      <div class="note" style="margin:10px">Agenda et invitations calendrier : à développer (doc 09, § 7).</div></div></div>`;
    $$('[data-id]', b).forEach(x => x.onclick = () => GA.app.go('fiche-' + x.dataset.id));
  }

  function relances(b, ps) {
    const ouv = ps.filter(GA.pipe.ouvert), t = GA.pipe.today();
    const grp = [['En retard', ouv.filter(p => p.date_relance && p.date_relance < t), 'r'], ['Aujourd’hui', ouv.filter(p => p.date_relance === t), 'o'],
      ['7 prochains jours', ouv.filter(p => p.date_relance > t && (new Date(p.date_relance) - new Date(t)) <= 7 * 86400000), ''], ['Sans relance', ouv.filter(p => !p.date_relance), '']];
    b.innerHTML = `<div class="grid g-2">${grp.map(g => `<div class="card"><div class="card-h"><h2>${g[0]}</h2><span class="badge ${g[2]}">${g[1].length}</span></div><ul class="list">${g[1].map(p => `<li><div class="grow click" data-id="${p.id}" style="cursor:pointer"><b>${esc(p.nom)}</b><div class="small muted">${esc(p.prochaine_action || 'Pas de prochaine action')}</div></div>
      ${p.date_relance ? `<span class="small">${esc(echeance(p.date_relance))}</span>` : ''}<button class="btn sm" data-fait="${p.id}">Fait</button><button class="btn sm ghost" data-rep="${p.id}">+3 j</button></li>`).join('') || '<li class="muted small">Rien</li>'}</ul></div>`).join('')}</div>`;
    $$('[data-id]', b).forEach(x => x.onclick = () => GA.app.go('fiche-' + x.dataset.id));
    $$('[data-fait]', b).forEach(x => x.onclick = () => { const p = R().prospect(x.dataset.fait); GA.svc.modifierChamp(p, { date_relance: null }, 'Relance faite.'); GA.ui.toast('Relance marquée comme faite', 'ok'); GA.app.refresh(); });
    $$('[data-rep]', b).forEach(x => x.onclick = () => { const p = R().prospect(x.dataset.rep); GA.svc.modifierChamp(p, { date_relance: GA.demo.D(3) }, 'Relance reportée de 3 jours.'); GA.ui.toast('Reportée de 3 jours', 'ok'); GA.app.refresh(); });
  }
  return { titre: '04 — Pipeline <span>· opportunités</span>', render };
})();
