"use client";

import { CircleCheck, Plus } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { lowerFirst } from "@/components/category/format";
import { Dialog, Field, inputClasses } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { liveStore } from "@/lib/live-store";
import { queueWrite, writeStatusMessage, type EnqueueResult } from "@/lib/outbox";
import type { MetricKey } from "@/lib/types";

/**
 * Manually entered measurements (POST /me/measurements through the offline outbox).
 * The bounds only catch typing errors; they are not medical thresholds.
 */
const ENTRY_METRICS = {
  blood_pressure: { label: "Blood pressure", unit: "mmHg" },
  heart_rate: { label: "Heart rate", unit: "bpm", min: 20, max: 250, step: 1 },
  spo2: { label: "O₂ saturation", unit: "%", min: 50, max: 100, step: 1 },
  respiratory_rate: { label: "Breathing rate", unit: "/min", min: 4, max: 60, step: 1 },
  body_temperature: { label: "Body temperature", unit: "°C", min: 30, max: 43, step: 0.1 },
  body_mass: { label: "Body mass", unit: "kg", min: 30, max: 200, step: 0.1 },
  /** Sent as POST /me/hydration (self-reported volume, "Other" of the hydration card). */
  hydration: { label: "Hydration (amount drunk)", unit: "mL", min: 10, max: 2000, step: 10 },
} as const satisfies Partial<Record<MetricKey, { label: string; unit: string; min?: number; max?: number; step?: number }>>;

export type EntryMetric = keyof typeof ENTRY_METRICS;

const isEntryMetric = (m: string): m is EntryMetric => m in ENTRY_METRICS;

/** Default choices of the free entry: the vitals. */
export const VITAL_ENTRY_METRICS: EntryMetric[] = ["blood_pressure", "heart_rate", "spo2", "respiratory_rate", "body_temperature"];

const BP = { systolic: { min: 50, max: 260 }, diastolic: { min: 30, max: 160 } } as const;

function parse(raw: string): number | null {
  const n = Number(raw.replace(",", ".").trim());
  return raw.trim() !== "" && Number.isFinite(n) ? n : null;
}

/**
 * Button + dialog to enter a measurement. With `metric` the form is fixed to that measurement
 * (e.g. the expected blood pressure of a request, `requestId` completes it); without, the user
 * picks one of `metrics` (vitals by default; e.g. ["hydration", "body_mass"] on the activity page).
 */
export function MeasurementEntry({
  metric,
  metrics = VITAL_ENTRY_METRICS,
  requestId,
  label = "Add a reading",
  icon = <Plus aria-hidden />,
  variant,
  size,
  className,
  crew = [],
}: {
  metric?: MetricKey;
  metrics?: EntryMetric[];
  requestId?: string;
  label?: ReactNode;
  icon?: ReactNode;
  variant?: "primary" | "secondary" | "ghost";
  size?: "md" | "sm";
  className?: string;
  crew?: { id: string; name: string }[];
}) {
  const fixed = metric && isEntryMetric(metric) ? metric : null;
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [astronautId, setAstronautId] = useState("");
  const [chosen, setChosen] = useState<EntryMetric>(fixed ?? metrics[0] ?? "blood_pressure");
  const [value, setValue] = useState("");
  const [systolic, setSystolic] = useState("");
  const [diastolic, setDiastolic] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<EnqueueResult | null>(null);

  const current = fixed ?? chosen;
  const meta = ENTRY_METRICS[current];

  function reset() {
    setAstronautId("");
    setValue("");
    setSystolic("");
    setDiastolic("");
    setError(null);
    setResult(null);
    setSending(false);
  }

  function openDialog() {
    reset();
    setOpen(true);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sending) return;
    const measuredAt = new Date().toISOString();
    const base = {
      origin: "manual" as const,
      source: { kind: "manual" as const, label: "Manual entry" },
      quality: "valid" as const,
      measuredAt,
      requestId,
      ...(astronautId ? { astronautId } : {}),
    };
    if (current === "hydration") {
      const m = ENTRY_METRICS.hydration;
      const v = parse(value);
      if (v == null || v < m.min || v > m.max) {
        setError(`Enter a volume between ${m.min} and ${m.max} mL.`);
        return;
      }
      setError(null);
      setSending(true);
      const written = await queueWrite("hydration", { volumeMl: Math.round(v), drink: "Water", at: measuredAt, requestId });
      if (requestId && (written.status === "sent" || written.status === "queued")) liveStore.completeRequest(requestId, measuredAt);
      setSending(false);
      setResult(written);
      if (written.status === "sent") setTimeout(() => setOpen(false), 1200);
      return;
    }
    let payload;
    if (current === "blood_pressure") {
      const s = parse(systolic);
      const d = parse(diastolic);
      if (s == null || d == null || s < BP.systolic.min || s > BP.systolic.max || d < BP.diastolic.min || d > BP.diastolic.max || d >= s) {
        setError("Check both values (systolic, then diastolic, in mmHg).");
        return;
      }
      payload = { ...base, metric: current, value: s, components: { systolic: s, diastolic: d }, unit: meta.unit };
    } else {
      const m = ENTRY_METRICS[current];
      const v = parse(value);
      if (v == null || v < m.min || v > m.max) {
        setError(`Enter a value between ${m.min} and ${m.max} ${m.unit}.`);
        return;
      }
      payload = { ...base, metric: current, value: v, unit: m.unit };
    }
    setError(null);
    setSending(true);
    const written = await queueWrite("measurement", payload);
    if (written.status === "sent" || written.status === "queued") {
      // Shown right away on this device; the server's echo (measurement.created) is deduped by the store.
      if (!astronautId) liveStore.applyMeasurement({ ...payload, id: written.clientId, astronautId: "", receivedAt: measuredAt });
      // The request it answers leaves "To do" at once, offline too.
      if (requestId) liveStore.completeRequest(requestId, measuredAt);
    }
    setSending(false);
    setResult(written);
    if (written.status === "sent") setTimeout(() => setOpen(false), 1200);
  }

  const id = (name: string) => `${uid}-${name}`;

  return (
    <>
      <Button variant={variant} size={size} className={className} leadingIcon={icon} onClick={openDialog}>
        {label}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={fixed ? `Enter ${lowerFirst(meta.label)}` : typeof label === "string" ? label : "Add a reading"}
        description="Manual entry, saved on this device, then synced with the mission server."
      >
        {result && result.status !== "rejected" ? (
          <div className="flex flex-col gap-4">
            <p
              role="status"
              className={cn(
                "flex items-center gap-3 rounded-md border p-4 text-body-strong text-fg",
                result.status === "sent" ? "border-nominal/30 bg-nominal/10" : "border-line-subtle bg-surface-2",
              )}
            >
              <CircleCheck className="size-[18px] shrink-0 text-nominal" aria-hidden />
              {writeStatusMessage(result, "Reading saved.")}
            </p>
            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            {crew.length > 0 && !requestId && (
              <Field label="Astronaut" htmlFor={id("astronaut")}>
                <select id={id("astronaut")} className={inputClasses} value={astronautId} disabled={sending} onChange={(e) => setAstronautId(e.target.value)}>
                  <option value="">Myself</option>
                  {crew.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                </select>
              </Field>
            )}
            {!fixed && (
              <Field label="Reading" htmlFor={id("metric")}>
                <select
                  id={id("metric")}
                  value={chosen}
                  onChange={(e) => {
                    setChosen(e.target.value as EntryMetric);
                    setError(null);
                  }}
                  className={inputClasses}
                >
                  {metrics.map((m) => (
                    <option key={m} value={m}>
                      {ENTRY_METRICS[m].label}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {current === "blood_pressure" ? (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Systolic (mmHg)" htmlFor={id("sys")}>
                  <input
                    id={id("sys")}
                    inputMode="numeric"
                    autoFocus
                    value={systolic}
                    onChange={(e) => setSystolic(e.target.value)}
                    placeholder="118"
                    className={inputClasses}
                  />
                </Field>
                <Field label="Diastolic (mmHg)" htmlFor={id("dia")}>
                  <input
                    id={id("dia")}
                    inputMode="numeric"
                    value={diastolic}
                    onChange={(e) => setDiastolic(e.target.value)}
                    placeholder="76"
                    className={inputClasses}
                  />
                </Field>
              </div>
            ) : (
              <Field label={`Value (${meta.unit})`} htmlFor={id("value")}>
                <input
                  id={id("value")}
                  inputMode="decimal"
                  autoFocus
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className={inputClasses}
                />
              </Field>
            )}
            {(error || result?.status === "rejected") && (
              <p role="alert" className="text-caption text-caution">
                {error ?? "Reading refused by the mission server. Check the value."}
              </p>
            )}
            <p className="text-caption text-fg-3">Timestamped now · source: self-reported (manual entry).</p>
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={sending}>
                {sending ? "Saving…" : "Save"}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}
