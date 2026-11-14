import { CardBones, ChartCardBones, HeaderBones, ListCardBones, MetricCardBones, PageBones } from "@/app/_ui/skeletons";

/** V2 · 06 while activity loads: exercise / hydration / recovery, 14-day chart, sessions. */
export default function Loading() {
  return (
    <PageBones label="Chargement de l’activité" className="@container">
      <HeaderBones actions={2} />
      <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <MetricCardBones key={i} />
        ))}
      </div>
      <ChartCardBones height={160} />
      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,1fr)_300px]">
        <ListCardBones rows={3} />
        <CardBones />
      </div>
    </PageBones>
  );
}
