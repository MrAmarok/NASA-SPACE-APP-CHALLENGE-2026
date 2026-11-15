"use client";

import { useMemo } from "react";
import { useLiveEnvironment } from "@/lib/live-store";
import { ENVIRONMENT_METRICS, toEnvironmentReadings } from "@/lib/server/mappers";
import type { EnvironmentReading, ModuleStatus } from "@/lib/types";
import { withFreshReadings } from "./format";

const EPOCH = new Date(0).toISOString();

/**
 * Module of a reading as the store keys it: the label the mappers derive from the module id
 * (the same function as for the socket's `environment.reading` events).
 */
const readingModule = (m: ModuleStatus) =>
  toEnvironmentReadings({ readings: [{ metric: "co2", module: m.module }] })[0]?.module ?? m.label;

/**
 * Modules (server props) with the environment readings received live since: values, last
 * reading and status (see `withFreshReadings`). Needs the page's socket (signed-in sidebar,
 * crew screen).
 */
export function useLiveModules(modules: ModuleStatus[]): ModuleStatus[] {
  // One placeholder per module + metric, dated at the module's last reading: the store only
  // replaces those it holds a newer reading for.
  const probes = useMemo(
    () =>
      modules.flatMap((m) => {
        const moduleLabel = readingModule(m);
        const at = m.lastReadingAt ?? EPOCH;
        return ENVIRONMENT_METRICS.map(
          ({ metric, label }): EnvironmentReading => ({
            metric,
            label,
            value: null,
            unit: "",
            at,
            avg24h: null,
            module: moduleLabel,
            origin: "simulated_device",
            quality: "missing",
          }),
        );
      }),
    [modules],
  );
  const merged = useLiveEnvironment(probes);

  return useMemo(() => {
    if (merged === probes) return modules;
    const size = ENVIRONMENT_METRICS.length;
    return modules.map((m, i) => {
      const fresh = merged.slice(i * size, (i + 1) * size).filter((r, j) => r !== probes[i * size + j]);
      return withFreshReadings(m, fresh);
    });
  }, [modules, probes, merged]);
}
