import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";

/** Settings card: title + optional one-line explanation, then rows separated by hairlines. */
export function SettingsSection({
  id,
  tabId,
  title,
  description,
  children,
}: {
  id: string;
  tabId: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card
      id={id}
      role="tabpanel"
      aria-labelledby={tabId}
      tabIndex={-1}
      className="flex scroll-mt-8 flex-col gap-1 focus-visible:outline-offset-4"
    >
      <div className="flex flex-col gap-1 pb-1">
        <h2 className="text-h2 text-fg">{title}</h2>
        {description && <p className="text-body-sm text-fg-2">{description}</p>}
      </div>
      {children}
    </Card>
  );
}

/** One hairline-separated row of a settings card. */
export function SettingsRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <li className={cn("flex items-center gap-4 border-t border-line-subtle py-3", className)}>
      {children}
    </li>
  );
}
