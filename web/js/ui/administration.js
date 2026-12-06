/* NOWEL RH — Écran Administration (administrateur) : utilisateurs, boîtes d'envoi, oppositions, réglages.
   Les droits sont ceux de la base (RLS) : un autre rôle ne voit pas l'onglet et ne pourrait rien écrire. */
window.GA = window.GA || {};

GA.administration = (function () {
  const { $, esc, fmtDate, run, confirmBox } = GA.ui;
  const ROLES = [['admin', 'Administrateur'], ['user', 'Utilisateur'], ['lecture', 'Lecture seule']];
  let d = { users: [], boites: [], oppositions: [], pied: '' };

  // Pur (testable) : une opposition valide est une adresse (a@b.c) ou un domaine (b.c).
  function oppositionValide(kind, valeur) {
    const v = String(valeur || '').trim().toLowerCase();
    return kind === 'address' ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) : /^[^@\s/]+\.[^@\s/]+$/.test(v);
  }

  function afficher() {
    const ouverts = [...document.querySelectorAll('#view-administration details')].map(x => x.open);   // les sections restent ouvertes après un changement
    $('#view-administration').innerHTML = `<h1>Administration</h1>
      <details class="card" open><summary><h2 style="display:inline">Utilisateurs</h2></summary><table class="tbl"><thead><tr><th>Nom</th><th>Rôle</th><th>Actif</th></tr></thead><tbody>
        ${d.users.map(u => `<tr><td>${esc(u.nom)}<br><small>${esc(u.email)}</small></td>
          <td><select data-u="${esc(u.id)}" data-k="role" aria-label="Rôle de ${esc(u.nom)}">${ROLES.map(([v, l]) => `<option value="${v}"${u.role === v ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
          <td><input type="checkbox" data-u="${esc(u.id)}" data-k="actif"${u.actif ? ' checked' : ''} aria-label="Actif : ${esc(u.nom)}"></td></tr>`).join('')}</tbody></table>
        <p class="small">Pour ajouter quelqu’un : Supabase, Authentication, Add user. Le dernier administrateur ne peut pas être retiré.</p></details>
      <details class="card"><summary><h2 style="display:inline">Boîtes d’envoi</h2></summary>${d.boites.length ? `<table class="tbl"><thead><tr><th>Adresse</th><th>État</th><th>Plafond par jour</th><th>Pause (motif)</th></tr></thead><tbody>
        ${d.boites.map(b => `<tr><td>${esc(b.address)}<br><small>${esc(b.provider)}${b.warmup_started_at ? ' · préchauffage depuis le ' + esc(fmtDate(b.warmup_started_at)) : ''}</small></td><td>${esc(b.state)}${b.paused_reason ? ' · en pause' : ''}</td>
          <td><input type="number" min="0" data-b="${esc(b.id)}" data-k="cap_override" value="${b.cap_override == null ? '' : b.cap_override}" placeholder="auto" aria-label="Plafond de ${esc(b.address)}"></td>
          <td><input type="text" maxlength="200" data-b="${esc(b.id)}" data-k="paused_reason" value="${esc(b.paused_reason)}" placeholder="vide = envoie" aria-label="Motif de pause de ${esc(b.address)}"></td></tr>`).join('')}</tbody></table>`
        : '<p class="muted">Aucune boîte d’envoi connectée. Elle s’ajoute avec la commande de connexion du moteur (docs/phases/mise-en-service.md).</p>'}</details>
      <details class="card"><summary><h2 style="display:inline">Oppositions</h2></summary>
        <form id="ad-opp" class="actions"><label class="fld">Type <select id="ad-kind"><option value="address">Adresse</option><option value="domain">Domaine</option></select></label>
          <label class="fld">Valeur <input id="ad-val" type="text" required></label><button class="btn primary">Ajouter l’opposition</button></form>
        ${d.oppositions.length ? '<p><button class="btn" id="ad-export">Exporter les oppositions en Excel</button></p>' : ''}
        ${d.oppositions.length ? `<ul>${d.oppositions.map(o => `<li>${esc(o.value)} <small>(${o.kind === 'domain' ? 'domaine' : 'adresse'} · ${esc(o.reason)} · ${esc(fmtDate(o.created_at) || '')})</small>
          <button class="btn ghost" data-retirer="${esc(o.id)}" aria-label="Retirer l’opposition ${esc(o.value)}">Retirer</button></li>`).join('')}</ul>` : '<p class="muted">Aucune opposition enregistrée.</p>'}</details>
      <details class="card"><summary><h2 style="display:inline">Réglages</h2></summary>
        <label class="fld">Mention d’information ajoutée sous chaque message (pied de message)<textarea id="ad-pied" rows="4" maxlength="1000">${esc(d.pied)}</textarea></label>
        <button class="btn primary" id="ad-pied-ok">Enregistrer la mention</button>
        <p class="small">Le budget se règle dans l’écran Budget ; la pause des envois dans l’écran Agents.</p></details>`;
    const el = $('#view-administration');
    el.querySelectorAll('details').forEach((x, i) => { if (ouverts.length) x.open = !!ouverts[i]; });
    el.querySelectorAll('[data-u]').forEach(c => { c.onchange = () => modifierUtilisateur(c); });
    el.querySelectorAll('[data-b]').forEach(c => { c.onchange = () => modifierBoite(c); });
    el.querySelectorAll('[data-retirer]').forEach(b => { b.onclick = () => retirer(b.dataset.retirer); });
    $('#ad-opp').onsubmit = ajouter;
    const ex = $('#ad-export');
    if (ex) ex.onclick = () => GA.xlsx.download(GA.xlsx.workbook([{ name: 'Oppositions', columns: [{ key: 'kind', label: 'Type' }, { key: 'value', label: 'Valeur', width: 36 },
      { key: 'reason', label: 'Motif' }, { key: 'created_at', label: 'Enregistrée le', width: 20 }],
      rows: d.oppositions.map(o => ({ kind: o.kind === 'domain' ? 'domaine' : 'adresse', value: o.value, reason: o.reason, created_at: String(o.created_at || '').slice(0, 10) })) }]),
      `oppositions-${new Date().toISOString().slice(0, 10)}.xlsx`);
    $('#ad-pied-ok').onclick = async () => { await run(() => GA.repo.setParametre('pied_de_message', $('#ad-pied').value.trim()), 'Mention enregistrée.'); };
  }

  async function modifierUtilisateur(c) {
    const patch = { [c.dataset.k]: c.type === 'checkbox' ? c.checked : c.value };
    if (!await run(() => GA.repo.updateUser(c.dataset.u, patch), 'Utilisateur mis à jour.')) await demarrer();   // refus : on remet l'état réel
  }

  async function modifierBoite(c) {
    const v = c.dataset.k === 'cap_override' ? (c.value === '' ? null : Number(c.value)) : c.value.trim();
    if (!await run(() => GA.repo.modifierBoite(c.dataset.b, { [c.dataset.k]: v }), 'Boîte mise à jour.')) await demarrer();
    else if (c.dataset.k === 'paused_reason') await demarrer();
  }

  async function ajouter(e) {
    e.preventDefault();
    const kind = $('#ad-kind').value, val = $('#ad-val').value;
    if (!oppositionValide(kind, val)) { GA.ui.toast(kind === 'address' ? 'Adresse invalide : écrivez par exemple nom@exemple.fr.' : 'Domaine invalide : écrivez par exemple exemple.fr.', 'err'); $('#ad-val').focus(); return; }
    if (await run(() => GA.repo.ajouterOpposition(kind, val), 'Opposition ajoutée.')) await demarrer();
  }

  async function retirer(id) {
    const o = d.oppositions.find(x => x.id === id);
    if (!await confirmBox('Retirer cette opposition ?', `${o.value} pourra de nouveau recevoir des messages (après votre accord, message par message).`, 'Retirer l’opposition', true)) return;
    if (await run(() => GA.repo.retirerOpposition(id), 'Opposition retirée.')) await demarrer();
  }

  async function demarrer() {
    if (!GA.perm.isAdmin(GA.auth.current())) { $('#view-administration').innerHTML = '<section class="empty"><h2>Réservé aux administrateurs</h2><p>Demandez à un administrateur de modifier ces réglages.</p><a class="btn primary" href="#maintenant">Retour à Maintenant</a></section>'; return; }
    const [users, boites, oppositions, pied] = await Promise.all([run(() => GA.repo.listUsers()), run(() => GA.repo.boitesEnvoi()),
      run(() => GA.repo.oppositions()), run(() => GA.repo.getParametre('pied_de_message'))]);
    d = { users: users || [], boites: boites || [], oppositions: oppositions || [], pied: typeof pied === 'string' ? pied : '' };
    afficher();
  }
  return { demarrer, oppositionValide };
})();
