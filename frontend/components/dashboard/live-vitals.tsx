"use client";

import type { ReactNode } from "react";
import { Sparkline } from "@/components/charts/charts";
import { formatTime, relativeTime } from "@/lib/format";
import { useLiveLatest, useLiveRecent, useNow } from "@/lib/live-store";
import type { LatestValue, Measurement, MetricKey, WidgetId } from "@/lib/types";
import { formatWhen, provenance } from "./format";
import { WidgetCard, WidgetContext, WidgetValue } from "./widget-card";
import { WIDGET_META } from "./widget-meta";

/*
 * Live vital widgets of the dashboard: the server renders them with request-time values,
 * then the live store (WebSocket) replaces the value, its provenance and its context line.
 * The period statistics stay server-rendered and come in as `stats`.
 */

/** Stable "no initial list" for `useLiveRecent` (its memo depends on the array identity). */
const NO_MEASUREMENTS: Measurement[] = [];
/** Window of the store's recent measurements scanned for the sparkline. */
const RECENT_SCAN = 50;

/** "Dans votre zone habituelle" / above / below — or an explicit absence. */
function ReferenceContext({ value, within, now }: { value: LatestValue | undefined; within: string; now: string }) {
  if (!value || value.value == null || value.quality === "missing") {
    return (
      <WidgetContext dot="missing" muted>
        Aucune mesure récente
      </WidgetContext>
    );
  }
  if (value.quality === "suspect") {
    return (
      <WidgetContext dot="caution" tone="caution">
        Mesure à confirmer
      </WidgetContext>
    );
  }
  if (value.position === "within") return <WidgetContext dot="nominal">{within}</WidgetContext>;
  if (value.position === "above" || value.position === "below") {
    return (
      <WidgetContext dot="caution" tone="caution">
        {value.position === "above" ? "Au-dessus" : "En dessous"} de votre zone habituelle
      </WidgetContext>
    );
  }
  return (
    <WidgetContext dot="neutral" muted>
      Mesurée {relativeTime(value.measuredAt, now)}
    </WidgetContext>
  );
}

function MiniTrend({ values, label, unit }: { values: number[] | undefined; label: string; unit: string }) {
  if (!values || values.length < 2) return null;
  return (
    <div className="w-[112px] shrink-0 @max-[20rem]:hidden">
      <Sparkline values={values} height={28} label={label} unit={unit} />
    </div>
  );
}

/**
 * Server sparkline + the valid readings of `metric` received since the server's latest one
 * (oldest first), keeping the server's window length so the line slides.
 */
function useLiveHistory(metric: MetricKey, history: number[] | undefined, initial: LatestValue | undefined) {
  const recent = useLiveRecent(NO_MEASUREMENTS, RECENT_SCAN);
  const since = initial ? Date.parse(initial.measuredAt) || 0 : 0;
  const fresh = recent
    .filter((m) => m.metric === metric && m.quality === "valid" && m.value != null && (Date.parse(m.measuredAt) || 0) > since)
    .map((m) => m.value as number)
    .reverse();
  if (fresh.length === 0) return history;
  const base = history ?? [];
  return [...base, ...fresh].slice(-Math.max(base.length, fresh.length));
}

export function LiveVitalWidget({
  id,
  metric,
  title,
  initial,
  unit,
  history,
  within,
  serverNow,
  stats,
}: {
  id: WidgetId;
  metric: MetricKey;
  title: string;
  /** Latest value at request time. */
  initial: LatestValue | undefined;
  unit: string;
  history: number[] | undefined;
  within: string;
  /** Server `clockNow()`, for the relative times. */
  serverNow: string;
  /** Period statistics, rendered on the server. */
  stats: ReactNode;
}) {
  const value = useLiveLatest(metric, initial);
  const values = useLiveHistory(metric, history, initial);
  const now = useNow(serverNow);
  return (
    <WidgetCard icon={WIDGET_META[id].icon} title={title} tag={value ? provenance(value.origin) : "aucune source"}>
      <div className="flex items-center justify-between gap-3">
        <WidgetValue value={value?.value ?? null} unit={unit} />
        <MiniTrend values={values} label={`${title}, dernières mesures`} unit={unit} />
      </div>
      <ReferenceContext value={value} within={within} now={now} />
      {stats}
    </WidgetCard>
  );
}

export function LiveBloodPressureWidget({ initial, serverNow }: { initial: LatestValue | undefined; serverNow: string }) {
  const value = useLiveLatest("blood_pressure", initial);
  const now = useNow(serverNow);
  const c = value?.components;
  const reading = value?.value != null && c ? `${c.systolic}/${c.diastolic}` : null;
  return (
    <WidgetCard icon={WIDGET_META["blood-pressure"].icon} title="Tension artérielle" tag={value ? provenance(value.origin) : "aucune source"}>
      {/* A new measure is due: the last reading is shown dimmed, as in the design. */}
      <WidgetValue value={reading} unit="mmHg" tone={value?.nextExpectedAt ? "dim" : undefined} />
      {value?.nextExpectedAt ? (
        <WidgetContext icon={WIDGET_META["pending-requests"].icon} tone="caution">
          Nouvelle mesure à {formatTime(value.nextExpectedAt)}
        </WidgetContext>
      ) : value ? (
        <WidgetContext muted>Mesurée {formatWhen(value.measuredAt, now)}</WidgetContext>
      ) : (
        <WidgetContext dot="missing" muted>
          Aucune mesure récente
        </WidgetContext>
      )}
    </WidgetCard>
  );
}
