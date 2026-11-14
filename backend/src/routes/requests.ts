import { Elysia, t } from "elysia";
import { parseDayParam } from "../models/calendar";
import { parseStatusList } from "../models/data-request";
import { authenticatedUser } from "../services/auth";
import { dataRequestService } from "../services/reminders";

const authError = { error: "Authentication required" };

export const requestRoutes = new Elysia({ prefix: "/me/requests" })
  .get(
    "/",
    async ({ headers, query, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const now = new Date();
      const day = parseDayParam(query.date, now);
      if (!day) {
        set.status = 400;
        return { error: "date must be 'today' or YYYY-MM-DD" };
      }
      const statuses = parseStatusList(query.status);
      if (!statuses) {
        set.status = 400;
        return { error: "status must list pending, overdue, completed or skipped" };
      }
      return {
        date: day,
        requests: await dataRequestService.listForDay(user.getUuid(), day, statuses, now),
      };
    },
    {
      query: t.Object({
        date: t.Optional(t.String()),
        status: t.Optional(t.String()),
      }),
      detail: {
        tags: ["ASTRA"],
        summary: "List my data requests",
        description:
          "Requests due on `date` (default today, UTC), materialized idempotently from active reminder rules. A pending request past `dueAt` is reported `overdue`; an unanswered request is never turned into a value. `status` is a comma list, e.g. `pending,overdue`.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .get(
    "/:requestId",
    async ({ headers, params, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const request = await dataRequestService.find(user.getUuid(), params.requestId);
      if (!request) {
        set.status = 404;
        return { error: `Request ${params.requestId} not found` };
      }
      return { request };
    },
    {
      detail: {
        tags: ["ASTRA"],
        summary: "Get a data request",
        description: "Request detail with its due time, status and reason.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .post(
    "/:requestId/skip",
    async ({ headers, params, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const result = await dataRequestService.skip(user.getUuid(), params.requestId);
      if ("error" in result) {
        set.status = result.status;
        return { error: result.error };
      }
      return result;
    },
    {
      detail: {
        tags: ["ASTRA"],
        summary: "Skip a data request",
        description:
          "« Passer cette demande ». Marks a pending or overdue request `skipped` (409 if it is already completed). No value is recorded.",
        security: [{ bearerAuth: [] }],
      },
    },
  );
