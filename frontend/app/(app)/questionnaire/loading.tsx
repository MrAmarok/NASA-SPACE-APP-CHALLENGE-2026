import { Bone, CardBones, PageBones } from "@/app/_ui/skeletons";

/** V2 · 10 while the questionnaire loads: breadcrumb, title, questions card. */
export default function Loading() {
  return (
    <PageBones label="Chargement du questionnaire">
      <div aria-hidden className="flex animate-pulse flex-col gap-2">
        <Bone className="h-4 w-56" />
        <Bone className="h-8 w-72" />
        <Bone className="h-4 w-64" />
      </div>
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
        <CardBones className="gap-6 p-8">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex flex-col gap-3">
              <Bone className="h-5 w-80 max-w-full" />
              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 5 }, (_, j) => (
                  <Bone key={j} className="h-12 rounded-md" />
                ))}
              </div>
            </div>
          ))}
          <Bone className="h-10 w-40 self-end rounded-md" />
        </CardBones>
      </div>
    </PageBones>
  );
}
