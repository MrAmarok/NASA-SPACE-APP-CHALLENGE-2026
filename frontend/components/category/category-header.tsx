import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Header of the V2 category screens (Figma "Header"): breadcrumb, Display/32 title,
 * one-sentence status whose attention part is shown in amber, actions on the right.
 *
 * Local variant of components/layout/PageHeader, which has no breadcrumb and uses H1/24.
 */
export function CategoryHeader({
  title,
  summary,
  attention,
  actions,
}: {
  title: string;
  /** Neutral part of the status sentence, e.g. "3 mesures sur 4 à jour". */
  summary: ReactNode;
  /** Part that needs attention (amber), e.g. "pression artérielle attendue à 15:00". */
  attention?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <nav aria-label="Fil d’Ariane" className="flex items-center gap-2 text-caption text-fg-3">
          <Link href="/dashboard" className="transition-colors hover:text-fg-2">
            Vue d’ensemble
          </Link>
          <span aria-hidden>›</span>
          <span aria-current="page">{title}</span>
        </nav>
        <h1 className="text-display text-fg">{title}</h1>
        <p className="text-body text-fg-2">
          {summary}
          {attention && (
            <>
              {" · "}
              <span className="text-body-strong text-caution">{attention}</span>
            </>
          )}
        </p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}
