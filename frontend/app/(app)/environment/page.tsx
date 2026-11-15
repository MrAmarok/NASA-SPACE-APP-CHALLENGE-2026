import type { Metadata } from "next";
import { ExportPdfButton } from "@/components/exports/export-pdf-button";
import { EmptyCard } from "@/app/_ui/empty";
import { LiveTodoCard } from "@/components/category/live-todo-card";
import { Co2Card } from "@/components/environment/co2-card";
import { LiveAirStatus, LiveMetricTiles, LiveModulesCard } from "@/components/environment/live-readings";
import { RadiationCard } from "@/components/environment/radiation-card";
import { WhyWeTrack } from "@/components/hrp/why-we-track";
import { PageContainer, PageHeader } from "@/components/layout/page-header";
import { getDevices, getEnvironment, getMe, getMyAlerts, getMyRequests, getRadiation } from "@/lib/api";
import { clockNow } from "@/lib/format";
import { PAGE_HAZARDS, PAGE_RISKS } from "@/lib/hrp";
import { isDoctorRole } from "@/lib/roles";
import { MISSION_ID } from "@/lib/server/config";

export const metadata: Metadata = { title: "Environment — OrVitals" };

export default async function EnvironmentPage() {
  const [env, radiation, devices, me, alerts, requests] = await Promise.all([
    getEnvironment(),
    getRadiation(),
    getDevices(),
    getMe(),
    getMyAlerts(),
    getMyRequests(),
  ]);
  const isDoctor = isDoctorRole(me.role);
  const co2 = env.latest.find((r) => r.metric === "co2");
  const co2Threshold = env.thresholds.find((t) => t.metric === "co2");
  const dosimeter = devices.find((d) => d.id === radiation.status.dosimeter.id);

  return (
    <PageContainer>
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Environment"
          subtitle="Cabin air and radiation at a glance"
          actions={
            <ExportPdfButton report={{
              title: "Environment",
              period: "Latest readings and 24 h CO₂ history",
              data: { "Environment": env, "Radiation": radiation.available ? radiation : null },
            }} />
          }
        />

        <LiveTodoCard
          category="environment"
          alerts={alerts}
          requests={requests}
          astronautId={me.id}
          serverNow={clockNow()}
          empty="Nothing to check right now."
          hideWhenEmpty
        />

        {env.latest.length > 0 ? (
          <LiveAirStatus
            latest={env.latest}
            modules={env.modules}
            thresholds={env.thresholds}
            isDoctor={isDoctor}
            missionId={MISSION_ID}
          />
        ) : (
          <EmptyCard title="Cabin air" height={72}>
            No air sensor readings received yet.
          </EmptyCard>
        )}

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          <LiveMetricTiles latest={env.latest} />
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          {radiation.available ? (
            <RadiationCard status={radiation.status} dosimeterSimulated={dosimeter?.simulated ?? true} />
          ) : (
            <EmptyCard title="Radiation" height={160}>
              No data from your personal dosimeter yet.
            </EmptyCard>
          )}
          <Co2Card
            series={env.co2Series}
            unit={co2?.unit ?? "mmHg"}
            origin={co2?.origin ?? "simulated_device"}
            module={co2?.module ?? "Habitat"}
            threshold={co2Threshold}
          />
        </div>

        {env.modules.length > 0 ? (
          <LiveModulesCard modules={env.modules} />
        ) : (
          <EmptyCard title="Modules" height={96}>
            No sensor modules declared for this mission.
          </EmptyCard>
        )}

        <WhyWeTrack riskIds={PAGE_RISKS.environment} hazardIds={PAGE_HAZARDS.environment} />
      </div>
    </PageContainer>
  );
}
