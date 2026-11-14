import { CategoryBarChart, ChartHeader, ChartLegend, type CategoryBar } from "@/components/category/chart";
import { provenanceLine, shortSource } from "@/components/category/format";
import { Card } from "@/components/ui/card";
import { formatDayMonth, formatDuration, formatDurationLong } from "@/lib/format";
import type { Forecast, SleepNight } from "@/lib/types";

/** 8 h — top of the plot. */
const MAX_MIN = 480;

/**
 * "Durée de vos nuits": observed nights (grey = within the personal habit, amber = shorter
 * than the personal range), the 3 experimental forecast nights (violet dashed, with their
 * uncertainty band) and the personal habit as a dashed line.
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

  const bars: CategoryBar[] = [
    ...nights.map<CategoryBar>((n) => ({
      key: `observed:${n.date}`,
      value: n.durationMin,
      tone: n.durationMin != null && n.durationMin < personalLowMin ? "caution" : "neutral",
      label: String(new Date(n.date).getUTCDate()),
      title:
        n.durationMin != null
          ? `Nuit du ${formatDayMonth(n.date)} : ${formatDuration(n.durationMin)}`
          : `Nuit du ${formatDayMonth(n.date)} : aucune donnée reçue`,
    })),
    ...forecast.points.map<CategoryBar>((p) => ({
      key: `forecast:${p.at}`,
      value: p.value,
      variant: "forecast",
      range: [p.lower, p.upper],
      label: String(new Date(p.at).getUTCDate()),
      labelTone: "forecast",
      title: `Prévision expérimentale pour la nuit du ${formatDayMonth(p.at)} : ${formatDuration(p.value)} (entre ${formatDuration(p.lower)} et ${formatDuration(p.upper)})`,
    })),
  ];

  return (
    <Card id={id} className="flex scroll-mt-8 flex-col gap-5">
      <ChartHeader
        title="Durée de vos nuits"
        subtitle={`${nights.length} dernières nuits et ${forecast.points.length} nuits prévues · la ligne pointillée est votre habitude (${formatDurationLong(referenceMin)})`}
        provenance={last ? provenanceLine(last.origin, shortSource(last.source)) : undefined}
      />
      <CategoryBarChart
        bars={bars}
        max={MAX_MIN}
        height={180}
        reference={referenceMin}
        gapClassName="gap-3"
        label={`Durée des ${nights.length} dernières nuits et prévision expérimentale des ${forecast.points.length} prochaines`}
      />
      <ChartLegend
        items={[
          { swatch: "fill", color: "bg-line-strong", label: "Nuits habituelles" },
          { swatch: "fill", color: "bg-caution", label: "Nuits plus courtes" },
          {
            swatch: "dashed",
            color: "border-violet bg-violet/8",
            label: `Prévision expérimentale · ± ${uncertainty} min`,
            labelClassName: "text-violet",
          },
          { swatch: "line", label: "Votre habitude" },
        ]}
      />
    </Card>
  );
}
