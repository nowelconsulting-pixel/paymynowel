// Écran Administration avec un dépôt simulé : utilisateurs, boîtes d'envoi, oppositions (ajout validé, retrait
// confirmé), mention d'information ; réservé aux administrateurs. Aucun appel réseau.
// node tests/web/test_administration.js
const path = require('path');
const { chromium } = require('playwright');

async function ouvrir(browser, role, refus) {
  const page = await browser.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../../web/index.html'));
  await page.waitForSelector('#login:not([hidden])');
  await page.evaluate(([role, refus]) => {
    window.appels = [];
    const opp = [{ id: 'o1', kind: 'domain', value: 'refus.example', reason: 'manual', created_at: '2026-12-01T10:00:00Z' }];
    GA.repo = {
      alertesOuvertes: async () => [], compterMessagesAValider: async () => 0, rendezVousProches: async () => [], derniereExecution: async () => null,
      comptesQuiMontent: async () => [], activiteArrierePlan: async () => null,
      listUsers: async () => [{ id: 'u1', nom: 'Florian', email: 'f@example.test', role: 'admin', actif: true }, { id: 'u2', nom: 'Léa', email: 'l@example.test', role: 'user', actif: true }],
      boitesEnvoi: async () => [{ id: 'b1', address: 'florian@nowel.example', provider: 'google', state: 'active', paused_reason: '', cap_override: null, warmup_started_at: '2026-11-20T00:00:00Z' }],
      oppositions: async () => opp.map(o => ({ ...o })),
      getParametre: async () => 'NOWEL RH, 1 rue Exemple. Pour ne plus recevoir de messages, répondez STOP.',
      setParametre: async (c, v) => { appels.push(['param', c, v]); },
      updateUser: async (id, p) => { if (refus) throw new Error('Le dernier administrateur est protégé.'); appels.push(['user', id, p]); return { id }; },
      modifierBoite: async (id, p) => { appels.push(['boite', id, p]); return { id }; },
      ajouterOpposition: async (k, v) => { appels.push(['ajout', k, v]); return { id: 'o2' }; },
      retirerOpposition: async id => { appels.push(['retrait', id]); return { id }; },
    };
    GA.auth.current = () => ({ id: 'u1', nom: 'Test', role });
    return GA.app.enter();
  }, [role, refus]);
  await page.evaluate(() => { location.hash = '#administration'; });
  await page.waitForSelector('#view-administration h1, #view-administration .empty');
  return { page, erreurs };
}

(async () => {
  const browser = await chromium.launch();
  const v = {};
  let { page, erreurs } = await ouvrir(browser, 'admin', false);
  v.onglet_admin = await page.isVisible('#nav-admin');
  await page.selectOption('[data-u="u2"][data-k="role"]', 'lecture');
  await page.waitForFunction(() => appels.length === 1);
  v.role = JSON.stringify(await page.evaluate(() => appels)) === JSON.stringify([['user', 'u2', { role: 'lecture' }]]);
  await page.locator('summary:has-text("Boîtes d’envoi")').click();
  await page.fill('[data-b="b1"][data-k="cap_override"]', '15');
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => appels.length === 2);
  v.plafond = JSON.stringify((await page.evaluate(() => appels))[1]) === JSON.stringify(['boite', 'b1', { cap_override: 15 }]);
  await page.locator('summary:has-text("Oppositions")').click();
  const [telechargement] = await Promise.all([page.waitForEvent('download'), page.click('#ad-export')]);
  v.export = /^oppositions-\d{4}-\d{2}-\d{2}\.xlsx$/.test(telechargement.suggestedFilename());
  await page.selectOption('#ad-kind', 'address');
  await page.fill('#ad-val', 'pas-une-adresse');
  await page.click('#ad-opp button');
  await page.waitForSelector('.toast.err');
  v.refus_adresse = /Adresse invalide/.test(await page.textContent('.toast.err')) && (await page.evaluate(() => appels.length)) === 2
    && await page.evaluate(() => document.activeElement.id === 'ad-val');
  await page.fill('#ad-val', 'Contact@Refus.example');
  await page.click('#ad-opp button');
  await page.waitForFunction(() => appels.length === 3);
  v.ajout = JSON.stringify((await page.evaluate(() => appels))[2]) === JSON.stringify(['ajout', 'address', 'Contact@Refus.example']);
  await page.click('[data-retirer="o1"]');
  await page.click('[data-ok]');
  await page.waitForFunction(() => appels.length === 4);
  v.retrait = JSON.stringify((await page.evaluate(() => appels))[3]) === JSON.stringify(['retrait', 'o1']);
  await page.locator('summary:has-text("Réglages")').click();
  v.pied = /répondez STOP/.test(await page.inputValue('#ad-pied'));
  await page.fill('#ad-pied', 'Mention modifiée');
  await page.click('#ad-pied-ok');
  await page.waitForFunction(() => appels.length === 5);
  v.pied_enregistre = JSON.stringify((await page.evaluate(() => appels))[4]) === JSON.stringify(['param', 'pied_de_message', 'Mention modifiée']);
  v.sans_erreur = erreurs.length === 0;
  await page.close();

  // Refus de la base : le toast explique et l'écran revient à l'état réel.
  ({ page, erreurs } = await ouvrir(browser, 'admin', true));
  await page.selectOption('[data-u="u1"][data-k="role"]', 'user');
  await page.waitForSelector('.toast.err');
  v.dernier_admin = /dernier administrateur/.test(await page.textContent('.toast.err'))
    && (await page.inputValue('[data-u="u1"][data-k="role"]')) === 'admin';
  await page.close();

  // Non administrateur : pas d'onglet, écran explicatif avec une action.
  ({ page, erreurs } = await ouvrir(browser, 'user', false));
  v.onglet_cache = !(await page.isVisible('#nav-admin'));
  v.reserve = /Réservé aux administrateurs/.test(await page.textContent('#view-administration')) && (await page.getAttribute('#view-administration a', 'href')) === '#maintenant';
  await browser.close();
  const ok = Object.values(v).every(Boolean);
  console.log(ok ? 'OK : administration' : 'ÉCHEC : ' + JSON.stringify(v));
  process.exit(ok ? 0 : 1);
})();
