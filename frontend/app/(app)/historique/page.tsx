import { Upload } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { MedicalHistory } from "@/components/medical/medical-history";
import { Button } from "@/components/ui/button";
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
            // TODO(api): POST /me/medical-records (document import, multipart) — open the import dialog.
            <Button leadingIcon={<Upload aria-hidden />}>Importer un document</Button>
          }
        />
        <MedicalHistory records={sorted} online={sync.online} />
      </div>
    </PageContainer>
  );
}
