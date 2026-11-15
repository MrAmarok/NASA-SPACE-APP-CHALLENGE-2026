import { Elysia, t } from "elysia";
import { authenticatedUser } from "../services/auth";
import { exerciseService } from "../services/exercise";

const authError = { error: "Authentication required" };

export const exerciseRoutes = new Elysia({ prefix: "/me/exercise" })
  .get(
    "/daily",
    async ({ headers, query, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      return exerciseService.daily(user.getUuid(), query.days ?? 14);
    },
    {
      query: t.Object({
        days: t.Optional(t.Numeric({ minimum: 1, maximum: 90 })),
      }),
      detail: {
        tags: ["ASTRA"],
        summary: "Daily exercise minutes",
        description:
          "Minutes per day from exercise sessions vs the daily goal (preferences `settings.goals.exercise_duration`, default 60 min), rest days, today in progress, statistics, breakdown by type and the next planned session. Days without any session have `minutes: null`.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .get(
    "/sessions",
    async ({ headers, query, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      return { sessions: await exerciseService.sessions(user.getUuid(), query.limit ?? 20) };
    },
    {
      query: t.Object({
        limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100 })),
      }),
      detail: {
        tags: ["ASTRA"],
        summary: "List my exercise sessions",
        description:
          "Completed sessions, most recent first: type and label, duration, average heart rate and perceived exertion (`null` = not declared).",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .post(
    "/sessions/:sessionId/exertion",
    async ({ headers, params, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const result = await exerciseService.recordExertion(
        user.getUuid(),
        params.sessionId,
        body.value,
      );
      if ("error" in result) {
        set.status = result.status;
        return { error: result.error };
      }
      return result;
    },
    {
      body: t.Object({ value: t.Integer({ minimum: 1, maximum: 10 }) }),
      detail: {
        tags: ["ASTRA"],
        summary: "Declare perceived exertion",
        description: "Records the perceived exertion (1–10) of a completed session.",
        security: [{ bearerAuth: [] }],
      },
    },
  );
