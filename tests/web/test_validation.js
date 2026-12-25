// Écran de validation (C.3) avec un dépôt simulé : aucun appel réseau.
// Vérifie : la file s'affiche, les avertissements (QA14) apparaissent sans bloquer, « A » approuve,
// un texte modifié non enregistré n'est pas approuvé, un rejet demande un motif, une alerte se traite.
// Lancement : node tests/web/test_validation.js
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../../web/index.html'));
  await page.waitForSelector('#login:not([hidden])');
  await page.evaluate(() => {
    window.appels = [];
    const file = [
      { id: 'm1', status: 'pending_review', kind: 'sequence', step: 1, to_email: 'claire@conseil-a.fr',
        subject: 'Votre recrutement en paie', body: 'Bonjour Claire Martin,\n\nUn diagnostic paie ?', error: '',
        send_at: '2026-12-02T08:00:00Z', personne: { first_name: 'Claire', last_name: 'Martin', company: 'Conseil A', title: 'Présidente' } },
      { id: 'm2', status: 'a_corriger', kind: 'sequence', step: 2, to_email: 'marc@conseil-b.fr',
        subject: 'Re: Votre recrutement en paie', body: 'Je me permets de revenir vers vous. Voir https://exemple.test ou appelez le 06 12 34 56 78',
        error: 'gate: unrendered merge tags', send_at: '2026-12-03T08:00:00Z', personne: { first_name: 'Marc', last_name: 'Dupont', company: 'Conseil B' } },
    ];
    let alertes = [{ id: 'al1', niveau: 'immediat', motif: 'Réponse de Claire Martin (Conseil A)', created_at: '2026-12-01T10:00:00Z' }];
    GA.repo = {
      messagesAValider: async () => file.slice(),
      alertesOuvertes: async () => alertes.slice(),
      approuverMessage: async id => { appels.push(['approuver', id]); file.splice(file.findIndex(m => m.id === id), 1); return { id }; },
      rejeterMessage: async (id, motif) => { appels.push(['rejeter', id, motif]); file.splice(file.findIndex(m => m.id === id), 1); return { id }; },
      corrigerMessage: async (id, s, b) => { appels.push(['corriger', id]); const m = file.find(x => x.id === id); m.subject = s; m.body = b; return m; },
      resoudreAlerte: async (id, uid) => { appels.push(['alerte', id, uid]); alertes = []; return { id }; },
    };
    GA.auth.current = () => ({ id: 'u-florian', nom: 'Florian', role: 'admin' });
    document.querySelector('#login').hidden = true; document.querySelector('#app').hidden = false;
    document.querySelectorAll('main.view').forEach(m => { m.hidden = m.id !== 'view-validation'; });
    return GA.validation.demarrer();
  });
  const verifs = {};
  verifs.file = (await page.locator('.val-file li').count()) === 2;
  verifs.relecture_ok = (await page.locator('.val-msg p.ok').count()) === 1;
  // Deuxième message : avertissements visibles, sans bloquer.
  await page.click('.val-file li[data-i="1"]');
  const warn = await page.locator('.warn').allTextContents();
  verifs.avertissements = warn.some(t => /lien/.test(t)) && warn.some(t => /téléphone/.test(t)) && warn.some(t => /Retenu/.test(t))
    && warn.some(t => /Formule toute faite.*je me permets/.test(t));
  // Texte modifié sans enregistrer : pas d'accord.
  await page.fill('#v-corps', 'Texte modifié');
  await page.click('#v-ok');
  verifs.pas_d_accord_sur_texte_modifie = !(await page.evaluate(() => appels.some(a => a[0] === 'approuver')));
  await page.click('#v-corr');
  await page.waitForTimeout(50);
  // Rejet : le motif est demandé.
  page.once('dialog', d => d.accept('Pas le bon interlocuteur'));
  await page.click('#v-rej');
  await page.waitForTimeout(50);
  // Premier message : approuvé au clavier.
  await page.click('.val-file li[data-i="0"]');
  await page.keyboard.press('a');
  await page.waitForTimeout(50);
  await page.click('[data-alerte="al1"]');
  await page.waitForTimeout(50);
  const appels = await page.evaluate(() => appels);
  verifs.appels = JSON.stringify(appels) === JSON.stringify([
    ['corriger', 'm2'], ['rejeter', 'm2', 'Pas le bon interlocuteur'], ['approuver', 'm1'], ['alerte', 'al1', 'u-florian']]);
  verifs.sans_erreur = erreurs.length === 0;
  await browser.close();
  const ok = Object.values(verifs).every(Boolean);
  console.log(ok ? 'OK : écran de validation' : 'ÉCHEC : ' + JSON.stringify({ verifs, appels, erreurs }));
  process.exit(ok ? 0 : 1);
})();
