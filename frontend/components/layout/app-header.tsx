import { WifiOff } from "lucide-react";
import { ThemeSwitch } from "@/components/theme/theme-switch";
import { getMission, getSyncStatus } from "@/lib/api";
import { clockNow, formatTime, missionElapsed } from "@/lib/format";
import { Logo } from "./brand";

/** V2 top bar used before sign-in (crew selection, sign-in). */
export async function AppHeader() {
  const [mission, sync] = await Promise.all([getMission(), getSyncStatus()]);
  const { days } = missionElapsed(mission.startedAt);
  return (
    <header className="flex h-16 items-center justify-between px-10">
      <Logo width={164} />
      <p className="text-body-sm text-fg-2">
        Mission {mission.name} · Day {days}
      </p>
      <div className="flex items-center gap-4">
        {!sync.online && (
          <span className="inline-flex items-center gap-2 rounded-md bg-surface-2 px-3 py-2">
            <WifiOff className="size-3.5 text-caution" aria-hidden />
            <span className="text-caption-strong text-caution">Offline</span>
            <span className="text-caption text-fg-2">· {sync.pendingCount} {sync.pendingCount === 1 ? "item" : "items"} to sync</span>
          </span>
        )}
        <span className="text-body-sm text-fg-2">{formatTime(clockNow())} UTC</span>
        <ThemeSwitch />
      </div>
    </header>
  );
}
