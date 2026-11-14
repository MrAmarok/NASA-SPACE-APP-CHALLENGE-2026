import { Elysia } from "elysia";
import { EventSocket, Subscription, telemetryHub } from "../services/telemetry-hub";

const unsubscribers = new WeakMap<EventSocket & object, () => void>();

export const eventRoutes = new Elysia();

type ClientMessage = { type: "subscribe"; subscription: Subscription | null };

const optionalId = (value: unknown, field: string) => {
  if (value === undefined || value === null || value === "") return { value: undefined };
  if (typeof value !== "string" || value.length > 255) {
    return { error: `${field} must be a string of at most 255 characters` };
  }
  return { value };
};

/** Parses a client → server WebSocket message. */
export const parseClientMessage = (
  raw: string | Buffer | ArrayBuffer | Uint8Array,
): { message: ClientMessage } | { error: string } => {
  let data: unknown;
  try {
    data = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
  } catch {
    return { error: "Messages must be JSON" };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { error: "Messages must be JSON objects" };
  }
  const body = data as Record<string, unknown>;
  if (body.type !== "subscribe") {
    return { error: `Unsupported message type: ${String(body.type)}` };
  }
  const missionId = optionalId(body.missionId, "missionId");
  if ("error" in missionId) return { error: missionId.error! };
  const astronautId = optionalId(body.astronautId, "astronautId");
  if ("error" in astronautId) return { error: astronautId.error! };
  return {
    message: {
      type: "subscribe",
      subscription:
        missionId.value || astronautId.value
          ? {
              ...(missionId.value ? { missionId: missionId.value } : {}),
              ...(astronautId.value ? { astronautId: astronautId.value } : {}),
            }
          : null,
    },
  };
};

export const eventSocketHandlers = {
  open(ws: EventSocket & object) {
    ws.send(JSON.stringify({ type: "ready" }));
    unsubscribers.set(ws, telemetryHub.subscribe(ws));
  },
  message(ws: EventSocket & object, raw: string | Buffer) {
    const parsed = parseClientMessage(raw);
    if ("error" in parsed) {
      ws.send(JSON.stringify({ type: "error", error: parsed.error }));
      return;
    }
    telemetryHub.setSubscription(ws, parsed.message.subscription);
    ws.send(
      JSON.stringify({
        type: "subscribed",
        missionId: parsed.message.subscription?.missionId ?? null,
        astronautId: parsed.message.subscription?.astronautId ?? null,
      }),
    );
  },
  close(ws: EventSocket & object) {
    unsubscribers.get(ws)?.();
    unsubscribers.delete(ws);
  },
};

export const isEventsRequest = (request: Request) =>
  new URL(request.url).pathname === "/events";
