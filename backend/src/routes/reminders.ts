import { Elysia, t } from "elysia";
import { reminderCadences } from "../models/reminder-rule";
import { authenticatedUser } from "../services/auth";
import { reminderRuleService } from "../services/reminders";

const authError = { error: "Authentication required" };

const clock = t.String({ pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" });
const cadence = t.Union(reminderCadences.map((value) => t.Literal(value)));
const schedule = {
  everyHours: t.Optional(t.Nullable(t.Integer({ minimum: 1, maximum: 24 }))),
  time: t.Optional(t.Nullable(clock)),
  window: t.Optional(t.Nullable(t.Object({ from: clock, to: clock }))),
  weekday: t.Optional(t.Nullable(t.Integer({ minimum: 0, maximum: 6 }))),
  condition: t.Optional(t.Nullable(t.String({ maxLength: 300 }))),
  label: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
  active: t.Optional(t.Boolean()),
};

export const reminderRoutes = new Elysia({ prefix: "/me/reminder-rules" })
  .get(
    "/",
    async ({ headers, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      return { rules: await reminderRuleService.list(user.getUuid()) };
    },
    {
      detail: {
        tags: ["ASTRA"],
        summary: "List my reminder rules",
        description:
          "Reminder rules with their plain-language schedule (`sentence`). `isMedicalProtocol` separates validated protocols from personal preferences.",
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
        return authError;
      }
      const result = await reminderRuleService.create(user.getUuid(), body);
      if ("error" in result) {
        set.status = result.status;
        return { error: result.error };
      }
      set.status = 201;
      return result;
    },
    {
      body: t.Object({
        metric: t.String({ minLength: 1, maxLength: 100 }),
        cadence,
        ...schedule,
      }),
      detail: {
        tags: ["ASTRA"],
        summary: "Add a reminder rule",
        description:
          "Creates a personal reminder (never a medical protocol). `daily` needs `time`, `weekly` needs `time` and `weekday` (0 = Sunday), `every_n_hours` needs `everyHours` and an optional `window`. Times are UTC.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .patch(
    "/:ruleId",
    async ({ headers, params, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const result = await reminderRuleService.update(user.getUuid(), params.ruleId, body);
      if ("error" in result) {
        set.status = result.status;
        return { error: result.error };
      }
      return result;
    },
    {
      body: t.Object({
        metric: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
        cadence: t.Optional(cadence),
        ...schedule,
      }),
      detail: {
        tags: ["ASTRA"],
        summary: "Update a reminder rule",
        description:
          "Enables or disables a rule, or changes its time or cadence. Upcoming pending requests of the rule are recreated on the next read. Medical protocol rules can only be enabled or disabled (403 otherwise).",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .delete(
    "/:ruleId",
    async ({ headers, params, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const result = await reminderRuleService.remove(user.getUuid(), params.ruleId);
      if ("error" in result) {
        set.status = result.status;
        return { error: result.error };
      }
      return result;
    },
    {
      detail: {
        tags: ["ASTRA"],
        summary: "Delete a reminder rule",
        description:
          "Deletes a personal reminder and its upcoming pending requests; past requests stay in the history. Medical protocol rules cannot be deleted (403).",
        security: [{ bearerAuth: [] }],
      },
    },
  );
