// File LinkedIn manuelle avec un dépôt simulé : raison, message préparé, case « fait » (clic et clavier),
// refus de la base (la case revient), lien https seulement, état vide. Aucun appel réseau ni LinkedIn.
// node tests/web/test_linkedin.js
const path = require('path');
const { chromium } = require('playwright');

async function ouvrir(browser, liste, refus) {
  const page = await browser.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../../web/index.html'));
  await page.waitForSelector('#login:not([hidden])');
  await page.evaluate(([liste, refus]) => {
    window.appels = [];
    GA.repo = {
      alertesOuvertes: async () => [], compterMessagesAValider: async () => 0, rendezVousProches: async () => [],
      derniereExecution: async () => null, comptesQuiMontent: async () => [], activiteArrierePlan: async () => null,
      fileLinkedin: async jour => { appels.push(['jour', jour]); return liste; },
      cocherLinkedin: async (id, fait, uid) => { if (refus) throw new Error('Action non autorisée ou fiche introuvable.'); appels.push([id, fait, uid]); return { id }; },
    };
    GA.auth.current = () => ({ id: 'u1', nom: 'Test', role: 'admin' });
    return GA.app.enter();
  }, [liste, refus]);
  await page.evaluate(() => { location.hash = '#linkedin'; });
  await page.waitForSelector('#view-linkedin h1');
  return { page, erreurs };
}

(async () => {
  const browser = await chromium.launch();
  const v = {};
  const liste = [
    { id: 'l1', raison: 'Recrute un gestionnaire de paie', message: 'Bonjour Marc, <b>test</b>', fait: false,
      personne: { first_name: 'Marc', last_name: 'Dupont', company: 'Conseil A', title: 'Président', linkedin_url: 'https://www.linkedin.com/in/marc' } },
    { id: 'l2', raison: 'Convention 1486 sans accord récent', message: '', fait: true,
      personne: { first_name: 'Léa', last_name: 'Petit', company: 'Conseil B', title: '', linkedin_url: 'javascript:alert(1)' } }];

  let { page, erreurs } = await ouvrir(browser, liste, false);
  const txt = await page.textContent('#view-linkedin');
  v.contenu = /Marc Dupont/.test(txt) && /Recrute un gestionnaire de paie/.test(txt) && /1 sur 2 faits/.test(txt) && /rien n’est automatisé/.test(txt);
  v.message_echappe = (await page.inputValue('#m-l1')) === 'Bonjour Marc, <b>test</b>' && (await page.$('#view-linkedin textarea b')) === null;
  v.lien = (await page.getAttribute('#view-linkedin a[target]', 'href')) === 'https://www.linkedin.com/in/marc'
    && (await page.$$('#view-linkedin a[target]')).length === 1;                     // javascript: jamais un lien
  v.jour = /^\d{4}-\d{2}-\d{2}$/.test((await page.evaluate(() => appels))[0][1]);
  await page.focus('[data-id="l1"]');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => /2 sur 2 faits/.test(document.querySelector('#li-n').textContent));
  v.coche_clavier = JSON.stringify((await page.evaluate(() => appels)).slice(1)) === JSON.stringify([['l1', true, 'u1']]);
  v.pas_de_bouton_d_envoi = (await page.$('#view-linkedin button:has-text("Envoyer")')) === null;
  v.sans_erreur = erreurs.length === 0;
  await page.close();

  // Refus de la base : la case revient et rien n'est compté.
  ({ page, erreurs } = await ouvrir(browser, liste, true));
  await page.click('[data-id="l1"]');
  await page.waitForSelector('.toast.err');
  v.refus = (await page.isChecked('[data-id="l1"]')) === false && /1 sur 2 faits/.test(await page.textContent('#li-n'));
  await page.close();

  // État vide : explication et action.
  ({ page, erreurs } = await ouvrir(browser, [], false));
  v.vide = (await page.getAttribute('#li-vide a', 'href')) === '#comptes' && /5 à 10 personnes/.test(await page.textContent('#li-vide'));
  await browser.close();
  const tout = Object.values(v).every(Boolean);
  console.log(tout ? 'OK : linkedin' : 'ÉCHEC : ' + JSON.stringify(v));
  process.exit(tout ? 0 : 1);
})();
