/* NOWEL RH — Comptes et fiche compte (phase 8 réduite) : synthèse, parcours, grille de
   qualification éditable (QA17), personnes et rôles d'achat, faits sourcés, historique.
   La maturité et la force de la relation sont calculées par le moteur, jamais déplacées à la main. */
window.GA = window.GA || {};

GA.fiche = (function () {
  const { $, esc, fmtDate, fmtDateTime, run } = GA.ui;
  const ROLES = { utilisateur: 'Utilisateur', relais: 'Relais interne', prescripteur: 'Prescripteur',
    evaluateur_economique: 'Évaluateur économique', porteur: 'Porteur du projet', decideur: 'Décideur',
    opposant: 'Opposant', expert_comptable: 'Expert-comptable' };
  const MATURITE = { inconnue: 'Inconnue', besoin_probable: 'Besoin probable', besoin_exprime: 'Besoin exprimé', pret: 'Prête pour le closer' };
  const FORCE = { aucun_contact: 'Aucun contact', contact_secondaire: 'Contact secondaire', porteur_engage: 'Porteur engagé', decideur_engage: 'Décideur engagé' };
  const CERT = { verifie: 'vérifié', probable: 'probable', hypothese: 'hypothèse' };
  const GRILLE = [['douleur', 'Douleur (dite par le prospect)'], ['declencheur', 'Déclencheur'], ['circuit_decision', 'Circuit de décision'],
    ['cout_actuel', 'Coût actuel'], ['echeance', 'Échéance']];
  const idcc = c => (Array.isArray(c.idcc) ? c.idcc : []).join(', ') || '—';
  const peutEcrire = () => { const u = GA.auth.current(); return u && (u.role === 'admin' || u.role === 'user'); };

  const ETAT = { active: 'Active', veille: 'En veille', sommeil: 'En sommeil', close: 'Close' };
  let attente = null;

  async function liste(texte) {
    const el = $('#view-comptes');
    const rows = await run(() => GA.repo.chercherComptes(texte)) || [];
    el.innerHTML = `<section class="card"><div class="card-h"><h1>Comptes</h1><span class="muted">${rows.length >= 50 ? '50 plus récents' : rows.length + ' compte' + (rows.length > 1 ? 's' : '')}</span></div>
      <input id="c-q" class="search" type="search" placeholder="Rechercher un nom ou un SIREN" aria-label="Rechercher un compte" value="${esc(texte || '')}">
      <div class="table-scroll"><table class="t"><thead><tr><th>Entreprise</th><th>Ville</th><th>SIREN</th><th>IDCC</th><th>Effectif</th><th>État</th></tr></thead><tbody>
      ${rows.map(c => `<tr><td><a href="#compte/${esc(c.id)}">${esc(c.name)}</a></td><td>${esc((c.location || '').replace(/^\d{5}\s*/, ''))}</td><td>${esc(c.siren || '')}</td>
        <td>${esc(idcc(c))} <small>${esc(CERT[c.idcc_certitude] || '')}</small></td><td>${esc(c.company_size || '')}</td><td><span class="tag etat-${esc(c.etat_relation || '')}">${esc(ETAT[c.etat_relation] || c.etat_relation || '')}</span></td></tr>`).join('')}
      </tbody></table></div>${rows.length ? '<p><button class="btn" id="c-export">Exporter la liste en Excel</button></p>' : '<p class="muted">Aucun compte trouvé. Essayez un autre nom ou un SIREN de 9 chiffres.</p>'}</section>`;
    const q = $('#c-q');
    q.oninput = () => { clearTimeout(attente); attente = setTimeout(async () => { await liste(q.value); const n = $('#c-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); };
    const ex = $('#c-export');
    if (ex) ex.onclick = () => GA.xlsx.download(GA.xlsx.workbook([{ name: 'Comptes', columns: [{ key: 'name', label: 'Entreprise', width: 32 }, { key: 'siren', label: 'SIREN' },
      { key: 'idcc', label: 'IDCC' }, { key: 'certitude', label: 'Certitude' }, { key: 'effectif', label: 'Effectif' }, { key: 'etat', label: 'État' }],
      rows: rows.map(c => ({ name: c.name, siren: c.siren || '', idcc: idcc(c), certitude: CERT[c.idcc_certitude] || '', effectif: c.company_size || '', etat: c.etat_relation || '' })) }]),
      `comptes-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  function historique(f) {
    const ev = [
      ...(f.journal || []).map(j => ({ d: j.created_at, t: `${j.entite} · ${j.type}${j.commentaire ? ' · ' + j.commentaire : ''} (${j.acteur})` })),
      ...(f.messages || []).map(m => ({ d: m.sent_at || m.created_at, t: `Message étape ${m.step} « ${m.subject} » · ${m.status}` })),
      ...(f.rdv || []).map(r => ({ d: r.starts_at, t: `Rendez-vous · ${r.objectif || ''}${r.resultat ? ' · résultat : ' + r.resultat : ''}` })),
    ].sort((a, b) => String(b.d).localeCompare(String(a.d)));
    return ev.length ? `<ul class="hist">${ev.map(e => `<li><small>${esc(fmtDateTime(e.d) || '')}</small> ${esc(e.t)}</li>`).join('')}</ul>` : '<p>Aucun historique.</p>';
  }

  async function ouvrir(id) {
    const el = $('#view-comptes');
    const f = await run(() => GA.repo.ficheCompte(id));
    if (!f) return;
    const c = f.compte, op = (f.opportunites || []).find(o => !o.close_le) || null;
    const ecrire = peutEcrire();
    el.innerHTML = `
      <section class="card"><p><a href="#comptes">← Comptes</a></p>
        <h1>${esc(c.name)}</h1>
        <p>SIREN ${esc(c.siren || '—')} · IDCC ${esc(idcc(c))} (${esc(CERT[c.idcc_certitude] || '—')}) · ${esc(c.company_size || '')} · ${esc(c.location || '')}
          ${c.source_url ? ` · <a href="${esc(c.source_url)}" target="_blank" rel="noopener">vérifier</a>` : ''}</p>
        <p>Relation : <b>${esc(c.etat_relation || 'active')}</b>${c.date_reveil ? ` · réveil le ${esc(fmtDate(c.date_reveil))}` : ''}${c.exclusion ? ` · <b>exclu (${esc(c.exclusion)})</b>` : ''}</p>
      </section>
      <section class="card"><h2>Parcours</h2>
        ${op ? `<p>Maturité : <b>${esc(MATURITE[op.maturite] || op.maturite)}</b> · Relation : <b>${esc(FORCE[op.force_relation] || op.force_relation)}</b>
          ${op.etape ? ` · Étape : <b>${esc(op.etape)}</b>` : ''}</p>
          <form id="grille" class="grille">${GRILLE.map(([k, l]) => `<label>${esc(l)}<textarea name="${k}" rows="2" ${ecrire ? '' : 'disabled'}>${esc(op[k] || '')}</textarea></label>`).join('')}
            <label>Bulletins par mois<input name="nb_bulletins" type="number" min="0" value="${op.nb_bulletins ?? ''}" ${ecrire ? '' : 'disabled'}></label>
            ${ecrire ? '<button class="btn primary" type="submit">Enregistrer la grille</button>' : ''}
            <p class="small">La maturité et la force de la relation sont recalculées par le moteur au prochain cycle.</p></form>`
          : '<p>Aucune opportunité ouverte.</p>'}
      </section>
      <section class="card"><h2>Personnes</h2>
        <table class="t"><thead><tr><th>Nom</th><th>Fonction</th><th>Rôle d'achat</th><th>Pouvoir</th><th>Influence</th><th>Engagement</th><th>Certitude</th></tr></thead><tbody>
        ${(f.personnes || []).map(p => `<tr class="${p.statut_poste === 'partie' ? 'partie' : ''}"><td>${esc(`${p.first_name || ''} ${p.last_name || ''}`.trim())}${p.principal ? ' ★' : ''}${p.statut_poste === 'partie' ? ' <small>(partie)</small>' : ''}</td>
          <td>${esc(p.title || '')}</td><td>${esc(ROLES[p.role_achat] || '—')}</td><td>${p.pouvoir ?? '—'}</td><td>${p.influence ?? '—'}</td><td>${p.engagement ?? 0}</td><td>${esc(CERT[p.certitude] || '')}</td></tr>`).join('')}
        </tbody></table></section>
      <section class="card"><h2>Faits sourcés</h2>
        <table class="t"><thead><tr><th>Fait</th><th>Valeur</th><th>Certitude</th><th>Source</th><th>Date</th></tr></thead><tbody>
        ${(f.faits || []).map(x => `<tr><td>${esc(x.signal_code)}</td><td>${esc(x.extrait || x.value_text || (x.value_num ?? ''))}</td><td>${esc(CERT[x.certitude] || '')}</td>
          <td>${/^https?:/.test(x.evidence_url || '') ? `<a href="${esc(x.evidence_url)}" target="_blank" rel="noopener">lien</a>` : esc(x.evidence_url || '')}</td><td>${esc(fmtDate(x.observed_at) || '')}</td></tr>`).join('')}
        </tbody></table></section>
      <section class="card"><h2>Historique</h2>${historique(f)}</section>`;
    const form = $('#grille');
    if (form && ecrire) form.onsubmit = async e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(form).entries());
      if (await run(() => GA.repo.enregistrerGrille(op.id, d), 'Grille enregistrée.')) ouvrir(id);
    };
  }

  return { liste, ouvrir };
})();
