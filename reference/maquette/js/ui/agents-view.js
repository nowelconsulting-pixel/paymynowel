/* 07 — Agents IA : supervision transparente (mécanisme repris de la file « etudes » + sourcing-view.js de GRAFFAGNINO). */
GA.views.agents = (function () {
  const { esc, fmtRel, fmtHeure, acteur, $, $$ } = GA.ui;
  const R = () => GA.repo;
  let filtre = '';
  const ST = { actif: 'Actif', pause: 'En pause', attente: 'En attente', en_cours: 'En cours', en_attente: 'En file', terminee: 'Terminée', echec: 'Échec', intervention: 'Intervention requise' };
  const st = k => `<span class="st-pill st-${k}">${ST[k] || k}</span>`;

  function archi() {
    return `<div class="archi" style="margin-bottom:14px">
      <div class="arc claude"><b>✳ CLAUDE — Directeur commercial IA</b><small>Pilote, décide, coordonne et contrôle les agents.</small></div><span class="arr">→</span>
      <div class="arc sell"><b>◎ SELLBIRD</b><small>Sourcing, recherche, exploration et détection de prospects.</small></div>
      <div class="arc pair"><b>◇ AGENTS IA</b><small>Analyse, qualification, enrichissement et personnalisation.</small></div><span class="arr">→</span>
      <div class="arc crm"><b>▤ CRM MODÈLE GRAFFAGNINO</b><small>Données, pipeline, fiches, contacts, historique.</small></div><span class="arr">→</span>
      <div class="arc"><b>▭ COCKPIT NOWEL RH</b><small>Supervision, validation et pilotage commercial.</small></div>
    </div>`;
  }
  function carte(a) {
    const subs = R().lister('agents').filter(x => x.parent === a.id);
    return `<div class="card agent-card ${a.id}">
      <span class="big">${a.id === 'claude' ? '✳' : '◎'}</span>
      <div class="grow">
        <div class="row"><h2>${esc(a.nom)}</h2><span class="muted">${esc(a.titre)}</span><span class="grow"></span>${st(a.statut)}
          <button class="btn sm" data-toggle="${a.id}">${a.statut === 'pause' ? '▶ Reprendre' : '❚❚ Pause'}</button></div>
        <div class="small muted" style="margin-top:2px">${esc(a.mission)}</div>
        <div class="stats">
          <div><b>${a.traitees}</b><span>tâches (24 h)</span></div>
          <div><b>${fmtRel(a.derniere)}</b><span>dernière activité</span></div>
          <div><b style="color:${a.erreurs ? 'var(--red)' : 'var(--green-d)'}">${a.erreurs}</b><span>erreurs</span></div>
        </div>
        <div class="small" style="margin-top:8px"><span class="muted">Résultats :</span> ${esc(a.resultats)}</div>
        <div class="small"><span class="muted">Prochaine action :</span> <b>${esc(a.prochaine)}</b></div>
        ${subs.length ? `<div class="row wrap" style="margin-top:10px">${subs.map(s => `<span class="chip">${acteur(s.id)} ${st(s.statut)}</span>`).join('')}</div>` : ''}
      </div></div>`;
  }
  function lienObjet(t) {
    if (t.prospect_id) { const p = R().prospect(t.prospect_id); return p ? `<button class="link" data-go="fiche-${p.id}">${esc(p.nom)}</button>` : ''; }
    if (t.recherche_id) return `<button class="link" data-go="sourcing--recherches">Recherche</button>`;
    return '';
  }

  function render(el) {
    const ags = R().lister('agents');
    const taches = R().lister('taches');
    const interv = taches.filter(t => t.statut === 'echec' || t.statut === 'intervention');
    el.innerHTML = `
      <div class="page-h"><div><h1>Votre équipe IA</h1><div class="sub">Chaque résultat est tracé et relié à son entreprise d’origine. Les agents ne contactent personne sans votre validation.</div></div></div>
      ${archi()}
      <div class="agents" style="margin-bottom:14px">${carte(ags.find(a => a.id === 'claude'))}${carte(ags.find(a => a.id === 'sellbird'))}</div>

      ${interv.length ? `<div class="card" style="margin-bottom:14px;border-color:#f1c7bf"><div class="card-h"><span class="ic r">!</span><h2>Interventions nécessaires</h2><span class="badge r">${interv.length}</span></div>
        <ul class="list">${interv.map(t => `<li><div class="grow"><b>${esc(t.mission)}</b> ${lienObjet(t)}<div class="small muted">${esc(t.erreur || t.note)}</div></div>${acteur(t.agent)}
          ${t.statut === 'echec' ? `<button class="btn sm" data-retry="${t.id}">Relancer</button>` : ''}
          ${t.prospect_id ? `<button class="btn sm primary" data-go="fiche-${t.prospect_id}">Vérifier la fiche</button>` : ''}</li>`).join('')}</ul></div>` : ''}

      <div class="card" style="margin-bottom:14px">
        <div class="card-h"><h2>Tous les agents</h2></div>
        <div class="card-b flush" style="overflow:auto"><table class="tbl">
          <thead><tr><th>Agent</th><th>Mission</th><th>Statut</th><th>Dernière activité</th><th class="num">Tâches traitées</th><th>Résultats obtenus</th><th>Prochaine action</th><th class="num">Erreurs</th></tr></thead>
          <tbody id="ag-rows">${lignes(ags)}</tbody></table></div>
      </div>

      <div class="grid g-2">
        <div class="card">
          <div class="card-h"><h2>Tâches en cours et file d’attente</h2><span class="muted" id="tq-n"></span></div>
          <div class="card-b flush"><table class="tbl"><thead><tr><th>Agent</th><th>Tâche</th><th>Progression</th><th>Statut</th></tr></thead><tbody id="tq"></tbody></table></div>
        </div>
        <div class="card">
          <div class="card-h"><h2>Journal des opérations</h2><span class="grow"></span>
            <select class="fsel" id="jf"><option value="">Tous les agents</option>${ags.map(a => `<option value="${a.id}" ${filtre === a.id ? 'selected' : ''}>${esc(a.nom)}</option>`).join('')}</select></div>
          <div class="log"><ul class="tl" id="jl"></ul></div>
        </div>
      </div>
      <div class="card" style="margin-top:14px"><div class="card-h"><h2>Historique des exécutions</h2><span class="muted">recherches Sellbird</span></div>
        <div class="card-b flush"><table class="tbl"><thead><tr><th>Recherche</th><th>Lancée</th><th>Statut</th><th class="num">Trouvées</th><th class="num">Nouvelles</th><th></th></tr></thead>
        <tbody>${R().lister('recherches').map(r => `<tr><td><b>${esc(r.nom)}</b></td><td>${fmtRel(r.lancee_le)}</td><td>${st(r.statut)}</td><td class="num">${r.trouvees}</td><td class="num">${r.nouvelles}</td>
          <td>${r.erreur ? `<span class="small danger-t">${esc(r.erreur)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
    $('#jf', el).onchange = e => { filtre = e.target.value; live(el); };
    $$('[data-toggle]', el).forEach(b => b.onclick = () => { GA.agents.basculer(b.dataset.toggle); GA.app.refresh(); });
    $$('[data-retry]', el).forEach(b => b.onclick = () => { GA.agents.relancer(b.dataset.retry); GA.ui.toast('Tâche remise en file (simulation)', 'ok'); GA.app.refresh(); });
    bindGo(el);
    live(el);
  }
  function lignes(ags) {
    return ags.map(a => `<tr><td>${a.parent ? '<span class="muted" style="margin-right:4px">└</span>' : ''}${acteur(a.id)}</td><td class="small">${esc(a.mission)}</td><td>${st(a.statut)}</td>
      <td class="nowrap">${fmtRel(a.derniere)}</td><td class="num">${a.traitees}</td><td class="small">${esc(a.resultats)}</td><td class="small">${esc(a.prochaine)}</td>
      <td class="num" style="color:${a.erreurs ? 'var(--red)' : ''}">${a.erreurs}</td></tr>`).join('');
  }
  function bindGo(root) { $$('[data-go]', root).forEach(b => b.onclick = () => GA.app.go(b.dataset.go)); }
  function live(el) {
    const taches = R().lister('taches').filter(t => t.statut !== 'terminee' || (t.fin && Date.now() - new Date(t.fin) < 3600000));
    const ord = { intervention: 0, echec: 1, en_cours: 2, en_attente: 3, terminee: 4 };
    taches.sort((a, b) => ord[a.statut] - ord[b.statut]);
    const tq = $('#tq', el); if (!tq) return;
    tq.innerHTML = taches.map(t => `<tr><td>${acteur(t.agent)}</td><td><div class="co"><b class="small">${esc(t.mission)}</b><small>${lienObjet(t)}</small></div></td>
      <td><div class="row"><span class="prog ${t.statut === 'terminee' ? 'g' : t.statut === 'echec' ? 'r' : t.statut === 'intervention' ? 'o' : ''}" style="width:90px"><i style="width:${t.progression}%"></i></span><span class="xs muted">${t.progression} %</span></div></td>
      <td>${st(t.statut)}</td></tr>`).join('');
    $('#tq-n', el).textContent = taches.filter(t => t.statut === 'en_cours').length + ' en cours · ' + taches.filter(t => t.statut === 'en_attente').length + ' en file';
    const j = R().db.journal.filter(x => !filtre || x.agent === filtre).slice(0, 60);
    $('#jl', el).innerHTML = j.map(x => `<li><time>${fmtHeure(x.date)}</time><span>${acteur(x.agent)}</span><div>${esc(x.texte)} ${lienObjet(x)}</div></li>`).join('');
    $('#ag-rows', el).innerHTML = lignes(R().lister('agents'));
    bindGo(tq); bindGo($('#jl', el));
  }
  return { titre: '07 — Agents IA <span>· supervision</span>', render, live };
})();
