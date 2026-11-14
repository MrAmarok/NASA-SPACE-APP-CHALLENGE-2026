import { Elysia, t } from "elysia";
import { and, eq, gt, lte } from "drizzle-orm";
import { db } from "../db";
import { telemetryEvent } from "../schemas";
import { authenticatedUser } from "../services/auth";
import {
  interfaceData,
  measurementFromEvent,
  Measurement,
} from "../services/interface-data";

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
  },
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
      },
    })
    .onConflictDoNothing()
    .returning();
  return event ? measurementFromEvent(event) : undefined;
};

const latestMeasurements = (events: (typeof telemetryEvent.$inferSelect)[]) => {
  const latest = new Map<string, Measurement>();
  for (const event of events) {
    const measurement = measurementFromEvent(event);
    if (!latest.has(measurement.metric)) latest.set(measurement.metric, measurement);
  }
  return [...latest.values()];
};

const seriesResponse = (
  metric: string,
  period: string,
  events: (typeof telemetryEvent.$inferSelect)[],
) => {
  const measurements = events.map(measurementFromEvent).reverse();
  const values = measurements
    .map((measurement) => measurement.value)
    .filter((value): value is number => value !== null);
  return {
    metric,
    unit: measurements[0]?.unit ?? "",
    period,
    points: measurements.map((measurement) => ({
      at: measurement.measuredAt,
      value: measurement.value,
      count: 1,
    })),
    summary: {
      avg: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0,
      min: values.length ? Math.min(...values) : 0,
      max: values.length ? Math.max(...values) : 0,
      points: values.length,
    },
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
    async ({ params }) => {
      const events = await interfaceData.missionEvents(params.missionId);
      return {
        mission: {
          id: params.missionId,
          name: params.missionId,
          startedAt: events.length
            ? events[events.length - 1].occurredAt.toISOString()
            : null,
          crewSize: new Set(events.map((event) => event.userId).filter(Boolean)).size,
        },
      };
    },
    {
      detail: {
        tags: ["Missions"],
        summary: "Get mission metadata",
        description: "Returns mission metadata derived from configured telemetry.",
      },
    },
  )
  .get("/missions/:missionId/crew", async ({ params }) => {
    const profiles = await interfaceData.crew(params.missionId);
    const events = await interfaceData.missionEvents(params.missionId);
    return {
      crew: profiles.map(({ user }) => {
        const memberEvents = events.filter((event) => event.userId === user.id);
        const latest = latestMeasurements(memberEvents);
        const findMetric = (metric: string) =>
          latest.find((measurement) => measurement.metric === metric) ?? null;
        return {
          astronautId: user.id,
          userId: user.id,
          firstname: user.firstname,
          lastname: user.lastname,
          initials: `${user.firstname[0] ?? ""}${user.lastname[0] ?? ""}`.toUpperCase(),
          role: "unknown",
          status: "nominal",
          headline: null,
          latest: {
            heartRate: findMetric("heart_rate"),
            spo2: findMetric("spo2"),
            sleepLastNight: findMetric("sleep_duration"),
          },
          pendingRequests: 0,
          lastSyncAt: memberEvents[0]?.createdAt.toISOString() ?? null,
        };
      }),
    };
  })
  .get("/missions/:missionId/alerts", () => ({ alerts: [] }))
  .get("/me/alerts", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return { astronautId: user.getUuid(), alerts: [] };
  })
  .get("/me/overview", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return {
      attentionCount: 0,
      alerts: [],
      requests: [],
      user: user.toJSON(),
    };
  })
  .get("/me/metrics/latest", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const events = await interfaceData.userEvents(user.getUuid());
    const requested = metricList(query.metrics);
    const measurements = latestMeasurements(events).filter(
      (measurement) => !requested.length || requested.includes(measurement.metric),
    );
    return { measurements };
  })
  .get("/me/metrics/:metric/series", async ({ headers, params, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const range = parsePeriod(query.period, query.from, query.to);
    const events = await interfaceData.userEvents(user.getUuid(), {
      metric: params.metric,
      ...range,
    });
    return seriesResponse(params.metric, query.period ?? "7d", events);
  })
  .get("/me/references", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return { references: [] };
  })
  .get("/me/measurements", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const events = await interfaceData.userEvents(user.getUuid(), {
      limit: Math.min(Number(query.limit ?? 50), 500),
    });
    return {
      measurements: events.map(measurementFromEvent),
      nextCursor: null,
    };
  })
  .post(
    "/me/measurements",
    async ({ headers, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const measurement = await insertMeasurement(user.getUuid(), body);
      return { measurement: measurement ?? null, duplicate: !measurement };
    },
    {
      body: t.Object({
        clientId: t.String({ minLength: 1 }),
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
      }),
    },
  )
  .get("/me/sleep", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const events = await interfaceData.userEvents(user.getUuid(), {
      metric: "sleep_duration",
      limit: Math.min(Number(query.nights ?? 14), 90),
    });
    const nights = events.map(measurementFromEvent).map((measurement) => ({
      date: measurement.measuredAt.slice(0, 10),
      durationMin: measurement.value,
      bedAt: null,
      wakeAt: null,
      perceivedQuality: null,
      origin: measurement.origin,
      source: measurement.source.label,
    }));
    const values = nights
      .map((night) => night.durationMin)
      .filter((value): value is number => value !== null);
    return {
      nights,
      reference: null,
      stats: {
        avgAll: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0,
        avgLast5: values.slice(0, 5).reduce((sum, value) => sum + value, 0) / Math.max(1, Math.min(5, values.length)),
        nightsBelowReference: 0,
      },
    };
  })
  .get("/me/forecasts/:metric", async ({ headers, params, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return {
      metric: params.metric,
      experimental: true,
      method: "linear_regression",
      trainingWindow: "14 observations",
      horizon: 0,
      generatedAt: new Date().toISOString(),
      points: [],
    };
  })
  .get("/me/goals", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return { goals: [] };
  })
  .get("/me/exercise/daily", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const events = await interfaceData.userEvents(user.getUuid(), {
      metric: "exercise_duration",
      limit: Math.min(Number(query.days ?? 14), 90),
    });
    const days = events.map(measurementFromEvent).map((measurement) => ({
      date: measurement.measuredAt.slice(0, 10),
      minutes: measurement.value,
      goal: 60,
      restDay: false,
      inProgress: false,
    }));
    return {
      days,
      stats: {
        avgMinutes:
          days.reduce((sum, day) => sum + (day.minutes ?? 0), 0) / Math.max(1, days.length),
        goalReachedDays: days.filter((day) => (day.minutes ?? 0) >= day.goal).length,
        countedDays: days.length,
      },
      breakdown: [],
      nextSession: null,
    };
  })
  .get("/me/exercise/sessions", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return { sessions: [] };
  })
  .post("/me/exercise/sessions/:sessionId/exertion", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 501;
    return { error: "Exercise session storage is not configured" };
  })
  .get("/me/hydration", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const events = await interfaceData.userEvents(user.getUuid(), {
      metric: "hydration",
      limit: 500,
    });
    const date = query.date === "today" ? new Date().toISOString().slice(0, 10) : query.date;
    const entries = events
      .map(measurementFromEvent)
      .filter((measurement) => !date || measurement.measuredAt.startsWith(date))
      .map((measurement) => ({
        id: measurement.id,
        at: measurement.measuredAt,
        drink: measurement.source.label,
        volumeMl: measurement.value ?? 0,
        origin: "manual" as const,
      }));
    return {
      date: date ?? new Date().toISOString().slice(0, 10),
      totalMl: entries.reduce((sum, entry) => sum + entry.volumeMl, 0),
      goalMl: 2500,
      entries,
      nextRequestAt: null,
    };
  })
  .post(
    "/me/hydration",
    async ({ headers, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const measurement = await insertMeasurement(user.getUuid(), {
        clientId: body.clientId,
        metric: "hydration",
        value: body.volumeMl,
        unit: "mL",
        measuredAt: body.at,
        origin: "manual",
        source: { label: body.drink ?? "manual" },
        requestId: body.requestId,
      });
      return { entry: measurement ?? null, duplicate: !measurement };
    },
    {
      body: t.Object({
        clientId: t.String({ minLength: 1 }),
        volumeMl: t.Number({ minimum: 0 }),
        drink: t.Optional(t.String()),
        at: t.String(),
        requestId: t.Optional(t.String()),
      }),
    },
  )
  .get("/missions/:missionId/environment/latest", async ({ params }) => {
    const events = await interfaceData.missionEvents(params.missionId);
    const metrics = new Map<string, Measurement>();
    for (const event of events) {
      const measurement = measurementFromEvent(event);
      if (!metrics.has(measurement.metric)) metrics.set(measurement.metric, measurement);
    }
    return { readings: [...metrics.values()].filter((measurement) => measurement.metric !== "radiation_dose_cumulative") };
  })
  .get("/missions/:missionId/environment/series", async ({ params, query }) => {
    const range = parsePeriod(query.period, query.from, query.to);
    const events = await interfaceData.missionEvents(params.missionId);
    const filtered = events.filter(
      (event) =>
        (!query.metric || event.metric === query.metric) &&
        event.occurredAt >= range.from &&
        event.occurredAt <= range.to,
    );
    return seriesResponse(query.metric ?? "environment", query.period ?? "24h", filtered);
  })
  .get("/missions/:missionId/modules", () => ({ modules: [] }))
  .get("/missions/:missionId/thresholds", () => ({ thresholds: [] }))
  .get("/missions/:missionId/environment/export", async ({ params, query, set }) => {
    const range = parsePeriod(query.period, query.from, query.to);
    const events = (await interfaceData.missionEvents(params.missionId)).filter(
      (event) => event.occurredAt >= range.from && event.occurredAt <= range.to,
    );
    const rows = [
      "metric,value,unit,measuredAt,source,quality",
      ...events.map((event) => {
        const measurement = measurementFromEvent(event);
        return [
          measurement.metric,
          measurement.value ?? "",
          measurement.unit,
          measurement.measuredAt,
          measurement.source.label,
          measurement.quality,
        ].map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",");
      }),
    ];
    set.headers["content-type"] = "text/csv; charset=utf-8";
    return rows.join("\n");
  })
  .get("/missions/:missionId/devices", () => ({ devices: [], active: 0, total: 0 }))
  .post("/alerts/:alertId/acknowledge", async ({ headers, params, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 501;
    return { error: "Alert storage is not configured", alertId: params.alertId };
  })
  .post("/alerts/:alertId/escalate", async ({ headers, params, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 501;
    return { error: "Alert storage is not configured", alertId: params.alertId };
  })
  .get("/me/radiation", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const events = await interfaceData.userEvents(user.getUuid(), {
      metric: "radiation_dose_cumulative",
    });
    const latest = events[0] ? measurementFromEvent(events[0]) : null;
    return {
      cumulativeDoseMGy: latest?.value ?? null,
      since: null,
      missionDay: null,
      doseRateUGyH: null,
      dailyAvgMGy: null,
      dosimeter: null,
    };
  })
  .get("/me/radiation/series", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const range = parsePeriod(query.period === "mission" ? "30d" : query.period);
    const events = await interfaceData.userEvents(user.getUuid(), {
      metric: "radiation_dose_cumulative",
      ...range,
    });
    return seriesResponse("radiation_dose_cumulative", query.period ?? "mission", events);
  })
  .get("/me/devices", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return { devices: [{ id: "manual", kind: "manual", label: "Saisie manuelle", simulated: false, status: "manual", lastSeenAt: null }] };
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
      { key: "fatigue", label: "Fatigue", help: "Comment évaluez-vous votre fatigue ?", scale: { min: 1, max: 5, minLabel: "Très faible", maxLabel: "Très forte" } },
      { key: "mood", label: "Humeur", help: "Comment évaluez-vous votre humeur ?", scale: { min: 1, max: 5, minLabel: "Très mauvaise", maxLabel: "Très bonne" } },
      { key: "stress", label: "Stress", help: "Comment évaluez-vous votre stress ?", scale: { min: 1, max: 5, minLabel: "Très faible", maxLabel: "Très fort" } },
      { key: "sleep_quality", label: "Qualité du sommeil", help: "Comment évaluez-vous votre sommeil ?", scale: { min: 1, max: 5, minLabel: "Très mauvaise", maxLabel: "Très bonne" } },
    ],
  }))
  .get("/me/questionnaires", async ({ headers, query, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    const events = await interfaceData.userEvents(user.getUuid(), { limit: Math.min(Number(query.limit ?? 20), 100) });
    return {
      responses: events
        .filter((event) => event.name === "questionnaire.daily_wellbeing")
        .map((event) => ({ id: event.id, answeredAt: event.occurredAt.toISOString(), status: "completed", answers: event.properties ?? {} })),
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
  .get("/me/requests", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return { requests: [] };
  })
  .get("/me/requests/:requestId", async ({ headers, params, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 404;
    return { error: `Request ${params.requestId} not found` };
  })
  .post("/me/requests/:requestId/skip", async ({ headers, params, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 404;
    return { error: `Request ${params.requestId} not found` };
  })
  .get("/me/reminder-rules", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return { rules: [] };
  })
  .post("/me/reminder-rules", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 501;
    return { error: "Reminder rule storage is not configured" };
  })
  .patch("/me/reminder-rules/:ruleId", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 404;
    return { error: "Reminder rule not found" };
  })
  .delete("/me/reminder-rules/:ruleId", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 404;
    return { error: "Reminder rule not found" };
  })
  .get("/me/medical-records", async ({ headers, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    return { records: [], counts: {} };
  })
  .get("/me/medical-records/:recordId", async ({ headers, params, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 404;
    return { error: `Medical record ${params.recordId} not found` };
  })
  .get("/me/medical-records/:recordId/document", async ({ headers, params, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 404;
    return { error: `Medical record ${params.recordId} not found` };
  })
  .post("/me/medical-records/:recordId/notes", async ({ headers, params, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 501;
    return { error: "Medical record storage is not configured", recordId: params.recordId };
  })
  .post("/me/medical-records/:recordId/read", async ({ headers, params, set }) => {
    const user = await authenticatedUser(headers.authorization);
    if (!user) {
      set.status = 401;
      return authError;
    }
    set.status = 404;
    return { error: `Medical record ${params.recordId} not found` };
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
            const measurement = await insertMeasurement(user.getUuid(), {
              clientId: operation.clientId,
              metric: "hydration",
              value: payload.volumeMl,
              unit: "mL",
              measuredAt: payload.at,
              origin: "manual",
              source: { label: payload.drink ?? "manual" },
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
    const events = (await interfaceData.userEvents(user.getUuid(), { limit: 500 }))
      .filter((event) => event.createdAt > cursor)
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
