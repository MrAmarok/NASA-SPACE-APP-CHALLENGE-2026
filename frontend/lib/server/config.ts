import "server-only";

/**
 * Server-side configuration of the ASTRA API client (see frontend/.env.example).
 * Read on the server only: the browser never talks to the mission server directly.
 */

const trimSlash = (url: string) => url.replace(/\/+$/, "");

/** Base URL of the mission server (Elysia backend). */
export const API_URL = trimSlash(process.env.ASTRA_API_URL || "http://localhost:3001");

/** Mission shown on the crew screen and used by the /missions/:missionId routes. */
export const MISSION_ID = process.env.ASTRA_MISSION_ID || "artemis-5";

/**
 * Lets the PIN screen open an offline session when the mission server is unreachable: PIN
 * checked against this station's verifier when the astronaut signed in online here before
 * (lib/server/crew-pins.ts), by the server once it answers otherwise. Writes are queued and
 * synced on reconnection. On unless ASTRA_OFFLINE_LOGIN=false.
 */
export const OFFLINE_LOGIN = process.env.ASTRA_OFFLINE_LOGIN !== "false";

/** Timeouts (ms). A slow mission server is treated like an unreachable one. */
export const TIMEOUTS = {
  /** GET /health, once per request: decides between live data and the offline fallback. */
  probe: 1_500,
  /** Regular reads. */
  read: 4_000,
  /** Login / logout. */
  auth: 6_000,
} as const;
