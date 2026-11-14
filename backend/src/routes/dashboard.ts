import { Elysia, t } from "elysia";
import {
  Dashboard,
  DashboardLayoutItem,
  DashboardWidget,
} from "../models/dashboard";
import { authenticatedUser } from "../services/auth";

const layoutItem = t.Object({
  id: t.String({ minLength: 1 }),
  x: t.Number(),
  y: t.Number(),
  width: t.Number({ minimum: 1 }),
  height: t.Number({ minimum: 1 }),
  visible: t.Optional(t.Boolean()),
  period: t.Optional(
    t.Union([
      t.Literal("24h"),
      t.Literal("7d"),
      t.Literal("30d"),
      t.Literal("custom"),
    ]),
  ),
});

const widget = t.Object({
  id: t.String({ minLength: 1 }),
  type: t.String({ minLength: 1 }),
  query: t.Record(t.String(), t.Unknown()),
  display: t.Optional(t.Record(t.String(), t.Unknown())),
});

export const dashboardRoutes = new Elysia({ prefix: "/dashboards" })
  .get(
    "/",
    async ({ headers, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return { error: "Authentication required" };
      }
      return {
        dashboards: (await Dashboard.findForUser(user.getUuid())).map(
          (dashboard) => dashboard.toJSON(),
        ),
      };
    },
    {
      detail: {
        tags: ["Dashboards"],
        summary: "List dashboards",
        description:
          "Lists all dashboard configurations owned by the authenticated user.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .post(
    "/",
    async ({ headers, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return { error: "Authentication required" };
      }
      const dashboard = await new Dashboard({
        userId: user.getUuid(),
        name: body.name,
        layout: body.layout as DashboardLayoutItem[],
        widgets: body.widgets as DashboardWidget[],
      }).store();
      set.status = 201;
      return { dashboard: dashboard.toJSON() };
    },
    {
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 255 }),
        layout: t.Optional(t.Array(layoutItem)),
        widgets: t.Optional(t.Array(widget)),
      }),
      detail: {
        tags: ["Dashboards"],
        summary: "Create a dashboard",
        description:
          "Persists a dashboard layout and its modular graph widget configuration.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .get(
    "/:id",
    async ({ headers, params, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return { error: "Authentication required" };
      }
      const dashboard = await Dashboard.findForUserById(user.getUuid(), params.id);
      if (!dashboard) {
        set.status = 404;
        return { error: "Dashboard not found" };
      }
      return { dashboard: dashboard.toJSON() };
    },
    {
      detail: {
        tags: ["Dashboards"],
        summary: "Get a dashboard",
        description: "Returns one dashboard configuration owned by the user.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .put(
    "/:id",
    async ({ headers, params, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return { error: "Authentication required" };
      }
      const existing = await Dashboard.findForUserById(
        user.getUuid(),
        params.id,
      );
      if (!existing) {
        set.status = 404;
        return { error: "Dashboard not found" };
      }
      if (
        body.version !== undefined &&
        body.version !== existing.toJSON().version
      ) {
        set.status = 409;
        return {
          error: "Dashboard version conflict",
          currentVersion: existing.toJSON().version,
        };
      }
      const dashboard = await new Dashboard({
        id: existing.getId(),
        userId: user.getUuid(),
        name: body.name,
        layout: body.layout as DashboardLayoutItem[],
        widgets: body.widgets as DashboardWidget[],
        version: existing.toJSON().version + 1,
      }).store();
      return { dashboard: dashboard.toJSON() };
    },
    {
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 255 }),
        layout: t.Array(layoutItem),
        widgets: t.Array(widget),
        version: t.Optional(t.Integer({ minimum: 1 })),
      }),
      detail: {
        tags: ["Dashboards"],
        summary: "Replace a dashboard",
        description:
          "Replaces a dashboard configuration and increments its version.",
        security: [{ bearerAuth: [] }],
      },
    },
  );
