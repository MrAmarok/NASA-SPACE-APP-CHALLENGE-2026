/**
 * Mission server responses → UI types (lib/types.ts). Every API shape difference is
 * handled here, in one place:
 * - astronauts are identified by their code ("AX-01") in the UI, by a user UUID in the API;
 * - V2 wording fields (statusLabel, pendingLabel, summary, title, sentence, sourceLabel…)
 *   are not part of the contract and are derived here;
 * - the API sends lists newest first, the charts expect them oldest first;
 * - units / metric names from the simulator are normalized ("C" → "°C").
 *
 * Mappers are written against docs/Data_API_Interface.md §5 and accept the partial
 * shapes the server returns today (null fields, missing objects): they never throw on a
 * missing field, they produce an explicit absence instead.
 */
import { isSleepSchedule } from "../sleep-schedule";
import type {
  Alert,
  Astronaut,
  Category,
  CrewMemberSummary,
  DashboardWidget,
  DataOrigin,
  DataRequest,
  Device,
  EnvironmentReading,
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
  Period,
  PersonalReference,
  Quality,
  QuestionnaireDefinition,
  QuestionnaireResponse,
  RadiationStatus,
  ReminderRule,
  RequestStatus,
  SeriesPoint,
  Severity,
  SleepNight,
  UserSettings,
  WellbeingKey,
  WidgetId,
} from "../types";

/* ------------------------------------------------------------------ */
/* Raw API shapes (what the Elysia routes return today, plus §5 fields) */
/* ------------------------------------------------------------------ */

type Obj = Record<string, unknown>;

export type ApiUser = { id: string; firstname: string; lastname: string };
export type ApiAstronaut = {
  id?: string;
  userId?: string;
  code?: string;
  role?: string;
  missionId?: string | null;
  firstname?: string;
  lastname?: string;
  initials?: string;
  user?: ApiUser;
};
export type ApiLoginResponse = { token: string; expiresAt: string; astronaut: ApiAstronaut };
export type ApiMeResponse = { user: ApiUser & { astronaut?: ApiAstronaut }; astronaut?: ApiAstronaut };
export type ApiMeasurement = Partial<Measurement> & { metric: string; context?: Obj };

/* ------------------------------------------------------------------ */
/* Small guards                                                         */
/* ------------------------------------------------------------------ */

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const oneOf = <T extends string>(v: unknown, values: readonly T[], fallback: T): T =>
  typeof v === "string" && (values as readonly string[]).includes(v) ? (v as T) : fallback;
const byDateAsc = <T>(at: (item: T) => string) => (a: T, b: T) => Date.parse(at(a)) - Date.parse(at(b));
const round = (v: number, digits = 0) => Math.round(v * 10 ** digits) / 10 ** digits;

const ORIGINS = ["manual", "simulated_device", "real_device", "historical_dataset", "derived", "predicted"] as const;
const QUALITIES = ["valid", "suspect", "missing"] as const;
const CATEGORIES: readonly Category[] = ["vitals", "sleep_mind", "activity", "environment", "device"];
const PERIODS: readonly Period[] = ["24h", "7d", "30d", "custom"];

/** Simulator names / units → contract (docs §7). */
const METRIC_ALIASES: Record<string, MetricKey> = { oxygen_pressure: "o2_partial_pressure" };
const UNIT_ALIASES: Record<string, string> = { C: "°C", celsius: "°C", ml: "mL", "bpm ": "bpm" };
export const normalizeMetric = (metric: string): MetricKey => (METRIC_ALIASES[metric] ?? metric) as MetricKey;
const normalizeUnit = (unit: unknown, fallback = ""): string => {
  const u = str(unit);
  return u ? (UNIT_ALIASES[u] ?? u) : fallback;
};

/** Default units, used when the server has no point to infer the unit from. */
export const METRIC_UNITS: Partial<Record<MetricKey, string>> = {
  heart_rate: "bpm",
  respiratory_rate: "/min",
  spo2: "%",
  blood_pressure: "mmHg",
  body_temperature: "°C",
  sleep_duration: "min",
  exercise_duration: "min",
  recovery_hr_1min: "bpm",
  hydration: "mL",
  body_mass: "kg",
  co2: "mmHg",
  o2_partial_pressure: "kPa",
  cabin_pressure: "kPa",
  cabin_temperature: "°C",
  humidity: "%",
  radiation_dose_cumulative: "mGy",
  radiation_dose_rate: "µGy/h",
  ambient_radiation_rate: "µGy/h",
};

/** Plain-language labels (requests, reminders) for the metrics a request can target. */
const METRIC_LABELS: Partial<Record<DataRequest["metric"], string>> = {
  "questionnaire.daily_wellbeing": "Fatigue & mood questionnaire",
  heart_rate: "Heart rate",
  respiratory_rate: "Breathing rate",
  spo2: "SpO₂",
  blood_pressure: "Blood pressure",
  body_temperature: "Body temperature",
  sleep_duration: "Sleep duration",
  sleep_quality: "Sleep quality",
  fatigue: "Fatigue",
  mood: "Mood",
  stress: "Stress",
  exercise_duration: "Exercise",
  perceived_exertion: "Perceived exertion",
  recovery_hr_1min: "1-min heart rate recovery",
  hydration: "Hydration",
  body_mass: "Body mass",
};
export const metricLabel = (metric: DataRequest["metric"]) => METRIC_LABELS[metric] ?? metric;

const pad = (n: number) => String(n).padStart(2, "0");
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const initialsOf = (firstname: string, lastname: string) =>
  `${firstname.charAt(0)}${lastname.charAt(0)}`.toUpperCase() || "?";

/* ------------------------------------------------------------------ */
/* Mission, crew, me                                                    */
/* ------------------------------------------------------------------ */

/** GET /missions/:id → { mission: { id, name, startedAt, crewSize } }. */
export function toMission(raw: unknown, fallbackStartedAt: string): Mission {
  const m = isObj(raw) && isObj(raw.mission) ? raw.mission : isObj(raw) ? raw : {};
  const id = str(m.id) ?? "";
  const name = str(m.name) ?? id;
  return {
    id,
    // The server echoes the id as the name ("artemis-5"): show the mission designation.
    name: name === id ? id.toUpperCase() : name,
    startedAt: str(m.startedAt) ?? fallbackStartedAt,
    crewCount: num(m.crewSize) ?? num(m.crewCount) ?? 0,
  };
}

const ROLE_UNKNOWN = new Set(["unknown", ""]);
const roleLabel = (role: unknown) => {
  const r = str(role);
  return r && !ROLE_UNKNOWN.has(r) ? r : "Crew member";
};

/** Astronaut from an API astronaut / user pair; the UI id is the astronaut code. */
export function toAstronaut(a: ApiAstronaut | undefined, user: Partial<ApiUser> | undefined, missionId: string): Astronaut {
  const firstname = str(a?.firstname) ?? str(user?.firstname) ?? str(a?.user?.firstname) ?? "";
  const lastname = str(a?.lastname) ?? str(user?.lastname) ?? str(a?.user?.lastname) ?? "";
  return {
    id: str(a?.code) ?? str(a?.id) ?? str(a?.userId) ?? str(user?.id) ?? "",
    firstname,
    lastname,
    initials: str(a?.initials) ?? initialsOf(firstname, lastname),
    role: roleLabel(a?.role),
    missionId: str(a?.missionId) ?? missionId,
  };
}

/** Value of a LatestValue | number | null (the crew summary embeds full measurements). */
const latestNumber = (v: unknown): number | null => (isObj(v) ? (v.quality === "missing" ? null : num(v.value)) : num(v));

const STATUS_LABEL: Record<Severity, string> = {
  nominal: "All good",
  caution: "To watch",
  critical: "To check",
};

function pendingLabel(n: number) {
  if (n <= 0) return "Nothing to do today";
  return `${n} ${n > 1 ? "things" : "thing"} to do today`;
}

/** Crew item: flat in the API ({ astronautId: UUID, code, firstname… }), nested in the UI. */
export function toCrewMember(raw: unknown, missionId: string): CrewMemberSummary | null {
  if (!isObj(raw)) return null;
  const astronaut = toAstronaut(
    {
      code: str(raw.code) ?? (isObj(raw.astronaut) ? str(raw.astronaut.code) : null) ?? undefined,
      id: str(raw.astronautId) ?? undefined,
      userId: str(raw.userId) ?? undefined,
      role: str(raw.role) ?? undefined,
      initials: str(raw.initials) ?? undefined,
      firstname: str(raw.firstname) ?? undefined,
      lastname: str(raw.lastname) ?? undefined,
      missionId: str(raw.missionId),
    },
    isObj(raw.astronaut) ? (raw.astronaut as Partial<ApiUser>) : undefined,
    missionId,
  );
  if (!astronaut.id) return null;
  const status = oneOf<Severity>(raw.status, ["nominal", "caution", "critical"], "nominal");
  const headline = str(raw.headline);
  const latest = isObj(raw.latest) ? raw.latest : {};
  const pending = num(raw.pendingRequests) ?? 0;
  return {
    astronaut,
    status,
    statusLabel: str(raw.statusLabel) ?? (status === "nominal" ? STATUS_LABEL.nominal : (headline ?? STATUS_LABEL[status])),
    headline,
    latest: {
      heartRate: latestNumber(latest.heartRate),
      spo2: latestNumber(latest.spo2),
      sleepLastNightMin: latestNumber(latest.sleepLastNight ?? latest.sleepLastNightMin),
    },
    pendingRequests: pending,
    pendingLabel: str(raw.pendingLabel) ?? pendingLabel(pending),
    lastSyncAt: str(raw.lastSyncAt),
  };
}

/** userId (UUID) → astronaut code, to express API ids the way the UI does. */
export function crewIdIndex(rawCrew: unknown[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const raw of rawCrew) {
    if (!isObj(raw)) continue;
    const nested = isObj(raw.astronaut) ? raw.astronaut : {};
    // The code is `code`, or `astronautId` when it differs from the user UUID (§5.1).
    const code =
      str(raw.code) ??
      str(nested.code) ??
      (str(raw.astronautId) && raw.astronautId !== raw.userId ? str(raw.astronautId) : null) ??
      (str(nested.id) && nested.id !== raw.userId ? str(nested.id) : null);
    if (!code) continue;
    for (const id of [raw.astronautId, raw.userId]) if (typeof id === "string") index.set(id, code);
  }
  return index;
}

/* ------------------------------------------------------------------ */
/* Alerts, requests, reminders                                          */
/* ------------------------------------------------------------------ */

export function toAlert(raw: unknown, resolveAstronaut: (id: string) => string = (id) => id): Alert | null {
  if (!isObj(raw) || !str(raw.id)) return null;
  const title = str(raw.title) ?? "Alert";
  const evidence = isObj(raw.evidence) ? raw.evidence : null;
  return {
    id: str(raw.id)!,
    astronautId: resolveAstronaut(str(raw.astronautId) ?? ""),
    category: oneOf(raw.category, CATEGORIES, "vitals"),
    severity: oneOf(raw.severity, ["caution", "critical"] as const, "caution"),
    kind: oneOf(raw.kind, ["validated_rule", "experimental_trend"] as const, "experimental_trend"),
    title,
    summary: str(raw.summary) ?? title,
    message: str(raw.message) ?? "",
    evidence:
      evidence && str(evidence.metric)
        ? {
            metric: normalizeMetric(str(evidence.metric)!),
            window: str(evidence.window) ?? "",
            observed: num(evidence.observed) ?? 0,
            reference: num(evidence.reference) ?? 0,
            delta: num(evidence.delta) ?? 0,
            unit: normalizeUnit(evidence.unit),
          }
        : undefined,
    origin: oneOf(raw.origin, ORIGINS, "derived"),
    source: str(raw.source) ?? "",
    raisedAt: str(raw.raisedAt) ?? str(raw.createdAt) ?? new Date(0).toISOString(),
    acknowledgedAt: str(raw.acknowledgedAt),
    acknowledgedBy: str(raw.acknowledgedBy),
    escalatedAt: str(raw.escalatedAt),
  };
}

const REQUEST_STATUSES: readonly RequestStatus[] = ["pending", "completed", "skipped", "overdue"];

export function toRequest(raw: unknown): DataRequest | null {
  if (!isObj(raw) || !str(raw.id) || !str(raw.metric)) return null;
  const metric = (raw.metric === "questionnaire.daily_wellbeing"
    ? raw.metric
    : normalizeMetric(str(raw.metric)!)) as DataRequest["metric"];
  const progress = isObj(raw.progress) ? raw.progress : null;
  return {
    id: str(raw.id)!,
    ruleId: str(raw.ruleId),
    metric,
    title: str(raw.title) ?? metricLabel(metric),
    dueAt: str(raw.dueAt) ?? new Date(0).toISOString(),
    status: oneOf(raw.status, REQUEST_STATUSES, "pending"),
    completedAt: str(raw.completedAt),
    skippedAt: str(raw.skippedAt),
    reason: str(raw.reason) ?? "",
    progress:
      progress && num(progress.current) != null && num(progress.target) != null
        ? { current: num(progress.current)!, target: num(progress.target)!, unit: str(progress.unit) ?? "" }
        : undefined,
  };
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** V2 sentence of a reminder rule: "Every day at 12:00", "Every 3 h, from 08:00 to 20:00"… */
function reminderSentence(rule: Pick<ReminderRule, "cadence" | "time" | "everyHours" | "window" | "weekday">) {
  switch (rule.cadence) {
    case "daily":
      return rule.time ? `Every day at ${rule.time}` : "Every day";
    case "every_n_hours": {
      const every = `Every ${rule.everyHours ?? 1} h`;
      return rule.window ? `${every}, from ${rule.window.from} to ${rule.window.to}` : every;
    }
    case "on_wake":
      return "Each time you wake up (detected by the watch)";
    case "weekly": {
      const day = rule.weekday != null ? `Every ${WEEKDAYS[rule.weekday % 7]}` : "Every week";
      return rule.time ? `${day} at ${rule.time}` : day;
    }
  }
}

export function toReminderRule(raw: unknown): ReminderRule | null {
  if (!isObj(raw) || !str(raw.id) || !str(raw.metric)) return null;
  const metric = (raw.metric === "questionnaire.daily_wellbeing"
    ? raw.metric
    : normalizeMetric(str(raw.metric)!)) as ReminderRule["metric"];
  const window = isObj(raw.window) && str(raw.window.from) && str(raw.window.to)
    ? { from: str(raw.window.from)!, to: str(raw.window.to)! }
    : undefined;
  const rule = {
    cadence: oneOf(raw.cadence, ["daily", "every_n_hours", "on_wake", "weekly"] as const, "daily"),
    everyHours: num(raw.everyHours) ?? undefined,
    time: str(raw.time) ?? undefined,
    window,
    weekday: num(raw.weekday) ?? undefined,
  };
  return {
    id: str(raw.id)!,
    metric,
    label: str(raw.label) ?? metricLabel(metric),
    ...rule,
    sentence: str(raw.sentence) ?? reminderSentence(rule),
    condition: str(raw.condition) ?? undefined,
    isMedicalProtocol: raw.isMedicalProtocol === true,
    active: raw.active !== false,
  };
}

/* ------------------------------------------------------------------ */
/* Measurements, latest values, series                                  */
/* ------------------------------------------------------------------ */

export function toMeasurement(raw: unknown, resolveAstronaut: (id: string) => string = (id) => id): Measurement | null {
  if (!isObj(raw) || !str(raw.metric)) return null;
  const metric = normalizeMetric(str(raw.metric)!);
  const quality = oneOf<Quality>(raw.quality, QUALITIES, "valid");
  const source = isObj(raw.source) ? raw.source : {};
  const origin = oneOf<DataOrigin>(raw.origin, ORIGINS, "real_device");
  const measuredAt = str(raw.measuredAt) ?? str(raw.at) ?? new Date(0).toISOString();
  const components = isObj(raw.components)
    ? Object.fromEntries(Object.entries(raw.components).filter(([, v]) => typeof v === "number")) as Record<string, number>
    : undefined;
  return {
    id: str(raw.id) ?? `${metric}-${measuredAt}`,
    astronautId: resolveAstronaut(str(raw.astronautId) ?? ""),
    metric,
    value: quality === "missing" ? null : num(raw.value),
    components,
    unit: normalizeUnit(raw.unit, METRIC_UNITS[metric] ?? ""),
    measuredAt,
    receivedAt: str(raw.receivedAt) ?? measuredAt,
    origin,
    source: {
      kind: oneOf(source.kind, ["device", "manual", "import"] as const, origin === "manual" ? "manual" : "device"),
      deviceId: str(source.deviceId) ?? undefined,
      label: str(source.label) ?? (origin === "manual" ? "Manual entry" : "Sensor"),
    },
    quality,
    qualityReason: str(raw.qualityReason) ?? undefined,
    requestId: str(raw.requestId) ?? undefined,
  };
}

export function toReference(raw: unknown): PersonalReference | null {
  if (!isObj(raw) || !str(raw.metric) || num(raw.low) == null || num(raw.high) == null) return null;
  const metric = normalizeMetric(str(raw.metric)!);
  return {
    metric,
    low: num(raw.low)!,
    high: num(raw.high)!,
    unit: normalizeUnit(raw.unit, METRIC_UNITS[metric] ?? ""),
    window: "30d",
    method: str(raw.method) ?? "Personal range over 30 days",
  };
}

/** GET /me/metrics/latest item: a Measurement plus reference / position / nextExpectedAt. */
export function toLatestValue(raw: unknown, references: Map<MetricKey, PersonalReference>): LatestValue | null {
  const m = toMeasurement(raw);
  if (!m || !isObj(raw)) return null;
  const reference = toReference(raw.reference) ?? references.get(m.metric) ?? undefined;
  let position = oneOf(raw.position, ["below", "within", "above", ""] as const, "") || undefined;
  if (!position && reference && m.value != null && m.quality === "valid") {
    position = m.value < reference.low ? "below" : m.value > reference.high ? "above" : "within";
  }
  return { ...m, reference, position, nextExpectedAt: str(raw.nextExpectedAt) ?? undefined };
}

function seriesPoints(raw: unknown): SeriesPoint[] {
  return list(raw)
    .flatMap((p): SeriesPoint[] => {
      if (!isObj(p) || !str(p.at)) return [];
      return [{
        at: str(p.at)!,
        value: num(p.value),
        min: num(p.min) ?? undefined,
        max: num(p.max) ?? undefined,
        count: num(p.count) ?? undefined,
      }];
    })
    .sort(byDateAsc((p) => p.at));
}

/** GET /me/metrics/:metric/series and /missions/:id/environment/series. */
export function toSeries(raw: unknown, metric: MetricKey, period: Period, reference?: PersonalReference): MetricSeries {
  const s = isObj(raw) ? raw : {};
  const points = seriesPoints(s.points);
  const values = points.flatMap((p) => (p.value == null ? [] : [p.value]));
  const summary = isObj(s.summary) ? s.summary : {};
  return {
    metric,
    unit: normalizeUnit(s.unit, METRIC_UNITS[metric] ?? ""),
    period: oneOf(s.period, PERIODS, period),
    bucket: str(s.bucket) ?? undefined,
    points,
    reference: toReference(s.reference) ?? reference,
    summary: {
      avg: round(num(summary.avg) ?? (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0)),
      min: num(summary.min) ?? (values.length ? Math.min(...values) : 0),
      max: num(summary.max) ?? (values.length ? Math.max(...values) : 0),
      points: num(summary.points) ?? values.length,
    },
    annotations: list(s.annotations).flatMap((a) =>
      isObj(a) && str(a.at) && str(a.label) ? [{ at: str(a.at)!, label: str(a.label)! }] : [],
    ),
  };
}

/* ------------------------------------------------------------------ */
/* Sleep, forecasts, questionnaires                                     */
/* ------------------------------------------------------------------ */

export function toSleepNight(raw: unknown): SleepNight | null {
  if (!isObj(raw) || !str(raw.date)) return null;
  return {
    date: str(raw.date)!,
    durationMin: num(raw.durationMin),
    bedAt: str(raw.bedAt),
    wakeAt: str(raw.wakeAt),
    perceivedQuality: num(raw.perceivedQuality),
    origin: oneOf(raw.origin, ORIGINS, "simulated_device"),
    source: str(raw.source) ?? "Watch",
  };
}

export function toSleep(raw: unknown) {
  const s = isObj(raw) ? raw : {};
  const nights = list(s.nights).flatMap((n) => toSleepNight(n) ?? []).sort(byDateAsc((n) => n.date));
  const durations = nights.flatMap((n) => (n.durationMin == null ? [] : [n.durationMin]));
  const stats = isObj(s.stats) ? s.stats : {};
  const avgAll = num(stats.avgAll) ?? num(stats.avgAllMin) ?? (durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0);
  const last5 = durations.slice(-5);
  const avgLast5 = num(stats.avgLast5) ?? num(stats.avgLast5Min) ?? (last5.length ? last5.reduce((a, b) => a + b, 0) / last5.length : 0);
  const reference = toReference(s.reference);
  return {
    nights,
    reference,
    stats: {
      avgAllMin: Math.round(avgAll),
      avgLast5Min: Math.round(avgLast5),
      // The usual duration: middle of the 30-day personal range when the server has one,
      // otherwise the mean of the nights shown (never an invented norm).
      referenceMin: Math.round(reference ? (reference.low + reference.high) / 2 : avgAll),
    },
  };
}

export function toForecast(raw: unknown, metric: MetricKey): Forecast {
  const f = isObj(raw) ? raw : {};
  const points = list(f.points)
    .flatMap((p) =>
      isObj(p) && str(p.at) && num(p.value) != null
        ? [{
            at: str(p.at)!,
            value: num(p.value)!,
            lower: num(p.lower) ?? num(p.value)!,
            upper: num(p.upper) ?? num(p.value)!,
          }]
        : [],
    )
    .sort(byDateAsc((p) => p.at));
  return {
    metric,
    experimental: true,
    method: f.method === "sleep_autoregression" ? "sleep_autoregression" : "linear_regression",
    trainingWindow: str(f.trainingWindow) ?? "",
    horizon: num(f.horizon) ?? points.length,
    generatedAt: str(f.generatedAt) ?? new Date(0).toISOString(),
    points,
  };
}

export function toQuestionnaireDefinition(raw: unknown): QuestionnaireDefinition | null {
  if (!isObj(raw)) return null;
  const questions = list(raw.questions).flatMap((q) => {
    if (!isObj(q) || !str(q.key) || !str(q.label)) return [];
    const scale = isObj(q.scale) ? q.scale : {};
    return [{
      key: oneOf<WellbeingKey>(q.key, ["fatigue", "mood", "stress", "sleep_quality"], "fatigue"),
      label: str(q.label)!,
      help: str(q.help) ?? "",
      scale: { min: 1 as const, max: 5 as const, minLabel: str(scale.minLabel) ?? "", maxLabel: str(scale.maxLabel) ?? "" },
    }];
  });
  if (questions.length === 0) return null;
  return { id: "daily_wellbeing", version: num(raw.version) ?? 1, questions };
}

const WELLBEING_KEYS: readonly WellbeingKey[] = ["fatigue", "mood", "stress", "sleep_quality"];

export function toQuestionnaireResponse(raw: unknown): QuestionnaireResponse | null {
  if (!isObj(raw) || !str(raw.id)) return null;
  // Today the server nests the stored payload ({ answers, note, requestId }) under `answers`.
  const outer = isObj(raw.answers) ? raw.answers : {};
  const inner = isObj(outer.answers) ? outer.answers : outer;
  const answers: QuestionnaireResponse["answers"] = {};
  for (const key of WELLBEING_KEYS) {
    const v = num(inner[key]);
    if (v != null && v >= 1 && v <= 5) answers[key] = v;
  }
  const answeredAt = str(raw.answeredAt);
  return {
    id: str(raw.id)!,
    requestId: str(raw.requestId) ?? str(outer.requestId),
    dueAt: str(raw.dueAt) ?? answeredAt ?? new Date(0).toISOString(),
    answeredAt,
    // Returned by the server, hence synced (pending_sync only exists in the local outbox).
    syncedAt: str(raw.syncedAt) ?? answeredAt,
    answers,
    note: str(raw.note) ?? str(outer.note) ?? undefined,
    status: oneOf(raw.status, ["completed", "skipped", "overdue", "pending_sync"] as const, "completed"),
  };
}

/* ------------------------------------------------------------------ */
/* Activity, hydration                                                  */
/* ------------------------------------------------------------------ */

const EXERCISE_TYPES: Record<string, string> = {
  treadmill: "Treadmill",
  ared: "ARED resistance",
  cycle: "Cycle ergometer",
  rest: "Rest",
};
const exerciseType = (type: unknown) => {
  const t = str(type) ?? "Session";
  return EXERCISE_TYPES[t.toLowerCase()] ?? t;
};

/** `today` = "YYYY-MM-DD" (UTC) of the current clock: that day is the one in progress. */
export function toExerciseDay(raw: unknown, today: string, goalFallback: number): ExerciseDay | null {
  if (!isObj(raw) || !str(raw.date)) return null;
  const date = str(raw.date)!;
  return {
    date,
    minutes: num(raw.minutes),
    goal: num(raw.goal) ?? goalFallback,
    restDay: raw.restDay === true,
    inProgress: raw.inProgress === true || date.slice(0, 10) === today,
  };
}

export function toExerciseSession(raw: unknown): ExerciseSession | null {
  if (!isObj(raw) || !str(raw.id) || !str(raw.startedAt)) return null;
  return {
    id: str(raw.id)!,
    startedAt: str(raw.startedAt)!,
    type: exerciseType(raw.type),
    durationMin: num(raw.durationMin) ?? 0,
    avgHeartRate: num(raw.avgHeartRate),
    perceivedExertion: num(raw.perceivedExertion),
    origin: oneOf(raw.origin, ORIGINS, "simulated_device"),
    source: str(raw.source) ?? "Watch",
  };
}

export function toBreakdown(raw: unknown) {
  return list(raw).flatMap((b) =>
    isObj(b) && str(b.type) ? [{ type: exerciseType(b.type), minutes: num(b.minutes) ?? 0, share: num(b.share) ?? 0 }] : [],
  );
}

export function toNextSession(raw: unknown) {
  return isObj(raw) && str(raw.at)
    ? { type: exerciseType(raw.type), at: str(raw.at)!, durationMin: num(raw.durationMin) ?? 0 }
    : null;
}

/** Goal value of GET /me/goals ({ goals: [{ metric, target, unit }] }), if any. */
export function goalTarget(raw: unknown, metric: MetricKey): number | null {
  const goals = isObj(raw) ? list(raw.goals) : list(raw);
  for (const g of goals) {
    if (isObj(g) && normalizeMetric(str(g.metric) ?? "") === metric) return num(g.target) ?? num(g.value);
  }
  return null;
}

const drinkLabel = (drink: unknown) => {
  const d = str(drink);
  return !d || d === "manual" ? "Drink" : d;
};

export function toHydrationDay(raw: unknown, today: string, goalFallback: number): HydrationDay {
  const h = isObj(raw) ? raw : {};
  const entries = list(h.entries)
    .flatMap((e) =>
      isObj(e) && str(e.id) && str(e.at)
        ? [{ id: str(e.id)!, at: str(e.at)!, drink: drinkLabel(e.drink), volumeMl: num(e.volumeMl) ?? 0 }]
        : [],
    )
    .sort(byDateAsc((e) => e.at));
  return {
    date: str(h.date) ?? today,
    totalMl: num(h.totalMl) ?? entries.reduce((sum, e) => sum + e.volumeMl, 0),
    goalMl: num(h.goalMl) ?? goalFallback,
    entries,
    nextRequestAt: str(h.nextRequestAt),
  };
}

/* ------------------------------------------------------------------ */
/* Environment, radiation, devices                                      */
/* ------------------------------------------------------------------ */

/** Cabin readings shown on the Environment screen, in display order. */
export const ENVIRONMENT_METRICS: { metric: MetricKey; label: string }[] = [
  { metric: "co2", label: "CO₂" },
  { metric: "o2_partial_pressure", label: "Oxygen" },
  { metric: "cabin_pressure", label: "Pressure" },
  { metric: "cabin_temperature", label: "Temperature" },
  { metric: "humidity", label: "Humidity" },
];

const MODULE_LABELS: Record<string, string> = {
  laboratory: "Laboratory",
  habitat: "Habitat",
  node_2: "Node 2",
  airlock: "Airlock",
};
const moduleLabel = (key: string) => MODULE_LABELS[key.toLowerCase()] ?? capitalize(key.replace(/_/g, " "));

/**
 * GET /missions/:id/environment/latest → readings. Accepts the §5.7 reading shape and the
 * Measurement shape the server sends today; keeps the cabin metrics only, latest first.
 */
export function toEnvironmentReadings(raw: unknown): EnvironmentReading[] {
  const readings = isObj(raw) ? list(raw.readings) : list(raw);
  const latest = new Map<MetricKey, EnvironmentReading>();
  for (const r of readings) {
    if (!isObj(r) || !str(r.metric)) continue;
    const metric = normalizeMetric(str(r.metric)!);
    const meta = ENVIRONMENT_METRICS.find((m) => m.metric === metric);
    if (!meta) continue;
    const at = str(r.at) ?? str(r.measuredAt) ?? new Date(0).toISOString();
    const previous = latest.get(metric);
    if (previous && Date.parse(previous.at) >= Date.parse(at)) continue;
    const context = isObj(r.context) ? r.context : {};
    const quality = oneOf<Quality>(r.quality, QUALITIES, "valid");
    latest.set(metric, {
      metric,
      label: meta.label,
      value: quality === "missing" ? null : num(r.value),
      unit: normalizeUnit(r.unit, METRIC_UNITS[metric] ?? ""),
      at,
      avg24h: num(r.avg24h),
      module: moduleLabel(str(r.module) ?? str(context.module) ?? "habitat"),
      origin: oneOf(r.origin, ORIGINS, "simulated_device"),
      quality,
    });
  }
  return ENVIRONMENT_METRICS.flatMap((m) => latest.get(m.metric) ?? []);
}

/** Ambient radiation of the habitat (≠ personal dose), from the environment readings. */
export function ambientRadiationRate(raw: unknown): number | null {
  const readings = isObj(raw) ? list(raw.readings) : list(raw);
  let best: { at: number; value: number } | null = null;
  for (const r of readings) {
    if (!isObj(r) || r.metric !== "ambient_radiation_rate" || num(r.value) == null) continue;
    const at = Date.parse(str(r.at) ?? str(r.measuredAt) ?? "") || 0;
    if (!best || at > best.at) best = { at, value: num(r.value)! };
  }
  return best?.value ?? null;
}

export function toModuleStatus(raw: unknown): ModuleStatus | null {
  if (!isObj(raw) || !str(raw.module)) return null;
  const key = str(raw.module)!;
  const values = isObj(raw.values) ? raw.values : {};
  return {
    module: key,
    label: str(raw.label) ?? moduleLabel(key),
    sensorId: str(raw.sensorId) ?? "",
    simulated: raw.simulated !== false,
    status: oneOf(raw.status, ["nominal", "partial", "offline"] as const, "offline"),
    lastReadingAt: str(raw.lastReadingAt),
    values: {
      co2: num(values.co2),
      temperature: num(values.cabin_temperature) ?? num(values.temperature),
      humidity: num(values.humidity),
    },
  };
}

/**
 * GET /me/radiation (§5.7). null when the dosimeter has never sent anything. The contract
 * sends the dose rate as { value, window }, the UI as a number.
 */
export function toRadiationStatus(raw: unknown, ambientRateUGyH: number | null): RadiationStatus | null {
  if (!isObj(raw)) return null;
  const cumulative = num(raw.cumulativeDoseMGy);
  const dosimeter = isObj(raw.dosimeter) ? raw.dosimeter : null;
  if (cumulative == null || !dosimeter) return null;
  const rate = isObj(raw.doseRateUGyH) ? num(raw.doseRateUGyH.value) : num(raw.doseRateUGyH);
  return {
    cumulativeDoseMGy: cumulative,
    since: str(raw.since) ?? new Date(0).toISOString(),
    missionDay: num(raw.missionDay) ?? 0,
    doseRateUGyH: rate ?? 0,
    dailyAvgMGy: num(raw.dailyAvgMGy) ?? 0,
    dosimeter: {
      id: str(dosimeter.id) ?? "",
      status: oneOf(dosimeter.status, ["ok", "weak_signal", "offline"] as const, "offline"),
      lastPacketAt: str(dosimeter.lastPacketAt) ?? new Date(0).toISOString(),
    },
    ambientRateUGyH: num(raw.ambientRateUGyH) ?? ambientRateUGyH ?? 0,
  };
}

export function toDevice(raw: unknown): Device | null {
  if (!isObj(raw) || !str(raw.id)) return null;
  return {
    id: str(raw.id)!,
    kind: oneOf(raw.kind, ["watch", "vest", "oximeter", "dosimeter", "env_sensor", "manual"] as const, "manual"),
    label: str(raw.label) ?? str(raw.id)!,
    simulated: raw.simulated === true,
    status: oneOf(raw.status, ["connected", "weak_signal", "offline", "manual"] as const, "offline"),
    lastSeenAt: str(raw.lastSeenAt),
  };
}

/* ------------------------------------------------------------------ */
/* Medical records                                                      */
/* ------------------------------------------------------------------ */

function attachmentsSummary(record: Pick<MedicalRecord, "attachments" | "results">) {
  const parts = record.attachments.map((a) => {
    if (a.kind === "pdf") return a.pages ? `PDF ${a.pages} p.` : a.count > 1 ? `${a.count} PDFs` : "PDF";
    return `${a.count} image${a.count > 1 ? "s" : ""}`;
  });
  if (record.results?.length) parts.push(`${record.results.length} parameter${record.results.length > 1 ? "s" : ""}`);
  return parts.join(" · ");
}

export function toMedicalRecord(raw: unknown): MedicalRecord | null {
  if (!isObj(raw) || !str(raw.id) || !str(raw.performedAt)) return null;
  const source = oneOf(raw.source, ["import", "entry"] as const, "import");
  const attachments = list(raw.attachments).flatMap((a) =>
    isObj(a)
      ? [{
          kind: oneOf(a.kind, ["pdf", "image"] as const, "pdf"),
          count: num(a.count) ?? 1,
          sizeBytes: num(a.sizeBytes) ?? undefined,
          pages: num(a.pages) ?? undefined,
        }]
      : [],
  );
  const results = list(raw.results).flatMap((r) => {
    if (!isObj(r) || !str(r.parameter)) return [];
    const range = isObj(r.labRange) ? r.labRange : {};
    return [{
      parameter: str(r.parameter)!,
      value: num(r.value) ?? str(r.value) ?? "—",
      unit: str(r.unit) ?? "",
      labRange: { low: num(range.low) ?? undefined, high: num(range.high) ?? undefined, text: str(range.text) ?? "" },
      labFlag: oneOf(r.labFlag, ["within", "below", "above", ""] as const, "") || null,
    }];
  });
  const notes = list(raw.notes).flatMap((n) =>
    isObj(n) && str(n.id) && str(n.text)
      ? [{ id: str(n.id)!, author: str(n.author) ?? "", at: str(n.at) ?? str(raw.performedAt)!, text: str(n.text)! }]
      : [],
  );
  const record = {
    id: str(raw.id)!,
    type: oneOf(raw.type, ["lab", "imaging", "cognitive", "observation", "reference_exam"] as const, "observation"),
    title: str(raw.title) ?? "Medical document",
    performedAt: str(raw.performedAt)!,
    preflight: raw.preflight === true,
    source,
    sourceLabel: str(raw.sourceLabel) ?? (source === "import" ? "Import" : "Entry"),
    author: str(raw.author) ?? "",
    status: oneOf(raw.status, ["new", "read"] as const, "read"),
    attachments,
    syncStatus: oneOf(raw.syncStatus, ["synced", "pending"] as const, "synced"),
    summary: "",
    reference: str(raw.reference) ?? undefined,
    results: results.length ? results : undefined,
    notes,
  } satisfies MedicalRecord;
  return { ...record, summary: str(raw.summary) ?? attachmentsSummary(record) };
}

/* ------------------------------------------------------------------ */
/* Preferences, dashboards                                              */
/* ------------------------------------------------------------------ */

/** `settings` of GET /preferences (§5.10), merged over the defaults. */
export function toUserSettings(raw: unknown, defaults: UserSettings): UserSettings {
  const prefs = isObj(raw) && isObj(raw.preferences) ? raw.preferences : isObj(raw) ? raw : {};
  const s = isObj(prefs.settings) ? prefs.settings : {};
  const privacy = isObj(s.privacy) ? s.privacy : {};
  const schedule = isObj(s.sleepSchedule) ? s.sleepSchedule : null;
  return {
    defaultPeriod: oneOf(s.defaultPeriod, ["24h", "7d", "30d"] as const, defaults.defaultPeriod),
    sleepSchedule: schedule && isSleepSchedule(schedule) ? { bedtime: schedule.bedtime, wakeTime: schedule.wakeTime } : defaults.sleepSchedule,
    privacy: {
      questionnaireVisibility: "me_and_medical_team",
      shareReadinessWithCommand:
        typeof privacy.shareReadinessWithCommand === "boolean"
          ? privacy.shareReadinessWithCommand
          : defaults.privacy.shareReadinessWithCommand,
      offlineRetentionDays: num(privacy.offlineRetentionDays) ?? defaults.privacy.offlineRetentionDays,
      sessionLockMinutes: num(privacy.sessionLockMinutes) ?? defaults.privacy.sessionLockMinutes,
    },
  };
}

/** Default dashboard id of GET /preferences. */
export const defaultDashboardId = (raw: unknown): string | null =>
  isObj(raw) && isObj(raw.preferences) ? str(raw.preferences.defaultDashboardId) : null;

/**
 * Saved gridstack layout (§6.1): the server stores { width, height }, gridstack uses { w, h }.
 * Unknown widget ids (dashboards created before the V2 catalog) are dropped.
 */
export function toDashboardLayout(rawLayout: unknown, knownIds: ReadonlySet<WidgetId>): DashboardWidget[] {
  return list(rawLayout).flatMap((item) => {
    if (!isObj(item) || !knownIds.has(item.id as WidgetId)) return [];
    const w = num(item.w) ?? num(item.width);
    const h = num(item.h) ?? num(item.height);
    if (w == null || h == null) return [];
    return [{
      id: item.id as WidgetId,
      x: num(item.x) ?? 0,
      y: num(item.y) ?? 0,
      w,
      h,
      visible: item.visible !== false,
      period: oneOf(item.period, PERIODS, "7d"),
    }];
  });
}

export type ApiDashboard = { id: string; version: number; layout: unknown };

/** Picks the preferred dashboard of GET /dashboards (the default one, else the first). */
export function pickDashboard(raw: unknown, preferredId: string | null): ApiDashboard | null {
  const dashboards = (isObj(raw) ? list(raw.dashboards) : list(raw)).filter(isObj);
  const chosen = dashboards.find((d) => d.id === preferredId) ?? dashboards[0];
  if (!chosen || !str(chosen.id)) return null;
  return { id: str(chosen.id)!, version: num(chosen.version) ?? 1, layout: chosen.layout };
}

/* ------------------------------------------------------------------ */
/* Time helpers for mappers                                             */
/* ------------------------------------------------------------------ */

/** "YYYY-MM-DD" (UTC) of an ISO instant. */
export const utcDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
