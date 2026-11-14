import { RefreshCw } from "lucide-react";
import { formatTime } from "@/lib/format";
import type { ModuleStatus, SyncStatus } from "@/lib/types";

const habitatLabel: Record<ModuleStatus["status"], string> = {
  nominal: "valeurs normales",
  partial: "données partielles",
  offline: "capteur hors ligne",
};

/** Compact station status under the alerts: sync state (offline-first) + cabin summary. */
export function StationLine({ sync, habitat }: { sync: SyncStatus; habitat: ModuleStatus | null }) {
  const syncText = sync.online
    ? `En ligne · dernière synchro ${formatTime(sync.lastSyncAt)} UTC`
    : sync.pendingCount > 0
      ? `Hors ligne : ${sync.pendingCount} données seront synchronisées à la reconnexion`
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
