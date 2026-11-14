import { Bone, CardBones, ChartCardBones, HeaderBones, ListCardBones, PageBones } from "@/app/_ui/skeletons";

/** V2 · 07 while the cabin readings load: air status, metric tiles, radiation + CO₂, modules. */
export default function Loading() {
  return (
    <PageBones label="Chargement de l’environnement">
      <div className="flex flex-col gap-6">
        <HeaderBones actions={1} />
        <CardBones className="flex-row items-center">
          <Bone className="size-3 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Bone className="h-7 w-80 max-w-full" />
            <Bone className="h-4 w-96 max-w-full" />
          </div>
        </CardBones>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <CardBones key={i} className="gap-3">
              <Bone className="h-4 w-20" />
              <Bone className="h-8 w-16" />
              <Bone className="h-3 w-24" />
            </CardBones>
          ))}
        </div>
        <div className="grid gap-6 xl:grid-cols-2">
          <ChartCardBones height={120} />
          <ChartCardBones height={140} />
        </div>
        <ListCardBones rows={4} />
      </div>
    </PageBones>
  );
}
