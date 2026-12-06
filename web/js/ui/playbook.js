/* NOWEL RH — Écran Playbook : versions par convention (IDCC) et rôle, comparaison de deux versions,
   activation réservée à l'administrateur (Florian) : la base le vérifie et journalise. */
window.GA = window.GA || {};

GA.playbook = (function () {
  const { $, esc, fmtDate, run, confirmBox } = GA.ui;
  const CHAMPS = [['axes', 'Axes'], ['arguments', 'Arguments'], ['problematiques', 'Problématiques'], ['questions', 'Questions'],
    ['instructions', 'Instructions'], ['sequence', 'Séquence']];
  let versions = [], idcc = null, a = null, b = null;

  const txt = v => (typeof v === 'string' ? v : JSON.stringify(v == null ? '' : v, null, 1)).replace(/^\[\]$|^""$/, '');

  // Pur (testable) : les champs qui diffèrent entre deux versions, avec leurs deux valeurs.
  function comparer(x, y) {
    return CHAMPS.filter(([k]) => txt(x[k]) !== txt(y[k])).map(([k, l]) => ({ champ: l, a: txt(x[k]), b: txt(y[k]) }));
  }

  const cle = v => `${v.idcc} · ${v.role_cible}`;

  function afficher() {
    const el = $('#view-playbook'), admin = GA.perm.isAdmin(GA.auth.current());
    if (!versions.length) {
      el.innerHTML = `<h1>Playbook</h1><section class="empty" id="p-vide"><h2>Aucune version de playbook</h2>
        <p>Le moteur propose une version par convention collective ; vous l’activez ici après relecture.</p><a class="btn primary" href="#comptes">Ouvrir les comptes</a></section>`;
      return;
    }
    const cles = [...new Set(versions.map(cle))];
    if (!cles.includes(idcc)) { idcc = cles[0]; a = b = null; }
    const liste = versions.filter(v => cle(v) === idcc);
    const va = liste.find(v => v.id === a), vb = liste.find(v => v.id === b);
    const diff = va && vb ? comparer(va, vb) : null;
    el.innerHTML = `<h1>Playbook</h1>
      <label class="fld">Convention · rôle <select id="p-cle">${cles.map(c => `<option${c === idcc ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <table class="tbl"><thead><tr><th>Version</th><th>État</th><th>Proposée par</th><th>Créée</th><th>Comparer</th><th></th></tr></thead><tbody>
      ${liste.map(v => `<tr><td>v${v.version}</td><td>${v.actif ? '<b>Active</b>' : 'Proposée'}</td><td>${esc(v.propose_par)}</td><td>${esc(fmtDate(v.created_at) || '')}</td>
        <td><label><input type="radio" name="pa" value="${esc(v.id)}"${v.id === a ? ' checked' : ''}> A</label> <label><input type="radio" name="pb" value="${esc(v.id)}"${v.id === b ? ' checked' : ''}> B</label></td>
        <td>${admin && !v.actif ? `<button class="btn" data-act="${esc(v.id)}">Activer v${v.version}</button> ` : ''}${v.version < liste[0].version ? `<button class="btn ghost" data-rest="${esc(v.id)}">Restaurer v${v.version}</button>` : ''}</td></tr>`).join('')}</tbody></table>
      <section class="card" id="p-diff" aria-live="polite">${!diff ? '<p class="muted">Choisissez deux versions (A et B) pour les comparer.</p>'
        : !diff.length ? '<p>Les deux versions sont identiques.</p>'
        : diff.map(d => `<h3>${esc(d.champ)}</h3><div class="p-cols"><pre>${esc(d.a || '—')}</pre><pre>${esc(d.b || '—')}</pre></div>`).join('')}</section>`;
    $('#p-cle').onchange = e => { idcc = e.target.value; a = b = null; afficher(); };
    el.querySelectorAll('[name=pa]').forEach(r => { r.onchange = () => { a = r.value; afficher(); }; });
    el.querySelectorAll('[name=pb]').forEach(r => { r.onchange = () => { b = r.value; afficher(); }; });
    el.querySelectorAll('[data-rest]').forEach(btn => { btn.onclick = () => restaurer(btn.dataset.rest); });
    el.querySelectorAll('[data-act]').forEach(btn => { btn.onclick = () => activer(btn.dataset.act); });
  }

  async function restaurer(id) {
    const v = versions.find(x => x.id === id);
    if (!await confirmBox(`Restaurer la version ${v.version} ?`, 'Une nouvelle version, copie de celle-ci, est créée. Elle ne change rien aux messages tant qu’un administrateur ne l’active pas.', 'Restaurer')) return;
    if (!await run(() => GA.repo.restaurerPlaybook(id), `Version ${v.version} restaurée en nouvelle version.`)) return;
    await demarrer();
  }

  async function activer(id) {
    const v = versions.find(x => x.id === id);
    if (!await confirmBox(`Activer la version ${v.version} ?`, `Elle remplace la version active de ${cle(v)} pour les prochains messages.`, 'Activer')) return;
    if (!await run(() => GA.repo.activerPlaybook(id), `Version ${v.version} activée.`)) return;
    await demarrer();
  }

  async function demarrer() { versions = (await run(() => GA.repo.playbooks())) || []; afficher(); }
  return { demarrer, comparer };
})();
