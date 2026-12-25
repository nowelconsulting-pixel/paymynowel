/* NOWEL RH — Écran de validation minimal (C.3), repris de l'écran « Validation » de la maquette
   (reference/maquette/js/ui/validation-view.js), branché sur la table outbox via Supabase.
   Aucun message ne part sans « Approuver » : l'accord (qui, quand) est enregistré par la base.
   Les avertissements (liens, numéros, argent) aident la relecture ; ils ne bloquent ni n'approuvent
   jamais rien (QA14). Clavier : J/K suivant/précédent, A approuver, R rejeter, E corriger. */
window.GA = window.GA || {};

GA.validation = (function () {
  const { $, esc, fmtDateTime, toast, run } = GA.ui;
  let file = [], courant = 0, alertes = [];

  // QA14 : avertissements au relecteur, jamais bloquants.
  function avertissements(m) {
    const t = `${m.subject || ''}\n${m.body || ''}`;
    const a = [];
    const liens = t.match(/https?:\/\/[^\s)>"']+|\bwww\.[^\s)>"']+/gi) || [];
    if (liens.length) a.push(`Contient ${liens.length > 1 ? 'des liens' : 'un lien'} : ${liens.slice(0, 3).join(', ')}`);
    const tel = t.match(/(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/g) || [];
    if (tel.length) a.push(`Donne un numéro de téléphone : ${tel.slice(0, 2).join(', ')}`);
    if (/\b(virement|iban|rib|bitcoin|carte cadeau|western union)\b/i.test(t)) a.push('Parle d’argent à envoyer (virement, IBAN…)');
    if (/\{\{\s*\w+\s*\}\}/.test(t)) a.push('Une variable n’est pas remplie ({{…}})');
    // Relecture : ce qui sonne creux ou trop commercial (inspiré de la relecture de Humanlinker).
    const creux = t.match(/je me permets|n['’]h[ée]sitez pas|(?:revenir|reviens) vers vous|suite à mon (?:précédent )?(?:message|mail)|petit rappel|en espérant que ce message/gi) || [];
    if (creux.length) a.push(`Formule toute faite : « ${[...new Set(creux.map(x => x.toLowerCase()))].join(' », « ')} »`);
    if (/\b(gratuit|offre exceptionnelle|promotion|dernière chance|urgent)\b|!{2,}/i.test(t)) a.push('Ton trop commercial (gratuit, urgent, !!…)');
    const mots = (m.body || '').split(/\s+/).filter(Boolean).length;
    if (mots > 130) a.push(`Message long : ${mots} mots (viser moins de 120)`);
    return a;
  }

  const nom = m => m.personne ? `${m.personne.first_name || ''} ${m.personne.last_name || ''}`.trim() : '';
  const etiquette = { pending_review: 'À valider', a_corriger: 'À corriger' };

  function rendre() {
    const el = $('#view-validation');
    const m = file[courant];
    el.innerHTML = `
      <section class="card val">
        <h1>Messages à valider <small>${file.length}</small></h1>
        ${file.length ? '' : '<p>Rien à valider pour l’instant.</p>'}
        <div class="val-grid">
          <ol class="val-file">${file.map((x, i) => `<li class="${i === courant ? 'on' : ''}" data-i="${i}">
            <b>${esc(nom(x) || x.to_email)}</b><small>${esc((x.personne && x.personne.company) || '')} · étape ${x.step} · ${etiquette[x.status] || x.status}</small></li>`).join('')}</ol>
          ${m ? `<article class="val-msg">
            <p class="small">À : <b>${esc(m.to_email)}</b>${m.personne && m.personne.title ? ` · ${esc(m.personne.title)}` : ''} · prévu ${esc(fmtDateTime(m.send_at) || '')}</p>
            ${m.error ? `<p class="warn">Retenu : ${esc(m.error)}</p>` : ''}
            ${avertissements(m).length ? avertissements(m).map(a => `<p class="warn">⚠ ${esc(a)}</p>`).join('') : '<p class="ok">✓ Relecture : rien à signaler</p>'}
            <label>Objet<input id="v-objet" value="${esc(m.subject)}"></label>
            <label>Message<textarea id="v-corps" rows="14">${esc(m.body)}</textarea></label>
            <p class="small">La mention d’information et les coordonnées sont ajoutées à l’envoi.</p>
            <div class="actions">
              <button class="btn primary" id="v-ok">Approuver <kbd>A</kbd></button>
              <button class="btn" id="v-corr">Enregistrer la correction <kbd>E</kbd></button>
              <button class="btn danger" id="v-rej">Rejeter <kbd>R</kbd></button>
            </div></article>` : ''}
        </div>
      </section>
      <section class="card alertes">
        <h2>Alertes <small>${alertes.length}</small></h2>
        ${alertes.length ? '' : '<p>Aucune alerte ouverte.</p>'}
        <ul>${alertes.map(a => `<li class="niv-${esc(a.niveau)}"><b>${esc(a.motif)}</b>
          <small>${esc(fmtDateTime(a.created_at) || '')}${a.compte ? ' · ' + esc(a.compte.name) : ''}</small>
          <button class="btn sm" data-alerte="${esc(a.id)}">Traitée</button></li>`).join('')}</ul>
      </section>`;
    el.querySelectorAll('[data-i]').forEach(li => li.onclick = () => { courant = +li.dataset.i; rendre(); });
    el.querySelectorAll('[data-alerte]').forEach(b => b.onclick = () => traiterAlerte(b.dataset.alerte));
    if (m) {
      $('#v-ok').onclick = approuver;
      $('#v-corr').onclick = corriger;
      $('#v-rej').onclick = rejeter;
    }
  }

  async function charger() {
    const [f, a] = await Promise.all([
      run(() => GA.repo.messagesAValider()), run(() => GA.repo.alertesOuvertes())]);
    file = f || []; alertes = a || [];
    if (courant >= file.length) courant = Math.max(0, file.length - 1);
    rendre();
  }

  const modifie = m => $('#v-objet').value !== m.subject || $('#v-corps').value !== m.body;

  async function approuver() {
    const m = file[courant]; if (!m) return;
    if (modifie(m)) { toast('Enregistrez d’abord la correction, puis relisez avant d’approuver.', 'err'); return; }
    if (await run(() => GA.repo.approuverMessage(m.id), 'Approuvé : il partira à l’heure prévue.')) charger();
  }
  async function corriger() {
    const m = file[courant]; if (!m) return;
    if (await run(() => GA.repo.corrigerMessage(m.id, $('#v-objet').value, $('#v-corps').value), 'Correction enregistrée.')) charger();
  }
  async function rejeter() {
    const m = file[courant]; if (!m) return;
    const motif = window.prompt('Motif du rejet (obligatoire) :', '');
    if (motif === null) return;
    if (await run(() => GA.repo.rejeterMessage(m.id, motif), 'Rejeté.')) charger();
  }
  async function traiterAlerte(id) {
    const u = GA.auth.current();
    if (await run(() => GA.repo.resoudreAlerte(id, u && u.id), 'Alerte traitée.')) charger();
  }

  function clavier(e) {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement && document.activeElement.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'j' && courant < file.length - 1) { courant++; rendre(); }
    else if (k === 'k' && courant > 0) { courant--; rendre(); }
    else if (k === 'a') approuver();
    else if (k === 'r') rejeter();
    else if (k === 'e') corriger();
  }

  function demarrer() {
    document.removeEventListener('keydown', clavier);
    document.addEventListener('keydown', clavier);
    return charger();
  }

  return { demarrer, avertissements };
})();
