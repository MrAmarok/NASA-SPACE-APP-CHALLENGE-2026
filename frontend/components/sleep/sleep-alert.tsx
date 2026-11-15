import { TrendingDown } from "lucide-react";
import { provenanceLine, shortSource } from "@/components/category/format";
import { ButtonLink } from "@/components/ui/button";
import { ProvenanceTag } from "@/components/ui/status";
import { formatDurationLong, relativeTime } from "@/lib/format";
import type { Alert } from "@/lib/types";

/**
 * The single highlighted point of the screen (Figma sleep alert): a plain-language
 * trend, compared with the personal habit, explicitly not a diagnosis, with one action.
 */
export function SleepAlert({ alert, actionHref }: { alert: Alert; actionHref: string }) {
  const ev = alert.evidence;
  const days = ev ? Number.parseInt(ev.window, 10) : Number.NaN;
  const title = Number.isFinite(days) ? `Your nights have been getting shorter for ${days} days` : alert.summary;

  return (
    <section
      aria-label="Item to watch"
      className="flex flex-wrap items-center gap-5 rounded-lg border border-caution/35 bg-caution/8 p-6"
    >
      <TrendingDown className="size-7 shrink-0 text-caution" aria-hidden />
      <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1.5">
        <h2 className="text-h2 text-fg">{title}</h2>
        <p className="text-body text-fg-2">
          {ev && `On average ${formatDurationLong(ev.observed)}, versus ${formatDurationLong(ev.reference)} usually. `}
          This is not a diagnosis: if it continues, talk to the medical team.
        </p>
        <ProvenanceTag variant="text">
          {provenanceLine(
            alert.origin,
            shortSource(alert.source),
            alert.kind === "experimental_trend" && "experimental trend",
            relativeTime(alert.raisedAt),
          )}
        </ProvenanceTag>
      </div>
      <ButtonLink href={actionHref} variant="secondary">
        View my nights
      </ButtonLink>
    </section>
  );
}
