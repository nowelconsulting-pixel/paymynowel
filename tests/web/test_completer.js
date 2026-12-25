// « À compléter » avec un dépôt simulé : carte, liens de recherche, site nettoyé et enregistré, profil LinkedIn
// refusé s'il n'est pas un lien linkedin.com, état vide. Aucun appel réseau.
// node tests/web/test_completer.js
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
    let liste = [{ personne: { id: 'p1', first_name: 'Zoé', last_name: 'Éloi', title: 'Présidente', email: '', email_status: 'guess' },
                   compte: { id: 'c1', name: 'Conseil A', location: '75002 PARIS', domain: null },
                   offre: { extrait: 'Gestionnaire de paie H/F', evidence_url: 'https://www.adzuna.fr/details/7' } }];
    GA.repo = {
      alertesOuvertes: async () => [], compterMessagesAValider: async () => 0, rendezVousProches: async () => [],
      derniereExecution: async () => null, comptesQuiMontent: async () => [], activiteArrierePlan: async () => null,
      aCompleter: async () => liste.slice(),
      noterSite: async (id, d) => { appels.push(['site', id, d]); liste[0].compte.domain = d; return { id }; },
      noterLinkedin: async (id, u) => { appels.push(['li', id, u]); liste = []; return { id }; },
    };
    GA.auth.current = () => ({ id: 'u1', nom: 'Test', role: 'admin' });
    return GA.app.enter();
  });
  await page.evaluate(() => { location.hash = '#completer'; });
  await page.waitForSelector('#view-completer h1');
  const v = {};
  const txt = await page.textContent('#view-completer');
  v.carte = /Conseil A/.test(txt) && /Zoé Éloi/.test(txt) && /Gestionnaire de paie H\/F/.test(txt);
  const liens = await page.$$eval('#view-completer a[target]', as => as.map(a => a.href));
  v.liens = liens.some(h => h.startsWith('https://www.google.com/search?q=Conseil%20A%20PARIS'))
    && liens.some(h => h.startsWith('https://www.linkedin.com/search/results/people/?keywords=Zo'));
  await page.fill('.c-site', 'pas un site');
  await page.click('.c-ok');
  v.site_refuse = (await page.evaluate(() => appels.length)) === 0;
  await page.fill('.c-site', 'https://www.Conseil-A.fr/contact');
  await page.click('.c-ok');
  await page.waitForSelector('#view-completer :text("adresse sera cherchée")');
  v.site = JSON.stringify(await page.evaluate(() => appels)) === JSON.stringify([['site', 'c1', 'conseil-a.fr']]);
  await page.fill('.c-li', 'javascript:alert(1)');
  await page.click('.c-ok');
  v.li_refuse = (await page.evaluate(() => appels.length)) === 1;
  await page.fill('.c-li', 'https://www.linkedin.com/in/zoe-eloi');
  await page.click('.c-ok');
  await page.waitForSelector('#c-vide');
  v.li = JSON.stringify((await page.evaluate(() => appels))[1]) === JSON.stringify(['li', 'p1', 'https://www.linkedin.com/in/zoe-eloi']);
  v.sans_erreur = erreurs.length === 0;
  await browser.close();
  const ko = Object.entries(v).filter(([, ok]) => !ok).map(([k]) => k);
  if (ko.length) { console.error('ÉCHEC : ' + ko.join(', '), erreurs); process.exit(1); }
  console.log('OK : à compléter');
})();
