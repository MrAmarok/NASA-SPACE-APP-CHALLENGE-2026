/**
 * Live updates (docs/Interface_Donnees_API.md §4): a WebSocket to the mission server's
 * `/events`, subscribed to the mission / astronaut. Relevant events re-render the current
 * route's Server Components (`router.refresh()`), debounced and rate-limited, and paused
 * while the tab is hidden. Every failure is swallowed: without the socket the app simply
 * stays on request-time data (reconnects with backoff, up to 1 min).
 *
 * The browser connects directly (WebSockets are not subject to CORS; the stream carries no
 * token). URL: NEXT_PUBLIC_ASTRA_WS_URL, default ws://localhost:3000/events.
 */
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent } from "react";
import { getOutbox } from "./outbox";

export const WS_URL = process.env.NEXT_PUBLIC_ASTRA_WS_URL || "ws://localhost:3000/events";

/** Server events that change what the screens show. */
export const REFRESH_EVENTS = ["measurement.created", "alert.created", "alert.updated", "request.updated"] as const;

const MAX_RECONNECT_MS = 60_000;

export type RealtimeOptions = {
  missionId?: string | null;
  astronautId?: string | null;
  /** Event types that trigger a refresh (default REFRESH_EVENTS; any `alert.*` too). */
  events?: readonly string[];
  /** Quiet time before refreshing after the last event. */
  debounceMs?: number;
  /** Minimum time between two refreshes. */
  minIntervalMs?: number;
  enabled?: boolean;
  url?: string;
  /** Called with every parsed message (optional). */
  onMessage?: (message: { type?: string } & Record<string, unknown>) => void;
};

/** True when a message of this type should refresh the screen. */
export function shouldRefresh(type: unknown, events: readonly string[] = REFRESH_EVENTS): boolean {
  if (typeof type !== "string") return false;
  return events.includes(type) || (type.startsWith("alert.") && events.some((e) => e.startsWith("alert.")));
}

export function useRealtimeRefresh({
  missionId = null,
  astronautId = null,
  events = REFRESH_EVENTS,
  debounceMs = 1_500,
  minIntervalMs = 5_000,
  enabled = true,
  url = WS_URL,
  onMessage,
}: RealtimeOptions = {}) {
  const router = useRouter();
  const refresh = useEffectEvent(() => router.refresh());
  const handle = useEffectEvent((message: { type?: string } & Record<string, unknown>) => onMessage?.(message));
  const matches = useEffectEvent((type: unknown) => shouldRefresh(type, events));

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof WebSocket === "undefined") return;

    let socket: WebSocket | null = null;
    let stopped = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let lastRefresh = 0;
    let dirty = false;

    const runRefresh = () => {
      refreshTimer = undefined;
      if (document.visibilityState === "hidden") {
        dirty = true;
        return;
      }
      dirty = false;
      lastRefresh = Date.now();
      refresh();
    };

    const scheduleRefresh = () => {
      clearTimeout(refreshTimer);
      const wait = Math.max(debounceMs, lastRefresh + minIntervalMs - Date.now());
      refreshTimer = setTimeout(runRefresh, wait);
    };

    const scheduleReconnect = () => {
      if (stopped) return;
      const delay = Math.min(MAX_RECONNECT_MS, 1_000 * 2 ** attempt) + Math.random() * 500;
      attempt += 1;
      reconnectTimer = setTimeout(connect, delay);
    };

    function connect() {
      if (stopped) return;
      try {
        socket = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }
      socket.onopen = () => {
        attempt = 0;
        try {
          socket?.send(JSON.stringify({ type: "subscribe", missionId, astronautId }));
        } catch {
          /* ignore */
        }
        // The mission server is reachable again: replay what waits in the outbox.
        const outbox = getOutbox();
        if (outbox.pendingEntries().length) void outbox.flush();
      };
      socket.onmessage = (event) => {
        let message: { type?: string } & Record<string, unknown>;
        try {
          message = JSON.parse(typeof event.data === "string" ? event.data : "") as typeof message;
        } catch {
          return;
        }
        handle(message);
        if (matches(message.type)) scheduleRefresh();
      };
      socket.onerror = () => {
        /* a close event follows */
      };
      socket.onclose = () => {
        socket = null;
        scheduleReconnect();
      };
    }

    const onVisible = () => {
      if (document.visibilityState === "visible" && dirty) scheduleRefresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    connect();

    return () => {
      stopped = true;
      clearTimeout(reconnectTimer);
      clearTimeout(refreshTimer);
      document.removeEventListener("visibilitychange", onVisible);
      if (socket) {
        socket.onclose = null;
        socket.onmessage = null;
        try {
          socket.close();
        } catch {
          /* ignore */
        }
      }
    };
  }, [enabled, url, missionId, astronautId, debounceMs, minIntervalMs]);
}
