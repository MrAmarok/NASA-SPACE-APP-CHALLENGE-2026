"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Field, inputClasses } from "@/components/ui/dialog";
import type { Measurement } from "@/lib/types";

type Member = { id: string; name: string; measurements: Measurement[] };

export function CrewVitalsEditor() {
  const [open, setOpen] = useState(false);
  const [crew, setCrew] = useState<Member[]>([]);
  const [memberId, setMemberId] = useState("");
  const [readingId, setReadingId] = useState("");
  const [value, setValue] = useState("");
  const [diastolic, setDiastolic] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const member = crew.find((m) => m.id === memberId);
  const reading = member?.measurements.find((m) => m.id === readingId);

  function selectReading(id: string, measurements = member?.measurements ?? []) {
    const selected = measurements.find((m) => m.id === id);
    setReadingId(id);
    setValue(selected?.value == null ? "" : String(selected.value));
    setDiastolic(String(selected?.components?.diastolic ?? ""));
    setReason("");
    setMessage("");
  }

  async function load() {
    setOpen(true); setBusy(true); setMessage(""); setCrew([]);
    try {
      const response = await fetch("/api/astra/me/crew-vitals", { cache: "no-store" });
      if (!response.ok) throw new Error("Crew vitals could not be loaded. A doctor account and an online connection are required.");
      const data = await response.json() as { crew: Member[] };
      setCrew(data.crew); setMemberId(data.crew[0]?.id ?? "");
      selectReading(data.crew[0]?.measurements[0]?.id ?? "", data.crew[0]?.measurements);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to load crew vitals."); }
    finally { setBusy(false); }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!reading || busy) return;
    setBusy(true); setMessage("");
    try {
      const numeric = Number(value);
      const dia = Number(diastolic);
      if (!value.trim() || !Number.isFinite(numeric) || !reason.trim() ||
        (reading.metric === "blood_pressure" && (!diastolic.trim() || !Number.isFinite(dia) || dia <= 0 || dia >= numeric))) {
        throw new Error("Enter valid values and a reason for the correction.");
      }
      const response = await fetch(`/api/astra/me/crew-vitals/${encodeURIComponent(memberId)}/${encodeURIComponent(readingId)}`, {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ value: numeric, reason: reason.trim(),
          ...(reading.metric === "blood_pressure" ? { components: { systolic: numeric, diastolic: dia } } : {}),
        }),
      });
      if (!response.ok) throw new Error("Correction could not be saved. Check your connection and doctor permissions.");
      setCrew((current) => current.map((m) => m.id === memberId ? { ...m, measurements: m.measurements.map((r) => r.id === readingId ? { ...r, value: numeric, ...(r.metric === "blood_pressure" ? { components: { systolic: numeric, diastolic: dia } } : {}) } : r) } : m));
      setMessage("Correction saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save correction."); }
    finally { setBusy(false); }
  }

  return <>
    <Button variant="secondary" onClick={load}>Edit crew vitals</Button>
    <Dialog open={open} onClose={() => setOpen(false)} title="Edit crew vitals" description="Correct a crew member's reading, including critical readings. Each correction records your identity, the previous value and your reason.">
      <form onSubmit={save} className="flex flex-col gap-4">
        <Field label="Crew member" htmlFor="crew-vitals-member">
          <select id="crew-vitals-member" className={inputClasses} value={memberId} disabled={busy} onChange={(e) => { setMemberId(e.target.value); const m = crew.find((c) => c.id === e.target.value); selectReading(m?.measurements[0]?.id ?? "", m?.measurements); }}>
            {crew.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
        <Field label="Reading" htmlFor="crew-vitals-reading">
          <select id="crew-vitals-reading" className={inputClasses} value={readingId} disabled={busy} onChange={(e) => selectReading(e.target.value)}>
            {member?.measurements.map((r) => <option key={r.id} value={r.id}>{r.metric} · {r.value ?? "Missing"} {r.unit} · {new Date(r.measuredAt).toLocaleString()}</option>)}
          </select>
        </Field>
        {member && !member.measurements.length && <p>No vital readings available.</p>}
        <Field label={reading?.metric === "blood_pressure" ? "Systolic (mmHg)" : `Value (${reading?.unit ?? ""})`} htmlFor="crew-vitals-value">
          <input id="crew-vitals-value" className={inputClasses} type="number" step="any" required value={value} disabled={busy} onChange={(e) => setValue(e.target.value)} />
        </Field>
        {reading?.metric === "blood_pressure" && <Field label="Diastolic (mmHg)" htmlFor="crew-vitals-diastolic"><input id="crew-vitals-diastolic" className={inputClasses} type="number" step="any" required value={diastolic} onChange={(e) => setDiastolic(e.target.value)} /></Field>}
        <Field label="Reason for correction" htmlFor="crew-vitals-reason"><input id="crew-vitals-reason" className={inputClasses} required maxLength={1000} value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)} /></Field>
        {message && <p role="status">{message}</p>}
        <Button type="submit" disabled={busy || !reading}>{busy ? "Please wait…" : "Save correction"}</Button>
      </form>
    </Dialog>
  </>;
}
