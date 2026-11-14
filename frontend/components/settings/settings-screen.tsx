"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { DashboardWidget, Device, ReminderRule, UserSettings, WidgetCatalogItem } from "@/lib/types";
import { countChanges, initialPrefs, type Prefs } from "./prefs";
import { PrivacySection } from "./privacy-section";
import { RemindersSection } from "./reminders-section";
import { SourcesSection } from "./sources-section";
import { WidgetsSection } from "./widgets-section";

const TABS = [
  { key: "widgets", label: "Widgets" },
  { key: "rappels", label: "Rappels" },
  { key: "sources", label: "Sources" },
  { key: "confidentialite", label: "Confidentialité" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

/**
 * Settings screen (client): every section is rendered as in the design; the tabs
 * select a section and bring it into view. Edits stay local until "Enregistrer".
 */
export function SettingsScreen({
  catalog,
  layout,
  rules,
  settings,
  devices,
}: {
  catalog: WidgetCatalogItem[];
  layout: DashboardWidget[];
  rules: ReminderRule[];
  settings: UserSettings;
  devices: Device[];
}) {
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
  }

  function save() {
    // TODO(api): PATCH /preferences — privacy { questionnaireVisibility, shareReadinessWithCommand, sessionLockMinutes }.
    // TODO(api): PUT /dashboards/:id — widgets { id, visible, w, h } from the S/M/L preset (sizePresets);
    //            x/y stay as placed in the dashboard editor; newly shown widgets are appended by gridstack.
    // TODO(api): PATCH /me/reminder-rules/:id { active } for each rule whose toggle changed.
    // Offline: queue these writes in the local outbox (Dexie) and sync later.
    setSaved(draft);
    setJustSaved(true);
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

  const status =
    changes > 0
      ? `${changes} modification${changes > 1 ? "s" : ""} non enregistrée${changes > 1 ? "s" : ""}`
      : justSaved
        ? "Modifications enregistrées sur l’appareil"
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
        </div>
      </div>
    </div>
  );
}
