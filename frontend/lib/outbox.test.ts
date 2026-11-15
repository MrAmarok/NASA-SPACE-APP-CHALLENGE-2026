/**
 * Outbox logic: idempotent replays, FIFO flush order, removal on ack, backoff, coalescing,
 * per-owner replay (signed in or not), obsolete toggles, forced retry of refused writes and
 * persistence. Run with `bun test lib/outbox.test.ts` (node:test API).
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ApiError } from "./client-api";
import {
  createOutbox,
  localStorageStorage,
  memoryMeta,
  memoryStorage,
  mergeSettings,
  type Identity,
  type OutboxEntry,
  type OutboxStorage,
  type SendContext,
  type Senders,
} from "./outbox";

/** A fake mission server: dedupes on clientId like the real `onConflictDoNothing` insert. */
function fakeServer() {
  const stored = new Map<string, unknown>();
  const calls: string[] = [];
  let mode: "up" | "down" | "unauthorized" = "up";
  const failures = new Map<string, ApiError>();
  /** Owner each call was sent for (BFF `x-astra-owner`). */
  const owners: (string | null)[] = [];
  /** Owners the "BFF" has no credential for on this device. */
  const noCredential = new Set<string>();
  const send = async (e: OutboxEntry, ctx: SendContext) => {
    calls.push(e.clientId);
    owners.push(ctx.owner);
    if (mode === "down") throw new ApiError("offline", 502, "unreachable");
    if (ctx.owner && noCredential.has(ctx.owner)) throw new ApiError("unauthorized", 401, "owner_unavailable");
    if (mode === "unauthorized") throw new ApiError("unauthorized", 401, "expired");
    const forced = failures.get(e.clientId);
    if (forced) throw forced;
    const duplicate = stored.has(e.clientId);
    if (!duplicate) stored.set(e.clientId, e.payload);
    return { duplicate };
  };
  const senders = new Proxy({} as Senders, { get: () => send });
  return {
    stored,
    calls,
    senders,
    failures,
    owners,
    noCredential,
    set mode(m: typeof mode) {
      mode = m;
    },
  };
}

function setup(
  opts: {
    storage?: OutboxStorage;
    /** Session identity: a code, `{ id, aliases }`, null (GET /me 401: nobody signed in). */
    owner?: string | Identity | null;
  } = {},
) {
  const server = fakeServer();
  let clock = 1_700_000_000_000;
  const storage = opts.storage ?? memoryStorage();
  const released: string[][] = [];
  const outbox = createOutbox({
    storage: () => storage,
    senders: server.senders,
    identity:
      opts.owner === undefined
        ? undefined
        : async () => {
            if (opts.owner === null) throw new ApiError("unauthorized", 401, "Authentication required");
            return opts.owner as string | Identity;
          },
    releaseCredentials: (keep) => void released.push(keep),
    meta: memoryMeta(),
    now: () => clock,
  });
  return {
    server,
    outbox,
    storage,
    released,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

const hydration = (volumeMl: number) => ({ volumeMl, drink: "Eau", at: "2026-11-14T14:00:00Z" });

describe("outbox", () => {
  test("keeps the doctor as owner and the patient as target when replaying a crew measurement", async () => {
    const { server, outbox, storage } = setup({ owner: "AX-03" });
    server.mode = "down";
    const payload = { astronautId: "AX-01", metric: "heart_rate" as const, value: 80, unit: "bpm", measuredAt: "2026-11-15T10:00:00Z" };
    const result = await outbox.enqueue({ kind: "measurement", payload });
    assert.equal(result.status, "queued");
    assert.equal((await storage.getAll())[0].owner, "AX-03");
    server.mode = "up";
    await outbox.flush({ force: true });
    assert.deepEqual(server.stored.get(result.clientId), payload);
    assert.ok(server.owners.every((owner) => owner === "AX-03"));
  });
  test("sends right away when online and removes the entry on ack", async () => {
    const { server, outbox, storage } = setup();
    const result = await outbox.enqueue({ kind: "hydration", payload: hydration(250) });
    assert.equal(result.status, "sent");
    assert.deepEqual(server.calls, [result.clientId]);
    assert.equal(outbox.getSnapshot().pending, 0);
    assert.deepEqual(await storage.getAll(), []);
    assert.ok(outbox.getSnapshot().lastSyncAt);
  });

  test("queues while offline, then replays with the same clientId (idempotent)", async () => {
    const { server, outbox, storage } = setup();
    server.mode = "down";
    const result = await outbox.enqueue({ kind: "hydration", payload: hydration(500) });
    assert.equal(result.status, "queued");
    assert.equal(result.reason, "offline");
    assert.equal(outbox.getSnapshot().pending, 1);
    assert.equal(outbox.getSnapshot().online, false);
    assert.equal((await storage.getAll()).length, 1);

    // The server applied a previous attempt but the answer was lost: the replay is a duplicate.
    server.stored.set(result.clientId, { volumeMl: 500 });
    server.mode = "up";
    const report = await outbox.flush({ force: true });
    assert.deepEqual(report.sent, [result.clientId]);
    assert.deepEqual(server.calls, [result.clientId, result.clientId]);
    assert.equal(server.stored.size, 1, "no duplicate row");
    assert.equal(outbox.getSnapshot().pending, 0);
    assert.equal(outbox.getSnapshot().online, true);
  });

  test("flushes in FIFO order and stops at the first connectivity failure", async () => {
    const { server, outbox } = setup();
    server.mode = "down";
    const a = await outbox.enqueue({ kind: "hydration", payload: hydration(1) });
    const b = await outbox.enqueue({ kind: "measurement", payload: { metric: "heart_rate", value: 70, unit: "bpm", measuredAt: "2026-11-14T14:00:00Z" } });
    const c = await outbox.enqueue({ kind: "questionnaire", payload: { answeredAt: "2026-11-14T14:00:00Z", answers: { mood: 3 } } });
    assert.deepEqual(outbox.pendingEntries().map((e) => e.clientId), [a.clientId, b.clientId, c.clientId]);

    server.calls.length = 0;
    server.mode = "up";
    // b loses the connection: c must not be attempted, a is done.
    server.failures.set(b.clientId, new ApiError("offline", 504, "timeout"));
    const first = await outbox.flush({ force: true });
    assert.deepEqual(server.calls, [a.clientId, b.clientId]);
    assert.deepEqual(first.sent, [a.clientId]);
    assert.equal(first.stopped, "offline");
    assert.deepEqual(outbox.pendingEntries().map((e) => e.clientId), [b.clientId, c.clientId]);

    server.failures.clear();
    server.calls.length = 0;
    await outbox.flush({ force: true });
    assert.deepEqual(server.calls, [b.clientId, c.clientId]);
    assert.equal(outbox.getSnapshot().pending, 0);
  });

  test("4xx goes to failed, 501 is retried later with backoff", async () => {
    const { server, outbox, advance } = setup();
    server.mode = "down";
    const bad = await outbox.enqueue({ kind: "hydration", payload: hydration(-5) });
    const later = await outbox.enqueue({ kind: "alert.acknowledge", payload: { alertId: "al-1" } });
    server.mode = "up";
    server.failures.set(bad.clientId, new ApiError("rejected", 422, "volumeMl must be positive"));
    server.failures.set(later.clientId, new ApiError("unavailable", 501, "Alert storage is not configured"));

    const report = await outbox.flush({ force: true });
    assert.deepEqual(report.failed, [bad.clientId]);
    assert.deepEqual(report.retried, [later.clientId]);
    assert.equal(report.stopped, null, "a 501 does not stop the flush");
    assert.equal(outbox.getSnapshot().pending, 1);
    assert.equal(outbox.getSnapshot().failed, 1);

    // Not due yet: a normal flush skips it; once the backoff elapsed it is sent.
    server.failures.delete(later.clientId);
    server.calls.length = 0;
    await outbox.flush();
    assert.deepEqual(server.calls, []);
    advance(61_000);
    await outbox.flush();
    assert.deepEqual(server.calls, [later.clientId]);
    assert.equal(outbox.getSnapshot().pending, 0);

    await outbox.clearFailed();
    assert.equal(outbox.getSnapshot().failed, 0);
  });

  test("a 401 stops the flush and keeps everything for the next session", async () => {
    const { server, outbox } = setup();
    server.mode = "unauthorized";
    const r = await outbox.enqueue({ kind: "hydration", payload: hydration(250) });
    assert.equal(r.status, "queued");
    assert.equal(r.reason, "unauthorized");
    assert.equal(outbox.getSnapshot().authRequired, true);
    server.mode = "up";
    await outbox.flush({ force: true });
    assert.equal(outbox.getSnapshot().pending, 0);
    assert.equal(outbox.getSnapshot().authRequired, false);
  });

  test("coalesces writes that share a key (latest state wins)", async () => {
    const { server, outbox } = setup();
    server.mode = "down";
    await outbox.enqueue({ kind: "reminder.update", payload: { ruleId: "rr-bp", patch: { active: false } }, coalesceKey: "reminder:rr-bp" });
    await outbox.enqueue({ kind: "reminder.update", payload: { ruleId: "rr-bp", patch: { active: true } }, coalesceKey: "reminder:rr-bp" });
    await outbox.enqueue({ kind: "reminder.update", payload: { ruleId: "rr-x", patch: { active: true } }, coalesceKey: "reminder:rr-x" });
    const pending = outbox.pendingEntries();
    assert.equal(pending.length, 2);
    assert.deepEqual((pending[0].payload as { patch: unknown }).patch, { active: true });
  });

  test("concurrent flushes are single-flight", async () => {
    const { server, outbox } = setup();
    server.mode = "down";
    await outbox.enqueue({ kind: "hydration", payload: hydration(1) });
    await outbox.enqueue({ kind: "hydration", payload: hydration(2) });
    server.mode = "up";
    server.calls.length = 0;
    await Promise.all([outbox.flush({ force: true }), outbox.flush({ force: true }), outbox.flush({ force: true })]);
    assert.equal(server.calls.length, 2);
  });

  test("a 404 on a content-less toggle is dropped, content stays as refused", async () => {
    const { server, outbox } = setup();
    server.mode = "down";
    const read = await outbox.enqueue({ kind: "medical.read", payload: { recordId: "mr-1108" } });
    const note = await outbox.enqueue({ kind: "medical.note", payload: { recordId: "mr-1108", text: "RAS", at: "2026-11-14T14:00:00Z" } });
    server.mode = "up";
    server.failures.set(read.clientId, new ApiError("rejected", 404, "Medical record mr-1108 not found"));
    server.failures.set(note.clientId, new ApiError("rejected", 404, "Medical record mr-1108 not found"));

    const report = await outbox.flush({ force: true });
    assert.deepEqual(report.dropped, [read.clientId], "nothing left to sync for a read mark");
    assert.deepEqual(report.failed, [note.clientId], "a typed note is never dropped silently");
    assert.equal(outbox.getSnapshot().failed, 1);
  });

  test("« Réessayer » replays the refused writes too", async () => {
    const { server, outbox } = setup();
    server.mode = "down";
    const r = await outbox.enqueue({ kind: "hydration", payload: hydration(250) });
    server.mode = "up";
    server.failures.set(r.clientId, new ApiError("rejected", 400, "bad payload"));
    await outbox.flush({ force: true });
    assert.equal(outbox.getSnapshot().failed, 1);

    // A plain flush leaves it aside; the forced retry sends it again (fixed server-side).
    server.failures.clear();
    server.calls.length = 0;
    await outbox.flush({ force: true });
    assert.deepEqual(server.calls, []);
    const report = await outbox.flush({ force: true, includeFailed: true });
    assert.deepEqual(report.sent, [r.clientId]);
    assert.equal(outbox.getSnapshot().failed, 0);
    assert.equal(outbox.getSnapshot().pending, 0);
  });

  test("each crew member's writes are replayed for them, whoever is signed in", async () => {
    const storage = memoryStorage();
    const elena = setup({ storage, owner: "AX-01" });
    elena.outbox.setCurrentOwner("AX-01");
    elena.server.mode = "down";
    await elena.outbox.enqueue({ kind: "hydration", payload: hydration(250) });
    assert.equal((await storage.getAll())[0].owner, "AX-01");

    // Kenji signs in on the same station: his own write goes, Elena's is sent for Elena.
    const kenji = setup({ storage, owner: "AX-02" });
    kenji.outbox.setCurrentOwner("AX-02");
    await kenji.outbox.init();
    kenji.server.noCredential.add("AX-01");
    kenji.server.mode = "down";
    await kenji.outbox.enqueue({ kind: "hydration", payload: hydration(100) });
    kenji.server.mode = "up";
    kenji.server.owners.length = 0;
    await kenji.outbox.flush({ force: true });
    assert.deepEqual(kenji.server.owners, ["AX-01", "AX-02"], "each write carries its author");
    assert.equal(kenji.outbox.getSnapshot().pending, 1, "no credential for Elena yet: hers waits");
    assert.equal(kenji.outbox.getSnapshot().authRequired, false, "Kenji's own session is fine");
    assert.equal(kenji.outbox.getSnapshot().waitingFor, "AX-01");

    // A credential for Elena is on the device (kept at her logout): it goes, then is released.
    kenji.server.noCredential.clear();
    await kenji.outbox.flush({ force: true });
    assert.equal((await storage.getAll()).length, 0);
    assert.deepEqual(kenji.released, [[]], "Elena's queue is empty: her kept credential can go");
  });

  test("nobody signed in: the writes of a known author still go out", async () => {
    const storage = memoryStorage();
    const before = setup({ storage, owner: "AX-03" });
    before.outbox.setCurrentOwner("AX-03");
    before.server.mode = "down";
    const r = await before.outbox.enqueue({ kind: "questionnaire", payload: { answeredAt: "2026-11-14T14:00:00Z", answers: { mood: 4 } } });

    // Crew screen after logout: GET /me is a 401, the BFF uses the device sync credential.
    const crewScreen = setup({ storage, owner: null });
    await crewScreen.outbox.init();
    const report = await crewScreen.outbox.flush({ force: true });
    assert.deepEqual(report.sent, [r.clientId]);
    assert.deepEqual(crewScreen.server.owners, ["AX-03"]);
    assert.deepEqual(crewScreen.released, [[]]);
  });

  test("writes stamped with the older user id are sent as the astronaut code", async () => {
    const storage = memoryStorage();
    const legacy = setup({ storage, owner: "user-elena" });
    legacy.server.mode = "down";
    await legacy.outbox.enqueue({ kind: "hydration", payload: hydration(250) });
    assert.equal((await storage.getAll())[0].owner, "user-elena");

    const now = setup({ storage, owner: { id: "AX-01", aliases: ["user-elena"] } });
    await now.outbox.init();
    await now.outbox.flush({ force: true });
    assert.deepEqual(now.server.owners, ["AX-01"]);
    assert.equal(now.outbox.getSnapshot().pending, 0);
  });

  test("persists in localStorage across page loads", async () => {
    const data = new Map<string, string>();
    const ls = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    } as Storage;

    const first = setup({ storage: localStorageStorage(ls) });
    first.server.mode = "down";
    const { clientId } = await first.outbox.enqueue({ kind: "hydration", payload: hydration(250) });
    assert.equal(JSON.parse(data.get("astra.outbox.v1")!).length, 1);

    const second = setup({ storage: localStorageStorage(ls) });
    await second.outbox.init();
    assert.equal(second.outbox.getSnapshot().pending, 1);
    await second.outbox.flush({ force: true });
    assert.deepEqual(second.server.calls, [clientId]);
    assert.deepEqual(JSON.parse(data.get("astra.outbox.v1")!), []);
  });

  test("a broken storage falls back to memory without throwing", async () => {
    const broken: OutboxStorage = {
      name: "localstorage",
      getAll: async () => {
        throw new Error("quota");
      },
      put: async () => {
        throw new Error("quota");
      },
      delete: async () => {
        throw new Error("quota");
      },
    };
    const { outbox, server } = setup({ storage: broken });
    server.mode = "down";
    const r = await outbox.enqueue({ kind: "hydration", payload: hydration(250) });
    assert.equal(r.status, "queued");
    server.mode = "up";
    await outbox.flush({ force: true });
    assert.equal(outbox.getSnapshot().pending, 0);
  });

  test("mergeSettings keeps unrelated settings and merges privacy", () => {
    const merged = mergeSettings(
      { defaultPeriod: "7d", privacy: { offlineRetentionDays: 30, sessionLockMinutes: 5, shareReadinessWithCommand: true } },
      { privacy: { shareReadinessWithCommand: false, sessionLockMinutes: 0 } },
    );
    assert.deepEqual(merged, {
      defaultPeriod: "7d",
      privacy: { offlineRetentionDays: 30, sessionLockMinutes: 0, shareReadinessWithCommand: false },
    });
  });
});
