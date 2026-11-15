"use client";

import { useLiveAlerts, useLiveRequests, useNow } from "@/lib/live-store";
import type { Alert, DataRequest } from "@/lib/types";
import { TodoStrip } from "./todo-strip";

/**
 * "À faire aujourd'hui" fed by the live store: alerts that get resolved leave, new alerts of
 * the signed-in astronaut join, request states follow `request.updated`.
 */
export function LiveTodoStrip({
  alerts: initialAlerts,
  requests: initialRequests,
  astronautId,
  serverNow,
}: {
  alerts: Alert[];
  requests: DataRequest[];
  /** Code of the signed-in astronaut ("AX-01"): only their new alerts join the strip. */
  astronautId: string;
  /** Server `clockNow()`, for "En retard de …". */
  serverNow: string;
}) {
  const alerts = useLiveAlerts(initialAlerts, (a) => a.astronautId === astronautId, serverNow);
  const requests = useLiveRequests(initialRequests);
  const now = useNow(serverNow);
  return <TodoStrip alerts={alerts} requests={requests} now={now} />;
}
