/**
 * NASA Human Research Program (HRP) context: the five hazards of human spaceflight (RIDGE)
 * and the 17 HRP human health risks, worded in plain French and linked to what OrVitals
 * measures. Every sentence comes from the cited NASA / CSA page; nothing here is a clinical
 * threshold, and the app never turns these risks into a judgement on the astronaut.
 *
 * The hazards attached to each risk are OrVitals' reading of the hazards page (the risks page
 * lists no hazard per risk): they only order the "Risques de mission" screen.
 */

export type SourceId =
  | "hrp-hazards"
  | "hrp-risks"
  | "hrp-research"
  | "csa-radiation"
  | "csa-body"
  | "csa-experiments"
  | "csa-why";

export type Source = { publisher: "NASA" | "ASC"; label: string; url: string };

export const SOURCES: Record<SourceId, Source> = {
  "hrp-hazards": {
    publisher: "NASA",
    label: "Les cinq dangers du vol spatial habité",
    url: "https://www.nasa.gov/hrp/hazards/",
  },
  "hrp-risks": {
    publisher: "NASA",
    label: "Risques pour la santé humaine",
    url: "https://www.nasa.gov/hrp/risks/",
  },
  "hrp-research": {
    publisher: "NASA",
    label: "Recherches HRP en cours",
    url: "https://www.nasa.gov/hrp/ongoing-hrp-research/",
  },
  "csa-radiation": {
    publisher: "ASC",
    label: "Surveiller la radiation pour protéger la santé des astronautes (2026)",
    url: "https://www.asc-csa.gc.ca/eng/news/articles/2026/2026-02-26-monitoring-radiation-astronaut-health.asp",
  },
  "csa-body": {
    publisher: "ASC",
    label: "Les effets de l’espace sur le corps humain (infographie)",
    url: "https://www.asc-csa.gc.ca/eng/multimedia/search/image/8056",
  },
  "csa-experiments": {
    publisher: "ASC",
    label: "Expériences à bord de la Station spatiale",
    url: "https://www.asc-csa.gc.ca/eng/iss/science/experiments.asp",
  },
  "csa-why": {
    publisher: "ASC",
    label: "Pourquoi réalise-t-on des expériences scientifiques dans l’espace ?",
    url: "https://www.asc-csa.gc.ca/fra/iss/science/pourquoi-realise-t-on-des-experiences-scientifiques-dans-l-espace.asp",
  },
};

/* ---------- Hazards (RIDGE) ---------- */

export type HazardId = "radiation" | "isolation" | "distance" | "gravity" | "environment";

export type Hazard = {
  id: HazardId;
  /** Letter of the RIDGE acronym. */
  letter: "R" | "I" | "D" | "G" | "E";
  name: string;
  summary: string;
  source: SourceId;
};

export const HAZARDS: Hazard[] = [
  {
    id: "radiation",
    letter: "R",
    name: "Radiation spatiale",
    summary: "L’un des aspects les plus dangereux du vol spatial.",
    source: "hrp-hazards",
  },
  {
    id: "isolation",
    letter: "I",
    name: "Isolement et confinement",
    summary: "Vivre longtemps dans un espace réduit pèse sur le comportement et le travail d’équipe.",
    source: "hrp-hazards",
  },
  {
    id: "distance",
    letter: "D",
    name: "Distance de la Terre",
    summary: "Plus on s’éloigne, plus le ravitaillement, les instructions et les soins médicaux sont difficiles à obtenir.",
    source: "hrp-hazards",
  },
  {
    id: "gravity",
    letter: "G",
    name: "Champs de gravité",
    summary: "Muscles, os, oreille interne et organes doivent s’adapter à chaque changement de gravité, retour sur Terre compris.",
    source: "hrp-hazards",
  },
  {
    id: "environment",
    letter: "E",
    name: "Environnement fermé et hostile",
    summary: "Température, pression, éclairage, bruit et microbes de l’habitat influencent la santé.",
    source: "hrp-hazards",
  },
];

export const HAZARD_BY_ID: Record<HazardId, Hazard> = Object.fromEntries(HAZARDS.map((h) => [h.id, h])) as Record<
  HazardId,
  Hazard
>;

/* ---------- Risks ---------- */

export type RiskCategory = "physiology" | "behavior" | "radiation";

export const RISK_CATEGORIES: { id: RiskCategory; label: string; nasaLabel: string }[] = [
  { id: "physiology", label: "Physiologie humaine", nasaLabel: "Human Physiology" },
  { id: "behavior", label: "Comportement et facteurs humains", nasaLabel: "Behavioral Performance and Human Factors" },
  { id: "radiation", label: "Radiation spatiale", nasaLabel: "Space Radiation" },
];

export type RiskId =
  | "immune"
  | "sensorimotor"
  | "cardiovascular"
  | "decompression"
  | "microbiome"
  | "hypoxia"
  | "nutrition"
  | "eva"
  | "fitness"
  | "sans"
  | "bone"
  | "behavior"
  | "teamwork"
  | "sleep"
  | "systems"
  | "dynamic-loads"
  | "radiation-cancer";

/** A sourced fact or study shown under "Ce que dit la recherche". */
export type Finding = { text: string; source: SourceId };
export type Study = { name: string; summary: string; source: SourceId };

/**
 * How OrVitals follows the risk:
 * - `tracked`: measured in the app (the risk screen shows the live status of `metrics`);
 * - `partial`: only part of the risk is measured (e.g. hydration and body mass, not the diet);
 * - `medical`: followed by the medical team (exams), not by OrVitals;
 * - `out_of_scope`: operational risk outside OrVitals.
 */
export type RiskTracking =
  | { kind: "tracked" | "partial"; metrics: string[]; href: string; inApp: string }
  | { kind: "medical" | "out_of_scope" };

export type Risk = {
  id: RiskId;
  name: string;
  /** Title of the risk on nasa.gov/hrp/risks. */
  nasaName: string;
  category: RiskCategory;
  hazards: HazardId[];
  /** One plain sentence (NASA HRP risks page). */
  summary: string;
  /** NASA marks it as its leading spaceflight-related health risk. */
  lead?: boolean;
  findings: Finding[];
  research: Study[];
  tracking: RiskTracking;
};

export const RISKS: Risk[] = [
  /* Behavioral Performance and Human Factors */
  {
    id: "sleep",
    name: "Sommeil insuffisant et horaires irréguliers",
    nasaName: "Inadequate Sleep and Irregular Schedules",
    category: "behavior",
    hazards: ["isolation", "environment"],
    summary: "Perte de sommeil chronique, charge de travail constante et horloge interne perturbée.",
    findings: [],
    research: [
      {
        name: "ARCHeR · Artemis II",
        summary: "Un actimètre porté au poignet mesure les mouvements, le sommeil et l’exposition à la lumière en espace lointain.",
        source: "hrp-research",
      },
    ],
    tracking: {
      kind: "tracked",
      metrics: ["Durée de sommeil", "Qualité ressentie"],
      href: "/sommeil",
      inApp: "La montre mesure chaque nuit, comparée à votre propre habitude ; la qualité ressentie vient du questionnaire.",
    },
  },
  {
    id: "behavior",
    name: "Changements de comportement et santé mentale",
    nasaName: "Behavioral Changes and Psychiatric Disorders",
    category: "behavior",
    hazards: ["isolation", "radiation", "distance"],
    summary: "L’isolement, la radiation, l’éloignement de la Terre et d’autres facteurs de stress pèsent sur la santé mentale de l’équipage.",
    findings: [],
    research: [
      {
        name: "Standard Measures",
        summary: "Mesures physiologiques et psychologiques standardisées, identiques d’une mission à l’autre.",
        source: "hrp-research",
      },
      { name: "C-STARS · ASC", summary: "Étude canadienne sur le bien-être mental.", source: "csa-experiments" },
    ],
    tracking: {
      kind: "tracked",
      metrics: ["Humeur", "Fatigue", "Stress"],
      href: "/sommeil",
      inApp: "Le questionnaire quotidien suit votre humeur, votre fatigue et votre stress.",
    },
  },
  {
    id: "teamwork",
    name: "Travail d’équipe insuffisant",
    nasaName: "Inadequate Teamwork",
    category: "behavior",
    hazards: ["isolation"],
    summary: "Difficulté à fonctionner en équipe lors d’un isolement prolongé : malentendus, tensions.",
    findings: [
      {
        text: "Les équipages sont sélectionnés, entraînés et soutenus pour travailler ensemble pendant des mois, voire des années.",
        source: "hrp-hazards",
      },
    ],
    research: [],
    tracking: { kind: "out_of_scope" },
  },
  {
    id: "systems",
    name: "Soutien insuffisant aux opérations",
    nasaName: "Inadequate Systems Operations Support",
    category: "behavior",
    hazards: ["distance"],
    summary: "Manque d’information, de formation ou d’aide quand un logiciel, un véhicule ou un autre système tombe en panne.",
    findings: [],
    research: [],
    tracking: { kind: "out_of_scope" },
  },
  {
    id: "dynamic-loads",
    name: "Blessures dues aux charges dynamiques",
    nasaName: "Injury from Dynamic Loads",
    category: "behavior",
    hazards: ["gravity"],
    summary: "Risque de blessure pendant les phases d’atterrissage.",
    findings: [],
    research: [
      {
        name: "Spacecraft Occupant Protection",
        summary: "Inconfort de l’équipage à la rentrée, croisant questionnaires et capteurs du vaisseau.",
        source: "hrp-research",
      },
    ],
    tracking: { kind: "out_of_scope" },
  },

  /* Human Physiology */
  {
    id: "cardiovascular",
    name: "Adaptations cardiovasculaires",
    nasaName: "Cardiovascular Adaptations",
    category: "physiology",
    hazards: ["gravity"],
    summary: "L’apesanteur modifie la circulation du sang et le travail du cœur et des vaisseaux, ce qui pourrait augmenter le risque d’événement cardiovasculaire.",
    findings: [
      {
        text: "Les vaisseaux sanguins se rigidifient et vieillissent plus vite ; une résistance à l’insuline peut apparaître.",
        source: "csa-body",
      },
    ],
    research: [
      {
        name: "Venous Haemostasis",
        summary: "Échographies pour étudier le flux sanguin et la coagulation.",
        source: "hrp-research",
      },
      { name: "Vascular Aging · ASC", summary: "Santé du cœur et des vaisseaux.", source: "csa-experiments" },
    ],
    tracking: {
      kind: "tracked",
      metrics: ["Fréquence cardiaque", "Pression artérielle"],
      href: "/vitals",
      inApp: "Fréquence cardiaque et pression artérielle sont comparées à votre propre plage habituelle.",
    },
  },
  {
    id: "fitness",
    name: "Baisse de la condition physique",
    nasaName: "Reduced Cardiorespiratory and Musculoskeletal Fitness",
    category: "physiology",
    hazards: ["gravity"],
    summary: "Perte de densité osseuse, de force musculaire et de performance du cœur et des vaisseaux.",
    findings: [
      {
        text: "Les muscles perdent masse et force, les réflexes ralentissent et l’exercice est moins efficace dans l’espace.",
        source: "csa-body",
      },
    ],
    research: [
      { name: "Zero T2", summary: "Santé et performance de l’exercice sans tapis de course.", source: "hrp-research" },
      { name: "AstroFit · ASC", summary: "Force et muscles, sur Terre et dans l’espace.", source: "csa-experiments" },
    ],
    tracking: {
      kind: "tracked",
      metrics: ["Minutes d’exercice", "Récupération cardiaque"],
      href: "/activite",
      inApp: "Vos minutes d’exercice et la récupération de votre cœur après l’effort sont suivies chaque jour.",
    },
  },
  {
    id: "hypoxia",
    name: "Hypoxie",
    nasaName: "Hypoxia",
    category: "physiology",
    hazards: ["environment"],
    summary: "Léger manque d’oxygène dans les tissus, effet secondaire des mesures qui évitent l’accident de décompression en sortie extravéhiculaire.",
    findings: [],
    research: [],
    tracking: {
      kind: "tracked",
      metrics: ["Saturation O₂"],
      href: "/vitals",
      inApp: "Votre saturation en oxygène est comparée à votre propre plage habituelle.",
    },
  },
  {
    id: "nutrition",
    name: "Alimentation insuffisante",
    nasaName: "Inadequate Food and Nutrition",
    category: "physiology",
    hazards: ["distance"],
    summary: "Un régime insuffisant ou peu appétissant affecte la santé et la performance de l’équipage.",
    findings: [],
    research: [],
    tracking: {
      kind: "partial",
      metrics: ["Hydratation", "Masse corporelle"],
      href: "/activite",
      inApp: "OrVitals suit l’hydratation déclarée et la masse corporelle, pas l’alimentation elle-même.",
    },
  },
  {
    id: "sans",
    name: "Syndrome neuro-oculaire du vol spatial (SANS)",
    nasaName: "Spaceflight Associated Neuro-ocular Syndrome",
    category: "physiology",
    hazards: ["gravity"],
    summary: "Modifications de la structure de l’œil et du cerveau, aux conséquences à long terme encore incertaines.",
    lead: true,
    findings: [],
    research: [
      {
        name: "Thigh Cuff",
        summary: "Des brassards serrés aux cuisses retiennent les fluides dans les jambes pour tenter de prévenir les troubles oculaires.",
        source: "hrp-research",
      },
      {
        name: "B-Complex",
        summary: "Une supplémentation quotidienne en vitamines B peut-elle prévenir ou réduire ces changements ?",
        source: "hrp-research",
      },
      { name: "Brain Fluid Pressure", summary: "Lien entre la pression dans le crâne et ces changements.", source: "hrp-research" },
      { name: "SANSORI-2 · ASC", summary: "Santé des yeux en microgravité.", source: "csa-experiments" },
    ],
    tracking: { kind: "medical" },
  },
  {
    id: "bone",
    name: "Modifications osseuses",
    nasaName: "Spaceflight-Induced Bone Changes",
    category: "physiology",
    hazards: ["gravity"],
    summary: "L’os se dégrade et se fragilise, ce qui augmente le risque de fracture.",
    findings: [
      {
        text: "Sans poids à porter, un astronaute peut perdre jusqu’à 1,5 % de sa masse osseuse par mois, contre environ 1 % par an pour un adulte de plus de 50 ans sur Terre.",
        source: "csa-body",
      },
    ],
    research: [{ name: "TBone2 · ASC", summary: "Effets de la microgravité sur les os.", source: "csa-experiments" }],
    tracking: { kind: "medical" },
  },
  {
    id: "immune",
    name: "Réponse immunitaire altérée",
    nasaName: "Altered Immune System Responses",
    category: "physiology",
    hazards: ["environment"],
    summary: "Le stress du vol spatial peut réactiver des virus dormants et provoquer des éruptions cutanées ou d’autres symptômes.",
    findings: [
      {
        text: "La moelle osseuse produit moins de globules blancs : le corps est plus exposé aux infections et plus sensible à la radiation.",
        source: "csa-body",
      },
    ],
    research: [
      {
        name: "Immune Biomarkers · Artemis II",
        summary: "Prélèvements de sang et de salive pour suivre le système immunitaire en espace lointain.",
        source: "hrp-research",
      },
    ],
    tracking: { kind: "medical" },
  },
  {
    id: "sensorimotor",
    name: "Équilibre et coordination",
    nasaName: "Altered Sensorimotor and Vestibular Function",
    category: "physiology",
    hazards: ["gravity"],
    summary: "Mal des transports, vertiges et troubles de la coordination lors des changements de gravité.",
    findings: [
      {
        text: "On peut se tromper d’orientation et mal juger la direction et la vitesse de ses mouvements ; certains ressentent le « mal de l’espace ».",
        source: "csa-body",
      },
    ],
    research: [
      {
        name: "Pilotage manuel simulé",
        summary: "Effet des transitions de gravité sur la capacité à piloter un alunissage.",
        source: "hrp-research",
      },
      { name: "Wayfinding · ASC", summary: "Effets du vol spatial sur l’orientation du cerveau.", source: "csa-experiments" },
    ],
    tracking: { kind: "medical" },
  },
  {
    id: "microbiome",
    name: "Interactions avec les micro-organismes",
    nasaName: "Host-Microorganism Interactions",
    category: "physiology",
    hazards: ["environment"],
    summary: "Les microbiotes de la peau et de l’intestin changent dans l’espace, ce qui pourrait rendre plus vulnérable aux maladies.",
    findings: [],
    research: [],
    tracking: { kind: "medical" },
  },
  {
    id: "decompression",
    name: "Accident de décompression",
    nasaName: "Decompression Sickness",
    category: "physiology",
    hazards: ["environment"],
    summary: "L’azote dissous forme des bulles dans les tissus lors du passage du vaisseau pressurisé à la combinaison, à plus basse pression.",
    findings: [],
    research: [],
    tracking: { kind: "out_of_scope" },
  },
  {
    id: "eva",
    name: "Sorties extravéhiculaires",
    nasaName: "Injury and Compromised Performance from Spacewalks",
    category: "physiology",
    hazards: ["environment"],
    summary: "Blessures et fatigue cognitive liées au travail en combinaison, avec ses propres dangers : manque d’oxygène, excès de CO₂.",
    findings: [],
    research: [],
    tracking: { kind: "out_of_scope" },
  },

  /* Space Radiation */
  {
    id: "radiation-cancer",
    name: "Cancers radio-induits",
    nasaName: "Radiation-Induced Cancers",
    category: "radiation",
    hazards: ["radiation"],
    summary: "L’exposition à la radiation spatiale augmente la probabilité de développer un cancer.",
    findings: [
      {
        text: "Une surexposition peut aussi provoquer des cataractes et endommager l’ADN.",
        source: "csa-body",
      },
      {
        text: "Les neutrons représentent environ 30 % de la radiation à bord de l’ISS et peuvent causer de graves dommages biologiques.",
        source: "csa-radiation",
      },
    ],
    research: [
      {
        name: "CANS · ASC",
        summary: "Spectromètre à neutrons compact et autonome qui mesure en continu, successeur des détecteurs à bulles.",
        source: "csa-radiation",
      },
    ],
    tracking: {
      kind: "tracked",
      metrics: ["Dose cumulée", "Débit de dose"],
      href: "/environnement",
      inApp: "Votre dosimètre personnel mesure la dose reçue depuis le début de la mission.",
    },
  },
];

export const RISK_BY_ID: Record<RiskId, Risk> = Object.fromEntries(RISKS.map((r) => [r.id, r])) as Record<RiskId, Risk>;

export function isTracked(risk: Risk): risk is Risk & { tracking: Extract<RiskTracking, { kind: "tracked" | "partial" }> } {
  return risk.tracking.kind === "tracked" || risk.tracking.kind === "partial";
}

/** Risk ids shown in the "Pourquoi ce suivi" card of each category page. */
export const PAGE_RISKS = {
  vitals: ["cardiovascular", "hypoxia"],
  sleep: ["sleep", "behavior"],
  activity: ["fitness", "bone", "nutrition"],
  environment: ["radiation-cancer", "immune"],
} as const satisfies Record<string, readonly RiskId[]>;

/** Hazards shown on top of the "Pourquoi ce suivi" card of each category page. */
export const PAGE_HAZARDS = {
  environment: ["environment", "radiation"],
} as const satisfies Record<string, readonly HazardId[]>;
