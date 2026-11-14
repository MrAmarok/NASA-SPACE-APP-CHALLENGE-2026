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
