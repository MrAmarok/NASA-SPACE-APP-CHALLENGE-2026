import { Bone, CardBones, HeaderBones, ListCardBones, PageBones } from "@/app/_ui/skeletons";

/** V2 · 08 while the medical records load: filters, records list, record detail. */
export default function Loading() {
  return (
    <PageBones label="Chargement de l’historique médical">
      <div className="flex flex-col gap-6">
        <HeaderBones actions={1} />
        <div aria-hidden className="flex animate-pulse flex-wrap items-center justify-between gap-4">
          <div className="flex gap-2">
            {Array.from({ length: 5 }, (_, i) => (
              <Bone key={i} className="h-9 w-24 rounded-md" />
            ))}
          </div>
          <Bone className="h-9 w-[280px] rounded-md" />
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <ListCardBones rows={5} />
          <CardBones className="min-h-[360px]">
            <Bone className="h-6 w-48" />
            <Bone className="h-4 w-64 max-w-full" />
            <Bone className="h-40 w-full rounded-md" />
          </CardBones>
        </div>
      </div>
    </PageBones>
  );
}
