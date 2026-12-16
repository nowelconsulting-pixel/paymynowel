// Test de fumée du cockpit (phase 1) : la page se charge sans erreur JavaScript
// et affiche soit l’écran de connexion (projet Supabase renseigné), soit l’annonce qu’il ne l’est pas encore. Aucun appel réseau.
// Lancement : node tests/web/test_chargement.js
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') erreurs.push(m.text()); });
  await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../../web/index.html'));
  await page.waitForSelector('#login:not([hidden])');
  const texte = await page.textContent('#login');
  await browser.close();
  const ok = erreurs.length === 0 && (/pas encore renseigné/.test(texte) || /Se connecter/.test(texte)) && /NOWEL RH/.test(texte);
  console.log(ok ? 'OK : cockpit chargé sans erreur' : 'ÉCHEC : ' + JSON.stringify({ erreurs, texte }));
  process.exit(ok ? 0 : 1);
})();
