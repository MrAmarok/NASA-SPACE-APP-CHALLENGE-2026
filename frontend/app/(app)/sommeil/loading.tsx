import { ChartCardBones, HeaderBones, ListCardBones, MetricCardBones, PageBones } from "@/app/_ui/skeletons";

/** V2 · 05 while sleep & mind load: 3 cards, nights chart, questionnaires. */
export default function Loading() {
  return (
    <PageBones label="Chargement du sommeil" className="@container">
      <HeaderBones actions={2} />
      <div className="grid gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <MetricCardBones key={i} />
        ))}
      </div>
      <ChartCardBones height={180} />
      <ListCardBones rows={3} />
    </PageBones>
  );
}
