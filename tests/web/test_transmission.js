// Écran Transmission avec un dépôt simulé : aucun appel réseau. Dossier d'une page, résultat en
// un geste (clic ou touche), focus géré, état vide avec une action. node tests/web/test_transmission.js
const path = require('path');
const { chromium } = require('playwright');

const TEXTE = ['# Dossier de transmission — Conseil A', 'Rendez-vous le 2026-12-03 à 10:00 avec Marc Dupont (Président).',
  '**Objectif accepté** : Décider d\'un diagnostic complet', '', '## À vérifier',
  '- Nombre de bulletins par mois inconnu : à demander pendant le rendez-vous (seuil : 10).',
  '## Faits sourcés', '- IDCC_DECLAREE : 1486 (verifie, [vérifier](https://annuaire-entreprises.data.gouv.fr/entreprise/111111111))',
  '- <script>alert(1)</script>'].join('\n');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../../web/index.html'));
  await page.waitForSelector('#login:not([hidden])');
  await page.evaluate(TEXTE => {
    window.appels = [];
    GA.repo = {
      alertesOuvertes: async () => [], compterMessagesAValider: async () => 0, rendezVousProches: async () => [],
      derniereExecution: async () => new Date().toISOString(), comptesQuiMontent: async () => [], activiteArrierePlan: async () => null,
      rendezVousATransmettre: async () => [
        { id: 'r1', starts_at: '2026-12-03T10:00:00Z', objectif: 'Décider d\'un diagnostic complet', dossier_transmission: { texte: TEXTE },
          personne: { first_name: 'Marc', last_name: 'Dupont', company: 'Conseil A' } },
        { id: 'r2', starts_at: '2026-12-08T14:00:00Z', objectif: 'Présenter le diagnostic', dossier_transmission: null,
          personne: { first_name: 'Léa', last_name: 'Petit', company: 'Conseil B' } }],
      enregistrerResultat: async (id, r, note) => { appels.push([id, r, note]); return { id }; },
    };
    GA.auth.current = () => ({ id: 'u-florian', nom: 'Florian', role: 'admin' });
    return GA.app.enter();
  }, TEXTE);
  const v = {};
  await page.evaluate(() => { location.hash = '#transmission'; });
  await page.waitForSelector('#t-titre');
  const vue = await page.textContent('#view-transmission');
  v.dossier = /Dossier de transmission — Conseil A/.test(vue) && /Nombre de bulletins/.test(vue) && /Léa Petit/.test(vue);
  v.lien_source = (await page.getAttribute('#view-transmission article a', 'href')) === 'https://annuaire-entreprises.data.gouv.fr/entreprise/111111111';
  v.echappe = (await page.$('#view-transmission article script')) === null && /<script>/.test(vue);
  // Un geste : clic sur « Moyen » avec une note.
  await page.fill('#t-note', 'Rappeler en janvier');
  await page.click('[data-r="moyen"]');
  await page.waitForSelector('text=Le dossier sera prêt la veille');
  v.focus_suivant = await page.evaluate(() => document.activeElement.id === 't-titre');
  // Clavier : touche 1 = « Bon » (hors saisie).
  await page.keyboard.press('1');
  await page.waitForSelector('#t-vide');
  v.vide_avec_action = (await page.getAttribute('#t-comptes', 'href')) === '#comptes'
    && await page.evaluate(() => document.activeElement.id === 't-comptes');
  v.appels = JSON.stringify(await page.evaluate(() => appels)) === JSON.stringify([['r1', 'moyen', 'Rappeler en janvier'], ['r2', 'bon', '']]);
  v.sans_erreur = erreurs.length === 0;
  await browser.close();
  const ok = Object.values(v).every(Boolean);
  console.log(ok ? 'OK : transmission' : 'ÉCHEC : ' + JSON.stringify({ v, erreurs }));
  process.exit(ok ? 0 : 1);
})();
