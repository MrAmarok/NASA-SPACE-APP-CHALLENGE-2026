"use client";

import { ArrowRight, ChevronDown, ChevronUp, LayoutGrid } from "lucide-react";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { WidgetCatalogItem } from "@/lib/types";
import type { WidgetPref } from "./prefs";
import { SettingsRow, SettingsSection } from "./settings-section";
import { SizeSelector } from "./size-selector";
import { SquareSwitch } from "./square-switch";
import { WIDGET_ICONS, sizePresets } from "./widget-sizes";

const INITIAL_ROWS = 7;

/** Widget visibility + starting size. Position and exact size are edited on the dashboard itself. */
export function WidgetsSection({
  id,
  tabId,
  catalog,
  prefs,
  onChange,
}: {
  id: string;
  tabId: string;
  catalog: WidgetCatalogItem[];
  prefs: Record<string, WidgetPref>;
  onChange: (widgetId: string, pref: WidgetPref) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const rows = expanded ? catalog : catalog.slice(0, INITIAL_ROWS);
  const more = catalog.length - INITIAL_ROWS;
  const listId = `${id}-list`;

  return (
    <SettingsSection
      id={id}
      tabId={tabId}
      title="Widgets du tableau de bord"
      description="Choisissez ce que vous voulez voir et la taille de départ de chaque widget."
    >
      <div className="flex items-center gap-3 rounded-md bg-surface-2 p-4">
        <LayoutGrid className="size-[18px] shrink-0 text-accent" aria-hidden />
        <p className="min-w-0 flex-1 text-body-sm text-fg-2">
          La position et la taille se règlent directement sur le tableau de bord : cliquez sur « Personnaliser », puis
          glissez et redimensionnez les widgets.
        </p>
        <ButtonLink href="/dashboard" variant="ghost" size="sm" trailingIcon={<ArrowRight aria-hidden />}>
          Ouvrir
        </ButtonLink>
      </div>

      <ul id={listId} className="mt-2 flex flex-col">
        {rows.map((item) => {
          const pref = prefs[item.id];
          const Icon = WIDGET_ICONS[item.id];
          return (
            <SettingsRow key={item.id}>
              <Icon className={cn("size-[18px] shrink-0", pref.visible ? "text-fg-2" : "text-fg-3")} aria-hidden />
              <span className={cn("min-w-0 flex-1 text-body", pref.visible ? "text-fg" : "text-fg-3")}>{item.label}</span>
              {!pref.visible && <span className="text-caption text-fg-3">Masqué</span>}
              <SizeSelector
                label={`Taille de départ : ${item.label}`}
                value={pref.size}
                presets={sizePresets(item)}
                disabled={!pref.visible}
                onChange={(size) => onChange(item.id, { ...pref, size })}
              />
              <SquareSwitch
                label={`Afficher « ${item.label} »`}
                checked={pref.visible}
                onChange={(visible) => onChange(item.id, { ...pref, visible })}
              />
            </SettingsRow>
          );
        })}
      </ul>

      {more > 0 && (
        <div className="pt-2">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={listId}
            trailingIcon={expanded ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? "Afficher moins de widgets" : `Afficher les ${more} autres widgets`}
          </Button>
        </div>
      )}
    </SettingsSection>
  );
}
