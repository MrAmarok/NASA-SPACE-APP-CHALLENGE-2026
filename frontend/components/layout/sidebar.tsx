"use client";

import { ChevronDown, LogOut, RefreshCw, WifiOff } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CountBadge } from "@/components/ui/status";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import type { Astronaut, SyncStatus } from "@/lib/types";
import { Avatar, Logo } from "./brand";
import { NAV_CATEGORIES, NAV_SETTINGS, type NavEntry } from "./nav";

function NavItem({ entry, active }: { entry: NavEntry; active: boolean }) {
  const Icon = entry.icon;
  return (
    <Link
      href={entry.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors",
        active ? "bg-surface-3 text-fg" : "text-fg-2 hover:bg-surface-2 hover:text-fg",
      )}
    >
      <Icon className={cn("size-[18px] shrink-0", active ? "text-accent" : "text-fg-2")} strokeWidth={1.75} aria-hidden />
      <span className="flex-1 truncate text-body-strong">{entry.label}</span>
      {entry.count ? <CountBadge>{entry.count}</CountBadge> : null}
    </Link>
  );
}

/** V2 sidebar: logo, profile switcher, categories, settings, offline sync card, logout. */
export function Sidebar({ me, sync }: { me: Astronaut; sync: SyncStatus }) {
  const pathname = usePathname();
  const isActive = (e: NavEntry) =>
    pathname === e.href || pathname.startsWith(`${e.href}/`) || (e.match ?? []).some((m) => pathname.startsWith(m));

  return (
    <aside className="sticky top-0 flex h-screen w-[264px] shrink-0 flex-col gap-5 border-r border-line-subtle bg-surface px-4 py-5">
      <Logo />
      <Link
        href="/"
        className="flex items-center gap-3 rounded-lg bg-surface-2 p-3 transition-colors hover:bg-surface-3"
        title="Changer de profil"
      >
        <Avatar initials={me.initials} size="sm" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-body-strong text-fg">
            {me.firstname} {me.lastname}
          </span>
          <span className="truncate text-caption text-fg-3">
            {me.role} · {me.id}
          </span>
        </span>
        <ChevronDown className="size-4 text-fg-3" aria-hidden />
      </Link>

      <nav aria-label="Catégories" className="flex flex-col gap-0.5">
        <span className="px-2.5 pb-1.5 text-label-sm text-fg-3">Mes catégories</span>
        {NAV_CATEGORIES.map((e) => (
          <NavItem key={e.href} entry={e} active={isActive(e)} />
        ))}
      </nav>

      <div className="flex-1" />

      <NavItem entry={NAV_SETTINGS} active={isActive(NAV_SETTINGS)} />

      {!sync.online && (
        <div className="flex flex-col gap-2 rounded-lg bg-surface-2 p-3">
          <span className="flex items-center gap-2">
            <WifiOff className="size-4 text-caution" aria-hidden />
            <span className="text-body-strong text-caution">Hors ligne</span>
          </span>
          <span className="text-mono-sm text-fg-3">Dernière synchro {formatTime(sync.lastSyncAt)} UTC</span>
          <Button variant="secondary" size="sm" leadingIcon={<RefreshCw aria-hidden />} className="w-full">
            Réessayer la synchro
          </Button>
        </div>
      )}

      <Link href="/" className="flex items-center gap-2 px-3 text-body-sm text-fg-3 hover:text-fg-2">
        <LogOut className="size-4" aria-hidden />
        Se déconnecter
      </Link>
    </aside>
  );
}
