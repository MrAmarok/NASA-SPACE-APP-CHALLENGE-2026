import { Elysia, t } from "elysia";
import { AuthUser } from "../models/auth-user";
import { medicalRecordTypes } from "../models/medical-record";
import { canEditCrewVitals } from "../models/medical-permissions";
import { authenticatedUser } from "../services/auth";
import { interfaceData } from "../services/interface-data";
import {
  medicalRecordService,
  parseResultsField,
} from "../services/medical-records";

const authError = { error: "Authentication required" };
const notFound = (recordId: string) => ({ error: `Medical record ${recordId} not found` });

const recordType = t.Union(medicalRecordTypes.map((type) => t.Literal(type)));
const documentTypes = ["application/pdf", "image/png", "image/jpeg", "image/webp"];

/** "E. Vasquez" */
const authorLabel = (user: AuthUser) =>
  `${user.getFirstname().charAt(0)}. ${user.getLastname()}`.trim();

export const medicalRecordRoutes = new Elysia({ prefix: "/me/medical-records" })
  .get(
    "/",
    async ({ headers, query, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const result = await medicalRecordService.list(user.getUuid(), query);
      if ("error" in result) {
        set.status = 400;
        return result;
      }
      return result;
    },
    {
      query: t.Object({
        type: t.Optional(recordType),
        q: t.Optional(t.String({ maxLength: 200 })),
        cursor: t.Optional(t.String()),
        limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100 })),
      }),
      detail: {
        tags: ["ASTRA"],
        summary: "List my medical records",
        description:
          "Records, most recent first, filtered by `type` and the `q` search (title, summary, author, source, reference, result parameters). `counts` gives the number of records per type for the current search, ignoring `type`. Paginate with `nextCursor`.",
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
      const performedAt = new Date(body.performedAt);
      if (Number.isNaN(performedAt.getTime())) {
        set.status = 400;
        return { error: "performedAt must be an ISO 8601 date" };
      }
      const results = parseResultsField(body.results);
      if (typeof results === "string") {
        set.status = 400;
        return { error: results };
      }
      const outcome = await medicalRecordService.import(user.getUuid(), authorLabel(user), {
        clientId: body.clientId,
        type: body.type,
        title: body.title,
        performedAt,
        preflight: body.preflight,
        reference: body.reference,
        summary: body.summary,
        sourceLabel: body.sourceLabel,
        results,
        files: body.file,
      });
      if ("error" in outcome) {
        set.status = 400;
        return outcome;
      }
      set.status = outcome.duplicate ? 200 : 201;
      return outcome;
    },
    {
      type: "multipart/form-data",
      body: t.Object({
        file: t.Files({ type: documentTypes, maxSize: "20m", minItems: 1, maxItems: 20 }),
        type: recordType,
        title: t.String({ minLength: 1, maxLength: 200 }),
        performedAt: t.String({ minLength: 1 }),
        preflight: t.Optional(t.BooleanString()),
        reference: t.Optional(t.String({ maxLength: 100 })),
        summary: t.Optional(t.String({ maxLength: 300 })),
        sourceLabel: t.Optional(t.String({ maxLength: 120 })),
        // JSON array, sent as text (Elysia may hand it over already decoded).
        results: t.Optional(t.Unknown()),
        clientId: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
      }),
      detail: {
        tags: ["ASTRA"],
        summary: "Import a medical document",
        description:
          "Multipart import: one or more `file` parts (PDF or images, 20 MB each) stored in the object store, the record metadata, and optional structured `results` (JSON array of { parameter, value, unit, labRange: { low, high, text }, labFlag }). Lab flags are stored as given, never computed. `clientId` makes retries idempotent.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .post(
    "/observations",
    async ({ headers, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      let targetUserId = user.getUuid();
      if (body.astronautId) {
        const actor = await interfaceData.astronautProfile(user.getUuid());
        if (body.astronautId !== actor?.code && body.astronautId !== user.getUuid()) {
          if (!actor || !canEditCrewVitals(actor, actor.missionId)) {
            set.status = 403;
            return { error: "Only a mission doctor may add another astronaut's follow-up" };
          }
          const target = (await interfaceData.crew(actor.missionId!)).find((member) =>
            member.astronaut.code === body.astronautId || member.user.id === body.astronautId);
          if (!target) {
            set.status = 403;
            return { error: "The astronaut must belong to your mission" };
          }
          targetUserId = target.user.id;
        }
      }
      const performedAt = body.performedAt ? new Date(body.performedAt) : new Date();
      if (Number.isNaN(performedAt.getTime())) {
        set.status = 400;
        return { error: "performedAt must be an ISO 8601 date" };
      }
      const outcome = await medicalRecordService.addObservation(targetUserId, authorLabel(user), {
        clientId: body.clientId,
        title: body.title,
        performedAt,
        summary: body.summary,
        sourceLabel: body.sourceLabel,
      });
      if ("error" in outcome) {
        set.status = 400;
        return outcome;
      }
      set.status = outcome.duplicate ? 200 : 201;
      return outcome;
    },
    {
      body: t.Object({
        astronautId: t.Optional(t.String({ minLength: 1 })),
        title: t.String({ minLength: 1, maxLength: 200 }),
        summary: t.String({ minLength: 1, maxLength: 2000 }),
        performedAt: t.Optional(t.String({ minLength: 1 })),
        sourceLabel: t.Optional(t.String({ maxLength: 120 })),
        clientId: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
      }),
      detail: {
        tags: ["ASTRA"],
        summary: "Add a follow-up observation",
        description:
          "\"Followed by the medical team\": records a follow-up observation (type `observation`, no document) in a medical record. For another astronaut (`astronautId`), only a mission doctor may write (403 otherwise); the author stays the signed-in astronaut. `clientId` makes retries idempotent.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .get(
    "/:recordId",
    async ({ headers, params, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const record = await medicalRecordService.get(user.getUuid(), params.recordId);
      if (!record) {
        set.status = 404;
        return notFound(params.recordId);
      }
      return { record };
    },
    {
      detail: {
        tags: ["ASTRA"],
        summary: "Get a medical record",
        description:
          "Metadata, `results[]` with the lab range and the lab's own flag (no interpretation), and `notes[]`.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .get(
    "/:recordId/document",
    async ({ headers, params, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const documents = await medicalRecordService.documents(user.getUuid(), params.recordId);
      if (documents === undefined) {
        set.status = 404;
        return notFound(params.recordId);
      }
      if (documents === null) {
        set.status = 404;
        return { error: "No document is stored for this record" };
      }
      return documents;
    },
    {
      detail: {
        tags: ["ASTRA"],
        summary: "Get pre-signed document URLs",
        description:
          "Short-lived (5 min) pre-signed URLs of the record's stored files; `url` is the first document (\"Open the PDF\").",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .post(
    "/:recordId/notes",
    async ({ headers, params, body, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const result = await medicalRecordService.addNote(
        user.getUuid(),
        authorLabel(user),
        params.recordId,
        body.text.trim(),
        body.clientId,
      );
      if (!result) {
        set.status = 404;
        return notFound(params.recordId);
      }
      set.status = result.duplicate ? 200 : 201;
      return result;
    },
    {
      body: t.Object({
        text: t.String({ minLength: 1, maxLength: 2000 }),
        clientId: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
      }),
      detail: {
        tags: ["ASTRA"],
        summary: "Add a note to a medical record",
        description: "\"Add a note\". `clientId` makes outbox retries idempotent.",
        security: [{ bearerAuth: [] }],
      },
    },
  )
  .post(
    "/:recordId/read",
    async ({ headers, params, set }) => {
      const user = await authenticatedUser(headers.authorization);
      if (!user) {
        set.status = 401;
        return authError;
      }
      const record = await medicalRecordService.markRead(user.getUuid(), params.recordId);
      if (!record) {
        set.status = 404;
        return notFound(params.recordId);
      }
      return { record };
    },
    {
      detail: {
        tags: ["ASTRA"],
        summary: "Mark a medical record as read",
        description: "Moves the record from \"New\" to \"Read\".",
        security: [{ bearerAuth: [] }],
      },
    },
  );
