"use client";

import { Download, FileText } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { BFF_BASE } from "@/lib/client-api";
import { cn } from "@/lib/cn";
import { useOutbox } from "@/lib/outbox";
import { SettingsSection } from "./settings-section";

/** Same-origin BFF route of GET /me/export (session cookie → Bearer token). */
export const EXPORT_HREF = `${BFF_BASE}/me/export`;

/**
 * "Your data": every record about the signed-in astronaut as one CSV, streamed by the mission
 * server (GET /me/export through the BFF). A plain download link: the browser saves the file
 * under the server's name ("orvitals-AX-01-2026-11-15.csv"). Needs the mission server: the
 * link is disabled while it cannot be reached.
 */
export function DataExportSection({ id }: { id: string }) {
  const { ready, online } = useOutbox();
  const available = !ready || online;

  return (
    <SettingsSection
      id={id}
      title="Your data"
      description="Everything recorded about you, in one CSV file: profile, readings, sleep, questionnaires, hydration, exercise, alerts, medical records and notes, reminders, preferences and dashboard."
    >
      <div className="flex flex-col gap-3 pt-2">
        {available ? (
          <a href={EXPORT_HREF} download className={cn(buttonClasses("secondary", "md"), "self-start")}>
            <Download aria-hidden />
            Download all my data (CSV)
          </a>
        ) : (
          <span
            aria-disabled
            className={cn(buttonClasses("secondary", "md"), "pointer-events-none self-start opacity-50")}
          >
            <Download aria-hidden />
            Download all my data (CSV)
          </span>
        )}
        <p className="flex items-start gap-1.5 text-caption text-fg-3">
          <FileText className="mt-px size-3.5 shrink-0" aria-hidden />
          {available
            ? "One row per record; medical documents are listed, not included. Opens in Excel or any spreadsheet."
            : "The export needs the mission server, which can’t be reached right now."}
        </p>
      </div>
    </SettingsSection>
  );
}
