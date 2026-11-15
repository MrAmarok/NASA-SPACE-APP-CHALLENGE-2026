/**
 * Data access layer of the Server Components. Each function maps to a route of
 * docs/Data_API_Interface.md, calls the mission server through lib/server (Bearer token
 * from the httpOnly session cookie, timeouts) and maps the response to lib/types.ts in
 * lib/server/mappers.ts.
 *
 * Fallbacks:
 * - mission server unreachable (network error, timeout) → demo data of lib/mock, and
 *   getSyncStatus() reports `online: false`;
 * - server reachable but the data is not available (404, 501, empty, unexpected shape) →
 *   an explicit empty state, never the demo data;
 * - 401 on a personal route → the login flow (redirect), never the demo data.
 *
 * Every function reads request data (cookies / uncached fetch): render its consumers inside
 * a <Suspense> boundary (or a loading.tsx). Results are memoized per request (React `cache`).
 */
import "server-only";
import { cache } from "react";
import { clockNow } from "./format";
import { pointsForPeriod, sampleValues } from "./period";
import * as core from "./mock/core";
import * as env from "./mock/environment";
import * as health from "./mock/health";
import * as medical from "./mock/medical";
import * as settings from "./mock/settings";
import { getBackendStatus, loadPersonal, loadPublic, optional } from "./server/backend";
import { MISSION_ID } from "./server/config";
import { apiRequest } from "./server/http";
import {
  ambientRadiationRate,
  crewIdIndex,
  defaultDashboardId,
  goalTarget,
  pickDashboard,
  toAlert,
  toAstronaut,
  toBreakdown,
  toCrewMember,
  toDashboardLayout,
  toDevice,
  toEnvironmentReadings,
  toExerciseDay,
  toExerciseSession,
  toForecast,
  toHydrationDay,
  toLatestValue,
  toMeasurement,
  toMedicalRecord,
  toMission,
  toModuleStatus,
  toNextSession,
  toQuestionnaireDefinition,
  toQuestionnaireResponse,
  toRadiationStatus,
  toReference,
  toReminderRule,
  toRequest,
  toSeries,
  toSleep,
  toUserSettings,
  utcDay,
  type ApiMeResponse,
} from "./server/mappers";
import { readProfile } from "./server/session";
import type {
  Alert,
  Astronaut,
  CrewMemberSummary,
  DashboardWidget,
  DataRequest,
  Device,
  EnvironmentReading,
  EnvironmentThreshold,
  ExerciseDay,
  ExerciseSession,
  Forecast,
  HydrationDay,
  LatestValue,
  Measurement,
  MedicalRecord,
  MetricKey,
  MetricSeries,
  Mission,
  ModuleStatus,
  PersonalReference,
  QuestionnaireDefinition,
  QuestionnaireResponse,
  RadiationStatus,
  ReminderRule,
  VitalMetric,
  SeriesPoint,
  SleepNight,
  SyncStatus,
  UserSettings,
  WidgetCatalogItem,
  WidgetId,
} from "./types";

const mission = encodeURIComponent(MISSION_ID);
const asList = (value: unknown, key: string): unknown[] => {
  const v = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : value;
  return Array.isArray(v) ? v : [];
};
const compact = <T>(items: (T | null)[]): T[] => items.filter((i): i is T => i !== null);

/* ---------------- Mission, profile, crew ---------------- */

/** GET /missions/:missionId */
export const getMission = cache(async (): Promise<Mission> =>
  loadPublic(
    "GET /missions/:id",
    async () => toMission(await apiRequest(`/missions/${mission}`), clockNow()),
    {
      mock: () => core.mission,
      empty: () => ({ id: MISSION_ID, name: MISSION_ID.toUpperCase(), startedAt: clockNow(), crewCount: 0 }),
    },
  ),
);

/** Demo astronaut of the signed-in profile (offline). */
const mockAstronaut = (code: string | undefined) => core.astronauts.find((a) => a.id === code) ?? core.me;

/** GET /me — the astronaut fields come from `astronaut` (§3.1), else from the login profile. */
export const getMe = cache(async (): Promise<Astronaut> => {
  const profile = await readProfile();
  const fromProfile = (): Astronaut =>
    toAstronaut(
      { code: profile?.code, role: profile?.role, missionId: profile?.missionId },
      { id: profile?.userId ?? "", firstname: profile?.firstname ?? "", lastname: profile?.lastname ?? "" },
      MISSION_ID,
    );
  return loadPersonal(
    "GET /me",
    async (token) => {
      const body = await apiRequest<ApiMeResponse>("/me", { token });
      const astronaut = body?.astronaut ?? body?.user?.astronaut;
      // The profile cookie only completes the answer for the same user.
      const sameUser = profile && (!profile.userId || profile.userId === body?.user?.id) ? profile : null;
      return toAstronaut(
        {
          ...astronaut,
          code: astronaut?.code ?? sameUser?.code,
          role: astronaut?.role ?? sameUser?.role,
          missionId: astronaut?.missionId ?? sameUser?.missionId,
        },
        body?.user,
        MISSION_ID,
      );
    },
    { mock: () => mockAstronaut(profile?.code), empty: fromProfile },
  );
});

/** GET /missions/:missionId/crew, raw (shared by the crew list and the alert id mapping). */
const fetchCrew = cache(async () => asList(await apiRequest(`/missions/${mission}/crew`), "crew"));

/** GET /missions/:missionId/crew */
export const getCrew = cache(async (): Promise<CrewMemberSummary[]> =>
  loadPublic("GET /missions/:id/crew", async () => compact((await fetchCrew()).map((c) => toCrewMember(c, MISSION_ID))), {
    mock: () => core.crew,
    empty: () => [],
  }),
);

/** Crew member by astronaut code (sign-in screen). */
export async function getCrewMember(astronautId: string): Promise<CrewMemberSummary | null> {
  const crew = await getCrew();
  return crew.find((c) => c.astronaut.id === astronautId) ?? null;
}

/**
 * Astronaut codes for generateStaticParams (build time, no request): the live crew when the
 * server answers, the demo crew otherwise. Never empty (cacheComponents needs one param).
 */
export async function getCrewCodesForBuild(): Promise<string[]> {
  try {
    const codes = compact(asList(await apiRequest(`/missions/${mission}/crew`, { timeoutMs: 2_000 }), "crew").map((c) => toCrewMember(c, MISSION_ID)))
      .map((c) => c.astronaut.id);
    if (codes.length) return codes;
  } catch {
    // Build without a mission server: prerender the demo profiles.
  }
  return core.crew.map((c) => c.astronaut.id);
}

/** Profile of the last astronaut who signed in on this station (crew screen highlight). */
export async function getLastProfileCode(): Promise<string | null> {
  return (await readProfile())?.code ?? null;
}

/* ---------------- Alerts, requests, devices, sync ---------------- */

/** GET /missions/:missionId/alerts?status=active */
export const getMissionAlerts = cache(async (): Promise<Alert[]> =>
  loadPublic(
    "GET /missions/:id/alerts",
    async () => {
      const [raw, crew] = await Promise.all([
        apiRequest(`/missions/${mission}/alerts`, { query: { status: "active", sort: "severity" } }),
        optional(fetchCrew(), []),
      ]);
      const codes = crewIdIndex(crew);
      return compact(asList(raw, "alerts").map((a) => toAlert(a, (id) => codes.get(id) ?? id)));
    },
    { mock: () => core.alerts, empty: () => [] },
  ),
);

/** GET /me/alerts?status=active */
export const getMyAlerts = cache(async (): Promise<Alert[]> =>
  loadPersonal(
    "GET /me/alerts",
    async (token) => compact(asList(await apiRequest("/me/alerts", { token, query: { status: "active" } }), "alerts").map((a) => toAlert(a))),
    { mock: () => core.alerts.filter((a) => a.astronautId === core.me.id), empty: () => [] },
  ),
);

/** GET /me/requests?date=today */
export const getMyRequests = cache(async (): Promise<DataRequest[]> =>
  loadPersonal(
    "GET /me/requests",
    async (token) =>
      compact(asList(await apiRequest("/me/requests", { token, query: { date: "today" } }), "requests").map(toRequest)).sort(
        (a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt),
      ),
    { mock: () => core.requests, empty: () => [] },
  ),
);

/** GET /me/devices */
export const getDevices = cache(async (): Promise<Device[]> =>
  loadPersonal("GET /me/devices", async (token) => compact(asList(await apiRequest("/me/devices", { token }), "devices").map(toDevice)), {
    mock: () => core.devices,
    empty: () => [],
  }),
);

/**
 * Server side of the sync status: online state (GET /health) and sensors summary
 * (GET /missions/:missionId/devices). `pendingCount` is the client outbox's business
 * (0 here when online); the last sync is the server time of this request.
 */
export const getSyncStatus = cache(async (): Promise<SyncStatus> => {
  const status = await getBackendStatus();
  if (!status.online) return core.syncStatus;
  let sensors = { active: 0, total: 0 };
  try {
    const raw = await apiRequest<{ active?: unknown; total?: unknown; devices?: unknown }>(`/missions/${mission}/devices`);
    const devices = compact(asList(raw, "devices").map(toDevice));
    sensors = {
      active: typeof raw?.active === "number" ? raw.active : devices.filter((d) => d.status === "connected").length,
      total: typeof raw?.total === "number" ? raw.total : devices.length,
    };
  } catch {
    // Sensors summary unavailable: keep 0 / 0, the online state is still known.
  }
  return { online: true, pendingCount: 0, lastSyncAt: status.serverTime, sensors };
});

/* ---------------- Measurements, series, references ---------------- */

/** GET /me/references → personal ranges by metric (empty while the server has none). */
const fetchReferences = cache(async (token: string) => {
  const refs = compact(asList(await optional(apiRequest("/me/references", { token }), null), "references").map(toReference));
  return new Map<MetricKey, PersonalReference>(refs.map((r) => [r.metric, r]));
});

/** The four vitals of the Vitals screen, in display order. */
const VITAL_METRICS: MetricKey[] = ["heart_rate", "spo2", "blood_pressure", "respiratory_rate"];

/** GET /me/metrics/latest?metrics=heart_rate,spo2,blood_pressure,respiratory_rate */
export const getLatestVitals = cache(async (): Promise<LatestValue[]> =>
  loadPersonal(
    "GET /me/metrics/latest",
    async (token) => {
      const [raw, references] = await Promise.all([
        apiRequest("/me/metrics/latest", { token, query: { metrics: VITAL_METRICS.join(","), category: "vitals" } }),
        fetchReferences(token),
      ]);
      const values = compact(asList(raw, "measurements").map((m) => toLatestValue(m, references)));
      return VITAL_METRICS.flatMap((metric) => values.find((v) => v.metric === metric) ?? []);
    },
    { mock: () => health.latestVitals, empty: () => [] },
  ),
);

/** GET /me/metrics/heart_rate/series?period=7d&bucket=3h */
/** Vital series buckets: hours on 24 h, 3 h on 7 days, one value per day on 30 days. */
const vitalBucket = (period: "24h" | "7d" | "30d") => (period === "24h" ? "1h" : period === "30d" ? "1d" : "3h");

export const getHeartRateSeries = cache(async (period: "24h" | "7d" | "30d" = "7d"): Promise<MetricSeries> =>
  loadPersonal(
    "GET /me/metrics/heart_rate/series",
    async (token) => {
      const [raw, references] = await Promise.all([
        apiRequest("/me/metrics/heart_rate/series", { token, query: { period, bucket: vitalBucket(period) } }),
        fetchReferences(token),
      ]);
      return toSeries(raw, "heart_rate", period, references.get("heart_rate"));
    },
    {
      mock: () => toSeries({ ...health.heartRate7d, period, points: pointsForPeriod(health.heartRate7d.points, period), summary: undefined }, "heart_rate", period),
      empty: () => toSeries(null, "heart_rate", period),
    },
  ),
);

/**
 * Short history of a metric for the dashboard sparklines (oldest first):
 * GET /me/metrics/:metric/series, sampled across the selected period.
 */
export async function getMetricHistory(metric: "heart_rate" | "spo2" | "respiratory_rate", limit = 12, period: "24h" | "7d" | "30d" = "24h"): Promise<number[]> {
  return loadPersonal(
    `GET /me/metrics/${metric}/series`,
    async (token) => {
      const series = toSeries(await apiRequest(`/me/metrics/${metric}/series`, { token, query: { period, bucket: period === "24h" ? "1h" : "3h" } }), metric, period);
      return sampleValues(series.points.flatMap((p) => (p.value == null ? [] : [p.value])), limit);
    },
    { mock: () => health.sparklines[metric], empty: () => [] },
  );
}

/** Full period series for statistics; do not compute extrema from a sampled sparkline. */
export async function getVitalPeriodSeries(metric: VitalMetric, period: "24h" | "7d" | "30d") {  return loadPersonal(
    `GET /me/metrics/${metric}/series`,
    async (token) => toSeries(await apiRequest(`/me/metrics/${metric}/series`, {
      token, query: { period, bucket: vitalBucket(period) },
    }), metric, period),
    {
      // The heart-rate demo is a full 7-day series; the other metrics have a short history.
      mock: () => metric === "heart_rate"
        ? toSeries({ ...health.heartRate7d, period, points: pointsForPeriod(health.heartRate7d.points, period), summary: undefined }, metric, period)
        : toSeries({ points: health.sparklines[metric].map((value, i) => ({
          at: new Date(Date.parse(clockNow()) - (health.sparklines[metric].length - i - 1) * 3600_000).toISOString(), value,
        })) }, metric, period),
      empty: () => toSeries(null, metric, period),
    },
  );
}

/** GET /me/measurements?category=vitals — newest first, vitals only. */
export const getRecentVitals = cache(async (): Promise<Measurement[]> =>
  loadPersonal(
    "GET /me/measurements",
    async (token) =>
      compact(asList(await apiRequest("/me/measurements", { token, query: { category: "vitals", limit: 50 } }), "measurements").map((m) => toMeasurement(m)))
        .filter((m) => VITAL_METRICS.includes(m.metric))
        .sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt))
        .slice(0, 7),
    { mock: () => health.recentVitals, empty: () => [] },
  ),
);

/* ---------------- Sleep, forecast, questionnaires ---------------- */

export type SleepData = {
  /** Oldest first. */
  nights: SleepNight[];
  stats: { avgAllMin: number; avgLast5Min: number; referenceMin: number };
  /** Personal 30-day range; null while the server has not computed one. */
  reference: PersonalReference | null;
};

/** GET /me/sleep?nights=14 */
export const getSleep = cache(async (nights = 14): Promise<SleepData> =>
  loadPersonal<SleepData>(
    "GET /me/sleep",
    async (token) => {
      const [raw, references] = await Promise.all([
        apiRequest("/me/sleep", { token, query: { nights } }),
        fetchReferences(token),
      ]);
      const sleep = toSleep(raw);
      const reference = sleep.reference ?? references.get("sleep_duration") ?? null;
      const referenceMin = reference ? Math.round((reference.low + reference.high) / 2) : sleep.stats.referenceMin;
      return { nights: sleep.nights, stats: { ...sleep.stats, referenceMin }, reference };
    },
    {
      mock: () => ({ nights: health.sleepNights.slice(-nights), stats: health.sleepStats, reference: health.references.sleep_duration }),
      empty: () => ({ nights: [], stats: { avgAllMin: 0, avgLast5Min: 0, referenceMin: 0 }, reference: null }),
    },
  ),
);

/** GET /me/forecasts/sleep_duration?horizon=3 */
export const getSleepForecast = cache(async (): Promise<Forecast> =>
  loadPersonal(
    "GET /me/forecasts/sleep_duration",
    async (token) => toForecast(await apiRequest("/me/forecasts/sleep_duration", { token, query: { horizon: 3 } }), "sleep_duration"),
    { mock: () => health.sleepForecast, empty: () => toForecast(null, "sleep_duration") },
  ),
);

/** Latest declared well-being; sleep quality may come from another (morning) answer. */
export type Wellbeing = {
  fatigue: number;
  mood: number;
  stress: number;
  sleepQuality: number | null;
  declaredAt: string;
  sleepQualityAt: string | null;
};

export type QuestionnairesData = {
  latest: Wellbeing;
  /** false when no answered questionnaire has fatigue, mood and stress: `latest` is a placeholder. */
  latestKnown: boolean;
  /** Newest first. */
  history: QuestionnaireResponse[];
};

function latestWellbeing(history: QuestionnaireResponse[]): Pick<QuestionnairesData, "latest" | "latestKnown"> {
  const answered = history.filter((r) => r.answeredAt);
  const full = answered.find((r) => r.answers.fatigue != null && r.answers.mood != null && r.answers.stress != null);
  const quality = answered.find((r) => r.answers.sleep_quality != null);
  return {
    latestKnown: full != null,
    latest: {
      fatigue: full?.answers.fatigue ?? 0,
      mood: full?.answers.mood ?? 0,
      stress: full?.answers.stress ?? 0,
      sleepQuality: quality?.answers.sleep_quality ?? null,
      declaredAt: full?.answeredAt ?? clockNow(),
      sleepQualityAt: quality?.answeredAt ?? null,
    },
  };
}

/** GET /me/questionnaires */
export const getQuestionnaires = cache(async (): Promise<QuestionnairesData> =>
  loadPersonal<QuestionnairesData>(
    "GET /me/questionnaires",
    async (token) => {
      const history = compact(asList(await apiRequest("/me/questionnaires", { token, query: { limit: 20 } }), "responses").map(toQuestionnaireResponse))
        .sort((a, b) => Date.parse(b.answeredAt ?? b.dueAt) - Date.parse(a.answeredAt ?? a.dueAt));
      return { ...latestWellbeing(history), history };
    },
    {
      mock: () => ({ latest: health.latestWellbeing, latestKnown: true, history: health.questionnaires }),
      empty: () => ({ ...latestWellbeing([]), history: [] }),
    },
  ),
);

/** GET /questionnaires/daily-wellbeing — the front copy is the definition of last resort. */
export const getQuestionnaireDefinition = cache(async (): Promise<QuestionnaireDefinition> =>
  loadPublic(
    "GET /questionnaires/daily-wellbeing",
    async () => toQuestionnaireDefinition(await apiRequest("/questionnaires/daily-wellbeing")) ?? settings.dailyWellbeing,
    { mock: () => settings.dailyWellbeing, empty: () => settings.dailyWellbeing },
  ),
);

/* ---------------- Activity, hydration ---------------- */

export type ActivityData = {
  /** Oldest first; today's entry has `inProgress`. */
  days: ExerciseDay[];
  stats: {
    /** Minutes today (0 when nothing was recorded today: see `days` for the absence). */
    todayMin: number;
    goalMin: number;
    avg14Min: number;
    goalReachedDays: number;
    countedDays: number;
    breakdown: { type: string; minutes: number; share: number }[];
    nextSession: { type: string; at: string; durationMin: number } | null;
  };
  /** Newest first. */
  sessions: ExerciseSession[];
  recovery: {
    deltaBpm: number | null;
    fromBpm: number | null;
    toBpm: number | null;
    measuredAt: string | null;
    perceivedExertion: number | null;
    exertionAt: string | null;
  };
  bodyMass: {
    valueKg: number | null;
    measuredAt: string | null;
    previousKg: number | null;
    previousAt: string | null;
    nextAt: string | null;
  };
};

const emptyActivity = (): ActivityData => ({
  days: [],
  stats: { todayMin: 0, goalMin: health.EXERCISE_GOAL_MIN, avg14Min: 0, goalReachedDays: 0, countedDays: 0, breakdown: [], nextSession: null },
  sessions: [],
  recovery: { deltaBpm: null, fromBpm: null, toBpm: null, measuredAt: null, perceivedExertion: null, exertionAt: null },
  bodyMass: { valueKg: null, measuredAt: null, previousKg: null, previousAt: null, nextAt: null },
});

/** GET /me/exercise/daily?days=14 + /me/exercise/sessions + /me/goals (+ recovery and body mass from /me/metrics/latest). */
export const getActivity = cache(async (dayCount = 14): Promise<ActivityData> =>
  loadPersonal<ActivityData>(
    "GET /me/exercise/*",
    async (token) => {
      const [daily, sessionsRaw, goals, latestRaw] = await Promise.all([
        apiRequest<Record<string, unknown>>("/me/exercise/daily", { token, query: { days: dayCount } }),
        optional(apiRequest("/me/exercise/sessions", { token, query: { limit: 20 } }), null),
        optional(apiRequest("/me/goals", { token }), null),
        optional(apiRequest("/me/metrics/latest", { token, query: { metrics: "recovery_hr_1min,perceived_exertion,body_mass" } }), null),
      ]);
      const today = utcDay(clockNow());
      const goalMin = goalTarget(goals, "exercise_duration") ?? health.EXERCISE_GOAL_MIN;
      const days = compact(asList(daily, "days").map((d) => toExerciseDay(d, today, goalMin))).sort(
        (a, b) => Date.parse(a.date) - Date.parse(b.date),
      );
      const start = Date.parse(`${today}T00:00:00Z`) - (dayCount - 1) * 86400_000;
      const sessions = compact(asList(sessionsRaw, "sessions").map(toExerciseSession)).filter((session) => Date.parse(session.startedAt) >= start).sort(
        (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt),
      );
      const latest = compact(asList(latestRaw, "measurements").map((m) => toMeasurement(m)));
      const find = (metric: MetricKey) => latest.find((m) => m.metric === metric && m.value != null);
      const recovery = find("recovery_hr_1min");
      const exertion = find("perceived_exertion");
      const mass = find("body_mass");
      const stats = (daily?.stats ?? {}) as Record<string, unknown>;
      const counted = days.filter((d) => !d.restDay && !d.inProgress && d.minutes != null);
      const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
      return {
        days,
        stats: {
          todayMin: days.find((d) => d.inProgress)?.minutes ?? 0,
          goalMin: days[0]?.goal ?? goalMin,
          avg14Min: Math.round(
            num(stats.avgMinutes, counted.length ? counted.reduce((s, d) => s + (d.minutes ?? 0), 0) / counted.length : 0),
          ),
          goalReachedDays: num(stats.goalReachedDays, counted.filter((d) => (d.minutes ?? 0) >= d.goal).length),
          countedDays: num(stats.countedDays, counted.length),
          breakdown: toBreakdown(daily?.breakdown),
          nextSession: toNextSession(daily?.nextSession),
        },
        sessions,
        recovery: {
          deltaBpm: recovery?.value ?? null,
          fromBpm: recovery?.components?.from ?? null,
          toBpm: recovery?.components?.to ?? null,
          measuredAt: recovery?.measuredAt ?? null,
          perceivedExertion: exertion?.value ?? sessions.find((s) => s.perceivedExertion != null)?.perceivedExertion ?? null,
          exertionAt: exertion?.measuredAt ?? null,
        },
        bodyMass: {
          valueKg: mass?.value ?? null,
          measuredAt: mass?.measuredAt ?? null,
          previousKg: null,
          previousAt: null,
          nextAt: null,
        },
      };
    },
    {
      mock: () => ({
        days: health.exerciseDays.slice(-dayCount),
        stats: health.exerciseStats,
        sessions: health.exerciseSessions,
        recovery: health.recovery,
        bodyMass: health.bodyMass,
      }),
      empty: emptyActivity,
    },
  ),
);

/** GET /me/hydration?date=today */
export const getHydration = cache(async (): Promise<HydrationDay> =>
  loadPersonal(
    "GET /me/hydration",
    async (token) => toHydrationDay(await apiRequest("/me/hydration", { token, query: { date: "today" } }), utcDay(clockNow()), health.HYDRATION_GOAL_ML),
    {
      mock: () => health.hydrationToday,
      empty: () => ({ date: utcDay(clockNow()), totalMl: 0, goalMl: health.HYDRATION_GOAL_ML, entries: [], nextRequestAt: null }),
    },
  ),
);

/** A reading of a metric: its time and value (raw points of GET /me/metrics/:metric/series). */
export type TimedValue = { at: string; value: number };

/**
 * Window of `days` whole UTC days ending now: today since midnight plus the `days - 1`
 * previous days, so per-day aggregates never cut a day in half.
 */
function dayWindow(days: number): { from: string; to: string } {
  const to = clockNow();
  const midnight = Date.parse(`${utcDay(to)}T00:00:00Z`);
  return { from: new Date(midnight - (Math.max(1, days) - 1) * 86_400_000).toISOString(), to };
}

/** Readings inside a day window, oldest first. */
function inDayWindow(points: TimedValue[], { from, to }: { from: string; to: string }): TimedValue[] {
  const [start, end] = [Date.parse(from), Date.parse(to)];
  return points
    .filter((p) => Date.parse(p.at) >= start && Date.parse(p.at) <= end)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/**
 * Raw readings of a personal metric over a day window, oldest first (no bucketing).
 * The window is computed inside each loader, never before: `clockNow()` is the demo instant
 * until loadPersonal has reached the server and switched this render to the real clock.
 */
async function rawMetricReadings(
  metric: "body_mass" | "hydration",
  days: number,
  mock: () => TimedValue[],
): Promise<TimedValue[]> {
  return loadPersonal(
    `GET /me/metrics/${metric}/series`,
    async (token) => {
      const window = dayWindow(days);
      const series = toSeries(
        await apiRequest(`/me/metrics/${metric}/series`, { token, query: { period: "custom", ...window } }),
        metric,
        "30d",
      );
      return inDayWindow(series.points.flatMap((p) => (p.value == null ? [] : [{ at: p.at, value: p.value }])), window);
    },
    { mock: () => inDayWindow(mock(), dayWindow(days)), empty: () => [] },
  );
}

/** GET /me/metrics/body_mass/series (raw weigh-ins, kg) over the last `days` UTC days. */
export const getBodyMassReadings = cache(async (days: number): Promise<TimedValue[]> =>
  rawMetricReadings("body_mass", days, () => health.bodyMassReadings.map((r) => ({ at: r.at, value: r.kg }))),
);

/** GET /me/metrics/hydration/series (every drink, mL) over the last `days` UTC days. */
export const getHydrationHistory = cache(async (days: number): Promise<TimedValue[]> =>
  rawMetricReadings("hydration", days, () => health.hydrationHistory.map((e) => ({ at: e.at, value: e.volumeMl }))),
);

/* ---------------- Environment, radiation ---------------- */

export type EnvironmentData = {
  latest: EnvironmentReading[];
  modules: ModuleStatus[];
  /** CO₂ of the habitat over 24 h, oldest first. */
  co2Series: SeriesPoint[];
  /** Validated alert thresholds: empty until the onboard doctor validates one (docs §8.7). */
  thresholds: EnvironmentThreshold[];
};

/** A validated threshold row of the mission API (see routes/environment-thresholds.ts). */
const toThreshold = (raw: unknown): EnvironmentThreshold => {
  const value = raw as Record<string, unknown>;
  return {
    id: String(value.id ?? ""),
    metric: String(value.metric ?? ""),
    low: Number(value.low),
    high: Number(value.high),
    note: value.note == null ? null : String(value.note),
    validatedBy: String(value.validatedBy ?? value.validated_by ?? ""),
    validatedAt: String(value.validatedAt ?? value.validated_at ?? ""),
  };
};

/** GET /missions/:missionId/environment/latest, raw (shared with the ambient radiation). */
const fetchEnvironmentLatest = cache(async () => apiRequest(`/missions/${mission}/environment/latest`));

/** GET /missions/:missionId/environment/latest + /modules + /environment/series + /thresholds */
export const getEnvironment = cache(async (): Promise<EnvironmentData> =>
  loadPublic<EnvironmentData>(
    "GET /missions/:id/environment/*",
    async () => {
      const [latest, modules, co2, thresholds] = await Promise.all([
        fetchEnvironmentLatest(),
        optional(apiRequest(`/missions/${mission}/modules`), null),
        optional(apiRequest(`/missions/${mission}/environment/series`, { query: { metric: "co2", period: "24h", module: "habitat" } }), null),
        optional(apiRequest(`/missions/${mission}/thresholds`), null),
      ]);
      return {
        latest: toEnvironmentReadings(latest),
        modules: compact(asList(modules, "modules").map(toModuleStatus)),
        co2Series: toSeries(co2, "co2", "24h").points,
        thresholds: asList(thresholds, "thresholds").map(toThreshold),
      };
    },
    {
      mock: () => ({ latest: env.environmentLatest, modules: env.modules, co2Series: env.co2Series24h, thresholds: env.thresholds }),
      empty: () => ({ latest: [], modules: [], co2Series: [], thresholds: [] }),
    },
  ),
);

export type RadiationData = {
  status: RadiationStatus;
  /** false when the personal dosimeter has never reported: `status` is a placeholder. */
  available: boolean;
  /** Cumulative personal dose over the mission, oldest first. */
  cumulative: SeriesPoint[];
};

const placeholderRadiation = (ambient: number | null): RadiationStatus => ({
  cumulativeDoseMGy: 0,
  since: clockNow(),
  missionDay: 0,
  doseRateUGyH: 0,
  dailyAvgMGy: 0,
  // "ok": no dosimeter warning is raised for a dosimeter we know nothing about.
  dosimeter: { id: "", status: "ok", lastPacketAt: clockNow() },
  ambientRateUGyH: ambient ?? 0,
});

/** GET /me/radiation (+ /me/radiation/series, ambient rate from the environment readings) */
export const getRadiation = cache(async (): Promise<RadiationData> =>
  loadPersonal<RadiationData>(
    "GET /me/radiation",
    async (token) => {
      const [raw, series, envLatest] = await Promise.all([
        apiRequest("/me/radiation", { token }),
        optional(apiRequest("/me/radiation/series", { token, query: { period: "mission" } }), null),
        optional(fetchEnvironmentLatest(), null),
      ]);
      const ambient = ambientRadiationRate(envLatest);
      const status = toRadiationStatus(raw, ambient);
      return {
        status: status ?? placeholderRadiation(ambient),
        available: status != null,
        cumulative: toSeries(series, "radiation_dose_cumulative", "custom").points,
      };
    },
    {
      mock: () => ({ status: env.radiation, available: true, cumulative: env.radiationCumulative }),
      empty: () => ({ status: placeholderRadiation(null), available: false, cumulative: [] }),
    },
  ),
);

/* ---------------- Medical history, settings, dashboard ---------------- */

/** GET /me/medical-records */
export const getMedicalRecords = cache(async (): Promise<MedicalRecord[]> =>
  loadPersonal(
    "GET /me/medical-records",
    async (token) => compact(asList(await apiRequest("/me/medical-records", { token }), "records").map(toMedicalRecord)),
    { mock: () => medical.medicalRecords, empty: () => [] },
  ),
);

/** GET /me/reminder-rules */
export const getReminderRules = cache(async (): Promise<ReminderRule[]> =>
  loadPersonal(
    "GET /me/reminder-rules",
    async (token) => compact(asList(await apiRequest("/me/reminder-rules", { token }), "rules").map(toReminderRule)),
    { mock: () => settings.reminderRules, empty: () => [] },
  ),
);

/** GET /preferences, raw (shared by the settings and the default dashboard id). */
const fetchPreferences = cache(async (token: string) => apiRequest("/preferences", { token }));

/** GET /preferences (settings), merged over the defaults. */
export const getUserSettings = cache(async (): Promise<UserSettings> =>
  loadPersonal("GET /preferences", async (token) => toUserSettings(await fetchPreferences(token), settings.userSettings), {
    mock: () => settings.userSettings,
    empty: () => settings.userSettings,
  }),
);

export type DashboardData = {
  layout: DashboardWidget[];
  catalog: WidgetCatalogItem[];
  /** Saved dashboard (PUT /dashboards/:id with `version`); null when none is saved yet. */
  dashboardId: string | null;
  version: number | null;
};

const CATALOG_IDS = new Set<WidgetId>(settings.widgetCatalog.map((w) => w.id));

/** GET /dashboards (default one from /preferences) — gridstack layout + widget catalog (front constant). */
export const getDashboard = cache(async (): Promise<DashboardData> =>
  loadPersonal<DashboardData>(
    "GET /dashboards",
    async (token) => {
      const [dashboards, preferences] = await Promise.all([
        apiRequest("/dashboards", { token }),
        optional(fetchPreferences(token), null),
      ]);
      const saved = pickDashboard(dashboards, defaultDashboardId(preferences));
      const layout = saved ? toDashboardLayout(saved.layout, CATALOG_IDS) : [];
      return {
        // A dashboard saved before the V2 catalog has no known widget: show the default board.
        layout: layout.length ? layout : settings.defaultLayout,
        catalog: settings.widgetCatalog,
        dashboardId: saved?.id ?? null,
        version: saved?.version ?? null,
      };
    },
    {
      mock: () => ({ layout: settings.defaultLayout, catalog: settings.widgetCatalog, dashboardId: null, version: null }),
      empty: () => ({ layout: settings.defaultLayout, catalog: settings.widgetCatalog, dashboardId: null, version: null }),
    },
  ),
);
