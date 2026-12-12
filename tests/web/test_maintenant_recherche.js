// Maintenant : « À surveiller » (5 comptes au plus dont la maturité monte), « En arrière-plan », « C'est tout
// pour aujourd'hui » ; recherche globale Ctrl K au clavier. Dépôt simulé, aucun réseau.
// node tests/web/test_maintenant_recherche.js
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
    const ev = (id, nom, de, vers) => ({ compte_id: id, nom, avant: { maturite: de }, apres: { maturite: vers } });
    window.requetes = [];
    GA.repo = {
      alertesOuvertes: async () => [], compterMessagesAValider: async () => 0, rendezVousProches: async () => [], derniereExecution: async () => null,
      comptesQuiMontent: async () => [
        ev('c1', 'Cabinet A', 'inconnue', 'besoin_probable'), ev('c2', 'Cabinet B', 'besoin_probable', 'pret'),
        ev('c3', 'Cabinet C', 'pret', 'besoin_exprime'),                        // recul : ignoré
        ev('c1', 'Cabinet A', 'besoin_probable', 'besoin_exprime'),             // même compte : une seule ligne
        ...[4, 5, 6, 7, 8].map(n => ev('x' + n, 'Cabinet X' + n, 'inconnue', 'besoin_probable'))],
      activiteArrierePlan: async () => ({ executions: 3, faits: 12, messages: 1 }),
      chercherComptes: async t => { requetes.push(t); return [{ id: 'c9', name: 'Conseil Neuf', siren: '123456789' }]; },
    };
    GA.auth.current = () => ({ id: 'u1', nom: 'Test', role: 'admin' });
    return GA.app.enter();
  });
  await page.waitForSelector('#n-surveiller');
  const v = {};
  v.fin_de_file = /C’est tout pour aujourd’hui/.test(await page.textContent('#view-maintenant'));
  const lignes = await page.$$eval('#n-surveiller li', l => l.map(x => x.textContent));
  v.cinq_au_plus = lignes.length === 5;
  v.plus_avance_d_abord = /Cabinet B.*prêt pour le closer/.test(lignes[0]) && /Cabinet A.*besoin exprimé/.test(lignes[1]);
  v.recul_ignore = !lignes.some(l => /Cabinet C/.test(l)) && lignes.filter(l => /Cabinet A/.test(l)).length === 1;
  v.lien_compte = (await page.getAttribute('#n-surveiller li a', 'href')) === '#compte/c2';
  const fond = await page.textContent('#n-fond');
  v.arriere_plan = /3 exécutions, 12 faits relevés, 1 message préparé/.test(fond) && (await page.getAttribute('#n-fond a', 'href')) === '#agents';

  // Ctrl K : écrans d'abord, puis comptes ; ↓ Entrée ouvre, Échap ferme.
  await page.keyboard.press('Control+k');
  await page.waitForSelector('#r-q');
  v.focus_champ = await page.evaluate(() => document.activeElement.id === 'r-q');
  await page.keyboard.type('agen');
  await page.waitForFunction(() => /Agents/.test((document.querySelector('#r-liste li') || {}).textContent || ''));
  v.ecran = /Agents/.test(await page.textContent('#r-liste li:first-child'));
  await page.fill('#r-q', 'conseil');
  await page.waitForFunction(() => /Conseil Neuf/.test((document.querySelector('#r-liste li') || {}).textContent || ''));
  v.compte = /123456789/.test(await page.textContent('#r-liste')) && requetes_ok(await page.evaluate(() => requetes));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => location.hash === '#compte/c9');
  v.ouvre = await page.evaluate(() => !document.querySelector('#r-q'));
  await page.keyboard.press('Control+k');
  await page.waitForSelector('#r-q');
  await page.keyboard.press('Escape');
  v.echap = await page.evaluate(() => !document.querySelector('#r-q'));
  await page.keyboard.press('Control+k');                                       // se rouvre après Échap
  v.rouvre = (await page.waitForSelector('#r-q', { timeout: 2000 }).catch(() => null)) !== null;
  v.sans_erreur = erreurs.length === 0;
  await browser.close();
  const ok = Object.values(v).every(Boolean);
  console.log(ok ? 'OK : maintenant et recherche' : 'ÉCHEC : ' + JSON.stringify({ v, erreurs }));
  process.exit(ok ? 0 : 1);
})();

function requetes_ok(r) { return r.length > 0 && r.every(t => t.length >= 2); }
