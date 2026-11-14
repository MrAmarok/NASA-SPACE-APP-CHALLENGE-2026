export type EventSocket = {
  send(data: string): void;
};

/** Client filter sent with `{ "type": "subscribe", missionId?, astronautId? }`. */
export type Subscription = {
  missionId?: string;
  /** Astronaut code ("AX-01") or user id. */
  astronautId?: string;
};

/** Who an event is about. Astronaut ids may hold both the code and the user id. */
export type EventScope = {
  missionId?: string | null;
  astronautIds?: (string | null | undefined)[];
};

const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * Scope of an event published without an explicit one: domain events carry
 * `missionId` / `astronautId` at the top level, telemetry events nest them.
 */
export const scopeOfEvent = (event: Record<string, unknown>): EventScope => {
  const nested = [
    "telemetry",
    "observation",
    "measurement",
    "reading",
    "device",
    "alert",
    "request",
  ].map((key) => record(event[key]));
  return {
    missionId:
      text(event.missionId) ?? nested.map((item) => text(item.missionId)).find(Boolean),
    astronautIds: [
      text(event.astronautId),
      ...nested.flatMap((item) => [
        text(item.astronautId),
        text(item.userId),
        text(item.assignedAstronautId),
      ]),
    ].filter(Boolean),
  };
};

/**
 * Delivery rule:
 * - no subscription (or an empty one): every event;
 * - `missionId`: drops events of another mission;
 * - `astronautId`: drops events about another astronaut; mission-wide events
 *   (environment, mission devices) still pass;
 * - events with neither mission nor astronaut only reach unfiltered sockets.
 */
export const matchesSubscription = (
  subscription: Subscription | null | undefined,
  scope: EventScope,
): boolean => {
  if (!subscription || (!subscription.missionId && !subscription.astronautId)) return true;
  const astronauts = (scope.astronautIds ?? []).filter((id): id is string => !!id);
  if (!scope.missionId && !astronauts.length) return false;
  if (subscription.missionId && scope.missionId && scope.missionId !== subscription.missionId) {
    return false;
  }
  if (
    subscription.astronautId &&
    astronauts.length &&
    !astronauts.includes(subscription.astronautId)
  ) {
    return false;
  }
  return true;
};

export class TelemetryHub {
  private readonly sockets = new Map<EventSocket, Subscription | null>();

  public subscribe(socket: EventSocket, subscription: Subscription | null = null): () => void {
    this.sockets.set(socket, subscription);
    return () => this.sockets.delete(socket);
  }

  /** Replaces the filter of a connected socket (`null` = everything). */
  public setSubscription(socket: EventSocket, subscription: Subscription | null): void {
    if (this.sockets.has(socket)) this.sockets.set(socket, subscription);
  }

  public subscriptionOf(socket: EventSocket): Subscription | null | undefined {
    return this.sockets.get(socket);
  }

  /**
   * Sends `event` to the sockets whose subscription matches `scope`
   * (inferred from the event body when omitted). Returns the delivery count.
   */
  public broadcast(event: Record<string, unknown>, scope?: EventScope): number {
    const target = scope ?? scopeOfEvent(event);
    const payload = JSON.stringify(event);
    let delivered = 0;
    for (const [socket, subscription] of this.sockets) {
      if (!matchesSubscription(subscription, target)) continue;
      try {
        socket.send(payload);
        delivered += 1;
      } catch {
        this.sockets.delete(socket);
      }
    }
    return delivered;
  }

  /** `{ type, ...payload }` to the matching sockets. */
  public publish(type: string, payload: Record<string, unknown>, scope?: EventScope): number {
    return this.broadcast({ type, ...payload }, scope);
  }
}

export const telemetryHub = new TelemetryHub();
