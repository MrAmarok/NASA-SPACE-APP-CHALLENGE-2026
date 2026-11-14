import { Elysia, t } from "elysia";
import { alertCategories, alertStatusFilters } from "../models/alert";
import { alertService } from "../services/alerts";
import { authenticatedUser } from "../services/auth";

const authError = { error: "Authentication required" };
const notFound = (alertId: string) => ({ error: `Alert ${alertId} not found` });

const statusQuery = t.Optional(
  t.Union(alertStatusFilters.map((status) => t.Literal(status))),
);
const categoryQuery = t.Optional(
  t.Union(alertCategories.map((category) => t.Literal(category))),
);

export const alertRoutes = new Elysia()
  .get(
    "/missions/:missionId/alerts",
    async ({ params, query }) => ({
      alerts: await alertService.listForMission(params.missionId, query.status),
    }),
    {
      query: t.Object({
        status: statusQuery,
        sort: t.Optional(t.Literal("severity")),
      }),
      detail: {
        tags: ["Missions"],
        summary: "List mission alerts",
        description:
          "Crew alerts of a mission sorted by severity (critical first) then most recent. `status=active` returns unresolved alerts, acknowledged or not; `acknowledged` / `unacknowledged` narrow them; `resolved` returns closed alerts.",
      },
    },
  )
  .get(
    "/me/alerts",
    async ({ headers, query, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const [astronautId, alerts] = await Promise.all([
        alertService.astronautCode(user.getUuid()),
        alertService.listForUser(user.getUuid(), query),
      ]);
      return { astronautId, alerts };
    },
    {
      query: t.Object({ status: statusQuery, category: categoryQuery }),
      detail: {
        tags: ["ASTRA"],
        summary: "List my alerts",
        description:
          "Alerts of the signed-in astronaut, with `kind` separating validated rules from experimental trends and the `evidence` behind a trend.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .post(
    "/alerts/:alertId/acknowledge",
    async ({ headers, params, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const alert = await alertService.acknowledge(params.alertId, user.getUuid());
      if (!alert) {
        set.status = 404;
        return notFound(params.alertId);
      }
      return { alert };
    },
    {
      detail: {
        tags: ["ASTRA"],
        summary: "Acknowledge an alert",
        description:
          "Records who acknowledged the alert and when. Allowed for the astronaut concerned and the crew of the same mission; repeated calls keep the first acknowledgement.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .post(
    "/alerts/:alertId/escalate",
    async ({ headers, params, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const alert = await alertService.escalate(
        params.alertId,
        user.getUuid(),
        body?.message?.trim() || undefined,
      );
      if (!alert) {
        set.status = 404;
        return notFound(params.alertId);
      }
      return { alert };
    },
    {
      body: t.Optional(
        t.Object({ message: t.Optional(t.String({ maxLength: 1000 })) }),
      ),
      detail: {
        tags: ["ASTRA"],
        summary: "Notify the medical team about an alert",
        description:
          "« Prévenir l'équipe médicale ». Stores the escalation time and an optional message; the first escalation time is kept.",
        security: [{ bearerAuth: [] }],
      },
    },
  );
