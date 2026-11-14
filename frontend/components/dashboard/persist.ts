/**
 * Dashboard layout persistence: localStorage is the offline cache (read first, instant), the
 * backend dashboard (PUT /dashboards/:id, §6) is the source of truth, written through the
 * outbox. Shared by the dashboard editor and the settings screen (S/M/L sizes, visibility).
 */
import {
  fromApiLayout,
  toApiLayout,
  type ApiDashboard,
  type ApiWidget,
} from "@/lib/client-api";
import {
  DASHBOARD_NAME,
  DASHBOARD_SYNCED_EVENT,
  findDashboard,
  getOutbox,
  queueWrite,
  type DashboardSyncedDetail,
  type EnqueueResult,
} from "@/lib/outbox";
import type { DashboardWidget, WidgetCatalogItem, WidgetId } from "@/lib/types";
import { GRID_COLUMNS, parseStoredLayout, storageKey, toStored, type LayoutItem, type StoredDashboard } from "./layout";

/** Same-tab notification for the localStorage cache (the `storage` event only fires in other tabs). */
export const LAYOUT_EVENT = "astra:dashboard-layout";
/** Last astronaut whose dashboard was opened on this device (settings screen fallback). */
const CURRENT_KEY = "astra.dashboard.current";

export type RemoteRef = { id: string; version?: number };

/** Cached layout + which server dashboard / version it corresponds to. */
export type CachedDashboard = StoredDashboard & { remote?: RemoteRef; synced?: boolean };

export function readCache(astronautId: string): CachedDashboard | null {
  try {
    const raw = window.localStorage.getItem(storageKey(astronautId));
    if (!raw) return null;
    const data = JSON.parse(raw) as CachedDashboard | null;
    return data && Array.isArray(data.widgets) ? data : null;
  } catch {
    return null;
  }
}

/** Returns false when the browser refuses to store (private mode, quota…). */
export function writeCache(astronautId: string, value: CachedDashboard): boolean {
  try {
    window.localStorage.setItem(storageKey(astronautId), JSON.stringify(value));
    window.dispatchEvent(new Event(LAYOUT_EVENT));
    return true;
  } catch {
    return false;
  }
}

export function rememberCurrentAstronaut(astronautId: string) {
  try {
    window.localStorage.setItem(CURRENT_KEY, astronautId);
  } catch {
    /* ignore */
  }
}

export function currentAstronaut(): string | null {
  try {
    return window.localStorage.getItem(CURRENT_KEY);
  } catch {
    return null;
  }
}

/** Data query of each catalog widget (§6.2), stored alongside the layout. */
const WIDGET_QUERY: Record<WidgetId, Omit<ApiWidget, "id">> = {
  "heart-rate": { type: "metric", query: { metric: "heart_rate" } },
  spo2: { type: "metric", query: { metric: "spo2" } },
  "blood-pressure": { type: "metric", query: { metric: "blood_pressure" } },
  respiration: { type: "metric", query: { metric: "respiratory_rate" } },
  "hr-trend-7d": { type: "series", query: { metric: "heart_rate", period: "7d", bucket: "3h" } },
  sleep: { type: "sleep", query: { nights: 14 } },
  mood: { type: "questionnaire", query: { limit: 1 } },
  "forecast-sleep": { type: "forecast", query: { metric: "sleep_duration", horizon: 3 } },
  activity: { type: "exercise", query: { days: 1 } },
  hydration: { type: "hydration", query: { date: "today" } },
  habitat: { type: "environment", query: {} },
  radiation: { type: "radiation", query: {} },
  "pending-requests": { type: "requests", query: { date: "today" } },
};

export const apiWidgets = (catalog: WidgetCatalogItem[]): ApiWidget[] =>
  catalog.map((c) => ({ id: c.id, ...WIDGET_QUERY[c.id], display: { title: c.label } }));

/**
 * Saves a layout: the local cache is written synchronously (`cached`), then PUT /dashboards/:id
 * goes through the outbox (`done`; only the latest pending layout is kept). `remoteHint` is the
 * dashboard the server-side render found (id + version for conflict detection).
 */
export function saveDashboardLayout({
  astronautId,
  widgets,
  catalog,
  remoteHint,
}: {
  astronautId: string | null;
  widgets: LayoutItem[] | DashboardWidget[];
  catalog: WidgetCatalogItem[];
  remoteHint?: RemoteRef | null;
}): { cached: boolean; done: Promise<EnqueueResult> } {
  const updatedAt = new Date().toISOString();
  const stored = toStored(widgets, astronautId ?? "", updatedAt);
  const previous = astronautId ? readCache(astronautId) : null;
  const remote = previous?.remote ?? remoteHint ?? undefined;
  const cached = astronautId ? writeCache(astronautId, { ...stored, remote, synced: false }) : false;
  const done = queueWrite(
    "dashboard",
    {
      astronautId: astronautId ?? undefined,
      name: DASHBOARD_NAME,
      layout: toApiLayout(stored.widgets),
      widgets: apiWidgets(catalog),
      updatedAt,
      dashboardId: remote?.id,
      baseVersion: remote?.version,
    },
    { coalesceKey: "dashboard" },
  );
  return { cached, done };
}

/** Server layout → validated catalog widgets (unknown ids / bad geometry dropped). */
function validWidgets(dashboard: ApiDashboard, catalog: WidgetCatalogItem[]): DashboardWidget[] | null {
  return parseStoredLayout(JSON.stringify(fromApiLayout(dashboard.layout ?? [])), catalog);
}

/**
 * Refreshes the cache from the server dashboard, unless a local layout is still waiting to be
 * sent (it wins until pushed). A dashboard without any catalog widget keeps the local layout.
 */
export async function pullDashboard(astronautId: string, catalog: WidgetCatalogItem[]): Promise<void> {
  const outbox = getOutbox();
  await outbox.init();
  if (outbox.hasPending((e) => e.kind === "dashboard")) return;
  let dashboard: ApiDashboard | null;
  try {
    dashboard = await findDashboard();
  } catch {
    return; // offline / signed out: keep the cache
  }
  if (!dashboard || outbox.hasPending((e) => e.kind === "dashboard")) return;
  const remote = { id: dashboard.id, version: dashboard.version };
  const cache = readCache(astronautId);
  const widgets = validWidgets(dashboard, catalog);
  if (!widgets) {
    if (cache && (cache.remote?.id !== remote.id || cache.remote.version !== remote.version)) {
      writeCache(astronautId, { ...cache, remote });
    }
    return;
  }
  const same = cache?.remote?.version === remote.version && JSON.stringify(cache.widgets) === JSON.stringify(widgets);
  if (same) return;
  writeCache(astronautId, {
    astronautId,
    updatedAt: dashboard.updatedAt ?? new Date().toISOString(),
    widgets,
    remote,
    synced: true,
  });
}

/* Keep the cache's server reference current after each push (or adopt the server copy on a lost conflict). */
let listening = false;
export function listenDashboardSync(catalog: WidgetCatalogItem[]) {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener(DASHBOARD_SYNCED_EVENT, (event) => {
    const { astronautId, dashboard, kept } = (event as CustomEvent<DashboardSyncedDetail>).detail;
    if (!astronautId) return;
    const cache = readCache(astronautId);
    const remote = { id: dashboard.id, version: dashboard.version };
    const serverWidgets = kept === "server" ? validWidgets(dashboard, catalog) : null;
    if (serverWidgets) {
      writeCache(astronautId, {
        astronautId,
        updatedAt: dashboard.updatedAt ?? new Date().toISOString(),
        widgets: serverWidgets,
        remote,
        synced: true,
      });
    } else if (cache) {
      writeCache(astronautId, { ...cache, remote, synced: true });
    }
  });
}

/* ---- settings screen: S/M/L size + visibility applied to the saved layout ---- */

const overlaps = (a: DashboardWidget, b: DashboardWidget) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** First free slot (row by row) for a w×h widget among the visible ones. */
export function findSlot(placed: DashboardWidget[], w: number, h: number): { x: number; y: number } {
  const visible = placed.filter((p) => p.visible);
  for (let y = 0; y < 200; y += 1) {
    for (let x = 0; x + w <= GRID_COLUMNS; x += 1) {
      const probe = { id: "heart-rate", x, y, w, h, visible: true, period: "7d" } as DashboardWidget;
      if (!visible.some((p) => overlaps(p, probe))) return { x, y };
    }
  }
  return { x: 0, y: visible.reduce((m, p) => Math.max(m, p.y + p.h), 0) };
}

/**
 * Applies `{ visible, size }` per widget to a layout: resized widgets keep their place (clamped
 * to the 12 columns), widgets shown again go to the first free slot.
 */
export function applyWidgetPrefs(
  base: DashboardWidget[],
  prefs: Record<string, { visible: boolean; size: { w: number; h: number } }>,
): DashboardWidget[] {
  const out: DashboardWidget[] = base.map((w) => {
    const p = prefs[w.id];
    if (!p) return w;
    return { ...w, w: p.size.w, h: p.size.h, x: Math.min(w.x, GRID_COLUMNS - p.size.w) };
  });
  // Widgets that become visible are placed after the others.
  const appearing = new Set(base.filter((w) => !w.visible && prefs[w.id]?.visible).map((w) => w.id));
  for (const w of out) if (!appearing.has(w.id) && prefs[w.id]) w.visible = prefs[w.id].visible;
  for (const w of out) {
    if (!appearing.has(w.id)) continue;
    const slot = findSlot(out, w.w, w.h);
    Object.assign(w, slot, { visible: true });
  }
  return out;
}
