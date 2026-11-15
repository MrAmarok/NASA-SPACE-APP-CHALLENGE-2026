"use client";

import { useMemo } from "react";
import { relativeTime } from "@/lib/format";
import { useIdleRefresh } from "@/lib/idle-refresh";
import { sortAlerts, useLiveAlerts, useLiveConnection, useNow } from "@/lib/live-store";
import type { Alert } from "@/lib/types";
import { MissionAlertsCard, type MissionAlertRow } from "./mission-alerts-card";

/**
 * Mission-wide socket of the public crew screen (no sidebar there): every crew member's
 * alerts and the habitat readings. Mount it once on the page.
 */
export function LiveMissionConnection({ missionId }: { missionId: string }) {
  // Events feed the cards directly; after a long outage some may have been missed: one
  // refresh of the route, once the user is idle (as the signed-in sidebar does).
  const refreshWhenIdle = useIdleRefresh();
  useLiveConnection({ missionId, onResync: refreshWhenIdle });
  return null;
}

/** "Sommeil plus court…" → "sommeil plus court…" after the "Prénom —" prefix; keeps "SpO₂", "CO₂"… */
function lowerFirst(sentence: string) {
  const rest = (sentence.split(" ")[0] ?? "").slice(1);
  if (rest !== rest.toLocaleLowerCase("fr-FR")) return sentence;
  return sentence.charAt(0).toLocaleLowerCase("fr-FR") + sentence.slice(1);
}

/**
 * "Alertes importantes" of the crew screen, live: new alerts of any crew member join,
 * resolved ones leave. `firstNames`: astronaut code → first name. `serverNow`: the server's
 * `clockNow()`, for the relative times.
 */
export function LiveMissionAlertsCard({
  alerts,
  firstNames,
  serverNow,
}: {
  alerts: Alert[];
  firstNames: Record<string, string>;
  serverNow: string;
}) {
  const active = useLiveAlerts(alerts, undefined, serverNow);
  const now = useNow(serverNow);
  const rows = useMemo(
    (): MissionAlertRow[] =>
      sortAlerts(active).map((a) => ({
        id: a.id,
        severity: a.severity,
        member: firstNames[a.astronautId] ?? a.astronautId,
        summary: lowerFirst(a.summary),
        time: relativeTime(a.raisedAt, now),
      })),
    [active, firstNames, now],
  );
  return <MissionAlertsCard rows={rows} />;
}
