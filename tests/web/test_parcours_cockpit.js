// Parcours d'une journée dans le cockpit (acceptation de la phase 8, côté navigateur), avec un dépôt simulé qui
// garde son état : une alerte immédiate, un message approuvé au clavier, un rendez-vous noté, puis
// « C'est tout pour aujourd'hui ». Aucun réseau. node tests/web/test_parcours_cockpit.js
// (Côté moteur, le parcours complet découverte → envoi simulé → réponse → alerte → rendez-vous est dans
// engine/tests/test_journee_complete.py.)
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
    window.journal = [];
    const etat = {
      alertes: [{ id: 'al1', niveau: 'immediat', motif: 'Réponse de Claire Martin : « on n’est pas satisfaits de notre cabinet »', created_at: '2026-12-07T08:00:00Z' }],
      messages: [{ id: 'm1', status: 'pending_review', kind: 'sequence', step: 1, to_email: 'claire@conseil-a.fr', subject: 'Votre recrutement en paie',
        body: 'Bonjour Claire Martin,\n\nUn diagnostic paie ?', error: '', send_at: '2026-12-08T08:00:00Z',
        personne: { first_name: 'Claire', last_name: 'Martin', company: 'Conseil A', title: 'Présidente' } }],
      rdv: [{ id: 'r1', starts_at: new Date(Date.now() + 86400000).toISOString(), objectif: 'Décider d’un diagnostic', dossier_genere_le: '2026-12-07T06:00:00Z', dossier_transmission: { texte: '# Dossier — Conseil A\n- Convention 1486' },
        resultat: null, personne: { first_name: 'Claire', last_name: 'Martin', company: 'Conseil A', company_id: 'c1' } }],
    };
    GA.repo = {
      alertesOuvertes: async () => etat.alertes.slice(),
      resoudreAlerte: async id => { journal.push('alerte traitée'); etat.alertes = etat.alertes.filter(a => a.id !== id); return { id }; },
      compterMessagesAValider: async () => etat.messages.length,
      messagesAValider: async () => etat.messages.slice(),
      approuverMessage: async id => { journal.push('message approuvé'); etat.messages = etat.messages.filter(m => m.id !== id); return { id }; },
      rendezVousProches: async () => etat.rdv.filter(r => !r.resultat),
      rendezVousATransmettre: async () => etat.rdv.filter(r => !r.resultat),
      enregistrerResultat: async (id, res) => { journal.push('résultat ' + res); etat.rdv.find(r => r.id === id).resultat = res; return { id }; },
      derniereExecution: async () => new Date().toISOString().slice(0, 19),
      comptesQuiMontent: async () => [], activiteArrierePlan: async () => ({ executions: 2, faits: 5, messages: 1 }),
    };
    GA.auth.current = () => ({ id: 'u1', nom: 'Florian', role: 'admin' });
    return GA.app.enter();
  });
  const v = {};
  const texte = sel => page.textContent(sel);
  // 1. L'alerte immédiate passe en premier ; on la traite.
  await page.waitForSelector('#view-maintenant .now');
  v.alerte_en_premier = /satisfaits de notre cabinet/.test(await texte('#view-maintenant')) && /1 sur 3/.test(await texte('#view-maintenant'));
  await page.click('#n-ok');
  await page.waitForFunction(() => /1 message attend/.test(document.querySelector('#view-maintenant').textContent));
  // 2. Validation au clavier : A approuve.
  await page.click('text=Ouvrir la validation');
  await page.waitForSelector('.val-file li');
  await page.keyboard.press('a');
  await page.waitForFunction(() => journal.includes('message approuvé'));
  // 3. Le rendez-vous : le dossier, puis le résultat d'une touche.
  await page.click('#tabs a[data-v="maintenant"]');
  await page.waitForSelector('#view-maintenant .now');
  v.rdv_ensuite = /Claire Martin · Conseil A/.test(await texte('#view-maintenant')) && /Dossier de transmission prêt/.test(await texte('#view-maintenant'));
  await page.click('#tabs a[data-v="transmission"]');
  await page.waitForSelector('#t-titre');
  v.dossier = /Dossier — Conseil A/.test(await texte('#view-transmission'));
  await page.keyboard.press('1');
  await page.waitForSelector('#t-vide');
  // 4. Fin de file.
  await page.click('#tabs a[data-v="maintenant"]');
  await page.waitForFunction(() => /C’est tout pour aujourd’hui/.test(document.querySelector('#view-maintenant').textContent));
  v.fin = /1 message préparé/.test(await texte('#n-fond'));
  v.journal = JSON.stringify(await page.evaluate(() => journal)) === JSON.stringify(['alerte traitée', 'message approuvé', 'résultat bon']);
  v.sans_erreur = erreurs.length === 0;
  await browser.close();
  const ok = Object.values(v).every(Boolean);
  console.log(ok ? 'OK : parcours du cockpit' : 'ÉCHEC : ' + JSON.stringify({ v, erreurs }));
  process.exit(ok ? 0 : 1);
})();
