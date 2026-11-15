import { ArrowRight, BookOpen, ChevronDown } from "lucide-react";
import Link from "next/link";
import { HAZARD_BY_ID, RISK_BY_ID, SOURCES, type HazardId, type Risk, type RiskId, type SourceId } from "@/lib/hrp";
import { cn } from "@/lib/cn";
import { HazardLetter, SourceLink } from "./parts";

/** Sources cited by the shown risks, in catalogue order, the HRP risks page first. */
function citedSources(risks: Risk[], hazardIds: readonly HazardId[]): SourceId[] {
  const ids = new Set<SourceId>(["hrp-risks"]);
  if (hazardIds.length) ids.add("hrp-hazards");
  for (const r of risks) {
    for (const f of r.findings) ids.add(f.source);
    for (const s of r.research) ids.add(s.source);
  }
  return (Object.keys(SOURCES) as SourceId[]).filter((id) => ids.has(id));
}

/**
 * "Why we track this": collapsed card at the bottom of a category screen that ties what the
 * screen measures to the NASA HRP risks, with the sourced facts and the related research.
 * Informational only: no status, no judgement on the astronaut's data.
 */
export function WhyWeTrack({
  riskIds,
  hazardIds = [],
  className,
}: {
  riskIds: readonly RiskId[];
  /** RIDGE hazards to recall first (e.g. the closed environment on the Environment screen). */
  hazardIds?: readonly HazardId[];
  className?: string;
}) {
  const risks = riskIds.map((id) => RISK_BY_ID[id]).filter(Boolean);
  if (!risks.length) return null;
  const sources = citedSources(risks, hazardIds);

  return (
    <details className={cn("group @container rounded-lg border border-line-subtle bg-surface", className)}>
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg px-6 py-4 transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <BookOpen className="size-4 shrink-0 text-fg-3" aria-hidden />
        <span className="shrink-0 text-body-strong text-fg">Why we track this</span>
        <span className="min-w-0 flex-1 truncate text-caption text-fg-3 max-sm:hidden">
          {risks.map((r) => r.name).join(" · ")}
        </span>
        <span className="ml-auto shrink-0 text-caption text-fg-3">NASA HRP · CSA</span>
        <ChevronDown className="size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
      </summary>

      <div className="flex flex-col gap-6 border-t border-line-subtle px-6 py-5">
        {hazardIds.length > 0 && (
          <ul className="grid gap-3 @3xl:grid-cols-2">
            {hazardIds.map((id) => {
              const h = HAZARD_BY_ID[id];
              return (
                <li key={id} className="flex items-start gap-3">
                  <HazardLetter hazard={h} />
                  <p className="text-body-sm text-fg-2">
                    <span className="text-body-strong text-fg">{h.name}</span> · {h.summary}
                  </p>
                </li>
              );
            })}
          </ul>
        )}

        <div className={cn("grid gap-x-8 gap-y-6 @3xl:grid-cols-2", risks.length > 2 && "@6xl:grid-cols-3")}>
          {risks.map((r) => (
            <article key={r.id} className="flex flex-col gap-3">
              <div className="flex flex-col gap-0.5">
                <h3 className="text-h3 text-fg">{r.name}</h3>
                <p className="text-caption text-fg-3">
                  NASA HRP risk
                  {/* The official NASA name only when it differs from the short name above. */}
                  {r.nasaName.toLowerCase() !== r.name.toLowerCase() && ` · ${r.nasaName}`}
                </p>
              </div>
              <p className="text-body-sm text-fg-2">{r.summary}</p>
              {r.findings.map((f) => (
                <p key={f.text} className="text-body-sm text-fg-2">
                  {f.text} <span className="text-caption text-fg-3">({SOURCES[f.source].publisher})</span>
                </p>
              ))}
              {r.tracking.kind === "tracked" || r.tracking.kind === "partial" ? (
                <p className="border-l-2 border-line pl-3 text-body-sm text-fg-2">
                  <span className="text-caption-strong text-fg-3">In OrVitals · </span>
                  {r.tracking.inApp}
                </p>
              ) : (
                <p className="border-l-2 border-line pl-3 text-body-sm text-fg-3">Tracked by the medical team, not by OrVitals.</p>
              )}
              {r.research.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <h4 className="text-caption-strong text-fg-3">Ongoing research</h4>
                  <ul className="flex flex-col gap-1">
                    {r.research.map((s) => (
                      <li key={s.name} className="text-body-sm text-fg-2">
                        <span className="text-fg">{s.name}</span>{" "}
                        — {s.summary}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </article>
          ))}
        </div>

        <footer className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-line-subtle pt-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-caption-strong text-fg-3">Sources</span>
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {sources.map((id) => (
                <li key={id}>
                  <SourceLink id={id} />
                </li>
              ))}
            </ul>
          </div>
          <Link
            href="/risks"
            className="inline-flex shrink-0 items-center gap-1.5 text-caption-strong text-fg-2 transition-colors hover:text-fg"
          >
            All mission risks
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </footer>
      </div>
    </details>
  );
}
