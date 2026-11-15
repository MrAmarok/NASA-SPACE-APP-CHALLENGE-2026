"use client";

import { RefreshCw } from "lucide-react";
import { useMemo } from "react";
import { useLiveModules } from "@/components/environment/live-modules";
import { formatTime } from "@/lib/format";
import { useOutbox } from "@/lib/outbox";
import type { ModuleStatus, SyncStatus } from "@/lib/types";

const habitatLabel: Record<ModuleStatus["status"], string> = {
  nominal: "valeurs normales",
  partial: "données partielles",
  offline: "capteur hors ligne",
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
  const data = pending > 1 ? "données" : "donnée";

  const syncText = online
    ? pending > 0
      ? `En ligne · ${pending} ${data} en attente de synchronisation`
      : lastSyncAt
        ? `En ligne · dernière synchro ${formatTime(lastSyncAt)} UTC`
        : "En ligne"
    : pending > 0
      ? `Hors ligne : ${pending} ${data} ${pending > 1 ? "seront synchronisées" : "sera synchronisée"} à la reconnexion`
      : "Hors ligne : tout est enregistré sur cet appareil";
  const habitatText = habitat ? `Habitacle : ${habitatLabel[habitat.status]}` : "Habitacle : pas de donnée";

  return (
    <p className="flex items-center gap-2 pl-1 text-caption text-fg-3">
      <RefreshCw className="size-3.5 shrink-0" aria-hidden />
      <span>
        {syncText} · {habitatText}
      </span>
    </p>
  );
}
