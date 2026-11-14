import { CardBones, ChartCardBones, HeaderBones, ListCardBones, MetricCardBones, PageBones } from "@/app/_ui/skeletons";

/** V2 · 04 while the vitals load: 4 metric cards, 7-day chart, latest measurements. */
export default function Loading() {
  return (
    <PageBones label="Chargement des vitals" className="@container">
      <HeaderBones actions={2} />
      <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <MetricCardBones key={i} />
        ))}
      </div>
      <ChartCardBones height={200} />
      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,1fr)_360px]">
        <ListCardBones rows={5} />
        <CardBones />
      </div>
    </PageBones>
  );
}
