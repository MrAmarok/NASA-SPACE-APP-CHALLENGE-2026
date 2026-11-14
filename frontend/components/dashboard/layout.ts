import type { DashboardWidget, Period, WidgetCatalogItem } from "@/lib/types";

/**
 * Grid geometry (Figma "Spécification gridstack" §1): 12 columns, content cell 78 × 72 px,
 * 16 px visible gutter. gridstack applies `margin` on each side of the content, hence
 * cellHeight 88 + margin 8, and a 1128 px container offset by −8 px.
 */
export const GRID_COLUMNS = 12;
export const CELL_HEIGHT = 88;
export const GRID_MARGIN = 8;
/** Below this grid width gridstack switches to a single column (reading order = y then x). */
export const ONE_COLUMN_BELOW = 768;

/** Working copy of a widget. `autoPlace` asks gridstack for the first free slot (click-to-add). */
export type LayoutItem = DashboardWidget & { autoPlace?: boolean };

/** Persisted shape (Figma spec §3). */
export type StoredDashboard = {
  astronautId: string;
  updatedAt: string;
  widgets: DashboardWidget[];
};

export type Geometry = { x: number; y: number; w: number; h: number };

export const storageKey = (astronautId: string) => `astra.dashboard.${astronautId}`;

const PERIODS: Period[] = ["24h", "7d", "30d", "custom"];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Clamp a geometry to the catalog bounds and to the 12 columns. */
function bound(g: Geometry, c: WidgetCatalogItem): Geometry {
  const w = clamp(g.w, c.min.w, c.max.w);
  const h = clamp(g.h, c.min.h, c.max.h);
  return { x: clamp(g.x, 0, GRID_COLUMNS - w), y: Math.max(0, g.y), w, h };
}

/**
 * Complete a layout with every catalog widget, in catalog order. Widgets missing from the
 * saved layout are hidden at their default size; sizes are clamped to the catalog min/max.
 */
export function normalizeLayout(layout: DashboardWidget[], catalog: WidgetCatalogItem[]): LayoutItem[] {
  const byId = new Map(layout.map((w) => [w.id, w]));
  return catalog.map((c) => {
    const w = byId.get(c.id);
    if (!w) return { id: c.id, x: 0, y: 0, w: c.default.w, h: c.default.h, visible: false, period: "7d" };
    return { ...w, ...bound(w, c) };
  });
}

/** Parse the localStorage value; returns null when absent or invalid (never throws). */
export function parseStoredLayout(raw: string | null, catalog: WidgetCatalogItem[]): DashboardWidget[] | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    const list = Array.isArray(data) ? data : (data as Partial<StoredDashboard> | null)?.widgets;
    if (!Array.isArray(list)) return null;
    const ids = new Set(catalog.map((c) => c.id));
    const widgets = list.filter(
      (w): w is DashboardWidget =>
        !!w &&
        ids.has(w.id) &&
        isInt(w.x) &&
        isInt(w.y) &&
        isInt(w.w) &&
        isInt(w.h) &&
        typeof w.visible === "boolean",
    );
    if (!widgets.length) return null;
    return widgets.map((w) => ({ ...w, period: PERIODS.includes(w.period) ? w.period : "7d" }));
  } catch {
    return null;
  }
}

export function toStored(items: LayoutItem[], astronautId: string, updatedAt: string): StoredDashboard {
  return {
    astronautId,
    updatedAt,
    widgets: items.map(({ id, x, y, w, h, visible, period }) => ({ id, x, y, w, h, visible, period })),
  };
}

export const sameGeometry = (a: Geometry, b: Partial<Geometry>) =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/**
 * Merge positions coming from gridstack (`grid.save(false)`, always expressed for 12 columns)
 * into the working layout. Returns `prev` untouched when nothing changed so React bails out.
 */
export function mergePositions(
  prev: LayoutItem[],
  saved: (Partial<Geometry> & { id?: string })[],
  catalog: WidgetCatalogItem[],
): LayoutItem[] {
  const byId = new Map(saved.map((s) => [s.id, s]));
  const cat = new Map(catalog.map((c) => [c.id, c]));
  let changed = false;
  const next = prev.map((item) => {
    const s = byId.get(item.id);
    const c = cat.get(item.id);
    if (!item.visible || !s || !c) return item;
    const raw = { x: s.x ?? 0, y: s.y ?? 0, w: s.w ?? item.w, h: s.h ?? item.h };
    // A widget added while in 1-column mode has no 12-column geometry yet: keep ours.
    const g = raw.w < c.min.w ? { ...bound(raw, c), x: item.x, w: item.w } : bound(raw, c);
    if (sameGeometry(item, g) && !item.autoPlace) return item;
    changed = true;
    return { ...item, ...g, autoPlace: undefined };
  });
  return changed ? next : prev;
}

/** Number of rows used by the visible widgets. */
export const rowsOf = (items: LayoutItem[]) =>
  items.reduce((max, w) => (w.visible ? Math.max(max, w.y + w.h) : max), 0);
