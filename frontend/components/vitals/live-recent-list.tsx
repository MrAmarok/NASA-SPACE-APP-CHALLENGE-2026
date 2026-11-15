"use client";

import { useMemo } from "react";
import { listTime } from "@/components/category/format";
import { ListRow } from "@/components/category/list";
import { StatusLine } from "@/components/category/metric-card";
import { useLiveRecent, useNow } from "@/lib/live-store";
import type { Measurement, MetricKey, PersonalReference } from "@/lib/types";
import { VITALS, rowStatus, vitalLabel, vitalValue } from "./vitals-meta";

/** Rows shown in "Dernières mesures". */
const ROWS = 5;
/** Live rows join only for the metrics this list shows (the vitals), not sleep, hydration… */
const isVital = (m: Measurement) => m.metric in VITALS;

/**
 * Body of the vitals "Dernières mesures" card: the server's recent measurements, with the
 * vitals received since (WebSocket or a local entry) on top. `references` are the personal
 * ranges of the metrics (server values); `serverNow` is the server's `clockNow()`.
 */
export function LiveRecentList({
  initial,
  references,
  serverNow,
}: {
  initial: Measurement[];
  references: Partial<Record<MetricKey, PersonalReference>>;
  serverNow: string;
}) {
  const head = useMemo(() => initial.slice(0, ROWS), [initial]);
  const rows = useLiveRecent(head, ROWS, isVital);
  const now = useNow(serverNow);

  return (
    <ul>
      {rows.length === 0 && (
        <li className="border-t border-line-subtle py-4 text-body-sm text-fg-3">Aucune mesure reçue pour le moment.</li>
      )}
      {rows.map((m) => {
        const value = vitalValue(m);
        return (
          <ListRow
            key={m.id}
            time={listTime(m.measuredAt, undefined, now)}
            item={vitalLabel(m.metric)}
            value={value ? `${value} ${m.unit}` : "—"}
            status={<StatusLine {...rowStatus(m, references[m.metric])} />}
          />
        );
      })}
    </ul>
  );
}
