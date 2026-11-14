"use client";

import "gridstack/dist/gridstack.css";
import "./dashboard-grid.css";

import { GridStack, type GridItemHTMLElement, type GridStackNode, type GridStackWidget } from "gridstack";
import { GripVertical, X } from "lucide-react";
import Link from "next/link";
import {
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import type { WidgetCatalogItem, WidgetId } from "@/lib/types";
import {
  CELL_HEIGHT,
  GRID_COLUMNS,
  GRID_MARGIN,
  ONE_COLUMN_BELOW,
  rowsOf,
  sameGeometry,
  type Geometry,
  type LayoutItem,
} from "./layout";
import { WIDGET_META } from "./widget-meta";

/*
 * gridstack ⇄ React integration
 * -----------------------------
 * React owns the item elements (one `.grid-stack-item` per visible widget, with its content);
 * gridstack owns their geometry (inline position styles, gs-* attributes, resize handles).
 * To keep them from fighting:
 *  - item elements keep constant props after mount (className, data attribute, and an initial
 *    position style captured once so the server HTML is already laid out) — React never
 *    re-writes what gridstack mutates;
 *  - the grid is created with `auto: false` in a layout effect and destroyed with
 *    `destroy(false)` (DOM kept) in its cleanup, so it survives StrictMode and Next's <Activity>
 *    hide/show cycles: on re-show, the grid is re-created and the existing elements re-registered;
 *  - after each commit, a reconcile pass registers new elements (`makeWidget`), forgets removed
 *    ones (`removeWidget(el, false)`, React already detached them) and, when the layout was
 *    changed programmatically (Annuler, Réinitialiser, stored layout), moves widgets with `load`;
 *  - geometry flows back to React through gridstack events (`added change removed`) using
 *    `grid.save(false)`, which always reports the 12-column layout even in 1-column mode;
 *  - catalog widgets dropped from the drawer (`GridStack.setupDragIn`) arrive as a clone that
 *    gridstack inserted itself: it is removed right away and replaced by the React-rendered item
 *    at the same position, synchronously (`flushSync`) so nothing flickers.
 */

const SIDE = GRID_MARGIN * 2;

function gridNode(item: LayoutItem, c: WidgetCatalogItem | undefined): GridStackWidget {
  return {
    id: item.id,
    x: item.x,
    y: item.y,
    w: item.w,
    h: item.h,
    minW: c?.min.w,
    minH: c?.min.h,
    maxW: c?.max.w,
    maxH: c?.max.h,
    ...(item.autoPlace ? { autoPosition: true } : null),
  };
}

/** Same values gridstack writes, so the server-rendered HTML matches the final layout. */
function positionStyle({ x, y, w, h }: Geometry): CSSProperties {
  return {
    left: `calc(${x} * var(--gs-column-width))`,
    top: `calc(${y} * var(--gs-cell-height))`,
    width: `calc(${w} * var(--gs-column-width))`,
    height: `calc(${h} * var(--gs-cell-height))`,
  };
}

type Props = {
  items: LayoutItem[];
  catalog: WidgetCatalogItem[];
  editing: boolean;
  widgets: Record<WidgetId, ReactNode>;
  /** Positions reported by gridstack (12-column layout). */
  onPositionsChange: (saved: GridStackWidget[]) => void;
  onRemove: (id: WidgetId) => void;
  /** A catalog widget was dropped from the drawer at `geometry`. */
  onDropped: (id: WidgetId, geometry: Geometry) => void;
};

export function DashboardGrid({ items, catalog, editing, widgets, onPositionsChange, onRemove, onDropped }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<GridStack | null>(null);
  const [live, setLive] = useState<{ id: string; w: number; h: number } | null>(null);
  const [freed, setFreed] = useState<Geometry | null>(null);
  // Height before gridstack takes over (items are absolutely positioned). gridstack clears
  // this min-height itself on its first layout pass; the value is never re-applied.
  const [initialStyle] = useState<CSSProperties>(() => ({ minHeight: rowsOf(items) * CELL_HEIGHT }));
  const catalogById = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);
  const visible = items.filter((w) => w.visible);

  /* ---- gridstack → React ---- */

  const syncPositions = useEffectEvent((grid: GridStack) => {
    if (!editing) return;
    onPositionsChange(grid.save(false) as GridStackWidget[]);
    // Keep two free rows below the widgets to drop into (V2 · 03b).
    grid.updateOptions({ minRow: grid.engine.getRow() + 2 });
  });

  const handleDropped = useEffectEvent((grid: GridStack, node: GridStackNode) => {
    const id = node.id as WidgetId | undefined;
    const geometry = { x: node.x ?? 0, y: node.y ?? 0, w: node.w ?? 3, h: node.h ?? 2 };
    grid.batchUpdate();
    // gridstack inserted a clone of the drawer entry: swap it for the React-rendered item.
    if (node.el) grid.removeWidget(node.el, true, false);
    if (id && catalogById.has(id)) flushSync(() => onDropped(id, geometry));
    grid.batchUpdate(false);
  });

  const handleResize = useEffectEvent((el: GridItemHTMLElement) => {
    const n = el.gridstackNode;
    const id = el.dataset.widgetId;
    if (n && id) setLive({ id, w: n.w ?? 1, h: n.h ?? 1 });
  });

  const handleDragStart = useEffectEvent((el: GridItemHTMLElement) => {
    const n = el.gridstackNode;
    if (n) setFreed({ x: n.x ?? 0, y: n.y ?? 0, w: n.w ?? 1, h: n.h ?? 1 });
  });

  /* ---- 1. create / destroy (also runs on every <Activity> hide/show) ---- */
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    // Column class left by a previous instance (destroy(false) keeps the DOM as is).
    for (const c of Array.from(el.classList)) if (/^gs-\d+$/.test(c)) el.classList.remove(c);
    const grid = GridStack.init(
      {
        column: GRID_COLUMNS,
        cellHeight: CELL_HEIGHT,
        margin: GRID_MARGIN,
        mode: "top", // v14 name of `float: false`
        animate: true,
        staticGrid: true, // reading mode; setStatic(false) when customising
        auto: false, // React-rendered items are registered by the reconcile pass below
        draggable: { handle: ".widget-handle" },
        resizable: { handles: "se" },
        alwaysShowResizeHandle: true,
        acceptWidgets: ".catalog-item",
        placeholderText: "Déposer ici",
      },
      el,
    );
    if (!grid) return;
    gridRef.current = grid;
    grid.on("added removed change", () => syncPositions(grid));
    grid.on("dropped", (_event, _previous, node) => handleDropped(grid, node));
    grid.on("resize", (_event, item) => handleResize(item));
    grid.on("resizestop", () => setLive(null));
    grid.on("dragstart", (_event, item) => handleDragStart(item));
    grid.on("dragstop", () => setFreed(null));
    return () => {
      gridRef.current = null;
      grid.destroy(false); // keep React's DOM; also removes listeners and drag & drop
    };
  }, []);

  /* ---- 2. reconcile React's items with gridstack after each layout change ---- */
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const el = containerRef.current;
    if (!grid || !el) return;
    const byId = new Map(items.map((w) => [w.id, w]));

    grid.batchUpdate();
    // Widgets React removed (the element is already detached).
    for (const node of [...grid.engine.nodes]) {
      if (node.el && node.el.parentElement !== el) grid.removeWidget(node.el, false);
    }
    // Elements React added (first mount, re-show after <Activity>, widget added from the drawer).
    for (const child of Array.from(el.children) as GridItemHTMLElement[]) {
      const item = byId.get(child.dataset.widgetId as WidgetId);
      if (!item || child.gridstackNode) continue;
      grid.makeWidget(child, gridNode(item, catalogById.get(item.id)));
    }
    // Programmatic changes (snapshot restored, default layout, stored layout): move the others.
    const current = new Map((grid.save(false) as GridStackWidget[]).map((n) => [n.id, n]));
    const targets = items.filter((w) => w.visible && !w.autoPlace && current.has(w.id));
    if (targets.some((w) => !sameGeometry(w, current.get(w.id)!))) {
      grid.load(
        targets.map((w) => gridNode(w, catalogById.get(w.id))),
        false,
      );
    }
    grid.batchUpdate(false);

    // One column under 768 px. Enabled once the 12-column layout is registered so gridstack
    // caches it and can restore it when the grid widens again.
    if (!grid.opts.columnOpts) {
      grid.updateOptions({ columnOpts: { breakpoints: [{ w: ONE_COLUMN_BELOW, c: 1 }], columnMax: GRID_COLUMNS, layout: "list" } });
    }
  }, [items, catalogById]);

  /* ---- 3. reading ⇄ edit mode ---- */
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    grid.setStatic(!editing);
    grid.updateOptions({ minRow: editing ? grid.engine.getRow() + 2 : 0 });
  }, [editing]);

  return (
    <div className="astra-grid-wrap group/dash relative -m-2" data-editing={editing}>
      {editing && <GridOverlay freed={freed} />}
      <div ref={containerRef} className="grid-stack astra-grid" style={initialStyle}>
        {visible.map((item) => {
          const c = catalogById.get(item.id);
          const size = live?.id === item.id ? live : item;
          return (
            <GridItem
              key={item.id}
              item={item}
              label={c?.label ?? item.id}
              href={WIDGET_META[item.id].href}
              editing={editing}
              sizeLabel={`${size.w} × ${size.h}`}
              onRemove={onRemove}
            >
              {widgets[item.id]}
            </GridItem>
          );
        })}
      </div>
    </div>
  );
}

function GridItem({
  item,
  label,
  href,
  editing,
  sizeLabel,
  onRemove,
  children,
}: {
  item: LayoutItem;
  label: string;
  href: string;
  editing: boolean;
  sizeLabel: string;
  onRemove: (id: WidgetId) => void;
  children: ReactNode;
}) {
  // Captured once: gridstack owns the inline geometry after mount.
  const [initialStyle] = useState(() => positionStyle(item));
  return (
    <div className="grid-stack-item" data-widget-id={item.id} style={initialStyle}>
      <div className="grid-stack-item-content">
        {editing ? (
          <div className="relative h-full">
            {children}
            <div className="pointer-events-none absolute inset-0">
              <div className="pointer-events-auto absolute right-3 top-3 flex gap-1">
                <span
                  className="widget-handle flex size-7 cursor-grab items-center justify-center rounded-sm bg-surface-3 text-fg-2 transition-colors hover:text-fg active:cursor-grabbing"
                  title={`Déplacer « ${label} »`}
                >
                  <GripVertical className="size-4" aria-hidden />
                </span>
                <button
                  type="button"
                  onClick={() => onRemove(item.id)}
                  aria-label={`Retirer « ${label} » du tableau`}
                  title="Retirer du tableau"
                  className="flex size-7 items-center justify-center rounded-sm bg-surface-3 text-fg-2 transition-colors hover:text-fg"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              <span className="absolute bottom-2.5 right-7 rounded-sm bg-surface-3 px-1.5 py-0.5 text-mono-sm text-fg-2">
                {sizeLabel}
              </span>
            </div>
          </div>
        ) : (
          <Link href={href} className="group/item block h-full rounded-lg focus-visible:-outline-offset-2">
            {children}
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * Faint 12-column guide shown while customising, plus the slot freed by the widget being
 * dragged. Hidden when gridstack runs on a single column (see dashboard-grid.css).
 */
function GridOverlay({ freed }: { freed: Geometry | null }) {
  return (
    <div aria-hidden className="astra-grid-overlay pointer-events-none absolute inset-0">
      <div className="absolute inset-0 grid grid-cols-12">
        {Array.from({ length: GRID_COLUMNS }, (_, i) => (
          <div key={i} className="m-2 rounded-sm bg-accent/8" />
        ))}
      </div>
      <div className="astra-grid-rows absolute inset-x-2 top-[88px] bottom-[87px]" />
      {freed && (
        <div
          className="absolute flex items-center justify-center rounded-lg border border-dashed border-line text-caption text-fg-3"
          style={{
            left: `calc(${freed.x} * 100% / ${GRID_COLUMNS} + ${GRID_MARGIN}px)`,
            width: `calc(${freed.w} * 100% / ${GRID_COLUMNS} - ${SIDE}px)`,
            top: freed.y * CELL_HEIGHT + GRID_MARGIN,
            height: freed.h * CELL_HEIGHT - SIDE,
          }}
        >
          Emplacement libéré
        </div>
      )}
    </div>
  );
}
