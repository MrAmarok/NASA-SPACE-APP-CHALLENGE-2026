import { telemetryHub } from "./telemetry-hub";

/**
 * Real-time notifications for the persisted domains (docs §4):
 * `alert.updated` and `request.updated`. `missionId` / `astronautId` are kept
 * at the top level so the WebSocket layer can scope delivery to subscribers.
 */
export type DomainEvent =
  | {
      type: "alert.created" | "alert.updated";
      missionId: string | null;
      astronautId: string;
      alert: unknown;
    }
  | {
      type: "request.updated";
      astronautId: string;
      request: unknown;
    };

export const publishDomainEvent = (event: DomainEvent): void => {
  try {
    telemetryHub.broadcast(event);
  } catch {
    // Real-time delivery is best effort; REST stays the source of truth.
  }
};
