/* Configuration du cockpit NOWEL RH (aucune logique ici).
   Phase 1 : coquille issue du socle GRAFFAGNINO ; le projet Supabase dédié à NOWEL RH sera créé
   en phase 2 (PROMPT_MAITRE § 11). Ne jamais mettre ici la clé « secret » / service_role,
   ni l'adresse ou la clé du projet Supabase de GRAFFAGNINO. */
window.GA = window.GA || {};

GA.config = {
  appName: 'NOWEL RH',
  // Projet Supabase NOWEL RH (clé « publishable » uniquement : publique par nature).
  supabaseUrl: 'https://xbxrkzlqqesojutujhef.supabase.co',
  supabaseKey: 'sb_publishable_tVJnBSXaFRqh4HYuUz4Org_bgVdEmg1',
  sessionKey: 'nrh.auth.v1',
  // API publique « Recherche d'entreprises » (data.gouv.fr) : sans clé.
  entreprisesApi: 'https://recherche-entreprises.api.gouv.fr',
};

// Pipeline du socle, appliqué seulement APRÈS la transmission au closer (PROMPT_MAITRE § 7.6).
// « Sans suite » exige un motif. Avant la transmission, la progression est calculée
// (maturité × force de la relation) : aucune étape n'est déplacée à la main.
GA.STATUTS = [
  { key: 'rendez_vous', label: 'Rendez-vous',  court: 'RDV',          color: '#1f5fbf', ordre: 1, ouvert: true },
  { key: 'proposition', label: 'Proposition',  court: 'Proposition',  color: '#7d6bd6', ordre: 2, ouvert: true },
  { key: 'negociation', label: 'Négociation',  court: 'Négociation',  color: '#f7801e', ordre: 3, ouvert: true },
  { key: 'client',      label: 'Client',       court: 'Client',       color: '#2eb886', ordre: 4, ouvert: false },
  { key: 'sans_suite',  label: 'Sans suite',   court: 'Sans suite',   color: '#9aa1ab', ordre: 5, ouvert: false },
];
GA.STATUTS_OUVERTS = GA.STATUTS.filter(s => s.ouvert).map(s => s.key);
