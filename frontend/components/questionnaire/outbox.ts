import { queueWrite, type EnqueueResult } from "@/lib/outbox";
import type { QuestionnaireResponse, WellbeingKey } from "@/lib/types";

/**
 * Local-first writes for the daily questionnaire, through the offline outbox (lib/outbox):
 * stored on the device first, replayed with the same clientId until the server acknowledges.
 */

/** POST /me/questionnaires { clientId, requestId, answeredAt, answers, note? } via the outbox. */
export async function saveQuestionnaire(input: {
  requestId: string | null;
  dueAt: string;
  answeredAt: string;
  answers: Partial<Record<WellbeingKey, number>>;
  note?: string;
}): Promise<QuestionnaireResponse & { write: EnqueueResult }> {
  const write = await queueWrite("questionnaire", {
    requestId: input.requestId ?? undefined,
    answeredAt: input.answeredAt,
    answers: input.answers,
    note: input.note,
  });
  const synced = write.status === "sent";
  return {
    id: write.clientId,
    ...input,
    syncedAt: synced ? new Date().toISOString() : null,
    status: synced ? "completed" : "pending_sync",
    write,
  };
}

/** POST /me/requests/:requestId/skip (request → "skipped") via the outbox. */
export async function skipRequest(
  requestId: string,
): Promise<{ requestId: string; status: "skipped"; write: EnqueueResult }> {
  const write = await queueWrite("request.skip", { requestId }, { coalesceKey: `request.skip:${requestId}` });
  return { requestId, status: "skipped", write };
}
