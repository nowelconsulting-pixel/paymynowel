/* 03 — Prospects : base des entreprises et des contacts (équivalent du tableau de crm-view.js). */
GA.views.prospects = (function () {
  const { esc, idccChip, statutPill, prio, scoreBars, $, $$, echeance, label } = GA.ui;
  const R = () => GA.repo;
  const F = { idcc: '', tranche: '', prio: '', statut: '', q: '' };
  let onglet = 'entreprises', tri = 'prio';

  function render(el, param) {
    if (param) onglet = param;
    el.innerHTML = `<div class="page-h"><div><h1>Prospects</h1><div class="sub">La base des entreprises suivies et de leurs interlocuteurs.</div></div><span class="grow"></span>
      <button class="btn" id="exp">Exporter (Excel)</button></div>
      <div class="tabs" id="pr-tabs"><button data-tab="entreprises" class="${onglet === 'entreprises' ? 'on' : ''}">Entreprises <span class="badge">${R().listProspects().length}</span></button>
      <button data-tab="contacts" class="${onglet === 'contacts' ? 'on' : ''}">Contacts <span class="badge">${R().lister('contacts').length}</span></button></div><div id="pr-b"></div>`;
    GA.ui.tabs($('#pr-tabs', el), t => { onglet = t; corps($('#pr-b', el)); });
    $('#exp', el).onclick = () => GA.ui.toast('Export simulé — la fonction export-xlsx.js du socle sera reprise', '');
    corps($('#pr-b', el));
  }
  function corps(b) { onglet === 'contacts' ? contacts(b) : entreprises(b); }

  function entreprises(b) {
    const q = F.q.toLowerCase();
    let list = R().listProspects().filter(p => (!F.idcc || p.idcc === F.idcc) && (!F.tranche || p.tranche === F.tranche) && (!F.prio || GA.pipe.classe(p) === F.prio)
      && (!F.statut || p.statut === F.statut) && (!q || (p.nom + p.siren + p.commune).toLowerCase().includes(q)));
    const cmp = { prio: (a, b) => GA.pipe.priorite(b) - GA.pipe.priorite(a), nom: (a, b) => a.nom.localeCompare(b.nom), effectif: (a, b) => b.effectif - a.effectif,
      etape: (a, b) => GA.pipe.statut(b.statut).ordre - GA.pipe.statut(a.statut).ordre, maj: (a, b) => new Date(b.updated_at) - new Date(a.updated_at) };
    list.sort(cmp[tri]);
    const s = (k, lbl, l) => `<select class="fsel ${F[k] ? 'on' : ''}" data-f="${k}"><option value="">${lbl}</option>${l.map(o => `<option value="${o[0]}" ${F[k] === o[0] ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
    const th = (k, t, cls) => `<th class="${cls || ''}" style="cursor:pointer" data-s="${k}">${t}${tri === k ? ' ↓' : ''}</th>`;
    b.innerHTML = `<div class="card"><div class="filters">
      <input class="finput" data-f="q" placeholder="Rechercher" value="${esc(F.q)}" style="width:200px">
      ${s('idcc', 'Toutes les IDCC', Object.keys(GA.IDCC).map(k => [k, GA.IDCC[k].label]))}
      ${s('tranche', 'Tous les effectifs', GA.TRANCHES_EFFECTIF.map(t => [t.key, t.label]))}
      ${s('prio', 'Tout potentiel', [['A', 'Priorité A'], ['B', 'Priorité B'], ['C', 'Priorité C']])}
      ${s('statut', 'Tous les statuts', GA.STATUTS.map(x => [x.key, x.label]))}
      <span class="grow"></span><span class="small muted">${list.length} entreprises</span></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr>${th('prio', 'Prio.')}${th('nom', 'Entreprise')}<th>IDCC</th>${th('effectif', 'Effectif', 'num')}<th class="hide-m">Contact principal</th>
        <th class="hide-m">Dimensions</th>${th('etape', 'Étape')}<th class="hide-m">Prochaine action</th>${th('maj', 'Mis à jour', 'hide-m')}</tr></thead>
      <tbody>${list.map(p => { const c = GA.pipe.principal(p.id); return `<tr class="click" data-id="${p.id}"><td>${prio(p)}</td>
        <td><div class="co"><b>${esc(p.nom)}</b><small>${esc(p.commune)} · ${esc(p.naf_libelle)}</small></div></td><td>${idccChip(p.idcc)}</td><td class="num">${p.effectif}</td>
        <td class="hide-m small">${c ? `<b>${esc(c.nom)}</b><br><span class="muted">${esc(label(GA.ROLES_CONTACT, c.role))}</span>` : '<span class="muted">—</span>'}</td>
        <td class="hide-m">${scoreBars(p, true)}</td><td>${statutPill(p.statut)}</td>
        <td class="hide-m small">${esc(p.prochaine_action || '—')} ${p.date_relance ? `<span class="${GA.pipe.enRetard(p) ? 'danger-t' : 'muted'}">· ${esc(echeance(p.date_relance))}</span>` : ''}</td>
        <td class="hide-m small muted nowrap">${GA.ui.fmtRel(p.updated_at)}</td></tr>`; }).join('')}</tbody></table></div></div>`;
    $$('[data-f]', b).forEach(x => x[x.tagName === 'INPUT' ? 'oninput' : 'onchange'] = () => { F[x.dataset.f] = x.value; entreprises(b); if (x.tagName === 'INPUT') { const i = $('[data-f=q]', b); i.focus(); i.setSelectionRange(99, 99); } });
    $$('[data-s]', b).forEach(x => x.onclick = () => { tri = x.dataset.s; entreprises(b); });
    $$('tr[data-id]', b).forEach(tr => tr.onclick = () => GA.app.go('fiche-' + tr.dataset.id));
  }

  function contacts(b) {
    const cs = R().lister('contacts');
    b.innerHTML = `<div class="card"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nom</th><th>Fonction</th><th>Rôle</th><th>Pouvoir</th><th>Intérêt</th><th>Entreprise</th><th class="hide-m">Coordonnées</th><th>Confiance</th></tr></thead>
      <tbody>${cs.map(c => { const p = R().prospect(c.prospect_id), i = GA.INTERETS.find(x => x.key === c.interet); return `<tr class="click" data-id="${c.prospect_id}">
        <td><b>${esc(c.nom)}</b> ${c.principal ? '<span class="star" title="Contact principal">★</span>' : ''}</td><td class="small">${esc(c.fonction)}</td><td>${esc(label(GA.ROLES_CONTACT, c.role))}</td>
        <td>${esc(label(GA.POUVOIRS, c.pouvoir))}</td><td>${GA.ui.pill(i.label, i.color)}</td><td>${esc(p ? p.nom : '')}</td>
        <td class="hide-m small">${esc(c.email || '—')}<br><span class="muted">${esc(c.telephone || '')}</span></td><td>${GA.ui.cert(c.certitude)}</td></tr>`; }).join('')}</tbody></table></div></div>`;
    $$('tr[data-id]', b).forEach(tr => tr.onclick = () => GA.app.go('fiche-' + tr.dataset.id + '--contacts'));
  }
  return { titre: '03 — Prospects <span>· base des entreprises</span>', render };
})();
