"use client";

import { BellRing } from "lucide-react";
import { useState } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { CountBadge, StatusDot } from "@/components/ui/status";
import type { Severity } from "@/lib/types";

export type MissionAlertRow = {
  id: string;
  severity: Exclude<Severity, "nominal">;
  /** Crew member first name. */
  member: string;
  /** Plain-language sentence, already cased for "First name — …". */
  summary: string;
  /** Relative time, e.g. "8 min ago". */
  time: string;
};

const MAX_LINES = 3;

/** "Important alerts" (V2): at most 3 plain-language lines, "See all" expands the rest. */
export function MissionAlertsCard({ rows }: { rows: MissionAlertRow[] }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? rows : rows.slice(0, MAX_LINES);
  const hasMore = rows.length > MAX_LINES;
  const hasCritical = rows.some((row) => row.severity === "critical");

  return (
    <Card className="flex w-full flex-col gap-3">
      <CardHeader
        icon={<BellRing aria-hidden />}
        title="Important alerts"
        meta={
          rows.length > 0 ? (
            <CountBadge tone={hasCritical ? "critical" : "caution"}>
              {rows.length}
              <span className="sr-only"> active</span>
            </CountBadge>
          ) : undefined
        }
        action={
          hasMore ? (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls="mission-alerts"
              onClick={() => setExpanded((v) => !v)}
              className="text-body-strong text-accent hover:underline"
            >
              {expanded ? "Show less" : "See all"}
            </button>
          ) : null
        }
      />
      {rows.length === 0 ? (
        <p className="text-body text-fg-3">No active alerts.</p>
      ) : (
        <ul id="mission-alerts" className="-mx-3 flex flex-col gap-0.5">
          {visible.map((row) => (
            <li key={row.id} className="flex items-center gap-3 rounded-md px-3 py-2 transition-colors hover:bg-surface-2/70">
              <StatusDot tone={row.severity} />
              <p className="min-w-0 flex-1 truncate text-body text-fg-2">
                <span className="sr-only">{row.severity === "critical" ? "Priority: " : "To watch: "}</span>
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
