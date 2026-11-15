"use client";

import { RefreshCw } from "lucide-react";
import { useMemo } from "react";
import { useLiveModules } from "@/components/environment/live-modules";
import { formatTime } from "@/lib/format";
import { useOutbox } from "@/lib/outbox";
import type { ModuleStatus, SyncStatus } from "@/lib/types";

const habitatLabel: Record<ModuleStatus["status"], string> = {
  nominal: "normal values",
  partial: "partial data",
  offline: "sensor offline",
};

/**
 * Compact station status under the alerts: sync state (offline-first) + cabin summary.
 * Uses this device's outbox (pending writes, last sync) once loaded, the server-rendered
 * `sync` before that. The habitat status follows the live environment readings.
 */
export function StationLine({ sync, habitat: initialHabitat }: { sync: SyncStatus; habitat: ModuleStatus | null }) {
  const outbox = useOutbox();
  const modules = useMemo(() => (initialHabitat ? [initialHabitat] : []), [initialHabitat]);
  const habitat = useLiveModules(modules)[0] ?? null;
  const online = outbox.ready ? outbox.online : sync.online;
  const pending = outbox.ready ? outbox.pending : sync.pendingCount;
  const lastSyncAt = outbox.lastSyncAt ?? sync.lastSyncAt;
  const items = pending === 1 ? "item" : "items";

  const syncText = online
    ? pending > 0
      ? `Online · ${pending} ${items} waiting to sync`
      : lastSyncAt
        ? `Online · last sync ${formatTime(lastSyncAt)} UTC`
        : "Online"
    : pending > 0
      ? `Offline: ${pending} ${items} will sync once reconnected`
      : "Offline: everything is saved on this device";
  const habitatText = habitat ? `Cabin: ${habitatLabel[habitat.status]}` : "Cabin: no data";

  return (
    <p className="flex items-center gap-2 pl-1 text-caption text-fg-3">
      <RefreshCw className="size-3.5 shrink-0" aria-hidden />
      <span>
        {syncText} · {habitatText}
      </span>
    </p>
  );
}
