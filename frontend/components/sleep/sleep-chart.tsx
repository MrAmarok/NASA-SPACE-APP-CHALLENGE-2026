import { ChartHeader, ChartLegend } from "@/components/category/chart";
import { provenanceLine, shortSource } from "@/components/category/format";
import { Card } from "@/components/ui/card";
import { formatDurationLong } from "@/lib/format";
import type { Forecast, SleepNight } from "@/lib/types";
import { groupNightsByWeek, SleepWeekBars } from "./week-bars";

/**
 * "Durée de vos nuits": one bar per night, grouped by calendar week (lundi → dimanche) so
 * 7, 14 or 30 nights stay readable. Grey = within the personal habit, amber = shorter than
 * the personal range, violet dashed = the experimental forecast nights with their
 * uncertainty band; each week shows its own mean (solid tick + value under the block) and
 * the personal habit is the dashed line.
 */
export function SleepChart({
  id,
  nights,
  forecast,
  referenceMin,
  personalLowMin,
}: {
  id?: string;
  nights: SleepNight[];
  forecast: Forecast;
  /** Personal habit (30-day mean), e.g. 410 min = 6 h 50. */
  referenceMin: number;
  /** Low bound of the personal range: shorter nights are highlighted. */
  personalLowMin: number;
}) {
  const uncertainty = Math.round(Math.max(0, ...forecast.points.map((p) => (p.upper - p.lower) / 2)));
  const last = nights[nights.length - 1];
  const weeks = groupNightsByWeek(nights, forecast.points);
  const shortNights = nights.filter((n) => n.durationMin != null && n.durationMin < personalLowMin).length;

  return (
    <Card id={id} className="flex scroll-mt-8 flex-col gap-5">
      <ChartHeader
        title="Durée de vos nuits"
        subtitle={`${nights.length} dernières nuits par semaine${
          shortNights ? ` · ${shortNights} plus courte${shortNights > 1 ? "s" : ""} que d’habitude` : ""
        } · votre habitude : ${formatDurationLong(referenceMin)}`}
        provenance={last ? provenanceLine(last.origin, shortSource(last.source)) : undefined}
      />
      <SleepWeekBars
        weeks={weeks}
        referenceMin={referenceMin}
        personalLowMin={personalLowMin}
        height={200}
        label={`Durée des ${nights.length} dernières nuits regroupées par semaine, avec la moyenne de chaque semaine et la prévision expérimentale des ${forecast.points.length} prochaines`}
      />
      <ChartLegend
        items={[
          { swatch: "fill", color: "bg-line-strong", label: "Nuits habituelles" },
          { swatch: "fill", color: "bg-caution", label: "Nuits plus courtes" },
          { swatch: "line", color: "bg-fg", label: "Moyenne de la semaine" },
          { swatch: "dashed-line", label: "Votre habitude" },
          ...(forecast.points.length
            ? [
                {
                  swatch: "dashed" as const,
                  color: "border-violet bg-violet/8",
                  label: `Prévision expérimentale · ± ${uncertainty} min`,
                  labelClassName: "text-violet",
                },
              ]
            : []),
        ]}
      />
    </Card>
  );
}
