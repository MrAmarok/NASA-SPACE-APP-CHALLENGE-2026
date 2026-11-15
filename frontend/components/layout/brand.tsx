import Image from "next/image";
import { cn } from "@/lib/cn";

// Trimmed artwork (public/branding): 2037 × 524.
const LOGO_RATIO = 524 / 2037;

/**
 * Shared OrVitals branding for the dashboard sidebar and app header. The light-ink artwork
 * is shown on the dark theme, the original one on the light theme (switched by CSS on
 * <html data-theme>, so the server HTML already matches).
 */
export function Logo({ width = 188, className }: { width?: number; className?: string }) {
  const height = Math.round(width * LOGO_RATIO);
  return (
    <div className={cn("flex min-w-0 flex-col items-start gap-1", className)}>
      <Image
        src="/branding/orvitals-logo-dark.png"
        alt="OrVitals"
        width={width}
        height={height}
        className="h-auto max-w-full light:hidden"
        unoptimized
      />
      <Image
        src="/branding/orvitals-logo.png"
        alt="OrVitals"
        width={width}
        height={height}
        className="hidden h-auto max-w-full light:block"
        unoptimized
      />
      <span className="text-label-sm text-fg-2">Crew health monitor</span>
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
