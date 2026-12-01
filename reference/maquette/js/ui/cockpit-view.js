/* 01 — Cockpit commercial (reprend la structure de dashboard-view.js + briefing.js de GRAFFAGNINO). */
GA.views.cockpit = (function () {
  const { esc, fmtRel, fmtJour, fmtHeure, statutPill, idccChip, prio, acteur, echeance, scoreBars } = GA.ui;
  const R = () => GA.repo;
  const H24 = 60 * 24 * 60000;

  function chiffres() {
    const ps = R().listProspects(), em = R().lister('emails'), cv = R().lister('conversations'), cs = R().lister('contacts');
    const recent = ps.filter(p => Date.now() - new Date(p.decouverte_le) < H24);
    return {
      ps, recent, em, cv,
      base: ps.length, referentiel: 412 + R().lister('recherches').reduce((a, r) => a + (r.statut === 'en_cours' ? 0 : 0), 0),
      qualifiees: ps.filter(p => GA.pipe.statut(p.statut).ordre >= 2 && p.statut !== 'perdu').length,
      decideurs: cs.filter(c => c.pouvoir === 'decideur').length,
      aValider: em.filter(m => m.statut === 'a_valider').length,
      reponses: cv.length, nonTraitees: cv.filter(c => c.statut === 'a_traiter').length,
      rdv: ps.filter(p => ['rdv', 'proposition', 'negociation', 'client'].includes(p.statut)).length,
      prioritaires: ps.filter(p => GA.pipe.ouvert(p) && GA.pipe.classe(p) === 'A' && GA.pipe.statut(p.statut).ordre >= 2).length,
    };
  }
  const kpi = (k, v, d, go, hot) => `<div class="kpi ${hot ? 'hot' : ''}" data-go="${go}"><div class="k">${k}</div><div class="v">${v}</div><div class="d ${/^\+/.test(d) ? '' : 'n'}">${d}</div></div>`;

  function render(el) {
    const c = chiffres();
    const opp = c.ps.filter(p => GA.pipe.ouvert(p) && GA.pipe.statut(p.statut).ordre >= 2).sort((a, b) => GA.pipe.priorite(b) - GA.pipe.priorite(a)).slice(0, 7);
    const taches = R().lister('taches');
    const bloquees = taches.filter(t => t.statut === 'echec' || t.statut === 'intervention');
    const retard = c.ps.filter(p => GA.pipe.enRetard(p) || GA.pipe.aujourdHui(p));
    const echeances = c.ps.filter(p => p.paie && p.paie.echeance && GA.pipe.ouvert(p) && (new Date(p.paie.echeance) - Date.now()) < 120 * 86400000);
    const absent = R().db.journal.filter(j => Date.now() - new Date(j.date) < 13 * 3600000);
    const obj = R().getParametre('objectifs');

    el.innerHTML = `
    <div class="page-h hello">
      <div><h1>Bonjour ${esc(GA.app.user.nom.split(' ')[0])}</h1><div class="sub">${esc(fmtJour())} · Dernière connexion hier à 19h40 · vos agents ont travaillé <b>13 h</b> depuis</div></div>
      <span class="grow"></span>
      <button class="btn" data-go="sourcing">Lancer une recherche</button>
      <button class="btn accent" data-go="validation">Traiter la file de validation <kbd>${c.aValider}</kbd></button>
    </div>

    <div class="kpis" style="margin-bottom:14px">
      ${kpi('Entreprises dans la base', c.referentiel, c.base + ' dossiers CRM', 'sourcing')}
      ${kpi('Découvertes aujourd’hui', c.recent.length, '+' + c.recent.length + ' depuis hier', 'sourcing')}
      ${kpi('Entreprises qualifiées', c.qualifiees, '+3 cette semaine', 'prospects')}
      ${kpi('Décideurs identifiés', c.decideurs, '+4 cette semaine', 'prospects')}
      ${kpi('E-mails à valider', c.aValider, 'Validation obligatoire', 'validation', true)}
      ${kpi('Réponses reçues', c.reponses, c.nonTraitees + ' à traiter', 'conversations')}
      ${kpi('Rendez-vous obtenus', c.rdv, '+1 depuis hier', 'pipeline')}
      ${kpi('Opportunités prioritaires', c.prioritaires, 'Priorité A, dossiers ouverts', 'prospects')}
    </div>

    <div class="grid g-main" style="margin-bottom:14px">
      <div class="card brief">
        <div class="card-h"><span class="brief-ic">✳</span><h2>Briefing de Claude</h2><span class="muted">préparé à ${fmtHeure(new Date(Date.now() - 9 * 60000).toISOString())}</span><span class="grow"></span><span class="chip">Directeur commercial IA</span></div>
        <div style="padding:10px 14px 4px;font-size:13.5px">Belle nuit : <b>${c.recent.length} entreprises</b> découvertes, <b>2 réponses positives</b> et un rendez-vous confirmé chez <b>Clarté Services Propreté</b>. Votre temps est le plus utile sur la validation des e-mails (≈ 6 min) et sur Nexalis, qui attend des créneaux.</div>
        ${[
          ['Valider les ' + c.aValider + ' e-mails prêts', 'Dont la réponse à Nexalis Conseil, prospect chaud qui attend deux créneaux.', 'validation', 'Ouvrir la file'],
          ['Préparer le RDV Clarté Services Propreté (mardi 14h)', 'Reprise de 9 salariés sur un marché : questionnaire annexe 7 et temps partiels à apporter.', 'fiche-p08', 'Voir la fiche'],
          ['Répondre à Kerobase sur le périmètre du prix', 'Question précise = signal d’achat. Réponse proposée prête dans Conversations.', 'conversations', 'Voir la réponse'],
          ['Confirmer l’IDCC de Sphère Propreté Collectivités', 'Le NAF 81.29A n’est pas typique de la propreté : je ne rédige rien avant votre confirmation.', 'fiche-p14', 'Confirmer'],
          ['Relancer Lignes & Calculs avant qu’ils recrutent', 'Ils publient une offre « assistant(e) paie » : fenêtre courte, e-mail prêt.', 'validation', 'Voir l’e-mail'],
        ].map((r, i) => `<div class="reco"><span class="n">0${i + 1}</span><div><b>${esc(r[0])}</b><p>${esc(r[1])}</p></div><button class="btn sm" data-go="${r[2]}">${esc(r[3])}</button></div>`).join('')}
      </div>

      <div class="card">
        <div class="card-h"><h2>Actions requises</h2><span class="badge o">${c.aValider + c.nonTraitees + bloquees.length + retard.length}</span></div>
        <ul class="list">
          <li class="click" data-go="validation"><span class="ic o">✉</span><div class="grow"><b>${c.aValider} e-mails à valider</b><div class="small muted">Aucun premier contact ne part sans votre accord</div></div><span class="badge o">${c.aValider}</span></li>
          <li class="click" data-go="conversations"><span class="ic">↩</span><div class="grow"><b>${c.nonTraitees} réponses à traiter</b><div class="small muted">Réponses proposées par Claude, à valider</div></div><span class="badge b">${c.nonTraitees}</span></li>
          ${bloquees.map(t => `<li class="click" data-go="agents"><span class="ic r">!</span><div class="grow"><b>${esc(t.mission)}</b><div class="small muted">${esc(t.erreur || t.note || '')}</div></div>${acteur(t.agent)}</li>`).join('')}
          ${retard.slice(0, 3).map(p => `<li class="click" data-go="fiche-${p.id}"><span class="ic">◷</span><div class="grow"><b>${esc(p.nom)}</b><div class="small muted">${esc(p.prochaine_action)}</div></div><span class="small ${GA.pipe.enRetard(p) ? 'danger-t' : ''}">${esc(echeance(p.date_relance))}</span></li>`).join('')}
        </ul>
      </div>
    </div>

    <div class="card" style="margin-bottom:14px">
      <div class="card-h"><h2>Workflow de prospection</h2><span class="muted">volumes de la semaine à chaque étape · Sellbird → Claude → vous</span><span class="grow"></span>
        <span class="small"><b class="who s">■</b> Sellbird &nbsp; <b class="who c">■</b> Claude &nbsp; <b class="who h">■</b> Humain</span></div>
      <div class="flow">
        ${[
          ['Sourcing Sellbird', 86, 's', 'sourcing'], ['Enrichissement', 71, 's', 'sourcing'], ['Analyse et qualification', 38, 'c', 'prospects'],
          ['Identification des décideurs', 24, 's', 'prospects'], ['Signaux commerciaux', 19, 'c', 'prospects'], ['Scoring multidimensionnel', 38, 'c', 'prospects'],
          ['Angle d’approche', 14, 'c', 'validation'], ['E-mail personnalisé', 11, 'c', 'validation'], ['Validation humaine', c.aValider, 'h', 'validation'],
          ['Envoi et suivi', 9, 'h', 'conversations'], ['Relances préparées', 4, 'c', 'pipeline'], ['Conversion', 1, 'h', 'pipeline'],
        ].map(s => `<div class="step ${s[1] === c.aValider && s[2] === 'h' ? 'human' : ''}" data-go="${s[3]}"><div class="who ${s[2]}">${{ s: 'Sellbird', c: 'Claude', h: 'Humain' }[s[2]]}</div><div class="t">${esc(s[0])}</div><div class="v">${s[1]}</div></div>`).join('')}
      </div>
    </div>

    <div class="grid g-main" style="margin-bottom:14px">
      <div class="card">
        <div class="card-h"><h2>Meilleures opportunités</h2><span class="muted">classées selon vos pondérations de scoring</span><span class="grow"></span><button class="btn sm ghost" data-go="pipeline">Pipeline →</button></div>
        <div class="card-b flush"><table class="tbl">
          <thead><tr><th></th><th>Entreprise</th><th>IDCC</th><th class="hide-m">Dimensions</th><th>Étape</th><th class="hide-m">Prochaine action</th></tr></thead>
          <tbody>${opp.map(p => `<tr class="click" data-go="fiche-${p.id}"><td>${prio(p)}</td><td><div class="co"><b>${esc(p.nom)}</b><small>${esc(p.commune)} · ${p.effectif} sal.</small></div></td>
            <td>${idccChip(p.idcc)}</td><td class="hide-m">${scoreBars(p, true)}</td><td>${statutPill(p.statut)}</td>
            <td class="hide-m small">${esc(p.prochaine_action)}${p.date_relance ? ` <span class="muted">· ${esc(echeance(p.date_relance))}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>
      </div>

      <div class="card">
        <div class="card-h"><h2>Pendant votre absence</h2><span class="muted">depuis hier 19h40</span><span class="grow"></span><button class="btn sm ghost" data-go="agents">Journal complet →</button></div>
        <div class="absent">
          <div><b>23</b><span>entreprises trouvées</span></div><div><b>18</b><span>fiches enrichies</span></div>
          <div><b>11</b><span>analyses Claude</span></div><div><b>7</b><span>e-mails rédigés</span></div>
        </div>
        <ul class="tl" id="ck-tl">${tl(absent)}</ul>
      </div>
    </div>

    <div class="grid g-3">
      <div class="card">
        <div class="card-h"><h2>Découvertes du jour</h2><span class="grow"></span><button class="btn sm ghost" data-go="sourcing">Sourcing →</button></div>
        <ul class="list">${c.recent.map(p => `<li class="click" data-go="fiche-${p.id}"><div class="grow"><b>${esc(p.nom)}</b><div class="small muted">${esc(p.commune)} · ${p.effectif} sal. · ${esc(p.naf_libelle)}</div></div><div class="col" style="align-items:flex-end;gap:4px">${idccChip(p.idcc)}${GA.ui.enrich(p.enrichissement)}</div></li>`).join('')}</ul>
      </div>
      <div class="card">
        <div class="card-h"><h2>Objectifs et résultats</h2><span class="muted">${esc(obj.mois)}</span></div>
        <div class="card-b">
          ${[['Rendez-vous', obj.rdv], ['Propositions', obj.propositions], ['Nouveaux clients', obj.clients], ['E-mails validés', obj.valides]].map(g => `<div class="goal"><span>${g[0]}</span><span class="prog ${g[1][0] / g[1][1] >= .5 ? 'g' : ''}"><i style="width:${Math.min(100, g[1][0] / g[1][1] * 100)}%"></i></span><b class="num">${g[1][0]} / ${g[1][1]}</b></div>`).join('')}
          <div class="note" style="margin-top:8px">Taux de réponse aux premiers e-mails : <b>14 %</b> (Syntec 12 % · Propreté 17 %). Dernière avancée : <b>Vectis Ingénierie Bâtiment</b> devenu client.</div>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><h2>Alertes</h2></div>
        <ul class="list">
          ${echeances.map(p => `<li class="click" data-go="fiche-${p.id}"><span class="ic o">⏳</span><div class="grow"><b>Échéance contrat paie — ${esc(p.nom)}</b><div class="small muted">Fin d’engagement ${esc(echeance(p.paie.echeance))} : moment idéal pour proposer</div></div></li>`).join('')}
          <li class="click" data-go="agents"><span class="ic r">!</span><div class="grow"><b>Recherche « Propreté Normandie » interrompue</b><div class="small muted">Source SIRENE indisponible · reprise possible</div></div></li>
          <li class="click" data-go="fiche-p09"><span class="ic">↺</span><div class="grow"><b>Net&Brille : objection à traiter aujourd’hui</b><div class="small muted">Un prospect qui objecte reste un prospect</div></div></li>
        </ul>
      </div>
    </div>`;
    bind(el);
  }
  function tl(list) {
    return list.slice(0, 9).map(j => `<li><time>${fmtHeure(j.date)}</time><div>${acteur(j.agent)} <span>${esc(j.texte)}</span>${j.prospect_id ? ` <button class="link small" data-go="fiche-${j.prospect_id}">fiche</button>` : ''}</div></li>`).join('');
  }
  function bind(el) { GA.ui.$$('[data-go]', el).forEach(b => b.onclick = e => { e.stopPropagation(); GA.app.go(b.dataset.go); }); }
  function live(el) {
    const t = GA.ui.$('#ck-tl', el);
    if (t) { t.innerHTML = tl(R().db.journal.filter(j => Date.now() - new Date(j.date) < 13 * 3600000)); bind(t); }
  }
  return { titre: '01 — Cockpit <span>· vue d’ensemble</span>', render, live };
})();
