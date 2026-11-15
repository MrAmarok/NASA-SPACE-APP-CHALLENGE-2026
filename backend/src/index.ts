import { Elysia } from "elysia";
import { openapi } from "@elysiajs/openapi";
import { authRoutes } from "./routes/auth";
import { dashboardRoutes } from "./routes/dashboard";
import {
  eventRoutes,
  eventSocketHandlers,
  isEventsRequest,
} from "./routes/events";
import { preferenceRoutes } from "./routes/preferences";
import { telemetryRoutes } from "./routes/telemetry";
import { healthObservationRoutes } from "./routes/health-observations";
import { interfaceRoutes } from "./routes/interface";
import { crewVitalsRoutes } from "./routes/crew-vitals";
import { alertRoutes } from "./routes/alerts";
import { reminderRoutes } from "./routes/reminders";
import { requestRoutes } from "./routes/requests";
import { medicalRecordRoutes } from "./routes/medical-records";
import { exerciseRoutes } from "./routes/exercise";
import { environmentThresholdRoutes } from "./routes/environment-thresholds";
import { authenticatedUser } from "./services/auth";
import { infrastructure } from "./services/infrastructure";
import { interfaceData } from "./services/interface-data";
import { errorDetails, logger } from "./services/logger";
import { telemetryIngestion } from "./services/telemetry-ingestion";

const port = Number(Bun.env.PORT ?? 3001);

const requestStartedAt = new WeakMap<Request, number>();

const app = new Elysia()
  .onRequest(({ request }) => {
    requestStartedAt.set(request, performance.now());
    logger.info("request.started", {
      method: request.method,
      path: new URL(request.url).pathname,
    });
  })
  .onAfterHandle(({ request, set }) => {
    logger.info("request.completed", {
      method: request.method,
      path: new URL(request.url).pathname,
      status: set.status ?? 200,
      durationMs: Math.round(
        performance.now() -
          (requestStartedAt.get(request) ?? performance.now()),
      ),
    });
  })
  .onError(({ request, error, set }) => {
    logger.error("request.failed", {
      method: request.method,
      path: new URL(request.url).pathname,
      status: set.status ?? 500,
      ...errorDetails(error),
    });
  })
  .use(
    openapi({
      path: "/docs",
      specPath: "/docs/json",
      provider: "scalar",
      documentation: {
        info: {
          title: "NASA Mission Monitoring API",
          version: "1.0.0",
          description:
            "Dashboard configuration, preferences, telemetry ingestion, and authentication for a space mission monitoring system.",
        },
        tags: [
          { name: "Authentication", description: "User sessions and identity" },
          {
            name: "Dashboards",
            description: "Persisted dashboard layouts and widgets",
          },
          {
            name: "Preferences",
            description: "User dashboard preferences",
          },
          { name: "Telemetry", description: "Mission telemetry ingestion" },
          { name: "Health", description: "Astronaut health observations" },
          { name: "Missions", description: "Mission and crew data" },
          { name: "ASTRA", description: "Astronaut interface data contracts" },
          { name: "Realtime", description: "Live telemetry event streaming" },
        ],
        components: {
          securitySchemes: {
            bearerAuth: {
              type: "http",
              scheme: "bearer",
              bearerFormat: "session token",
            },
            apiKeyAuth: {
              type: "apiKey",
              in: "header",
              name: "X-API-Key",
            },
          },
        },
      },
      scalar: {
        pageTitle: "NASA Mission Monitoring API",
        hideModels: true,
      },
    }),
  )
  .get(
    "/",
    () => ({
      name: "NASA Hackathon API",
      policies: {
        authenticated: "Users with a valid session token",
        unauthenticated: "Visitors identified by an anonymousId for telemetry",
      },
    }),
    {
      detail: {
        tags: ["System"],
        summary: "Describe API policies",
        description:
          "Returns the user policies supported by the mission monitoring API.",
      },
    },
  )
  .get(
    "/me",
    async ({ headers, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return { error: "Authentication required" };
      }
      const profile = await interfaceData.astronautProfile(user.getUuid());
      return {
        user: user.toJSON(),
        astronaut: profile
          ? {
              id: profile.code,
              code: profile.code,
              userId: profile.userId,
              firstname: profile.firstname,
              lastname: profile.lastname,
              initials: profile.initials,
              role: profile.role,
              missionId: profile.missionId,
            }
          : null,
      };
    },
    {
      detail: {
        tags: ["Authentication"],
        summary: "Get the current user",
        description:
          "Returns the authenticated user and, for crew accounts, the astronaut profile (`id` = code \"AX-01\").",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .get(
    "/events",
    () => ({
      protocol: "WebSocket",
      url: `ws://localhost:${port}/events`,
      description:
        "Receives persisted events in real time. Send {\"type\":\"subscribe\",\"missionId\"?,\"astronautId\"?} to filter.",
    }),
    {
      detail: {
        tags: ["Realtime"],
        summary: "Describe the telemetry event stream",
        description:
          "Upgrade this endpoint to a WebSocket connection to receive `telemetry`, `measurement.created`, `environment.reading`, `device.status`, `alert.created/updated` and `request.updated` events after they are persisted. See docs/api.md.",
      },
    },
  )
  .use(authRoutes)
  .use(preferenceRoutes)
  .use(dashboardRoutes)
  .use(telemetryRoutes)
  .use(healthObservationRoutes)
  .use(interfaceRoutes)
  .use(crewVitalsRoutes)
  .use(environmentThresholdRoutes)
  .use(alertRoutes)
  .use(reminderRoutes)
  .use(requestRoutes)
  .use(medicalRecordRoutes)
  .use(exerciseRoutes)
  .use(eventRoutes);

await infrastructure.start();
// Another instance may already own the durable NATS consumer (e.g. several dev
// backends on one machine): keep serving the API instead of crashing.
void telemetryIngestion.start().catch((error) => {
  logger.warn("telemetry.ingestion.unavailable", errorDetails(error));
});

const server = Bun.serve({
  port,
  fetch(request, server) {
    if (isEventsRequest(request) && server.upgrade(request)) return;
    return app.fetch(request);
  },
  websocket: eventSocketHandlers,
});

console.log(
  `🦊 Elysia is running at ${server.hostname}:${server.port}`,
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    logger.info("application.stopping", { signal });
    server.stop();
    await infrastructure.stop();
    process.exit(0);
  });
}
