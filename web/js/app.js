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
    $('#nav-admin').hidden = !GA.perm.isAdmin(GA.auth.current());
    window.removeEventListener('hashchange', route);
    window.addEventListener('hashchange', route);
    await route();
  }

  // Écrans du pilote : Maintenant, Validation, Comptes (et fiche compte), Transmission, LinkedIn, Playbook, Agents, Budget.
  async function route() {
    const h = (location.hash || '#maintenant').slice(1);
    const [vue, id] = h.split('/');
    const nom = ['maintenant', 'validation', 'comptes', 'compte', 'completer', 'transmission', 'linkedin', 'playbook', 'agents', 'budget', 'administration'].includes(vue) ? vue : 'maintenant';
    const cible = nom === 'compte' ? 'comptes' : nom;
    document.querySelectorAll('main.view').forEach(m => { m.hidden = m.id !== 'view-' + cible; });
    document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.v === cible));
    if (nom === 'maintenant') await GA.maintenant.demarrer();
    else if (nom === 'validation') await GA.validation.demarrer();
    else if (nom === 'comptes') await GA.fiche.liste('');
    else if (nom === 'compte') await GA.fiche.ouvrir(id);
    else if (nom === 'transmission') await GA.transmission.demarrer();
    else if (nom === 'linkedin') await GA.linkedin.demarrer();
    else if (nom === 'completer') await GA.completer.demarrer();
    else if (nom === 'playbook') await GA.playbook.demarrer();
    else if (nom === 'agents') await GA.agents.demarrer();
    else if (nom === 'administration') await GA.administration.demarrer();
    else if (nom === 'budget') await GA.budget.demarrer();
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

  return { start, enter, logout, renderUser, route };
})();

document.addEventListener('DOMContentLoaded', () => GA.app.start());
