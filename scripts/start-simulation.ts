import { copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
if (!(await Bun.file(".env").exists())) {
  await copyFile(".env.example", ".env");
}

async function run(command: string[], cwd = root, bootstrap = false) {
  // Compose reloads the key saved by setup from .env, rather than inheriting
  // an empty or outdated value from this launcher's environment.
  const env = { ...process.env };
  delete env.TELEMETRY_API_KEY;
  if (bootstrap) env.TELEMETRY_API_KEY = "setup-pending";
  const child = Bun.spawn(command, {
    cwd, env, stdin: "inherit", stdout: "inherit", stderr: "inherit",
  });
  const code = await child.exited;
  if (code !== 0) throw new Error(`${command.slice(0, 3).join(" ")} failed with exit code ${code}`);
}

try {
  await run([
    "docker", "compose", "up", "-d", "--wait", "--wait-timeout", "180",
    "timescaledb", "redis", "nats", "object-storage", "mqtt",
  ], root, true);
  await run([process.execPath, "install", "--frozen-lockfile"], `${root}/backend`);
  await run([process.execPath, "run", "simulation:setup"], `${root}/backend`);
  // Idempotent ARTEMIS-5 demo scenario (crew AX-01…AX-06, PIN 123456 by default):
  // re-anchors the seeded history on "now" and keeps entries made through the API.
  await run([process.execPath, "run", "db:seed"], `${root}/backend`);
  await run(["docker", "compose", "--profile", "simulation", "up", "-d", "--wait", "--wait-timeout", "180"]);
  console.log("Simulation connected to the backend at http://localhost:3001.");
  console.log("Follow delivery with docker compose logs -f mqtt-bridge backend.");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
