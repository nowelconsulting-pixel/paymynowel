/* Outils d'interface partagés (même rôle et mêmes noms que GA.ui de GRAFFAGNINO) + composants NOWEL RH. */
window.GA = window.GA || {};

GA.ui = (function () {
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

  function fmtDate(d) {
    if (!d) return '';
    const [y, m, j] = String(d).slice(0, 10).split('-').map(Number);
    return j + ' ' + MOIS[m - 1] + (y !== new Date().getFullYear() ? ' ' + y : '');
  }
  function fmtHeure(iso) { const d = new Date(iso); return String(d.getHours()).padStart(2, '0') + 'h' + String(d.getMinutes()).padStart(2, '0'); }
  function fmtRel(iso) {
    if (!iso) return '';
    const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (min < 1) return 'à l’instant';
    if (min < 60) return 'il y a ' + min + ' min';
    if (min < 60 * 24) return 'il y a ' + Math.floor(min / 60) + ' h';
    if (min < 60 * 48) return 'hier ' + fmtHeure(iso);
    return fmtDate(iso);
  }
  function fmtJour(d) { const x = d ? new Date(d) : new Date(); return JOURS[x.getDay()] + ' ' + x.getDate() + ' ' + MOIS[x.getMonth()]; }
  const echeance = d => {
    if (!d) return '';
    const j = Math.round((new Date(d) - new Date(GA.pipe.today())) / 86400000);
    if (j === 0) return 'aujourd’hui'; if (j === 1) return 'demain'; if (j === -1) return 'hier';
    return j < 0 ? 'il y a ' + (-j) + ' j' : 'dans ' + j + ' j';
  };

  const initials = n => String(n || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const pill = (txt, color, cls) => `<span class="pill ${cls || ''}" style="--c:${color}">${esc(txt)}</span>`;
  const statutPill = k => { const s = GA.pipe.statut(k); return pill(s.label, s.color); };
  const idccChip = k => GA.IDCC[k] ? `<span class="idcc" style="--c:${GA.IDCC[k].color}" title="${esc(GA.IDCC[k].label)}">${esc(k)}<i>${esc(GA.IDCC[k].court)}</i></span>` : '<span class="muted">—</span>';
  const cert = k => { const c = GA.CERTITUDES[k] || GA.CERTITUDES.inconnu; return `<span class="cert" style="--c:${c.color}" title="Niveau de confiance">${esc(c.label)}</span>`; };
  const enrich = k => { const c = GA.ENRICHISSEMENT[k] || GA.ENRICHISSEMENT.a_faire; return `<span class="dot-l" style="--c:${c.color}">${esc(c.label)}</span>`; };
  const prio = p => { const c = GA.pipe.classe(p); return `<span class="prio prio-${c}" title="Priorité (ordre de traitement, calculé selon les pondérations de la Stratégie)">${c}</span>`; };
  const AGENT_ICON = { claude: '✳', sellbird: '◎', qualif: '◇', redac: '✎', reponses: '↩' };
  function acteur(id) {
    if (AGENT_ICON[id]) return `<span class="actor ag-${id}"><b>${AGENT_ICON[id]}</b>${esc(GA.agents.nom(id))}</span>`;
    const u = GA.repo.lister('users').find(x => x.id === id);
    return `<span class="actor human"><b>${esc(initials(u ? u.nom : '?'))}</b>${esc(u ? u.nom : id)}</span>`;
  }
  function scoreBars(p, compact) {
    const s = p.score || {};
    return `<div class="dims ${compact ? 'compact' : ''}">${GA.DIMENSIONS.map(d => {
      const v = s[d.key] || [0, 'inconnu'], c = GA.CERTITUDES[v[1]] || GA.CERTITUDES.inconnu;
      return `<div class="dim" title="${esc(d.label)} : ${v[0]}/100 — ${esc(c.label)}"><span class="dl">${esc(compact ? d.court : d.label)}</span>
        <span class="bar"><i style="width:${v[0]}%;--c:${v[0] >= 80 ? 'var(--green)' : v[0] >= 60 ? 'var(--blue)' : 'var(--grey)'}"></i></span>
        ${compact ? '' : `<span class="dv">${v[0]}</span>${cert(v[1])}`}</div>`;
    }).join('')}</div>`;
  }

  function toast(msg, kind) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = msg;
    $('#toasts').appendChild(el);
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3000);
  }
  function run(fn, okMsg) {
    try { const r = fn(); if (okMsg) toast(okMsg, 'ok'); return r; }
    catch (e) { toast(e.message || String(e), 'err'); return undefined; }
  }
  function modal(title, body, opts) {
    opts = opts || {};
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal ${opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-h"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Fermer">✕</button></div>
      <div class="modal-b">${body}</div>${opts.foot ? `<div class="modal-f">${opts.foot}</div>` : ''}</div>`;
    $('#modal-root').appendChild(wrap);
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
    $$('[data-close]', wrap).forEach(b => b.onclick = close);
    const f = $('input,select,textarea', wrap); if (f) setTimeout(() => f.focus(), 30);
    return { el: wrap, close };
  }
  function confirmBox(title, texte, okLabel, onOk) {
    const m = modal(title, `<p>${texte}</p>`, { foot: `<button class="btn" data-close>Annuler</button><button class="btn primary" data-ok>${esc(okLabel)}</button>` });
    $('[data-ok]', m.el).onclick = () => { m.close(); onOk(); };
  }
  // Onglets simples : <div class="tabs" data-tabs="nom"><button data-tab="x">…
  function tabs(root, onChange) {
    $$('[data-tab]', root).forEach(b => b.onclick = () => { $$('[data-tab]', root).forEach(x => x.classList.toggle('on', x === b)); onChange(b.dataset.tab); });
  }
  const opts = (list, sel, vide) => (vide ? `<option value="">${esc(vide)}</option>` : '') + list.map(o => `<option value="${esc(o.key)}" ${o.key === sel ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  const label = (list, k) => (list.find(o => o.key === k) || { label: k || '—' }).label;
  const nl2br = t => esc(t).replace(/\n/g, '<br>');

  return { esc, $, $$, fmtDate, fmtHeure, fmtRel, fmtJour, echeance, initials, pill, statutPill, idccChip, cert, enrich, prio, acteur, scoreBars,
    toast, run, modal, confirmBox, tabs, opts, label, nl2br };
})();
