import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { ProvenanceTag, StatusDot, type Tone } from "@/components/ui/status";
import { cn } from "@/lib/cn";

/** Status sentence colour (Figma StatusDot V2): amber/red for attention, muted for an absence. */
const statusText: Record<Tone, string> = {
  nominal: "text-fg-2",
  info: "text-fg-2",
  neutral: "text-fg-2",
  forecast: "text-violet",
  caution: "text-caution",
  critical: "text-critical",
  missing: "text-fg-3",
};

export type StatusInfo = { tone: Tone; label: ReactNode };

/** Coloured dot + plain-language sentence ("Dans votre plage habituelle", "Aucune valeur reçue"). */
export function StatusLine({ tone, label, className }: StatusInfo & { className?: string }) {
  return (
    <StatusDot tone={tone} className={className} labelClassName={cn("text-caption-strong", statusText[tone])}>
      {label}
    </StatusDot>
  );
}

/** Card label row: 18 px icon + label (Figma MetricCard V2 "Top"). */
export function MetricLabel({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-fg-2">
      {icon && <span className="shrink-0 [&_svg]:size-[18px]">{icon}</span>}
      <h2 className="truncate text-body-strong">{children}</h2>
    </div>
  );
}

/** Big mono value + muted unit, baseline-aligned. */
export function MetricValue({
  value,
  unit,
  size = "xl",
  className,
}: {
  value: ReactNode;
  unit?: ReactNode;
  size?: "xl" | "lg";
  className?: string;
}) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-1.5">
      <span className={cn(size === "xl" ? "text-value-xl" : "text-value-lg", "text-fg", className)}>{value}</span>
      {unit && <span className="text-body text-fg-3">{unit}</span>}
    </p>
  );
}

/** V2 metric card: label, big value + unit, plain-language status, discreet provenance. */
export function MetricCard({
  icon,
  label,
  value,
  unit,
  valueClassName,
  status,
  provenance,
  children,
  className,
}: {
  icon?: ReactNode;
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  valueClassName?: string;
  status?: StatusInfo;
  provenance?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("flex flex-col gap-3", className)}>
      <MetricLabel icon={icon}>{label}</MetricLabel>
      <MetricValue value={value} unit={unit} className={valueClassName} />
      {status && <StatusLine {...status} />}
      {children}
      {provenance && <ProvenanceTag variant="text">{provenance}</ProvenanceTag>}
    </Card>
  );
}
