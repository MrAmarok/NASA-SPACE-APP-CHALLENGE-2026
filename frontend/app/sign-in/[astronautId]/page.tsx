import { ArrowLeft, Lock } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppHeaderBones } from "@/app/_ui/skeletons";
import { PinForm } from "@/components/identification/pin-form";
import { AppHeader } from "@/components/layout/app-header";
import { Avatar } from "@/components/layout/brand";
import { ButtonLink } from "@/components/ui/button";
import { getCrewCodesForBuild, getCrewMember } from "@/lib/api";

/** Build time: live crew codes when the mission server answers, the demo crew otherwise (never empty). */
export async function generateStaticParams() {
  const codes = await getCrewCodesForBuild();
  return codes.map((astronautId) => ({ astronautId }));
}

/** V2 · 02 — Sign in (PIN). */
export default function IdentificationPage({ params }: PageProps<"/sign-in/[astronautId]">) {
  return (
    <div className="relative isolate flex min-h-screen flex-col">
      <div aria-hidden className="page-backdrop pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px]" />
      <Suspense fallback={<AppHeaderBones />}>
        <AppHeader />
      </Suspense>
      <main className="relative flex flex-1 flex-col items-center justify-center gap-6 px-6 py-20">
        <ButtonLink
          href="/"
          variant="ghost"
          leadingIcon={<ArrowLeft aria-hidden />}
          className="absolute left-7 top-6"
        >
          Back to crew
        </ButtonLink>

        <Suspense fallback={<IdentificationSkeleton />}>
          <IdentificationDetails params={params} />
        </Suspense>

        <p className="flex items-center gap-1 text-body-sm text-fg-3">
          Not you?
          <Link href="/" className="text-body-strong text-accent hover:underline">
            Switch profile
          </Link>
        </p>
      </main>
    </div>
  );
}

async function IdentificationDetails({ params }: Pick<PageProps<"/sign-in/[astronautId]">, "params">) {
  const { astronautId } = await params;
  const member = await getCrewMember(astronautId);
  if (!member) notFound();
  const { astronaut } = member;

  return (
    <section
      aria-labelledby="identification-title"
      className="flex w-full max-w-[440px] flex-col items-center gap-8 rounded-xl border border-line-subtle bg-surface p-10"
    >
      <div className="flex w-full flex-col items-center gap-3 text-center">
        <Avatar initials={astronaut.initials} size="lg" round className="mb-1" />
        <h1 id="identification-title" className="text-h1 text-fg">
          Hello, {astronaut.firstname}
        </h1>
        <p className="text-body text-fg-2">Enter your PIN to open your dashboard.</p>
      </div>

      <PinForm astronautId={astronaut.id} />

      <p className="flex items-center justify-center gap-1.5 text-caption text-fg-3">
        <Lock className="size-3.5" aria-hidden />
        Also works offline
      </p>
    </section>
  );
}

function IdentificationSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading sign-in"
      className="flex min-h-[522px] w-full max-w-[440px] flex-col items-center gap-8 rounded-xl border border-line-subtle bg-surface p-10"
    >
      <div aria-hidden className="flex w-full animate-pulse flex-col items-center gap-4">
        <div className="size-[88px] rounded-full bg-line-subtle" />
        <div className="h-8 w-40 rounded bg-line-subtle" />
        <div className="h-10 w-full rounded bg-line-subtle" />
        <div className="mt-8 h-14 w-full rounded bg-line-subtle" />
        <div className="mt-4 h-10 w-full rounded bg-line-subtle" />
        <div className="h-4 w-48 rounded bg-line-subtle" />
      </div>
    </div>
  );
}
