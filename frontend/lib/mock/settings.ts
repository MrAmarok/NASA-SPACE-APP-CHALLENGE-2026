import type {
  DashboardWidget,
  QuestionnaireDefinition,
  ReminderRule,
  UserSettings,
  WidgetCatalogItem,
} from "../types";

export const reminderRules: ReminderRule[] = [
  { id: "rr-wellbeing", metric: "questionnaire.daily_wellbeing", label: "Questionnaire fatigue & humeur", cadence: "daily", time: "12:00", sentence: "Tous les jours à 12:00", condition: "Relance après 2 h sans réponse", isMedicalProtocol: false, active: true },
  { id: "rr-bp", metric: "blood_pressure", label: "Pression artérielle", cadence: "daily", time: "15:00", sentence: "Tous les jours à 15:00", isMedicalProtocol: true, active: true },
  { id: "rr-hydration", metric: "hydration", label: "Hydratation", cadence: "every_n_hours", everyHours: 3, window: { from: "08:00", to: "20:00" }, sentence: "Toutes les 3 h, de 08:00 à 20:00", condition: "Préférence perso. : rappel si < 50 % de l'objectif à 14:00", isMedicalProtocol: false, active: true },
  { id: "rr-sleep-quality", metric: "sleep_quality", label: "Qualité du sommeil", cadence: "on_wake", sentence: "À chaque réveil (détecté par la montre)", isMedicalProtocol: false, active: true },
  { id: "rr-body-mass", metric: "body_mass", label: "Masse corporelle", cadence: "weekly", weekday: 1, time: "07:00", sentence: "Chaque lundi à 07:00", isMedicalProtocol: true, active: false },
];

export const userSettings: UserSettings = {
  defaultPeriod: "7d",
  privacy: {
    questionnaireVisibility: "me_and_medical_team",
    shareReadinessWithCommand: true,
    offlineRetentionDays: 30,
    sessionLockMinutes: 5,
  },
};

export const dailyWellbeing: QuestionnaireDefinition = {
  id: "daily_wellbeing",
  version: 1,
  questions: [
    { key: "fatigue", label: "Comment évaluez-vous votre fatigue en ce moment ?", help: "Sensation globale, indépendamment de la charge de travail prévue.", scale: { min: 1, max: 5, minLabel: "Reposé·e", maxLabel: "Épuisé·e" } },
    { key: "mood", label: "Comment décririez-vous votre humeur aujourd'hui ?", help: "Tendance générale de la journée.", scale: { min: 1, max: 5, minLabel: "Très basse", maxLabel: "Très bonne" } },
    { key: "stress", label: "Quel niveau de stress ressentez-vous ?", help: "Stress perçu, pas une mesure physiologique.", scale: { min: 1, max: 5, minLabel: "Aucun", maxLabel: "Très élevé" } },
    { key: "sleep_quality", label: "Comment évaluez-vous la qualité de votre dernière nuit ?", help: "Nuit du 13 au 14 nov. · durée mesurée 5 h 12 (montre simulée).", scale: { min: 1, max: 5, minLabel: "Très mauvaise", maxLabel: "Excellente" } },
  ],
};

/** Widget catalog — default size and resize bounds in gridstack units (12 columns). */
export const widgetCatalog: WidgetCatalogItem[] = [
  { id: "heart-rate", label: "Fréquence cardiaque", category: "Vitals", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "spo2", label: "Oxygène dans le sang", category: "Vitals", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "blood-pressure", label: "Tension artérielle", category: "Vitals", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 2 } },
  { id: "respiration", label: "Respiration", category: "Vitals", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "hr-trend-7d", label: "Tendance cardiaque 7 j", category: "Vitals", default: { w: 6, h: 2 }, min: { w: 6, h: 2 }, max: { w: 12, h: 3 } },
  { id: "sleep", label: "Sommeil", category: "Sommeil & Mental", default: { w: 6, h: 4 }, min: { w: 6, h: 3 }, max: { w: 12, h: 4 } },
  { id: "mood", label: "Fatigue et humeur", category: "Sommeil & Mental", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "forecast-sleep", label: "Prévision du sommeil (expérimentale)", category: "Sommeil & Mental", default: { w: 6, h: 2 }, min: { w: 6, h: 2 }, max: { w: 12, h: 4 } },
  { id: "activity", label: "Exercice", category: "Activité & Récup.", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "hydration", label: "Hydratation", category: "Activité & Récup.", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 2 } },
  { id: "habitat", label: "Habitacle", category: "Environnement", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 4 } },
  { id: "radiation", label: "Radiation", category: "Environnement", default: { w: 3, h: 2 }, min: { w: 3, h: 2 }, max: { w: 6, h: 2 } },
  { id: "pending-requests", label: "Mesures à saisir", category: "Suivi", default: { w: 6, h: 2 }, min: { w: 3, h: 2 }, max: { w: 12, h: 4 } },
];

/** Elena's saved layout (Figma "Spécification gridstack" §3). */
export const defaultLayout: DashboardWidget[] = [
  { id: "heart-rate", x: 0, y: 0, w: 3, h: 2, visible: true, period: "7d" },
  { id: "spo2", x: 3, y: 0, w: 3, h: 2, visible: true, period: "7d" },
  { id: "sleep", x: 6, y: 0, w: 6, h: 4, visible: true, period: "7d" },
  { id: "blood-pressure", x: 0, y: 2, w: 3, h: 2, visible: true, period: "7d" },
  { id: "activity", x: 3, y: 2, w: 3, h: 2, visible: true, period: "7d" },
  { id: "mood", x: 0, y: 4, w: 3, h: 2, visible: true, period: "7d" },
  { id: "habitat", x: 3, y: 4, w: 3, h: 2, visible: true, period: "7d" },
  { id: "forecast-sleep", x: 6, y: 4, w: 6, h: 2, visible: true, period: "7d" },
];
