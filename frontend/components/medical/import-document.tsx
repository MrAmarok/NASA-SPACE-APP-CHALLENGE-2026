"use client";

import { CircleCheck, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, Field, inputClasses } from "@/components/ui/dialog";
import { ApiError, importMedicalRecord, newClientId, type MedicalRecordType } from "@/lib/client-api";

const TYPES: { value: MedicalRecordType; label: string }[] = [
  { value: "lab", label: "Analyses" },
  { value: "imaging", label: "Imagerie" },
  { value: "reference_exam", label: "Examen de référence (avant le vol)" },
  { value: "cognitive", label: "Tests cognitifs" },
  { value: "observation", label: "Observation" },
];
const ACCEPT = "application/pdf,image/png,image/jpeg,image/webp";
const MAX_BYTES = 20 * 1024 * 1024;

const today = () => new Date().toISOString().slice(0, 10);
const titleFromFile = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();

/**
 * « Importer un document »: POST /me/medical-records (multipart) through the BFF, then refresh
 * the history. Needs the mission server: documents are not queued in the offline outbox.
 * A retry reuses the same clientId, so a lost answer never creates a duplicate record.
 */
export function ImportDocumentButton({ label = "Importer un document" }: { label?: string }) {
  const router = useRouter();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<MedicalRecordType>("lab");
  const [date, setDate] = useState(today);
  const [clientId, setClientId] = useState(newClientId);
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  function openDialog() {
    setFile(null);
    setTitle("");
    setType("lab");
    setDate(today());
    setClientId(newClientId());
    setState("idle");
    setError(null);
    setOpen(true);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file || state === "sending") return;
    if (file.size > MAX_BYTES) {
      setError("Fichier trop volumineux (20 Mo maximum).");
      return;
    }
    setState("sending");
    setError(null);
    try {
      await importMedicalRecord({
        file,
        clientId,
        type,
        title: title.trim() || titleFromFile(file.name) || "Document importé",
        performedAt: new Date(`${date}T12:00:00Z`).toISOString(),
      });
      setState("done");
      router.refresh();
    } catch (err) {
      setState("idle");
      setError(
        err instanceof ApiError && err.kind === "offline"
          ? "Serveur de mission injoignable : l’import nécessite la connexion. Réessayez à la reconnexion."
          : err instanceof ApiError && err.kind === "unauthorized"
            ? "Session expirée : reconnectez-vous pour importer."
            : err instanceof ApiError && (err.kind === "rejected" || err.kind === "unavailable")
              ? "Document refusé par le serveur (PDF ou image, 20 Mo maximum)."
              : "L’import a échoué. Réessayez.",
      );
    }
  }

  const id = (name: string) => `${uid}-${name}`;

  return (
    <>
      <Button leadingIcon={<Upload aria-hidden />} onClick={openDialog}>
        {label}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Importer un document"
        description="PDF ou image (20 Mo maximum). Le document est affiché tel quel, sans interprétation."
      >
        {state === "done" ? (
          <div className="flex flex-col gap-4">
            <p role="status" className="flex items-center gap-3 rounded-md border border-nominal/30 bg-nominal/10 p-4 text-body-strong text-fg">
              <CircleCheck className="size-[18px] shrink-0 text-nominal" aria-hidden />
              Document importé dans votre historique.
            </p>
            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Fermer
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <Field label="Fichier" htmlFor={id("file")}>
              <input
                id={id("file")}
                type="file"
                accept={ACCEPT}
                required
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  if (f && !title) setTitle(titleFromFile(f.name));
                }}
                className="text-body-sm text-fg-2 file:mr-3 file:h-9 file:rounded-md file:border file:border-line file:bg-surface-2 file:px-3 file:text-fg"
              />
            </Field>
            <Field label="Titre" htmlFor={id("title")}>
              <input id={id("title")} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} className={inputClasses} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type" htmlFor={id("type")}>
                <select id={id("type")} value={type} onChange={(e) => setType(e.target.value as MedicalRecordType)} className={inputClasses}>
                  {TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Date de l’examen" htmlFor={id("date")}>
                <input id={id("date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClasses} />
              </Field>
            </div>
            {error && (
              <p role="alert" className="text-caption text-caution">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" disabled={!file || state === "sending"}>
                {state === "sending" ? "Import en cours…" : "Importer"}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}
