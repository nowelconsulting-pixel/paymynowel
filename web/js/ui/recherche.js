/* NOWEL RH — Recherche globale (Ctrl K) : écrans et comptes, au clavier (↑ ↓ Entrée, Échap). */
window.GA = window.GA || {};

GA.recherche = (function () {
  const { $, esc, modal, run } = GA.ui;
  const ECRANS = [['Maintenant', '#maintenant'], ['Validation', '#validation'], ['Comptes', '#comptes'], ['Transmission', '#transmission'],
    ['File LinkedIn', '#linkedin'], ['Playbook', '#playbook'], ['Agents', '#agents'], ['Budget', '#budget']];
  let ouverte = false, minuteur = null;

  // Pur (testable) : écrans dont le nom contient le texte (sans accents ni casse), puis comptes.
  const plat = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function resultats(texte, comptes) {
    const t = plat(texte).trim();
    const ecrans = ECRANS.filter(([n]) => !t || plat(n).includes(t)).map(([n, h]) => ({ libelle: n, href: h, type: 'Écran' }));
    return ecrans.concat((comptes || []).map(c => ({ libelle: c.name, href: '#compte/' + c.id, type: c.siren ? 'Compte · ' + c.siren : 'Compte' })));
  }

  function ouvrir() {
    if (ouverte || !GA.auth.current()) return;
    ouverte = true;
    const m = modal('Rechercher', `<label class="fld">Écran, compte ou SIREN <input id="r-q" type="search" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="r-liste"></label>
      <ul id="r-liste" role="listbox" class="t-liste"></ul>`);
    const fermer = m.close;
    m.close = () => { ouverte = false; fermer(); };
    m.el.addEventListener('click', e => { if (e.target.closest('[data-close]') || e.target === m.el) ouverte = false; });
    document.addEventListener('keydown', function onKey(e) { if (e.key === 'Escape') { ouverte = false; document.removeEventListener('keydown', onKey); } });
    let liste = [], i = 0;
    const q = m.el.querySelector('#r-q'), ul = m.el.querySelector('#r-liste');
    const dessiner = () => {
      ul.innerHTML = liste.length ? liste.map((r, k) => `<li role="option" aria-selected="${k === i}"><a class="btn${k === i ? ' primary' : ''}" href="${esc(r.href)}">${esc(r.libelle)} <small>${esc(r.type)}</small></a></li>`).join('')
        : '<li class="muted">Rien trouvé. Essayez un autre nom ou un SIREN (9 chiffres).</li>';
      ul.querySelectorAll('a').forEach(a => a.addEventListener('click', () => { ouverte = false; m.close(); }));
    };
    const chercher = async () => {
      const texte = q.value;
      const comptes = texte.trim().length >= 2 ? await run(() => GA.repo.chercherComptes(texte)) : [];
      if (q.value !== texte) return;                       // une frappe plus récente a pris le relais
      liste = resultats(texte, (comptes || []).slice(0, 8)); i = 0; dessiner();
    };
    q.addEventListener('input', () => { clearTimeout(minuteur); minuteur = setTimeout(chercher, 200); });
    q.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + liste.length) % (liste.length || 1); dessiner(); }
      else if (e.key === 'Enter' && liste[i]) { e.preventDefault(); location.hash = liste[i].href; ouverte = false; m.close(); }
    });
    liste = resultats('', []); dessiner();
  }

  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ouvrir(); } });
  return { ouvrir, resultats };
})();
