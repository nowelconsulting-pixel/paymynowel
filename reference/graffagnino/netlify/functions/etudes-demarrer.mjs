// Démarrage immédiat d'une étude d'implantation : déclenche le worker serveur (workflow GitHub « Études d'implantation »).
// Appelée par l'application juste après l'enregistrement d'une étude « en attente ».
// - L'appelant doit être connecté : son jeton Supabase est vérifié auprès de Supabase Auth.
// - Variable d'environnement Netlify requise : GITHUB_DISPATCH_TOKEN (jeton GitHub à portée fine, dépôt graffagnino,
//   permission « Actions : lecture et écriture »). Sans elle, l'étude démarre au prochain passage planifié (≤ 5 à 15 min).
const SUPABASE_URL = 'https://unbdwbqdivunpisxnesp.supabase.co';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_y8j2LeoDIS2HemCqIC6auw_CitjxAEx';   // clé publique (déjà présente dans js/config.js)
const DEPOT = 'nowelconsulting-pixel/graffagnino';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export default async (req) => {
  if (req.method !== 'POST') return json({ ok: false, raison: 'methode' }, 405);
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer\s+\S+/.test(auth)) return json({ ok: false, raison: 'non_connecte' }, 401);
  const u = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { authorization: auth, apikey: SUPABASE_PUBLIC_KEY } });
  if (!u.ok) return json({ ok: false, raison: 'non_connecte' }, 401);
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return json({ ok: false, raison: 'declencheur_non_configure' });
  const g = await fetch(`https://api.github.com/repos/${DEPOT}/actions/workflows/etudes.yml/dispatches`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'graffagnino-etudes' },
    body: JSON.stringify({ ref: 'main' }),
  });
  return json({ ok: g.status === 204, raison: g.status === 204 ? 'demarre' : 'github_' + g.status });
};

export const config = { path: '/api/etudes/demarrer' };
