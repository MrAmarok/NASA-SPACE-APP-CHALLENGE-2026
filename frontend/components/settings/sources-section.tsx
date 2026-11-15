import { StatusDot, type Tone } from "@/components/ui/status";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import type { Device } from "@/lib/types";
import { SettingsRow, SettingsSection } from "./settings-section";

const STATE: Record<Device["status"], { tone: Tone; text: string; label: string }> = {
  connected: { tone: "nominal", text: "text-nominal", label: "Connected" },
  weak_signal: { tone: "caution", text: "text-caution", label: "Weak signal" },
  offline: { tone: "missing", text: "text-fg-3", label: "Offline" },
  manual: { tone: "neutral", text: "text-fg-3", label: "Always available" },
};

function deviceSubline(d: Device): string {
  if (d.status === "manual") return "Your answers and readings";
  const origin = d.simulated ? "Simulated" : "Real device";
  return d.lastSeenAt ? `${origin} · last seen ${formatTime(d.lastSeenAt)}` : `${origin} · no data received`;
}

/** Data sources (devices) with their connection state. Read-only. */
export function SourcesSection({ id, devices }: { id: string; devices: Device[] }) {
  const hardware = devices.filter((d) => d.kind !== "manual");
  const allSimulated = hardware.length > 0 && hardware.every((d) => d.simulated);

  return (
    <SettingsSection
      id={id}
      title="Data sources"
      description={allSimulated ? "The devices in this demo are simulated." : undefined}
    >
      <ul className="flex flex-col">
        {devices.map((d) => {
          const state = STATE[d.status];
          return (
            <SettingsRow key={d.id}>
              <StatusDot tone={state.tone} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-body-strong text-fg">{d.label}</span>
                <span className="text-caption text-fg-3">{deviceSubline(d)}</span>
              </div>
              <span className={cn("shrink-0 whitespace-nowrap text-body-sm", state.text)}>
                {state.label}
              </span>
            </SettingsRow>
          );
        })}
      </ul>
    </SettingsSection>
  );
}
