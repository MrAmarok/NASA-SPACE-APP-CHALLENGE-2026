"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Field, inputClasses } from "@/components/ui/dialog";
import { formatNumber } from "@/lib/format";
import type { EnvironmentThreshold } from "@/lib/types";
import { THRESHOLD_LABELS, THRESHOLD_UNITS } from "./thresholds-meta";

/** Metrics a doctor may validate, with their reading labels (lib/mock keeps the same ones). */
const METRICS = Object.entries(THRESHOLD_LABELS) as [keyof typeof THRESHOLD_LABELS, string][];

/**
 * "Alert thresholds — to be validated by the medical team": the onboard doctor astronaut
 * does it here. Validating one metric replaces its previous range; the mission API keeps
 * who validated it and when.
 */
export function ThresholdEditor({
  missionId,
  thresholds,
  onChange,
}: {
  missionId: string;
  thresholds: EnvironmentThreshold[];
  onChange: (thresholds: EnvironmentThreshold[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<string>(METRICS[0][0]);
  const [low, setLow] = useState("");
  const [high, setHigh] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const current = thresholds.find((t) => t.metric === metric);

  function selectMetric(next: string) {
    setMetric(next);
    const existing = thresholds.find((t) => t.metric === next);
    setLow(existing ? String(existing.low) : "");
    setHigh(existing ? String(existing.high) : "");
    setNote(existing?.note ?? "");
    setMessage("");
  }

  function openDialog() {
    setOpen(true);
    selectMetric(thresholds[0]?.metric ?? METRICS[0][0]);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const lo = Number(low);
    const hi = Number(high);
    if (!low.trim() || !high.trim() || !Number.isFinite(lo) || !Number.isFinite(hi) || lo >= hi) {
      setMessage("Enter valid bounds with low < high.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/astra/missions/${encodeURIComponent(missionId)}/thresholds`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ metric, low: lo, high: hi, ...(note.trim() ? { note: note.trim() } : {}) }),
      });
      const data = response.ok
        ? (await response.json()) as { threshold: EnvironmentThreshold }
        : null;
      if (!response.ok || !data?.threshold) throw new Error("Threshold could not be saved. A doctor account and an online connection are required.");
      onChange([...thresholds.filter((t) => t.metric !== metric), data.threshold]);
      setMessage("Threshold validated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save the threshold.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(metric: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/astra/missions/${encodeURIComponent(missionId)}/thresholds/${encodeURIComponent(metric)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Threshold could not be withdrawn. A doctor account and an online connection are required.");
      onChange(thresholds.filter((t) => t.metric !== metric));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to withdraw the threshold.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button variant="secondary" onClick={openDialog}>Validate alert thresholds</Button>
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="Validate alert thresholds"
      description="Set the safe range of an environment metric for the mission. The validated range and your name are kept; validating again replaces the previous one."
    >
      <form onSubmit={save} className="flex flex-col gap-4">
        <Field label="Metric" htmlFor="threshold-metric">
          <select id="threshold-metric" className={inputClasses} value={metric} disabled={busy} onChange={(e) => selectMetric(e.target.value)}>
            {METRICS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        {current && (
          <p className="text-caption text-fg-3">
            Currently validated by {current.validatedBy}: {formatNumber(current.low)} – {formatNumber(current.high)} (validated {new Date(current.validatedAt).toLocaleDateString()})
          </p>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field label={`Low bound (${THRESHOLD_UNITS[metric] ?? ""})`} htmlFor="threshold-low">
            <input id="threshold-low" className={inputClasses} type="number" step="any" required value={low} disabled={busy} onChange={(e) => setLow(e.target.value)} />
          </Field>
          <Field label={`High bound (${THRESHOLD_UNITS[metric] ?? ""})`} htmlFor="threshold-high">
            <input id="threshold-high" className={inputClasses} type="number" step="any" required value={high} disabled={busy} onChange={(e) => setHigh(e.target.value)} />
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="threshold-note">
          <input id="threshold-note" className={inputClasses} maxLength={500} placeholder="Reference or justification" value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {message && <p role="status">{message}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Please wait…" : "Save threshold"}</Button>
      </form>
      {thresholds.length > 0 && (
        <div className="mt-4 flex flex-col gap-2 border-t border-line-subtle pt-4">
          <p className="text-caption-strong text-fg-3">Validated thresholds</p>
          {thresholds.map((threshold) => (
            <div key={threshold.id} className="flex items-center justify-between gap-3">
              <span className="text-body-sm text-fg-2">
                {THRESHOLD_LABELS[threshold.metric as keyof typeof THRESHOLD_LABELS] ?? threshold.metric}
                {" · "}{formatNumber(threshold.low)} – {formatNumber(threshold.high)}
              </span>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => remove(threshold.metric)}>Withdraw</Button>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  </>;
}
