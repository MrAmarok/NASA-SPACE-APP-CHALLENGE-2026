"use client";

import { Plus } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Field, inputClasses } from "@/components/ui/dialog";
import { queueWrite, writeStatusMessage, type EnqueueResult } from "@/lib/outbox";
import type { ReminderRule } from "@/lib/types";

const METRICS: { value: ReminderRule["metric"]; label: string }[] = [
  { value: "questionnaire.daily_wellbeing", label: "Fatigue & mood questionnaire" },
  { value: "blood_pressure", label: "Blood pressure" },
  { value: "hydration", label: "Hydration" },
  { value: "sleep_quality", label: "Sleep quality" },
  { value: "body_mass", label: "Body mass" },
  { value: "body_temperature", label: "Body temperature" },
];

const CADENCES: { value: ReminderRule["cadence"]; label: string }[] = [
  { value: "daily", label: "Every day" },
  { value: "every_n_hours", label: "Every N hours" },
  { value: "weekly", label: "Every week" },
  { value: "on_wake", label: "On waking" },
];

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * "Add a reminder": a personal reminder (never a medical protocol), POST /me/reminder-rules
 * through the offline outbox. Times are UTC, like the mission clock. The list shows the new rule
 * once the server answered (refresh after sync).
 */
export function ReminderEditor() {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<ReminderRule["metric"]>("questionnaire.daily_wellbeing");
  const [cadence, setCadence] = useState<ReminderRule["cadence"]>("daily");
  const [time, setTime] = useState("12:00");
  const [weekday, setWeekday] = useState(1);
  const [everyHours, setEveryHours] = useState(3);
  const [from, setFrom] = useState("08:00");
  const [to, setTo] = useState("20:00");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EnqueueResult | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sending) return;
    if (cadence === "every_n_hours" && from >= to) {
      setError("The time window must start before it ends.");
      return;
    }
    setError(null);
    setSending(true);
    const written = await queueWrite("reminder.create", {
      metric,
      cadence,
      label: METRICS.find((m) => m.value === metric)?.label,
      time: cadence === "daily" || cadence === "weekly" ? time : undefined,
      weekday: cadence === "weekly" ? weekday : undefined,
      everyHours: cadence === "every_n_hours" ? everyHours : undefined,
      window: cadence === "every_n_hours" ? { from, to } : undefined,
      isMedicalProtocol: false,
      active: true,
    });
    setSending(false);
    setResult(written);
    if (written.status !== "rejected") setOpen(false);
  }

  const id = (name: string) => `${uid}-${name}`;

  return (
    <div className="flex flex-col gap-1.5">
      <Button
        variant="ghost"
        size="sm"
        leadingIcon={<Plus aria-hidden />}
        className="self-start"
        onClick={() => {
          setError(null);
          setResult(null);
          setOpen(true);
        }}
      >
        Add a reminder
      </Button>
      {result && result.status !== "rejected" && (
        <p role="status" className="px-3 text-caption text-fg-2">
          {writeStatusMessage(result, "Reminder added.")}
        </p>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Add a reminder"
        description="A personal preference: it does not replace a medical protocol. Times are in UTC."
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Reading or questionnaire" htmlFor={id("metric")}>
            <select id={id("metric")} value={metric} onChange={(e) => setMetric(e.target.value as ReminderRule["metric"])} className={inputClasses}>
              {METRICS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Frequency" htmlFor={id("cadence")}>
            <select id={id("cadence")} value={cadence} onChange={(e) => setCadence(e.target.value as ReminderRule["cadence"])} className={inputClasses}>
              {CADENCES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          {cadence === "weekly" && (
            <Field label="Day" htmlFor={id("weekday")}>
              <select id={id("weekday")} value={weekday} onChange={(e) => setWeekday(Number(e.target.value))} className={inputClasses}>
                {WEEKDAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {(cadence === "daily" || cadence === "weekly") && (
            <Field label="Time (UTC)" htmlFor={id("time")}>
              <input id={id("time")} type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={inputClasses} />
            </Field>
          )}
          {cadence === "every_n_hours" && (
            <div className="grid grid-cols-3 gap-3">
              <Field label="Every (h)" htmlFor={id("every")}>
                <input
                  id={id("every")}
                  type="number"
                  min={1}
                  max={24}
                  value={everyHours}
                  onChange={(e) => setEveryHours(Math.min(24, Math.max(1, Number(e.target.value) || 1)))}
                  className={inputClasses}
                />
              </Field>
              <Field label="From" htmlFor={id("from")}>
                <input id={id("from")} type="time" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClasses} />
              </Field>
              <Field label="To" htmlFor={id("to")}>
                <input id={id("to")} type="time" value={to} onChange={(e) => setTo(e.target.value)} className={inputClasses} />
              </Field>
            </div>
          )}
          {(error || result?.status === "rejected") && (
            <p role="alert" className="text-caption text-caution">
              {error ?? "Reminder refused by the mission server: check the time."}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={sending}>
              {sending ? "Saving…" : "Add"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
