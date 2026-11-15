import type { Alert, Category, DataRequest } from "./types";

/*
 * What asks for the astronaut's attention, and on which screen. One source for the sidebar
 * badges, the dashboard's "To do today" and the "To do today" card of each category screen,
 * so a badge always counts exactly what its screen lists: the active alerts of that category
 * plus today's requests still to do (pending or overdue).
 */

/** Category screen of each alert category. */
export const CATEGORY_HREF: Record<Category, string> = {
  vitals: "/vitals",
  sleep_mind: "/sleep",
  activity: "/activity",
  environment: "/environment",
  device: "/settings",
};

/** Category whose screen handles a request for this metric. */
const REQUEST_CATEGORY: Record<DataRequest["metric"], Category> = {
  heart_rate: "vitals",
  respiratory_rate: "vitals",
  spo2: "vitals",
  blood_pressure: "vitals",
  body_temperature: "vitals",
  sleep_duration: "sleep_mind",
  sleep_quality: "sleep_mind",
  fatigue: "sleep_mind",
  mood: "sleep_mind",
  stress: "sleep_mind",
  "questionnaire.daily_wellbeing": "sleep_mind",
  exercise_duration: "activity",
  perceived_exertion: "activity",
  recovery_hr_1min: "activity",
  hydration: "activity",
  body_mass: "activity",
  co2: "environment",
  o2_partial_pressure: "environment",
  cabin_pressure: "environment",
  cabin_temperature: "environment",
  humidity: "environment",
  radiation_dose_cumulative: "environment",
  radiation_dose_rate: "environment",
  ambient_radiation_rate: "environment",
};

/** Answered through the daily questionnaire rather than a measurement entry. */
const QUESTIONNAIRE_METRICS: ReadonlySet<DataRequest["metric"]> = new Set<DataRequest["metric"]>([
  "questionnaire.daily_wellbeing",
  "sleep_quality",
  "fatigue",
  "mood",
  "stress",
]);

export function requestCategory(r: Pick<DataRequest, "metric">): Category {
  return REQUEST_CATEGORY[r.metric] ?? "vitals";
}

export const isQuestionnaireRequest = (r: Pick<DataRequest, "metric">) => QUESTIONNAIRE_METRICS.has(r.metric);

/** Where the request is answered: the questionnaire, or its category screen. */
export function requestHref(r: Pick<DataRequest, "metric">): string {
  return isQuestionnaireRequest(r) ? "/questionnaire" : CATEGORY_HREF[requestCategory(r)];
}

/** Today's requests still to do (pending or overdue), overdue first. */
export function openRequests(requests: DataRequest[]): DataRequest[] {
  return requests
    .filter((r) => r.status === "pending" || r.status === "overdue")
    .sort((a, b) => Number(b.status === "overdue") - Number(a.status === "overdue"));
}

export type CategoryTodo = { alerts: Alert[]; requests: DataRequest[] };

/** The items one category screen lists: its active alerts, then its open requests. */
export function categoryTodo(category: Category, alerts: Alert[], requests: DataRequest[]): CategoryTodo {
  return {
    alerts: alerts.filter((a) => a.category === category),
    requests: openRequests(requests).filter((r) => requestCategory(r) === category),
  };
}

/** Badge count of every category (0 when nothing is asked). */
export function attentionCounts(alerts: Alert[], requests: DataRequest[]): Record<Category, number> {
  const counts: Record<Category, number> = { vitals: 0, sleep_mind: 0, activity: 0, environment: 0, device: 0 };
  for (const a of alerts) if (a.category in counts) counts[a.category] += 1;
  for (const r of openRequests(requests)) counts[requestCategory(r)] += 1;
  return counts;
}
