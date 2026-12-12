/* 08 — Stratégie commerciale : règles par convention collective, configurables (stockées comme paramètres, jamais en dur dans le code). */
GA.views.strategie = (function () {
  const { esc, $, $$, prio, idccChip } = GA.ui;
  const R = () => GA.repo;
  let section = '1486', onglet = 'axes', brouillon = null, modifie = false;
  const ONGLETS = [['axes', 'Axes de personnalisation'], ['arguments', 'Arguments'], ['problematiques', 'Problématiques ciblées'], ['questions', 'Questions de qualification'],
    ['instructions', 'Instructions de Claude'], ['prompt', 'Prompt'], ['modeles', 'Modèles d’e-mails'], ['sequence', 'Séquence']];

  function render(el) {
    if (!brouillon) brouillon = JSON.parse(JSON.stringify(R().getParametre('regles')));
    el.innerHTML = `<div class="page-h"><div><h1>Stratégie commerciale</h1><div class="sub">Ce que Claude applique pour qualifier, choisir un angle et rédiger. Modifiable sans toucher au code.</div></div>
      <span class="grow"></span><span class="dirty" id="s-dirty" ${modifie ? '' : 'hidden'}>Modifications non enregistrées</span>
      <button class="btn" id="s-cancel" ${modifie ? '' : 'disabled'}>Annuler</button><button class="btn primary" id="s-save" ${modifie ? '' : 'disabled'}>Enregistrer et appliquer</button></div>
      <div class="strat"><nav class="snav">
        <div class="side-sec" style="color:var(--mute);padding:6px 10px">Règles par convention</div>
        ${Object.keys(GA.IDCC).map(k => `<button data-s="${k}" class="${section === k ? 'on' : ''}">${idccChip(k)}<span>${k === '1486' ? 'Syntec-Cinov' : 'Propreté'}</span></button>`).join('')}
        <hr><div class="side-sec" style="color:var(--mute);padding:6px 10px">Réglages communs</div>
        <button data-s="qualif" class="${section === 'qualif' ? 'on' : ''}">Critères de qualification</button>
        <button data-s="scoring" class="${section === 'scoring' ? 'on' : ''}">Paramètres de scoring</button>
        <button data-s="sequences" class="${section === 'sequences' ? 'on' : ''}">Séquences d’e-mails</button>
      </nav><div id="s-b"></div></div>`;
    $$('[data-s]', el).forEach(b => b.onclick = () => { section = b.dataset.s; render(el); });
    $('#s-save', el).onclick = () => { R().setParametre('regles', JSON.parse(JSON.stringify(brouillon))); modifie = false; GA.ui.toast('Règles enregistrées — Claude les applique dès la prochaine rédaction', 'ok'); render(el); };
    $('#s-cancel', el).onclick = () => { brouillon = null; modifie = false; render(el); };
    const b = $('#s-b', el);
    if (GA.IDCC[section]) idccPage(b, el); else if (section === 'scoring') scoring(b); else if (section === 'qualif') qualif(b); else sequences(b);
  }
  const touche = el => { modifie = true; $('#s-dirty', el).hidden = false; $('#s-save', el).disabled = false; $('#s-cancel', el).disabled = false; };

  function idccPage(b, el) {
    const r = brouillon[section];
    const nb = R().listProspects().filter(p => p.idcc === section).length;
    b.innerHTML = `<div class="card"><div class="card-h">${idccChip(section)}<h2>${esc(GA.IDCC[section].label)}</h2><span class="grow"></span><span class="small muted">${nb} entreprises concernées · version 12 · modifiée il y a 3 j par Florian H.</span></div>
      <div style="padding:0 14px"><div class="tabs" id="s-tabs" style="margin-bottom:0">${ONGLETS.map(o => `<button data-tab="${o[0]}" class="${onglet === o[0] ? 'on' : ''}">${o[1]}</button>`).join('')}</div></div>
      <div id="s-c"></div></div>`;
    GA.ui.tabs($('#s-tabs', b), t => { onglet = t; contenu($('#s-c', b), r, el); });
    contenu($('#s-c', b), r, el);
  }

  function contenu(c, r, el) {
    if (onglet === 'axes') {
      c.innerHTML = `<div class="note" style="margin:12px 14px">Ces éléments sont des <b>axes de personnalisation à vérifier</b> selon la situation réelle de chaque entreprise. Claude les formule comme des questions, jamais comme des constats.</div>
        ${r.axes.map((a, i) => `<div class="axe"><div><input class="finput" style="font-weight:650;width:100%;margin-bottom:6px" data-axe-t="${i}" value="${esc(a.titre)}"><textarea class="finput" style="width:100%;height:54px;padding:6px 10px" data-axe-x="${i}">${esc(a.texte)}</textarea></div>
          <button class="icon-btn" data-axe-del="${i}" title="Supprimer">✕</button></div>`).join('')}
        <div style="padding:10px 14px"><button class="btn sm" id="axe-add">+ Ajouter un axe</button></div>`;
      $$('[data-axe-t]', c).forEach(x => x.oninput = () => { r.axes[+x.dataset.axeT].titre = x.value; touche(el); });
      $$('[data-axe-x]', c).forEach(x => x.oninput = () => { r.axes[+x.dataset.axeX].texte = x.value; touche(el); });
      $$('[data-axe-del]', c).forEach(x => x.onclick = () => { r.axes.splice(+x.dataset.axeDel, 1); touche(el); contenu(c, r, el); });
      $('#axe-add', c).onclick = () => { r.axes.push({ titre: 'Nouvel axe', texte: '' }); touche(el); contenu(c, r, el); };
    } else if (['arguments', 'problematiques', 'questions'].includes(onglet)) {
      const l = r[onglet];
      c.innerHTML = `<ul class="list edit-list">${l.map((x, i) => `<li><span class="xs muted mono">${i + 1}</span><input data-i="${i}" value="${esc(x)}"><button class="icon-btn" data-up="${i}" title="Monter" ${i ? '' : 'disabled'}>↑</button><button class="icon-btn" data-del="${i}" title="Supprimer">✕</button></li>`).join('')}</ul>
        <div style="padding:10px 14px"><button class="btn sm" id="l-add">+ Ajouter</button></div>`;
      $$('[data-i]', c).forEach(x => x.oninput = () => { l[+x.dataset.i] = x.value; touche(el); });
      $$('[data-del]', c).forEach(x => x.onclick = () => { l.splice(+x.dataset.del, 1); touche(el); contenu(c, r, el); });
      $$('[data-up]', c).forEach(x => x.onclick = () => { const i = +x.dataset.up; [l[i - 1], l[i]] = [l[i], l[i - 1]]; touche(el); contenu(c, r, el); });
      $('#l-add', c).onclick = () => { l.push(''); touche(el); contenu(c, r, el); const ins = $$('[data-i]', c); ins[ins.length - 1].focus(); };
    } else if (onglet === 'instructions') {
      c.innerHTML = `<div class="card-b"><label class="fld"><span>Instructions de rédaction pour Claude</span><textarea id="ins" style="min-height:140px">${esc(r.instructions)}</textarea></label>
        <div class="note">Règles communes, non modifiables ici : validation humaine obligatoire avant tout premier contact ; ne jamais inventer un fait ; citer la source d’un signal.</div></div>`;
      $('#ins', c).oninput = e => { r.instructions = e.target.value; touche(el); };
    } else if (onglet === 'prompt') {
      c.innerHTML = `<div class="card-b"><div class="row" style="margin-bottom:8px"><span class="small muted">Variables disponibles :</span>${['entreprise.nom', 'entreprise.effectif', 'contact.nom', 'contact.fonction', 'signal.principal', 'angle', 'utilisateur.signature'].map(v => `<span class="tag mono">{{${v}}}</span>`).join('')}</div>
        <textarea class="prompt" id="pr">${esc(r.prompt)}</textarea><div class="row" style="margin-top:8px"><button class="btn sm" id="pr-test">Tester sur une entreprise</button><span class="small muted">Simulation : aucun appel à Claude</span></div></div>`;
      $('#pr', c).oninput = e => { r.prompt = e.target.value; touche(el); };
      $('#pr-test', c).onclick = () => {
        const p = R().listProspects().find(x => x.idcc === section && x.angle), ct = GA.pipe.principal(p.id) || {};
        const rendu = r.prompt.replace(/\{\{([\w.]+)\}\}/g, (m, k) => ({ 'entreprise.nom': p.nom, 'entreprise.effectif': p.effectif, 'contact.nom': ct.nom, 'contact.prenom': (ct.nom || '').split(' ')[0], 'contact.fonction': ct.fonction, 'signal.principal': (p.analyse.signaux[0] || {}).texte, angle: p.angle, 'utilisateur.signature': 'Florian H. — NOWEL RH' })[k] || m);
        GA.ui.modal('Prompt résolu — ' + p.nom, `<pre class="prompt" style="white-space:pre-wrap;margin:0">${esc(rendu)}</pre>`, { wide: true });
      };
    } else if (onglet === 'modeles') {
      c.innerHTML = r.modeles.map((m, i) => `<div class="axe" style="grid-template-columns:1fr"><div class="row"><input class="finput b" data-mn="${i}" value="${esc(m.nom)}" style="flex:1"></div>
        <label class="fld" style="margin-top:6px"><span>Objet</span><input data-mo="${i}" value="${esc(m.objet)}"></label><label class="fld"><span>Corps</span><textarea data-mc="${i}">${esc(m.corps)}</textarea></label></div>`).join('')
        + `<div style="padding:10px 14px"><button class="btn sm" id="m-add">+ Nouveau modèle</button></div>`;
      $$('[data-mn]', c).forEach(x => x.oninput = () => { r.modeles[+x.dataset.mn].nom = x.value; touche(el); });
      $$('[data-mo]', c).forEach(x => x.oninput = () => { r.modeles[+x.dataset.mo].objet = x.value; touche(el); });
      $$('[data-mc]', c).forEach(x => x.oninput = () => { r.modeles[+x.dataset.mc].corps = x.value; touche(el); });
      $('#m-add', c).onclick = () => { r.modeles.push({ nom: 'Nouveau modèle', objet: '', corps: '' }); touche(el); contenu(c, r, el); };
    } else {
      c.innerHTML = `<div class="card-b"><div class="seq">${r.sequence.map((s, i) => `<div><b>J+${s.j}</b><input class="finput" style="width:100%;margin-top:4px" data-sq="${i}" value="${esc(s.etape)}"><input type="number" class="finput" style="width:70px;margin-top:4px" data-sj="${i}" value="${s.j}" title="Jour"></div>`).join('')}</div>
        <div class="row" style="margin-top:10px"><button class="btn sm" id="sq-add">+ Étape</button><span class="small muted">Chaque étape produit un brouillon soumis à validation. Une réponse arrête la séquence.</span></div></div>`;
      $$('[data-sq]', c).forEach(x => x.oninput = () => { r.sequence[+x.dataset.sq].etape = x.value; touche(el); });
      $$('[data-sj]', c).forEach(x => x.onchange = () => { r.sequence[+x.dataset.sj].j = +x.value; r.sequence.sort((a, d) => a.j - d.j); touche(el); contenu(c, r, el); });
      $('#sq-add', c).onclick = () => { const last = r.sequence[r.sequence.length - 1]; r.sequence.push({ j: (last ? last.j : 0) + 7, etape: 'Nouvelle étape' }); touche(el); contenu(c, r, el); };
    }
  }

  function scoring(b) {
    const w = R().getParametre('ponderations');
    const draw = () => {
      const top = R().listProspects().filter(GA.pipe.ouvert).sort((a, c) => GA.pipe.priorite(c) - GA.pipe.priorite(a)).slice(0, 8);
      $('#sc-prev', b).innerHTML = top.map((p, i) => `<li><span class="xs muted mono">${i + 1}</span>${prio(p)}<div class="grow"><b>${esc(p.nom)}</b></div>${idccChip(p.idcc)}<span class="mono small">${GA.pipe.priorite(p)}</span></li>`).join('');
      const tot = Object.values(w).reduce((a, c) => a + c, 0); $('#sc-tot', b).textContent = 'Total : ' + tot + ' %';
    };
    b.innerHTML = `<div class="grid g-2"><div class="card"><div class="card-h"><h2>Pondérations des dimensions</h2><span class="grow"></span><span class="small muted" id="sc-tot"></span></div><div class="card-b">
      ${GA.DIMENSIONS.map(d => `<div class="fld"><span>${esc(d.label)} — <b data-wv="${d.key}">${w[d.key]} %</b></span><input type="range" min="0" max="50" step="5" value="${w[d.key]}" data-w="${d.key}"></div>`).join('')}
      <div class="note">Les dimensions restent affichées séparément sur chaque fiche. Les pondérations servent seulement à ordonner les listes (priorité A / B / C).</div></div></div>
      <div class="card"><div class="card-h"><h2>Effet sur le classement</h2><span class="muted">en direct</span></div><ul class="list" id="sc-prev"></ul></div></div>`;
    $$('[data-w]', b).forEach(x => x.oninput = () => { w[x.dataset.w] = +x.value; $(`[data-wv="${x.dataset.w}"]`, b).textContent = x.value + ' %'; R().setParametre('ponderations', w); draw(); });
    draw();
  }
  function qualif(b) {
    const c = R().getParametre('criteres');
    b.innerHTML = `<div class="grid g-2"><div class="card"><div class="card-h"><h2>Une entreprise est « qualifiée » si…</h2></div><ul class="list">
      ${[`Effectif entre ${c.effectif_min} et ${c.effectif_max} salariés (SIRENE)`, 'IDCC ' + c.idcc.join(' ou ') + ' confirmée (pas une hypothèse)', 'Forme juridique : ' + c.formes.join(', '), 'Au moins un décideur identifié (dirigeant, RAF ou DRH)', 'Aucun critère d’exclusion']
        .map(x => `<li><span class="ic g">✓</span><span>${esc(x)}</span></li>`).join('')}</ul><div style="padding:10px 14px"><button class="btn sm" data-go="sourcing--ciblage">Modifier les critères de ciblage</button></div></div>
      <div class="card"><div class="card-h"><h2>Exclusions</h2></div><ul class="list">${c.exclusions.map(x => `<li><span class="ic r">✕</span><span>${esc(x)}</span></li>`).join('')}</ul></div></div>`;
    $$('[data-go]', b).forEach(x => x.onclick = () => GA.app.go(x.dataset.go));
  }
  function sequences(b) {
    b.innerHTML = Object.keys(GA.IDCC).map(k => `<div class="card" style="margin-bottom:14px"><div class="card-h">${idccChip(k)}<h2>Séquence ${esc(GA.IDCC[k].court)}</h2><span class="grow"></span><button class="btn sm" data-s2="${k}">Modifier</button></div>
      <div class="card-b"><div class="seq">${R().getParametre('regles')[k].sequence.map(s => `<div><b>J+${s.j}</b>${esc(s.etape)}</div>`).join('')}</div></div></div>`).join('');
    $$('[data-s2]', b).forEach(x => x.onclick = () => { section = x.dataset.s2; onglet = 'sequence'; GA.app.refresh(); });
  }
  return { titre: '08 — Stratégie commerciale <span>· règles par IDCC</span>', render };
})();
