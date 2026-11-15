"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PdfReport } from "@/lib/pdf-export";

export function ExportPdfButton({ report }: { report: PdfReport }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function download() {
    setBusy(true);
    setError(false);
    try {
      const { createPdfReport } = await import("@/lib/pdf-export");
      const bytes = await createPdfReport(report);
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      const slug = report.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
      link.download = `orvitals-${slug}-${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <Button variant="secondary" leadingIcon={<Download aria-hidden />} disabled={busy} onClick={download}>
        {busy ? "Préparation du PDF…" : "Exporter en PDF"}
      </Button>
      {error && <p role="alert" className="text-caption text-caution">Export impossible. Réessayez.</p>}
    </div>
  );
}
