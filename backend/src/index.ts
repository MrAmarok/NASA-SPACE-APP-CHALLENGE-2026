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
import { authenticatedUser } from "./services/auth";
import { infrastructure } from "./services/infrastructure";
import { errorDetails, logger } from "./services/logger";
import { telemetryIngestion } from "./services/telemetry-ingestion";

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
      return { user: user.toJSON() };
    },
    {
      detail: {
        tags: ["Authentication"],
        summary: "Get the current user",
        description:
          "Returns the authenticated user represented by the Bearer token.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .get(
    "/events",
    () => ({
      protocol: "WebSocket",
      url: "ws://localhost:3000/events",
      description: "Receives persisted telemetry events in real time.",
    }),
    {
      detail: {
        tags: ["Realtime"],
        summary: "Describe the telemetry event stream",
        description:
          "Upgrade this endpoint to a WebSocket connection to receive telemetry events after they are persisted.",
      },
    },
  )
  .use(authRoutes)
  .use(preferenceRoutes)
  .use(dashboardRoutes)
  .use(telemetryRoutes)
  .use(healthObservationRoutes)
  .use(interfaceRoutes)
  .use(eventRoutes);

await infrastructure.start();
void telemetryIngestion.start();

const server = Bun.serve({
  port: 3000,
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
