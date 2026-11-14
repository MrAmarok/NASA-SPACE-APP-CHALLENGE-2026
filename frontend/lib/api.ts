/**
 * Data access layer. Each function maps to a route of docs/Interface_Donnees_API.md
 * and currently resolves demo data from lib/mock. To plug the real backend, replace
 * the body with a fetch() to the documented route; keep signatures stable.
 *
 * Note (cacheComponents): when these become real network calls from Server
 * Components, wrap the consumer in <Suspense> or mark the function "use cache".
 */
import * as core from "./mock/core";
import * as env from "./mock/environment";
import * as health from "./mock/health";
import * as medical from "./mock/medical";
import * as settings from "./mock/settings";

/** GET /missions/:missionId */
export async function getMission() {
  return core.mission;
}

/** GET /me */
export async function getMe() {
  return core.me;
}

/** GET /missions/:missionId/crew */
export async function getCrew() {
  return core.crew;
}

/** Crew member by astronaut id (identification screen). */
export async function getCrewMember(astronautId: string) {
  return core.crew.find((c) => c.astronaut.id === astronautId) ?? null;
}

/** GET /missions/:missionId/alerts?status=active */
export async function getMissionAlerts() {
  return core.alerts;
}

/** GET /me/alerts?status=active */
export async function getMyAlerts() {
  return core.alerts.filter((a) => a.astronautId === core.me.id);
}

/** GET /me/requests?date=today */
export async function getMyRequests() {
  return core.requests;
}

/** GET /me/devices — and GET /missions/:missionId/devices for the summary. */
export async function getDevices() {
  return core.devices;
}

/** Client-side sync state (Dexie outbox) — exposed here for prototyping. */
export async function getSyncStatus() {
  return core.syncStatus;
}

/** GET /me/metrics/latest?category=vitals */
export async function getLatestVitals() {
  return health.latestVitals;
}

/** GET /me/metrics/heart_rate/series?period=7d&bucket=3h */
export async function getHeartRateSeries() {
  return health.heartRate7d;
}

/** GET /me/measurements?category=vitals&limit=7 */
export async function getRecentVitals() {
  return health.recentVitals;
}

/** GET /me/sleep?nights=14 */
export async function getSleep() {
  return { nights: health.sleepNights, stats: health.sleepStats };
}

/** GET /me/forecasts/sleep_duration?horizon=3 */
export async function getSleepForecast() {
  return health.sleepForecast;
}

/** GET /me/questionnaires */
export async function getQuestionnaires() {
  return { latest: health.latestWellbeing, history: health.questionnaires };
}

/** GET /questionnaires/daily-wellbeing */
export async function getQuestionnaireDefinition() {
  return settings.dailyWellbeing;
}

/** GET /me/exercise/daily?days=14 + /me/exercise/sessions + /me/goals */
export async function getActivity() {
  return {
    days: health.exerciseDays,
    stats: health.exerciseStats,
    sessions: health.exerciseSessions,
    recovery: health.recovery,
    bodyMass: health.bodyMass,
  };
}

/** GET /me/hydration?date=today */
export async function getHydration() {
  return health.hydrationToday;
}

/** GET /missions/:missionId/environment/latest + /modules + /environment/series */
export async function getEnvironment() {
  return {
    latest: env.environmentLatest,
    modules: env.modules,
    co2Series: env.co2Series24h,
    thresholds: env.thresholds,
  };
}

/** GET /me/radiation (+ /me/radiation/series) */
export async function getRadiation() {
  return { status: env.radiation, cumulative: env.radiationCumulative };
}

/** GET /me/medical-records */
export async function getMedicalRecords() {
  return medical.medicalRecords;
}

/** GET /me/reminder-rules */
export async function getReminderRules() {
  return settings.reminderRules;
}

/** GET /preferences (settings) */
export async function getUserSettings() {
  return settings.userSettings;
}

/** GET /dashboards/:id — gridstack layout + widget catalog (front constant). */
export async function getDashboard() {
  return { layout: settings.defaultLayout, catalog: settings.widgetCatalog };
}
