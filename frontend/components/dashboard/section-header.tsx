import type { ReactNode } from "react";

/** Section title + muted meta on the same baseline ("My widgets · 8 widgets · last 7 days"). */
export function SectionHeader({ id, title, meta }: { id?: string; title: ReactNode; meta?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 id={id} className="text-h2 text-fg">
        {title}
      </h2>
      {meta && <p className="text-caption text-fg-3">{meta}</p>}
    </div>
  );
}
