/* Point d'entrée unique vers les données. L'interface n'appelle que GA.repo.
   NOWEL RH : tant que le projet Supabase dédié n'est pas renseigné dans js/config.js
   (phase 2), GA.repo vaut null et l'application l'annonce au lieu de planter. */
window.GA = window.GA || {};

GA.repo = (function () {
  if (!window.supabase || !GA.createSupabaseRepository) throw new Error('Bibliothèque Supabase non chargée.');
  if (!GA.config.supabaseUrl || !GA.config.supabaseKey) return null;
  const client = window.supabase.createClient(GA.config.supabaseUrl, GA.config.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: GA.config.sessionKey },
  });
  return GA.createSupabaseRepository(client);
})();
