import { ExternalLink } from "lucide-react";
import { SOURCES, type Hazard, type SourceId } from "@/lib/hrp";
import { cn } from "@/lib/cn";

/** RIDGE letter in a hairline square (R, I, D, G, E); the hazard name is its accessible label. */
export function HazardLetter({ hazard, className }: { hazard: Hazard; className?: string }) {
  return (
    <span
      title={hazard.name}
      className={cn(
        "inline-flex size-6 shrink-0 items-center justify-center rounded-sm border border-line text-mono-sm text-fg-2",
        className,
      )}
    >
      <span aria-hidden>{hazard.letter}</span>
      <span className="sr-only">{hazard.name}</span>
    </span>
  );
}

/** External source link: publisher + page title, small and muted (`compact`: "Source: NASA" only). */
export function SourceLink({ id, compact = false, className }: { id: SourceId; compact?: boolean; className?: string }) {
  const s = SOURCES[id];
  return (
    <a
      href={s.url}
      target="_blank"
      rel="noreferrer"
      className={cn("inline-flex items-center gap-1 text-caption text-fg-3 transition-colors hover:text-fg-2", className)}
    >
      {compact ? (
        <span title={s.label}>
          Source: <span className="text-caption-strong text-fg-2">{s.publisher}</span>
        </span>
      ) : (
        <>
          <span className="text-caption-strong text-fg-2">{s.publisher}</span>
          <span>{s.label}</span>
        </>
      )}
      <ExternalLink className="size-3 shrink-0" aria-hidden />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
