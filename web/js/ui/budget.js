/* NOWEL RH — Écran Budget (phase 8 réduite, décision Q10) : consommation du mois de l'API Claude,
   budget du mois, recharge (lien vers la console Anthropic), reconduction oui ou non.
   Seul un administrateur modifie le budget et la reconduction. */
window.GA = window.GA || {};

GA.budget = (function () {
  const { $, esc, run } = GA.ui;
  const CONSOLE = 'https://console.anthropic.com/settings/billing';

  // Pur (testable).
  function calculer(b) {
    const usd = (b.lignes || []).reduce((s, l) => s + Number(l.cost_usd || 0), 0);
    const eur = b.tauxUsdEur ? usd * b.tauxUsdEur : null;
    const parAgent = {};
    for (const l of b.lignes || []) parAgent[l.agent || 'autre'] = (parAgent[l.agent || 'autre'] || 0) + Number(l.cost_usd || 0);
    return { usd, eur, part: eur == null ? null : Math.min(1, eur / (b.budgetMoisEur || 1)), parAgent, parRdv: b.rendezVous ? (eur == null ? usd : eur) / b.rendezVous : null };
  }

  async function demarrer() {
    const el = $('#view-budget');
    const b = await run(() => GA.repo.budget());
    if (!b) return;
    const c = calculer(b);
    const admin = (GA.auth.current() || {}).role === 'admin';
    el.innerHTML = `<section class="card budget"><h1>Budget de l’API Claude</h1>
      <p>Consommé ce mois-ci : <b>${c.eur == null ? `${c.usd.toFixed(2)} $` : `${c.eur.toFixed(2)} €`}</b>
        ${c.eur == null ? '<small>(taux dollar-euro à renseigner : paramètre taux_usd_eur)</small>' : `<small>(${c.usd.toFixed(2)} $)</small>`}
        sur un budget de <b>${esc(String(b.budgetMoisEur))} €</b>.</p>
      ${c.part == null ? '' : `<div class="jauge"><i style="width:${Math.round(c.part * 100)}%"></i></div><p class="small">${Math.round(c.part * 100)} % du budget.</p>`}
      <p id="b-rdv">${c.parRdv == null ? 'Aucun rendez-vous obtenu ce mois-ci : pas de coût par rendez-vous.' : `Coût par rendez-vous obtenu ce mois-ci : <b>${c.parRdv.toFixed(2)} ${c.eur == null ? '$' : '€'}</b> (${b.rendezVous} rendez-vous).`}</p>
      <h2>Par agent</h2><ul>${Object.entries(c.parAgent).map(([a, v]) => `<li>${esc(a)} : ${v.toFixed(2)} $</li>`).join('') || '<li>Aucune consommation ce mois-ci.</li>'}</ul>
      <h2>Réglages</h2>
      <label>Budget du mois (€) <input id="b-mois" type="number" min="0" step="1" value="${esc(String(b.budgetMoisEur))}" ${admin ? '' : 'disabled'}></label>
      <label class="check"><input id="b-reconduction" type="checkbox" ${b.reconduction ? 'checked' : ''} ${admin ? '' : 'disabled'}> Reconduire le budget chaque mois</label>
      ${admin ? '<button class="btn primary" id="b-ok">Enregistrer</button>' : '<p class="small">Seul un administrateur modifie ces réglages.</p>'}
      <p><a class="btn" id="b-recharge" href="${CONSOLE}" target="_blank" rel="noopener">Recharger le crédit (console Anthropic)</a></p>
    </section>`;
    const ok = $('#b-ok');
    if (ok) ok.onclick = async () => {
      const mois = Number($('#b-mois').value);
      if (!(mois >= 0)) return GA.ui.toast('Budget invalide.', 'err');
      if (await run(async () => { await GA.repo.enregistrerParametre('budget_mois_eur', mois);
        await GA.repo.enregistrerParametre('budget_reconduction', $('#b-reconduction').checked); }, 'Budget enregistré.')) demarrer();
    };
  }

  return { demarrer, calculer, CONSOLE };
})();
