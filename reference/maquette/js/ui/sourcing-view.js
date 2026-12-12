/* 02 — Sourcing : résultats Sellbird, recherches en cours, décision humaine avant le pipeline (principe de sourcing.js / creerDossier). */
GA.views.sourcing = (function () {
  const { esc, fmtRel, idccChip, cert, enrich, prio, $, $$, statutPill, opts } = GA.ui;
  const R = () => GA.repo;
  const F = { tranche: '', idcc: '', dep: '', secteur: '', forme: '', site: '', decideur: '', q: '' };
  let onglet = 'decouvertes', choix = new Set();
  const decideur = p => GA.pipe.contactsDe(p.id).some(c => c.pouvoir === 'decideur');

  function render(el, param) {
    onglet = param || 'decouvertes';
    const ps = R().listProspects(), rs = R().lister('recherches');
    const aQual = ps.filter(p => p.statut === 'a_qualifier');
    el.innerHTML = `
      <div class="page-h"><div><h1>Sourcing</h1><div class="sub">Entreprises trouvées et enrichies par Sellbird. Rien n’entre dans le pipeline sans votre décision.</div></div><span class="grow"></span>
        <button class="btn accent" id="new-r">+ Nouvelle recherche</button></div>
      <div class="tabs" id="sc-tabs">
        ${[['decouvertes', 'Entreprises découvertes', ps.length], ['recherches', 'Recherches en cours', rs.filter(r => ['en_cours', 'en_attente'].includes(r.statut)).length],
           ['historique', 'Historique des recherches', ''], ['a_qualifier', 'À qualifier', aQual.length], ['ciblage', 'Paramètres de ciblage', '']]
          .map(t => `<button data-tab="${t[0]}" class="${onglet === t[0] ? 'on' : ''}">${t[1]} ${t[2] !== '' ? `<span class="badge">${t[2]}</span>` : ''}</button>`).join('')}
      </div>
      <div id="sc-body"></div>`;
    GA.ui.tabs($('#sc-tabs', el), t => { onglet = t; history.replaceState(null, '', '#sourcing--' + t); corps(el); });
    $('#new-r', el).onclick = nouvelle;
    corps(el);
  }

  function corps(el) {
    const b = $('#sc-body', el);
    if (onglet === 'recherches' || onglet === 'historique') return recherches(b, onglet === 'recherches');
    if (onglet === 'ciblage') return ciblage(b);
    tableau(b, onglet === 'a_qualifier');
  }

  function filtrer(list) {
    const q = F.q.toLowerCase();
    return list.filter(p => (!F.tranche || p.tranche === F.tranche) && (!F.idcc || p.idcc === F.idcc) && (!F.dep || p.dep === F.dep)
      && (!F.secteur || p.naf_libelle === F.secteur) && (!F.forme || p.forme === F.forme)
      && (!F.site || (F.site === 'oui' ? !!p.site : !p.site)) && (!F.decideur || (F.decideur === 'oui') === decideur(p))
      && (!q || (p.nom + ' ' + p.siren + ' ' + p.commune).toLowerCase().includes(q)));
  }
  const sel = (k, lbl, list) => `<select class="fsel ${F[k] ? 'on' : ''}" data-f="${k}"><option value="">${lbl}</option>${list.map(o => `<option value="${esc(o[0])}" ${F[k] === o[0] ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;

  function tableau(b, seulementAQualifier) {
    const all = R().listProspects();
    const uniq = k => [...new Set(all.map(p => p[k]).filter(Boolean))].sort();
    const list = filtrer(seulementAQualifier ? all.filter(p => p.statut === 'a_qualifier') : all).sort((a, b) => new Date(b.decouverte_le) - new Date(a.decouverte_le));
    const actifs = Object.keys(F).filter(k => F[k]).length;
    b.innerHTML = `<div class="card">
      <div class="filters">
        <input class="finput" data-f="q" placeholder="Raison sociale, SIREN, commune" value="${esc(F.q)}" style="width:220px">
        ${sel('tranche', 'Effectif', GA.TRANCHES_EFFECTIF.map(t => [t.key, t.label]))}
        ${sel('idcc', 'IDCC', Object.keys(GA.IDCC).map(k => [k, GA.IDCC[k].label]))}
        ${sel('dep', 'Département', uniq('dep').map(d => [d, d]))}
        ${sel('secteur', 'Secteur (NAF)', uniq('naf_libelle').map(d => [d, d]))}
        ${sel('forme', 'Forme juridique', uniq('forme').map(d => [d, d]))}
        ${sel('site', 'Site internet', [['oui', 'Avec site'], ['non', 'Sans site']])}
        ${sel('decideur', 'Décideur identifié', [['oui', 'Oui'], ['non', 'Non']])}
        ${actifs ? '<button class="btn sm ghost" id="raz">Effacer les filtres</button>' : ''}
        <span class="grow"></span><span class="small muted">${list.length} entreprise${list.length > 1 ? 's' : ''} · 16 fiches de démonstration sur 412 repérées</span>
      </div>
      <div class="filters" id="bulk" ${choix.size ? '' : 'hidden'} style="background:var(--orange-50)">
        <b id="bulk-n"></b><button class="btn sm success" data-bulk="cible">Confirmer comme cibles</button>
        <button class="btn sm" data-bulk="claude">Demander une analyse à Claude</button><button class="btn sm danger" data-bulk="ecarter">Écarter (hors cible)</button>
      </div>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th><input type="checkbox" id="all" aria-label="Tout sélectionner"></th><th>Raison sociale</th><th>SIREN</th><th class="num">Effectif</th><th>IDCC</th><th>Commune</th>
          <th class="hide-m">Site internet</th><th>Potentiel</th><th>Confiance</th><th>Enrichissement</th><th class="hide-m">Découverte</th><th class="hide-m">Étape</th></tr></thead>
        <tbody>${list.map(p => `<tr class="click ${choix.has(p.id) ? 'sel' : ''}" data-id="${p.id}">
          <td><input type="checkbox" data-c="${p.id}" ${choix.has(p.id) ? 'checked' : ''} aria-label="Sélectionner"></td>
          <td><div class="co"><b>${esc(p.nom)}</b><small>${esc(p.forme)} · ${esc(p.naf)} ${esc(p.naf_libelle)}</small></div></td>
          <td class="mono nowrap">${esc(p.siren)}</td><td class="num">${p.effectif}</td><td>${idccChip(p.idcc)}</td><td class="nowrap">${esc(p.commune)} <span class="muted">(${esc(p.dep)})</span></td>
          <td class="hide-m small">${p.site ? esc(p.site) : '<span class="muted">—</span>'}</td><td>${prio(p)}</td><td>${cert(p.confiance)}</td><td>${enrich(p.enrichissement)}</td>
          <td class="hide-m small nowrap">${fmtRel(p.decouverte_le)}</td><td class="hide-m">${statutPill(p.statut)}</td></tr>`).join('') || '<tr><td colspan="12" class="empty">Aucune entreprise ne correspond à ces filtres.</td></tr>'}</tbody>
      </table></div></div>`;
    $$('[data-f]', b).forEach(s => { s[s.tagName === 'INPUT' ? 'oninput' : 'onchange'] = () => { F[s.dataset.f] = s.value; const f = s.tagName === 'INPUT'; tableau(b, seulementAQualifier); if (f) { const i = $('[data-f=q]', b); i.focus(); i.setSelectionRange(99, 99); } }; });
    const raz = $('#raz', b); if (raz) raz.onclick = () => { Object.keys(F).forEach(k => F[k] = ''); tableau(b, seulementAQualifier); };
    $$('tr[data-id]', b).forEach(tr => tr.onclick = e => { if (e.target.type !== 'checkbox') GA.app.go('fiche-' + tr.dataset.id); });
    const maj = () => { $('#bulk', b).hidden = !choix.size; $('#bulk-n', b).textContent = choix.size + ' sélectionnée' + (choix.size > 1 ? 's' : ''); $$('tr[data-id]', b).forEach(tr => tr.classList.toggle('sel', choix.has(tr.dataset.id))); };
    $$('[data-c]', b).forEach(c => c.onchange = () => { c.checked ? choix.add(c.dataset.c) : choix.delete(c.dataset.c); maj(); });
    $('#all', b).onchange = e => { list.forEach(p => e.target.checked ? choix.add(p.id) : choix.delete(p.id)); tableau(b, seulementAQualifier); };
    $$('[data-bulk]', b).forEach(x => x.onclick = () => decider(x.dataset.bulk, () => tableau(b, seulementAQualifier)));
    maj();
  }

  function decider(action, apres) {
    const ids = [...choix], ok = [], ko = [];
    ids.forEach(id => {
      const p = R().prospect(id);
      try {
        if (action === 'cible') { if (GA.pipe.statut(p.statut).ordre < 2) GA.svc.changerEtape(p, 'cible'); }
        else if (action === 'ecarter') GA.svc.changerEtape(p, 'perdu', { motif_abandon: 'hors_cible' });
        else { R().inserer('taches', { agent: 'claude', mission: 'Analyse — ' + p.nom, prospect_id: p.id, statut: 'en_attente', progression: 0 }); }
        ok.push(p.nom);
      } catch (e) { ko.push(p.nom + ' : ' + e.message); }
    });
    choix.clear();
    GA.ui.toast({ cible: 'Confirmées comme cibles : ', ecarter: 'Écartées : ', claude: 'Ajoutées à la file de Claude : ' }[action] + ok.length, ok.length ? 'ok' : '');
    if (ko.length) GA.ui.modal('Certaines entreprises n’ont pas pu avancer', `<ul>${ko.map(k => `<li>${esc(k)}</li>`).join('')}</ul>`);
    GA.app.chrome(); apres();
  }

  function recherches(b, actives) {
    const rs = R().lister('recherches').filter(r => actives ? ['en_cours', 'en_attente', 'pause'].includes(r.statut) : true);
    const lbl = { en_cours: 'En cours', en_attente: 'En file', terminee: 'Terminée', echec: 'Interrompue', pause: 'En pause' };
    b.innerHTML = `<div class="card"><table class="tbl"><thead><tr><th>Recherche</th><th>Critères</th><th>Lancée</th><th>Progression</th><th class="num">Trouvées</th><th class="num">Nouvelles</th><th>Statut</th><th></th></tr></thead>
      <tbody>${rs.map(r => `<tr><td><b>${esc(r.nom)}</b>${r.erreur ? `<div class="small danger-t">${esc(r.erreur)}</div>` : ''}</td>
        <td class="small">${idccChip(r.criteres.idcc)} ${r.criteres.tranches.map(t => GA.ui.label(GA.TRANCHES_EFFECTIF, t)).join(', ')} · dép. ${esc(r.criteres.deps.join(', '))}</td>
        <td class="nowrap small">${fmtRel(r.lancee_le)}</td>
        <td><div class="row"><span class="prog ${r.statut === 'terminee' ? 'g' : r.statut === 'echec' ? 'r' : ''}" style="width:110px"><i style="width:${r.progression}%"></i></span><span class="xs muted" data-p="${r.id}">${r.progression} %</span></div></td>
        <td class="num" data-t="${r.id}">${r.trouvees}</td><td class="num">${r.nouvelles}</td><td><span class="st-pill st-${r.statut}">${lbl[r.statut]}</span></td>
        <td>${r.statut === 'echec' ? `<button class="btn sm" data-reprise="${r.id}">Reprendre</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">Aucune recherche active. Lancez-en une.</td></tr>'}</tbody></table>
      <div class="note" style="margin:10px">Les recherches s’exécutent en arrière-plan (file avec reprise, comme les études de GRAFFAGNINO). Simulation : aucun appel à Sellbird.</div></div>`;
    $$('[data-reprise]', b).forEach(x => x.onclick = () => {
      const r = R().db.recherches.find(y => y.id === x.dataset.reprise);
      r.statut = 'en_cours'; r.erreur = '';
      R().inserer('taches', { agent: 'sellbird', mission: 'Recherche « ' + r.nom + ' » (reprise)', recherche_id: r.id, statut: 'en_cours', progression: r.progression, debut: new Date().toISOString() });
      GA.ui.toast('Recherche reprise à ' + r.progression + ' % (simulation)', 'ok'); recherches(b, actives);
    });
  }

  function ciblage(b) {
    const c = R().getParametre('criteres');
    b.innerHTML = `<div class="grid g-2"><div class="card"><div class="card-h"><h2>Critères de ciblage Sellbird</h2></div><div class="card-b">
      <div class="grid g-2" style="gap:10px"><label class="fld"><span>Effectif minimum</span><input type="number" id="cmin" value="${c.effectif_min}"></label>
      <label class="fld"><span>Effectif maximum</span><input type="number" id="cmax" value="${c.effectif_max}"></label></div>
      <div class="fld"><span>Conventions collectives</span>${Object.keys(GA.IDCC).map(k => `<label class="check" style="margin-right:14px"><input type="checkbox" data-idcc="${k}" ${c.idcc.includes(k) ? 'checked' : ''}> ${esc(GA.IDCC[k].label)}</label>`).join('')}</div>
      <div class="fld"><span>Formes juridiques</span>${['SAS', 'SASU', 'SARL', 'EURL', 'SA', 'Association'].map(f => `<label class="check" style="margin-right:12px"><input type="checkbox" data-forme="${f}" ${c.formes.includes(f) ? 'checked' : ''}> ${f}</label>`).join('')}</div>
      <label class="fld"><span>Exclusions (une par ligne)</span><textarea id="cexc">${esc(c.exclusions.join('\n'))}</textarea></label>
      <button class="btn primary" id="csave">Enregistrer les critères</button></div></div>
      <div class="card"><div class="card-h"><h2>Sources utilisées</h2></div><ul class="list">
        <li><span class="ic">▤</span><div class="grow"><b>Base SIRENE (Recherche d’entreprises)</b><div class="small muted">Identité, NAF, effectif, dirigeants publics — déjà utilisée par GRAFFAGNINO</div></div>${cert('verifie')}</li>
        <li><span class="ic o">◎</span><div class="grow"><b>Exploration des sites internet</b><div class="small muted">Pages équipe, carrières, actualités, mentions légales</div></div>${cert('probable')}</li>
        <li><span class="ic">§</span><div class="grow"><b>Annonces légales et marchés publics</b><div class="small muted">Changements de dirigeant, attributions de marchés</div></div>${cert('verifie')}</li>
        <li><span class="ic">?</span><div class="grow"><b>Convention collective (IDCC)</b><div class="small muted">Déduite du NAF puis vérifiée : toujours affichée avec son niveau de confiance</div></div>${cert('hypothese')}</li></ul></div></div>`;
    $('#csave', b).onclick = () => {
      R().setParametre('criteres', { effectif_min: +$('#cmin', b).value, effectif_max: +$('#cmax', b).value,
        idcc: $$('[data-idcc]:checked', b).map(x => x.dataset.idcc), formes: $$('[data-forme]:checked', b).map(x => x.dataset.forme),
        exclusions: $('#cexc', b).value.split('\n').map(s => s.trim()).filter(Boolean) });
      GA.ui.toast('Critères enregistrés — appliqués aux prochaines recherches', 'ok');
    };
  }

  function nouvelle() {
    const deps = ['75', '77', '78', '91', '92', '93', '94', '95', '60', '13', '69', '59', '76'];
    const m = GA.ui.modal('Nouvelle recherche Sellbird', `
      <label class="fld"><span>Nom de la recherche</span><input id="rn" value="Syntec conseil — Essonne"></label>
      <label class="fld"><span>Convention collective</span><select id="ri">${Object.keys(GA.IDCC).map(k => `<option value="${k}">${esc(GA.IDCC[k].label)}</option>`).join('')}</select></label>
      <div class="fld"><span>Effectif</span>${GA.TRANCHES_EFFECTIF.map(t => `<label class="check" style="margin-right:14px"><input type="checkbox" data-t="${t.key}" checked> ${t.label}</label>`).join('')}</div>
      <div class="fld"><span>Départements</span><div class="row wrap">${deps.map(d => `<label class="check chip"><input type="checkbox" data-d="${d}" ${d === '91' ? 'checked' : ''}> ${d}</label>`).join('')}</div></div>
      <div class="note">La recherche tourne en arrière-plan. Les entreprises trouvées arrivent « À qualifier » : rien n’est envoyé.</div>`,
      { foot: '<button class="btn" data-close>Annuler</button><button class="btn accent" id="rgo">Lancer la recherche</button>' });
    $('#rgo', m.el).onclick = () => {
      const deps2 = $$('[data-d]:checked', m.el).map(x => x.dataset.d), tr = $$('[data-t]:checked', m.el).map(x => x.dataset.t);
      if (!deps2.length || !tr.length) return GA.ui.toast('Choisissez au moins un département et une tranche', 'err');
      GA.agents.lancerRecherche($('#rn', m.el).value || 'Recherche', { idcc: $('#ri', m.el).value, tranches: tr, deps: deps2 });
      m.close(); GA.ui.toast('Recherche lancée — Sellbird s’en occupe', 'ok'); GA.app.go('sourcing--recherches');
    };
  }
  function live(el) {
    if (onglet !== 'recherches' && onglet !== 'historique') return;
    R().lister('recherches').forEach(r => {
      const p = $(`[data-p="${r.id}"]`, el); if (p) { p.textContent = r.progression + ' %'; p.previousElementSibling.firstChild.style.width = r.progression + '%'; }
      const t = $(`[data-t="${r.id}"]`, el); if (t) t.textContent = r.trouvees;
    });
  }
  return { titre: '02 — Sourcing <span>· résultats de Sellbird</span>', render, live };
})();
