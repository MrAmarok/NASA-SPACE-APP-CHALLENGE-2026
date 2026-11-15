/**
 * BFF credential choice for queued writes (`x-astra-owner`): session vs device sync credential,
 * PIN of an offline login checked then swapped for a token, scope of a kept credential.
 * Run with `bun test app/api/astra/bff.test.ts` (node:test API).
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { NextRequest } from "next/server";
import { encodeProfile } from "@/lib/server/profile-cookie";
import { openJar, sealJar, type SyncJar } from "@/lib/server/sync-jar";
import { createForwarder, type BffConfig } from "./bff";

const config: BffConfig = {
  apiUrl: "http://mission.test",
  sessionCookie: "astra_session",
  profileCookie: "astra_profile",
  syncCookie: "astra_sync",
  timeoutMs: 2_000,
  longTimeoutMs: 2_000,
};
const forward = createForwarder(config);

type Call = { url: string; method: string; auth: string | null; body: string | null };
let calls: Call[] = [];
let validTokens = new Set<string>();
const realFetch = globalThis.fetch;

beforeEach(() => {
  calls = [];
  validTokens = new Set(["tok-kenji", "tok-elena"]);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get("authorization");
    const body = init?.body ? await new Response(init.body).text() : null;
    calls.push({ url, method: init?.method ?? "GET", auth, body });
    if (url.endsWith("/auth/crew-login")) {
      const { astronautId, pin } = JSON.parse(body ?? "{}");
      if (astronautId === "AX-01" && pin === "123456") {
        validTokens.add("tok-from-pin");
        return Response.json({ token: "tok-from-pin", expiresAt: "2026-12-15T00:00:00Z", astronaut: { code: "AX-01", user: { id: "user-elena" } } });
      }
      return Response.json({ error: "Invalid astronaut credentials" }, { status: 401 });
    }
    const token = auth?.replace(/^Bearer /, "");
    if (!token || !validTokens.has(token)) return Response.json({ error: "Authentication required" }, { status: 401 });
    return Response.json({ ok: true, as: token });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

function request(
  method: string,
  path: string,
  { owner, session, profile, jar, body }: { owner?: string; session?: string; profile?: string; jar?: SyncJar; body?: unknown } = {},
) {
  const cookies: string[] = [];
  if (session) cookies.push(`astra_session=${session}`);
  if (profile) {
    cookies.push(`astra_profile=${encodeProfile({ code: profile, role: "", missionId: null, userId: null, firstname: "", lastname: "" })}`);
  }
  if (jar) cookies.push(`astra_sync=${sealJar(jar)}`);
  const headers = new Headers({ cookie: cookies.join("; ") });
  if (owner) headers.set("x-astra-owner", owner);
  if (body !== undefined) headers.set("content-type", "application/json");
  const req = new NextRequest(`http://localhost/api/astra/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return forward(req, { params: Promise.resolve({ path: path.split("/") }) });
}

const jarFrom = (res: Response) => {
  const cookie = res.headers.get("set-cookie") ?? "";
  const value = /astra_sync=([^;]*)/.exec(cookie)?.[1];
  return value === undefined ? null : openJar(value);
};

const now = Date.now();

describe("bff — queued writes of a crew member", () => {
  test("the signed-in astronaut's write uses the session", async () => {
    const res = await request("POST", "me/hydration", { owner: "AX-02", session: "tok-kenji", profile: "AX-02", body: { volumeMl: 250 } });
    assert.equal(res.status, 200);
    assert.equal(calls[0].auth, "Bearer tok-kenji");
  });

  test("someone else's write uses the token kept for them, never the session", async () => {
    const jar: SyncJar = { "AX-01": { token: "tok-elena", tokenExp: now + 3_600_000, updatedAt: now } };
    const res = await request("POST", "me/hydration", { owner: "AX-01", session: "tok-kenji", profile: "AX-02", jar, body: { volumeMl: 250 } });
    assert.equal(res.status, 200);
    assert.equal(calls[0].auth, "Bearer tok-elena");
    assert.equal(calls[0].body, JSON.stringify({ volumeMl: 250 }));
  });

  test("nobody signed in, offline-login PIN kept: checked, swapped for a token, write sent", async () => {
    const jar: SyncJar = { "AX-01": { pin: "123456", pinExp: now + 3_600_000, updatedAt: now } };
    const res = await request("POST", "me/questionnaires", { owner: "AX-01", jar, body: { answers: { mood: 4 } } });
    assert.equal(res.status, 200);
    assert.deepEqual(
      calls.map((c) => c.url),
      ["http://mission.test/auth/crew-login", "http://mission.test/me/questionnaires"],
    );
    assert.equal(calls[1].auth, "Bearer tok-from-pin");
    const updated = jarFrom(res);
    assert.equal(updated?.["AX-01"].token, "tok-from-pin");
    assert.equal(updated?.["AX-01"].pin, undefined, "the PIN is dropped once checked");
  });

  test("a wrong PIN is forgotten at once (no retry loop)", async () => {
    const jar: SyncJar = { "AX-01": { pin: "000000", pinExp: now + 3_600_000, updatedAt: now } };
    const res = await request("POST", "me/hydration", { owner: "AX-01", jar, body: { volumeMl: 1 } });
    assert.equal(res.status, 401);
    assert.equal(((await res.json()) as { code: string }).code, "owner_credential_invalid");
    assert.match(res.headers.get("set-cookie") ?? "", /astra_sync=;.*Max-Age=0/);
  });

  test("a revoked kept token falls back to the kept PIN", async () => {
    const jar: SyncJar = { "AX-01": { token: "tok-revoked", tokenExp: now + 3_600_000, pin: "123456", pinExp: now + 3_600_000, updatedAt: now } };
    const res = await request("POST", "me/hydration", { owner: "AX-01", jar, body: { volumeMl: 300 } });
    assert.equal(res.status, 200);
    assert.equal(calls.at(-1)?.auth, "Bearer tok-from-pin");
    assert.equal(calls.at(-1)?.body, JSON.stringify({ volumeMl: 300 }), "body replayed");
  });

  test("no credential for that astronaut on this device → 401 owner_unavailable", async () => {
    const res = await request("POST", "me/hydration", { owner: "AX-04", session: "tok-kenji", profile: "AX-02", body: { volumeMl: 1 } });
    assert.equal(res.status, 401);
    assert.equal(((await res.json()) as { code: string }).code, "owner_unavailable");
    assert.equal(calls.length, 0);
  });

  test("a kept credential cannot browse someone's data", async () => {
    const jar: SyncJar = { "AX-01": { token: "tok-elena", tokenExp: now + 3_600_000, updatedAt: now } };
    for (const [method, path] of [
      ["GET", "me/metrics/latest"],
      ["GET", "me/medical-records"],
      ["DELETE", "me/reminder-rules/rr-1"],
    ]) {
      const res = await request(method, path, { owner: "AX-01", jar });
      assert.equal(res.status, 403, `${method} ${path}`);
    }
    assert.equal(calls.length, 0);
  });

  test("without the header, nothing changes: no session → 401", async () => {
    const jar: SyncJar = { "AX-01": { token: "tok-elena", tokenExp: now + 3_600_000, updatedAt: now } };
    const res = await request("GET", "me", { jar });
    assert.equal(res.status, 401);
    assert.equal(calls.length, 0);
  });
});
