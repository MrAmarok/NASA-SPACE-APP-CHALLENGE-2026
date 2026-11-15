/**
 * The whole station fleet (ARTEMIS-5 by default) in one process: 4 wearables per crew member plus the
 * habitat sensors, each with its own MQTT connection and retained status.
 */
import { fleetCatalogue, fleetOptionsFromEnv } from "./catalogue";
import { startDevice } from "./device";

const options = fleetOptionsFromEnv(process.env);
const mqttUrl = process.env.MQTT_URL ?? "mqtt://localhost:1883";
const catalogue = fleetCatalogue(options);

console.log(`Station fleet: ${catalogue.length} devices on mission ${options.missionId}, crew ${options.crew.join(", ")}`);
for (const spec of catalogue) {
  const owner = spec.astronautId ?? spec.module;
  const metrics = spec.channels.map((channel) => channel.metric).concat(spec.kind === "dosimeter" ? ["radiation_dose_cumulative"] : []);
  console.log(`  ${spec.id.padEnd(10)} ${owner?.padEnd(10)} every ${spec.intervalMs / 1000} s: ${metrics.join(", ")}${spec.signal ? ` (${spec.signal} signal)` : ""}`);
}

const devices = catalogue.map((spec) =>
  startDevice(spec, {
    missionId: options.missionId,
    mqttUrl,
    // Real devices are not synchronised: stagger the first readings.
    initialDelayMs: Math.random() * Math.min(spec.intervalMs, 3000),
    log: console.log,
  }),
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await Promise.all(devices.map((device) => device.stop()));
    process.exit(0);
  });
}
