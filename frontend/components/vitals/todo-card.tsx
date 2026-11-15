import { Gauge } from "lucide-react";
import { lowerFirst } from "@/components/category/format";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { formatTime, untilTime } from "@/lib/format";
import type { DataRequest, MetricKey } from "@/lib/types";
import { MeasurementEntry } from "./measurement-entry";
import { VITALS, vitalLabel } from "./vitals-meta";

/**
 * "À faire aujourd’hui": the vitals measurements still expected today (Figma "À faire").
 * `now` words the delays ("dans 54 min"); client callers pass it (see `useNow`).
 */
export function TodoCard({ requests, now }: { requests: DataRequest[]; now?: string }) {
  const open = requests.filter((r) => r.status === "pending" || r.status === "overdue");
  return (
    <Card className={cn("flex flex-col gap-4", open.length > 0 && "border-caution/35")}>
      <h2 className="text-h2 text-fg">À faire aujourd’hui</h2>
      {open.length === 0 ? (
        <p className="text-body-sm text-fg-2">Aucune mesure vitale n’est attendue pour le moment.</p>
      ) : (
        open.map((r) => {
          const Icon = VITALS[r.metric as MetricKey]?.icon ?? Gauge;
          return (
          <div key={r.id} className="flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <Icon className="size-5 shrink-0 text-caution" aria-hidden />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-body-strong text-fg">Mesurer votre {lowerFirst(vitalLabel(r.metric as MetricKey))}</p>
                <p className="text-caption text-caution">
                  Prévu à {formatTime(r.dueAt)} · {untilTime(r.dueAt, now)}
                </p>
              </div>
            </div>
            {/* Manual entry → POST /me/measurements { requestId } via the offline outbox. */}
            <MeasurementEntry metric={r.metric as MetricKey} requestId={r.id} label="Saisir maintenant" className="w-full" />
          </div>
          );
        })
      )}
      <p className="text-caption text-fg-3">
        Une mesure manquante reste affichée comme une absence, jamais comme une valeur normale.
      </p>
    </Card>
  );
}
