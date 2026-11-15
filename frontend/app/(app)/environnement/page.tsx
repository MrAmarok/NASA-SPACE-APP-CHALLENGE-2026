import { ArrowRight } from "lucide-react";
import { EmptyCard } from "@/app/_ui/empty";
import { AirStatus } from "@/components/environment/air-status";
import { Co2Card } from "@/components/environment/co2-card";
import { MetricTile } from "@/components/environment/metric-tile";
import { ModulesCard } from "@/components/environment/modules-card";
import { RadiationCard } from "@/components/environment/radiation-card";
import { WhyWeTrack } from "@/components/hrp/why-we-track";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { getDevices, getEnvironment, getRadiation } from "@/lib/api";
import { PAGE_HAZARDS, PAGE_RISKS } from "@/lib/hrp";

export default async function EnvironmentPage() {
  const [env, radiation, devices] = await Promise.all([getEnvironment(), getRadiation(), getDevices()]);
  const co2 = env.latest.find((r) => r.metric === "co2");
  const dosimeter = devices.find((d) => d.id === radiation.status.dosimeter.id);

  return (
    <PageContainer>
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Environnement"
          subtitle="L’air de l’habitacle et la radiation, en un coup d’œil"
          actions={
            // TODO(route): export of the environment readings (CSV) — no backend route documented yet.
            <Button variant="secondary" leadingIcon={<ArrowRight aria-hidden />}>
              Exporter les relevés
            </Button>
          }
        />

        {env.latest.length > 0 ? (
          <AirStatus latest={env.latest} modules={env.modules} thresholdsConfigured={env.thresholds.length > 0} />
        ) : (
          <EmptyCard title="Air de l’habitacle" height={72}>
            Aucun relevé des capteurs d’air reçu pour le moment.
          </EmptyCard>
        )}

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          {env.latest.map((r) => (
            <MetricTile key={r.metric} reading={r} />
          ))}
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          {radiation.available ? (
            <RadiationCard status={radiation.status} dosimeterSimulated={dosimeter?.simulated ?? true} />
          ) : (
            <EmptyCard title="Radiation" height={160}>
              Aucune donnée de votre dosimètre personnel pour le moment.
            </EmptyCard>
          )}
          <Co2Card
            series={env.co2Series}
            unit={co2?.unit ?? "mmHg"}
            origin={co2?.origin ?? "simulated_device"}
            module={co2?.module ?? "Habitat"}
          />
        </div>

        {env.modules.length > 0 ? (
          <ModulesCard modules={env.modules} />
        ) : (
          <EmptyCard title="Modules" height={96}>
            Aucun module de capteurs déclaré pour cette mission.
          </EmptyCard>
        )}

        <WhyWeTrack riskIds={PAGE_RISKS.environment} hazardIds={PAGE_HAZARDS.environment} />
      </div>
    </PageContainer>
  );
}
