import type { ReactNode } from "react";
import { WidgetCard, WidgetContext, WidgetValue } from "@/components/dashboard/widget-card";
import { WIDGET_META } from "@/components/dashboard/widget-meta";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import type { WidgetId } from "@/lib/types";

/*
 * Explicit absences, used by the screens when the mission server answers but has no data
 * yet for a section (route not implemented, nothing recorded). Never a fake value.
 */

/** Card with a title and a dashed "nothing received" area (charts, lists, status cards). */
export function EmptyCard({
  title,
  children,
  height = 140,
  className,
}: {
  title: ReactNode;
  children: ReactNode;
  height?: number;
  className?: string;
}) {
  return (
    <Card className={cn("flex flex-col gap-4", className)}>
      <h2 className="text-h2 text-fg">{title}</h2>
      <p
        className="flex items-center justify-center rounded-md border border-dashed border-line px-6 text-center text-body-sm text-fg-3"
        style={{ minHeight: height }}
      >
        {children}
      </p>
    </Card>
  );
}

/** Dashboard widget without data: same frame as the catalog widget, explicit absence. */
export function EmptyWidget({ id, title, children }: { id: WidgetId; title: string; children: ReactNode }) {
  return (
    <WidgetCard icon={WIDGET_META[id].icon} title={title} tag="aucune source">
      <WidgetValue value={null} />
      <WidgetContext dot="missing" muted keepWhenEditing>
        {children}
      </WidgetContext>
    </WidgetCard>
  );
}
