import { ExportPdfButton } from "@/components/exports/export-pdf-button";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import type { Metadata } from "next";
import { ImportDocumentButton } from "@/components/medical/import-document";
import { MedicalHistory } from "@/components/medical/medical-history";
import { getMedicalRecords, getSyncStatus } from "@/lib/api";

export const metadata: Metadata = { title: "Medical history — OrVitals" };

export default async function MedicalHistoryPage() {
  const [records, sync] = await Promise.all([getMedicalRecords(), getSyncStatus()]);
  const sorted = [...records].sort((a, b) => Date.parse(b.performedAt) - Date.parse(a.performedAt));

  return (
    <PageContainer>
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Medical history"
          subtitle="Your one-off exams. These are not continuous readings."
          actions={
            <>
              <ExportPdfButton report={{ title: "Medical history", data: { "Exams": sorted } }} />
              <ImportDocumentButton />
            </>
          }
        />
        <MedicalHistory records={sorted} online={sync.online} />
      </div>
    </PageContainer>
  );
}
