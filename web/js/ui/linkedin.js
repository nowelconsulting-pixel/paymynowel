/* NOWEL RH — File LinkedIn manuelle : 5 à 10 personnes par jour, la raison, le message préparé et la case
   « fait ». Aucune automatisation LinkedIn : Florian ouvre le profil, copie le message, l'envoie lui-même. */
window.GA = window.GA || {};

GA.linkedin = (function () {
  const { $, esc, run, toast } = GA.ui;
  let liste = [];

  const jourLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const nom = p => `${(p || {}).first_name || ''} ${(p || {}).last_name || ''}`.trim() || 'Contact';
  const lien = u => /^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(u || '') ? u : '';

  function carte(x) {
    const p = x.personne || {}, href = lien(p.linkedin_url);
    return `<li class="card li-item${x.fait ? ' fait' : ''}"><label class="li-fait"><input type="checkbox" data-id="${esc(x.id)}"${x.fait ? ' checked' : ''}> <b>${esc(nom(p))}</b>
      <span class="muted">${esc([p.title, p.company].filter(Boolean).join(' · '))}</span></label>
      <p><b>Pourquoi aujourd’hui</b> : ${esc(x.raison)}</p>
      ${x.message ? `<label class="fld">Message préparé <textarea readonly rows="4" id="m-${esc(x.id)}">${esc(x.message)}</textarea></label>
      <button class="btn" data-copier="${esc(x.id)}">Copier le message</button>` : ''}
      ${href ? ` <a class="btn" href="${esc(href)}" target="_blank" rel="noopener">Ouvrir le profil</a>` : ''}</li>`;
  }

  function afficher() {
    const el = $('#view-linkedin'), faits = liste.filter(x => x.fait).length;
    el.innerHTML = liste.length
      ? `<h1>File LinkedIn</h1><p class="small" id="li-n">${faits} sur ${liste.length} faits aujourd’hui. Envoi à la main : rien n’est automatisé.</p>
         <ul class="li-liste">${liste.map(carte).join('')}</ul>`
      : `<h1>File LinkedIn</h1><section class="empty" id="li-vide"><h2>Personne à contacter sur LinkedIn aujourd’hui</h2>
         <p>Le moteur prépare 5 à 10 personnes par jour, avec la raison et un message. Revenez demain ou ouvrez les comptes.</p>
         <a class="btn primary" href="#comptes">Ouvrir les comptes</a></section>`;
    el.querySelectorAll('[data-id]').forEach(c => { c.onchange = () => cocher(c); });
    el.querySelectorAll('[data-copier]').forEach(b => { b.onclick = () => copier(b.dataset.copier); });
  }

  async function cocher(c) {
    const u = GA.auth.current();
    const ok = await run(() => GA.repo.cocherLinkedin(c.dataset.id, c.checked, u && u.id));
    if (!ok) { c.checked = !c.checked; return; }               // refus de la base : la case revient, le toast explique
    liste.find(x => x.id === c.dataset.id).fait = c.checked;
    $('#li-n').textContent = `${liste.filter(x => x.fait).length} sur ${liste.length} faits aujourd’hui. Envoi à la main : rien n’est automatisé.`;
    c.closest('.li-item').classList.toggle('fait', c.checked);
  }

  async function copier(id) {
    const t = $('#m-' + id);
    try { await navigator.clipboard.writeText(t.value); toast('Message copié.'); } catch (e) { t.select(); toast('Sélectionné : copiez avec Ctrl+C.'); }
  }

  async function demarrer() { liste = (await run(() => GA.repo.fileLinkedin(jourLocal()))) || []; afficher(); }
  return { demarrer, jourLocal, lien };
})();
