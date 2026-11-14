import { Elysia } from "elysia";
import { EventSocket, telemetryHub } from "../services/telemetry-hub";

const unsubscribers = new WeakMap<EventSocket & object, () => void>();

export const eventRoutes = new Elysia();

export const eventSocketHandlers = {
  open(ws: EventSocket & object) {
    ws.send(JSON.stringify({ type: "ready" }));
    unsubscribers.set(ws, telemetryHub.subscribe(ws));
  },
  close(ws: EventSocket & object) {
    unsubscribers.get(ws)?.();
    unsubscribers.delete(ws);
  },
};

export const isEventsRequest = (request: Request) =>
  new URL(request.url).pathname === "/events";
