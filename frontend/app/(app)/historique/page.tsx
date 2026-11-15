import { ExportPdfButton } from "@/components/exports/export-pdf-button";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { ImportDocumentButton } from "@/components/medical/import-document";
import { MedicalHistory } from "@/components/medical/medical-history";
import { getMedicalRecords, getSyncStatus } from "@/lib/api";

export default async function MedicalHistoryPage() {
  const [records, sync] = await Promise.all([getMedicalRecords(), getSyncStatus()]);
  const sorted = [...records].sort((a, b) => Date.parse(b.performedAt) - Date.parse(a.performedAt));

  return (
    <PageContainer>
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Historique médical"
          subtitle="Vos examens ponctuels. Ce ne sont pas des mesures en continu."
          actions={
            <>
              <ExportPdfButton report={{ title: "Historique médical", data: { "Examens": sorted } }} />
              <ImportDocumentButton />
            </>
          }
        />
        <MedicalHistory records={sorted} online={sync.online} />
      </div>
    </PageContainer>
  );
}
