import type { QuestionnaireResponse, WellbeingKey } from "@/lib/types";

/**
 * Local-first writes for the daily questionnaire. Both calls only build the record the
 * client outbox would store; nothing is persisted or sent yet.
 */

/**
 * TODO(api): push to the outbox (Dexie) and replay as POST /me/questionnaires
 * { clientId, requestId, answeredAt, answers, note? } when the station is back online.
 */
export async function saveQuestionnaire(input: {
  requestId: string | null;
  dueAt: string;
  answeredAt: string;
  answers: Partial<Record<WellbeingKey, number>>;
  note?: string;
}): Promise<QuestionnaireResponse> {
  const clientId =
    typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `q-${input.answeredAt}`;
  return { id: clientId, syncedAt: null, status: "pending_sync", ...input };
}

/** TODO(api): push to the outbox and replay as POST /me/requests/:requestId/skip (request → "skipped"). */
export async function skipRequest(requestId: string): Promise<{ requestId: string; status: "skipped" }> {
  return { requestId, status: "skipped" };
}
