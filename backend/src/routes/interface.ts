import { Elysia, t } from "elysia";
import { and, eq, gt, inArray, lte } from "drizzle-orm";
import { db } from "../db";
import { utcDayKey } from "../models/calendar";
import { reminderRule, telemetryEvent } from "../schemas";
import { alertService } from "../services/alerts";
import { authenticatedUser } from "../services/auth";
import {
  EVENT_NAMES,
  Expectations,
  interfaceData,
  isEnvironmentMetric,
  measurementFromEvent,
  metricsInCategory,
} from "../services/interface-data";
import { parseDuration, resolveRange } from "../services/metric-math";
import { publishPersistedTelemetry } from "../services/realtime";
import { exportFilename } from "../services/profile-export";
import { exportCode, profileExportStream } from "../services/profile-export-stream";
import { sleepWindowError } from "../services/sleep-nights";
import { dataRequestService, HYDRATION_GOAL_ML } from "../services/reminders";
import { UserPreference } from "../models/user-preference";
import { EXERCISE_GOAL_MIN } from "../models/exercise-session";
import { canEditCrewVitals } from "../models/medical-permissions";

const authError = { error: "Authentication required" };
const metricList = (value?: string) =>
  value?.split(",").map((metric) => metric.trim()).filter(Boolean) ?? [];

const parsePeriod = (period?: string, from?: string, to?: string) => {
  const end = to ? new Date(to) : new Date();
  if (period === "custom") {
    return { from: from ? new Date(from) : new Date(0), to: end };
  }
  const duration =
    period === "24h"
      ? 24 * 60 * 60 * 1000
      : period === "30d"
        ? 30 * 24 * 60 * 60 * 1000
        : 7 * 24 * 60 * 60 * 1000;
  return { from: new Date(end.getTime() - duration), to: end };
};

/**
 * A negative hydration volume is a correction ("I logged too much"). It may not take the
 * total of its UTC day below 0 mL; returns the refusal reason, or null when the entry is fine.
 */
const hydrationCorrectionError = async (userId: string, volumeMl: number, at: string) => {
  if (!(volumeMl < 0)) return null;
  const day = utcDayKey(new Date(at));
  const { totalMl } = await interfaceData.hydrationDay(userId, day, { goalMl: HYDRATION_GOAL_ML, nextRequestAt: null });
  return totalMl + volumeMl < 0
    ? `A correction of ${volumeMl} mL would take the ${day} total (${totalMl} mL) below 0 mL`
    : null;
};

const insertMeasurement = async (
  userId: string,
  body: {
    clientId: string;
    metric: string;
    value: number | null;
    unit: string;
    measuredAt: string;
    origin?: string;
    source?: { deviceId?: string; label?: string };
    quality?: string;
    qualityReason?: string;
    requestId?: string;
    components?: Record<string, number>;
    drink?: string;
    /** Sleep entries: the night's bedtime and wake-up (ISO), read back by GET /me/sleep. */
    bedAt?: string;
    wakeAt?: string;
  },
  recordedBy?: string,
) => {
  const [event] = await db
    .insert(telemetryEvent)
    .values({
      id: body.clientId,
      anonymousId: userId,
      userId,
      name: "measurement",
      metric: body.metric,
      value: body.value ?? undefined,
      unit: body.unit,
      source: body.source?.label ?? "manual",
      occurredAt: new Date(body.measuredAt),
      properties: {
        clientId: body.clientId,
        origin: body.origin ?? "manual",
        quality: body.quality ?? (body.value === null ? "missing" : "valid"),
        qualityReason: body.qualityReason,
        requestId: body.requestId,
        components: body.components,
        deviceId: body.source?.deviceId,
        drink: body.drink,
        bedAt: body.bedAt,
        wakeAt: body.wakeAt,
        recordedBy,
      },
    })
    .onConflictDoNothing()
    .returning();
  if (event) void publishPersistedTelemetry(event);
  const measurement = event ? measurementFromEvent(event) : undefined;
  // An entry referencing a data request completes it (never for a missing value).
  if (measurement) await dataRequestService.completeFromMeasurement(userId, measurement);
  return measurement;
};

/** Earliest open request due time per metric (LatestValue.nextExpectedAt). */
const expectationsFor = async (userId: string, now = new Date()): Promise<Expectations> => {
  const expectations: Expectations = new Map();
  for (const request of await dataRequestService.openToday(userId, now)) {
    const current = expectations.get(request.metric);
    if (!current || Date.parse(request.dueAt) < Date.parse(current)) {
      expectations.set(request.metric, request.dueAt);
    }
  }
  return expectations;
};

/** Daily goals: preferences `settings.goals`, else the domain defaults. */
const goalsFor = async (userId: string) => {
  const settings = (await UserPreference.forUser(userId)).toJSON().settings;
  const stored =
    settings.goals && typeof settings.goals === "object"
      ? (settings.goals as Record<string, unknown>)
      : {};
  const value = (key: string, fallback: number) =>
    typeof stored[key] === "number" ? (stored[key] as number) : fallback;
  return {
    exerciseMin: value("exercise_duration", EXERCISE_GOAL_MIN),
    hydrationMl: value("hydration", HYDRATION_GOAL_ML),
  };
};

const seriesOptions = (query: { period?: string; bucket?: string }, fallback: string) => {
  const bucketMs = parseDuration(query.bucket);
  return {
    period: query.period ?? fallback,
    ...(bucketMs ? { bucket: query.bucket, bucketMs } : {}),
  };
};

export const interfaceRoutes = new Elysia()
  .get(
    "/health",
    () => ({ status: "ok", serverTime: new Date().toISOString() }),
    {
      detail: {
        tags: ["System"],
        summary: "Check API availability",
        description: "Lightweight online-mode probe for the frontend.",
      },
    },
  )
  .get(
    "/missions/:missionId",
    async ({ params, set }) => {
      const mission = await interfaceData.mission(params.missionId);
      if (!mission) {
        set.status = 404;
        return { error: `Mission ${params.missionId} not found` };
      }
      return { mission };
    },
    {
      detail: {
        tags: ["Missions"],
        summary: "Get mission metadata",
        description:
          "Name, `startedAt` (mission day 1, used for the MET and the mission day), `missionDay` and crew count.",
      },
    },
  )
  .get(
    "/missions/:missionId/crew",
    async ({ params }) => {
      const now = new Date();
      const members = await interfaceData.crew(params.missionId);
      const userIds = members.map((member) => member.user.id);
      // Live counts only for members whose reminders are configured; the
      // stored crew assessment covers the others.
      const withReminders = userIds.length
        ? await db
            .selectDistinct({ userId: reminderRule.userId })
            .from(reminderRule)
            .where(inArray(reminderRule.userId, userIds))
        : [];
      const [alerts, openRequests] = await Promise.all([
        alertService.listForMission(params.missionId),
        dataRequestService.openCounts(
          withReminders.map((row) => row.userId),
          now,
        ),
      ]);
      return {
        crew: await interfaceData.crewSummaries(
          params.missionId,
          { alerts, openRequests },
          now,
        ),
      };
    },
    {
      detail: {
        tags: ["Missions"],
        summary: "List crew members",
        description:
          "CrewMemberSummary[]: status (worst unresolved alert), headline, latest heart rate / SpO₂ / last night's sleep (LatestValue), open requests today and last sync.",
      },
    },
  )
  .get("/me/overview", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    // Same count as the dashboard: active alerts + today's pending/overdue requests.
    const [alerts, requests] = await Promise.all([
      alertService.listForUser(user.getUuid(), { status: "active" }),
      dataRequestService.openToday(user.getUuid()),
    ]);
    return {
      attentionCount: alerts.length + requests.length,
      alerts,
      requests,
      user: user.toJSON(),
    };
  })
  .get("/me/metrics/latest", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const requested = [
      ...metricList(query.metrics),
      ...metricsInCategory(query.category),
    ];
    if (query.category && !requested.length) return { measurements: [] };
    const now = new Date();
    const measurements = await interfaceData.latestValues(user.getUuid(), {
      metrics: requested.length ? requested : undefined,
      expectations: await expectationsFor(user.getUuid(), now),
      now,
    });
    return { measurements };
  })
  .get("/me/metrics/:metric/series", async ({ headers, params, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const range = resolveRange({
      period: query.period,
      from: query.from,
      to: query.to,
      fallback: "7d",
    });
    return interfaceData.series(
      { userId: user.getUuid() },
      params.metric,
      range,
      seriesOptions(query, "7d"),
    );
  })
  .get("/me/references", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return { references: await interfaceData.personalReferences(user.getUuid()) };
  })
  .get("/me/measurements", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const metrics = [...metricList(query.metrics), ...metricsInCategory(query.category)];
    if (query.category && !metrics.length) return { measurements: [], nextCursor: null };
    const before = query.cursor ? new Date(query.cursor) : undefined;
    return interfaceData.measurements(user.getUuid(), {
      metrics: metrics.length ? metrics : undefined,
      limit: Number(query.limit ?? 50) || 50,
      before: before && !Number.isNaN(before.getTime()) ? before : undefined,
    });
  })
  .post(
    "/me/measurements",
    async ({ headers, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const windowError = sleepWindowError(body.bedAt, body.wakeAt);
      if (windowError) {
        set.status = 422;
        return { error: windowError };
      }
      let targetUserId = user.getUuid();
      if (body.astronautId) {
        const actor = await interfaceData.astronautProfile(user.getUuid());
        if (body.astronautId !== actor?.code && body.astronautId !== user.getUuid()) {
          if (!actor || !canEditCrewVitals(actor, actor.missionId)) {
            set.status = 403;
            return { error: "Only a mission doctor may add another astronaut's vitals" };
          }
          const target = (await interfaceData.crew(actor.missionId!)).find((member) =>
            member.astronaut.code === body.astronautId || member.user.id === body.astronautId);
          if (!target) {
            set.status = 403;
            return { error: "The astronaut must belong to your mission" };
          }
          if (!metricsInCategory("vitals").includes(body.metric) || body.requestId) {
            set.status = 422;
            return { error: "Crew entry supports vitals without a personal request reference" };
          }
          targetUserId = target.user.id;
        }
      }
      const measurement = await insertMeasurement(targetUserId, body, user.getUuid());
      return { measurement: measurement ?? null, duplicate: !measurement };
    },
    {
      body: t.Object({
        clientId: t.String({ minLength: 1 }),
        astronautId: t.Optional(t.String({ minLength: 1 })),
        metric: t.String({ minLength: 1 }),
        value: t.Nullable(t.Number()),
        unit: t.String({ minLength: 1 }),
        measuredAt: t.String(),
        origin: t.Optional(t.String()),
        source: t.Optional(t.Object({ deviceId: t.Optional(t.String()), label: t.Optional(t.String()) })),
        quality: t.Optional(t.String()),
        qualityReason: t.Optional(t.String()),
        requestId: t.Optional(t.String()),
        components: t.Optional(t.Record(t.String(), t.Number())),
        bedAt: t.Optional(t.String()),
        wakeAt: t.Optional(t.String()),
      }),
    },
  )
  .get("/me/sleep", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return interfaceData.sleep(user.getUuid(), Number(query.nights ?? 14) || 14);
  })
  .get(
    "/me/export",
    async ({ headers, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const filename = exportFilename(await exportCode(user.getUuid()));
      return new Response(profileExportStream(user.getUuid()), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="${filename}"`,
          "cache-control": "no-store",
        },
      });
    },
    {
      detail: {
        tags: ["Profile"],
        summary: "Export all my data (CSV)",
        description:
          "Everything recorded about the signed-in crew member, as one UTF-8 CSV (with BOM), one row per record: " +
          "`category,id,occurred_at,ended_at,metric,value,unit,source,origin,quality,details`. `details` is a JSON object " +
          "with the rest of the record. Covers the profile, preferences, dashboards, reminder rules, data requests, alerts, " +
          "exercise sessions, medical records (documents listed, not included), lab results and notes, health observations " +
          "and every telemetry event (measurements, aggregates, questionnaires…). Never includes PIN or password hashes, " +
          "sessions or API keys. Streamed.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .get("/me/forecasts/:metric", async ({ headers, params, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return interfaceData.forecast(
      user.getUuid(),
      params.metric,
      Number(query.horizon ?? 3) || 3,
    );
  })
  .get("/me/goals", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const goals = await goalsFor(user.getUuid());
    return {
      goals: [
        { metric: "exercise_duration", target: goals.exerciseMin, unit: "min", period: "day" },
        { metric: "hydration", target: goals.hydrationMl, unit: "mL", period: "day" },
      ],
    };
  })
  .get("/me/hydration", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const now = new Date();
    const day =
      !query.date || query.date === "today"
        ? utcDayKey(now)
        : /^\d{4}-\d{2}-\d{2}$/.test(query.date)
          ? query.date
          : null;
    if (!day) {
      set.status = 400;
      return { error: "date must be 'today' or YYYY-MM-DD" };
    }
    const [goals, expectations] = await Promise.all([
      goalsFor(user.getUuid()),
      day === utcDayKey(now) ? expectationsFor(user.getUuid(), now) : undefined,
    ]);
    return interfaceData.hydrationDay(user.getUuid(), day, {
      goalMl: goals.hydrationMl,
      nextRequestAt: expectations?.get("hydration") ?? null,
    });
  })
  .post(
    "/me/hydration",
    async ({ headers, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const correctionError = await hydrationCorrectionError(user.getUuid(), body.volumeMl, body.at);
      if (correctionError) {
        set.status = 400;
        return { error: correctionError };
      }
      const measurement = await insertMeasurement(user.getUuid(), {
        clientId: body.clientId,
        metric: "hydration",
        value: body.volumeMl,
        unit: "mL",
        measuredAt: body.at,
        origin: "manual",
        source: { label: "Manual entry" },
        drink: body.drink ?? "Water",
        requestId: body.requestId,
      });
      return { entry: measurement ?? null, duplicate: !measurement };
    },
    {
      body: t.Object({
        clientId: t.String({ minLength: 1 }),
        // Negative = a correction of what was logged (see hydrationCorrectionError).
        volumeMl: t.Number({ minimum: -5000, maximum: 5000 }),
        drink: t.Optional(t.String()),
        at: t.String(),
        requestId: t.Optional(t.String()),
      }),
    },
  )
  .get("/missions/:missionId/environment/latest", async ({ params, query }) =>
    interfaceData.environmentLatest(params.missionId, query.module ?? "habitat"),
  {
    detail: {
      tags: ["Missions"],
      summary: "Latest environment readings",
      description:
        "One reading per metric for `module` (default `habitat`, `all` = every module), with its 24 h mean. Includes `ambient_radiation_rate`.",
    },
  })
  .get("/missions/:missionId/environment/series", async ({ params, query, set }) => {
    const metric = query.metric ?? "co2";
    if (!isEnvironmentMetric(metric)) {
      set.status = 400;
      return { error: `Unknown environment metric: ${metric}` };
    }
    return interfaceData.series(
      { missionId: params.missionId, module: query.module ?? "habitat" },
      metric,
      resolveRange({ period: query.period, from: query.from, to: query.to, fallback: "24h" }),
      seriesOptions(query, "24h"),
    );
  }, {
    detail: {
      tags: ["Missions"],
      summary: "Environment series",
      description:
        "`?metric=co2&period=24h&module=habitat&bucket=1h` — module defaults to `habitat`; without `bucket`, raw readings.",
    },
  })
  .get("/missions/:missionId/modules", async ({ params }) => interfaceData.modules(params.missionId))
  .get("/missions/:missionId/environment/export", async ({ params, query, set }) => {
    const range = parsePeriod(query.period, query.from, query.to);
    const events = await db
      .select()
      .from(telemetryEvent)
      .where(
        and(
          eq(telemetryEvent.missionId, params.missionId),
          inArray(telemetryEvent.name, [...EVENT_NAMES.measurement]),
          inArray(telemetryEvent.metric, ["co2", "o2_partial_pressure", "cabin_pressure", "cabin_temperature", "humidity", "ambient_radiation_rate"]),
          gt(telemetryEvent.occurredAt, range.from),
          lte(telemetryEvent.occurredAt, range.to),
        ),
      )
      .orderBy(telemetryEvent.occurredAt);
    const rows = [
      "metric,value,unit,measuredAt,module,source,quality",
      ...events.map((event) => {
        const measurement = measurementFromEvent(event);
        return [
          measurement.metric,
          measurement.value ?? "",
          measurement.unit,
          measurement.measuredAt,
          measurement.context?.module ?? "",
          measurement.source.label,
          measurement.quality,
        ].map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",");
      }),
    ];
    set.headers["content-type"] = "text/csv; charset=utf-8";
    return rows.join("\n");
  })
  .get("/missions/:missionId/devices", async ({ params }) => {
    const devices = await interfaceData.devices({ missionId: params.missionId });
    return {
      devices,
      active: devices.filter((device) => device.status === "connected").length,
      total: devices.length,
    };
  })
  .get("/me/radiation", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return interfaceData.radiation(user.getUuid());
  })
  .get("/me/radiation/series", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const profile = await interfaceData.astronautProfile(user.getUuid());
    const mission = profile?.missionId ? await interfaceData.mission(profile.missionId) : undefined;
    const period = query.period ?? "mission";
    return interfaceData.series(
      { userId: user.getUuid() },
      "radiation_dose_cumulative",
      resolveRange({
        period,
        from: query.from,
        to: query.to,
        missionStartedAt: mission?.startedAt ? new Date(mission.startedAt) : null,
      }),
      seriesOptions({ ...query, period }, "mission"),
    );
  })
  .get("/me/devices", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return { devices: await interfaceData.myDevices(user.getUuid()) };
  })
  .post("/me/devices/pair", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 501;
    return { error: "Device registry is not configured" };
  })
  .get("/questionnaires/daily-wellbeing", () => ({
    id: "daily_wellbeing",
    version: 1,
    questions: [
      { key: "fatigue", label: "How would you rate your fatigue right now?", help: "Your overall feeling, regardless of the planned workload.", scale: { min: 1, max: 5, minLabel: "Rested", maxLabel: "Exhausted" } },
      { key: "mood", label: "How would you describe your mood today?", help: "Your general mood over the day.", scale: { min: 1, max: 5, minLabel: "Very low", maxLabel: "Very good" } },
      { key: "stress", label: "How much stress are you feeling?", help: "Perceived stress, not a physiological measurement.", scale: { min: 1, max: 5, minLabel: "None", maxLabel: "Very high" } },
      { key: "sleep_quality", label: "How would you rate last night's sleep?", help: "Last night's measured duration is shown as a reminder (GET /me/sleep?nights=1).", scale: { min: 1, max: 5, minLabel: "Very poor", maxLabel: "Excellent" } },
    ],
  }))
  .get("/me/questionnaires", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return {
      responses: await interfaceData.questionnaires(
        user.getUuid(),
        Number(query.limit ?? 20) || 20,
      ),
    };
  })
  .post("/me/questionnaires", async ({ headers, body, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const [event] = await db.insert(telemetryEvent).values({
      id: body.clientId,
      anonymousId: user.getUuid(),
      userId: user.getUuid(),
      name: "questionnaire.daily_wellbeing",
      occurredAt: new Date(body.answeredAt),
      properties: { answers: body.answers, note: body.note, requestId: body.requestId, clientId: body.clientId },
    }).onConflictDoNothing().returning();
    if (event) {
      await dataRequestService.completeFromQuestionnaire(user.getUuid(), body.requestId, body.answers, {
        at: new Date(body.answeredAt),
        by: event.id,
      });
    }
    return { response: event ? { id: event.id, status: "completed" } : null, duplicate: !event };
  }, {
    body: t.Object({
      clientId: t.String({ minLength: 1 }),
      requestId: t.Optional(t.String()),
      answeredAt: t.String(),
      answers: t.Record(t.String(), t.Integer({ minimum: 1, maximum: 5 })),
      note: t.Optional(t.String({ maxLength: 500 })),
    }),
  })
  .post(
    "/sync/push",
    async ({ headers, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const accepted: string[] = [];
      const rejected: { clientId: string; reason: string }[] = [];
      for (const operation of body.operations) {
        try {
          if (operation.kind === "measurement") {
            const measurement = await insertMeasurement(
              user.getUuid(),
              operation.payload as Parameters<typeof insertMeasurement>[1],
            );
            if (!measurement) {
              rejected.push({ clientId: operation.clientId, reason: "duplicate" });
            } else {
              accepted.push(operation.clientId);
            }
          } else if (operation.kind === "hydration") {
            const payload = operation.payload as {
              volumeMl: number;
              drink?: string;
              at: string;
              requestId?: string;
            };
            const correctionError = await hydrationCorrectionError(user.getUuid(), payload.volumeMl, payload.at);
            if (correctionError) {
              rejected.push({ clientId: operation.clientId, reason: correctionError });
              continue;
            }
            const measurement = await insertMeasurement(user.getUuid(), {
              clientId: operation.clientId,
              metric: "hydration",
              value: payload.volumeMl,
              unit: "mL",
              measuredAt: payload.at,
              origin: "manual",
              source: { label: "Manual entry" },
              drink: payload.drink ?? "Water",
              requestId: payload.requestId,
            });
            if (!measurement) rejected.push({ clientId: operation.clientId, reason: "duplicate" });
            else accepted.push(operation.clientId);
          } else {
            rejected.push({ clientId: operation.clientId, reason: "unsupported operation" });
          }
        } catch (error) {
          rejected.push({
            clientId: operation.clientId,
            reason: error instanceof Error ? error.message : "invalid operation",
          });
        }
      }
      return { accepted, rejected };
    },
    {
      body: t.Object({
        operations: t.Array(
          t.Object({
            clientId: t.String({ minLength: 1 }),
            kind: t.String({ minLength: 1 }),
            payload: t.Record(t.String(), t.Unknown()),
          }),
        ),
      }),
    },
  )
  .get("/sync/pull", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const cursor = query.cursor ? new Date(query.cursor) : new Date(0);
    // Only readings (not crew assessments, references, forecasts, devices…).
    const events = (await interfaceData.userEvents(user.getUuid(), { limit: 500 }))
      .filter(
        (event) =>
          event.createdAt > cursor &&
          !!event.metric &&
          (EVENT_NAMES.measurement as readonly string[]).includes(event.name),
      )
      .reverse();
    const nextCursor = events.length
      ? events[events.length - 1].createdAt.toISOString()
      : cursor.toISOString();
    return {
      changes: events.map(measurementFromEvent),
      nextCursor,
      serverTime: new Date().toISOString(),
    };
  });
