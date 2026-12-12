/* NOWEL RH — Écran Transmission : les rendez-vous transmis au closer qui attendent leur résultat,
   le dossier d'une page (préparé par le moteur la veille) et le résultat en un geste
   (bon, moyen, mauvais ; touches 1, 2, 3). */
window.GA = window.GA || {};

GA.transmission = (function () {
  const { $, esc, run, fmtDateTime } = GA.ui;
  const RESULTATS = [['bon', 'Bon'], ['moyen', 'Moyen'], ['mauvais', 'Mauvais']];
  let liste = [];
  let choisi = null;

  // Pur (testable) : le dossier Markdown du moteur (dossier.en_texte) en HTML échappé.
  function dossierHtml(texte) {
    const lignes = String(texte || '').split('\n');
    let html = '', ul = false;
    const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    for (const l of lignes) {
      const li = l.startsWith('- ');
      if (ul && !li) { html += '</ul>'; ul = false; }
      if (li) { if (!ul) { html += '<ul>'; ul = true; } html += `<li>${inline(l.slice(2))}</li>`; }
      else if (l.startsWith('## ')) html += `<h3>${inline(l.slice(3))}</h3>`;
      else if (l.startsWith('# ')) html += `<h2 tabindex="-1" id="t-titre">${inline(l.slice(2))}</h2>`;
      else if (l.trim()) html += `<p>${inline(l)}</p>`;
    }
    return html + (ul ? '</ul>' : '');
  }

  function nom(r) { const p = r.personne || {}; return `${p.first_name || ''} ${p.last_name || ''}`.trim(); }

  function vide() {
    return `<section class="empty" aria-labelledby="t-vide"><h2 id="t-vide">Aucun rendez-vous à transmettre</h2>
      <p>Les rendez-vous obtenus apparaissent ici avec leur dossier, préparé la veille, pour noter leur résultat en un geste.</p>
      <a class="btn primary" id="t-comptes" href="#comptes">Ouvrir les comptes</a></section>`;
  }

  function dossier(r) {
    const texte = r.dossier_transmission && r.dossier_transmission.texte;
    return `<article class="card" aria-labelledby="t-titre">
      ${texte ? dossierHtml(texte) : `<h2 tabindex="-1" id="t-titre">${esc(nom(r))} · ${esc((r.personne || {}).company || '')}</h2>
        <p>Rendez-vous le ${esc(fmtDateTime(r.starts_at))}. <b>Objectif</b> : ${esc(r.objectif || '—')}</p>
        <p class="muted">Le dossier sera prêt la veille du rendez-vous.</p>`}
      <h3>Résultat du rendez-vous</h3>
      <label class="fld">Note (facultative) <input id="t-note" type="text" maxlength="500"></label>
      <div class="t-resultat" role="group" aria-label="Résultat">
        ${RESULTATS.map(([v, l], i) => `<button class="btn${i === 0 ? ' primary' : ''}" data-r="${v}" aria-keyshortcuts="${i + 1}">${l} <small>(${i + 1})</small></button>`).join(' ')}
      </div></article>`;
  }

  function afficher() {
    const el = $('#view-transmission');
    if (!liste.length) { el.innerHTML = vide(); return; }
    if (!liste.some(r => r.id === choisi)) choisi = liste[0].id;
    const r = liste.find(x => x.id === choisi);
    el.innerHTML = `<h1>Transmission</h1><div class="transmission">
      <nav aria-label="Rendez-vous"><ul class="t-liste">${liste.map(x => `<li><button class="btn${x.id === choisi ? ' on' : ''}" data-id="${esc(x.id)}" aria-current="${x.id === choisi}">
        ${esc(fmtDateTime(x.starts_at))} · ${esc(nom(x))}<br><small>${esc((x.personne || {}).company || '')}</small></button></li>`).join('')}</ul></nav>
      ${dossier(r)}</div>`;
    el.querySelectorAll('[data-id]').forEach(b => { b.onclick = () => { choisi = b.dataset.id; afficher(); $('#t-titre').focus(); }; });
    el.querySelectorAll('[data-r]').forEach(b => { b.onclick = () => noter(b.dataset.r); });
  }

  async function noter(resultat) {
    const note = ($('#t-note') || {}).value || '';
    if (!await run(() => GA.repo.enregistrerResultat(choisi, resultat, note), 'Résultat enregistré.')) return;
    liste = liste.filter(r => r.id !== choisi);
    choisi = null;
    afficher();
    ($('#t-titre') || $('#t-comptes')).focus();
  }

  // Touches 1, 2, 3 : le résultat, hors saisie.
  function clavier(e) {
    if ($('#view-transmission').hidden || !choisi || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '')) return;
    const r = RESULTATS[Number(e.key) - 1];
    if (r) { e.preventDefault(); noter(r[0]); }
  }

  async function demarrer() {
    const rdv = await run(() => GA.repo.rendezVousATransmettre());
    liste = rdv || [];
    afficher();
    document.removeEventListener('keydown', clavier);
    document.addEventListener('keydown', clavier);
  }

  return { demarrer, dossierHtml };
})();
