"use client";

import { useLiveEnvironment } from "@/lib/live-store";
import type { EnvironmentReading, EnvironmentThreshold, ModuleStatus } from "@/lib/types";
import { AirStatus } from "./air-status";
import { useLiveModules } from "./live-modules";
import { MetricTile } from "./metric-tile";
import { ModulesCard } from "./modules-card";

/*
 * Live leaves of the Environment screen: the server renders the request-time readings and
 * modules, the socket's `environment.reading` events (lib/live-store.ts) update them in place.
 * The signed-in sidebar opens the socket. Same markup as the static components.
 */

export function LiveAirStatus({
  latest,
  modules,
  thresholds,
  isDoctor,
  missionId,
}: {
  latest: EnvironmentReading[];
  modules: ModuleStatus[];
  thresholds: EnvironmentThreshold[];
  isDoctor: boolean;
  missionId: string;
}) {
  const readings = useLiveEnvironment(latest);
  const liveModules = useLiveModules(modules);
  return (
    <AirStatus
      latest={readings}
      modules={liveModules}
      thresholds={thresholds}
      isDoctor={isDoctor}
      missionId={missionId}
    />
  );
}

/** The metric tiles (the grid around them stays on the server). */
export function LiveMetricTiles({ latest }: { latest: EnvironmentReading[] }) {
  const readings = useLiveEnvironment(latest);
  return readings.map((r) => <MetricTile key={r.metric} reading={r} />);
}

export function LiveModulesCard({ modules }: { modules: ModuleStatus[] }) {
  const liveModules = useLiveModules(modules);
  return <ModulesCard modules={liveModules} />;
}
