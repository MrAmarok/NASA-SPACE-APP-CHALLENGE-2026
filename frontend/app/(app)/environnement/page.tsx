import { ArrowRight } from "lucide-react";
import { AirStatus } from "@/components/environment/air-status";
import { Co2Card } from "@/components/environment/co2-card";
import { MetricTile } from "@/components/environment/metric-tile";
import { ModulesCard } from "@/components/environment/modules-card";
import { RadiationCard } from "@/components/environment/radiation-card";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { getDevices, getEnvironment, getRadiation } from "@/lib/api";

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

        <AirStatus latest={env.latest} modules={env.modules} thresholdsConfigured={env.thresholds.length > 0} />

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          {env.latest.map((r) => (
            <MetricTile key={r.metric} reading={r} />
          ))}
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <RadiationCard status={radiation.status} dosimeterSimulated={dosimeter?.simulated ?? true} />
          <Co2Card
            series={env.co2Series}
            unit={co2?.unit ?? "mmHg"}
            origin={co2?.origin ?? "simulated_device"}
            module={co2?.module ?? "Habitat"}
          />
        </div>

        <ModulesCard modules={env.modules} />
      </div>
    </PageContainer>
  );
}
