/**
 * Outbox logic: idempotent replays, FIFO flush order, removal on ack, backoff, coalescing,
 * owner isolation and persistence. Run with `bun test lib/outbox.test.ts` (node:test API).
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
  type OutboxEntry,
  type OutboxStorage,
  type Senders,
} from "./outbox";

/** A fake mission server: dedupes on clientId like the real `onConflictDoNothing` insert. */
function fakeServer() {
  const stored = new Map<string, unknown>();
  const calls: string[] = [];
  let mode: "up" | "down" | "unauthorized" = "up";
  const failures = new Map<string, ApiError>();
  const send = async (e: OutboxEntry) => {
    calls.push(e.clientId);
    if (mode === "down") throw new ApiError("offline", 502, "unreachable");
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
    set mode(m: typeof mode) {
      mode = m;
    },
  };
}

function setup(opts: { storage?: OutboxStorage; owner?: string | null } = {}) {
  const server = fakeServer();
  let clock = 1_700_000_000_000;
  const storage = opts.storage ?? memoryStorage();
  const outbox = createOutbox({
    storage: () => storage,
    senders: server.senders,
    identity: opts.owner === undefined ? undefined : async () => opts.owner ?? null,
    meta: memoryMeta(),
    now: () => clock,
  });
  return {
    server,
    outbox,
    storage,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

const hydration = (volumeMl: number) => ({ volumeMl, drink: "Eau", at: "2026-11-14T14:00:00Z" });

describe("outbox", () => {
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
    const bad = await outbox.enqueue({ kind: "request.skip", payload: { requestId: "unknown" } });
    const later = await outbox.enqueue({ kind: "alert.acknowledge", payload: { alertId: "al-1" } });
    server.mode = "up";
    server.failures.set(bad.clientId, new ApiError("rejected", 404, "Request not found"));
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

  test("replays only the signed-in crew member's writes", async () => {
    const storage = memoryStorage();
    const elena = setup({ storage, owner: "user-elena" });
    elena.server.mode = "down";
    await elena.outbox.enqueue({ kind: "hydration", payload: hydration(250) });
    // Written before the owner was known, claimed by the immediate flush's GET /me.
    assert.equal((await storage.getAll())[0].owner, "user-elena");

    const kenji = setup({ storage, owner: "user-kenji" });
    await kenji.outbox.init();
    await kenji.outbox.flush({ force: true });
    assert.deepEqual(kenji.server.calls, [], "Elena's write is not sent with Kenji's session");
    assert.equal(kenji.outbox.getSnapshot().pending, 1);

    const back = setup({ storage, owner: "user-elena" });
    await back.outbox.init();
    await back.outbox.flush({ force: true });
    assert.equal(back.server.calls.length, 1);
    assert.equal((await storage.getAll()).length, 0);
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
