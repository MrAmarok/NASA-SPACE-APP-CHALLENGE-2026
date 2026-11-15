import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/*
 * Loading skeletons of the streamed screens (Suspense fallbacks / loading.tsx). They mirror
 * the card grid of each screen so nothing jumps when the data arrives. Private folder
 * (`_ui`): not a route.
 */

/** One pulsing placeholder block. */
export function Bone({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block rounded bg-line-subtle", className)} />;
}

/** Card surface (same box as components/ui/card) with pulsing content. */
export function CardBones({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <div aria-hidden className={cn("flex animate-pulse flex-col gap-4 rounded-lg border border-line-subtle bg-surface p-6", className)}>
      {children ?? (
        <>
          <Bone className="h-4 w-32" />
          <Bone className="h-9 w-24" />
          <Bone className="h-3 w-40" />
        </>
      )}
    </div>
  );
}

/** Metric card: label, big value, status and provenance lines. */
export function MetricCardBones({ className }: { className?: string }) {
  return (
    <CardBones className={className}>
      <Bone className="h-4 w-28" />
      <Bone className="h-10 w-24" />
      <Bone className="h-3 w-36" />
      <Bone className="h-3 w-24" />
    </CardBones>
  );
}

/** Chart card: header line, plot area, legend. */
export function ChartCardBones({ height = 200, className }: { height?: number; className?: string }) {
  return (
    <CardBones className={className}>
      <div className="flex items-start justify-between gap-6">
        <div className="flex flex-col gap-2">
          <Bone className="h-5 w-56" />
          <Bone className="h-3 w-72 max-w-full" />
        </div>
        <Bone className="h-3 w-24" />
      </div>
      <span aria-hidden className="block w-full rounded-md bg-line-subtle/60" style={{ height }} />
      <Bone className="h-3 w-64 max-w-full" />
    </CardBones>
  );
}

/** List card: title row then `rows` lines. */
export function ListCardBones({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <CardBones className={className}>
      <div className="flex items-center justify-between">
        <Bone className="h-5 w-40" />
        <Bone className="h-4 w-28" />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-t border-line-subtle pt-4">
          <Bone className="h-3 w-12" />
          <Bone className="h-3 flex-1" />
          <Bone className="h-3 w-16" />
        </div>
      ))}
    </CardBones>
  );
}

/** Title block of a signed-in screen (PageHeader / CategoryHeader). */
export function HeaderBones({ actions = 2 }: { actions?: number }) {
  return (
    <div aria-hidden className="flex animate-pulse flex-wrap items-center justify-between gap-4">
      <div className="flex flex-col gap-2">
        <Bone className="h-8 w-64" />
        <Bone className="h-4 w-80 max-w-full" />
      </div>
      <div className="flex gap-3">
        {Array.from({ length: actions }, (_, i) => (
          <Bone key={i} className="h-10 w-36 rounded-md" />
        ))}
      </div>
    </div>
  );
}

/** Content column of the signed-in screens (same box as PageContainer) with a screen-reader status. */
export function PageBones({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-label={label} className={cn("mx-auto flex w-full max-w-[1176px] flex-col gap-8 p-8", className)}>
      {children}
    </div>
  );
}

/** Sidebar of the signed-in screens while the profile loads. */
export function SidebarBones() {
  return (
    <aside
      role="status"
      aria-label="Chargement du profil"
      className="sticky top-0 flex h-screen w-[264px] shrink-0 animate-pulse flex-col gap-5 border-r border-line-subtle bg-surface px-4 py-5"
    >
      <Bone className="h-8 w-28" />
      <div aria-hidden className="flex items-center gap-3 rounded-lg bg-surface-2 p-3">
        <Bone className="size-9 rounded-md" />
        <div className="flex flex-1 flex-col gap-2">
          <Bone className="h-4 w-32" />
          <Bone className="h-3 w-20" />
        </div>
      </div>
      <div aria-hidden className="flex flex-col gap-2 pt-2">
        {Array.from({ length: 7 }, (_, i) => (
          <Bone key={i} className="h-9 w-full rounded-md" />
        ))}
      </div>
      <div className="flex-1" />
      <Bone className="h-9 w-full rounded-md" />
      <Bone className="h-4 w-32" />
    </aside>
  );
}

/** Top bar of the crew / identification screens (AppHeader) while the mission loads. */
export function AppHeaderBones() {
  return (
    <div role="status" aria-label="Chargement de la mission" className="flex h-16 animate-pulse items-center justify-between px-10">
      <Bone className="h-7 w-28" />
      <Bone className="h-4 w-44" />
      <Bone className="h-4 w-20" />
    </div>
  );
}
