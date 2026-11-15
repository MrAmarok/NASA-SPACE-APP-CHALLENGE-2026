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

export type NavEntry = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Pending items for this category (count bubble). */
  count?: number;
  /** Other routes that should highlight this entry. */
  match?: string[];
};

/** Sidebar categories (Figma "Sidebar V2"). Counts come from today's requests/alerts. */
export const NAV_CATEGORIES: NavEntry[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/vitals", label: "Vitals", icon: HeartPulse, count: 1 },
  { href: "/sleep", label: "Sleep & Mind", icon: Moon, count: 2, match: ["/questionnaire"] },
  { href: "/activity", label: "Activity & Recovery", icon: Dumbbell, count: 1 },
  { href: "/environment", label: "Environment", icon: Wind },
  { href: "/risks", label: "Mission risks", icon: ShieldHalf },
  { href: "/history", label: "Medical history", icon: ClipboardList },
];

export const NAV_SETTINGS: NavEntry = { href: "/settings", label: "Settings", icon: Settings2 };
