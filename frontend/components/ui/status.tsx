import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { DataOrigin, Severity } from "@/lib/types";

export type Tone = Severity | "info" | "forecast" | "neutral" | "missing";

const dotTone: Record<Tone, string> = {
  nominal: "bg-nominal",
  caution: "bg-caution",
  critical: "bg-critical",
  info: "bg-accent",
  forecast: "bg-violet",
  neutral: "bg-fg-3",
  missing: "border border-fg-3 bg-transparent",
};

export const textTone: Record<Tone, string> = {
  nominal: "text-nominal",
  caution: "text-caution",
  critical: "text-critical",
  info: "text-accent",
  forecast: "text-violet",
  neutral: "text-fg-2",
  missing: "text-fg-3",
};

/** Coloured dot + plain-language label ("Tout va bien", "Sommeil à surveiller"). */
export function StatusDot({
  tone,
  children,
  className,
  labelClassName = "text-body-sm text-fg",
}: {
  tone: Tone;
  children?: ReactNode;
  className?: string;
  labelClassName?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dotTone[tone])} />
      {children && <span className={labelClassName}>{children}</span>}
    </span>
  );
}

const originLabel: Record<DataOrigin, string> = {
  manual: "Déclarée",
  simulated_device: "Simulée",
  real_device: "Mesurée",
  historical_dataset: "Historique",
  derived: "Calculée",
  predicted: "Prédite",
};

export function originToLabel(origin: DataOrigin) {
  return originLabel[origin];
}

/**
 * Discreet provenance marker required by the docs (measured / declared / simulated / predicted).
 * `variant="tag"` = hairline box; `variant="text"` = inline caption ("Simulée · montre · il y a 30 s").
 */
export function ProvenanceTag({
  origin,
  children,
  variant = "tag",
  className,
}: {
  origin?: DataOrigin;
  children?: ReactNode;
  variant?: "tag" | "text";
  className?: string;
}) {
  const content = children ?? (origin ? originLabel[origin] : null);
  if (variant === "text") {
    return <span className={cn("text-caption text-fg-3", className)}>{content}</span>;
  }
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm border border-line px-1.5 py-0.5 text-caption text-fg-3",
        origin === "predicted" && "border-violet/40 text-violet",
        className,
      )}
    >
      {content}
    </span>
  );
}

/** Small count bubble used in the sidebar and section titles. */
export function CountBadge({ children, tone = "caution" }: { children: ReactNode; tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-label-sm",
        tone === "caution" && "bg-caution/16 text-caution",
        tone === "critical" && "bg-critical/16 text-critical",
        tone === "neutral" && "bg-surface-3 text-fg-2",
        tone === "info" && "bg-accent/16 text-accent",
      )}
    >
      {children}
    </span>
  );
}
