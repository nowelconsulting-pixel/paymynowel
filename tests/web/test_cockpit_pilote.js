// Cockpit pilote (phase 8 réduite) avec un dépôt simulé : aucun appel réseau.
// Maintenant (une intervention à la fois, la plus urgente d'abord), fiche compte (synthèse,
// personnes et rôles, faits sourcés, grille éditable, historique), Budget (consommation,
// budget, recharge, reconduction). Lancement : node tests/web/test_cockpit_pilote.js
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
    let alertes = [
      { id: 'a2', niveau: 'aujourdhui', motif: 'Réveil du compte Conseil B', created_at: '2026-12-01T08:00:00Z', compte_id: 'c2' },
      { id: 'a1', niveau: 'immediat', motif: 'Question de prix : « Combien coûterait votre service ? » (Conseil A)', created_at: '2026-12-01T09:00:00Z', compte_id: 'c1', compte: { name: 'Conseil A' } },
    ];
    let opp = { id: 'o1', maturite: 'besoin_exprime', force_relation: 'contact_secondaire', douleur: 'Bulletins en retard', declencheur: '', circuit_decision: '', cout_actuel: '', echeance: '', nb_bulletins: null, etape: null, close_le: null };
    GA.repo = {
      alertesOuvertes: async () => alertes.slice(),
      compterMessagesAValider: async () => 3,
      rendezVousProches: async () => [],
      derniereExecution: async () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 19), comptesQuiMontent: async () => [], activiteArrierePlan: async () => null,
      resoudreAlerte: async (id, uid) => { appels.push(['alerte', id, uid]); alertes = alertes.filter(a => a.id !== id); return { id }; },
      messagesAValider: async () => [], approuverMessage: async () => ({}),
      chercherComptes: async t => [{ id: 'c1', name: 'Conseil A', siren: '111111111', idcc: ['1486'], idcc_certitude: 'verifie', company_size: '10 à 19 salariés', etat_relation: 'active' }],
      ficheCompte: async id => ({
        compte: { id, name: 'Conseil A', siren: '111111111', idcc: ['1486'], idcc_certitude: 'verifie', company_size: '10 à 19 salariés', location: '75002 PARIS', etat_relation: 'active', source_url: 'https://annuaire-entreprises.data.gouv.fr/entreprise/111111111' },
        personnes: [{ id: 'p1', first_name: 'Marc', last_name: 'Dupont', title: 'Président', role_achat: 'decideur', pouvoir: 3, influence: 3, engagement: 2, principal: true, statut_poste: 'en_poste', certitude: 'probable' },
                    { id: 'p2', first_name: 'Paul', last_name: 'Martin', title: 'DAF', role_achat: 'evaluateur_economique', pouvoir: 2, influence: 2, engagement: 0, statut_poste: 'partie', certitude: 'probable' }],
        faits: [{ signal_code: 'IDCC_DECLAREE', value_text: '1486', certitude: 'verifie', evidence_url: 'https://annuaire-entreprises.data.gouv.fr/entreprise/111111111', observed_at: '2026-12-01T07:00:00Z' },
                { signal_code: 'QUESTION_PRIX', extrait: 'Combien coûterait votre service ?', certitude: 'probable', evidence_url: 'reponse:r1', observed_at: '2026-12-01T09:00:00Z' }],
        opportunites: [opp], journal: [{ created_at: '2026-12-01T07:00:00Z', entite: 'comptes', type: 'creation', acteur: 'moteur', commentaire: '' }],
        messages: [{ step: 1, subject: 'Votre recrutement en paie', status: 'sent', sent_at: '2026-12-01T08:00:00Z' }], rdv: [] }),
      enregistrerGrille: async (id, g) => { appels.push(['grille', id, g.circuit_decision, g.nb_bulletins]); opp = { ...opp, ...g }; return opp; },
      budget: async () => ({ lignes: [{ cost_usd: 4, agent: 'handler' }, { cost_usd: 1, agent: 'writer' }], budgetMoisEur: 20, reconduction: true, tauxUsdEur: 0.9, rendezVous: 3 }),
      enregistrerParametre: async (cle, v) => { appels.push(['param', cle, v]); return { cle }; },
    };
    GA.auth.current = () => ({ id: 'u-florian', nom: 'Florian', role: 'admin' });
    return GA.app.enter();
  });
  const v = {};
  // Maintenant : l'alerte immédiate d'abord, puis les messages à valider, puis le réveil.
  await page.waitForSelector('#view-maintenant .now');
  v.supervision = /Dernière exécution réussie du moteur/.test(await page.textContent('#n-sup')) && /plus de 3 h/.test(await page.textContent('#n-sup'));
  v.supervision_vide = await page.evaluate(() => GA.maintenant.supervision(null).retard === true && GA.maintenant.supervision(new Date().toISOString()).retard === false);
  v.immediat_d_abord = /Question de prix/.test(await page.textContent('#view-maintenant')) && /1 sur 3/.test(await page.textContent('#view-maintenant'));
  await page.click('#n-suiv');
  v.puis_validation = /3 messages attendent votre accord/.test(await page.textContent('#view-maintenant'));
  await page.click('#n-suiv'); await page.click('#n-suiv');   // retour à la première : la file tourne
  await page.click('#n-ok');
  await page.waitForTimeout(50);
  // Fiche compte.
  await page.evaluate(() => { location.hash = '#compte/c1'; });
  await page.waitForSelector('#grille');
  const fiche = await page.textContent('#view-comptes');
  v.fiche = /SIREN 111111111/.test(fiche) && /Décideur/.test(fiche) && /Évaluateur économique/.test(fiche) && /\(partie\)/.test(fiche)
    && /Combien coûterait votre service/.test(fiche) && /Besoin exprimé/.test(fiche) && /Votre recrutement en paie/.test(fiche);
  await page.fill('#grille textarea[name="circuit_decision"]', 'Le président décide');
  await page.fill('#grille input[name="nb_bulletins"]', '12');
  await page.click('#grille button[type="submit"]');
  await page.waitForTimeout(50);
  // Budget.
  await page.evaluate(() => { location.hash = '#budget'; });
  await page.waitForSelector('#b-recharge');
  const budget = await page.textContent('#view-budget');
  v.cout_par_rdv = /Coût par rendez-vous obtenu ce mois-ci : 1\.50 € \(3 rendez-vous\)/.test(budget.replace(/\s+/g, ' '));
  v.budget = /4\.50 €/.test(budget) && /20 €/.test(budget) && /23 %/.test(budget)
    && (await page.getAttribute('#b-recharge', 'href')) === 'https://console.anthropic.com/settings/billing';
  await page.uncheck('#b-reconduction');
  await page.fill('#b-mois', '25');
  await page.click('#b-ok');
  await page.waitForTimeout(50);
  const appels = await page.evaluate(() => appels);
  v.appels = JSON.stringify(appels) === JSON.stringify([
    ['alerte', 'a1', 'u-florian'], ['grille', 'o1', 'Le président décide', '12'],
    ['param', 'budget_mois_eur', 25], ['param', 'budget_reconduction', false]]);
  v.sans_erreur = erreurs.length === 0;
  await browser.close();
  const ok = Object.values(v).every(Boolean);
  console.log(ok ? 'OK : cockpit pilote' : 'ÉCHEC : ' + JSON.stringify({ v, appels, erreurs }));
  process.exit(ok ? 0 : 1);
})();
