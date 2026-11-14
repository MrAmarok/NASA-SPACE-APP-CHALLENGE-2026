import { FaceSlightlySmiling } from "lucide-react";
import { dayMoment } from "@/components/category/format";
import { MetricLabel } from "@/components/category/metric-card";
import { Card } from "@/components/ui/card";
import { SegmentScale } from "@/components/ui/progress";
import { ProvenanceTag } from "@/components/ui/status";

type Wellbeing = { fatigue: number | null; mood: number | null; stress: number | null; declaredAt: string };

/**
 * Self-reported scales (1–5). Only the unfavourable end of each scale is shown in amber
 * (high fatigue or stress, low mood); this is a visual emphasis, not a medical threshold.
 */
const SCALES = [
  { key: "fatigue", label: "Fatigue", attention: (v: number) => v >= 4 },
  { key: "mood", label: "Humeur", attention: (v: number) => v <= 2 },
  { key: "stress", label: "Stress", attention: (v: number) => v >= 4 },
] as const;

/** "Comment vous sentez-vous": fatigue / humeur / stress of the last questionnaire. */
export function WellbeingCard({ wellbeing }: { wellbeing: Wellbeing }) {
  return (
    <Card className="flex flex-col gap-3">
      <MetricLabel icon={<FaceSlightlySmiling aria-hidden />}>Comment vous sentez-vous</MetricLabel>
      {SCALES.map((s) => {
        const value = wellbeing[s.key];
        return (
          <div key={s.key} className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-body-sm text-fg">{s.label}</span>
            <SegmentScale
              value={value}
              tone={value != null && s.attention(value) ? "caution" : "info"}
              label={value != null ? `${s.label} : ${value} sur 5` : `${s.label} : non renseigné`}
              className="min-w-0 flex-1 [&>span]:h-2"
            />
            <span className={value != null ? "shrink-0 text-mono text-fg" : "shrink-0 text-mono text-fg-3"}>
              {value != null ? `${value}/5` : "—"}
            </span>
          </div>
        );
      })}
      <ProvenanceTag variant="text">1 = faible · 5 = élevé · déclaré {dayMoment(wellbeing.declaredAt)}</ProvenanceTag>
    </Card>
  );
}
