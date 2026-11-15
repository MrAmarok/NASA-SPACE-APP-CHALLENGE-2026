import {
  Activity,
  Clock,
  Droplet,
  Dumbbell,
  FaceSlightlySmiling,
  Gauge,
  GlassWater,
  HeartPulse,
  Moon,
  Radiation,
  Sparkles,
  Wind,
  type LucideIcon,
} from "lucide-react";
import type { WidgetId } from "@/lib/types";

/**
 * Presentation metadata of the 13 catalog widgets (icon + category page).
 * Sizes / labels / categories come from the catalog (`getDashboard().catalog`).
 */
export const WIDGET_META: Record<WidgetId, { icon: LucideIcon; href: string }> = {
  "heart-rate": { icon: HeartPulse, href: "/vitals" },
  spo2: { icon: Droplet, href: "/vitals" },
  "blood-pressure": { icon: Gauge, href: "/vitals" },
  respiration: { icon: Activity, href: "/vitals" },
  "hr-trend-7d": { icon: HeartPulse, href: "/vitals" },
  sleep: { icon: Moon, href: "/sleep" },
  mood: { icon: FaceSlightlySmiling, href: "/sleep" },
  "forecast-sleep": { icon: Sparkles, href: "/sleep" },
  activity: { icon: Dumbbell, href: "/activity" },
  hydration: { icon: GlassWater, href: "/activity" },
  habitat: { icon: Wind, href: "/environment" },
  radiation: { icon: Radiation, href: "/environment" },
  // "Follow-up" has no category page: the most urgent pending item is the questionnaire.
  "pending-requests": { icon: Clock, href: "/questionnaire" },
};
