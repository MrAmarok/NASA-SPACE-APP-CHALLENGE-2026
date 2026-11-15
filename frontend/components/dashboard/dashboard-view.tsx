"use client";

import type { GridStackWidget } from "gridstack";
import { Bell, Check, LayoutGrid, Lock, Plus, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { Button, IconButton } from "@/components/ui/button";
import { PeriodSelector } from "@/components/ui/controls";
import { useOutbox, writeStatusMessage, type EnqueueResult } from "@/lib/outbox";
import type { DashboardWidget, Period, WidgetCatalogItem, WidgetId } from "@/lib/types";
import { DashboardGrid } from "./dashboard-grid";
import { plural } from "./format";
import {
  mergePositions,
  normalizeLayout,
  parseStoredLayout,
  storageKey,
  type Geometry,
  type LayoutItem,
} from "./layout";
import {
  LAYOUT_EVENT,
  listenDashboardSync,
  pullDashboard,
  rememberCurrentAstronaut,
  saveDashboardLayout,
} from "./persist";
import { SectionHeader } from "./section-header";
import { WidgetDrawer } from "./widget-drawer";

type DisplayPeriod = Exclude<Period, "custom">;

const PERIOD_LABEL: Record<DisplayPeriod, string> = {
  "24h": "dernières 24 h",
  "7d": "7 derniers jours",
  "30d": "30 derniers jours",
};

/* ---- saved layout: localStorage cache (read on the client only, no hydration mismatch),
        persisted to the backend dashboard through the outbox (./persist) ---- */

function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(LAYOUT_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(LAYOUT_EVENT, onChange);
  };
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function DashboardView({
  astronautId,
  firstname,
  subtitle,
  attention,
  todo,
  widgets,
  layout,
  catalog,
  dashboardId = null,
  version = null,
  period = "7d",
}: {
  astronautId: string;
  firstname: string;
  subtitle: ReactNode;
  /** Items needing attention today (alerts + requests) — drives the notification dot. */
  attention: number;
  /** Server-rendered "À faire aujourd'hui" block (outside the grid). */
  todo: ReactNode;
  /** Server-rendered body of every catalog widget. */
  widgets: Record<WidgetId, ReactNode>;
  /** Layout from the API (Elena's saved layout); also the "Réinitialiser" target. */
  layout: DashboardWidget[];
  catalog: WidgetCatalogItem[];
  /** Server dashboard behind `layout` (GET /dashboards), when the page knows it. */
  dashboardId?: string | null;
  version?: number | null;
  period?: DisplayPeriod;
}) {
  const key = storageKey(astronautId);
  const outbox = useOutbox();
  const stored = useSyncExternalStore(subscribeStorage, () => readStorage(key), () => null);
  // Layout saved in this tab when the browser cannot store it (kept for the session).
  const [sessionSaved, setSessionSaved] = useState<LayoutItem[] | null>(null);
  const defaultLayout = useMemo(() => normalizeLayout(layout, catalog), [layout, catalog]);
  const savedLayout = useMemo(() => {
    const fromStorage = parseStoredLayout(stored, catalog);
    return sessionSaved ?? (fromStorage ? normalizeLayout(fromStorage, catalog) : defaultLayout);
  }, [sessionSaved, stored, catalog, defaultLayout]);

  // Working copy while customising; null in reading mode. Entering edit mode snapshots the
  // saved layout, so "Annuler" simply drops the draft.
  const [draft, setDraft] = useState<LayoutItem[] | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [storageFailed, setStorageFailed] = useState(false);
  const [saveResult, setSaveResult] = useState<EnqueueResult | null>(null);

  // Refresh the local cache from the backend dashboard (kept as is while a save is pending).
  useEffect(() => {
    rememberCurrentAstronaut(astronautId);
    listenDashboardSync(catalog);
    void pullDashboard(astronautId, catalog);
  }, [astronautId, catalog]);

  const editing = draft !== null;
  const items = draft ?? savedLayout;
  const count = items.filter((w) => w.visible).length;

  const startEditing = () => {
    setDraft(savedLayout);
    setDrawerOpen(true);
    setStorageFailed(false);
  };
  const cancel = () => setDraft(null);
  const reset = () => setDraft(defaultLayout);
  const save = () => {
    if (!draft) return;
    // Local cache first (instant, offline), then PUT /dashboards/:id via the outbox; on a 409
    // the most recent updatedAt wins (lib/client-api putDashboardResolving).
    const { cached, done } = saveDashboardLayout({
      astronautId,
      widgets: draft,
      catalog,
      remoteHint: dashboardId ? { id: dashboardId, version: version ?? undefined } : null,
    });
    setStorageFailed(!cached);
    setSessionSaved(cached ? null : draft);
    setSaveResult(null);
    setDraft(null);
    void done.then(setSaveResult);
  };
  const saveMessage =
    saveResult &&
    (saveResult.status === "sent" || (saveResult.status === "queued" && outbox.ready && outbox.pending === 0)
      ? "Disposition enregistrée et synchronisée."
      : writeStatusMessage(saveResult));

  const updateDraft = (fn: (d: LayoutItem[]) => LayoutItem[]) => setDraft((d) => (d ? fn(d) : d));
  const onPositionsChange = (saved: GridStackWidget[]) => updateDraft((d) => mergePositions(d, saved, catalog));
  const onRemove = (id: WidgetId) =>
    updateDraft((d) => d.map((w) => (w.id === id ? { ...w, visible: false, autoPlace: undefined } : w)));
  const onAdd = (id: WidgetId) => {
    const c = catalog.find((x) => x.id === id);
    if (!c) return;
    updateDraft((d) =>
      d.map((w) => (w.id === id ? { ...w, visible: true, w: c.default.w, h: c.default.h, autoPlace: true } : w)),
    );
  };
  const onDropped = (id: WidgetId, g: Geometry) =>
    updateDraft((d) => d.map((w) => (w.id === id ? { ...w, ...g, visible: true, autoPlace: undefined } : w)));

  return (
    // In edit mode, a deferred route refresh waits (lib/idle-refresh.ts).
    <div className="flex min-h-screen" data-live-busy={editing ? "" : undefined}>
      <PageContainer className="min-w-0 flex-1">
        {editing ? (
          <PageHeader
            title="Mode personnalisation"
            subtitle="Glissez un widget par sa poignée pour le déplacer, tirez son coin pour le redimensionner."
            actions={
              <>
                {!drawerOpen && (
                  <Button variant="secondary" leadingIcon={<Plus aria-hidden />} onClick={() => setDrawerOpen(true)}>
                    Ajouter un widget
                  </Button>
                )}
                <Button variant="ghost" leadingIcon={<RefreshCw aria-hidden />} onClick={reset}>
                  Réinitialiser
                </Button>
                <Button variant="secondary" onClick={cancel}>
                  Annuler
                </Button>
                <Button leadingIcon={<Check aria-hidden />} onClick={save}>
                  Enregistrer la disposition
                </Button>
              </>
            }
          />
        ) : (
          <PageHeader
            title={`Bonjour, ${firstname}`}
            subtitle={subtitle}
            actions={
              <>
                <PeriodSelector value={period} />
                <Button variant="secondary" leadingIcon={<LayoutGrid aria-hidden />} onClick={startEditing}>
                  Personnaliser
                </Button>
                <span className="relative">
                  <IconButton
                    label={attention ? `Notifications : ${plural(attention, "élément", "éléments")} en attente` : "Notifications"}
                    onClick={() => document.getElementById("a-faire")?.scrollIntoView({ behavior: "smooth" })}
                  >
                    <Bell aria-hidden />
                  </IconButton>
                  {attention > 0 && (
                    <span aria-hidden className="pointer-events-none absolute right-1.5 top-1.5 size-2 rounded-full bg-caution" />
                  )}
                </span>
              </>
            }
          />
        )}

        {editing ? (
          <p className="flex items-center gap-2 rounded-md border border-line-subtle bg-surface px-4 py-3 text-caption text-fg-2">
            <Lock className="size-4 shrink-0 text-fg-2" strokeWidth={1.75} aria-hidden />
            « À faire aujourd’hui » reste fixe en haut du tableau de bord et n’est pas déplaçable.
          </p>
        ) : (
          todo
        )}

        <section aria-labelledby="mes-widgets" className="flex flex-col gap-4">
          <SectionHeader
            id="mes-widgets"
            title="Mes widgets"
            meta={
              editing
                ? `${plural(count, "widget", "widgets")} · grille de 12 colonnes · 2 rangées libres pour déposer`
                : `Disposition personnelle · ${plural(count, "widget", "widgets")} · ${PERIOD_LABEL[period]}`
            }
          />
          {storageFailed && !editing && (
            <p role="status" className="text-caption text-caution">
              Disposition appliquée pour cette session : le navigateur n’a pas pu l’enregistrer.
            </p>
          )}
          {saveMessage && !editing && !storageFailed && (
            <p role="status" className="text-caption text-fg-3">
              {saveMessage}
            </p>
          )}
          <DashboardGrid
            items={items}
            catalog={catalog}
            editing={editing}
            widgets={widgets}
            onPositionsChange={onPositionsChange}
            onRemove={onRemove}
            onDropped={onDropped}
          />
          {count === 0 && !editing && (
            <p className="text-body-sm text-fg-3">
              Aucun widget sur le tableau. Utilisez « Personnaliser » pour en ajouter.
            </p>
          )}
        </section>
      </PageContainer>

      {editing && drawerOpen && (
        <WidgetDrawer items={items} catalog={catalog} onAdd={onAdd} onClose={() => setDrawerOpen(false)} />
      )}
    </div>
  );
}
