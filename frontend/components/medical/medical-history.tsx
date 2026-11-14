"use client";

import { Search } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/cn";
import { medicalTypeLabels } from "@/lib/mock/medical";
import type { MedicalRecord } from "@/lib/types";
import { ExamCard } from "./exam-card";
import { normalize } from "./format";
import { RecordDetail } from "./record-detail";

const ALL = "Tout";
/** Filter groups in display order ("Imagerie" also covers pre-flight reference exams). */
const GROUPS = [...new Set(Object.values(medicalTypeLabels))];

function searchText(r: MedicalRecord): string {
  return normalize(
    [r.title, r.summary, r.sourceLabel, r.author, medicalTypeLabels[r.type], ...(r.results ?? []).map((x) => x.parameter)].join(" "),
  );
}

/** Filter chips + search + exam list + detail of the selected exam (all client-side). */
export function MedicalHistory({ records, online }: { records: MedicalRecord[]; online: boolean }) {
  const [group, setGroup] = useState<string>(ALL);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(records[0]?.id ?? null);
  const detailId = useId();
  const searchId = useId();

  const q = normalize(query.trim());
  const matching = q ? records.filter((r) => searchText(r).includes(q)) : records;
  const counts = new Map<string, number>([[ALL, matching.length]]);
  for (const r of matching) {
    const g = medicalTypeLabels[r.type];
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  const visible = group === ALL ? matching : matching.filter((r) => medicalTypeLabels[r.type] === group);
  const selected = visible.find((r) => r.id === selectedId) ?? visible[0] ?? null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div role="group" aria-label="Filtrer par type d’examen" className="flex flex-wrap gap-2">
          {[ALL, ...GROUPS].map((g) => {
            const active = g === group;
            return (
              <button
                key={g}
                type="button"
                aria-pressed={active}
                onClick={() => setGroup(g)}
                className={cn(
                  "flex items-center gap-1.5 rounded-md border px-4 py-2 transition-colors",
                  active ? "border-transparent bg-surface-3" : "border-line hover:bg-surface-2",
                )}
              >
                <span className={cn("text-body-sm", active ? "text-fg" : "text-fg-2")}>{g}</span>
                <span className={cn("text-mono-sm", active ? "text-fg-2" : "text-fg-3")}>{counts.get(g) ?? 0}</span>
              </button>
            );
          })}
        </div>

        <div className="flex h-9 w-full items-center gap-2 rounded-md border border-line bg-surface px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent sm:w-[280px]">
          <Search className="size-4 shrink-0 text-fg-3" aria-hidden />
          <label htmlFor={searchId} className="sr-only">
            Rechercher un examen
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un examen"
            className="min-w-0 flex-1 bg-transparent text-body-sm text-fg placeholder:text-fg-3 focus:outline-none"
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line p-8 text-center text-body-sm text-fg-3">
          {q ? `Aucun examen ne correspond à « ${query.trim()} ».` : "Aucun examen dans cette catégorie."}
        </p>
      ) : (
        <div className="flex flex-col items-start gap-6 lg:flex-row">
          <ul aria-label="Examens" className="flex w-full shrink-0 flex-col gap-3 lg:w-[420px]">
            {visible.map((r) => (
              <li key={r.id}>
                <ExamCard
                  record={r}
                  selected={r.id === selected?.id}
                  onSelect={() => setSelectedId(r.id)}
                  controls={detailId}
                />
              </li>
            ))}
          </ul>
          {selected && (
            <div className="w-full min-w-0 flex-1 lg:sticky lg:top-8">
              <RecordDetail key={selected.id} id={detailId} record={selected} online={online} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
