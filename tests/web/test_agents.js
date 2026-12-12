// Écran Agents avec un dépôt simulé : exécutions, erreurs, dernière réussie, pause globale (admin seulement),
// état vide. Aucun appel réseau. node tests/web/test_agents.js
const path = require('path');
const { chromium } = require('playwright');

async function ouvrir(browser, role, execs, pauseInitiale) {
  const page = await browser.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../../web/index.html'));
  await page.waitForSelector('#login:not([hidden])');
  await page.evaluate(([role, execs, p]) => {
    window.appels = []; window.etat = p;
    GA.repo = {
      alertesOuvertes: async () => [], compterMessagesAValider: async () => 0, rendezVousProches: async () => [],
      derniereExecution: async () => execs.some(e => e.status === 'completed') ? '2026-12-02T06:05:00Z' : null, comptesQuiMontent: async () => [], activiteArrierePlan: async () => null,
      executionsRecentes: async () => execs, pauseEnvois: async () => etat,
      definirPauseEnvois: async (pause, motif) => { appels.push([pause, motif]); etat = pause ? (motif || 'pause manuelle') : ''; return true; },
    };
    GA.auth.current = () => ({ id: 'u1', nom: 'Test', role });
    return GA.app.enter();
  }, [role, execs, pauseInitiale]);
  await page.evaluate(() => { location.hash = '#agents'; });
  await page.waitForSelector('#view-agents h1');
  return { page, erreurs };
}

(async () => {
  const browser = await chromium.launch();
  const v = {};
  const execs = [
    { id: 'e3', stage: 'sourcer', agent: 'sourcer', status: 'failed', records: 0, error: 'Délai dépassé (Adzuna)', started_at: '2026-12-02T09:00:00Z', ended_at: '2026-12-02T09:01:00Z' },
    { id: 'e2', stage: 'cycle', agent: 'cycle', status: 'completed', records: 12, error: '', started_at: '2026-12-02T06:00:00Z', ended_at: '2026-12-02T06:05:00Z' },
    { id: 'e1', stage: 'cycle', agent: 'cycle', status: 'completed', records: 9, error: '', started_at: '2026-12-01T06:00:00Z', ended_at: '2026-12-01T06:05:00Z' }];

  // Administrateur : exécutions, erreur, dernière réussie, pause avec motif puis reprise.
  let { page, erreurs } = await ouvrir(browser, 'admin', execs, '');
  const txt = await page.textContent('#view-agents');
  v.executions = /Réussie/.test(txt) && /En erreur/.test(txt) && (await page.$$('#view-agents tbody tr')).length === 3;
  v.erreur = /Délai dépassé \(Adzuna\)/.test(await page.textContent('#a-erreurs'));
  const ok = await page.textContent('#a-ok');
  v.derniere_ok = /Dernière exécution réussie/.test(ok) && /2 déc/.test(ok);
  await page.click('#a-pauser');
  await page.fill('#a-motif', 'Contrôle des messages');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#a-reprendre');
  const bandeau = await page.textContent('#a-pause');
  v.pause = /en pause/.test(bandeau) && /Contrôle des messages/.test(bandeau)
    && JSON.stringify(await page.evaluate(() => appels)) === JSON.stringify([[true, 'Contrôle des messages']]);
  v.focus_apres = await page.evaluate(() => document.activeElement.id === 'a-reprendre');
  await page.click('#a-reprendre');
  await page.waitForSelector('#a-pauser');
  v.reprise = JSON.stringify(await page.evaluate(() => appels)) === JSON.stringify([[true, 'Contrôle des messages'], [false, '']]);
  v.sans_erreur = erreurs.length === 0;
  await page.close();

  // Utilisateur non administrateur : voit l'état, aucun bouton.
  ({ page, erreurs } = await ouvrir(browser, 'user', execs, 'pause manuelle'));
  v.user_sans_bouton = (await page.$('#a-reprendre')) === null && (await page.$('#a-pauser')) === null
    && /en pause/.test(await page.textContent('#a-pause'));
  await page.close();

  // État vide : explication et action.
  ({ page, erreurs } = await ouvrir(browser, 'admin', [], ''));
  v.vide = (await page.getAttribute('#a-vide a', 'href')) === '#maintenant' && /Aucune exécution réussie/.test(await page.textContent('#a-ok'));
  v.vide_sans_erreur = erreurs.length === 0;
  await browser.close();
  const tout = Object.values(v).every(Boolean);
  console.log(tout ? 'OK : agents' : 'ÉCHEC : ' + JSON.stringify(v));
  process.exit(tout ? 0 : 1);
})();
