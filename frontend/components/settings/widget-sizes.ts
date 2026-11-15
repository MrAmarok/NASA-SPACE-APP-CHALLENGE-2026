import {
  Activity,
  ClipboardList,
  CloudMoon,
  Droplet,
  Dumbbell,
  FaceSlightlySmiling,
  Gauge,
  GlassWater,
  HeartPulse,
  House,
  Moon,
  Radiation,
  Wind,
  type LucideIcon,
} from "lucide-react";
import type { WidgetCatalogItem, WidgetId } from "@/lib/types";

export type SizeKey = "S" | "M" | "L";
export type GridSize = { w: number; h: number };
export type SizePresets = Record<SizeKey, GridSize | null>;

export const SIZE_KEYS: SizeKey[] = ["S", "M", "L"];
export const SIZE_NAMES: Record<SizeKey, string> = { S: "Small", M: "Medium", L: "Large" };

export const WIDGET_ICONS: Record<WidgetId, LucideIcon> = {
  "heart-rate": HeartPulse,
  spo2: Droplet,
  "blood-pressure": Gauge,
  respiration: Wind,
  "hr-trend-7d": Activity,
  sleep: Moon,
  mood: FaceSlightlySmiling,
  "forecast-sleep": CloudMoon,
  activity: Dumbbell,
  hydration: GlassWater,
  habitat: House,
  radiation: Radiation,
  "pending-requests": ClipboardList,
};

const same = (a: GridSize, b: GridSize) => a.w === b.w && a.h === b.h;

/**
 * S / M / L starting sizes in gridstack units, derived from the catalog bounds:
 * S = minimum, L = maximum, M = the catalog default when it sits in between,
 * otherwise full width at minimum height. A preset equal to another one is null (option disabled).
 */
export function sizePresets(item: WidgetCatalogItem): SizePresets {
  const S = item.min;
  const L = same(item.max, S) ? null : item.max;
  let M: GridSize | null =
    same(item.default, item.min) || same(item.default, item.max) ? { w: item.max.w, h: item.min.h } : item.default;
  if (same(M, S) || (L && same(M, L))) M = null;
  return { S, M, L };
}

/** Preset closest to an actual gridstack size. */
export function sizeKeyOf(presets: SizePresets, size: GridSize): SizeKey {
  let best: SizeKey = "S";
  let bestDist = Infinity;
  for (const key of SIZE_KEYS) {
    const p = presets[key];
    if (!p) continue;
    const dist = Math.abs(p.w - size.w) + Math.abs(p.h - size.h);
    if (dist < bestDist) {
      best = key;
      bestDist = dist;
    }
  }
  return best;
}
