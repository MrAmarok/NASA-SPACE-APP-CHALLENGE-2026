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
  { href: "/dashboard", label: "Vue d'ensemble", icon: LayoutDashboard },
  { href: "/vitals", label: "Vitals", icon: HeartPulse, count: 1 },
  { href: "/sommeil", label: "Sommeil & Mental", icon: Moon, count: 2, match: ["/questionnaire"] },
  { href: "/activite", label: "Activité & Récup.", icon: Dumbbell, count: 1 },
  { href: "/environnement", label: "Environnement", icon: Wind },
  { href: "/risques", label: "Risques de mission", icon: ShieldHalf },
  { href: "/historique", label: "Historique médical", icon: ClipboardList },
];

export const NAV_SETTINGS: NavEntry = { href: "/parametres", label: "Paramètres", icon: Settings2 };
