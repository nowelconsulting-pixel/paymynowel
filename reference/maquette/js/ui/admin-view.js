/* 09 — Administration : utilisateurs et permissions, paramètres, intégrations, historique technique (reprend admin-view.js sans réseau ni concurrents). */
GA.views.admin = (function () {
  const { esc, $, $$, fmtRel, label, acteur } = GA.ui;
  const R = () => GA.repo;
  let onglet = 'utilisateurs';

  function render(el) {
    el.innerHTML = `<div class="page-h"><div><h1>Administration</h1><div class="sub">Réservé aux administrateurs.</div></div></div>
      <div class="tabs" id="a-tabs">${[['utilisateurs', 'Utilisateurs et permissions'], ['parametres', 'Paramètres'], ['integrations', 'Intégrations'], ['technique', 'Historique technique']].map(t => `<button data-tab="${t[0]}" class="${onglet === t[0] ? 'on' : ''}">${t[1]}</button>`).join('')}</div><div id="a-b"></div>`;
    GA.ui.tabs($('#a-tabs', el), t => { onglet = t; corps($('#a-b', el)); });
    corps($('#a-b', el));
  }
  function corps(b) {
    if (onglet === 'utilisateurs') {
      const droits = [['Voir les fiches et le pipeline', 1, 1, 1], ['Modifier les fiches', 1, 1, 0], ['Valider et envoyer les e-mails', 1, 1, 0], ['Piloter les agents (pause, relance)', 1, 0, 0], ['Modifier la stratégie commerciale', 1, 0, 0], ['Gérer les utilisateurs', 1, 0, 0]];
      b.innerHTML = `<div class="grid g-2"><div class="card"><div class="card-h"><h2>Utilisateurs</h2><span class="grow"></span><button class="btn sm primary" id="u-add">+ Inviter</button></div>
        <table class="tbl"><thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Actif</th><th>Dernière connexion</th></tr></thead><tbody>${R().lister('users').map(u => `<tr><td>${acteur(u.id)}</td><td class="small">${esc(u.email)}</td>
          <td><select class="fsel" data-role="${u.id}">${GA.ui.opts(GA.ROLES, u.role)}</select></td><td><input type="checkbox" data-actif="${u.id}" ${u.actif ? 'checked' : ''}></td><td class="small muted">${esc(fmtRel(u.derniere))}</td></tr>`).join('')}</tbody></table></div>
        <div class="card"><div class="card-h"><h2>Permissions par rôle</h2><span class="muted">miroir des règles RLS</span></div><table class="tbl"><thead><tr><th>Droit</th><th>Admin</th><th>Commercial</th><th>Lecture</th></tr></thead>
          <tbody>${droits.map(d => `<tr><td>${d[0]}</td>${d.slice(1).map(x => `<td>${x ? '<span style="color:var(--green-d)">✓</span>' : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
      $$('[data-role]', b).forEach(s => s.onchange = () => { R().modifier('users', s.dataset.role, { role: s.value }); GA.ui.toast('Rôle modifié', 'ok'); });
      $$('[data-actif]', b).forEach(s => s.onchange = () => { R().modifier('users', s.dataset.actif, { actif: s.checked }); GA.ui.toast(s.checked ? 'Compte activé' : 'Compte désactivé', 'ok'); });
      $('#u-add', b).onclick = () => GA.ui.toast('Invitation simulée — aucun e-mail envoyé', '');
    } else if (onglet === 'parametres') {
      b.innerHTML = `<div class="card" style="max-width:640px"><div class="card-h"><h2>Seuils et réglages</h2></div><div class="card-b">
        ${[['Dossier immobile après (jours)', 14], ['Relance par défaut (jours)', 7], ['Réexamen d’un dossier en pause (jours)', 90], ['Taille maximale d’un lot Sellbird', 50], ['E-mails préparés par jour au maximum', 15]].map(s => `<label class="fld"><span>${s[0]}</span><input type="number" value="${s[1]}"></label>`).join('')}
        <label class="check"><input type="checkbox" checked disabled> Validation humaine obligatoire avant tout premier contact <span class="muted small">(verrouillé)</span></label>
        <div style="margin-top:12px"><button class="btn primary" onclick="GA.ui.toast('Paramètres enregistrés','ok')">Enregistrer</button> <button class="btn danger" id="reset">Réinitialiser les données de démonstration</button></div></div></div>`;
      $('#reset', b).onclick = () => GA.ui.confirmBox('Réinitialiser la démonstration', 'Toutes vos actions dans la maquette seront effacées.', 'Réinitialiser', () => { R().reinitialiser(); location.hash = '#cockpit'; location.reload(); });
    } else if (onglet === 'integrations') {
      const it = [['Claude', 'Directeur commercial IA', 'Simulé', 'Orchestration réelle à développer'], ['Sellbird', 'Moteur de sourcing', 'Simulé', 'Non connecté dans la maquette'],
        ['Base SIRENE', 'API publique Recherche d’entreprises', 'Prévu', 'Déjà utilisée par GRAFFAGNINO'], ['Messagerie (envoi / réception)', 'Boîte commerciale', 'Désactivée', 'Aucun e-mail réel dans la maquette'],
        ['Supabase', 'Base, comptes, journal', 'Non connecté', 'Dépôt de démonstration en mémoire'], ['Agenda', 'Rendez-vous', 'À développer', 'doc 09 § 7']];
      b.innerHTML = `<div class="archi" style="margin-bottom:14px">
        <div class="arc claude"><b>✳ CLAUDE</b><small>Pilote, décide, coordonne.</small></div><span class="arr">→</span><div class="arc sell"><b>◎ SELLBIRD</b><small>Sourcing.</small></div><div class="arc pair"><b>◇ AGENTS IA</b><small>Qualification, rédaction.</small></div><span class="arr">→</span>
        <div class="arc crm"><b>▤ CRM GRAFFAGNINO</b><small>Socle de données.</small></div><span class="arr">→</span><div class="arc"><b>▭ COCKPIT</b><small>Supervision et validation.</small></div></div>
        <div class="card"><table class="tbl"><thead><tr><th>Intégration</th><th>Rôle</th><th>État</th><th>Remarque</th></tr></thead><tbody>${it.map(i => `<tr><td><b>${i[0]}</b></td><td>${i[1]}</td><td><span class="st-pill ${i[2] === 'Simulé' ? 'st-attente' : i[2] === 'Prévu' ? 'st-actif' : 'st-en_attente'}">${i[2]}</span></td><td class="small muted">${i[3]}</td></tr>`).join('')}</tbody></table></div>`;
    } else {
      b.innerHTML = `<div class="card"><ul class="tl" style="padding:0 14px">${[['Maquette 0.1', 'Création de la maquette interactive NOWEL RH à partir du socle CRM GRAFFAGNINO (aucune migration exécutée).'],
        ['Socle', 'Schéma de référence : version 8 (migrations GRAFFAGNINO 001 → 008).'], ['Sécurité', 'Aucune clé, aucun secret, aucune connexion réseau dans la maquette.']].map(x => `<li style="grid-template-columns:120px 1fr"><time>${x[0]}</time><div>${x[1]}</div></li>`).join('')}</ul></div>`;
    }
  }
  return { titre: '09 — Administration', render };
})();
