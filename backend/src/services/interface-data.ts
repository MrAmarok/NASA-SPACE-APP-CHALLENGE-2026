import { and, asc, desc, eq, gte, inArray, isNotNull, lt, lte, sql, SQL } from "drizzle-orm";
import { db } from "../db";
import { astronaut, telemetryEvent, user } from "../schemas";
import { sleepForecast } from "./sleep-forecast";
import { pickNights, pickNightsByUser, type NightCandidate } from "./sleep-nights";
import {
  bucketSamples,
  DAY_MS,
  HOUR_MS,
  linearForecast,
  mean,
  MINUTE_MS,
  personalRange,
  positionFor,
  Range,
  round,
  Sample,
  summarize,
  toPoints,
} from "./metric-math";

export type DataOrigin =
  | "manual"
  | "simulated_device"
  | "real_device"
  | "historical_dataset"
  | "derived"
  | "predicted";

export type Quality = "valid" | "suspect" | "missing";
export type Severity = "nominal" | "caution" | "critical";

export type Measurement = {
  id: string;
  clientId?: string;
  astronautId: string;
  metric: string;
  value: number | null;
  components?: Record<string, number>;
  unit: string;
  measuredAt: string;
  receivedAt: string;
  origin: DataOrigin;
  source: {
    kind: "device" | "manual" | "import";
    deviceId?: string;
    label: string;
  };
  quality: Quality;
  qualityReason?: string;
  requestId?: string;
  context?: Record<string, string | number | boolean>;
};

export type PersonalReference = {
  metric: string;
  low: number;
  high: number;
  unit: string;
  window: "30d";
  method: string;
  /** Personal mean when the method is a mean (sleep: 410 min = 6 h 50). */
  mean?: number;
};

export type LatestValue = Measurement & {
  reference?: PersonalReference;
  position?: "below" | "within" | "above";
  nextExpectedAt?: string;
};

export type TelemetryRow = typeof telemetryEvent.$inferSelect;

/** `telemetry_event.name` values used by the interface (see docs/api.md). */
export const EVENT_NAMES = {
  /** Raw readings: "metric" (devices / simulator) or "measurement" (app, seed). */
  measurement: ["metric", "measurement"],
  /** Pre-aggregated device readings (properties: bucket, count, min, max). */
  aggregate: "measurement.aggregate",
  missionStarted: "mission.started",
  crewStatus: "crew.status",
  reference: "reference.personal",
  forecast: "forecast",
  deviceStatus: "device.status",
  syncCompleted: "sync.completed",
  questionnaire: "questionnaire.daily_wellbeing",
} as const;

const MEASUREMENT_NAMES: string[] = [...EVENT_NAMES.measurement];
const SERIES_NAMES: string[] = [...EVENT_NAMES.measurement, EVENT_NAMES.aggregate];

export type MetricCategory = "vitals" | "sleep_mind" | "activity" | "environment";

/** Metric catalog (docs/Data_API_Interface.md §7). Order = display order. */
export const metricCatalog: Record<
  string,
  { unit: string; category: MetricCategory; label: string; scope: "personal" | "mission" }
> = {
  heart_rate: { unit: "bpm", category: "vitals", label: "Heart rate", scope: "personal" },
  spo2: { unit: "%", category: "vitals", label: "SpO₂", scope: "personal" },
  blood_pressure: { unit: "mmHg", category: "vitals", label: "Blood pressure", scope: "personal" },
  respiratory_rate: { unit: "/min", category: "vitals", label: "Breathing rate", scope: "personal" },
  body_temperature: { unit: "°C", category: "vitals", label: "Body temperature", scope: "personal" },
  sleep_duration: { unit: "min", category: "sleep_mind", label: "Sleep duration", scope: "personal" },
  sleep_quality: { unit: "/5", category: "sleep_mind", label: "Sleep quality", scope: "personal" },
  fatigue: { unit: "/5", category: "sleep_mind", label: "Fatigue", scope: "personal" },
  mood: { unit: "/5", category: "sleep_mind", label: "Mood", scope: "personal" },
  stress: { unit: "/5", category: "sleep_mind", label: "Stress", scope: "personal" },
  exercise_duration: { unit: "min", category: "activity", label: "Exercise", scope: "personal" },
  perceived_exertion: { unit: "/10", category: "activity", label: "Perceived exertion", scope: "personal" },
  recovery_hr_1min: { unit: "bpm", category: "activity", label: "1-min heart rate recovery", scope: "personal" },
  hydration: { unit: "mL", category: "activity", label: "Hydration", scope: "personal" },
  body_mass: { unit: "kg", category: "activity", label: "Body mass", scope: "personal" },
  co2: { unit: "mmHg", category: "environment", label: "CO₂", scope: "mission" },
  o2_partial_pressure: { unit: "kPa", category: "environment", label: "Oxygen", scope: "mission" },
  cabin_pressure: { unit: "kPa", category: "environment", label: "Pressure", scope: "mission" },
  cabin_temperature: { unit: "°C", category: "environment", label: "Temperature", scope: "mission" },
  humidity: { unit: "%", category: "environment", label: "Humidity", scope: "mission" },
  ambient_radiation_rate: { unit: "µGy/h", category: "environment", label: "Ambient radiation", scope: "mission" },
  radiation_dose_cumulative: { unit: "mGy", category: "environment", label: "Cumulative dose", scope: "personal" },
  radiation_dose_rate: { unit: "µGy/h", category: "environment", label: "Dose rate", scope: "personal" },
};

const metricOrder = Object.keys(metricCatalog);
const byMetricOrder = (a: string, b: string) =>
  (metricOrder.indexOf(a) + 1 || 999) - (metricOrder.indexOf(b) + 1 || 999);

/** Habitat-level metrics, reported per module by the environment sensors. */
export const ENVIRONMENT_METRICS = metricOrder.filter(
  (metric) => metricCatalog[metric].scope === "mission",
);

export const isEnvironmentMetric = (metric?: string | null) =>
  !!metric && ENVIRONMENT_METRICS.includes(metric);

export const metricsInCategory = (category?: string) =>
  category
    ? metricOrder.filter(
        (metric) =>
          metricCatalog[metric].category === category &&
          metricCatalog[metric].scope === "personal",
      )
    : [];

export const MODULES: { id: string; label: string }[] = [
  { id: "laboratory", label: "Laboratory" },
  { id: "habitat", label: "Habitat" },
  { id: "node_2", label: "Node 2" },
  { id: "airlock", label: "Airlock" },
];
export const moduleLabel = (module: string) =>
  MODULES.find((entry) => entry.id === module)?.label ?? module;
const byModuleOrder = (a: string, b: string) =>
  (MODULES.findIndex((entry) => entry.id === a) + 1 || 999) -
  (MODULES.findIndex((entry) => entry.id === b) + 1 || 999);

/** Unit normalization: the MQTT simulator sends "C" for °C. */
export const normalizeUnit = (unit?: string | null): string => {
  if (!unit) return "";
  if (unit === "C" || unit === "degC" || unit === "celsius") return "°C";
  if (unit === "uGy/h") return "µGy/h";
  return unit;
};

const origins = new Set<DataOrigin>([
  "manual",
  "simulated_device",
  "real_device",
  "historical_dataset",
  "derived",
  "predicted",
]);

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const text = (value: unknown) => (typeof value === "string" ? value : undefined);
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/**
 * Sleep is one value per night, whatever the number of `sleep_duration` rows recorded for it
 * (the watch, then the astronaut's confirmation or correction). Every reader — GET /me/sleep,
 * the latest values, the series, the personal range and the forecast — keeps one row per
 * night with the same rule (services/sleep-nights.ts): manual first, latest correction wins.
 */
const SLEEP_METRIC = "sleep_duration";
const nightOf = (row: TelemetryRow): NightCandidate => {
  const properties = record(row.properties);
  return {
    wakeAt: text(properties.wakeAt) ?? row.occurredAt.toISOString(),
    manual: properties.origin === "manual",
    createdAt: row.createdAt.getTime(),
  };
};
/** One `sleep_duration` row per (user, night); other metrics' rows pass through untouched. */
const oneRowPerNight = (rows: TelemetryRow[]): TelemetryRow[] => {
  const sleep = rows.filter((row) => row.metric === SLEEP_METRIC);
  if (!sleep.length) return rows;
  const kept = new Set(pickNightsByUser(sleep, (row) => row.userId, nightOf));
  return rows.filter((row) => row.metric !== SLEEP_METRIC || kept.has(row));
};

const internalProperties = new Set([
  "origin",
  "quality",
  "qualityReason",
  "clientId",
  "deviceId",
  "requestId",
  "components",
  "sourceLabel",
  "annotation",
]);

export const qualityOf = (event: TelemetryRow): Quality => {
  const quality = record(event.properties).quality;
  if (quality === "suspect" || quality === "missing") return quality;
  return event.value === null && event.metric ? "missing" : "valid";
};

/**
 * Maps a stored telemetry event to the §5.2 `Measurement`. `astronautId`
 * defaults to the user id; routes pass the astronaut code ("AX-01").
 */
export const measurementFor = (
  event: TelemetryRow,
  astronautId?: string,
): Measurement => {
  const properties = record(event.properties);
  const origin =
    typeof properties.origin === "string" && origins.has(properties.origin as DataOrigin)
      ? (properties.origin as DataOrigin)
      : properties.synthetic === true || event.source?.includes("simulat")
        ? "simulated_device"
        : "real_device";
  const quality = qualityOf(event);
  const sourceKind =
    origin === "manual" ? "manual" : origin === "historical_dataset" ? "import" : "device";

  return {
    id: event.id,
    clientId: text(properties.clientId),
    astronautId: astronautId ?? event.userId ?? "",
    metric: event.metric ?? event.name,
    value: quality === "missing" ? null : event.value,
    components:
      properties.components && typeof properties.components === "object"
        ? (properties.components as Record<string, number>)
        : undefined,
    unit: normalizeUnit(event.unit),
    measuredAt: event.occurredAt.toISOString(),
    receivedAt: event.createdAt.toISOString(),
    origin,
    source: {
      kind: sourceKind,
      deviceId: text(properties.deviceId),
      label: text(properties.sourceLabel) ?? event.source ?? sourceKind,
    },
    quality,
    qualityReason: text(properties.qualityReason),
    requestId: text(properties.requestId),
    context: Object.fromEntries(
      Object.entries(properties).filter(
        ([key, value]) =>
          !internalProperties.has(key) &&
          ["string", "number", "boolean"].includes(typeof value),
      ),
    ) as Record<string, string | number | boolean>,
  };
};

/** Single-argument form, safe as an `Array.map` callback. */
export const measurementFromEvent = (event: TelemetryRow): Measurement =>
  measurementFor(event);

const sampleFromEvent = (event: TelemetryRow): Sample => {
  const properties = record(event.properties);
  return {
    at: event.occurredAt.getTime(),
    value: event.value,
    quality: qualityOf(event),
    count: num(properties.count),
    min: num(properties.min),
    max: num(properties.max),
  };
};

const referenceFromEvent = (event: TelemetryRow): PersonalReference | undefined => {
  const properties = record(event.properties);
  const low = num(properties.low);
  const high = num(properties.high);
  if (low === undefined || high === undefined || !event.metric) return undefined;
  return {
    metric: event.metric,
    low,
    high,
    unit: normalizeUnit(event.unit) || metricCatalog[event.metric]?.unit || "",
    window: "30d",
    method: text(properties.method) ?? "P10–P90 over 30 days",
    ...(num(properties.mean) !== undefined ? { mean: num(properties.mean) } : {}),
  };
};

/** Metrics for which a personal range is computed when none is stored. */
const REFERENCE_METRICS = ["heart_rate", "spo2", "respiratory_rate", "sleep_duration", "body_temperature"];

const initialsOf = (firstname: string, lastname: string) =>
  `${firstname[0] ?? ""}${lastname[0] ?? ""}`.toUpperCase();

export type AstronautProfile = {
  id: string;
  code: string;
  userId: string;
  firstname: string;
  lastname: string;
  initials: string;
  role: string;
  missionId: string | null;
};

const profileOf = (
  userRow: typeof user.$inferSelect,
  astronautRow: typeof astronaut.$inferSelect,
): AstronautProfile => ({
  id: astronautRow.code,
  code: astronautRow.code,
  userId: userRow.id,
  firstname: userRow.firstname,
  lastname: userRow.lastname,
  initials: initialsOf(userRow.firstname, userRow.lastname),
  role: astronautRow.role,
  missionId: astronautRow.missionId,
});

/** Live crew signals computed by the alert and request domains. */
export type CrewSignals = {
  /** Alerts of the mission (resolved ones included), astronautId = code. */
  alerts?: {
    astronautId: string;
    severity: string;
    title: string;
    summary: string;
    raisedAt: string;
    resolvedAt?: string | null;
  }[];
  /** Open (pending + overdue) requests today, by user id, for users with reminders. */
  openRequests?: Map<string, number>;
};

/** Pending request due times by metric (BP "reading expected at 15:00"). */
export type Expectations = Map<string, string>;

const statusRank: Record<string, number> = { nominal: 0, caution: 1, critical: 2 };
const defaultStatusLabel: Record<Severity, string> = {
  nominal: "All good",
  caution: "To watch",
  critical: "To check",
};
export const pendingLabelFor = (count: number) =>
  count === 0
    ? "Nothing to do today"
    : `${count} ${count > 1 ? "things" : "thing"} to do today`;

export class InterfaceData {
  /** Raw events of a user, newest first (kept for the other domains). */
  public async userEvents(
    userId: string,
    options: { metric?: string; from?: Date; to?: Date; limit?: number } = {},
  ) {
    const conditions = [eq(telemetryEvent.userId, userId)];
    if (options.metric) conditions.push(eq(telemetryEvent.metric, options.metric));
    if (options.from) conditions.push(gte(telemetryEvent.occurredAt, options.from));
    if (options.to) conditions.push(lte(telemetryEvent.occurredAt, options.to));

    return db
      .select()
      .from(telemetryEvent)
      .where(and(...conditions))
      .orderBy(desc(telemetryEvent.occurredAt))
      .limit(options.limit ?? 500);
  }

  public async missionEvents(missionId: string, limit = 500) {
    return db
      .select()
      .from(telemetryEvent)
      .where(eq(telemetryEvent.missionId, missionId))
      .orderBy(desc(telemetryEvent.occurredAt))
      .limit(limit);
  }

  /** Crew members of a mission, from the astronaut registry. */
  public async crew(missionId: string) {
    return db
      .select({ user, astronaut })
      .from(astronaut)
      .innerJoin(user, eq(astronaut.userId, user.id))
      .where(eq(astronaut.missionId, missionId))
      .orderBy(asc(astronaut.code));
  }

  public async astronautProfile(userId: string): Promise<AstronautProfile | undefined> {
    const [row] = await db
      .select({ user, astronaut })
      .from(astronaut)
      .innerJoin(user, eq(astronaut.userId, user.id))
      .where(eq(astronaut.userId, userId))
      .limit(1);
    return row ? profileOf(row.user, row.astronaut) : undefined;
  }

  /** Astronaut code of a user ("AX-01"), or the user id when none is configured. */
  public async codeFor(userId: string): Promise<string> {
    return (await this.astronautProfile(userId))?.code ?? userId;
  }

  /* ---------- Mission ---------- */

  public async mission(missionId: string, now = new Date()) {
    const [started] = await db
      .select()
      .from(telemetryEvent)
      .where(
        and(
          eq(telemetryEvent.missionId, missionId),
          eq(telemetryEvent.name, EVENT_NAMES.missionStarted),
        ),
      )
      .orderBy(desc(telemetryEvent.createdAt))
      .limit(1);
    const members = await this.crew(missionId);
    let startedAt = started?.occurredAt ?? null;
    if (!startedAt) {
      const [first] = await db
        .select({ at: telemetryEvent.occurredAt })
        .from(telemetryEvent)
        .where(eq(telemetryEvent.missionId, missionId))
        .orderBy(asc(telemetryEvent.occurredAt))
        .limit(1);
      startedAt = first?.at ?? null;
    }
    if (!started && !members.length && !startedAt) return undefined;
    return {
      id: missionId,
      name: text(record(started?.properties).name) ?? missionId,
      startedAt: startedAt?.toISOString() ?? null,
      missionDay: startedAt
        ? Math.floor((now.getTime() - startedAt.getTime()) / DAY_MS)
        : null,
      crewCount: members.length,
      /** Same as crewCount, kept for earlier clients. */
      crewSize: members.length,
    };
  }

  /* ---------- Latest values and references ---------- */

  /**
   * Latest reading per (user, metric). The last actual value wins over a
   * later explicit "missing" marker, which stays visible in /me/measurements.
   */
  public async latestRows(
    userIds: string[],
    options: { metrics?: string[]; now?: Date } = {},
  ): Promise<TelemetryRow[]> {
    if (!userIds.length) return [];
    const latest = await db
      .selectDistinctOn([telemetryEvent.userId, telemetryEvent.metric])
      .from(telemetryEvent)
      .where(
        and(
          inArray(telemetryEvent.userId, userIds),
          inArray(telemetryEvent.name, MEASUREMENT_NAMES),
          isNotNull(telemetryEvent.metric),
          options.metrics?.length ? inArray(telemetryEvent.metric, options.metrics) : undefined,
          lte(telemetryEvent.occurredAt, options.now ?? new Date()),
        ),
      )
      .orderBy(
        telemetryEvent.userId,
        telemetryEvent.metric,
        sql`(${telemetryEvent.value} is null or coalesce(${telemetryEvent.properties}->>'quality', '') = 'missing')`,
        desc(telemetryEvent.occurredAt),
      );
    if (options.metrics?.length && !options.metrics.includes(SLEEP_METRIC)) return latest;
    const lastNights = await this.lastNightRows(userIds, options.now ?? new Date());
    return latest.map((row) => (row.metric === SLEEP_METRIC && row.userId && lastNights.get(row.userId)) || row);
  }

  /**
   * Last night of each user (manual entry first, latest correction), among the nights of the
   * last 3 days with a value: the latest `sleep_duration` row may be the watch reading of a
   * night the astronaut corrected, or an older night recorded late.
   */
  private async lastNightRows(userIds: string[], now: Date): Promise<Map<string, TelemetryRow>> {
    const rows = await db
      .select()
      .from(telemetryEvent)
      .where(
        and(
          inArray(telemetryEvent.userId, userIds),
          inArray(telemetryEvent.name, MEASUREMENT_NAMES),
          eq(telemetryEvent.metric, SLEEP_METRIC),
          isNotNull(telemetryEvent.value),
          gte(telemetryEvent.occurredAt, new Date(now.getTime() - 3 * DAY_MS)),
          lte(telemetryEvent.occurredAt, now),
        ),
      );
    const nights = pickNightsByUser(rows, (row) => row.userId, nightOf);
    const last = new Map<string, TelemetryRow>();
    for (const row of nights) last.set(row.userId!, row); // oldest first: the last one stays
    return last;
  }

  /**
   * Personal reference ranges per user and metric: the stored 30-day
   * reference when available, otherwise P10–P90 of the last 30 days.
   */
  public async references(
    userIds: string[],
    options: { metrics?: string[]; now?: Date; compute?: boolean } = {},
  ): Promise<Map<string, Map<string, PersonalReference>>> {
    const result = new Map<string, Map<string, PersonalReference>>();
    if (!userIds.length) return result;
    const stored = await db
      .selectDistinctOn([telemetryEvent.userId, telemetryEvent.metric])
      .from(telemetryEvent)
      .where(
        and(
          inArray(telemetryEvent.userId, userIds),
          eq(telemetryEvent.name, EVENT_NAMES.reference),
          options.metrics?.length ? inArray(telemetryEvent.metric, options.metrics) : undefined,
        ),
      )
      .orderBy(telemetryEvent.userId, telemetryEvent.metric, desc(telemetryEvent.occurredAt));
    for (const row of stored) {
      const reference = referenceFromEvent(row);
      if (!reference || !row.userId) continue;
      const forUser = result.get(row.userId) ?? new Map();
      forUser.set(reference.metric, reference);
      result.set(row.userId, forUser);
    }
    if (options.compute === false) return result;

    const now = options.now ?? new Date();
    const wanted = (options.metrics ?? REFERENCE_METRICS).filter((metric) =>
      REFERENCE_METRICS.includes(metric),
    );
    const missing = wanted.filter((metric) =>
      userIds.some((userId) => !result.get(userId)?.has(metric)),
    );
    if (!missing.length) return result;
    const rows = await db
      .select()
      .from(telemetryEvent)
      .where(
        and(
          inArray(telemetryEvent.userId, userIds),
          inArray(telemetryEvent.name, SERIES_NAMES),
          inArray(telemetryEvent.metric, missing),
          gte(telemetryEvent.occurredAt, new Date(now.getTime() - 30 * DAY_MS)),
          lte(telemetryEvent.occurredAt, now),
        ),
      );
    const values = new Map<string, number[]>();
    for (const row of oneRowPerNight(rows)) {
      if (row.value === null || qualityOf(row) !== "valid" || !row.userId || !row.metric) continue;
      const key = `${row.userId}\u0000${row.metric}`;
      values.set(key, [...(values.get(key) ?? []), row.value]);
    }
    for (const [key, list] of values) {
      const [userId, metric] = key.split("\u0000");
      if (list.length < 10 || result.get(userId)?.has(metric)) continue;
      const range = personalRange(list);
      const forUser = result.get(userId) ?? new Map();
      forUser.set(metric, {
        metric,
        low: round(range.low, 1),
        high: round(range.high, 1),
        unit: metricCatalog[metric]?.unit ?? "",
        window: "30d",
        method: "P10–P90 over 30 days",
      });
      result.set(userId, forUser);
    }
    return result;
  }

  private toLatestValue(
    row: TelemetryRow,
    code: string,
    references?: Map<string, PersonalReference>,
    expectations?: Expectations,
  ): LatestValue {
    const measurement = measurementFor(row, code);
    const reference = references?.get(measurement.metric);
    const position = measurement.components ? undefined : positionFor(measurement.value, reference);
    const nextExpectedAt = expectations?.get(measurement.metric);
    return {
      ...measurement,
      ...(reference ? { reference } : {}),
      ...(position ? { position } : {}),
      ...(nextExpectedAt ? { nextExpectedAt } : {}),
    };
  }

  /** GET /me/metrics/latest */
  public async latestValues(
    userId: string,
    options: { metrics?: string[]; expectations?: Expectations; now?: Date } = {},
  ): Promise<LatestValue[]> {
    const now = options.now ?? new Date();
    const [code, rows, references] = await Promise.all([
      this.codeFor(userId),
      this.latestRows([userId], { metrics: options.metrics, now }),
      this.references([userId], { now }),
    ]);
    return rows
      .sort((a, b) => byMetricOrder(a.metric ?? "", b.metric ?? ""))
      .map((row) => this.toLatestValue(row, code, references.get(userId), options.expectations));
  }

  /** GET /me/references */
  public async personalReferences(userId: string, now = new Date()) {
    const references = await this.references([userId], { now });
    return [...(references.get(userId)?.values() ?? [])].sort((a, b) =>
      byMetricOrder(a.metric, b.metric),
    );
  }

  /* ---------- Crew ---------- */

  /** GET /missions/:missionId/crew — CrewMemberSummary[] (§5.1). */
  public async crewSummaries(missionId: string, signals: CrewSignals = {}, now = new Date()) {
    const members = (await this.crew(missionId)).map((row) => profileOf(row.user, row.astronaut));
    const userIds = members.map((member) => member.userId);
    if (!userIds.length) return [];

    const [latest, references, statuses, syncs] = await Promise.all([
      this.latestRows(userIds, { metrics: ["heart_rate", "spo2", "sleep_duration"], now }),
      this.references(userIds, { compute: false }),
      db
        .selectDistinctOn([telemetryEvent.userId])
        .from(telemetryEvent)
        .where(
          and(
            inArray(telemetryEvent.userId, userIds),
            eq(telemetryEvent.name, EVENT_NAMES.crewStatus),
            lte(telemetryEvent.occurredAt, now),
          ),
        )
        .orderBy(telemetryEvent.userId, desc(telemetryEvent.occurredAt)),
      // Last sync = last app sync, or the last entry the astronaut submitted.
      db
        .select({
          userId: telemetryEvent.userId,
          at: sql<Date>`max(case when ${telemetryEvent.name} = ${EVENT_NAMES.syncCompleted} then ${telemetryEvent.occurredAt} else ${telemetryEvent.createdAt} end)`,
        })
        .from(telemetryEvent)
        .where(
          and(
            inArray(telemetryEvent.userId, userIds),
            sql`(${telemetryEvent.name} = ${EVENT_NAMES.syncCompleted} or ${telemetryEvent.properties}->>'origin' = 'manual')`,
            lte(telemetryEvent.occurredAt, now),
          ),
        )
        .groupBy(telemetryEvent.userId),
    ]);

    // Once the alert domain holds data for the mission, it drives the status.
    const fromAlerts = (signals.alerts?.length ?? 0) > 0;
    const alertsByCode = new Map<string, NonNullable<CrewSignals["alerts"]>>();
    for (const item of signals.alerts ?? []) {
      if (item.resolvedAt) continue;
      alertsByCode.set(item.astronautId, [...(alertsByCode.get(item.astronautId) ?? []), item]);
    }

    return members.map((member) => {
      const rows = latest.filter((row) => row.userId === member.userId);
      const find = (metric: string) => {
        const row = rows.find((candidate) => candidate.metric === metric);
        return row ? this.toLatestValue(row, member.code, references.get(member.userId)) : null;
      };
      const snapshot = record(statuses.find((row) => row.userId === member.userId)?.properties);
      const snapshotStatus = (text(snapshot.status) as Severity | undefined) ?? "nominal";

      // Live (unresolved) alerts win over the stored crew assessment; the
      // assessment wording is kept while it agrees with the live status.
      const memberAlerts = [...(alertsByCode.get(member.code) ?? [])].sort(
        (a, b) =>
          (statusRank[b.severity] ?? 0) - (statusRank[a.severity] ?? 0) ||
          Date.parse(b.raisedAt) - Date.parse(a.raisedAt),
      );
      const status: Severity = fromAlerts
        ? ((memberAlerts[0]?.severity as Severity | undefined) ?? "nominal")
        : snapshotStatus;
      const agrees = status === snapshotStatus && !!snapshot.status;
      const headline =
        status === "nominal"
          ? null
          : agrees && text(snapshot.headline)
            ? text(snapshot.headline)!
            : (memberAlerts[0]?.summary ?? text(snapshot.headline) ?? null);
      const statusLabel =
        agrees && text(snapshot.statusLabel)
          ? text(snapshot.statusLabel)!
          : defaultStatusLabel[status];

      const liveCount = signals.openRequests?.get(member.userId);
      const pendingRequests = liveCount ?? num(snapshot.pendingRequests) ?? 0;
      const pendingLabel =
        pendingRequests === num(snapshot.pendingRequests) && text(snapshot.pendingLabel)
          ? text(snapshot.pendingLabel)!
          : pendingLabelFor(pendingRequests);
      const lastSync = syncs.find((row) => row.userId === member.userId)?.at;

      return {
        astronautId: member.code,
        userId: member.userId,
        firstname: member.firstname,
        lastname: member.lastname,
        initials: member.initials,
        role: member.role,
        missionId: member.missionId,
        astronaut: {
          id: member.code,
          firstname: member.firstname,
          lastname: member.lastname,
          initials: member.initials,
          role: member.role,
          missionId: member.missionId,
        },
        status,
        statusLabel,
        headline,
        latest: {
          heartRate: find("heart_rate"),
          spo2: find("spo2"),
          sleepLastNight: find("sleep_duration"),
        },
        pendingRequests,
        pendingLabel,
        lastSyncAt: lastSync ? new Date(lastSync).toISOString() : null,
      };
    });
  }

  /* ---------- Measurements and series ---------- */

  /** GET /me/measurements — raw readings, including suspect and missing ones. */
  public async measurements(
    userId: string,
    options: { metrics?: string[]; limit?: number; before?: Date; now?: Date } = {},
  ) {
    const limit = Math.max(1, Math.min(options.limit ?? 50, 500));
    const [code, rows] = await Promise.all([
      this.codeFor(userId),
      db
        .select()
        .from(telemetryEvent)
        .where(
          and(
            eq(telemetryEvent.userId, userId),
            inArray(telemetryEvent.name, MEASUREMENT_NAMES),
            isNotNull(telemetryEvent.metric),
            options.metrics?.length ? inArray(telemetryEvent.metric, options.metrics) : undefined,
            options.before ? lt(telemetryEvent.occurredAt, options.before) : undefined,
            lte(telemetryEvent.occurredAt, options.now ?? new Date()),
          ),
        )
        .orderBy(desc(telemetryEvent.occurredAt), desc(telemetryEvent.id))
        .limit(limit),
    ]);
    return {
      measurements: rows.map((row) => measurementFor(row, code)),
      nextCursor: rows.length === limit ? rows[rows.length - 1].occurredAt.toISOString() : null,
    };
  }

  /** MetricSeries (§5.2) for a user metric or a mission environment metric. */
  public async series(
    scope: { userId: string } | { missionId: string; module?: string },
    metric: string,
    range: Range,
    options: { period: string; bucket?: string; bucketMs?: number } = { period: "7d" },
  ) {
    const conditions: (SQL | undefined)[] = [
      eq(telemetryEvent.metric, metric),
      inArray(telemetryEvent.name, SERIES_NAMES),
      gte(telemetryEvent.occurredAt, range.from),
      lte(telemetryEvent.occurredAt, range.to),
    ];
    if ("userId" in scope) {
      conditions.push(eq(telemetryEvent.userId, scope.userId));
    } else {
      conditions.push(eq(telemetryEvent.missionId, scope.missionId));
      if (scope.module) {
        conditions.push(sql`${telemetryEvent.properties}->>'module' = ${scope.module}`);
      }
    }
    const all = await db
      .select()
      .from(telemetryEvent)
      .where(and(...conditions))
      .orderBy(asc(telemetryEvent.occurredAt));
    const rows = "userId" in scope ? oneRowPerNight(all) : all;
    const samples = rows.map(sampleFromEvent);
    const points = options.bucketMs
      ? bucketSamples(samples, options.bucketMs)
      : toPoints(samples);
    const reference =
      "userId" in scope
        ? (await this.references([scope.userId], { metrics: [metric], now: range.to }))
            .get(scope.userId)
            ?.get(metric)
        : undefined;
    const annotations = rows
      .filter((row) => text(record(row.properties).annotation))
      .map((row) => ({
        at: options.bucketMs
          ? new Date(
              Math.floor(row.occurredAt.getTime() / options.bucketMs) * options.bucketMs,
            ).toISOString()
          : row.occurredAt.toISOString(),
        label: text(record(row.properties).annotation)!,
      }));
    return {
      metric,
      unit: metricCatalog[metric]?.unit ?? normalizeUnit(rows[0]?.unit),
      period: options.period,
      ...(options.bucket ? { bucket: options.bucket } : {}),
      ...("missionId" in scope && scope.module ? { module: scope.module } : {}),
      points,
      ...(reference ? { reference } : {}),
      summary: summarize(points),
      ...(annotations.length ? { annotations } : {}),
    };
  }

  /* ---------- Sleep and forecasts ---------- */

  /**
   * GET /me/sleep — the last `nights` nights, oldest first (§5.5), one entry per night: a
   * manual entry (hours confirmed or adjusted by the astronaut) wins over the watch, and the
   * latest correction wins (services/sleep-nights.ts).
   */
  public async sleep(userId: string, nights = 14, now = new Date()) {
    const count = Math.max(1, Math.min(nights, 90));
    const candidates = await db
      .select()
      .from(telemetryEvent)
      .where(
        and(
          eq(telemetryEvent.userId, userId),
          inArray(telemetryEvent.name, MEASUREMENT_NAMES),
          eq(telemetryEvent.metric, "sleep_duration"),
          gte(telemetryEvent.occurredAt, new Date(now.getTime() - (count + 1) * DAY_MS)),
          lte(telemetryEvent.occurredAt, now),
        ),
      )
      .orderBy(asc(telemetryEvent.occurredAt));
    const rows = pickNights(candidates, nightOf, count);
    const qualities = rows.length
      ? await db
          .select()
          .from(telemetryEvent)
          .where(
            and(
              eq(telemetryEvent.userId, userId),
              inArray(telemetryEvent.name, MEASUREMENT_NAMES),
              eq(telemetryEvent.metric, "sleep_quality"),
              gte(telemetryEvent.occurredAt, new Date(rows[0].occurredAt.getTime() - 6 * HOUR_MS)),
            ),
          )
      : [];
    const reference = (await this.references([userId], { metrics: ["sleep_duration"], now }))
      .get(userId)
      ?.get("sleep_duration");

    const list = rows.map((row) => {
      const measurement = measurementFromEvent(row);
      const properties = record(row.properties);
      const wakeAt = text(properties.wakeAt) ?? measurement.measuredAt;
      const wake = Date.parse(wakeAt);
      const quality = qualities
        .filter(
          (candidate) =>
            candidate.value !== null &&
            candidate.occurredAt.getTime() >= wake - 3 * HOUR_MS &&
            candidate.occurredAt.getTime() <= wake + 6 * HOUR_MS,
        )
        .sort(
          (a, b) =>
            Math.abs(a.occurredAt.getTime() - wake) - Math.abs(b.occurredAt.getTime() - wake),
        )[0];
      return {
        /** Morning the night ends (wake time). */
        date: wakeAt,
        durationMin: measurement.value,
        bedAt: text(properties.bedAt) ?? null,
        wakeAt: text(properties.wakeAt) ?? null,
        perceivedQuality: quality?.value ?? null,
        origin: measurement.origin,
        source: measurement.source.label,
      };
    });
    const durations = list
      .map((night) => night.durationMin)
      .filter((value): value is number => value !== null);
    const referenceMin = reference
      ? (reference.mean ?? Math.round((reference.low + reference.high) / 2))
      : null;
    return {
      nights: list,
      reference: reference ?? null,
      stats: {
        avgAll: durations.length ? Math.round(mean(durations)!) : 0,
        avgLast5: durations.length ? Math.round(mean(durations.slice(-5))!) : 0,
        nightsBelowReference:
          referenceMin === null ? 0 : durations.filter((value) => value < referenceMin).length,
        referenceMin,
      },
    };
  }

  /** GET /me/forecasts/:metric — stored predictions, else an on-the-fly regression. */
  public async forecast(userId: string, metric: string, horizon = 3, now = new Date()) {
    const steps = Math.max(1, Math.min(horizon, 14));
    const stored = await db
      .select()
      .from(telemetryEvent)
      .where(
        and(
          eq(telemetryEvent.userId, userId),
          eq(telemetryEvent.name, EVENT_NAMES.forecast),
          eq(telemetryEvent.metric, metric),
          gte(telemetryEvent.occurredAt, new Date(now.getTime() - DAY_MS)),
        ),
      )
      .orderBy(desc(telemetryEvent.createdAt), asc(telemetryEvent.occurredAt));
    const latestGeneration = text(record(stored[0]?.properties).generatedAt);
    const generation = stored
      .filter((row) => text(record(row.properties).generatedAt) === latestGeneration)
      .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    if (metric !== "sleep_duration" && latestGeneration && generation.length) {
      const properties = record(generation[0].properties);
      return {
        metric,
        experimental: true as const,
        method: "linear_regression" as const,
        trainingWindow: text(properties.trainingWindow) ?? "14 nights",
        horizon: Math.min(steps, generation.length),
        generatedAt: latestGeneration,
        points: generation.slice(0, steps).map((row) => {
          const point = record(row.properties);
          return {
            at: row.occurredAt.toISOString(),
            value: row.value ?? 0,
            lower: num(point.lower) ?? row.value ?? 0,
            upper: num(point.upper) ?? row.value ?? 0,
          };
        }),
      };
    }

    const recorded = (
      await db
        .select()
        .from(telemetryEvent)
        .where(
          and(
            eq(telemetryEvent.userId, userId),
            inArray(telemetryEvent.name, MEASUREMENT_NAMES),
            eq(telemetryEvent.metric, metric),
            lte(telemetryEvent.occurredAt, now),
            gte(telemetryEvent.occurredAt, new Date(now.getTime() - 160 * DAY_MS)),
            sql`coalesce(${telemetryEvent.properties}->>'quality', 'valid') = 'valid'`,
          ),
        )
        .orderBy(desc(telemetryEvent.occurredAt))
        .limit(metric === SLEEP_METRIC ? 320 : 14)
    )
      .reverse();
    // One value per night (a corrected night must not count twice), the last 160 nights.
    const observations = oneRowPerNight(recorded)
      .slice(-160)
      .filter((row) => row.value !== null && qualityOf(row) === "valid")
      .map((row) => ({ at: row.occurredAt.getTime(), value: row.value! }));
    if (metric === SLEEP_METRIC) {
      const trained = sleepForecast(observations, steps);
      if (trained) return { metric, experimental: true as const, generatedAt: now.toISOString(), ...trained };
    }
    const gaps = observations.slice(1).map((item, i) => item.at - observations[i].at).sort((a, b) => a - b);
    const step = gaps.length ? gaps[Math.floor(gaps.length / 2)] : DAY_MS;
    return {
      metric,
      experimental: true as const,
      method: "linear_regression" as const,
      trainingWindow: `${observations.length} observations`,
      horizon: steps,
      generatedAt: now.toISOString(),
      points: linearForecast(observations.slice(-14), steps, step),
    };
  }

  /* ---------- Hydration ---------- */

  /** GET /me/hydration — entries of one UTC day (§5.6). */
  public async hydrationDay(
    userId: string,
    day: string,
    options: { goalMl?: number; nextRequestAt?: string | null } = {},
  ) {
    const from = new Date(`${day}T00:00:00.000Z`);
    const rows = await db
      .select()
      .from(telemetryEvent)
      .where(
        and(
          eq(telemetryEvent.userId, userId),
          inArray(telemetryEvent.name, MEASUREMENT_NAMES),
          eq(telemetryEvent.metric, "hydration"),
          gte(telemetryEvent.occurredAt, from),
          lt(telemetryEvent.occurredAt, new Date(from.getTime() + DAY_MS)),
        ),
      )
      .orderBy(asc(telemetryEvent.occurredAt));
    const entries = rows
      .filter((row) => qualityOf(row) !== "missing")
      .map((row) => {
        const properties = record(row.properties);
        return {
          id: row.id,
          at: row.occurredAt.toISOString(),
          // Older entries stored the drink as the source label.
          drink:
            text(properties.drink) ??
            (row.source && row.source !== "manual" ? row.source : "Drink"),
          volumeMl: row.value ?? 0,
          origin: "manual" as const,
        };
      });
    return {
      date: day,
      totalMl: entries.reduce((sum, entry) => sum + entry.volumeMl, 0),
      goalMl: options.goalMl ?? 2500,
      entries,
      nextRequestAt: options.nextRequestAt ?? null,
    };
  }

  /* ---------- Questionnaires ---------- */

  /** GET /me/questionnaires — submitted responses, newest first (§5.4). */
  public async questionnaires(userId: string, limit = 20) {
    const rows = await db
      .select()
      .from(telemetryEvent)
      .where(
        and(
          eq(telemetryEvent.userId, userId),
          eq(telemetryEvent.name, EVENT_NAMES.questionnaire),
        ),
      )
      .orderBy(desc(telemetryEvent.occurredAt))
      .limit(Math.max(1, Math.min(limit, 100)));
    return rows.map((row) => {
      const properties = record(row.properties);
      const answers = record(properties.answers);
      return {
        id: row.id,
        clientId: text(properties.clientId) ?? row.id,
        requestId: text(properties.requestId) ?? null,
        dueAt: text(properties.dueAt) ?? null,
        answeredAt: row.occurredAt.toISOString(),
        syncedAt: row.createdAt.toISOString(),
        answers: Object.fromEntries(
          Object.entries(answers).filter(([, value]) => typeof value === "number"),
        ) as Record<string, number>,
        ...(text(properties.note) ? { note: text(properties.note) } : {}),
        status: (text(properties.status) ?? "completed") as "completed" | "skipped" | "overdue",
      };
    });
  }

  /* ---------- Environment ---------- */

  private async latestEnvironmentRows(missionId: string, metrics: string[], now: Date) {
    return db
      .selectDistinctOn([telemetryEvent.metric, sql`${telemetryEvent.properties}->>'module'`])
      .from(telemetryEvent)
      .where(
        and(
          eq(telemetryEvent.missionId, missionId),
          inArray(telemetryEvent.name, MEASUREMENT_NAMES),
          inArray(telemetryEvent.metric, metrics),
          lte(telemetryEvent.occurredAt, now),
        ),
      )
      .orderBy(
        telemetryEvent.metric,
        sql`${telemetryEvent.properties}->>'module'`,
        desc(telemetryEvent.occurredAt),
      );
  }

  /**
   * GET /missions/:missionId/environment/latest — one reading per metric for
   * `module` (default habitat; "all" = every module), with the 24 h mean.
   */
  public async environmentLatest(missionId: string, module = "habitat", now = new Date()) {
    const [rows, averages] = await Promise.all([
      this.latestEnvironmentRows(missionId, ENVIRONMENT_METRICS, now),
      db
        .select({
          metric: telemetryEvent.metric,
          module: sql<string | null>`${telemetryEvent.properties}->>'module'`,
          avg: sql<number | null>`avg(${telemetryEvent.value})`,
        })
        .from(telemetryEvent)
        .where(
          and(
            eq(telemetryEvent.missionId, missionId),
            inArray(telemetryEvent.name, MEASUREMENT_NAMES),
            inArray(telemetryEvent.metric, ENVIRONMENT_METRICS),
            gte(telemetryEvent.occurredAt, new Date(now.getTime() - DAY_MS)),
            lte(telemetryEvent.occurredAt, now),
            isNotNull(telemetryEvent.value),
            sql`coalesce(${telemetryEvent.properties}->>'quality', 'valid') = 'valid'`,
          ),
        )
        .groupBy(telemetryEvent.metric, sql`${telemetryEvent.properties}->>'module'`),
    ]);
    const readings = rows
      .map((row) => {
        const measurement = measurementFromEvent(row);
        const rowModule = text(record(row.properties).module) ?? "unknown";
        const average = averages.find(
          (entry) => entry.metric === row.metric && (entry.module ?? "unknown") === rowModule,
        )?.avg;
        return {
          metric: measurement.metric,
          label: metricCatalog[measurement.metric]?.label ?? measurement.metric,
          value: measurement.value,
          unit: measurement.unit || metricCatalog[measurement.metric]?.unit || "",
          at: measurement.measuredAt,
          avg24h: average === null || average === undefined ? null : round(Number(average), 1),
          module: rowModule,
          moduleLabel: moduleLabel(rowModule),
          sensorId: measurement.source.deviceId ?? row.source ?? null,
          origin: measurement.origin,
          quality: measurement.quality,
          ...(measurement.qualityReason ? { qualityReason: measurement.qualityReason } : {}),
        };
      })
      .filter((reading) => module === "all" || reading.module === module)
      .sort((a, b) => byModuleOrder(a.module, b.module) || byMetricOrder(a.metric, b.metric));
    return { readings };
  }

  /** GET /missions/:missionId/modules — ModuleStatus[] (§5.7). */
  public async modules(missionId: string, now = new Date()) {
    const channels = ["co2", "cabin_temperature", "humidity"];
    const rows = await this.latestEnvironmentRows(missionId, ENVIRONMENT_METRICS, now);
    const byModule = new Map<string, TelemetryRow[]>();
    for (const row of rows) {
      const module = text(record(row.properties).module);
      if (!module) continue;
      byModule.set(module, [...(byModule.get(module) ?? []), row]);
    }
    const modules = [...byModule.entries()]
      .sort(([a], [b]) => byModuleOrder(a, b))
      .map(([module, moduleRows]) => {
        const valid = moduleRows.filter((row) => qualityOf(row) === "valid");
        const lastReading = valid.reduce<Date | null>(
          (latest, row) => (!latest || row.occurredAt > latest ? row.occurredAt : latest),
          null,
        );
        const channelRows = channels.map((metric) =>
          moduleRows.find((row) => row.metric === metric),
        );
        const reported = channelRows.filter(Boolean) as TelemetryRow[];
        const validChannels = reported.filter((row) => qualityOf(row) === "valid");
        const age = lastReading ? now.getTime() - lastReading.getTime() : Infinity;
        const status: "nominal" | "partial" | "offline" =
          !validChannels.length || age > 6 * HOUR_MS
            ? "offline"
            : validChannels.length < reported.length || age > 30 * MINUTE_MS
              ? "partial"
              : "nominal";
        const value = (metric: string) => {
          const row = moduleRows.find((candidate) => candidate.metric === metric);
          return row && qualityOf(row) === "valid" ? row.value : null;
        };
        const first = moduleRows[0];
        const properties = record(first.properties);
        return {
          module,
          label: moduleLabel(module),
          sensorId: text(properties.deviceId) ?? first.source ?? module,
          simulated: text(properties.origin) === "simulated_device",
          status,
          lastReadingAt: lastReading?.toISOString() ?? null,
          values: {
            co2: value("co2"),
            cabin_temperature: value("cabin_temperature"),
            humidity: value("humidity"),
          },
        };
      });
    return { modules };
  }

  /* ---------- Devices ---------- */

  /** Device registry from `device.status` events (§5.8). */
  public async devices(scope: { missionId: string } | { userId: string }, now = new Date()) {
    const scopeCondition =
      "missionId" in scope
        ? eq(telemetryEvent.missionId, scope.missionId)
        : eq(telemetryEvent.userId, scope.userId);
    const [statusRows, seenRows] = await Promise.all([
      db
        .selectDistinctOn([telemetryEvent.source])
        .from(telemetryEvent)
        .where(
          and(
            scopeCondition,
            eq(telemetryEvent.name, EVENT_NAMES.deviceStatus),
            isNotNull(telemetryEvent.source),
            lte(telemetryEvent.occurredAt, now),
          ),
        )
        .orderBy(telemetryEvent.source, desc(telemetryEvent.occurredAt)),
      db
        .select({
          deviceId: sql<string>`${telemetryEvent.properties}->>'deviceId'`,
          at: sql<Date>`max(${telemetryEvent.occurredAt})`,
        })
        .from(telemetryEvent)
        .where(
          and(
            scopeCondition,
            inArray(telemetryEvent.name, MEASUREMENT_NAMES),
            sql`${telemetryEvent.properties}->>'deviceId' is not null`,
            lte(telemetryEvent.occurredAt, now),
          ),
        )
        .groupBy(sql`${telemetryEvent.properties}->>'deviceId'`),
    ]);
    const kindOrder = ["watch", "vest", "oximeter", "dosimeter", "env_sensor", "manual"];
    return statusRows
      .map((row) => {
        const properties = record(row.properties);
        const id = row.source!;
        const seen = seenRows.find((entry) => entry.deviceId === id)?.at;
        const seenAt = seen ? new Date(seen) : undefined;
        const lastSeen = seenAt && seenAt > row.occurredAt ? seenAt : row.occurredAt;
        return {
          id,
          kind: (text(properties.kind) ?? "env_sensor") as
            | "watch"
            | "vest"
            | "oximeter"
            | "dosimeter"
            | "env_sensor"
            | "manual",
          label: text(properties.label) ?? id,
          simulated: properties.simulated !== false,
          status: (text(properties.status) ?? "connected") as
            | "connected"
            | "weak_signal"
            | "offline"
            | "manual",
          lastSeenAt: lastSeen.toISOString(),
          ...(text(properties.assignedAstronautId)
            ? { assignedAstronautId: text(properties.assignedAstronautId) }
            : {}),
          ...(text(properties.module) ? { module: text(properties.module) } : {}),
        };
      })
      .sort(
        (a, b) =>
          (a.assignedAstronautId ?? "~").localeCompare(b.assignedAstronautId ?? "~") ||
          kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) ||
          byModuleOrder(a.module ?? "", b.module ?? ""),
      );
  }

  /** GET /me/devices — personal devices plus the "manual entry" pseudo-source. */
  public async myDevices(userId: string, now = new Date()) {
    const [devices, [manual]] = await Promise.all([
      this.devices({ userId }, now),
      db
        .select({ at: sql<Date | null>`max(${telemetryEvent.occurredAt})` })
        .from(telemetryEvent)
        .where(
          and(
            eq(telemetryEvent.userId, userId),
            inArray(telemetryEvent.name, MEASUREMENT_NAMES),
            sql`${telemetryEvent.properties}->>'origin' = 'manual'`,
            lte(telemetryEvent.occurredAt, now),
          ),
        ),
    ]);
    return [
      ...devices,
      {
        id: "manual",
        kind: "manual" as const,
        label: "Manual entry",
        simulated: false,
        status: "manual" as const,
        lastSeenAt: manual?.at ? new Date(manual.at).toISOString() : null,
      },
    ];
  }

  /* ---------- Radiation ---------- */

  /** GET /me/radiation — personal dose (≠ ambient radiation, never added up). */
  public async radiation(userId: string, now = new Date()) {
    const profile = await this.astronautProfile(userId);
    const [latest, [rate], mission, devices, ambient] = await Promise.all([
      this.latestRows([userId], {
        metrics: ["radiation_dose_cumulative", "radiation_dose_rate"],
        now,
      }),
      db
        .select({ avg: sql<number | null>`avg(${telemetryEvent.value})` })
        .from(telemetryEvent)
        .where(
          and(
            eq(telemetryEvent.userId, userId),
            inArray(telemetryEvent.name, MEASUREMENT_NAMES),
            eq(telemetryEvent.metric, "radiation_dose_rate"),
            gte(telemetryEvent.occurredAt, new Date(now.getTime() - DAY_MS)),
            lte(telemetryEvent.occurredAt, now),
            sql`coalesce(${telemetryEvent.properties}->>'quality', 'valid') = 'valid'`,
          ),
        ),
      profile?.missionId ? this.mission(profile.missionId, now) : undefined,
      this.devices({ userId }, now),
      profile?.missionId
        ? this.environmentLatest(profile.missionId, "all", now)
        : Promise.resolve({ readings: [] }),
    ]);
    const cumulative = latest.find((row) => row.metric === "radiation_dose_cumulative");
    const lastRate = latest.find((row) => row.metric === "radiation_dose_rate");
    const dosimeter = devices.find((device) => device.kind === "dosimeter");
    const lastPacket = [cumulative, lastRate]
      .filter((row): row is TelemetryRow => !!row)
      .reduce<Date | null>(
        (latestAt, row) => (!latestAt || row.occurredAt > latestAt ? row.occurredAt : latestAt),
        null,
      );
    const missionDay = mission?.missionDay ?? null;
    const ambientReading =
      ambient.readings.find(
        (reading) => reading.metric === "ambient_radiation_rate" && reading.module === "habitat",
      ) ?? ambient.readings.find((reading) => reading.metric === "ambient_radiation_rate");
    const rateValue = rate?.avg ?? lastRate?.value ?? null;
    const cumulativeValue = cumulative?.value ?? null;
    return {
      cumulativeDoseMGy: cumulativeValue,
      since: mission?.startedAt ?? null,
      missionDay,
      doseRateUGyH: {
        value: rateValue === null ? null : round(Number(rateValue), 1),
        window: "24h" as const,
      },
      dailyAvgMGy:
        cumulativeValue !== null && missionDay
          ? round(cumulativeValue / missionDay, 2)
          : null,
      dosimeter: dosimeter
        ? {
            id: dosimeter.id,
            status:
              dosimeter.status === "connected"
                ? ("ok" as const)
                : (dosimeter.status as "weak_signal" | "offline"),
            lastPacketAt: lastPacket?.toISOString() ?? dosimeter.lastSeenAt,
          }
        : null,
      /** Habitat ambient rate (environment), shown apart from the personal dose. */
      ambientRateUGyH: ambientReading?.value ?? null,
    };
  }
}

export const interfaceData = new InterfaceData();
