import {
  ClipboardList,
  Dumbbell,
  HeartPulse,
  LayoutDashboard,
  Moon,
  Settings2,
  ShieldHalf,
  Wind,
  type LucideIcon,
} from "lucide-react";
import type { Category } from "@/lib/types";

export type NavEntry = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Alert category of the screen: its badge counts what the screen asks (lib/attention.ts). */
  category?: Category;
  /** Other routes that should highlight this entry. */
  match?: string[];
};

/** Sidebar categories (Figma "Sidebar V2"). Badges: active alerts + today's open requests. */
export const NAV_CATEGORIES: NavEntry[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/vitals", label: "Vitals", icon: HeartPulse, category: "vitals" },
  { href: "/sleep", label: "Sleep & Mind", icon: Moon, category: "sleep_mind", match: ["/questionnaire"] },
  { href: "/activity", label: "Activity & Recovery", icon: Dumbbell, category: "activity" },
  { href: "/environment", label: "Environment", icon: Wind, category: "environment" },
  { href: "/risks", label: "Mission risks", icon: ShieldHalf },
  { href: "/history", label: "Medical history", icon: ClipboardList },
];

export const NAV_SETTINGS: NavEntry = { href: "/settings", label: "Settings", icon: Settings2 };
