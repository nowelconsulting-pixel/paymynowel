/* Configuration et référentiels métier NOWEL RH (aucune logique ici).
   Même rôle que js/config.js de GRAFFAGNINO : listes adaptées selon docs/CRM-MODELE/09-EXEMPLE-NOWEL-RH.md.
   MAQUETTE : aucune URL Supabase, aucune clé, aucun appel réseau. */
window.GA = window.GA || {};
GA.views = GA.views || {};   // registre des écrans (rempli par js/ui/*-view.js)

GA.config = {
  appName: 'NOWEL RH · Prospection',
  promesse: 'La Paie Augmentée',
  maquette: true,            // bandeau « maquette », envois simulés
  sessionKey: 'nr.maquette.v1',
};

// Pipeline Nowel RH (doc 09, § 6). Mêmes propriétés que GA.STATUTS de GRAFFAGNINO.
GA.STATUTS = [
  { key: 'a_qualifier', label: 'À qualifier',               court: 'À qualifier', color: '#8a94a3', ordre: 1, ouvert: true },
  { key: 'cible',       label: 'Cible confirmée',           court: 'Cible',       color: '#5b6fd6', ordre: 2, ouvert: true },
  { key: 'contact',     label: 'Interlocuteur identifié',   court: 'Contact',     color: '#2f80c8', ordre: 3, ouvert: true },
  { key: 'echange',     label: 'Premier échange',           court: 'Échange',     color: '#1f5fbf', ordre: 4, ouvert: true },
  { key: 'rdv',         label: 'Rendez-vous de découverte', court: 'RDV',         color: '#0f8a8a', ordre: 5, ouvert: true },
  { key: 'proposition', label: 'Proposition envoyée',       court: 'Proposition', color: '#e8771a', ordre: 6, ouvert: true },
  { key: 'negociation', label: 'Négociation',               court: 'Négociation', color: '#c96410', ordre: 7, ouvert: true },
  { key: 'client',      label: 'Client',                    court: 'Client',      color: '#1a8f5c', ordre: 8, ouvert: false },
  { key: 'perdu',       label: 'Sans suite',                court: 'Sans suite',  color: '#9aa1ab', ordre: 9, ouvert: false },
];
GA.STATUTS_OUVERTS = GA.STATUTS.filter(s => s.ouvert).map(s => s.key);

GA.MOTIFS_ABANDON = [
  { key: 'satisfait',   label: 'Satisfait du prestataire actuel' },
  { key: 'prix',        label: 'Prix' },
  { key: 'engagement',  label: 'Engagement en cours' },
  { key: 'interne',     label: 'Paie gardée en interne' },
  { key: 'injoignable', label: 'Injoignable' },
  { key: 'hors_cible',  label: 'Hors cible' },
  { key: 'autre',       label: 'Autre' },
];
GA.RAISONS_BLOCAGE = [
  { key: 'engagement',   label: 'Engagement en cours jusqu’à une date' },
  { key: 'reporte',      label: 'Décision reportée' },
  { key: 'indisponible', label: 'Interlocuteur absent' },
  { key: 'autre',        label: 'Autre' },
];
GA.ROLES_CONTACT = [
  { key: 'dirigeant',          label: 'Dirigeant' },
  { key: 'raf',                label: 'RAF' },
  { key: 'drh',                label: 'DRH' },
  { key: 'responsable_paie',   label: 'Responsable paie' },
  { key: 'expert_comptable',   label: 'Expert-comptable' },
  { key: 'assistant_direction',label: 'Assistant(e) de direction' },
  { key: 'autre',              label: 'Autre' },
];
GA.POUVOIRS = [
  { key: 'decideur',     label: 'Décideur' },
  { key: 'prescripteur', label: 'Prescripteur' },
  { key: 'sans_pouvoir', label: 'Sans pouvoir décisionnel' },
  { key: 'a_confirmer',  label: 'À confirmer' },
];
GA.INTERETS = [
  { key: 'non_exprime',    label: 'Non exprimé',    color: '#8a94a3' },
  { key: 'reserve',        label: 'Réservé',        color: '#c96410' },
  { key: 'interesse',      label: 'Intéressé',      color: '#1f5fbf' },
  { key: 'tres_interesse', label: 'Très intéressé', color: '#1a8f5c' },
];
GA.TYPES_ECHANGE = [
  { key: 'appel',  label: 'Appel',       icon: '☎' },
  { key: 'email',  label: 'E-mail',      icon: '✉' },
  { key: 'rdv',    label: 'Rendez-vous', icon: '◷' },
  { key: 'note',   label: 'Note',        icon: '✎' },
  { key: 'proposition', label: 'Proposition', icon: '€' },
];

// Extensions NOWEL RH (doc 09 : « à développer ») — représentées sans présumer de l'implémentation.
GA.IDCC = {
  '1486': { court: 'Syntec', label: 'IDCC 1486 · Syntec-Cinov', color: '#1f5fbf' },
  '3043': { court: 'Propreté', label: 'IDCC 3043 · Propreté et services associés', color: '#0f8a8a' },
};
GA.TRANCHES_EFFECTIF = [
  { key: '11', label: '10 à 19 salariés' },
  { key: '12', label: '20 à 49 salariés' },
];
GA.PAIE_ORGANISATION = [
  { key: 'interne',          label: 'Internalisée' },
  { key: 'expert_comptable', label: 'Expert-comptable' },
  { key: 'prestataire',      label: 'Autre prestataire' },
  { key: 'inconnue',         label: 'Inconnue' },
];
GA.PAIE_IRRITANTS = [
  { key: 'retards',        label: 'Retards' },
  { key: 'erreurs',        label: 'Erreurs' },
  { key: 'cout',           label: 'Coût' },
  { key: 'charge_interne', label: 'Charge interne' },
  { key: 'reglementation', label: 'Réglementation' },
];
GA.PAIE_COMPLEXITE = [
  { key: 'simple',  label: 'Simple' },
  { key: 'moyenne', label: 'Moyenne' },
  { key: 'forte',   label: 'Forte' },
];
// Certitude : même vocabulaire que lieu_acteurs.certitude (doc 02, § 8).
GA.CERTITUDES = {
  verifie:   { label: 'Vérifié',   color: '#1a8f5c' },
  probable:  { label: 'Probable',  color: '#1f5fbf' },
  hypothese: { label: 'Hypothèse', color: '#c96410' },
  inconnu:   { label: 'Inconnu',   color: '#9aa1ab' },
};
GA.ENRICHISSEMENT = {
  complet:  { label: 'Complet',  color: '#1a8f5c' },
  partiel:  { label: 'Partiel',  color: '#c96410' },
  en_cours: { label: 'En cours', color: '#1f5fbf' },
  a_faire:  { label: 'À faire',  color: '#9aa1ab' },
  echec:    { label: 'Bloqué',   color: '#d0402b' },
};
// Scoring multidimensionnel (doc 09, § 9) : dimensions séparées, chacune avec sa certitude.
GA.DIMENSIONS = [
  { key: 'adequation', label: 'Adéquation à la cible', court: 'Cible' },
  { key: 'complexite', label: 'Complexité de la paie',  court: 'Paie' },
  { key: 'moment',     label: 'Moment favorable',       court: 'Moment' },
  { key: 'acces',      label: 'Accès au décideur',      court: 'Accès' },
  { key: 'qualite',    label: 'Qualité des informations', court: 'Infos' },
];
GA.QUALIF_REPONSE = {
  rdv:           { label: 'RDV accepté',     color: '#1a8f5c' },
  interesse:     { label: 'Intéressé',       color: '#1f5fbf' },
  question:      { label: 'Question',        color: '#5b6fd6' },
  pas_maintenant:{ label: 'Pas maintenant',  color: '#c96410' },
  objection:     { label: 'Objection',       color: '#c96410' },
  refus:         { label: 'Refus',           color: '#d0402b' },
  absence:       { label: 'Absence',         color: '#9aa1ab' },
};
GA.MOTIFS_REJET_EMAIL = [
  'Angle commercial inadapté', 'Mauvais destinataire', 'Ton trop commercial', 'Information inexacte',
  'Entreprise hors cible', 'Moment mal choisi', 'Autre',
];
GA.ROLES = [ { key: 'admin', label: 'Administrateur' }, { key: 'user', label: 'Commercial' }, { key: 'lecture', label: 'Lecture seule' } ];
