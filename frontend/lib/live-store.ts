/**
 * Live data (docs/Data_API_Interface.md §4) without re-rendering the route.
 *
 * The server renders each screen with request-time data; this store then receives the
 * mission server's WebSocket events (`/events`) and keeps the newest value of each thing a
 * screen shows. Client leaves (`useLive*` hooks) merge the server props with the store, so
 * only the cards concerned re-render and nothing the user is doing (a dialog, a field being
 * typed, the dashboard in edit mode) is touched. There is no `router.refresh()` here.
 *
 * Events carry the data (backend/src/services/realtime.ts):
 *   measurement.created  { astronautId, measurement }   → latest value per metric + recent list
 *   alert.created|updated { astronautId, alert }        → alerts by id (resolvedAt = gone)
 *   request.updated      { astronautId, request }       → data requests by id
 *   environment.reading  { missionId, reading }         → newest reading per module + metric
 *
 * One socket per page: `useLiveConnection` opens one per mounted caller, so mount it once
 * (the signed-in sidebar, the crew screen). Reconnects with backoff up to 1 min.
 * Every failure is swallowed: without the socket the screens stay on request-time data.
 */
import { useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from "react";
import { getOutbox } from "./outbox";
import { toAlert, toEnvironmentReadings, toMeasurement, toRequest } from "./server/mappers";
import type { Alert, DataRequest, EnvironmentReading, LatestValue, Measurement, MetricKey } from "./types";

export const WS_URL = process.env.NEXT_PUBLIC_ASTRA_WS_URL || "ws://localhost:3001/events";

/**
 * Absolute socket URL. A path (e.g. "/events", when a gateway serves the app and the
 * mission server on one origin) resolves against the page: ws: for http, wss: for https.
 */
export function resolveWsUrl(url: string, page: { protocol: string; host: string }): string {
  if (!url.startsWith("/")) return url;
  return `${page.protocol === "https:" ? "wss:" : "ws:"}//${page.host}${url}`;
}

const MAX_RECONNECT_MS = 60_000;
/** Measurements kept for the "Latest readings" lists. */
const RECENT_LIMIT = 50;

/** An alert as the store keeps it: `resolvedAt` set = no longer active. */
export type LiveAlert = Alert & { resolvedAt: string | null };

export type LiveState = {
  /** Socket open and subscribed. */
  connected: boolean;
  /** Newest measurement per metric of the subscribed astronaut. */
  latest: ReadonlyMap<MetricKey, Measurement>;
  /** Measurements received on this page, newest first. */
  recent: readonly Measurement[];
  alerts: ReadonlyMap<string, LiveAlert>;
  requests: ReadonlyMap<string, DataRequest>;
  /** Requests completed by a write made on this device (id → completedAt), before the server says so. */
  completedRequests: ReadonlyMap<string, string>;
  /** Newest environment reading, keyed `module|metric` (module = its label, as the mappers give it). */
  environment: ReadonlyMap<string, EnvironmentReading>;
};

export type LiveSubscription = { missionId?: string | null; astronautId?: string | null };

type Message = { type?: unknown } & Record<string, unknown>;

const EMPTY: LiveState = {
  connected: false,
  latest: new Map(),
  recent: [],
  alerts: new Map(),
  requests: new Map(),
  completedRequests: new Map(),
  environment: new Map(),
};

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);
const envKey = (r: Pick<EnvironmentReading, "module" | "metric">) => `${r.module}|${r.metric}`;
/** Same reading, whatever its id (an optimistic entry vs the server's echo). */
const sameReading = (a: Measurement, b: Measurement) =>
  a.id === b.id || (a.metric === b.metric && a.measuredAt === b.measuredAt && a.value === b.value);

/* ------------------------------------------------------------------------------------------ */
/* Store                                                                                       */
/* ------------------------------------------------------------------------------------------ */

export class LiveStore {
  private state: LiveState = EMPTY;
  private readonly listeners = new Set<() => void>();
  /** Astronaut code the socket is subscribed to (filters personal events). */
  private astronautId: string | null = null;

  getState = (): LiveState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<LiveState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  setConnected(connected: boolean) {
    if (this.state.connected !== connected) this.set({ connected });
  }

  /** New subscriber: personal data of the previous one must not leak into its screens. */
  setAstronaut(astronautId: string | null) {
    if (astronautId === this.astronautId) return;
    this.astronautId = astronautId;
    this.state = { ...EMPTY, connected: this.state.connected };
    for (const l of this.listeners) l();
  }

  private mine(astronautId: string | undefined | null) {
    return !this.astronautId || !astronautId || astronautId === this.astronautId;
  }

  /** A measurement from the socket, or written on this device (optimistic). */
  applyMeasurement(m: Measurement) {
    if (!this.mine(m.astronautId)) return;
    const { latest, recent } = this.state;
    const current = latest.get(m.metric);
    const patch: Partial<LiveState> = {};
    if (!current || time(m.measuredAt) >= time(current.measuredAt)) {
      const next = new Map(latest);
      next.set(m.metric, m);
      patch.latest = next;
    }
    const others = recent.filter((r) => !sameReading(r, m));
    patch.recent = [m, ...others].sort((a, b) => time(b.measuredAt) - time(a.measuredAt)).slice(0, RECENT_LIMIT);
    this.set(patch);
  }

  applyAlert(alert: LiveAlert) {
    const next = new Map(this.state.alerts);
    next.set(alert.id, alert);
    this.set({ alerts: next });
  }

  applyRequest(request: DataRequest) {
    const next = new Map(this.state.requests);
    next.set(request.id, request);
    this.set({ requests: next });
  }

  /** Optimistic: a write sent or queued on this device completes `requestId` (works offline). */
  completeRequest(requestId: string, at: string) {
    if (this.state.completedRequests.has(requestId)) return;
    const next = new Map(this.state.completedRequests);
    next.set(requestId, at);
    this.set({ completedRequests: next });
  }

  applyEnvironment(reading: EnvironmentReading) {
    const key = envKey(reading);
    const current = this.state.environment.get(key);
    if (current && time(current.at) > time(reading.at)) return;
    const next = new Map(this.state.environment);
    next.set(key, reading);
    this.set({ environment: next });
  }

  /** Routes one parsed WebSocket message; unknown types are ignored. */
  handle(message: Message) {
    const top = typeof message.astronautId === "string" ? message.astronautId : null;
    switch (message.type) {
      case "measurement.created": {
        if (!this.mine(top)) return;
        const m = toMeasurement(message.measurement);
        if (m) this.applyMeasurement(top && !m.astronautId ? { ...m, astronautId: top } : m);
        return;
      }
      case "alert.created":
      case "alert.updated": {
        const alert = toAlert(message.alert);
        if (!alert) return;
        const raw = message.alert as Record<string, unknown>;
        const resolvedAt = typeof raw.resolvedAt === "string" ? raw.resolvedAt : null;
        this.applyAlert({ ...alert, resolvedAt });
        return;
      }
      case "request.updated": {
        if (!this.mine(top)) return;
        const request = toRequest(message.request);
        if (request) this.applyRequest(request);
        return;
      }
      case "environment.reading": {
        const [reading] = toEnvironmentReadings({ readings: [message.reading] });
        if (reading) this.applyEnvironment(reading);
        return;
      }
    }
  }
}

/** The page-wide store (one per browser tab). */
export const liveStore = new LiveStore();

/* ------------------------------------------------------------------------------------------ */
/* Connection                                                                                  */
/* ------------------------------------------------------------------------------------------ */

type ConnectionOptions = {
  url?: string;
  /** Called after a reconnection that followed a long outage (data may have been missed). */
  onResync?: () => void;
  /** Outage after which a reconnection triggers `onResync`. */
  resyncAfterMs?: number;
};

/**
 * Opens the socket and feeds `store`. Returns the disconnect function. Exported for tests;
 * screens use `useLiveConnection`.
 */
export function connectLive(
  store: LiveStore,
  subscription: LiveSubscription,
  { url = WS_URL, onResync, resyncAfterMs = 30_000 }: ConnectionOptions = {},
): () => void {
  if (typeof window === "undefined" || typeof WebSocket === "undefined") return () => {};

  let socket: WebSocket | null = null;
  let stopped = false;
  let attempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let everOpened = false;
  let lostAt: number | null = null;

  store.setAstronaut(subscription.astronautId ?? null);

  const scheduleReconnect = () => {
    if (stopped) return;
    const delay = Math.min(MAX_RECONNECT_MS, 1_000 * 2 ** attempt) + Math.random() * 500;
    attempt += 1;
    reconnectTimer = setTimeout(connect, delay);
  };

  function connect() {
    if (stopped) return;
    try {
      socket = new WebSocket(resolveWsUrl(url, window.location));
    } catch {
      scheduleReconnect();
      return;
    }
    socket.onopen = () => {
      attempt = 0;
      try {
        socket?.send(
          JSON.stringify({
            type: "subscribe",
            missionId: subscription.missionId ?? null,
            astronautId: subscription.astronautId ?? null,
          }),
        );
      } catch {
        /* ignore */
      }
      store.setConnected(true);
      if (everOpened && lostAt !== null && Date.now() - lostAt >= resyncAfterMs) onResync?.();
      everOpened = true;
      lostAt = null;
      // The mission server is reachable again: replay what waits in the outbox.
      const outbox = getOutbox();
      if (outbox.pendingEntries().length) void outbox.flush();
    };
    socket.onmessage = (event) => {
      let message: Message;
      try {
        message = JSON.parse(typeof event.data === "string" ? event.data : "") as Message;
      } catch {
        return;
      }
      if (message && typeof message === "object") store.handle(message);
    };
    socket.onerror = () => {
      /* a close event follows */
    };
    socket.onclose = () => {
      socket = null;
      store.setConnected(false);
      lostAt ??= Date.now();
      scheduleReconnect();
    };
  }

  connect();

  return () => {
    stopped = true;
    clearTimeout(reconnectTimer);
    store.setConnected(false);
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
}

/**
 * Keeps the page's socket open while the component is mounted (mount it once per layout:
 * the signed-in sidebar, the crew screen). `onResync` runs after a long outage.
 */
export function useLiveConnection({
  missionId = null,
  astronautId = null,
  enabled = true,
  onResync,
}: LiveSubscription & { enabled?: boolean; onResync?: () => void }) {
  // Latest callback without re-opening the socket.
  const resync = useEffectEvent(() => onResync?.());
  useEffect(() => {
    if (!enabled) return;
    return connectLive(liveStore, { missionId, astronautId }, { onResync: () => resync() });
  }, [enabled, missionId, astronautId]);
}

/* ------------------------------------------------------------------------------------------ */
/* Merging helpers (pure, tested)                                                              */
/* ------------------------------------------------------------------------------------------ */

/** Server value, unless the store holds a newer measurement of that metric. */
export function mergeLatest(initial: LatestValue | undefined, live: Measurement | undefined): LatestValue | undefined {
  if (!live) return initial;
  if (initial && time(initial.measuredAt) >= time(live.measuredAt)) return initial;
  const reference = initial?.reference;
  const position =
    reference && live.value != null && live.quality === "valid"
      ? live.value < reference.low
        ? "below"
        : live.value > reference.high
          ? "above"
          : "within"
      : undefined;
  // A fresh measurement fulfils the one that was due (nextExpectedAt is dropped).
  return { ...live, reference, position };
}

const severityRank: Record<Alert["severity"], number> = { critical: 0, caution: 1 };

/** Critical first, then most recent first (the server's `sort=severity`). */
export function sortAlerts<T extends Alert>(alerts: T[]): T[] {
  return [...alerts].sort(
    (a, b) => severityRank[a.severity] - severityRank[b.severity] || time(b.raisedAt) - time(a.raisedAt),
  );
}

/**
 * Active alerts = server list, updated by the store: resolved ones leave, new ones that pass
 * `accept` join (e.g. only this astronaut's). The store outlives navigations, so its copy may
 * be older than the props: acknowledgement / escalation never go back, and an alert missing
 * from the props joins only if raised after the server rendered them (`renderedAt`, the
 * server's `clockNow()`) — otherwise it was resolved in between.
 */
export function mergeAlerts(
  initial: Alert[],
  live: ReadonlyMap<string, LiveAlert>,
  accept: (alert: Alert) => boolean = () => true,
  renderedAt?: string,
): Alert[] {
  if (live.size === 0) return initial;
  const byId = new Map(initial.map((a) => [a.id, a]));
  for (const [id, alert] of live) {
    if (alert.resolvedAt) {
      byId.delete(id);
      continue;
    }
    const server = byId.get(id);
    if (!server && (!accept(alert) || (renderedAt && time(alert.raisedAt) < time(renderedAt)))) continue;
    const active: Alert & { resolvedAt?: string | null } = {
      ...alert,
      acknowledgedAt: alert.acknowledgedAt ?? server?.acknowledgedAt ?? null,
      acknowledgedBy: alert.acknowledgedBy ?? server?.acknowledgedBy ?? null,
      escalatedAt: alert.escalatedAt ?? server?.escalatedAt ?? null,
    };
    delete active.resolvedAt;
    byId.set(id, active);
  }
  return sortAlerts([...byId.values()]);
}

/** A request's states only move forward: pending → overdue → completed / skipped. */
const requestRank: Record<DataRequest["status"], number> = { pending: 0, overdue: 1, completed: 2, skipped: 2 };

/**
 * Data requests = server list with the store's states when not older (the store outlives
 * navigations); new requests join. Requests completed locally (`completed`) show as completed
 * until the server confirms. Due first.
 */
export function mergeRequests(
  initial: DataRequest[],
  live: ReadonlyMap<string, DataRequest>,
  completed: ReadonlyMap<string, string> = new Map(),
): DataRequest[] {
  if (live.size === 0 && completed.size === 0) return initial;
  const byId = new Map(initial.map((r) => [r.id, r]));
  for (const [id, request] of live) {
    const server = byId.get(id);
    if (!server || requestRank[request.status] >= requestRank[server.status]) byId.set(id, request);
  }
  for (const [id, at] of completed) {
    const r = byId.get(id);
    if (r && (r.status === "pending" || r.status === "overdue")) byId.set(id, { ...r, status: "completed", completedAt: at });
  }
  return [...byId.values()].sort((a, b) => time(a.dueAt) - time(b.dueAt));
}

/** Environment readings with the store's newer values (same module + metric); the 24 h mean stays. */
export function mergeEnvironment(
  initial: EnvironmentReading[],
  live: ReadonlyMap<string, EnvironmentReading>,
): EnvironmentReading[] {
  if (live.size === 0) return initial;
  return initial.map((r) => {
    const fresh = live.get(envKey(r));
    return fresh && time(fresh.at) > time(r.at) ? { ...fresh, avg24h: r.avg24h } : r;
  });
}

/**
 * Server list of recent measurements with those received since (only those `accept` keeps,
 * e.g. the metrics the list shows), newest first.
 */
export function mergeRecent(
  initial: Measurement[],
  live: readonly Measurement[],
  limit = initial.length || 5,
  accept: (m: Measurement) => boolean = () => true,
): Measurement[] {
  const fresh = live.filter((m) => accept(m) && !initial.some((i) => sameReading(i, m)));
  if (fresh.length === 0) return initial;
  return [...fresh, ...initial].sort((a, b) => time(b.measuredAt) - time(a.measuredAt)).slice(0, limit);
}

/* ------------------------------------------------------------------------------------------ */
/* Hooks                                                                                       */
/* ------------------------------------------------------------------------------------------ */

function useLive<T>(select: (state: LiveState) => T): T {
  return useSyncExternalStore(
    liveStore.subscribe,
    () => select(liveStore.getState()),
    () => select(EMPTY),
  );
}

/**
 * "Now" for relative times ("2 min ago") in client leaves. On the client, `clockNow()` is
 * the fixed demo instant, so pass the server's `clockNow()` as `serverNow`: it is used for
 * hydration, then the real clock takes over (every `everyMs`) when the server rendered with
 * the live clock (within 10 min of this browser's). A demo render keeps its fixed instant.
 */
export function useNow(serverNow: string, everyMs = 30_000): string {
  const [real, setReal] = useState<string | null>(null);
  useEffect(() => {
    if (Math.abs(Date.now() - time(serverNow)) > 10 * 60_000) return;
    const tick = () => setReal(new Date().toISOString());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [serverNow, everyMs]);
  return real ?? serverNow;
}

/** True while the socket is open (e.g. a "live" hint). */
export const useLiveConnected = () => useLive((s) => s.connected);

/** Latest value of one metric: the server's, or a newer one received since. */
export function useLiveLatest(metric: MetricKey, initial: LatestValue | undefined): LatestValue | undefined {
  const live = useLive((s) => s.latest.get(metric));
  return useMemo(() => mergeLatest(initial, live), [initial, live]);
}

/**
 * Active alerts (server list + live changes). `accept` decides which new alerts join;
 * `renderedAt` = the server's `clockNow()` for the props (see `mergeAlerts`).
 */
export function useLiveAlerts(initial: Alert[], accept?: (alert: Alert) => boolean, renderedAt?: string): Alert[] {
  const live = useLive((s) => s.alerts);
  // `accept` is usually an inline closure: depend on the data only.
  return useMemo(() => mergeAlerts(initial, live, accept, renderedAt), [initial, live, renderedAt]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useLiveRequests(initial: DataRequest[]): DataRequest[] {
  const live = useLive((s) => s.requests);
  const completed = useLive((s) => s.completedRequests);
  return useMemo(() => mergeRequests(initial, live, completed), [initial, live, completed]);
}

export function useLiveEnvironment(initial: EnvironmentReading[]): EnvironmentReading[] {
  const live = useLive((s) => s.environment);
  return useMemo(() => mergeEnvironment(initial, live), [initial, live]);
}

/** `accept` filters the live measurements (usually an inline closure: depend on the data only). */
export function useLiveRecent(initial: Measurement[], limit?: number, accept?: (m: Measurement) => boolean): Measurement[] {
  const live = useLive((s) => s.recent);
  return useMemo(() => mergeRecent(initial, live, limit, accept), [initial, live, limit]); // eslint-disable-line react-hooks/exhaustive-deps
}
