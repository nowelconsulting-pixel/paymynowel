/* 06 — Conversations : boîte de réception commerciale centralisée. Les réponses proposées par Claude restent soumises à validation. */
GA.views.conversations = (function () {
  const { esc, fmtRel, idccChip, statutPill, $, $$, acteur, label, nl2br } = GA.ui;
  const R = () => GA.repo;
  let filtre = 'a_traiter', courant = null;

  function render(el) {
    const all = R().lister('conversations').sort((a, b) => new Date(b.recu_le) - new Date(a.recu_le));
    const list = all.filter(c => filtre === 'tout' || (filtre === 'a_traiter' ? c.statut === 'a_traiter' : c.qualif === filtre));
    if (!courant || !list.find(c => c.id === courant)) courant = list[0] ? list[0].id : null;
    const relances = R().listProspects().filter(p => GA.pipe.ouvert(p) && GA.pipe.statut(p.statut).ordre >= 3 && R().lister('exchanges', { prospect_id: p.id }).some(x => x.type === 'email') && !R().lister('conversations', { prospect_id: p.id }).length);
    el.innerHTML = `<div class="page-h"><div><h1>Conversations</h1><div class="sub">Réponses reçues, résumées et qualifiées par Claude. Aucune réponse ne part sans vous.</div></div><span class="grow"></span>
      <div class="seg" id="c-f">${[['a_traiter', 'À traiter'], ['tout', 'Toutes'], ['interesse', 'Intéressés'], ['question', 'Questions'], ['objection', 'Objections'], ['pas_maintenant', 'Pas maintenant'], ['rdv', 'RDV']]
        .map(f => `<button data-f="${f[0]}" class="${filtre === f[0] ? 'on' : ''}">${f[1]}${f[0] === 'a_traiter' ? ' · ' + all.filter(c => c.statut === 'a_traiter').length : ''}</button>`).join('')}</div></div>
      <div class="inbox">
        <div class="inbox-list">${list.map(c => { const p = R().prospect(c.prospect_id), ct = R().lister('contacts').find(x => x.id === c.contact_id), q = GA.QUALIF_REPONSE[c.qualif];
          return `<div class="conv ${c.id === courant ? 'on' : ''} ${c.lu ? '' : 'unread'}" data-c="${c.id}"><div class="l1"><b>${esc(p.nom)}</b>${idccChip(p.idcc)}<time>${esc(fmtRel(c.recu_le))}</time></div>
            <div class="small">${esc(ct ? ct.nom : '')} · <span class="muted">${esc(c.sujet)}</span></div><div class="sum">${esc(c.resume)}</div>
            <div class="row">${GA.ui.pill(q.label, q.color)}${c.statut === 'a_traiter' ? '<span class="pill plain" style="--c:var(--orange-d)">Action requise</span>' : '<span class="xs muted">Traitée</span>'}</div></div>`; }).join('') || '<div class="empty">Aucune conversation dans ce filtre.</div>'}
          <div class="card-h" style="border-top:1px solid var(--line);margin-top:6px"><h2>Relances à préparer</h2><span class="badge">${relances.length}</span></div>
          <ul class="list">${relances.map(p => `<li class="click" data-go="fiche-${p.id}"><span class="ic">↻</span><div class="grow"><b>${esc(p.nom)}</b><div class="small muted">Sans réponse au premier e-mail · relance J+7 prévue par la séquence</div></div></li>`).join('') || '<li class="muted small">Aucune</li>'}</ul>
        </div>
        <div class="thread" id="c-t"></div>
      </div>`;
    $$('[data-f]', el).forEach(b => b.onclick = () => { filtre = b.dataset.f; courant = null; render(el); });
    $$('[data-c]', el).forEach(b => b.onclick = () => { courant = b.dataset.c; R().modifier('conversations', courant, { lu: true }); render(el); });
    $$('[data-go]', el).forEach(b => b.onclick = () => GA.app.go(b.dataset.go));
    fil($('#c-t', el), el);
  }

  function fil(t, el) {
    const c = R().lister('conversations').find(x => x.id === courant);
    if (!c) { t.innerHTML = '<div class="empty">Sélectionnez une conversation.</div>'; return; }
    const p = R().prospect(c.prospect_id), ct = R().lister('contacts').find(x => x.id === c.contact_id), q = GA.QUALIF_REPONSE[c.qualif];
    const brouillon = c.email_id ? R().lister('emails').find(m => m.id === c.email_id) : null;
    const hist = R().lister('exchanges', { prospect_id: p.id }).slice(0, 4);
    t.innerHTML = `<div class="thread-h"><div class="row wrap"><h2 style="font-size:16px">${esc(c.sujet)}</h2><span class="grow"></span>${statutPill(p.statut)}<button class="btn sm" data-go="fiche-${p.id}">Fiche ${esc(p.nom)}</button></div>
        <div class="small muted" style="margin-top:4px">${esc(ct ? ct.nom + ' · ' + ct.fonction : '')} · reçu ${esc(fmtRel(c.recu_le))}</div></div>
      <div class="thread-b">
        <div class="msg">${esc(c.message)}</div>
        <div class="ai-box"><h4>✳ Lecture de Claude</h4><div class="row wrap" style="margin-bottom:6px">${GA.ui.pill(q.label, q.color)}<span class="small"><span class="muted">Action recommandée :</span> <b>${esc(c.action)}</b></span></div><div>${esc(c.resume)}</div></div>
        ${c.statut === 'a_traiter' ? (brouillon && brouillon.statut === 'a_valider' ? `<div class="card"><div class="card-h"><h2>Réponse proposée par Claude</h2><span class="grow"></span><span class="small muted">dans la file de validation</span></div>
            <div class="card-b"><div class="small muted">Objet : <b>${esc(brouillon.objet)}</b></div><div style="white-space:pre-wrap;margin-top:6px;font-size:13px">${esc(brouillon.corps)}</div></div>
            <div class="val-actions"><button class="btn accent" data-go="validation--${brouillon.id}">Valider dans la file</button></div></div>`
          : c.proposee ? `<div class="card"><div class="card-h"><h2>Réponse proposée par Claude</h2><span class="grow"></span><span class="small muted">modifiable</span></div>
            <textarea class="mail-body" id="rep" style="min-height:200px;width:100%">${esc(c.proposee)}</textarea>
            <div class="val-actions"><button class="btn success" id="r-ok">✓ Valider et envoyer (simulé)</button><button class="btn" id="r-later">Préparer une relance</button><span class="grow"></span><span class="small muted">Validation humaine obligatoire</span></div></div>` : '') : '<div class="note">Conversation traitée.</div>'}
        <div class="row wrap">
          <button class="btn" id="r-rdv">Enregistrer un rendez-vous</button>
          <button class="btn" id="r-q">Requalifier</button>
          ${c.statut === 'a_traiter' ? '<button class="btn ghost" id="r-close">Marquer comme traitée</button>' : ''}
        </div>
        <div><h4 class="small muted" style="margin:6px 0">Historique des échanges</h4><ul class="tl" style="padding:0">${hist.map(x => `<li><time>${esc(GA.ui.fmtDate(x.date))}</time><div>${acteur(x.auteur)} ${esc(x.commentaire)}</div></li>`).join('') || '<li><span></span><div class="muted small">Aucun échange enregistré</div></li>'}</ul></div>
      </div>`;
    $$('[data-go]', t).forEach(b => b.onclick = () => GA.app.go(b.dataset.go));
    const ok = $('#r-ok', t); if (ok) ok.onclick = () => {
      R().modifier('conversations', c.id, { statut: 'clos', proposee: $('#rep', t).value });
      GA.svc.ajouterEchange(p, 'email', 'Réponse envoyée (rédigée par Claude, validée) — envoi simulé.');
      R().journaliser(p.id, GA.app.user.id, 'validation', 'Réponse à « ' + c.sujet + ' » validée.');
      GA.ui.toast('Réponse validée — envoi simulé', 'ok'); GA.app.chrome(); render(el);
    };
    const later = $('#r-later', t); if (later) later.onclick = () => { GA.svc.modifierChamp(p, { prochaine_action: 'Relancer suite à « ' + c.sujet + ' »', date_relance: GA.demo.D(3) }, 'Relance programmée.'); GA.ui.toast('Relance programmée dans 3 jours', 'ok'); };
    $('#r-rdv', t).onclick = () => {
      const m = GA.ui.modal('Rendez-vous', `<label class="fld"><span>Date et heure</span><input type="datetime-local" id="rd"></label><label class="fld"><span>Objet</span><input id="ro" value="Rendez-vous de découverte"></label>`, { foot: '<button class="btn" data-close>Annuler</button><button class="btn primary" id="ok">Enregistrer</button>' });
      $('#ok', m.el).onclick = () => {
        const d = $('#rd', m.el).value; if (!d) return GA.ui.toast('Choisissez une date', 'err');
        GA.svc.ajouterEchange(p, 'rdv', $('#ro', m.el).value + ' — ' + d.replace('T', ' à '));
        if (GA.pipe.statut(p.statut).ordre < 5) { const mq = GA.pipe.manques(p, 'rdv'); if (mq.length) GA.ui.toast('RDV noté. Étape inchangée : ' + mq[0], ''); else GA.svc.changerEtape(p, 'rdv'); }
        R().modifier('conversations', c.id, { statut: 'clos', qualif: 'rdv' }); m.close(); GA.ui.toast('Rendez-vous enregistré', 'ok'); GA.app.chrome(); render(el);
      };
    };
    $('#r-q', t).onclick = () => {
      const m = GA.ui.modal('Requalifier la réponse', `<select class="fsel" id="rq" style="width:100%">${Object.keys(GA.QUALIF_REPONSE).map(k => `<option value="${k}" ${k === c.qualif ? 'selected' : ''}>${GA.QUALIF_REPONSE[k].label}</option>`).join('')}</select><p class="small muted" style="margin-top:8px">Votre correction est transmise à Claude pour améliorer ses prochaines lectures.</p>`, { foot: '<button class="btn" data-close>Annuler</button><button class="btn primary" id="ok">Enregistrer</button>' });
      $('#ok', m.el).onclick = () => { R().modifier('conversations', c.id, { qualif: $('#rq', m.el).value }); m.close(); render(el); };
    };
    const cl = $('#r-close', t); if (cl) cl.onclick = () => { R().modifier('conversations', c.id, { statut: 'clos' }); GA.app.chrome(); render(el); };
  }
  return { titre: '06 — Conversations <span>· boîte commerciale</span>', render };
})();
