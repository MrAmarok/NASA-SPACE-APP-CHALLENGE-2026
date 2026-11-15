/**
 * Offline outbox (docs/Stack_Technique.md "offline-first", Interface_Donnees_API.md §1).
 *
 * Every browser write is an entry `{ clientId, kind, payload }`:
 *  - persisted first (IndexedDB, else localStorage, else memory — every access in try/catch),
 *    so the UI can update optimistically and nothing is lost when the mission server is down;
 *  - replayed in FIFO order (`seq`) through lib/client-api with the SAME clientId, so a retry
 *    after a lost answer never creates a duplicate server-side;
 *  - removed only once the server acknowledged it (2xx, including `duplicate: true`).
 *
 * Flush triggers: right after `enqueue`, the reconnection (`online` event, or a /health probe
 * answering again after a failure — every 10 s while offline), window focus / tab visible, an
 * interval, and « Réessayer la synchro » (`flush({ force: true, includeFailed: true })`). A
 * reconnection first resumes an offline login (Server Action), then replays everything (force).
 * A flush stops at the first connectivity failure (offline / 502 / 504), keeping the order of what
 * is left. A 501 (domain not persisted yet) or 5xx is retried later with backoff; a 404 on a
 * content-less toggle (read / acknowledge / skip…) is dropped as obsolete; other 4xx are moved
 * aside as `failed` (shown, retried by « Réessayer », discarded by « Écarter »).
 *
 * Shared station, signed in or not: each entry remembers its author (astronaut code, set by the
 * app shell — `setCurrentOwner`) and is sent with `x-astra-owner`. The BFF uses the session when
 * it is that astronaut's, else the device sync credential kept for them (token kept at logout,
 * or PIN of an offline login checked once the server is back — lib/server/sync-jar.ts). A 401
 * only holds that astronaut's writes; the others go on. Once someone's queue is empty, their
 * kept credential is released (`releaseCredentials`). `resetIdentity()` must be called on logout.
 */
import { useEffectEvent, useEffect, useSyncExternalStore } from "react";
import {
  ApiError,
  acknowledgeAlert,
  addMedicalNote,
  createDashboard,
  createReminderRule,
  escalateAlert,
  getMe,
  getPreferences,
  listDashboards,
  markMedicalRecordRead,
  newClientId,
  patchPreferences,
  patchReminderRule,
  ping,
  postExertion,
  postHydration,
  postMeasurement,
  postQuestionnaire,
  putDashboardResolving,
  skipRequest,
  type ApiDashboard,
  type ApiErrorKind,
  type ApiLayoutItem,
  type ApiWidget,
  type CallOptions,
  type ExertionInput,
  type HydrationInput,
  type MeasurementInput,
  type MedicalNoteInput,
  type PreferencesPatch,
  type QuestionnaireInput,
  type ReminderRuleInput,
  type ReminderRulePatch,
} from "./client-api";

/* ------------------------------------------------------------------------------------------ */
/* Entries                                                                                     */
/* ------------------------------------------------------------------------------------------ */

export type DashboardPayload = {
  /** Local cache key (components/dashboard/layout.ts storageKey). */
  astronautId?: string;
  name: string;
  layout: ApiLayoutItem[];
  widgets: ApiWidget[];
  /** When the user saved the layout — "most recent wins" on a 409. */
  updatedAt: string;
  dashboardId?: string;
  /** Version the edit was based on (conflict detection). */
  baseVersion?: number;
};

export type OutboxPayloads = {
  questionnaire: QuestionnaireInput;
  "request.skip": { requestId: string };
  hydration: HydrationInput;
  measurement: MeasurementInput;
  preferences: PreferencesPatch;
  dashboard: DashboardPayload;
  "reminder.create": ReminderRuleInput;
  "reminder.update": { ruleId: string; patch: ReminderRulePatch };
  "alert.acknowledge": { alertId: string };
  "alert.escalate": { alertId: string; message?: string };
  "medical.note": { recordId: string } & MedicalNoteInput;
  "medical.read": { recordId: string };
  "exercise.exertion": { sessionId: string } & ExertionInput;
};

export type OutboxKind = keyof OutboxPayloads;

export type OutboxEntry<K extends OutboxKind = OutboxKind> = {
  /** Idempotency key sent to the server (§1). Also the storage key. */
  clientId: string;
  kind: K;
  payload: OutboxPayloads[K];
  createdAt: string;
  /** FIFO order. */
  seq: number;
  attempts: number;
  /** Epoch ms before which a non-forced flush skips the entry (backoff). */
  nextAttemptAt: number;
  /** Session owner (GET /me user id); null until known. */
  owner: string | null;
  /** A newer entry with the same key replaces a pending one (dashboard, preferences, toggles). */
  coalesceKey?: string;
  state: "pending" | "failed";
  lastError?: string;
  lastErrorKind?: ApiErrorKind | "unexpected";
};

/** `owner`: the astronaut the write is sent for (BFF `x-astra-owner`), null = the session's. */
export type SendContext = { owner: string | null };
export type Sender = (entry: OutboxEntry, ctx: SendContext) => Promise<unknown>;
export type Senders = { [K in OutboxKind]: (entry: OutboxEntry<K>, ctx: SendContext) => Promise<unknown> };

/* ------------------------------------------------------------------------------------------ */
/* Storage drivers                                                                             */
/* ------------------------------------------------------------------------------------------ */

export interface OutboxStorage {
  readonly name: "indexeddb" | "localstorage" | "memory";
  getAll(): Promise<OutboxEntry[]>;
  put(entry: OutboxEntry): Promise<void>;
  delete(clientId: string): Promise<void>;
}

export function memoryStorage(): OutboxStorage {
  const map = new Map<string, OutboxEntry>();
  return {
    name: "memory",
    async getAll() {
      return [...map.values()].map((e) => structuredClone(e));
    },
    async put(entry) {
      map.set(entry.clientId, structuredClone(entry));
    },
    async delete(clientId) {
      map.delete(clientId);
    },
  };
}

const LS_KEY = "astra.outbox.v1";

export function localStorageStorage(ls: Storage, key = LS_KEY): OutboxStorage {
  const read = (): OutboxEntry[] => {
    try {
      const data: unknown = JSON.parse(ls.getItem(key) ?? "[]");
      return Array.isArray(data) ? (data as OutboxEntry[]) : [];
    } catch {
      return [];
    }
  };
  const write = (list: OutboxEntry[]) => ls.setItem(key, JSON.stringify(list));
  return {
    name: "localstorage",
    async getAll() {
      return read();
    },
    async put(entry) {
      write([...read().filter((e) => e.clientId !== entry.clientId), entry]);
    },
    async delete(clientId) {
      write(read().filter((e) => e.clientId !== clientId));
    },
  };
}

const IDB_NAME = "astra";
const IDB_STORE = "outbox";

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function indexedDbStorage(factory: IDBFactory, timeoutMs = 3_000): Promise<OutboxStorage> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("IndexedDB open timeout")), timeoutMs);
    const req = factory.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE, { keyPath: "clientId" });
    };
    req.onsuccess = () => {
      clearTimeout(timer);
      resolve(req.result);
    };
    req.onerror = () => {
      clearTimeout(timer);
      reject(req.error);
    };
    req.onblocked = () => {
      clearTimeout(timer);
      reject(new Error("IndexedDB blocked"));
    };
  });
  const store = (mode: IDBTransactionMode) => db.transaction(IDB_STORE, mode).objectStore(IDB_STORE);
  return {
    name: "indexeddb",
    async getAll() {
      return (await idbRequest(store("readonly").getAll())) as OutboxEntry[];
    },
    async put(entry) {
      await idbRequest(store("readwrite").put(entry));
    },
    async delete(clientId) {
      await idbRequest(store("readwrite").delete(clientId));
    },
  };
}

/** IndexedDB, else localStorage, else memory — never throws. */
export async function pickBrowserStorage(): Promise<OutboxStorage> {
  try {
    if (typeof indexedDB !== "undefined") {
      const idb = await indexedDbStorage(indexedDB);
      await idb.getAll();
      return idb;
    }
  } catch {
    /* private mode, blocked, quota… */
  }
  try {
    const ls = window.localStorage;
    ls.setItem(`${LS_KEY}.probe`, "1");
    ls.removeItem(`${LS_KEY}.probe`);
    return localStorageStorage(ls);
  } catch {
    return memoryStorage();
  }
}

/** Small key/value for sync metadata (last sync time). */
export type MetaStore = { get(key: string): string | null; set(key: string, value: string): void };

const browserMeta: MetaStore = {
  get(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  },
};

export function memoryMeta(): MetaStore {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
}

/* ------------------------------------------------------------------------------------------ */
/* Outbox                                                                                      */
/* ------------------------------------------------------------------------------------------ */

export type OutboxSnapshot = {
  /** False until the stored entries are loaded (render server-provided values meanwhile). */
  ready: boolean;
  pending: number;
  failed: number;
  flushing: boolean;
  /** Browser online and the last request reached the mission server. */
  online: boolean;
  /** The signed-in astronaut's writes got a 401: the session must be renewed. */
  authRequired: boolean;
  /** Other astronauts whose queued writes wait for them to sign in again here ("AX-01, AX-03"). */
  waitingFor: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  storage: OutboxStorage["name"] | "none";
};

export type FlushReport = {
  sent: string[];
  failed: string[];
  retried: string[];
  /** Obsolete toggles dropped (404 on a target the server does not know). */
  dropped: string[];
  /** Why the flush stopped early (offline), or `unauthorized` when every attempt got a 401. */
  stopped: "offline" | "unauthorized" | null;
};

export type EnqueueResult = {
  clientId: string;
  /** sent = acknowledged by the server; queued = stored, replayed later; rejected = refused (4xx). */
  status: "sent" | "queued" | "rejected";
  /** Why it is still queued (offline, unauthorized, unavailable…) or was rejected. */
  reason?: ApiErrorKind | "unexpected" | "timeout";
};

export type OutboxOptions = {
  storage: () => Promise<OutboxStorage> | OutboxStorage;
  senders: Partial<Senders>;
  /**
   * Who the session is (GET /me): astronaut code, plus aliases (backend user id of older
   * entries). Throw ApiError("offline") to stop the flush; "unauthorized" = no session.
   */
  identity?: () => Promise<Identity | string | null>;
  /** Called when someone's queue emptied, with the owners that still have pending writes. */
  releaseCredentials?: (keepOwners: string[]) => unknown;
  /** Connectivity probe used when nothing is pending. */
  probe?: () => Promise<unknown>;
  meta?: MetaStore;
  now?: () => number;
  /** Browser offline flag (navigator.onLine === false). */
  isOffline?: () => boolean;
};

const LAST_SYNC_KEY = "astra.sync.lastSyncAt";
const BASE_BACKOFF_MS = 2_000;
const MAX_BACKOFF_MS = 5 * 60_000;
const UNAVAILABLE_BACKOFF_MS = 60_000;
/** Unexpected (non-HTTP) errors are given up after this many attempts. */
const MAX_UNEXPECTED_ATTEMPTS = 8;
const MAX_FAILED_KEPT = 50;

export type Identity = { id: string; aliases?: string[] };

function toIdentity(value: Identity | string | null): Identity | null {
  if (!value) return null;
  return typeof value === "string" ? { id: value, aliases: [] } : value;
}

/** Content-less toggles: when the server does not know the target (404 / 410) there is nothing left to sync. */
const OBSOLETE_WHEN_MISSING: ReadonlySet<OutboxKind> = new Set<OutboxKind>([
  "medical.read",
  "alert.acknowledge",
  "request.skip",
  "reminder.update",
]);

function isObsolete(entry: OutboxEntry, error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 410) && OBSOLETE_WHEN_MISSING.has(entry.kind);
}

function errorKind(error: unknown): ApiErrorKind | "unexpected" {
  return error instanceof ApiError ? error.kind : "unexpected";
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) return `${error.kind} (${error.status}): ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}

export class Outbox {
  private readonly opts: OutboxOptions;
  private storage: OutboxStorage | null = null;
  private initPromise: Promise<void> | null = null;
  private readonly entries = new Map<string, OutboxEntry>();
  private readonly listeners = new Set<() => void>();
  private readonly syncedListeners = new Set<(acked: OutboxEntry[]) => void>();
  private flushing: Promise<FlushReport> | null = null;
  private rerun = false;
  private rerunForce = false;
  private rerunFailed = false;
  private lastSeq = 0;
  /** Who the session is (GET /me); undefined = not resolved in this page session, null = no session. */
  private sessionIdent: Identity | null | undefined = undefined;
  /** Astronaut signed in on this screen (set by the app shell): stamps new entries. */
  private currentOwner: string | null = null;
  /** Owners ("" = the session itself) whose last attempt got a 401: waiting for a sign-in. */
  private readonly blocked = new Set<string>();
  private offline = false;
  private lastError: string | null = null;
  private lastSyncAt: string | null = null;
  private snapshot: OutboxSnapshot;
  private onChangeElsewhere: (() => void) | null = null;

  constructor(opts: OutboxOptions) {
    this.opts = opts;
    this.lastSyncAt = opts.meta?.get(LAST_SYNC_KEY) ?? null;
    this.snapshot = this.buildSnapshot(false);
  }

  private now() {
    return this.opts.now?.() ?? Date.now();
  }

  /** Loads the stored entries (idempotent). */
  init(): Promise<void> {
    this.initPromise ??= (async () => {
      try {
        this.storage = await this.opts.storage();
      } catch {
        this.storage = memoryStorage();
      }
      await this.reload();
    })();
    return this.initPromise;
  }

  /** Re-reads the storage (another tab changed it). */
  async reload(): Promise<void> {
    if (!this.storage) return;
    let list: OutboxEntry[] = [];
    try {
      list = await this.storage.getAll();
    } catch {
      return;
    }
    this.entries.clear();
    for (const e of list) {
      this.entries.set(e.clientId, e);
      this.lastSeq = Math.max(this.lastSeq, e.seq);
    }
    this.emit();
  }

  /** Called after each local change so other tabs reload (wired by the browser singleton). */
  setChangeBroadcaster(fn: (() => void) | null) {
    this.onChangeElsewhere = fn;
  }

  private async save(entry: OutboxEntry) {
    this.entries.set(entry.clientId, entry);
    try {
      await this.storage?.put(entry);
    } catch {
      /* stays in memory for this session */
    }
  }

  private async drop(clientId: string) {
    this.entries.delete(clientId);
    try {
      await this.storage?.delete(clientId);
    } catch {
      /* ignore */
    }
  }

  private nextSeq() {
    this.lastSeq = Math.max(this.lastSeq + 1, this.now() * 1000);
    return this.lastSeq;
  }

  /** Pending entries in replay order. */
  pendingEntries(): OutboxEntry[] {
    return [...this.entries.values()].filter((e) => e.state === "pending").sort((a, b) => a.seq - b.seq);
  }

  failedEntries(): OutboxEntry[] {
    return [...this.entries.values()].filter((e) => e.state === "failed").sort((a, b) => a.seq - b.seq);
  }

  /** Authors of the pending entries (their sync credentials must be kept). */
  pendingOwners(): string[] {
    return [...new Set(this.pendingEntries().map((e) => e.owner).filter((o): o is string => !!o))];
  }

  /** True when a pending entry matches (e.g. "a dashboard layout is waiting to be sent"). */
  hasPending(predicate: (e: OutboxEntry) => boolean): boolean {
    return this.pendingEntries().some(predicate);
  }

  /** Owner an entry is replayed for: its own (older user ids mapped to the code), else the session's. */
  private ownerOf(entry: OutboxEntry, ident: Identity | null | undefined): string | null {
    if (entry.owner && ident && ident.aliases?.includes(entry.owner)) return ident.id;
    return entry.owner ?? ident?.id ?? this.currentOwner ?? null;
  }

  /** The astronaut signed in on this screen (null on the crew screen / after logout). */
  setCurrentOwner(owner: string | null) {
    if (owner === this.currentOwner) return;
    this.currentOwner = owner;
    this.blocked.clear();
    this.emit();
  }

  /** Stamps the entries written before the owner was known (logout: they keep their author). */
  async claimUnowned(owner: string) {
    let changed = false;
    for (const e of this.pendingEntries()) {
      if (e.owner) continue;
      await this.save({ ...e, owner });
      changed = true;
    }
    if (changed) this.changed();
  }

  /**
   * Stores a write and tries to send it right away. Resolves once the server acknowledged it,
   * or as soon as it is known to be queued (offline, 401, 501…), or after `waitMs`.
   */
  async enqueue<K extends OutboxKind>(
    input: { kind: K; payload: OutboxPayloads[K]; coalesceKey?: string; clientId?: string },
    { waitMs = 6_000 }: { waitMs?: number } = {},
  ): Promise<EnqueueResult> {
    await this.init();
    const owner = this.currentOwner ?? this.sessionIdent?.id ?? null;
    if (input.coalesceKey) {
      for (const e of this.pendingEntries()) {
        if (e.coalesceKey === input.coalesceKey && (e.owner === owner || e.owner === null)) await this.drop(e.clientId);
      }
    }
    const entry: OutboxEntry<K> = {
      clientId: input.clientId ?? newClientId(),
      kind: input.kind,
      payload: input.payload,
      createdAt: new Date(this.now()).toISOString(),
      seq: this.nextSeq(),
      attempts: 0,
      nextAttemptAt: 0,
      owner,
      coalesceKey: input.coalesceKey,
      state: "pending",
    };
    await this.save(entry as OutboxEntry);
    this.changed();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), waitMs);
    });
    const outcome = await Promise.race([this.flush().then(() => "flushed" as const), timedOut]);
    clearTimeout(timer);
    return this.resultOf(entry.clientId, outcome === "timeout" ? "timeout" : undefined);
  }

  private resultOf(clientId: string, timeout?: "timeout"): EnqueueResult {
    const e = this.entries.get(clientId);
    if (!e) return { clientId, status: "sent" };
    if (e.state === "failed") return { clientId, status: "rejected", reason: e.lastErrorKind ?? "rejected" };
    const blocked = this.blocked.has(this.ownerOf(e, this.sessionIdent) ?? "");
    const reason = blocked ? "unauthorized" : this.offline ? "offline" : (e.lastErrorKind ?? timeout);
    return { clientId, status: "queued", reason };
  }

  /**
   * Replays the due entries — all of them with `force`, plus the refused ones with
   * `includeFailed` (« Réessayer la synchro »). Single-flight.
   */
  flush({ force = false, includeFailed = false }: { force?: boolean; includeFailed?: boolean } = {}): Promise<FlushReport> {
    if (this.flushing) {
      this.rerun = true;
      this.rerunForce ||= force;
      this.rerunFailed ||= includeFailed;
      return this.flushing;
    }
    const run = async () => {
      await this.init();
      let report = await this.flushOnce(force, includeFailed);
      while (this.rerun && report.stopped !== "offline") {
        const again = this.rerunForce;
        const failedAgain = this.rerunFailed;
        this.rerun = false;
        this.rerunForce = false;
        this.rerunFailed = false;
        const next = await this.flushOnce(again, failedAgain);
        report = {
          sent: [...report.sent, ...next.sent],
          failed: [...report.failed, ...next.failed],
          retried: [...report.retried, ...next.retried],
          dropped: [...report.dropped, ...next.dropped],
          stopped: next.stopped,
        };
      }
      this.rerun = false;
      this.rerunForce = false;
      this.rerunFailed = false;
      return report;
    };
    this.flushing = run().finally(() => {
      this.flushing = null;
      this.emit();
    });
    this.emit();
    return this.flushing;
  }

  private async flushOnce(force: boolean, includeFailed: boolean): Promise<FlushReport> {
    const report: FlushReport = { sent: [], failed: [], retried: [], dropped: [], stopped: null };
    let changed = false;
    if (includeFailed) {
      // Refused writes get another chance (the cause may be fixed server-side).
      for (const e of this.failedEntries()) {
        await this.save({ ...e, state: "pending", attempts: 0, nextAttemptAt: 0 });
        changed = true;
      }
    }
    const now = this.now();
    const due = this.pendingEntries().filter((e) => force || e.nextAttemptAt <= now);
    if (!due.length) {
      if (changed) this.changed();
      return report;
    }

    if (this.opts.isOffline?.()) {
      this.offline = true;
      report.stopped = "offline";
      if (changed) this.changed();
      else this.emit();
      return report;
    }

    // Who is signed in? Doubles as the connectivity check. No session is fine: the writes of a
    // known astronaut still go out with the device sync credential (BFF `x-astra-owner`).
    let ident = this.sessionIdent;
    if (this.opts.identity) {
      try {
        ident = toIdentity(await this.opts.identity());
      } catch (error) {
        const kind = errorKind(error);
        if (kind === "offline") {
          this.markOffline(error);
          report.stopped = "offline";
          if (changed) this.changed();
          return report;
        }
        if (kind === "unauthorized") ident = null;
      }
      this.sessionIdent = ident;
    }

    const acked: OutboxEntry[] = [];
    const blockedNow = new Set<string>();
    for (const entry of due) {
      if (!this.entries.has(entry.clientId)) continue; // coalesced away meanwhile
      const owner = this.ownerOf(entry, ident);
      const key = owner ?? "";
      if (blockedNow.has(key)) continue; // keep this owner's order: nothing after a 401
      if (owner && entry.owner !== owner) await this.save({ ...entry, owner });
      const current = this.entries.get(entry.clientId) ?? entry;
      const send = this.opts.senders[entry.kind] as Sender | undefined;
      if (!send) continue;
      changed = true;
      try {
        await send(current, { owner });
        await this.drop(entry.clientId);
        acked.push(current);
        report.sent.push(entry.clientId);
        this.blocked.delete(key);
      } catch (error) {
        const kind = errorKind(error);
        if (kind === "offline") {
          await this.bump(current, kind, error);
          report.retried.push(entry.clientId);
          this.markOffline(error);
          report.stopped = "offline";
          break;
        }
        if (kind === "unauthorized") {
          // No valid credential for this astronaut on this device (yet): the others go on.
          await this.bump(current, kind, error);
          report.retried.push(entry.clientId);
          blockedNow.add(key);
          this.blocked.add(key);
          this.lastError = errorText(error);
          if (ident && owner === ident.id) this.sessionIdent = undefined;
          continue;
        }
        if (isObsolete(current, error)) {
          // A toggle on something the server does not know (e.g. a record seen in demo data).
          await this.drop(entry.clientId);
          report.dropped.push(entry.clientId);
          console.info(`[outbox] ${entry.kind} ${entry.clientId} dropped, target unknown to the server:`, errorText(error));
          continue;
        }
        if (kind === "rejected" || kind === "conflict" || (kind === "unexpected" && current.attempts + 1 >= MAX_UNEXPECTED_ATTEMPTS)) {
          await this.fail(current, error);
          report.failed.push(entry.clientId);
          continue;
        }
        // unavailable (501), server (5xx), unexpected: later, with backoff.
        await this.bump(current, kind, error);
        report.retried.push(entry.clientId);
      }
    }

    if (report.stopped !== "offline") {
      this.offline = false;
      if (!blockedNow.size) this.lastError = null;
      this.lastSyncAt = new Date(this.now()).toISOString();
      this.opts.meta?.set(LAST_SYNC_KEY, this.lastSyncAt);
      if (blockedNow.size && !report.sent.length) report.stopped = "unauthorized";
    }
    if (changed) this.changed();
    else this.emit();
    if (acked.length) for (const l of this.syncedListeners) l(acked);

    // Someone else's queue just emptied: its kept credential can go.
    const sessionOwner = ident?.id ?? null;
    const stillPending = new Set(this.pendingOwners());
    const drained = acked.some((e) => e.owner && e.owner !== sessionOwner && e.owner !== this.currentOwner && !stillPending.has(e.owner));
    if (drained) {
      // Not awaited: a Server Action roundtrip must not hold the flush (nor `enqueue`).
      void Promise.resolve()
        .then(() => this.opts.releaseCredentials?.([...stillPending]))
        .catch(() => {
          /* best effort: retried after the next drain / page load */
        });
    }
    return report;
  }

  private markOffline(error: unknown) {
    this.offline = true;
    this.lastError = errorText(error);
    this.emit();
  }

  private async bump(entry: OutboxEntry, kind: ApiErrorKind | "unexpected", error: unknown) {
    const attempts = entry.attempts + 1;
    const backoff =
      kind === "unavailable"
        ? Math.max(UNAVAILABLE_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** attempts)
        : BASE_BACKOFF_MS * 2 ** (attempts - 1);
    await this.save({
      ...entry,
      attempts,
      nextAttemptAt: this.now() + Math.min(MAX_BACKOFF_MS, backoff),
      lastError: errorText(error),
      lastErrorKind: kind,
    });
  }

  private async fail(entry: OutboxEntry, error: unknown) {
    await this.save({
      ...entry,
      attempts: entry.attempts + 1,
      state: "failed",
      lastError: errorText(error),
      lastErrorKind: errorKind(error),
    });
    const failed = this.failedEntries();
    for (const old of failed.slice(0, Math.max(0, failed.length - MAX_FAILED_KEPT))) await this.drop(old.clientId);
    console.warn(`[outbox] ${entry.kind} ${entry.clientId} refused by the server:`, errorText(error));
  }

  /** Clears the refused writes kept for diagnostics (« Écarter »). */
  async clearFailed() {
    for (const e of this.failedEntries()) await this.drop(e.clientId);
    this.changed();
  }

  /** Forget the session (logout / switch of crew member on the station). */
  resetIdentity() {
    this.sessionIdent = undefined;
    this.currentOwner = null;
    this.blocked.clear();
    this.emit();
  }

  /** Connectivity check (GET /health); clears the offline flag once the mission server answers. */
  async probe(): Promise<boolean> {
    if (!this.opts.probe) return !this.offline;
    if (this.opts.isOffline?.()) {
      this.offline = true;
      this.emit();
      return false;
    }
    try {
      await this.opts.probe();
      this.offline = false;
    } catch (error) {
      if (errorKind(error) === "offline") this.offline = true;
    }
    this.emit();
    return !this.offline;
  }

  setBrowserOffline(offline: boolean) {
    if (offline) this.offline = true;
    this.emit();
  }

  /* ---- subscriptions ---- */

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Called with the entries the server acknowledged, after each flush that sent something. */
  onSynced(listener: (acked: OutboxEntry[]) => void): () => void {
    this.syncedListeners.add(listener);
    return () => this.syncedListeners.delete(listener);
  }

  getSnapshot = (): OutboxSnapshot => this.snapshot;

  private buildSnapshot(ready: boolean): OutboxSnapshot {
    let pending = 0;
    let failed = 0;
    for (const e of this.entries.values()) {
      if (e.state === "pending") pending += 1;
      else failed += 1;
    }
    const self = new Set(["", this.currentOwner ?? "", this.sessionIdent?.id ?? ""]);
    const waiting = new Set<string>();
    let authRequired = false;
    for (const e of this.entries.values()) {
      if (e.state !== "pending") continue;
      const key = this.ownerOf(e, this.sessionIdent) ?? "";
      if (!this.blocked.has(key)) continue;
      if (self.has(key)) authRequired = true;
      else waiting.add(key);
    }
    return {
      ready,
      pending,
      failed,
      flushing: this.flushing !== null,
      online: !this.offline,
      authRequired,
      waitingFor: waiting.size ? [...waiting].sort().join(", ") : null,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
      storage: this.storage?.name ?? "none",
    };
  }

  private emit() {
    const next = this.buildSnapshot(this.storage !== null);
    const prev = this.snapshot;
    const same = (Object.keys(next) as (keyof OutboxSnapshot)[]).every((k) => next[k] === prev[k]);
    if (same) return;
    this.snapshot = next;
    for (const l of this.listeners) l();
  }

  private changed() {
    this.emit();
    this.onChangeElsewhere?.();
  }
}

export function createOutbox(opts: OutboxOptions): Outbox {
  return new Outbox(opts);
}

/* ------------------------------------------------------------------------------------------ */
/* Senders: one per kind, all through the BFF                                                  */
/* ------------------------------------------------------------------------------------------ */

export const DASHBOARD_NAME = "OrVitals — personnel";
/** Fired after a dashboard layout was written (or the server copy won a conflict). */
export const DASHBOARD_SYNCED_EVENT = "astra:dashboard-synced";
export type DashboardSyncedDetail = { astronautId?: string; dashboard: ApiDashboard; kept: "local" | "server" };

/**
 * The user's dashboard: preferences.defaultDashboardId, else the first one — the same rule as
 * the server-side read (lib/server/mappers.ts pickDashboard), so both sides edit one dashboard.
 */
export async function findDashboard(call?: CallOptions): Promise<ApiDashboard | null> {
  const { dashboards } = await listDashboards(call);
  if (!dashboards.length) return null;
  let defaultId: string | null = null;
  try {
    defaultId = (await getPreferences(call)).preferences.defaultDashboardId;
  } catch {
    /* preferences are optional here */
  }
  return dashboards.find((d) => d.id === defaultId) ?? dashboards[0];
}

async function sendDashboard(entry: OutboxEntry<"dashboard">, call: SendContext) {
  const p = entry.payload;
  const body = { name: p.name, layout: p.layout, widgets: p.widgets };
  let target: ApiDashboard | null = null;
  if (!p.dashboardId) target = await findDashboard(call);
  const id = p.dashboardId ?? target?.id;

  let result: DashboardSyncedDetail;
  if (!id) {
    const { dashboard } = await createDashboard(body, call);
    try {
      await patchPreferences({ defaultDashboardId: dashboard.id }, call);
    } catch {
      /* the dashboard is still found by name */
    }
    result = { astronautId: p.astronautId, dashboard, kept: "local" };
  } else {
    const version = p.baseVersion ?? target?.version;
    const { dashboard, kept } = await putDashboardResolving(id, { ...body, version }, p.updatedAt, call);
    result = { astronautId: p.astronautId, dashboard, kept };
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<DashboardSyncedDetail>(DASHBOARD_SYNCED_EVENT, { detail: result }));
  }
  return result;
}

/** `settings` replaces the stored object server-side: merge with the current one first (2 levels). */
export function mergeSettings(current: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...current };
  for (const [k, v] of Object.entries(patch)) {
    const prev = out[k];
    out[k] =
      v && typeof v === "object" && !Array.isArray(v) && prev && typeof prev === "object" && !Array.isArray(prev)
        ? { ...(prev as Record<string, unknown>), ...(v as Record<string, unknown>) }
        : v;
  }
  return out;
}

async function sendPreferences(entry: OutboxEntry<"preferences">, call: SendContext) {
  const { settings, ...rest } = entry.payload;
  if (!settings) return patchPreferences(rest, call);
  const { preferences } = await getPreferences(call);
  return patchPreferences({ ...rest, settings: mergeSettings(preferences.settings ?? {}, settings) }, call);
}

export const defaultSenders: Senders = {
  questionnaire: (e, call) => postQuestionnaire({ clientId: e.clientId, ...e.payload }, call),
  "request.skip": (e, call) => skipRequest(e.payload.requestId, { clientId: e.clientId }, call),
  hydration: (e, call) => postHydration({ clientId: e.clientId, ...e.payload }, call),
  measurement: (e, call) => postMeasurement({ clientId: e.clientId, ...e.payload }, call),
  preferences: sendPreferences,
  dashboard: sendDashboard,
  "reminder.create": (e, call) => createReminderRule({ clientId: e.clientId, ...e.payload }, call),
  "reminder.update": (e, call) => patchReminderRule(e.payload.ruleId, { ...e.payload.patch, clientId: e.clientId }, call),
  "alert.acknowledge": (e, call) => acknowledgeAlert(e.payload.alertId, { clientId: e.clientId }, call),
  "alert.escalate": (e, call) => escalateAlert(e.payload.alertId, { clientId: e.clientId, message: e.payload.message }, call),
  "medical.note": (e, call) => {
    const { recordId, ...note } = e.payload;
    return addMedicalNote(recordId, { clientId: e.clientId, ...note }, call);
  },
  "medical.read": (e, call) => markMedicalRecordRead(e.payload.recordId, { clientId: e.clientId }, call),
  "exercise.exertion": (e, call) => {
    const { sessionId, ...exertion } = e.payload;
    return postExertion(sessionId, { clientId: e.clientId, ...exertion }, call);
  },
};

/* ------------------------------------------------------------------------------------------ */
/* Browser singleton + hooks                                                                   */
/* ------------------------------------------------------------------------------------------ */

/** Due entries are checked this often; while the mission server is unreachable, /health is probed. */
const TICK_INTERVAL_MS = 10_000;
const CHANNEL = "astra-outbox";

/**
 * Session Server Actions, injected by components/sync/outbox-runner.tsx (this module stays free
 * of server imports so it can be unit-tested).
 */
export type OutboxHooks = {
  /** Offline login + server back → real session (lib/server/auth-actions.ts resumeSession). */
  resume?: () => Promise<unknown>;
  /** Releases the kept credentials of drained queues (pruneSyncCredentials). */
  release?: (keepOwners: string[]) => Promise<unknown>;
};

let instance: Outbox | null = null;
let started = false;
let hooks: OutboxHooks = {};
let reconnecting: Promise<void> | null = null;

export function configureOutboxHooks(next: OutboxHooks) {
  hooks = { ...hooks, ...next };
}

/** The page-wide outbox (browser only). */
export function getOutbox(): Outbox {
  instance ??= createOutbox({
    storage: pickBrowserStorage,
    senders: defaultSenders,
    identity: async () => {
      const { user, astronaut } = await getMe();
      return { id: astronaut?.code ?? user.id, aliases: [user.id] };
    },
    releaseCredentials: (keep) => hooks.release?.(keep),
    probe: ping,
    meta: browserMeta,
    isOffline: () => typeof navigator !== "undefined" && navigator.onLine === false,
  });
  return instance;
}

/**
 * The mission server answers again (or a check was asked for): resume an offline login, then
 * replay everything that waits — whoever is signed in, or nobody. Single-flight.
 */
function reconnect(outbox: Outbox, { includeFailed = false }: { includeFailed?: boolean } = {}): Promise<void> {
  if (reconnecting && !includeFailed) return reconnecting;
  const previous = reconnecting;
  const run: Promise<void> = (async () => {
    // « Réessayer » during a reconnection: after it, never two resumes at once.
    if (previous) await previous.catch(() => {});
    await outbox.init();
    if (!(await outbox.probe())) return;
    try {
      await hooks.resume?.();
    } catch {
      /* the replay below still uses the kept credentials */
    }
    await outbox.flush({ force: true, includeFailed });
  })().finally(() => {
    if (reconnecting === run) reconnecting = null;
  });
  reconnecting = run;
  return run;
}

/** Wires the flush triggers once (reconnection, focus / visible tab, interval, other tabs). */
export function startOutbox() {
  if (started || typeof window === "undefined") return;
  started = true;
  const outbox = getOutbox();

  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = () => void outbox.reload();
    outbox.setChangeBroadcaster(() => {
      try {
        channel?.postMessage("changed");
      } catch {
        /* ignore */
      }
    });
  } catch {
    /* no BroadcastChannel: other tabs catch up on focus */
  }

  const tick = () => {
    // Unreachable server: probe until it answers, then replay everything at once (any tab, so
    // a station left on a hidden tab still syncs). Routine retries: visible tabs only.
    if (!outbox.getSnapshot().online) void reconnect(outbox);
    else if (document.visibilityState !== "hidden" && outbox.pendingEntries().length) void outbox.flush();
  };
  if (navigator.onLine === false) outbox.setBrowserOffline(true);
  window.addEventListener("online", () => void reconnect(outbox));
  window.addEventListener("offline", () => outbox.setBrowserOffline(true));
  window.addEventListener("focus", () => {
    void outbox.reload().then(tick);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") tick();
  });
  setInterval(tick, TICK_INTERVAL_MS);

  // Page load (sign-in, logout, reload): everything that waits goes out now, then the kept
  // credentials nobody needs any more are released.
  void reconnect(outbox).then(async () => {
    try {
      await hooks.release?.(outbox.pendingOwners());
    } catch {
      /* best effort */
    }
  });
}

/** Snapshot used on the server and during hydration: nothing known yet. */
const SERVER_SNAPSHOT: OutboxSnapshot = {
  ready: false,
  pending: 0,
  failed: 0,
  flushing: false,
  online: true,
  authRequired: false,
  waitingFor: null,
  lastSyncAt: null,
  lastError: null,
  storage: "none",
};

function subscribeOutbox(listener: () => void) {
  const outbox = getOutbox();
  startOutbox();
  return outbox.subscribe(listener);
}

/**
 * « Réessayer la synchro »: checks the connection, resumes an offline login, then replays
 * everything now — refused writes included.
 */
export async function retrySync(): Promise<void> {
  startOutbox();
  await reconnect(getOutbox(), { includeFailed: true });
}

/** « Écarter »: forgets the writes the server refused (they stay on the device otherwise). */
export async function discardFailed(): Promise<void> {
  await getOutbox().clearFailed();
}

/**
 * Live outbox state for the UI ("N données en file d'attente", online flag, last sync) plus
 * `retry()` for « Réessayer la synchro » and `discard()` for « Écarter ». `ready` is false before
 * hydration: fall back to the server-provided values meanwhile.
 */
export function useOutbox(): OutboxSnapshot & {
  flush: (opts?: { force?: boolean }) => Promise<FlushReport>;
  retry: () => Promise<void>;
  discard: () => Promise<void>;
} {
  const snapshot = useSyncExternalStore(subscribeOutbox, () => getOutbox().getSnapshot(), () => SERVER_SNAPSHOT);
  return { ...snapshot, flush: (opts) => getOutbox().flush(opts), retry: retrySync, discard: discardFailed };
}

/** Runs `callback` with the entries the server acknowledged (any flush, any trigger). */
export function useOutboxSynced(callback: (acked: OutboxEntry[]) => void) {
  const onSynced = useEffectEvent(callback);
  useEffect(() => getOutbox().onSynced((acked) => onSynced(acked)), []);
}

/** Shortcut used by the components: store the write, try to send it, report the outcome. */
export function queueWrite<K extends OutboxKind>(
  kind: K,
  payload: OutboxPayloads[K],
  opts: { coalesceKey?: string; waitMs?: number } = {},
): Promise<EnqueueResult> {
  const outbox = getOutbox();
  startOutbox();
  return outbox.enqueue({ kind, payload, coalesceKey: opts.coalesceKey }, { waitMs: opts.waitMs });
}

/** French status line for an EnqueueResult (optimistic UI). */
export function writeStatusMessage(result: EnqueueResult, sentText = "Enregistré"): string {
  if (result.status === "sent") return sentText;
  if (result.status === "rejected") return "Refusé par le serveur de mission : modification conservée sur l’appareil uniquement";
  if (result.reason === "unauthorized") return "Enregistré localement — reconnectez-vous pour synchroniser";
  return "Enregistré localement — synchronisé à la reconnexion";
}
