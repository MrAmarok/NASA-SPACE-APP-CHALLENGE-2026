import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Page title block for the signed-in screens: title, one-sentence status, actions on the right. */
export function PageHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-center justify-between gap-4", className)}>
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-h1 text-fg">{title}</h1>
        {subtitle && <div className="text-body-sm text-fg-2">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}

/** Main content column of the signed-in screens (1112 px content, 32 px padding). */
export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto flex w-full max-w-[1176px] flex-col gap-8 p-8", className)}>{children}</div>;
}
