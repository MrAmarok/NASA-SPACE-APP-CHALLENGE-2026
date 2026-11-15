"use client";

import { GridStack, type GridStackWidget } from "gridstack";
import { Check, GripVertical, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { WidgetCatalogItem, WidgetId } from "@/lib/types";
import type { LayoutItem } from "./layout";
import { WIDGET_META } from "./widget-meta";

/**
 * Right drawer "Add a widget" (V2 · 03b). Available entries are gridstack drag-in
 * sources (`.catalog-item`, accepted by the grid) and plain buttons for a click / keyboard
 * fallback; widgets already on the board are listed below, inert.
 */
export function WidgetDrawer({
  items,
  catalog,
  onAdd,
  onClose,
}: {
  items: LayoutItem[];
  catalog: WidgetCatalogItem[];
  onAdd: (id: WidgetId) => void;
  onClose: () => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const onBoard = new Set(items.filter((w) => w.visible).map((w) => w.id));
  const available = catalog.filter((c) => !onBoard.has(c.id));
  const placed = catalog.filter((c) => onBoard.has(c.id));
  const availableKey = available.map((c) => c.id).join(",");

  // Register the available entries as drag-in sources; the widget arrives at its default size.
  useEffect(() => {
    const root = listRef.current;
    if (!root) return;
    const els = Array.from(root.querySelectorAll<HTMLElement>(".catalog-item"));
    const specs: GridStackWidget[] = els.map((el) => {
      const c = catalog.find((x) => x.id === el.dataset.catalogId)!;
      return { id: c.id, w: c.default.w, h: c.default.h, minW: c.min.w, minH: c.min.h, maxW: c.max.w, maxH: c.max.h };
    });
    GridStack.setupDragIn(els, { appendTo: "body", helper: "clone" }, specs);
  }, [availableKey, catalog]);

  return (
    <aside
      aria-label="Add a widget"
      className="sticky top-0 flex h-screen w-80 shrink-0 flex-col gap-4 overflow-y-auto border-l border-line-subtle bg-surface p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h2 text-fg">Add a widget</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="rounded-sm text-fg-2 transition-colors hover:text-fg"
        >
          <X className="size-[18px]" aria-hidden />
        </button>
      </div>
      <p className="text-caption text-fg-2">
        Drag a widget into the grid: it takes its default size, which you can adjust afterwards.
      </p>

      <div ref={listRef} className="flex flex-col gap-2">
        <h3 className="text-caption-strong text-fg-3">Available</h3>
        {available.length === 0 && <p className="text-caption text-fg-3">All widgets are on the dashboard.</p>}
        {available.map((c) => {
          const Icon = WIDGET_META[c.id].icon;
          return (
            <button
              key={c.id}
              type="button"
              data-catalog-id={c.id}
              onClick={() => onAdd(c.id)}
              title="Drag into the grid, or click to add"
              className="catalog-item flex w-full cursor-grab items-center gap-3 rounded-md border border-line-subtle bg-surface-2 p-3 text-left transition-colors hover:border-line hover:bg-surface-3"
            >
              <Icon className="size-[18px] shrink-0 text-fg" strokeWidth={1.75} aria-hidden />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-body-strong text-fg">
                  <span className="sr-only">Add </span>
                  {c.label}
                </span>
                <span className="truncate text-caption text-fg-3">
                  {c.default.w} × {c.default.h} · {c.category}
                </span>
              </span>
              <GripVertical className="size-4 shrink-0 text-fg-3" aria-hidden />
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-caption-strong text-fg-3">Already on the dashboard</h3>
        <ul className="flex flex-col gap-2">
          {placed.map((c) => {
            const Icon = WIDGET_META[c.id].icon;
            return (
              <li key={c.id} className="flex items-center gap-3 rounded-md border border-line-subtle bg-surface p-3 text-fg-3">
                <Icon className="size-[18px] shrink-0" strokeWidth={1.75} aria-hidden />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-body-strong">{c.label}</span>
                  <span className="text-caption">Already on the dashboard</span>
                </span>
                <Check className="size-4 shrink-0" aria-hidden />
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
