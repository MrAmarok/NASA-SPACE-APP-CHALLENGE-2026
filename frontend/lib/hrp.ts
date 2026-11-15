/**
 * NASA Human Research Program (HRP) context: the five hazards of human spaceflight (RIDGE)
 * and the 17 HRP human health risks, worded in plain US English and linked to what OrVitals
 * measures. Every sentence comes from the cited NASA / CSA page (in its own wording where it
 * can); nothing here is a clinical threshold, and the app never turns these risks into a
 * judgement on the astronaut.
 *
 * The hazards attached to each risk are OrVitals' reading of the hazards page (the risks page
 * lists no hazard per risk): they only order the "Mission risks" screen.
 */

export type SourceId =
  | "hrp-hazards"
  | "hrp-risks"
  | "hrp-research"
  | "csa-radiation"
  | "csa-body"
  | "csa-experiments"
  | "csa-why";

/** CSA = Canadian Space Agency. */
export type Source = { publisher: "NASA" | "CSA"; label: string; url: string };

export const SOURCES: Record<SourceId, Source> = {
  "hrp-hazards": {
    publisher: "NASA",
    label: "5 Hazards of Human Spaceflight",
    url: "https://www.nasa.gov/hrp/hazards/",
  },
  "hrp-risks": {
    publisher: "NASA",
    label: "Risks of Human Spaceflight",
    url: "https://www.nasa.gov/hrp/risks/",
  },
  "hrp-research": {
    publisher: "NASA",
    label: "Ongoing HRP Research",
    url: "https://www.nasa.gov/hrp/ongoing-hrp-research/",
  },
  "csa-radiation": {
    publisher: "CSA",
    label: "Monitoring radiation for astronaut health (2026)",
    url: "https://www.asc-csa.gc.ca/eng/news/articles/2026/2026-02-26-monitoring-radiation-astronaut-health.asp",
  },
  "csa-body": {
    publisher: "CSA",
    label: "How does space affect the human body? (infographic)",
    url: "https://www.asc-csa.gc.ca/eng/multimedia/search/image/8056",
  },
  "csa-experiments": {
    publisher: "CSA",
    label: "Canadian experiments on the International Space Station",
    url: "https://www.asc-csa.gc.ca/eng/iss/science/experiments.asp",
  },
  "csa-why": {
    publisher: "CSA",
    label: "Why do we conduct science experiments in space?",
    url: "https://www.asc-csa.gc.ca/eng/iss/science/why-do-we-conduct-science-experiments-in-space.asp",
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
    name: "Space radiation",
    summary: "Invisible, and considered one of the most hazardous aspects of spaceflight.",
    source: "hrp-hazards",
  },
  {
    id: "isolation",
    letter: "I",
    name: "Isolation and confinement",
    summary: "Living confined in a small space for a long time shapes behavior and teamwork.",
    source: "hrp-hazards",
  },
  {
    id: "distance",
    letter: "D",
    name: "Distance from Earth",
    summary: "The deeper into space, the harder it is to get instructions, new supplies and medical care from Earth.",
    source: "hrp-hazards",
  },
  {
    id: "gravity",
    letter: "G",
    name: "Gravity fields",
    summary: "Muscles, bones, inner ear and organs must adjust to each new gravity, including Earth's once they return home.",
    source: "hrp-hazards",
  },
  {
    id: "environment",
    letter: "E",
    name: "Hostile and closed environments",
    summary: "Temperature, pressure, lighting, noise and microbes inside the spacecraft all shape everyday crew life and health.",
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
  { id: "physiology", label: "Human physiology", nasaLabel: "Human Physiology" },
  { id: "behavior", label: "Behavior and human factors", nasaLabel: "Behavioral Performance and Human Factors" },
  { id: "radiation", label: "Space radiation", nasaLabel: "Space Radiation" },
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

/** A sourced fact or study shown in the "what the research says" part of a risk. */
export type Finding = { text: string; source: SourceId };
export type Study = { name: string; summary: string; source: SourceId };

/**
 * How OrVitals follows the risk:
 * - `tracked`: measured in the app (the risk screen shows the live status of `metrics`);
 * - `partial`: only part of the risk is measured (e.g. hydration and body mass, not the diet);
 * - `medical`: not measured by OrVitals; the onboard doctor astronaut records the follow-up
 *   as an observation in the crew's medical records;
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
    name: "Inadequate sleep and irregular schedules",
    nasaName: "Inadequate Sleep and Irregular Schedules",
    category: "behavior",
    hazards: ["isolation", "environment"],
    summary: "Chronic sleep loss, constant work demands and a disrupted internal body clock.",
    findings: [],
    research: [
      {
        name: "ARCHeR · Artemis II",
        summary: "Followed the crew's well-being, activity and sleep patterns to learn more about health and performance in deep space.",
        source: "hrp-research",
      },
    ],
    tracking: {
      kind: "tracked",
      metrics: ["Sleep duration", "Perceived quality"],
      href: "/sleep",
      inApp: "The watch measures every night and compares it with your own usual sleep; perceived quality comes from the questionnaire.",
    },
  },
  {
    id: "behavior",
    name: "Behavioral changes and mental health",
    nasaName: "Behavioral Changes and Psychiatric Disorders",
    category: "behavior",
    hazards: ["isolation", "radiation", "distance"],
    summary: "Isolation, radiation, distance from Earth and other intense space stressors may take a toll on the crew's mental health.",
    findings: [],
    research: [
      {
        name: "Standard Measures",
        summary: "A consistent set of physiological and psychological measurements, the same from one mission to the next.",
        source: "hrp-research",
      },
      { name: "C-STARS · CSA", summary: "Canadian study of mental well-being in space.", source: "csa-experiments" },
    ],
    tracking: {
      kind: "tracked",
      metrics: ["Mood", "Fatigue", "Stress"],
      href: "/sleep",
      inApp: "The daily questionnaire tracks your mood, fatigue and stress.",
    },
  },
  {
    id: "teamwork",
    name: "Inadequate teamwork",
    nasaName: "Inadequate Teamwork",
    category: "behavior",
    hazards: ["isolation"],
    summary: "Teams in prolonged isolation and confinement can struggle to work well together: miscommunication, team tensions.",
    findings: [
      {
        text: "Crews must be carefully chosen, trained and supported to work effectively as a team for months or years in space.",
        source: "hrp-hazards",
      },
    ],
    research: [],
    tracking: { kind: "out_of_scope" },
  },
  {
    id: "systems",
    name: "Inadequate operations support",
    nasaName: "Inadequate Systems Operations Support",
    category: "behavior",
    hazards: ["distance"],
    summary: "Missing information, training or other support when software, a vehicle or another system runs into unexpected problems.",
    findings: [],
    research: [],
    tracking: { kind: "out_of_scope" },
  },
  {
    id: "dynamic-loads",
    name: "Injury from dynamic loads",
    nasaName: "Injury from Dynamic Loads",
    category: "behavior",
    hazards: ["gravity"],
    summary: "Crews risk getting injured during landing.",
    findings: [],
    research: [
      {
        name: "Spacecraft Occupant Protection",
        summary: "Crew discomfort during re-entry to Earth, surveyed and combined with spacecraft sensor data.",
        source: "hrp-research",
      },
    ],
    tracking: { kind: "out_of_scope" },
  },

  /* Human Physiology */
  {
    id: "cardiovascular",
    name: "Cardiovascular adaptations",
    nasaName: "Cardiovascular Adaptations",
    category: "physiology",
    hazards: ["gravity"],
    summary: "Weightlessness alters blood circulation and how the heart and blood vessels work, potentially raising the risk of cardiovascular events.",
    findings: [
      {
        text: "Blood vessels stiffen and age faster, and insulin resistance can develop.",
        source: "csa-body",
      },
    ],
    research: [
      {
        name: "Venous Haemostasis",
        summary: "Physical differences between astronauts that may contribute to blood flow and clotting changes in space.",
        source: "hrp-research",
      },
      { name: "Vascular Aging · CSA", summary: "A closer look at heart health in space.", source: "csa-experiments" },
    ],
    tracking: {
      kind: "tracked",
      metrics: ["Heart rate", "Blood pressure"],
      href: "/vitals",
      inApp: "Heart rate and blood pressure are compared with your own usual range.",
    },
  },
  {
    id: "fitness",
    name: "Reduced physical fitness",
    nasaName: "Reduced Cardiorespiratory and Musculoskeletal Fitness",
    category: "physiology",
    hazards: ["gravity"],
    summary: "Losses in bone density, muscle strength, and heart and blood vessel performance.",
    findings: [
      {
        text: "Muscles lose mass and strength, reflexes slow down and exercise tends to be less effective in space.",
        source: "csa-body",
      },
    ],
    research: [
      { name: "Zero T2", summary: "How exercise in space without a treadmill affects health and performance.", source: "hrp-research" },
      { name: "AstroFit · CSA", summary: "Building strength on Earth and in space.", source: "csa-experiments" },
    ],
    tracking: {
      kind: "tracked",
      metrics: ["Exercise minutes", "Heart rate recovery"],
      href: "/activity",
      inApp: "Your exercise minutes and how your heart recovers after exertion are tracked every day.",
    },
  },
  {
    id: "hypoxia",
    name: "Hypoxia",
    nasaName: "Hypoxia",
    category: "physiology",
    hazards: ["environment"],
    summary: "Mildly low oxygen in body tissues: the steps that prevent decompression sickness on spacewalks raise this risk.",
    findings: [],
    research: [],
    tracking: {
      kind: "tracked",
      metrics: ["Blood oxygen"],
      href: "/vitals",
      inApp: "Your blood oxygen is compared with your own usual range.",
    },
  },
  {
    id: "nutrition",
    name: "Inadequate food and nutrition",
    nasaName: "Inadequate Food and Nutrition",
    category: "physiology",
    hazards: ["distance"],
    summary: "A healthy, balanced diet is essential to crew health and performance.",
    findings: [],
    research: [],
    tracking: {
      kind: "partial",
      metrics: ["Hydration", "Body mass"],
      href: "/activity",
      inApp: "OrVitals tracks self-reported hydration and body mass, not the diet itself.",
    },
  },
  {
    id: "sans",
    name: "Spaceflight associated neuro-ocular syndrome (SANS)",
    nasaName: "Spaceflight Associated Neuro-ocular Syndrome",
    category: "physiology",
    hazards: ["gravity"],
    summary: "The structure of the eyes and brain can change with spaceflight; the long-term health consequences are still being studied.",
    lead: true,
    findings: [],
    research: [
      {
        name: "Thigh Cuff",
        summary: "Tests whether tight thigh cuffs that keep more fluid in the legs could help avert the eye disorders that can develop in space.",
        source: "hrp-research",
      },
      {
        name: "B-Complex",
        summary: "Can a daily B vitamin supplement prevent or mitigate these brain and eye changes?",
        source: "hrp-research",
      },
      { name: "Brain Fluid Pressure", summary: "How fluid pressure inside the skull relates to these changes.", source: "hrp-research" },
      { name: "SANSORI-2 · CSA", summary: "Protecting eye health in microgravity.", source: "csa-experiments" },
    ],
    tracking: { kind: "medical" },
  },
  {
    id: "bone",
    name: "Bone changes",
    nasaName: "Spaceflight-Induced Bone Changes",
    category: "physiology",
    hazards: ["gravity"],
    summary: "Without gravity, bones break down and become more brittle, raising the chance of fractures.",
    findings: [
      {
        text: "When they bear no weight, bones lose density: astronauts can lose up to 1.5% of their bone mass each month, while adults past 50 on Earth typically lose about 1% a year.",
        source: "csa-body",
      },
    ],
    research: [{ name: "TBone2 · CSA", summary: "Effects of microgravity on bones.", source: "csa-experiments" }],
    tracking: { kind: "medical" },
  },
  {
    id: "immune",
    name: "Altered immune response",
    nasaName: "Altered Immune System Responses",
    category: "physiology",
    hazards: ["environment"],
    summary: "The stresses of spaceflight can awaken inactive viruses, leading to rashes and other symptoms.",
    findings: [
      {
        text: "Bone marrow blood cell production is affected: a low white blood cell count leaves the body vulnerable to infection and is linked with higher sensitivity to radiation.",
        source: "csa-body",
      },
    ],
    research: [
      {
        name: "Immune Biomarkers · Artemis II",
        summary: "Blood and saliva samples from the crew, analyzed to see how deep space changes the immune system.",
        source: "hrp-research",
      },
    ],
    tracking: { kind: "medical" },
  },
  {
    id: "sensorimotor",
    name: "Balance and coordination",
    nasaName: "Altered Sensorimotor and Vestibular Function",
    category: "physiology",
    hazards: ["gravity"],
    summary: "Motion sickness, coordination problems and dizziness during gravity changes.",
    findings: [
      {
        text: "The sense of orientation can become confused, and the direction and speed of one's own movements misjudged; some even experience \"space sickness.\"",
        source: "csa-body",
      },
    ],
    research: [
      {
        name: "Simulating Manual Piloting for Moon Landings",
        summary: "How gravity transitions may affect astronauts' ability to pilot a Moon landing.",
        source: "hrp-research",
      },
      { name: "Wayfinding · CSA", summary: "How spaceflight affects astronauts' brains.", source: "csa-experiments" },
    ],
    tracking: { kind: "medical" },
  },
  {
    id: "microbiome",
    name: "Interactions with microorganisms",
    nasaName: "Host-Microorganism Interactions",
    category: "physiology",
    hazards: ["environment"],
    summary: "Skin and gut microbiomes can change in space, potentially making crew members more likely to get sick.",
    findings: [],
    research: [],
    tracking: { kind: "medical" },
  },
  {
    id: "decompression",
    name: "Decompression sickness",
    nasaName: "Decompression Sickness",
    category: "physiology",
    hazards: ["environment"],
    summary: "Moving from the pressurized spacecraft to a lower-pressure spacesuit can make dissolved nitrogen bubble within body tissues.",
    findings: [],
    research: [],
    tracking: { kind: "out_of_scope" },
  },
  {
    id: "eva",
    name: "Spacewalks",
    nasaName: "Injury and Compromised Performance from Spacewalks",
    category: "physiology",
    hazards: ["environment"],
    summary: "Injury and cognitive fatigue from working in a spacesuit, plus the hazards of the spacewalk environment: low oxygen, high CO₂.",
    findings: [],
    research: [],
    tracking: { kind: "out_of_scope" },
  },

  /* Space Radiation */
  {
    id: "radiation-cancer",
    name: "Radiation-induced cancers",
    nasaName: "Radiation-Induced Cancers",
    category: "radiation",
    hazards: ["radiation"],
    summary: "Crews exposed to radiation from space may be more likely to develop cancer.",
    findings: [
      {
        text: "Overexposure can also cause cataracts and damage DNA.",
        source: "csa-body",
      },
      {
        text: "Neutron radiation makes up about 30% of total radiation on the ISS and can cause serious biological damage.",
        source: "csa-radiation",
      },
    ],
    research: [
      {
        name: "CANS · CSA",
        summary: "A compact, autonomous neutron spectrometer that measures continuously, successor to the bubble detectors.",
        source: "csa-radiation",
      },
    ],
    tracking: {
      kind: "tracked",
      metrics: ["Cumulative dose", "Dose rate"],
      href: "/environment",
      inApp: "Your personal dosimeter measures the dose received since the start of the mission.",
    },
  },
];

export const RISK_BY_ID: Record<RiskId, Risk> = Object.fromEntries(RISKS.map((r) => [r.id, r])) as Record<RiskId, Risk>;

export function isTracked(risk: Risk): risk is Risk & { tracking: Extract<RiskTracking, { kind: "tracked" | "partial" }> } {
  return risk.tracking.kind === "tracked" || risk.tracking.kind === "partial";
}

/** Risk ids shown in the "Why we track this" card of each category page. */
export const PAGE_RISKS = {
  vitals: ["cardiovascular", "hypoxia"],
  sleep: ["sleep", "behavior"],
  activity: ["fitness", "bone", "nutrition"],
  environment: ["radiation-cancer", "immune"],
} as const satisfies Record<string, readonly RiskId[]>;

/** Hazards shown on top of the "Why we track this" card of each category page. */
export const PAGE_HAZARDS = {
  environment: ["environment", "radiation"],
} as const satisfies Record<string, readonly HazardId[]>;
