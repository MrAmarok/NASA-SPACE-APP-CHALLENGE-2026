import { Bone, CardBones, HeaderBones, ListCardBones, PageBones } from "@/app/_ui/skeletons";

/** V2 · 09 while the settings load: tabs, widgets / reminders sections. */
export default function Loading() {
  return (
    <PageBones label="Chargement des paramètres">
      <div className="flex flex-col gap-6">
        <HeaderBones actions={1} />
        <div aria-hidden className="flex animate-pulse gap-2 border-b border-line-subtle pb-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Bone key={i} className="h-8 w-28 rounded-md" />
          ))}
        </div>
        <div className="flex flex-col items-start gap-6 xl:flex-row">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-6">
            <ListCardBones rows={5} />
            <ListCardBones rows={3} />
          </div>
          <CardBones className="w-full xl:w-[360px]" />
        </div>
      </div>
    </PageBones>
  );
}
