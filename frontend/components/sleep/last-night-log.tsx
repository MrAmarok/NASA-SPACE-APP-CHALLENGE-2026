"use client";

import { Check, Moon, Pencil } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/status";
import { cn } from "@/lib/cn";
import { NightEditForm } from "./night-edit-form";
import { canConfirm, dayTitle, editLabel, LOG_STATUS, NightTimes, SCHEDULE_HREF, SLEEP_LOG_ID } from "./sleep-log";
import { useSleepLog } from "./sleep-log-context";

/*
 * Top of the Sleep page: last night's hours, to confirm or correct without scrolling down to
 * "Log your nights". Same actions and same state as that card (sleep-log-context.tsx): a
 * suggestion from the usual hours (Confirm / Adjust), a watch measurement (Confirm as it was /
 * Correct) or an entry (Edit). Earlier nights still to confirm are one link away.
 */

const TITLE = {
  unconfirmed: "Confirm last night's sleep",
  measured: "Confirm last night's sleep",
  confirmed: "Last night logged",
  adjusted: "Last night logged",
} as const;

export function LastNightLog() {
  const { rows, unconfirmed, usual, suggestion, record } = useSleepLog();
  const [editing, setEditing] = useState(false);
  const row = rows[0];
  if (!row) return null;

  const meta = LOG_STATUS[row.status];
  const pending = canConfirm(row);
  const earlier = unconfirmed.filter((r) => r.day !== row.day).length;

  return (
    <section
      aria-label="Last night's sleep"
      className={cn(
        "flex flex-col gap-3 rounded-lg border bg-surface px-5 py-4",
        pending ? "border-accent/40" : "border-line-subtle",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Moon aria-hidden className={cn("size-5 shrink-0", pending ? "text-accent" : "text-fg-3")} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-body-strong text-fg">
            {TITLE[row.status]} <span className="text-caption text-fg-3">· {dayTitle(row.day)}</span>
          </span>
          <span className="text-body">
            <NightTimes row={row} />
          </span>
        </div>
        <StatusDot tone={meta.tone} labelClassName="text-caption-strong text-fg-2">
          {meta.label}
        </StatusDot>
        {!editing && (
          <div className="flex gap-2">
            {canConfirm(row) && (
              <Button size="sm" leadingIcon={<Check aria-hidden />} onClick={() => record(row.day, row.night!, { confirm: true })}>
                Confirm
              </Button>
            )}
            <Button size="sm" variant="secondary" leadingIcon={<Pencil aria-hidden />} onClick={() => setEditing(true)}>
              {editLabel(row.status)}
            </Button>
          </div>
        )}
      </div>

      {row.note && !editing && <p className="text-caption text-fg-3">{row.note}</p>}

      {editing && (
        <NightEditForm
          day={row.day}
          night={row.night}
          suggestion={suggestion}
          onSave={(night) => {
            record(row.day, night);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      )}

      {(earlier > 0 || !usual) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-caption">
          {earlier > 0 && (
            <a href={`#${SLEEP_LOG_ID}`} className="text-caption-strong text-accent hover:underline">
              {earlier} earlier night{earlier > 1 ? "s" : ""} to confirm
            </a>
          )}
          {!usual && (
            <Link href={SCHEDULE_HREF} className="text-caption-strong text-accent hover:underline">
              Set your usual hours
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
