import { Orbit } from "lucide-react";
import { cn } from "@/lib/cn";

/** ASTRA logo: hairline mark + wordmark. */
export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className="flex size-[34px] items-center justify-center rounded-sm border border-line-strong text-accent">
        <Orbit className="size-[18px]" strokeWidth={1.75} aria-hidden />
      </span>
      <span className="flex flex-col">
        <span className="text-h3 tracking-[0.18em] text-fg">ASTRA</span>
        <span className="text-label-sm text-fg-3">Crew health monitor</span>
      </span>
    </div>
  );
}

const sizes = {
  sm: "size-8 text-caption-strong",
  md: "size-12 text-h3",
  lg: "size-[88px] text-h1",
} as const;

/** Initials avatar. `round` for the V2 crew cards / identification, rounded-square elsewhere. */
export function Avatar({
  initials,
  size = "md",
  round = false,
  ring,
  className,
}: {
  initials: string;
  size?: keyof typeof sizes;
  round?: boolean;
  ring?: "accent" | "caution" | "critical";
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center border bg-surface-3 text-fg",
        round ? "rounded-full" : "rounded-sm",
        ring === "accent" ? "border-2 border-accent" : ring === "caution" ? "border-caution" : ring === "critical" ? "border-critical" : "border-line-strong",
        sizes[size],
        className,
      )}
    >
      {initials}
    </span>
  );
}
