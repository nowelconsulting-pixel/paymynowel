// Worker des études d'implantation — exécuté côté serveur par GitHub Actions (.github/workflows/etudes.yml).
//
// Il prend en charge les études « en attente » (ou « en cours » dont le bail a expiré : worker interrompu), puis les exécute
// étape par étape avec le moteur partagé js/services/etude-moteur.js. Après CHAQUE étape, l'état de reprise, la progression
// et les résultats sont enregistrés en base : une interruption n'entraîne ni perte ni doublon, la reprise repart de l'étape suivante.
//
// Connexion : variable SUPABASE_DB_URL (chaîne « Session pooler » de Supabase, secret GitHub — jamais dans le dépôt).
// Les mêmes fichiers que l'application (config, moteur, sourcing) sont chargés ici : une seule logique de calcul.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = process.env.SUPABASE_DB_URL;
const DUREE_MAX_MIN = +(process.env.WORKER_DUREE_MIN || 100);     // un run GitHub s'arrête proprement avant sa limite
const BAIL = "interval '5 minutes'";                                // sans nouvelles depuis 5 min = worker interrompu → reprise
const ESSAIS_MAX = 3;
const WORKER = `${os.hostname()}-${process.pid}`;
const debut = Date.now();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

if (!DB) { log('SUPABASE_DB_URL absent : aucune base configurée, rien à faire.'); process.exit(0); }
const local = /localhost|127\.0\.0\.1|host=\/|@\/|%2F/.test(DB);
const pool = new pg.Pool({ connectionString: DB, ssl: local ? false : { rejectUnauthorized: false }, max: 3 });
const q = (sql, params) => pool.query(sql, params);

/* ---------- Chargement du code de l'application dans Node ---------- */
const fetchReseau = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (/^https?:/i.test(u)) return fetchReseau(u, opts);
  const f = path.join(RACINE, u.replace(/^\.?\//, '').split('?')[0]);
  if (!f.startsWith(RACINE)) return new Response('', { status: 403 });
  try { return new Response(fs.readFileSync(f), { status: 200, headers: { 'content-type': 'application/json' } }); }
  catch (e) { return new Response('', { status: 404 }); }
};
globalThis.window = globalThis;
globalThis.GA = {};
for (const f of ['js/config.js', 'js/data/zones.js', 'js/services/entreprises.js', 'js/services/pipeline.js', 'js/services/moteur.js', 'js/services/sourcing.js', 'js/services/etude-moteur.js', 'js/services/exploration.js', 'js/services/exploration-moteur.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(RACINE, f), 'utf8'), { filename: f });
}
GA.svc = { today: () => new Date().toISOString().slice(0, 10) };
GA.auth = { current: () => null };

/* ---------- Accès aux données (même interface que GA.repo dans le navigateur) ---------- */
const ident = s => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error('Identifiant refusé : ' + s); return '"' + s + '"'; };
const valeur = v => (v !== null && typeof v === 'object' && !(v instanceof Date)) ? JSON.stringify(v) : (v === undefined ? null : v);
GA.repo = {
  async lister(table, { eq, order, asc } = {}) {
    const k = Object.keys(eq || {}), w = k.length ? ' where ' + k.map((c, i) => `${ident(c)} = $${i + 1}`).join(' and ') : '';
    const o = order ? ` order by ${ident(order)} ${asc ? 'asc' : 'desc'}` : '';
    return (await q(`select * from public.${ident(table)}${w}${o}`, k.map(c => eq[c]))).rows;
  },
  async inserer(table, row) {
    const k = Object.keys(row);
    return (await q(`insert into public.${ident(table)} (${k.map(ident).join(',')}) values (${k.map((_, i) => '$' + (i + 1)).join(',')}) returning *`, k.map(c => valeur(row[c])))).rows[0];
  },
  async modifier(table, id, patch, cle = 'id') {
    const k = Object.keys(patch);
    return (await q(`update public.${ident(table)} set ${k.map((c, i) => `${ident(c)} = $${i + 1}`).join(',')} where ${ident(cle)} = $${k.length + 1} returning *`, [...k.map(c => valeur(patch[c])), id])).rows[0];
  },
  async upserter(table, rows, onConflict) {
    if (!rows.length) return [];
    const cols = [...new Set(rows.flatMap(r => Object.keys(r)))], conf = onConflict.split(',').map(s => s.trim());
    const params = [], vals = rows.map(r => '(' + cols.map(c => { params.push(valeur(r[c])); return '$' + params.length; }).join(',') + ')');
    const maj = cols.filter(c => !conf.includes(c)).map(c => `${ident(c)} = excluded.${ident(c)}`).join(',');
    return (await q(`insert into public.${ident(table)} (${cols.map(ident).join(',')}) values ${vals.join(',')}
      on conflict (${conf.map(ident).join(',')}) do ${maj ? 'update set ' + maj : 'nothing'} returning *`, params)).rows;
  },
  async getParametre(cle) { const r = (await q('select valeur from public.parametres where cle = $1', [cle])).rows[0]; return r ? r.valeur : null; },
};
async function chargerStore() {
  const [sites, prospects, contacts, concurrents, seuils] = await Promise.all([
    GA.repo.lister('sites'), GA.repo.lister('prospects'), GA.repo.lister('contacts'), GA.repo.lister('concurrents'), GA.repo.getParametre('seuils')]);
  GA.store = { sites, prospects, contacts, concurrents, seuils: seuils || {}, users: [] };
}

/* ---------- File d'attente ---------- */
async function reclamer() {
  const r = await q(`with c as (
      select id from public.etudes
       where statut = 'en_attente' or (statut = 'en_cours' and (verrou_jusqu is null or verrou_jusqu < now()))
       order by coalesce(lance_le, created_at) for update skip locked limit 1)
    update public.etudes e set statut = 'en_cours', worker = $1, verrou_jusqu = now() + ${BAIL},
           demarre_le = coalesce(e.demarre_le, now()), activite_le = now(), updated_at = now()
      from c where e.id = c.id returning e.*`, [WORKER]);
  return r.rows[0] || null;
}
// Enregistre l'étape ; renvoie le statut courant (une pause demandée par l'utilisateur est respectée), ou null si le bail a été perdu.
async function enregistrer(e, prog, synthese) {
  const r = await q(`update public.etudes set etat = $2, progression = $3, synthese = coalesce($4, synthese), activite_le = now(),
      verrou_jusqu = now() + ${BAIL}, updated_at = now() where id = $1 and worker = $5 returning statut`,
    [e.id, JSON.stringify(e.etat), JSON.stringify(prog), synthese ? JSON.stringify(synthese) : null, WORKER]);
  return r.rows[0] ? r.rows[0].statut : null;
}
async function terminer(e, prog, synthese) {
  await q(`update public.etudes set statut = 'terminee', etat = $2, progression = $3, synthese = $4, termine_le = now(), activite_le = now(),
      verrou_jusqu = null, erreur = '', updated_at = now() where id = $1 and worker = $5`, [e.id, JSON.stringify(e.etat), JSON.stringify(prog), JSON.stringify(synthese), WORKER]);
}
async function liberer(e, statut) {   // fin de run : l'étude retourne en file pour le run suivant
  await q(`update public.etudes set statut = $2, verrou_jusqu = null, worker = '', updated_at = now() where id = $1 and worker = $3 and statut = 'en_cours'`, [e.id, statut, WORKER]);
}
async function echouer(e, err) {
  const msg = String(err && err.message || err).slice(0, 400);
  const r = await q(`update public.etudes set tentatives = tentatives + 1, erreur = $2, activite_le = now(), verrou_jusqu = null, worker = '',
      statut = case when tentatives + 1 >= $3 then 'echec' else 'en_attente' end, updated_at = now()
      where id = $1 returning statut, tentatives`, [e.id, msg, ESSAIS_MAX]);
  return r.rows[0];
}

/* ---------- Exécution ---------- */
async function traiter(e) {
  log(`Étude ${e.id} « ${e.nom} » prise en charge (phase : ${(e.etat && e.etat.phase) || 'début'})`);
  await chargerStore();
  e.etat = e.etat && Object.keys(e.etat).length ? e.etat : null;
  for (;;) {
    if (Date.now() - debut > DUREE_MAX_MIN * 60000) { await liberer(e, 'en_attente'); log('Durée maximale du run atteinte : étude remise en file.'); return 'temps'; }
    let r;
    try { r = await GA.etudeMoteur.pas(e); }
    catch (err) {
      const s = await echouer(e, err);
      log(`Erreur (${s && s.tentatives}/${ESSAIS_MAX}) : ${err && err.message}`);
      if (s && s.statut === 'en_attente') { await new Promise(res => setTimeout(res, 15000)); return 'reessai'; }
      return 'echec';
    }
    const prog = GA.etudeMoteur.progression(e, r.etape);
    if (r.fini) { await terminer(e, prog, r.synthese); log(`Terminée : ${prog.detectes} emplacements.`); return 'terminee'; }
    const statut = await enregistrer(e, prog, { nb: prog.detectes });
    log(`${String(prog.pct).padStart(3)} % · ${r.etape}`);
    if (statut === 'pause') { await q(`update public.etudes set verrou_jusqu = null, worker = '' where id = $1`, [e.id]); log('Pause demandée : arrêt.'); return 'pause'; }
    if (statut !== 'en_cours') { log('Étude reprise par un autre worker ou modifiée : arrêt.'); return 'perdue'; }
  }
}

async function main() {
  log(`Worker ${WORKER} démarré.`);
  let n = 0;
  for (;;) {
    if (Date.now() - debut > DUREE_MAX_MIN * 60000) break;
    const e = await reclamer();
    if (!e) break;
    n++;
    await traiter(e);
  }
  log(n ? `${n} étude(s) traitée(s).` : 'Aucune étude en attente.');
  await pool.end();
}
main().catch(async err => { console.error(err); try { await pool.end(); } catch (e) {} process.exit(1); });
