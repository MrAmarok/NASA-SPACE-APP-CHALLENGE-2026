"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { normalizeLayout, parseStoredLayout } from "@/components/dashboard/layout";
import { applyWidgetPrefs, currentAstronaut, readCache, saveDashboardLayout } from "@/components/dashboard/persist";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { queueWrite, useOutbox, type EnqueueResult } from "@/lib/outbox";
import type { DashboardWidget, Device, ReminderRule, UserSettings, WidgetCatalogItem } from "@/lib/types";
import { AppearanceSection } from "./appearance-section";
import { countChanges, initialPrefs, type PrivacyPrefs, type Prefs } from "./prefs";
import { PrivacySection } from "./privacy-section";
import { RemindersSection } from "./reminders-section";
import { SourcesSection } from "./sources-section";
import { WidgetsSection } from "./widgets-section";
import { sizePresets } from "./widget-sizes";

const TABS = [
  { key: "widgets", label: "Widgets" },
  { key: "rappels", label: "Rappels" },
  { key: "sources", label: "Sources" },
  { key: "confidentialite", label: "Confidentialité" },
  { key: "apparence", label: "Apparence" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

type SaveOutcome = "synced" | "queued" | "auth" | "rejected";

/** UserSettings.privacy from the three toggles (the full object, so the latest save wins). */
function privacySettings(p: PrivacyPrefs, current: UserSettings["privacy"]): UserSettings["privacy"] & Record<string, unknown> {
  return {
    ...current,
    questionnaireVisibility: p.questionnairesMedicalOnly
      ? "me_and_medical_team"
      : ("me_medical_team_and_command" as UserSettings["privacy"]["questionnaireVisibility"]),
    shareReadinessWithCommand: p.shareReadinessWithCommand,
    sessionLockMinutes: p.sessionLock ? current.sessionLockMinutes || 5 : 0,
  };
}

function outcomeOf(results: EnqueueResult[]): SaveOutcome {
  if (results.some((r) => r.status === "rejected")) return "rejected";
  if (results.some((r) => r.status === "queued" && r.reason === "unauthorized")) return "auth";
  if (results.some((r) => r.status === "queued")) return "queued";
  return "synced";
}

/**
 * Settings screen (client): every section is rendered as in the design; the tabs
 * select a section and bring it into view. Edits stay local until "Enregistrer", which
 * writes PATCH /preferences, PUT /dashboards/:id and PATCH /me/reminder-rules/:id through
 * the offline outbox (applied locally right away, synchronised when the server answers).
 */
export function SettingsScreen({
  catalog,
  layout,
  rules,
  settings,
  devices,
  astronautId,
  dashboardId = null,
  version = null,
}: {
  catalog: WidgetCatalogItem[];
  layout: DashboardWidget[];
  rules: ReminderRule[];
  settings: UserSettings;
  devices: Device[];
  /** Key of the dashboard's local cache; defaults to the last dashboard opened on this device. */
  astronautId?: string;
  /** Server dashboard behind `layout` (GET /dashboards), when the page knows it. */
  dashboardId?: string | null;
  version?: number | null;
}) {
  const outbox = useOutbox();
  const [saveOutcome, setSaveOutcome] = useState<SaveOutcome | null>(null);
  const [saved, setSaved] = useState<Prefs>(() => initialPrefs({ catalog, layout, rules, settings }));
  const [draft, setDraft] = useState<Prefs>(saved);
  const [justSaved, setJustSaved] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>("widgets");
  const tabRefs = useRef<Partial<Record<TabKey, HTMLButtonElement | null>>>({});
  const base = useId();
  const tabId = (k: TabKey) => `${base}-tab-${k}`;
  const panelId = (k: TabKey) => `${base}-panel-${k}`;

  const changes = countChanges(saved, draft);

  function update(fn: (p: Prefs) => Prefs) {
    setDraft(fn);
    setJustSaved(false);
    setSaveOutcome(null);
  }

  function save() {
    const before = saved;
    const next = draft;
    const writes: Promise<EnqueueResult>[] = [];

    // PATCH /preferences — settings.privacy (merged with the stored settings by the outbox sender).
    const privacyChanged = (Object.keys(next.privacy) as (keyof PrivacyPrefs)[]).some(
      (k) => next.privacy[k] !== before.privacy[k],
    );
    if (privacyChanged) {
      writes.push(
        queueWrite(
          "preferences",
          { settings: { privacy: privacySettings(next.privacy, settings.privacy) } },
          { coalesceKey: "preferences.privacy" },
        ),
      );
    }

    // PUT /dashboards/:id — { visible, w, h } from the S/M/L presets; x/y stay as placed in the
    // dashboard editor, widgets shown again take the first free slot.
    const widgetsChanged = Object.keys(next.widgets).some(
      (id) => next.widgets[id].visible !== before.widgets[id]?.visible || next.widgets[id].size !== before.widgets[id]?.size,
    );
    if (widgetsChanged) {
      const owner = astronautId ?? currentAstronaut();
      const cache = owner ? readCache(owner) : null;
      const base = normalizeLayout(
        (cache && parseStoredLayout(JSON.stringify(cache), catalog)) || layout,
        catalog,
      ).map(({ id, x, y, w, h, visible, period }) => ({ id, x, y, w, h, visible, period }));
      const prefs = Object.fromEntries(
        catalog.map((c) => {
          const pref = next.widgets[c.id];
          const placed = base.find((w) => w.id === c.id);
          const size = (pref && sizePresets(c)[pref.size]) || (placed ? { w: placed.w, h: placed.h } : c.default);
          return [c.id, { visible: pref?.visible ?? false, size }];
        }),
      );
      const { done } = saveDashboardLayout({
        astronautId: owner,
        widgets: applyWidgetPrefs(base, prefs),
        catalog,
        remoteHint: dashboardId ? { id: dashboardId, version: version ?? undefined } : null,
      });
      writes.push(done);
    }

    // PATCH /me/reminder-rules/:id { active } for each toggle that changed.
    for (const rule of rules) {
      const active = next.reminders[rule.id];
      if (active === undefined || active === before.reminders[rule.id]) continue;
      writes.push(
        queueWrite("reminder.update", { ruleId: rule.id, patch: { active } }, { coalesceKey: `reminder:${rule.id}` }),
      );
    }

    setSaved(next);
    setJustSaved(true);
    setSaveOutcome(null);
    void Promise.all(writes).then((results) => setSaveOutcome(outcomeOf(results)));
  }

  function cancel() {
    setDraft(saved);
    setJustSaved(false);
  }

  function selectTab(key: TabKey, focus = false) {
    setActiveTab(key);
    if (focus) tabRefs.current[key]?.focus();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(panelId(key))?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }

  function onTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = TABS.length - 1;
    const next =
      e.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : e.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : null;
    if (next == null) return;
    e.preventDefault();
    selectTab(TABS[next].key, true);
  }

  const synced = saveOutcome === "synced" || (saveOutcome === "queued" && outbox.ready && outbox.pending === 0);
  const status =
    changes > 0
      ? `${changes} modification${changes > 1 ? "s" : ""} non enregistrée${changes > 1 ? "s" : ""}`
      : justSaved
        ? synced
          ? "Modifications enregistrées et synchronisées"
          : saveOutcome === "auth"
            ? "Enregistré localement — reconnectez-vous pour synchroniser"
            : saveOutcome === "rejected"
              ? "Enregistré sur l’appareil — une modification a été refusée par le serveur"
              : saveOutcome === "queued"
                ? "Enregistré localement — synchronisé à la reconnexion"
                : "Modifications enregistrées sur l’appareil"
        : "Aucune modification";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Paramètres"
        subtitle="Vos préférences sont enregistrées sur l’appareil, puis synchronisées."
        actions={
          <>
            <p role="status" className="text-caption text-fg-3">
              {status}
            </p>
            <Button variant="secondary" onClick={cancel} disabled={changes === 0}>
              Annuler
            </Button>
            <Button onClick={save} disabled={changes === 0}>
              Enregistrer
            </Button>
          </>
        }
      />

      <div role="tablist" aria-label="Sections des paramètres" className="flex gap-2 overflow-x-auto border-b border-line-subtle">
        {TABS.map((tab, i) => {
          const active = tab.key === activeTab;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabRefs.current[tab.key] = el;
              }}
              id={tabId(tab.key)}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={panelId(tab.key)}
              tabIndex={active ? 0 : -1}
              onClick={() => selectTab(tab.key)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
              className={cn(
                "-mb-px shrink-0 border-b-2 px-1 py-2.5 text-body-strong whitespace-nowrap transition-colors",
                active ? "border-accent text-fg" : "border-transparent text-fg-3 hover:text-fg-2",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col items-start gap-6 xl:flex-row">
        <div className="flex w-full min-w-0 flex-1 flex-col gap-6">
          <WidgetsSection
            id={panelId("widgets")}
            tabId={tabId("widgets")}
            catalog={catalog}
            prefs={draft.widgets}
            onChange={(widgetId, pref) => update((p) => ({ ...p, widgets: { ...p.widgets, [widgetId]: pref } }))}
          />
          <RemindersSection
            id={panelId("rappels")}
            tabId={tabId("rappels")}
            rules={rules}
            active={draft.reminders}
            onChange={(ruleId, value) => update((p) => ({ ...p, reminders: { ...p.reminders, [ruleId]: value } }))}
          />
        </div>
        <div className="flex w-full flex-col gap-6 xl:w-[400px] xl:shrink-0">
          <SourcesSection id={panelId("sources")} tabId={tabId("sources")} devices={devices} />
          <PrivacySection
            id={panelId("confidentialite")}
            tabId={tabId("confidentialite")}
            prefs={draft.privacy}
            sessionLockMinutes={settings.privacy.sessionLockMinutes}
            onChange={(key, value) => update((p) => ({ ...p, privacy: { ...p.privacy, [key]: value } }))}
          />
          <AppearanceSection id={panelId("apparence")} tabId={tabId("apparence")} />
        </div>
      </div>
    </div>
  );
}
