"use client";

import { Plus } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Field, inputClasses } from "@/components/ui/dialog";
import { queueWrite, writeStatusMessage, type EnqueueResult } from "@/lib/outbox";
import type { ReminderRule } from "@/lib/types";

const METRICS: { value: ReminderRule["metric"]; label: string }[] = [
  { value: "questionnaire.daily_wellbeing", label: "Questionnaire fatigue & humeur" },
  { value: "blood_pressure", label: "Pression artérielle" },
  { value: "hydration", label: "Hydratation" },
  { value: "sleep_quality", label: "Qualité du sommeil" },
  { value: "body_mass", label: "Masse corporelle" },
  { value: "body_temperature", label: "Température corporelle" },
];

const CADENCES: { value: ReminderRule["cadence"]; label: string }[] = [
  { value: "daily", label: "Tous les jours" },
  { value: "every_n_hours", label: "Toutes les N heures" },
  { value: "weekly", label: "Chaque semaine" },
  { value: "on_wake", label: "Au réveil" },
];

const WEEKDAYS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

/**
 * « Ajouter un rappel »: a personal reminder (never a medical protocol), POST /me/reminder-rules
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
      setError("La plage horaire doit commencer avant sa fin.");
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
        Ajouter un rappel
      </Button>
      {result && result.status !== "rejected" && (
        <p role="status" className="px-3 text-caption text-fg-2">
          {writeStatusMessage(result, "Rappel ajouté.")}
        </p>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Ajouter un rappel"
        description="Préférence personnelle : elle ne remplace pas un protocole médical. Heures en UTC."
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Mesure ou questionnaire" htmlFor={id("metric")}>
            <select id={id("metric")} value={metric} onChange={(e) => setMetric(e.target.value as ReminderRule["metric"])} className={inputClasses}>
              {METRICS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Fréquence" htmlFor={id("cadence")}>
            <select id={id("cadence")} value={cadence} onChange={(e) => setCadence(e.target.value as ReminderRule["cadence"])} className={inputClasses}>
              {CADENCES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          {cadence === "weekly" && (
            <Field label="Jour" htmlFor={id("weekday")}>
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
            <Field label="Heure (UTC)" htmlFor={id("time")}>
              <input id={id("time")} type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={inputClasses} />
            </Field>
          )}
          {cadence === "every_n_hours" && (
            <div className="grid grid-cols-3 gap-3">
              <Field label="Toutes les (h)" htmlFor={id("every")}>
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
              <Field label="De" htmlFor={id("from")}>
                <input id={id("from")} type="time" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClasses} />
              </Field>
              <Field label="À" htmlFor={id("to")}>
                <input id={id("to")} type="time" value={to} onChange={(e) => setTo(e.target.value)} className={inputClasses} />
              </Field>
            </div>
          )}
          {(error || result?.status === "rejected") && (
            <p role="alert" className="text-caption text-caution">
              {error ?? "Rappel refusé par le serveur de mission : vérifiez l’horaire."}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={sending}>
              {sending ? "Enregistrement…" : "Ajouter"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
