"use client";

import { useLiveRequests, useNow } from "@/lib/live-store";
import type { DataRequest } from "@/lib/types";
import { TodoCard } from "./todo-card";
import { VITALS } from "./vitals-meta";

/**
 * "À faire aujourd’hui" kept up to date by the live store (`request.updated`): completed
 * requests leave, new vitals requests join. `serverNow` is the server's `clockNow()`.
 */
export function LiveTodoCard({ initial, serverNow }: { initial: DataRequest[]; serverNow: string }) {
  const requests = useLiveRequests(initial);
  const now = useNow(serverNow);
  return <TodoCard requests={requests.filter((r) => r.metric in VITALS)} now={now} />;
}
