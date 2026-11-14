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
 * Flush triggers: right after `enqueue`, the `online` event, window focus / tab visible, an
 * interval, and `flush({ force: true })` (« Réessayer la synchro »). A flush stops at the first
 * connectivity failure (offline / 502 / 504) or 401, keeping the order of what is left. A 501
 * (domain not persisted yet) or 5xx is retried later with backoff; other 4xx are moved aside as
 * `failed` (they would never succeed).
 *
 * Shared station: entries remember the session owner (GET /me user id) and are only replayed
 * with that owner's session. Entries written before the owner is known are claimed by the next
 * session that flushes; `resetIdentity()` must be called on logout.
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

export type Sender = (entry: OutboxEntry) => Promise<unknown>;
export type Senders = { [K in OutboxKind]: (entry: OutboxEntry<K>) => Promise<unknown> };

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
  /** The last flush got a 401: the session must be renewed. */
  authRequired: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
  storage: OutboxStorage["name"] | "none";
};

export type FlushReport = {
  sent: string[];
  failed: string[];
  retried: string[];
  /** Why the flush stopped early, if it did. */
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
  /** Current session owner; throw ApiError("offline" | "unauthorized") to stop the flush. */
  identity?: () => Promise<string | null>;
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
  private lastSeq = 0;
  /** undefined = not resolved in this page session. */
  private owner: string | null | undefined = undefined;
  private offline = false;
  private authRequired = false;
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

  /** True when a pending entry matches (e.g. "a dashboard layout is waiting to be sent"). */
  hasPending(predicate: (e: OutboxEntry) => boolean): boolean {
    return this.pendingEntries().some(predicate);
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
    const owner = this.owner ?? null;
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
    const reason = this.authRequired ? "unauthorized" : this.offline ? "offline" : (e.lastErrorKind ?? timeout);
    return { clientId, status: "queued", reason };
  }

  /** Replays the due entries (all of them with `force`). Single-flight. */
  flush({ force = false }: { force?: boolean } = {}): Promise<FlushReport> {
    if (this.flushing) {
      this.rerun = true;
      this.rerunForce ||= force;
      return this.flushing;
    }
    const run = async () => {
      await this.init();
      let report = await this.flushOnce(force);
      while (this.rerun && !report.stopped) {
        const again = this.rerunForce;
        this.rerun = false;
        this.rerunForce = false;
        const next = await this.flushOnce(again);
        report = {
          sent: [...report.sent, ...next.sent],
          failed: [...report.failed, ...next.failed],
          retried: [...report.retried, ...next.retried],
          stopped: next.stopped,
        };
      }
      this.rerun = false;
      this.rerunForce = false;
      return report;
    };
    this.flushing = run().finally(() => {
      this.flushing = null;
      this.emit();
    });
    this.emit();
    return this.flushing;
  }

  private async flushOnce(force: boolean): Promise<FlushReport> {
    const report: FlushReport = { sent: [], failed: [], retried: [], stopped: null };
    const now = this.now();
    const due = this.pendingEntries().filter((e) => force || e.nextAttemptAt <= now);
    if (!due.length) return report;

    if (this.opts.isOffline?.()) {
      this.offline = true;
      report.stopped = "offline";
      return report;
    }

    // Who is signed in? Doubles as the connectivity / session check.
    let owner: string | null = this.owner ?? null;
    if (this.opts.identity) {
      try {
        owner = await this.opts.identity();
        this.owner = owner;
      } catch (error) {
        const kind = errorKind(error);
        if (kind === "offline" || kind === "unauthorized") {
          this.markStopped(kind, error);
          report.stopped = kind;
          return report;
        }
      }
    }

    const acked: OutboxEntry[] = [];
    let changed = false;
    for (const entry of due) {
      if (!this.entries.has(entry.clientId)) continue; // coalesced away meanwhile
      if (entry.owner && owner && entry.owner !== owner) continue; // another crew member's write
      if (!entry.owner && owner) await this.save({ ...entry, owner });
      const current = this.entries.get(entry.clientId) ?? entry;
      const send = this.opts.senders[entry.kind] as Sender | undefined;
      if (!send) continue;
      try {
        await send(current);
        await this.drop(entry.clientId);
        acked.push(current);
        report.sent.push(entry.clientId);
        changed = true;
      } catch (error) {
        const kind = errorKind(error);
        changed = true;
        if (kind === "offline" || kind === "unauthorized") {
          await this.bump(current, kind, error);
          report.retried.push(entry.clientId);
          this.markStopped(kind, error);
          report.stopped = kind;
          break;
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

    if (!report.stopped) {
      this.offline = false;
      this.authRequired = false;
      this.lastError = null;
      this.lastSyncAt = new Date(this.now()).toISOString();
      this.opts.meta?.set(LAST_SYNC_KEY, this.lastSyncAt);
    }
    if (changed) this.changed();
    if (acked.length) for (const l of this.syncedListeners) l(acked);
    return report;
  }

  private markStopped(kind: "offline" | "unauthorized", error: unknown) {
    if (kind === "offline") this.offline = true;
    else {
      this.authRequired = true;
      this.owner = undefined;
    }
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

  /** Clears the refused writes kept for diagnostics. */
  async clearFailed() {
    for (const e of this.failedEntries()) await this.drop(e.clientId);
    this.changed();
  }

  /** Forget the session owner (logout / switch of crew member on the station). */
  resetIdentity() {
    this.owner = undefined;
    this.authRequired = false;
    this.emit();
  }

  /** Connectivity check when nothing is pending (clears the offline flag once reachable). */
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
    return {
      ready,
      pending,
      failed,
      flushing: this.flushing !== null,
      online: !this.offline,
      authRequired: this.authRequired,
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
export async function findDashboard(): Promise<ApiDashboard | null> {
  const { dashboards } = await listDashboards();
  if (!dashboards.length) return null;
  let defaultId: string | null = null;
  try {
    defaultId = (await getPreferences()).preferences.defaultDashboardId;
  } catch {
    /* preferences are optional here */
  }
  return dashboards.find((d) => d.id === defaultId) ?? dashboards[0];
}

async function sendDashboard(entry: OutboxEntry<"dashboard">) {
  const p = entry.payload;
  const body = { name: p.name, layout: p.layout, widgets: p.widgets };
  let target: ApiDashboard | null = null;
  if (!p.dashboardId) target = await findDashboard();
  const id = p.dashboardId ?? target?.id;

  let result: DashboardSyncedDetail;
  if (!id) {
    const { dashboard } = await createDashboard(body);
    try {
      await patchPreferences({ defaultDashboardId: dashboard.id });
    } catch {
      /* the dashboard is still found by name */
    }
    result = { astronautId: p.astronautId, dashboard, kept: "local" };
  } else {
    const version = p.baseVersion ?? target?.version;
    const { dashboard, kept } = await putDashboardResolving(id, { ...body, version }, p.updatedAt);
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

async function sendPreferences(entry: OutboxEntry<"preferences">) {
  const { settings, ...rest } = entry.payload;
  if (!settings) return patchPreferences(rest);
  const { preferences } = await getPreferences();
  return patchPreferences({ ...rest, settings: mergeSettings(preferences.settings ?? {}, settings) });
}

export const defaultSenders: Senders = {
  questionnaire: (e) => postQuestionnaire({ clientId: e.clientId, ...e.payload }),
  "request.skip": (e) => skipRequest(e.payload.requestId, { clientId: e.clientId }),
  hydration: (e) => postHydration({ clientId: e.clientId, ...e.payload }),
  measurement: (e) => postMeasurement({ clientId: e.clientId, ...e.payload }),
  preferences: sendPreferences,
  dashboard: sendDashboard,
  "reminder.create": (e) => createReminderRule({ clientId: e.clientId, ...e.payload }),
  "reminder.update": (e) => patchReminderRule(e.payload.ruleId, { ...e.payload.patch, clientId: e.clientId }),
  "alert.acknowledge": (e) => acknowledgeAlert(e.payload.alertId, { clientId: e.clientId }),
  "alert.escalate": (e) => escalateAlert(e.payload.alertId, { clientId: e.clientId, message: e.payload.message }),
  "medical.note": (e) => {
    const { recordId, ...note } = e.payload;
    return addMedicalNote(recordId, { clientId: e.clientId, ...note });
  },
  "medical.read": (e) => markMedicalRecordRead(e.payload.recordId, { clientId: e.clientId }),
  "exercise.exertion": (e) => {
    const { sessionId, ...exertion } = e.payload;
    return postExertion(sessionId, { clientId: e.clientId, ...exertion });
  },
};

/* ------------------------------------------------------------------------------------------ */
/* Browser singleton + hooks                                                                   */
/* ------------------------------------------------------------------------------------------ */

const FLUSH_INTERVAL_MS = 30_000;
const CHANNEL = "astra-outbox";

let instance: Outbox | null = null;
let started = false;

/** The page-wide outbox (browser only). */
export function getOutbox(): Outbox {
  instance ??= createOutbox({
    storage: pickBrowserStorage,
    senders: defaultSenders,
    identity: async () => (await getMe()).user.id,
    probe: ping,
    meta: browserMeta,
    isOffline: () => typeof navigator !== "undefined" && navigator.onLine === false,
  });
  return instance;
}

/** Wires the flush triggers once (online, focus / visible tab, interval, other tabs). */
function start(outbox: Outbox) {
  if (started || typeof window === "undefined") return;
  started = true;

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

  const tick = (force = false) => {
    if (outbox.pendingEntries().length) void outbox.flush({ force });
    else if (force || !outbox.getSnapshot().online) void outbox.probe();
  };
  if (navigator.onLine === false) outbox.setBrowserOffline(true);
  window.addEventListener("online", () => tick(true));
  window.addEventListener("offline", () => outbox.setBrowserOffline(true));
  window.addEventListener("focus", () => {
    void outbox.reload().then(() => tick());
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") tick();
  });
  setInterval(() => {
    if (document.visibilityState !== "hidden") tick();
  }, FLUSH_INTERVAL_MS);

  void outbox.init().then(() => {
    if (outbox.pendingEntries().length) void outbox.flush();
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
  lastSyncAt: null,
  lastError: null,
  storage: "none",
};

function subscribeOutbox(listener: () => void) {
  const outbox = getOutbox();
  start(outbox);
  return outbox.subscribe(listener);
}

/** « Réessayer la synchro »: replays everything now, or re-checks the connection when nothing waits. */
export async function retrySync(): Promise<void> {
  const outbox = getOutbox();
  await outbox.init();
  if (outbox.pendingEntries().length) await outbox.flush({ force: true });
  else await outbox.probe();
}

/**
 * Live outbox state for the UI ("N données en file d'attente", online flag, last sync) plus
 * `retry()` for « Réessayer la synchro ». `ready` is false before hydration: fall back to the
 * server-provided values meanwhile.
 */
export function useOutbox(): OutboxSnapshot & {
  flush: (opts?: { force?: boolean }) => Promise<FlushReport>;
  retry: () => Promise<void>;
} {
  const snapshot = useSyncExternalStore(subscribeOutbox, () => getOutbox().getSnapshot(), () => SERVER_SNAPSHOT);
  return { ...snapshot, flush: (opts) => getOutbox().flush(opts), retry: retrySync };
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
  start(outbox);
  return outbox.enqueue({ kind, payload, coalesceKey: opts.coalesceKey }, { waitMs: opts.waitMs });
}

/** French status line for an EnqueueResult (optimistic UI). */
export function writeStatusMessage(result: EnqueueResult, sentText = "Enregistré"): string {
  if (result.status === "sent") return sentText;
  if (result.status === "rejected") return "Refusé par le serveur de mission : modification conservée sur l’appareil uniquement";
  if (result.reason === "unauthorized") return "Enregistré localement — reconnectez-vous pour synchroniser";
  return "Enregistré localement — synchronisé à la reconnexion";
}
