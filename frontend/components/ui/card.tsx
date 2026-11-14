import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/cn";

/** Rounded surface card (radius/lg, padding 24, hairline border) — V2 base container. */
export function Card({ className, ...props }: ComponentPropsWithoutRef<"section">) {
  return (
    <section
      className={cn("rounded-lg border border-line-subtle bg-surface p-6", className)}
      {...props}
    />
  );
}

/** Card title row: small icon + title on the left, optional actions on the right. */
export function CardHeader({
  icon,
  title,
  meta,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  meta?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <div className="flex min-w-0 items-center gap-2">
        {icon && <span className="shrink-0 text-fg-2 [&_svg]:size-4">{icon}</span>}
        <h2 className="truncate text-h3 text-fg">{title}</h2>
        {meta && <span className="shrink-0 text-caption text-fg-3">{meta}</span>}
      </div>
      {action}
    </div>
  );
}
