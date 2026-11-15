"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Field, inputClasses } from "@/components/ui/dialog";
import { newClientId } from "@/lib/client-api";

type Member = { id: string; name: string };

/**
 * "Not tracked by OrVitals · followed by the medical team": the onboard doctor astronaut
 * does the follow-up here — an observation (no document) added to a crew member's medical
 * record, under the risk's name. The record keeps the doctor as author.
 */
export function MedicalFollowUp({ riskName, crew }: { riskName: string; crew: Member[] }) {
  const [open, setOpen] = useState(false);
  const [memberId, setMemberId] = useState("");
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!summary.trim()) {
      setMessage("Describe the follow-up.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/astra/me/medical-records/observations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(memberId ? { astronautId: memberId } : {}),
          title: `Follow-up · ${riskName}`,
          summary: summary.trim(),
          sourceLabel: "Entry · onboard doctor",
          clientId: newClientId(),
        }),
      });
      if (!response.ok) throw new Error("Follow-up could not be saved. A doctor account and an online connection are required.");
      setOpen(false);
      setSummary("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save the follow-up.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button variant="secondary" size="sm" onClick={() => { setOpen(true); setMessage(""); }}>
      Record follow-up
      <span className="sr-only"> for {riskName}</span>
    </Button>
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="Record a follow-up"
      description={`Observation for "${riskName}", added to the chosen medical record as an entry of the onboard doctor. Not a diagnosis.`}
    >
      <form onSubmit={save} className="flex flex-col gap-4">
        <Field label="Medical record" htmlFor="follow-up-member">
          <select id="follow-up-member" className={inputClasses} value={memberId} disabled={busy} onChange={(e) => setMemberId(e.target.value)}>
            <option value="">My own record</option>
            {crew.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
        </Field>
        <Field label="Observation" htmlFor="follow-up-summary">
          <textarea
            id="follow-up-summary"
            rows={4}
            required
            maxLength={2000}
            placeholder="What was examined, what was seen, what is planned. No interpretation of measurements."
            value={summary}
            disabled={busy}
            onChange={(e) => setSummary(e.target.value)}
            className="w-full resize-y rounded-md border border-line bg-surface-2 px-3 py-2.5 text-body text-fg placeholder:text-fg-3 focus:outline-2 focus:outline-offset-2 focus:outline-accent"
          />
        </Field>
        {message && <p role="status">{message}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Please wait…" : "Save follow-up"}</Button>
      </form>
    </Dialog>
  </>;
}
