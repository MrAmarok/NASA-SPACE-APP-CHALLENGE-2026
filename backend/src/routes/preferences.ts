import { Elysia, t } from "elysia";
import { UserPreference } from "../models/user-preference";
import { authenticatedUser } from "../services/auth";

export const preferenceRoutes = new Elysia({ prefix: "/preferences" })
  .get(
    "/",
    async ({ headers, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return { error: "Authentication required" };
      }
      return { preferences: (await UserPreference.forUser(user.getUuid())).toJSON() };
    },
    {
      detail: {
        tags: ["Preferences"],
        summary: "Get user preferences",
        description: "Returns the authenticated user's dashboard and display preferences.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .patch(
    "/",
    async ({ headers, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return { error: "Authentication required" };
      }
      const current = await UserPreference.forUser(user.getUuid());
      const saved = await new UserPreference({
        userId: user.getUuid(),
        theme: body.theme ?? current.toJSON().theme,
        timezone: body.timezone ?? current.toJSON().timezone,
        defaultDashboardId:
          body.defaultDashboardId === undefined
            ? current.toJSON().defaultDashboardId
            : body.defaultDashboardId,
        settings: body.settings ?? current.toJSON().settings,
      }).store();
      return { preferences: saved.toJSON() };
    },
    {
      body: t.Object({
        theme: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
        timezone: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
        defaultDashboardId: t.Optional(t.Nullable(t.String())),
        settings: t.Optional(t.Record(t.String(), t.Unknown())),
      }),
      detail: {
        tags: ["Preferences"],
        summary: "Update user preferences",
        description:
          "Partially updates the authenticated user's dashboard and display preferences.",
        security: [{ bearerAuth: [] }],
      },
    },
  );
