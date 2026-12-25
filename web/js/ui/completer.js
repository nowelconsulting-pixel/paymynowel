/* NOWEL RH — « À compléter » : les comptes qui recrutent en paie dont on n'a ni adresse vérifiée ni profil LinkedIn.
   Florian cherche le site ou le profil (liens de recherche prêts) et le colle. Au cycle suivant, le moteur cherche
   l'adresse sur le site et la fait vérifier ; un profil LinkedIn fait entrer la personne dans la file LinkedIn.
   Rien n'est lu automatiquement sur Google ni sur LinkedIn : ce sont de simples liens. */
window.GA = window.GA || {};

GA.completer = (function () {
  const { $, esc, run, toast } = GA.ui;
  let liste = [];

  // « https://www.conseil-a.fr/contact » → « conseil-a.fr » ; « » si ce n'est pas un nom de domaine.
  function domaine(saisie) {
    const d = (saisie || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
    return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(d) ? d : '';
  }
  const enc = encodeURIComponent;

  function carte(x, i) {
    const p = x.personne, c = x.compte, nom = `${p.first_name || ''} ${p.last_name || ''}`.trim();
    const ville = (c.location || '').replace(/^\d+\s*/, '');
    const attente = c.domain && !(p.email || '').toLowerCase().endsWith('@' + c.domain);
    const echec = c.domain && !attente;
    return `<li class="card li-item" data-i="${i}">
      <p><b>${esc(c.name || '')}</b> <span class="muted">${esc(ville)}</span></p>
      <p>${esc(nom)}${p.title ? ` · <span class="muted">${esc(p.title)}</span>` : ''}</p>
      ${x.offre ? `<p class="small">Annonce : <a href="${esc(x.offre.evidence_url)}" target="_blank" rel="noopener">${esc(x.offre.extrait || 'voir')}</a></p>` : ''}
      ${attente ? `<p class="small">Site enregistré : <b>${esc(c.domain)}</b>. L’adresse sera cherchée au prochain cycle.</p>` : ''}
      ${echec ? `<p class="warn">Aucune adresse vérifiée sur ${esc(c.domain)}. Essayez un autre site ou LinkedIn.</p>` : ''}
      <p><a class="btn" target="_blank" rel="noopener" href="https://www.google.com/search?q=${enc(`${c.name || ''} ${ville}`)}">Chercher le site</a>
         <a class="btn" target="_blank" rel="noopener" href="https://www.linkedin.com/search/results/people/?keywords=${enc(`${nom} ${c.name || ''}`)}">Chercher sur LinkedIn</a></p>
      <label class="fld">Site de l’entreprise<input class="c-site" placeholder="conseil-a.fr" value="${esc(c.domain || '')}"></label>
      <label class="fld">Profil LinkedIn de ${esc(nom || 'la personne')}<input class="c-li" placeholder="https://www.linkedin.com/in/…"></label>
      <button class="btn primary c-ok">Enregistrer</button></li>`;
  }

  function afficher() {
    const el = $('#view-completer');
    el.innerHTML = `<h1>À compléter <small>${liste.length}</small></h1>
      <p class="small">Ces entreprises recrutent en paie, mais on ne sait pas encore comment joindre leur dirigeant. Collez le site ou le profil LinkedIn.</p>
      ${liste.length ? `<ul class="li-liste">${liste.map(carte).join('')}</ul>`
        : '<section class="empty" id="c-vide"><h2>Rien à compléter</h2><p>Toutes les entreprises qui recrutent en paie ont une adresse vérifiée ou un profil LinkedIn.</p></section>'}`;
    el.querySelectorAll('.c-ok').forEach(b => { b.onclick = () => enregistrer(b.closest('[data-i]')); });
  }

  async function enregistrer(li) {
    const x = liste[+li.dataset.i];
    const siteSaisi = li.querySelector('.c-site').value.trim(), liSaisi = li.querySelector('.c-li').value.trim();
    const site = domaine(siteSaisi), profil = GA.linkedin.lien(liSaisi);
    if (siteSaisi && !site) return toast('Le site doit ressembler à « conseil-a.fr ».');
    if (liSaisi && !profil) return toast('Le profil doit commencer par https://www.linkedin.com/');
    if (!site && !profil) return toast('Collez le site ou le profil LinkedIn.');
    if (site && site !== (x.compte.domain || '') && !(await run(() => GA.repo.noterSite(x.compte.id, site)))) return;
    if (profil && !(await run(() => GA.repo.noterLinkedin(x.personne.id, profil)))) return;
    toast(profil ? 'Enregistré : la personne entre dans la file LinkedIn.' : 'Site enregistré : l’adresse sera cherchée au prochain cycle.');
    await demarrer();
  }

  async function demarrer() { liste = (await run(() => GA.repo.aCompleter())) || []; afficher(); }
  return { demarrer, domaine };
})();
