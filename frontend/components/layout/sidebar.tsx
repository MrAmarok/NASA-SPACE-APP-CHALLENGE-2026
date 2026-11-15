"use client";

import { ChevronDown, CloudUpload, LogOut, RefreshCw, TriangleExclamationPoint, WifiOff } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { CountBadge } from "@/components/ui/status";
import { ThemeSwitch } from "@/components/theme/theme-switch";
import { attentionCounts } from "@/lib/attention";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import { useIdleRefresh } from "@/lib/idle-refresh";
import { useLiveAlerts, useLiveConnection, useLiveRequests } from "@/lib/live-store";
import { getOutbox, useOutbox, useOutboxSynced, type OutboxKind } from "@/lib/outbox";
import { logout } from "@/lib/server/auth-actions";
import { EXPIRED_PARAM, EXPIRED_VALUE } from "@/lib/server/cookies";
import type { Alert, Astronaut, Category, DataRequest, SyncStatus } from "@/lib/types";
import { Avatar, Logo } from "./brand";
import { NAV_CATEGORIES, NAV_SETTINGS, type NavEntry } from "./nav";

/**
 * Outbox writes whose result shows without a route refresh: echoed by a live event
 * (measurement.created, request.updated, alert.updated) or kept by the card that wrote them
 * (hydration total, dashboard layout, preferences).
 */
const SHOWN_WITHOUT_REFRESH: ReadonlySet<OutboxKind> = new Set<OutboxKind>([
  "measurement",
  "hydration",
  "request.skip",
  "alert.acknowledge",
  "alert.escalate",
  "preferences",
  "dashboard",
]);

type Badge = { count: number; critical: boolean };

function NavItem({ entry, active, badge }: { entry: NavEntry; active: boolean; badge?: Badge }) {
  const Icon = entry.icon;
  const count = badge?.count ?? 0;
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
      {count > 0 ? (
        <CountBadge tone={badge?.critical ? "critical" : "caution"}>
          {count}
          <span className="sr-only"> {count === 1 ? "item" : "items"} to do</span>
        </CountBadge>
      ) : null}
    </Link>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * "Sign out": last chance to send pending writes with this session, then the Server
 * Action. Writes still queued keep their author, and the session is kept on the device as a
 * sync credential (`keepSync`) so they go out once the server answers — nobody signed in.
 */
async function signOut(owner: string) {
  const outbox = getOutbox();
  await outbox.init();
  await outbox.claimUnowned(owner);
  if (outbox.pendingEntries().length) {
    await Promise.race([outbox.flush(), new Promise((resolve) => setTimeout(resolve, 1_500))]);
  }
  const keepSync = outbox.hasPending((e) => e.owner === owner);
  outbox.resetIdentity();
  await logout({ keepSync });
}

/**
 * Offline / sync card: the device's own outbox state once loaded (pending writes, last sync,
 * session to renew), the server-rendered `sync` before that.
 */
function SyncCard({ sync, owner }: { sync: SyncStatus; owner: string }) {
  const outbox = useOutbox();
  const [retrying, setRetrying] = useState(false);
  // New writes belong to the astronaut signed in on this screen (replayed for them even after logout).
  useEffect(() => {
    const box = getOutbox();
    box.setCurrentOwner(owner);
    return () => box.setCurrentOwner(null);
  }, [owner]);
  const online = outbox.ready ? outbox.online : sync.online;
  const pending = outbox.ready ? outbox.pending : sync.pendingCount;
  const lastSyncAt = outbox.lastSyncAt ?? sync.lastSyncAt;
  if (online && pending === 0 && outbox.failed === 0 && !outbox.authRequired) return null;

  const busy = retrying || outbox.flushing;
  const retry = async () => {
    setRetrying(true);
    try {
      await outbox.retry();
    } finally {
      setRetrying(false);
    }
  };

  const title = outbox.authRequired
    ? "Sign-in required"
    : !online
      ? "Offline"
      : busy
        ? "Syncing…"
        : pending === 0
          ? "Sync incomplete"
          : "Waiting to sync";
  const Icon = outbox.authRequired ? TriangleExclamationPoint : !online ? WifiOff : CloudUpload;

  return (
    <div role="status" className="flex flex-col gap-2 rounded-lg bg-surface-2 p-3">
      <span className="flex items-center gap-2">
        <Icon className={cn("size-4", online && !outbox.authRequired ? "text-fg-2" : "text-caution")} aria-hidden />
        <span className={cn("text-body-strong", online && !outbox.authRequired ? "text-fg" : "text-caution")}>{title}</span>
      </span>
      {pending > 0 && (
        <span className="text-caption text-fg-2">{plural(pending, "item queued", "items queued")}</span>
      )}
      {outbox.waitingFor && (
        <span className="text-caption text-fg-2">Waiting for {outbox.waitingFor} to sign in again</span>
      )}
      {outbox.failed > 0 && (
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-caption text-caution">
            {plural(outbox.failed, "entry refused by the server", "entries refused by the server")}
          </span>
          <button
            type="button"
            className="shrink-0 text-caption-strong text-fg-3 underline-offset-2 hover:text-fg-2 hover:underline disabled:opacity-50"
            onClick={() => void outbox.discard()}
            disabled={busy}
            title="Remove the refused entries from this device"
          >
            Discard
          </button>
        </span>
      )}
      {lastSyncAt && <span className="text-mono-sm text-fg-3">Last sync {formatTime(lastSyncAt)} UTC</span>}
      {outbox.authRequired ? (
        <Link
          href={`/?${EXPIRED_PARAM}=${EXPIRED_VALUE}`}
          className="inline-flex h-8 w-full items-center justify-center rounded-md border border-line bg-surface text-caption-strong text-fg hover:bg-surface-3"
        >
          Sign in again
        </Link>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          leadingIcon={<RefreshCw aria-hidden className={cn(busy && "animate-spin")} />}
          className="w-full"
          onClick={() => void retry()}
          disabled={busy}
        >
          {busy ? "Syncing…" : "Retry sync"}
        </Button>
      )}
    </div>
  );
}

/**
 * Badge of each category: what its screen lists under "To do today" (lib/attention.ts), live:
 * alerts raised or resolved and requests completed (socket, or entries made on this device).
 */
function useBadges(me: Astronaut, alerts: Alert[], requests: DataRequest[], serverNow: string) {
  const liveAlerts = useLiveAlerts(alerts, (a) => a.astronautId === me.id, serverNow);
  const liveRequests = useLiveRequests(requests);
  return useMemo(() => {
    const counts = attentionCounts(liveAlerts, liveRequests);
    const badges = {} as Record<Category, Badge>;
    for (const category of Object.keys(counts) as Category[]) {
      badges[category] = {
        count: counts[category],
        critical: liveAlerts.some((a) => a.category === category && a.severity === "critical"),
      };
    }
    return badges;
  }, [liveAlerts, liveRequests]);
}

/** V2 sidebar: logo, profile switcher, categories, settings, offline sync card, logout + theme. */
export function Sidebar({
  me,
  sync,
  alerts,
  requests,
  serverNow,
}: {
  me: Astronaut;
  sync: SyncStatus;
  /** Active alerts and today's requests of the signed-in astronaut (badges). */
  alerts: Alert[];
  requests: DataRequest[];
  /** Server `clockNow()` of the render (see `useLiveAlerts`). */
  serverNow: string;
}) {
  const pathname = usePathname();
  const badges = useBadges(me, alerts, requests, serverNow);
  const refreshWhenIdle = useIdleRefresh();
  // Live events feed the cards directly (lib/live-store.ts): no route refresh. After a long
  // outage of the socket, events may have been missed: one refresh, once the user is idle.
  useLiveConnection({ missionId: me.missionId, astronautId: me.id, onResync: refreshWhenIdle });
  // Writes acknowledged later by the outbox: those the socket or the card itself does not
  // reflect (a questionnaire in the mood widget, an exertion in the activity list…).
  useOutboxSynced((acked) => {
    if (acked.some((e) => !SHOWN_WITHOUT_REFRESH.has(e.kind))) refreshWhenIdle();
  });
  const isActive = (e: NavEntry) =>
    pathname === e.href || pathname.startsWith(`${e.href}/`) || (e.match ?? []).some((m) => pathname.startsWith(m));

  return (
    <aside className="sticky top-0 flex h-screen w-[264px] shrink-0 flex-col gap-5 border-r border-line-subtle bg-surface px-4 py-5">
      <Logo />
      <Link
        href="/"
        className="flex items-center gap-3 rounded-lg bg-surface-2 p-3 transition-colors hover:bg-surface-3"
        title="Switch profile"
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

      <nav aria-label="Categories" className="flex flex-col gap-0.5">
        <span className="px-2.5 pb-1.5 text-label-sm text-fg-3">My categories</span>
        {NAV_CATEGORIES.map((e) => (
          <NavItem key={e.href} entry={e} active={isActive(e)} badge={e.category && badges[e.category]} />
        ))}
      </nav>

      <div className="flex-1" />

      <NavItem entry={NAV_SETTINGS} active={isActive(NAV_SETTINGS)} />

      <SyncCard sync={sync} owner={me.id} />

      <div className="flex items-center justify-between gap-2">
        <form action={() => signOut(me.id)}>
          <button type="submit" className="flex items-center gap-2 px-3 text-body-sm text-fg-3 hover:text-fg-2">
            <LogOut className="size-4" aria-hidden />
            Sign out
          </button>
        </form>
        <ThemeSwitch />
      </div>
    </aside>
  );
}
