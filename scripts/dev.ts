/**
 * Root entry points, run from the repository root:
 *
 *   bun backend [--seed]   infra in Docker, migrations, then the API on :3001 (watch mode)
 *   bun frontend           Next.js app on :3000, reading the API on :3001
 *   bun video [options]    30-second product video (options of video/render.mjs)
 *   bun slidev [deck.md]   presentation deck (presentation.md by default, slides.md for the pitch)
 *
 * Each one installs its part's dependencies first (a no-op when they are up to date). Extra
 * arguments go to the underlying tool, e.g. `bun video --skip-capture` or `bun frontend --port 3005`.
 */
import { copyFile, mkdir } from "node:fs/promises";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const bun = process.execPath;
const [target, ...args] = Bun.argv.slice(2);

type Env = Record<string, string | undefined>;

/** Runs a step and stops on failure. */
async function step(cmd: string[], cwd: string, env: Env = process.env) {
  const code = await Bun.spawn(cmd, { cwd: `${root}${cwd}`, env, stdio: ["inherit", "inherit", "inherit"] }).exited;
  if (code !== 0) fail(`${cmd.join(" ")} exited with code ${code}`);
}

/** Runs the long-lived process last and exits with its code (Ctrl+C stops both). */
async function serve(cmd: string[], cwd: string): Promise<never> {
  process.on("SIGINT", () => {}); // the child gets the signal too; wait for it to exit
  const child = Bun.spawn(cmd, { cwd: `${root}${cwd}`, stdio: ["inherit", "inherit", "inherit"] });
  process.exit(await child.exited);
}

const install = (dir: string) => step([bun, "install", "--frozen-lockfile"], dir);

function portBusy(port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });
}

function fail(message: string): never {
  console.error(`\x1b[31m✖\x1b[0m ${message}`);
  process.exit(1);
}

const note = (message: string) => console.log(`\x1b[36m›\x1b[0m ${message}`);

switch (target) {
  case "backend": {
    const seed = args.includes("--seed");
    const rest = args.filter((a) => a !== "--seed");
    if (await portBusy(3001)) {
      fail("Port 3001 is already in use. Is the Docker backend running? Stop it with `bun run simulation:stop`.");
    }
    if (!(await Bun.file(`${root}.env`).exists())) {
      await copyFile(`${root}.env.example`, `${root}.env`);
      note("Created .env from .env.example");
    }
    note("Starting the infrastructure (TimescaleDB, Redis, NATS, S3, MQTT)");
    // Compose interpolates TELEMETRY_API_KEY for every service: a placeholder is enough for the
    // infrastructure, and the backend steps below read the real key from .env.
    const composeEnv: Env = { ...process.env, TELEMETRY_API_KEY: "setup-pending" };
    await step(
      ["docker", "compose", "up", "-d", "--wait", "--wait-timeout", "180", "timescaledb", "redis", "nats", "object-storage", "mqtt"],
      "",
      composeEnv,
    );
    await install("backend");
    await step([bun, "run", "simulation:setup"], "backend");
    if (seed) await step([bun, "run", "db:seed"], "backend");
    note("API on http://localhost:3001 (restarts on file changes)");
    await serve([bun, "--env-file=../.env", "--watch", "src/index.ts", ...rest], "backend");
  }

  case "frontend": {
    await install("frontend");
    if (!(await portBusy(3001))) {
      note("\x1b[33mNo API on :3001.\x1b[0m Start it with `bun backend` in another terminal, or the app shows demo data and keeps your entries waiting to sync.");
    }
    await serve([bun, "run", "dev", ...args], "frontend");
  }

  case "video": {
    await install("video");
    const node = Bun.which("node");
    if (!node) fail("The video renderer needs Node.js 22+ (Playwright) on the PATH.");
    const code = await Bun.spawn([node, "render.mjs", ...args], { cwd: `${root}video`, stdio: ["inherit", "inherit", "inherit"] }).exited;
    if (code !== 0) process.exit(code);
    // Keep the presentation's backup video in sync with the default render.
    if (!args.some((a) => a.startsWith("--still") || a.startsWith("--out"))) {
      await mkdir(`${root}pitch/public/demo`, { recursive: true });
      await copyFile(`${root}video/out/orvitals-demo.mp4`, `${root}pitch/public/demo/orvitals-demo.mp4`);
      note("Copied to pitch/public/demo/ for the presentation's backup video");
    }
    process.exit(0);
  }

  case "slidev": {
    await install("pitch");
    const deck = args[0]?.endsWith(".md") ? args.shift()! : "presentation.md";
    await serve([bun, "x", "slidev", deck, "--open", ...args], "pitch");
  }

  default:
    fail(`Unknown target "${target ?? ""}". Use: bun backend | bun frontend | bun video | bun slidev`);
}
