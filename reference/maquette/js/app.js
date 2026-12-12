/* Démarrage, routes (fragment d'URL, comme GRAFFAGNINO), menu latéral, palette de commandes. */
window.GA = window.GA || {};
GA.views = GA.views || {};

GA.app = (function () {
  const { $, $$, esc } = GA.ui;
  const MENU = [
    { r: 'cockpit', n: '01', l: 'Cockpit' },
    { r: 'sourcing', n: '02', l: 'Sourcing' },
    { r: 'prospects', n: '03', l: 'Prospects' },
    { r: 'pipeline', n: '04', l: 'Pipeline' },
    { r: 'validation', n: '05', l: 'Validation', cnt: () => GA.repo.lister('emails', { statut: 'a_valider' }).length, hot: true },
    { r: 'conversations', n: '06', l: 'Conversations', cnt: () => GA.repo.lister('conversations', { statut: 'a_traiter' }).length },
    { r: 'agents', n: '07', l: 'Agents IA', cnt: () => GA.repo.lister('taches').filter(t => t.statut === 'echec' || t.statut === 'intervention').length, warn: true },
    { r: 'strategie', n: '08', l: 'Stratégie commerciale' },
    { r: 'admin', n: '09', l: 'Administration' },
  ];
  let route = '', param = '', unsub = null;
  const app = { user: null, route: () => route };

  function chrome() {
    $('#nav').innerHTML = MENU.map(m => {
      const c = m.cnt ? m.cnt() : 0;
      return `<a href="#${m.r}" data-r="${m.r}" class="${route === m.r || (route === 'fiche' && m.r === 'prospects') ? 'on' : ''}"><span class="num">${m.n}</span><span class="lbl">${esc(m.l)}</span>${c ? `<span class="cnt ${m.hot || m.warn ? 'hot' : ''}">${c}</span>` : ''}</a>`;
    }).join('');
    const ags = GA.repo.lister('agents').filter(a => !a.parent);
    $('#side-agents').innerHTML = ags.map(a => `<div class="agent-mini" data-go="agents"><i class="st ${a.statut === 'pause' ? 'pause' : ''}"></i><span>${esc(a.nom)}</span><small>${GA.ui.fmtRel(a.derniere)}</small></div>`).join('');
    $$('#side-agents [data-go]').forEach(e => e.onclick = () => go('agents'));
    const actifs = GA.repo.lister('agents').filter(a => a.statut === 'actif').length;
    $('#live-t').textContent = actifs + ' agents actifs';
    const nv = GA.repo.lister('emails', { statut: 'a_valider' }).length;
    $('#top-valider').innerHTML = nv ? `Valider les e-mails <span class="badge" style="background:#fff;color:var(--orange-d)">${nv}</span>` : 'File de validation vide';
    $('#top-valider').disabled = !nv;
  }
  function go(r) { location.hash = '#' + r; }
  function render() {
    const h = (location.hash || '#cockpit').slice(1);
    const m = h.match(/^fiche-(.+)$/);
    route = m ? 'fiche' : h.split('--')[0];
    param = m ? m[1] : h.split('--')[1] || '';
    const v = GA.views[route] || GA.views.cockpit;
    if (!GA.views[route]) route = 'cockpit';
    if (unsub) { unsub(); unsub = null; }
    if (GA.views.validation && GA.views.validation.quitter) GA.views.validation.quitter();
    const el = $('#view');
    el.innerHTML = '';
    document.onkeydown = null; // chaque écran pose ses propres raccourcis
    v.render(el, param);
    $('#crumb').innerHTML = typeof v.titre === 'function' ? v.titre(param) : v.titre; // titres statiques internes (HTML de confiance)
    if (v.live) unsub = GA.agents.abonner(() => { v.live(el); chrome(); });
    else unsub = GA.agents.abonner(chrome);
    chrome();
    window.scrollTo(0, 0);
  }
  function refresh() { const y = window.scrollY; render(); window.scrollTo(0, y); }

  // Palette de commandes (Ctrl K) : navigation rapide entre écrans et fiches.
  function cmdk() {
    if ($('.cmdk')) return;
    const w = document.createElement('div');
    w.className = 'cmdk';
    w.innerHTML = '<div class="cmdk-box"><input placeholder="Entreprise, SIREN, écran…" aria-label="Rechercher"><div class="cmdk-res"></div></div>';
    document.body.appendChild(w);
    const inp = $('input', w), res = $('.cmdk-res', w);
    let items = [], sel = 0;
    const close = () => w.remove();
    function draw() {
      const norm = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const q = norm(inp.value.trim());
      const ecr = MENU.map(m => ({ t: m.n + ' · ' + m.l, s: 'Écran', go: m.r }));
      const ent = GA.repo.listProspects().map(p => ({ t: p.nom, s: p.commune + ' · ' + p.idcc + ' · ' + GA.pipe.statut(p.statut).court, go: 'fiche-' + p.id, k: norm(p.nom + ' ' + p.siren.replace(/ /g, '') + ' ' + p.commune) }));
      items = ecr.concat(ent).filter(i => !q || (i.k || norm(i.t)).includes(q)).slice(0, 12);
      sel = Math.min(sel, items.length - 1);
      res.innerHTML = items.map((i, n) => `<div class="${n === sel ? 'on' : ''}" data-n="${n}">${esc(i.t)}<small>${esc(i.s)}</small></div>`).join('') || '<div class="muted">Aucun résultat</div>';
      $$('[data-n]', res).forEach(d => d.onclick = () => { close(); go(items[+d.dataset.n].go); });
    }
    inp.oninput = () => { sel = 0; draw(); };
    inp.onkeydown = e => {
      if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter' && items[sel]) { close(); go(items[sel].go); }
      else if (e.key === 'Escape') close();
    };
    w.addEventListener('mousedown', e => { if (e.target === w) close(); });
    draw(); inp.focus();
  }

  function start() {
    app.user = GA.repo.lister('users')[0];
    $('#me').textContent = GA.ui.initials(app.user.nom); $('#me').title = app.user.nom;
    $('#open-cmdk').onclick = cmdk;
    $('#top-valider').onclick = () => go('validation');
    $('#live').onclick = () => go('agents');
    document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); cmdk(); } });
    window.addEventListener('hashchange', render);
    GA.agents.demarrer();
    render();
  }
  return Object.assign(app, { start, go, refresh, chrome });
})();

GA.app.start();
