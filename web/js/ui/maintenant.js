/* NOWEL RH — Écran « Maintenant » (phase 8 réduite) : les interventions nécessaires de Florian,
   UNE À LA FOIS, de la plus urgente à la moins urgente (alertes immédiates d'abord, puis messages
   à valider, rendez-vous proches, autres alertes). Rien ne s'y approuve ni ne s'y envoie. */
window.GA = window.GA || {};

GA.maintenant = (function () {
  const { $, esc, fmtDateTime, run } = GA.ui;
  const RANG = { immediat: 0, aujourdhui: 2, semaine: 3, information: 4 };
  let file = [], i = 0;

  // Pur (testable) : la file ordonnée des interventions.
  function ordonner(alertes, nbMessages, rdvs) {
    const items = (alertes || []).map(a => ({ type: 'alerte', rang: RANG[a.niveau] ?? 5, date: a.created_at, a }));
    if (nbMessages > 0) items.push({ type: 'validation', rang: 1, date: '', n: nbMessages });
    for (const r of rdvs || []) items.push({ type: 'rdv', rang: 1.5, date: r.starts_at, r });
    return items.sort((x, y) => x.rang - y.rang || String(x.date).localeCompare(String(y.date)));
  }

  const MATURITE = ['inconnue', 'besoin_probable', 'besoin_exprime', 'pret'];
  const LIBELLE = { inconnue: 'inconnue', besoin_probable: 'besoin probable', besoin_exprime: 'besoin exprimé', pret: 'prêt pour le closer' };
  // Pur (testable) : au plus 5 comptes dont la maturité a monté, du plus avancé au moins avancé, avec la raison.
  function surveiller(evenements) {
    const par = new Map();
    for (const e of evenements || []) {
      const a = MATURITE.indexOf((e.avant || {}).maturite), b = MATURITE.indexOf((e.apres || {}).maturite);
      if (a < 0 || b <= a || !e.compte_id) continue;
      const x = par.get(e.compte_id) || { compte_id: e.compte_id, nom: e.nom, de: e.avant.maturite, vers: e.apres.maturite, rang: b };
      if (b > x.rang) { x.vers = e.apres.maturite; x.rang = b; }
      par.set(e.compte_id, x);
    }
    return [...par.values()].sort((x, y) => y.rang - x.rang).slice(0, 5);
  }

  function zones() {
    const m = surveiller(montent);
    return `<section class="card" id="n-surveiller" aria-labelledby="n-s-t"><h2 id="n-s-t">À surveiller</h2>${m.length
      ? '<ul>' + m.map(x => `<li><a href="#compte/${esc(x.compte_id)}">${esc(x.nom || 'Compte')}</a> : maturité ${esc(LIBELLE[x.de] || x.de)} → ${esc(LIBELLE[x.vers] || x.vers)}</li>`).join('') + '</ul>'
      : '<p class="muted">Aucun compte ne progresse en ce moment.</p>'}</section>
      <p class="small" id="n-fond">${activite ? `<a href="#agents">En arrière-plan : ${activite.executions} exécution${activite.executions > 1 ? 's' : ''}, ${activite.faits} fait${activite.faits > 1 ? 's' : ''} relevé${activite.faits > 1 ? 's' : ''}, ${activite.messages} message${activite.messages > 1 ? 's' : ''} préparé${activite.messages > 1 ? 's' : ''} en 24 h.</a>` : ''}</p>`;
  }

  function carte(it) {
    if (!it) return '<section class="card now"><h1>C’est tout pour aujourd’hui</h1><p>Aucune alerte ouverte, aucun message à valider.</p></section>';
    const pos = `<small>${i + 1} sur ${file.length}</small>`;
    if (it.type === 'validation') return `<section class="card now"><p class="now-k">À valider ${pos}</p>
      <h1>${it.n} message${it.n > 1 ? 's' : ''} attend${it.n > 1 ? 'ent' : ''} votre accord</h1>
      <div class="actions"><a class="btn primary" href="#validation">Ouvrir la validation</a><button class="btn" id="n-suiv">Suivant</button></div></section>`;
    if (it.type === 'rdv') {
      const p = it.r.personne || {};
      return `<section class="card now"><p class="now-k">Rendez-vous ${pos}</p>
      <h1>${esc(`${p.first_name || ''} ${p.last_name || ''}`.trim())} · ${esc(p.company || '')}</h1>
      <p>${esc(fmtDateTime(it.r.starts_at) || '')} · objectif : ${esc(it.r.objectif || '—')}</p>
      <p>${it.r.dossier_genere_le ? 'Dossier de transmission prêt.' : 'Dossier de transmission généré la veille.'}</p>
      <div class="actions">${p.company_id ? `<a class="btn primary" href="#compte/${esc(p.company_id)}">Ouvrir le compte</a>` : ''}<button class="btn" id="n-suiv">Suivant</button></div></section>`;
    }
    const a = it.a;
    return `<section class="card now niv-${esc(a.niveau)}"><p class="now-k">${a.niveau === 'immediat' ? 'Immédiat' : 'Alerte'} ${pos}</p>
      <h1>${esc(a.motif)}</h1><p class="small">${esc(fmtDateTime(a.created_at) || '')}${a.compte ? ' · ' + esc(a.compte.name) : ''}</p>
      <div class="actions"><button class="btn primary" id="n-ok">Traitée</button>
      ${a.compte_id ? `<a class="btn" href="#compte/${esc(a.compte_id)}">Ouvrir le compte</a>` : ''}
      <button class="btn" id="n-suiv">Suivant</button></div></section>`;
  }

  let derniere = null, montent = [], activite = null;

  // Pur (testable) : la ligne de supervision ; en retard au-delà de 3 h sans exécution réussie.
  function supervision(iso, maintenant = Date.now()) {
    if (!iso) return { retard: true, texte: 'Aucune exécution réussie du moteur enregistrée.' };
    const heures = (maintenant - new Date(iso.endsWith('Z') ? iso : iso + 'Z')) / 3600000;
    return { retard: heures > 3, texte: `Dernière exécution réussie du moteur : ${fmtDateTime(iso.endsWith('Z') ? iso : iso + 'Z') || iso}` };
  }

  function rendre() {
    const el = $('#view-maintenant');
    const sup = supervision(derniere);
    el.innerHTML = `<p class="sup ${sup.retard ? 'warn' : 'small'}" id="n-sup">${esc(sup.texte)}${sup.retard && derniere ? ' (plus de 3 h)' : ''}</p>` + carte(file[i]) + zones();
    const s = $('#n-suiv'); if (s) s.onclick = () => { i = (i + 1) % file.length; rendre(); };
    const ok = $('#n-ok'); if (ok) ok.onclick = async () => {
      const u = GA.auth.current();
      if (await run(() => GA.repo.resoudreAlerte(file[i].a.id, u && u.id), 'Alerte traitée.')) charger();
    };
  }

  async function charger() {
    const [a, n, r, d, m, f] = await Promise.all([run(() => GA.repo.alertesOuvertes()), run(() => GA.repo.compterMessagesAValider()),
      run(() => GA.repo.rendezVousProches()), run(() => GA.repo.derniereExecution()), run(() => GA.repo.comptesQuiMontent()),
      run(() => GA.repo.activiteArrierePlan())]);
    derniere = d || null; montent = m || []; activite = f || null;
    file = ordonner(a || [], n || 0, r || []);
    if (i >= file.length) i = 0;
    rendre();
  }

  return { demarrer: charger, ordonner, supervision, surveiller };
})();
