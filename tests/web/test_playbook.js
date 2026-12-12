// Écran Playbook avec un dépôt simulé : versions, comparaison de deux versions, activation réservée à
// l'administrateur avec confirmation, état vide. Aucun appel réseau. node tests/web/test_playbook.js
const path = require('path');
const { chromium } = require('playwright');

async function ouvrir(browser, role, versions) {
  const page = await browser.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../../web/index.html'));
  await page.waitForSelector('#login:not([hidden])');
  await page.evaluate(([role, versions]) => {
    window.appels = []; window.versions = versions;
    GA.repo = {
      alertesOuvertes: async () => [], compterMessagesAValider: async () => 0, rendezVousProches: async () => [],
      derniereExecution: async () => null, comptesQuiMontent: async () => [], activiteArrierePlan: async () => null,
      playbooks: async () => versions.map(v => ({ ...v })),
      restaurerPlaybook: async id => { appels.push(['restaure', id]); return { id: 'p3', version: 3 }; },
      activerPlaybook: async id => { appels.push(id); versions.forEach(v => { if (v.idcc === '1486') v.actif = v.id === id; }); return true; },
    };
    GA.auth.current = () => ({ id: 'u1', nom: 'Test', role });
    return GA.app.enter();
  }, [role, versions]);
  await page.evaluate(() => { location.hash = '#playbook'; });
  await page.waitForSelector('#view-playbook h1');
  return { page, erreurs };
}

(async () => {
  const browser = await chromium.launch();
  const v = {};
  const base = { idcc: '1486', role_cible: 'dirigeant', axes: [], arguments: [], problematiques: [], questions: [], instructions: '', sequence: [], propose_par: 'florian', created_at: '2026-12-01T10:00:00Z' };
  const versions = [
    { ...base, id: 'p2', version: 2, actif: false, propose_par: 'agent', instructions: 'Parler du gain de temps', arguments: ['Fiabilité'] },
    { ...base, id: 'p1', version: 1, actif: true, instructions: 'Parler de conformité', arguments: ['Fiabilité'] }];

  let { page, erreurs } = await ouvrir(browser, 'admin', JSON.parse(JSON.stringify(versions)));
  v.versions = (await page.$$('#view-playbook tbody tr')).length === 2 && /Active/.test(await page.textContent('#view-playbook tbody'));
  await page.check('[name=pa][value="p1"]');
  await page.check('[name=pb][value="p2"]');
  const diff = await page.textContent('#p-diff');
  v.comparaison = /Instructions/.test(diff) && /conformité/.test(diff) && /gain de temps/.test(diff) && !/Arguments/.test(diff);
  await page.click('[data-act="p2"]');
  await page.click('[data-ok]');
  await page.waitForSelector('text=Version 2 activée.');
  v.activation = JSON.stringify(await page.evaluate(() => appels)) === JSON.stringify(['p2'])
    && /Active/.test(await page.textContent('#view-playbook tbody tr:first-child')) && (await page.$('[data-act]')) !== null;
  // Restaurer l'ancienne version : une confirmation, puis une nouvelle version (l'activation reste à part).
  await page.click('[data-rest="p1"]');
  await page.click('[data-ok]');
  await page.waitForSelector('text=Version 1 restaurée');
  v.restauration = JSON.stringify((await page.evaluate(() => appels))[1]) === JSON.stringify(['restaure', 'p1'])
    && (await page.$('[data-rest="p2"]')) === null;                       // la dernière version n'a rien à restaurer
  // Annuler la confirmation : rien n'est activé.
  await page.click('[data-act="p1"]');
  await page.click('.modal [data-close]:has-text("Annuler")');
  v.annulation = (await page.evaluate(() => appels)).length === 2;
  v.sans_erreur = erreurs.length === 0;
  await page.close();

  // Utilisateur non administrateur : aucun bouton d'activation.
  ({ page, erreurs } = await ouvrir(browser, 'user', JSON.parse(JSON.stringify(versions))));
  v.user_sans_activation = (await page.$('[data-act]')) === null && (await page.$$('#view-playbook tbody tr')).length === 2;
  await page.close();

  // État vide.
  ({ page, erreurs } = await ouvrir(browser, 'admin', []));
  v.vide = (await page.getAttribute('#p-vide a', 'href')) === '#comptes';
  await browser.close();
  const tout = Object.values(v).every(Boolean);
  console.log(tout ? 'OK : playbook' : 'ÉCHEC : ' + JSON.stringify(v));
  process.exit(tout ? 0 : 1);
})();
