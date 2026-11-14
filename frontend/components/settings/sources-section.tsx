import { StatusDot, type Tone } from "@/components/ui/status";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import type { Device } from "@/lib/types";
import { SettingsRow, SettingsSection } from "./settings-section";

/** Grammatical gender of the device noun, for "Simulée · vue à" vs "Simulé · vu à". */
const FEMININE: Partial<Record<Device["kind"], true>> = { watch: true };

const STATE: Record<Device["status"], { tone: Tone; text: string; masc: string; fem: string }> = {
  connected: { tone: "nominal", text: "text-nominal", masc: "Connecté", fem: "Connectée" },
  weak_signal: { tone: "caution", text: "text-caution", masc: "Signal faible", fem: "Signal faible" },
  offline: { tone: "missing", text: "text-fg-3", masc: "Hors ligne", fem: "Hors ligne" },
  manual: { tone: "neutral", text: "text-fg-3", masc: "Toujours dispo.", fem: "Toujours dispo." },
};

function deviceSubline(d: Device): string {
  if (d.status === "manual") return "Vos réponses et mesures";
  const f = FEMININE[d.kind] ? "e" : "";
  const origin = d.simulated ? `Simulé${f}` : `Réel${f ? "le" : ""}`;
  return d.lastSeenAt ? `${origin} · vu${f} à ${formatTime(d.lastSeenAt)}` : `${origin} · aucune donnée reçue`;
}

/** Data sources (devices) with their connection state. Read-only. */
export function SourcesSection({ id, tabId, devices }: { id: string; tabId: string; devices: Device[] }) {
  const hardware = devices.filter((d) => d.kind !== "manual");
  const allSimulated = hardware.length > 0 && hardware.every((d) => d.simulated);

  return (
    <SettingsSection
      id={id}
      tabId={tabId}
      title="Sources de données"
      description={allSimulated ? "Les appareils de cette démo sont simulés." : undefined}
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
                {FEMININE[d.kind] ? state.fem : state.masc}
              </span>
            </SettingsRow>
          );
        })}
      </ul>
    </SettingsSection>
  );
}
