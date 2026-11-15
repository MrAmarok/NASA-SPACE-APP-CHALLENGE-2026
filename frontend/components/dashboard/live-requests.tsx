"use client";

import { cn } from "@/lib/cn";
import { useLiveRequests, useNow } from "@/lib/live-store";
import type { DataRequest } from "@/lib/types";
import { openRequests, progressLabel, requestLabel, requestTiming } from "./requests";
import { WidgetCard, WidgetContext } from "./widget-card";
import { WIDGET_META } from "./widget-meta";

/** "Readings to enter" widget: today's requests, updated by the live store. */
export function LivePendingRequestsWidget({ requests: initial, serverNow }: { requests: DataRequest[]; serverNow: string }) {
  const requests = useLiveRequests(initial);
  const now = useNow(serverNow);
  const open = openRequests(requests);
  return (
    <WidgetCard icon={WIDGET_META["pending-requests"].icon} title="Readings to enter" tag="from your reminders">
      {open.length === 0 ? (
        <WidgetContext dot="nominal">Nothing to enter for now</WidgetContext>
      ) : (
        <ul className="flex min-h-0 flex-col gap-1">
          {open.map((r) => {
            const t = requestTiming(r, now);
            return (
              <li key={r.id} className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", t.late ? "bg-caution" : "bg-fg-3")} />
                  <span className="truncate text-body-sm text-fg">
                    {requestLabel(r)}
                    {r.progress ? ` · ${progressLabel(r.progress)}` : ""}
                  </span>
                </span>
                <span className={cn("shrink-0 text-mono-sm", t.late ? "text-caution" : "text-fg-3")}>{t.text}</span>
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
}
