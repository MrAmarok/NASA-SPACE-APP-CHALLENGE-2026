import { profiles } from "./telemetry";

// Keep the three existing devices in their independent Compose containers.
const children = Object.keys(profiles)
  .filter((profile) => !["oxygen", "temperature", "battery"].includes(profile))
  .map((profile) => Bun.spawn([process.execPath, "run", "src/device.ts"], {
    env: { ...process.env, DEVICE_PROFILE: profile, DEVICE_ID: `${profile}-01` },
    stdout: "inherit", stderr: "inherit",
  }));
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => children.forEach((child) => child.kill(signal)));
}
const codes = await Promise.all(children.map((child) => child.exited));
process.exit(codes.some((code) => code !== 0) ? 1 : 0);
