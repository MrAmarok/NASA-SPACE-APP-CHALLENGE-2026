import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ProvenanceTag, textTone, type Tone } from "@/components/ui/status";
import { cn } from "@/lib/cn";

/*
 * Simplified V2 widget (Figma "Widget / …" in V2 · 03): title + discreet provenance,
 * big value, a small chart or progress, one context line.
 *
 * Edit-mode adjustments are pure CSS, driven by the grid wrapper (`group/dash` +
 * `data-editing`): the provenance tag and footer links are hidden (the drag / remove
 * controls sit there) and the context line is hidden on narrow widgets, as in V2 · 03b.
 * The card is a size container so short / narrow sizes can drop secondary lines.
 */

const EDIT_HIDDEN = "group-data-[editing=true]/dash:hidden";

export function WidgetCard({
  icon: Icon,
  title,
  tag,
  forecast = false,
  children,
  className,
}: {
  icon: LucideIcon;
  title: string;
  /** Provenance in plain words: "simulated", "self-reported", "calculated", "experimental"… */
  tag: string;
  /** Forecast widgets get the violet "experimental" tag. */
  forecast?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "widget-card flex h-full flex-col gap-3 overflow-hidden rounded-lg border border-line-subtle bg-surface px-6 py-5 transition-colors [container-type:size]",
        "group-hover/item:border-line group-data-[editing=true]/dash:border-accent/35",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 group-data-[editing=true]/dash:pr-12">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="size-4 shrink-0 text-fg-2" strokeWidth={1.75} aria-hidden />
          <h3 className="truncate text-body-sm text-fg-2">{title}</h3>
        </div>
        <ProvenanceTag variant="text" className={cn("shrink-0 whitespace-nowrap", forecast && "text-violet", EDIT_HIDDEN)}>
          {tag}
        </ProvenanceTag>
      </div>
      {children}
    </div>
  );
}

/** Big mono value + unit ("74 bpm"). `null` renders an explicit absence, never a fake value. */
export function WidgetValue({
  value,
  unit,
  tone,
  className,
}: {
  value: ReactNode | null;
  unit?: ReactNode;
  tone?: "caution" | "muted" | "dim";
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 items-baseline gap-1.5 whitespace-nowrap", className)}>
      <span
        className={cn(
          "widget-value text-value-xl",
          value == null || tone === "muted" ? "text-fg-3" : tone === "caution" ? "text-caution" : tone === "dim" ? "text-fg-2" : "text-fg",
        )}
      >
        {value ?? "—"}
      </span>
      {unit && <span className="truncate text-body text-fg-3">{unit}</span>}
    </div>
  );
}

const dotBg: Record<Tone, string> = {
  nominal: "bg-nominal",
  caution: "bg-caution",
  critical: "bg-critical",
  info: "bg-accent",
  forecast: "bg-violet",
  neutral: "bg-fg-3",
  missing: "border border-fg-3",
};

/**
 * One context line under the value. Colored text only for caution / critical; otherwise
 * secondary (or muted) text with an optional status dot.
 */
export function WidgetContext({
  children,
  dot,
  icon: Icon,
  tone,
  muted = false,
  keepWhenEditing = false,
  hideWhenShort = false,
}: {
  children: ReactNode;
  dot?: Tone;
  icon?: LucideIcon;
  tone?: "caution" | "critical";
  muted?: boolean;
  /** Keep the line in edit mode even on narrow widgets (sleep, forecast…). */
  keepWhenEditing?: boolean;
  /** Drop the line when the widget is resized below 4 rows. */
  hideWhenShort?: boolean;
}) {
  return (
    <p
      className={cn(
        "flex min-w-0 items-center gap-1.5 text-caption",
        tone ? textTone[tone] : muted ? "text-fg-3" : "text-fg-2",
        !keepWhenEditing && "group-data-[editing=true]/dash:@max-[24rem]:hidden",
        hideWhenShort && "[@container(max-height:300px)]:hidden",
      )}
    >
      {Icon ? (
        <Icon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
      ) : (
        dot && <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", dotBg[dot])} />
      )}
      <span className="min-w-0 truncate">{children}</span>
    </p>
  );
}

/** Accent text that reads as a link; the whole card is already the link in reading mode. */
export function WidgetMore({ children }: { children: ReactNode }) {
  return <span className={cn("shrink-0 text-caption-strong text-accent", EDIT_HIDDEN)}>{children}</span>;
}
