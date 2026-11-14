import { Bone, CardBones, HeaderBones, MetricCardBones, PageBones } from "@/app/_ui/skeletons";

/** V2 · 03 while the personal data loads: header, "À faire aujourd'hui", widget grid. */
export default function Loading() {
  return (
    <PageBones label="Chargement du tableau de bord">
      <HeaderBones actions={2} />
      <CardBones>
        <Bone className="h-5 w-48" />
        <div className="grid gap-3 md:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Bone key={i} className="h-20 rounded-md" />
          ))}
        </div>
      </CardBones>
      <div className="grid gap-4 md:grid-cols-12">
        <MetricCardBones className="h-[176px] md:col-span-3" />
        <MetricCardBones className="h-[176px] md:col-span-3" />
        <CardBones className="md:col-span-6 md:row-span-2">
          <Bone className="h-4 w-24" />
          <Bone className="h-9 w-32" />
          <Bone className="min-h-[160px] flex-1 rounded-md" />
        </CardBones>
        <MetricCardBones className="h-[176px] md:col-span-3" />
        <MetricCardBones className="h-[176px] md:col-span-3" />
      </div>
    </PageBones>
  );
}
