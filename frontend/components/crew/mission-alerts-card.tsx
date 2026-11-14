"use client";

import { useState } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { StatusDot } from "@/components/ui/status";
import type { Severity } from "@/lib/types";

export type MissionAlertRow = {
  id: string;
  severity: Exclude<Severity, "nominal">;
  /** Crew member first name. */
  member: string;
  /** Plain-language sentence, already cased for "Prénom — …". */
  summary: string;
  /** Relative time, e.g. "il y a 8 min". */
  time: string;
};

const MAX_LINES = 3;

/** "Alertes importantes" (V2): at most 3 plain-language lines, "Tout voir" expands the rest. */
export function MissionAlertsCard({ rows }: { rows: MissionAlertRow[] }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? rows : rows.slice(0, MAX_LINES);
  const hasMore = rows.length > MAX_LINES;

  return (
    <Card className="flex w-full flex-col gap-4">
      <CardHeader
        title="Alertes importantes"
        meta={rows.length > 0 ? `${rows.length} en cours` : undefined}
        action={
          hasMore ? (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls="mission-alerts"
              onClick={() => setExpanded((v) => !v)}
              className="text-body-strong text-accent hover:underline"
            >
              {expanded ? "Voir moins" : "Tout voir"}
            </button>
          ) : null
        }
      />
      {rows.length === 0 ? (
        <p className="text-body text-fg-3">Aucune alerte en cours.</p>
      ) : (
        <ul id="mission-alerts" className="flex flex-col gap-4">
          {visible.map((row) => (
            <li key={row.id} className="flex items-center gap-3">
              <StatusDot tone={row.severity} />
              <p className="min-w-0 flex-1 truncate text-body text-fg-2">
                <span className="sr-only">{row.severity === "critical" ? "Prioritaire : " : "À surveiller : "}</span>
                <span className="text-body-strong text-fg">{row.member}</span> — {row.summary}
              </p>
              <span className="shrink-0 text-caption text-fg-3">{row.time}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
