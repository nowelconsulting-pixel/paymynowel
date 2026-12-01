/* Démarrage du cockpit NOWEL RH.
   Circuit étroit (C.3) : connexion Supabase, écran de validation des messages et alertes.
   Les autres écrans (Maintenant, Compte, Transmission, Agents, Playbook, Administration,
   file LinkedIn) arrivent en phase 8 (PROMPT_MAITRE § 8, docs/nowel-rh/E-ux-cockpit.md). */
window.GA = window.GA || {};

GA.app = (function () {
  const { $, esc, avatar } = GA.ui;

  function nonConfigure() {
    $('#app').hidden = true; $('#login').hidden = false;
    $('#login').innerHTML = `<div class="login-card"><div class="brand big"><span class="logo">N</span><div><b>NOWEL RH</b><small>Cockpit commercial</small></div></div>
      <p>Le projet Supabase de NOWEL RH n'est pas encore renseigné dans <code>js/config.js</code>.
      Voir docs/phases/mise-en-service.md.</p></div>`;
  }

  function renderUser() {
    const u = GA.auth.current();
    $('#user-box').innerHTML = `${avatar(u)}<div class="ub-t"><b>${esc(u.nom)}</b><small>${u.role === 'admin' ? 'Administrateur' : 'Utilisateur'}</small></div><button class="btn ghost" id="logout">Déconnexion</button>`;
    $('#logout').addEventListener('click', logout);
  }

  async function enter() {
    $('#login').hidden = true; $('#app').hidden = false;
    renderUser();
    await GA.validation.demarrer();
  }

  function logout() {
    if (GA.auth.current()) GA.auth.signOut();
    $('#app').hidden = true; $('#login').hidden = false;
    history.replaceState(null, '', '#connexion');
    GA.loginView.render();
  }

  async function start() {
    if (!GA.repo) { nonConfigure(); return; }
    GA.repo.onSignedOut(() => { if (GA.auth.current()) logout(); });
    const u = await GA.auth.restore();
    if (u) await enter(); else logout();
  }

  return { start, enter, logout, renderUser };
})();

document.addEventListener('DOMContentLoaded', () => GA.app.start());
