/* NOWEL RH — Écran Agents : dernières exécutions du moteur, erreurs, dernière exécution réussie et
   pause globale des envois (administrateur seulement ; la base vérifie le rôle et journalise). */
window.GA = window.GA || {};

GA.agents = (function () {
  const { $, esc, fmtDateTime, run, modal } = GA.ui;
  const ETAT = { completed: 'Réussie', failed: 'En erreur', running: 'En cours', stale: 'Interrompue' };
  let exec = [], pause = '', dernierOkIso = null;

  // Pur (testable) : la dernière exécution réussie et les erreurs, de la plus récente à la plus ancienne.
  function resume(liste) {
    return { dernierOk: (liste || []).find(e => e.status === 'completed') || null, erreurs: (liste || []).filter(e => e.status === 'failed') };
  }

  function bandeauPause(admin) {
    if (pause) return `<section class="card warn" role="status" id="a-pause"><h2>Les envois sont en pause</h2><p>${esc(pause)}</p>
      ${admin ? '<button class="btn primary" id="a-reprendre">Reprendre les envois</button>' : '<p class="muted">Un administrateur peut les reprendre.</p>'}</section>`;
    return `<section class="card" id="a-pause"><h2>Les envois sont actifs</h2><p>Chaque message part seulement après votre accord.</p>
      ${admin ? '<button class="btn" id="a-pauser">Mettre tous les envois en pause</button>' : ''}</section>`;
  }

  function ligne(e) {
    return `<tr><td>${esc(e.agent || e.stage)}</td><td>${esc(ETAT[e.status] || e.status)}</td><td>${esc(fmtDateTime(e.started_at) || '')}</td>
      <td>${Number(e.records) || 0}</td><td>${esc(e.error || '')}</td></tr>`;
  }

  function afficher() {
    const admin = GA.perm.isAdmin(GA.auth.current());
    const { erreurs } = resume(exec);
    $('#view-agents').innerHTML = `<h1>Agents</h1>
      <p class="small" id="a-ok">${dernierOkIso ? 'Dernière exécution réussie : ' + esc(fmtDateTime(dernierOkIso.endsWith('Z') ? dernierOkIso : dernierOkIso + 'Z') || dernierOkIso) : 'Aucune exécution réussie enregistrée.'}</p>
      ${bandeauPause(admin)}
      <section class="card" id="a-erreurs"><h2>Erreurs récentes</h2>${erreurs.length
        ? '<ul>' + erreurs.slice(0, 5).map(e => `<li><b>${esc(e.agent || e.stage)}</b> · ${esc(fmtDateTime(e.started_at) || '')} · ${esc(e.error || 'sans détail')}</li>`).join('') + '</ul>'
        : '<p>Aucune erreur sur les dernières exécutions.</p>'}</section>
      ${exec.length ? `<section class="card"><h2>Dernières exécutions</h2><table class="tbl"><thead><tr><th>Agent</th><th>État</th><th>Début</th><th>Éléments</th><th>Message</th></tr></thead><tbody>${exec.map(ligne).join('')}</tbody></table></section>`
        : `<section class="empty" id="a-vide"><h2>Aucune exécution pour l’instant</h2><p>Le moteur n’a pas encore tourné. Ses exécutions s’afficheront ici.</p><a class="btn primary" href="#maintenant">Retour à Maintenant</a></section>`}`;
    const p = $('#a-pauser'), r = $('#a-reprendre');
    if (p) p.onclick = demanderMotif;
    if (r) r.onclick = () => changer(false, '');
  }

  function demanderMotif() {
    const m = modal('Mettre les envois en pause', `<label class="fld">Motif (journalisé) <input id="a-motif" type="text" maxlength="200"></label>
      <div class="actions"><button class="btn primary" id="a-confirmer">Mettre en pause</button><button class="btn" data-close>Annuler</button></div>`);
    const avant = document.activeElement; m.el.querySelector('#a-motif').focus();
    m.el.addEventListener('click', e => { if (e.target.closest('[data-close]') && avant) avant.focus(); });
    const ok = async () => { const motif = m.el.querySelector('#a-motif').value; m.close(); await changer(true, motif); };
    m.el.querySelector('#a-confirmer').onclick = ok;
    m.el.querySelector('#a-motif').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } };
  }

  async function changer(etat, motif) {
    if (!await run(() => GA.repo.definirPauseEnvois(etat, motif), etat ? 'Envois en pause.' : 'Envois repris.')) return;
    await recharger(); const b = $('#a-reprendre') || $('#a-pauser'); if (b) b.focus();
  }

  async function recharger() {
    const [e, p, d] = await Promise.all([run(() => GA.repo.executionsRecentes()), run(() => GA.repo.pauseEnvois()), run(() => GA.repo.derniereExecution())]);
    if (e === undefined && p === undefined) return false;
    exec = e || []; pause = p || ''; dernierOkIso = d || null; afficher(); return true;
  }

  const demarrer = () => recharger();
  return { demarrer, resume };
})();
