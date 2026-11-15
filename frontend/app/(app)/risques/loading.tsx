import { Bone, CardBones, HeaderBones, ListCardBones, PageBones } from "@/app/_ui/skeletons";

/** "Risques de mission" while the live readings load: intro, five hazards, three risk lists. */
export default function Loading() {
  return (
    <PageBones label="Chargement des risques de mission">
      <HeaderBones actions={0} />
      <Bone className="h-4 w-[560px] max-w-full animate-pulse" />
      <div className="grid gap-px overflow-hidden rounded-lg border border-line-subtle bg-line-subtle md:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <CardBones key={i} className="gap-3 rounded-none border-0 p-5">
            <Bone className="h-5 w-32" />
            <Bone className="h-3 w-full" />
            <Bone className="h-3 w-24" />
          </CardBones>
        ))}
      </div>
      <ListCardBones rows={6} />
      <ListCardBones rows={5} />
      <ListCardBones rows={1} />
    </PageBones>
  );
}
