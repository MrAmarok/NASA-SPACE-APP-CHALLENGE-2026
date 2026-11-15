/**
 * Browser-side API client. Every call goes through the same-origin BFF (`/api/astra/*`,
 * app/api/astra) which adds the session token; the mission API is never called directly.
 *
 * One typed helper per write of docs/Data_API_Interface.md §3. Writes carry a `clientId`
 * (§1 idempotence) so the offline outbox (lib/outbox.ts) can replay them safely.
 *
 * Errors are thrown as `ApiError`, classified for the outbox:
 *  - `offline`  : network failure, BFF 502/503/504 (mission server unreachable / timeout);
 *  - `unauthorized` : 401 — the session expired, sign in again;
 *  - `unavailable`  : 501 — the backend does not persist this domain yet (retry later);
 *  - `conflict`     : 409 — dashboard version conflict;
 *  - `rejected`     : any other 4xx (validation, unknown id) — retrying will not help;
 *  - `server`       : other 5xx.
 */
import type {
  DataOrigin,
  DataRequest,
  DashboardWidget,
  MetricKey,
  Period,
  ReminderRule,
  UserSettings,
  WellbeingKey,
} from "./types";
import { OWNER_HEADER } from "./server/cookies";

export const BFF_BASE = "/api/astra";
const DEFAULT_TIMEOUT_MS = 20_000;

export type ApiErrorKind = "offline" | "unauthorized" | "unavailable" | "conflict" | "rejected" | "server";

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly status: number,
    message: string,
    readonly body: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Worth retrying later with the same clientId. */
  get retryable(): boolean {
    return this.kind === "offline" || this.kind === "unauthorized" || this.kind === "unavailable" || this.kind === "server";
  }
}

export function classifyStatus(status: number, body: unknown): ApiErrorKind {
  const code = (body as { code?: unknown } | null)?.code;
  if (status === 401) return "unauthorized";
  if (status === 409) return "conflict";
  if (status === 501) return "unavailable";
  if (status === 502 || status === 503 || status === 504 || status === 499) return "offline";
  if (status === 408 || status === 425 || status === 429) return "offline";
  if (typeof code === "string" && code.startsWith("upstream_")) return "offline";
  if (status >= 500) return "server";
  return "rejected";
}

/** UUID for idempotent writes (§1). Falls back to a time-ordered random id on old browsers. */
export function newClientId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${Date.now().toString(16).padStart(12, "0").slice(-12)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
}

type RequestOptions = {
  json?: unknown;
  form?: FormData;
  query?: Record<string, string | number | undefined>;
  signal?: AbortSignal;
  timeoutMs?: number;
  accept?: string;
  /** Astronaut code of a queued write (outbox): the BFF picks that astronaut's credential. */
  owner?: string | null;
};

/** Per-call options of the typed helpers (the outbox passes the entry's owner). */
export type CallOptions = { owner?: string | null };
const as = (call?: CallOptions): Pick<RequestOptions, "owner"> => (call?.owner ? { owner: call.owner } : {});

function url(path: string, query?: RequestOptions["query"]): string {
  const clean = path.replace(/^\/+/, "");
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) qs.set(k, String(v));
  const s = qs.toString();
  return `${BFF_BASE}/${clean}${s ? `?${s}` : ""}`;
}

async function readBody(res: Response): Promise<unknown> {
  const type = res.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) return await res.json();
    const text = await res.text();
    return text || null;
  } catch {
    return null;
  }
}

/** Low-level call through the BFF. Resolves with the parsed body; throws ApiError otherwise. */
export async function apiFetch<T = unknown>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { accept: opts.accept ?? "application/json" };
  if (opts.owner) headers[OWNER_HEADER] = opts.owner;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(opts.json);
  }
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;

  let res: Response;
  try {
    res = await fetch(url(path, opts.query), { method, headers, body, signal, cache: "no-store", credentials: "same-origin" });
  } catch (error) {
    if (opts.signal?.aborted) throw error;
    throw new ApiError("offline", 0, error instanceof Error ? error.message : "Network error");
  }
  const data = await readBody(res);
  if (!res.ok) {
    const kind = classifyStatus(res.status, data);
    const message = (data as { error?: unknown } | null)?.error;
    throw new ApiError(kind, res.status, typeof message === "string" ? message : `HTTP ${res.status}`, data);
  }
  return data as T;
}

/* -------------------------------------------------------------------------------------------- */
/* Payload types (§5) — what the browser sends. clientId is added by the caller / the outbox.   */
/* -------------------------------------------------------------------------------------------- */

export type WithClientId<T> = T & { clientId: string };

export type QuestionnaireInput = {
  requestId?: string;
  answeredAt: string;
  answers: Partial<Record<WellbeingKey, number>>;
  note?: string;
};

export type HydrationInput = { volumeMl: number; drink?: string; at: string; requestId?: string };

export type MeasurementInput = {
  astronautId?: string;
  metric: MetricKey;
  value: number | null;
  components?: Record<string, number>;
  unit: string;
  measuredAt: string;
  origin?: DataOrigin;
  source?: { kind?: "device" | "manual" | "import"; deviceId?: string; label?: string };
  quality?: "valid" | "suspect" | "missing";
  qualityReason?: string;
  requestId?: string;
  /** sleep_duration: the night's bedtime and wake-up (ISO, UTC). */
  bedAt?: string;
  wakeAt?: string;
};

export type PreferencesPatch = {
  theme?: string;
  timezone?: string;
  defaultDashboardId?: string | null;
  settings?: Record<string, unknown>;
};

export type Preferences = {
  userId?: string;
  theme: string;
  timezone: string;
  defaultDashboardId: string | null;
  settings: Partial<UserSettings> & Record<string, unknown>;
};

/** Backend dashboard layout item (§6.1): gridstack `w/h` ↔ `width/height`, plus visible / period. */
export type ApiLayoutItem = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible?: boolean;
  period?: Period;
};

export type ApiWidget = { id: string; type: string; query: Record<string, unknown>; display?: Record<string, unknown> };

export type ApiDashboard = {
  id: string;
  userId?: string;
  name: string;
  layout: ApiLayoutItem[];
  widgets: ApiWidget[];
  version: number;
  updatedAt?: string;
};

export type DashboardBody = { name: string; layout: ApiLayoutItem[]; widgets: ApiWidget[]; version?: number };

export type ReminderRuleInput = Omit<ReminderRule, "id" | "label" | "sentence"> & { label?: string };
export type ReminderRulePatch = Partial<Omit<ReminderRule, "id">>;

export type MedicalNoteInput = { text: string; at: string };
export type ExertionInput = { perceivedExertion: number; at: string };

export type MeUser = { id: string; firstname?: string; lastname?: string };
export type MeAstronaut = { code?: string; id?: string; userId?: string } | null;

export type SyncOperation = { clientId: string; kind: string; payload: Record<string, unknown> };

/* -------------------------------------------------------------------------------------------- */
/* Typed helpers                                                                                 */
/* -------------------------------------------------------------------------------------------- */

const seg = encodeURIComponent;

/** GET /me — identity of the session (outbox ownership on shared stations). */
export const getMe = (call?: CallOptions) => apiFetch<{ user: MeUser; astronaut?: MeAstronaut }>("GET", "me", as(call));

/** GET /health — public, lightweight online probe. */
export const ping = () => apiFetch<{ status: string; serverTime: string }>("GET", "health", { timeoutMs: 5_000 });

/** POST /me/questionnaires */
export const postQuestionnaire = (body: WithClientId<QuestionnaireInput>, call?: CallOptions) =>
  apiFetch<{ response: { id: string; status: string } | null; duplicate?: boolean }>("POST", "me/questionnaires", {
    json: body,
    ...as(call),
  });

/** POST /me/requests/:requestId/skip */
export const skipRequest = (requestId: string, body: { clientId: string }, call?: CallOptions) =>
  apiFetch<{ request?: DataRequest }>("POST", `me/requests/${seg(requestId)}/skip`, { json: body, ...as(call) });

/** POST /me/hydration */
export const postHydration = (body: WithClientId<HydrationInput>, call?: CallOptions) =>
  apiFetch<{ entry: unknown; duplicate?: boolean }>("POST", "me/hydration", { json: body, ...as(call) });

/** POST /me/measurements */
export const postMeasurement = (body: WithClientId<MeasurementInput>, call?: CallOptions) =>
  apiFetch<{ measurement: unknown; duplicate?: boolean }>("POST", "me/measurements", { json: body, ...as(call) });

/** GET /preferences */
export const getPreferences = (call?: CallOptions) => apiFetch<{ preferences: Preferences }>("GET", "preferences", as(call));

/** PATCH /preferences — note: `settings` replaces the stored object, merge before sending. */
export const patchPreferences = (body: PreferencesPatch, call?: CallOptions) =>
  apiFetch<{ preferences: Preferences }>("PATCH", "preferences", { json: body, ...as(call) });

/** GET /dashboards */
export const listDashboards = (call?: CallOptions) => apiFetch<{ dashboards: ApiDashboard[] }>("GET", "dashboards", as(call));

/** GET /dashboards/:id */
export const getDashboard = (id: string, call?: CallOptions) =>
  apiFetch<{ dashboard: ApiDashboard }>("GET", `dashboards/${seg(id)}`, as(call));

/** POST /dashboards */
export const createDashboard = (body: DashboardBody, call?: CallOptions) =>
  apiFetch<{ dashboard: ApiDashboard }>("POST", "dashboards", { json: body, ...as(call) });

/**
 * PUT /dashboards/:id with the known `version`; the server answers 409 (`ApiError.kind ===
 * "conflict"`, body `{ currentVersion }`) when it has a newer one. See putDashboardResolving.
 */
export const putDashboard = (id: string, body: DashboardBody, call?: CallOptions) =>
  apiFetch<{ dashboard: ApiDashboard }>("PUT", `dashboards/${seg(id)}`, { json: body, ...as(call) });

/**
 * PUT with conflict resolution (§6.1, "most recent wins"): on 409 the server copy is
 * re-read; when it carries a newer `updatedAt` than our local edit it wins (returned with
 * `kept: "server"`), otherwise our layout is written again on top of the current version.
 */
export async function putDashboardResolving(
  id: string,
  body: DashboardBody,
  localUpdatedAt: string,
  call?: CallOptions,
): Promise<{ dashboard: ApiDashboard; kept: "local" | "server" }> {
  try {
    return { dashboard: (await putDashboard(id, body, call)).dashboard, kept: "local" };
  } catch (error) {
    if (!(error instanceof ApiError) || error.kind !== "conflict") throw error;
    const { dashboard: current } = await getDashboard(id, call);
    if (current.updatedAt && Date.parse(current.updatedAt) > Date.parse(localUpdatedAt)) {
      return { dashboard: current, kept: "server" };
    }
    const retried = await putDashboard(id, { ...body, version: current.version }, call);
    return { dashboard: retried.dashboard, kept: "local" };
  }
}

/** GET /me/reminder-rules */
export const listReminderRules = () => apiFetch<{ rules: ReminderRule[] }>("GET", "me/reminder-rules");

/** POST /me/reminder-rules */
export const createReminderRule = (body: WithClientId<ReminderRuleInput>, call?: CallOptions) =>
  apiFetch<{ rule: ReminderRule }>("POST", "me/reminder-rules", { json: body, ...as(call) });

/** PATCH /me/reminder-rules/:ruleId */
export const patchReminderRule = (ruleId: string, body: ReminderRulePatch & { clientId?: string }, call?: CallOptions) =>
  apiFetch<{ rule: ReminderRule }>("PATCH", `me/reminder-rules/${seg(ruleId)}`, { json: body, ...as(call) });

/** DELETE /me/reminder-rules/:ruleId */
export const deleteReminderRule = (ruleId: string) => apiFetch<unknown>("DELETE", `me/reminder-rules/${seg(ruleId)}`);

/** POST /alerts/:alertId/acknowledge */
export const acknowledgeAlert = (alertId: string, body: { clientId: string }, call?: CallOptions) =>
  apiFetch<{ alert?: unknown; acknowledgedBy?: string; acknowledgedAt?: string }>("POST", `alerts/${seg(alertId)}/acknowledge`, {
    json: body,
    ...as(call),
  });

/** POST /alerts/:alertId/escalate — "Notify the medical team" */
export const escalateAlert = (alertId: string, body: { clientId: string; message?: string }, call?: CallOptions) =>
  apiFetch<{ alert?: unknown }>("POST", `alerts/${seg(alertId)}/escalate`, { json: body, ...as(call) });

export type MedicalRecordType = "lab" | "imaging" | "cognitive" | "observation" | "reference_exam";

/**
 * POST /me/medical-records (multipart): one `file` part plus the record metadata. `clientId`
 * makes a retry idempotent. Online only — documents are not queued in the outbox.
 */
export function importMedicalRecord(input: {
  file: File;
  clientId: string;
  type: MedicalRecordType;
  title: string;
  performedAt: string;
  summary?: string;
  preflight?: boolean;
}) {
  const form = new FormData();
  form.set("file", input.file, input.file.name);
  form.set("clientId", input.clientId);
  form.set("type", input.type);
  form.set("title", input.title);
  form.set("performedAt", input.performedAt);
  if (input.summary) form.set("summary", input.summary);
  if (input.preflight !== undefined) form.set("preflight", String(input.preflight));
  return apiFetch<{ record?: { id: string }; duplicate?: boolean }>("POST", "me/medical-records", { form, timeoutMs: 120_000 });
}

/** POST /me/medical-records/:recordId/notes — `at` stays local (the server stamps the note). */
export const addMedicalNote = (recordId: string, { clientId, text }: WithClientId<MedicalNoteInput>, call?: CallOptions) =>
  apiFetch<{ note?: unknown; duplicate?: boolean }>("POST", `me/medical-records/${seg(recordId)}/notes`, {
    json: { clientId, text },
    ...as(call),
  });

/** POST /me/medical-records/:recordId/read */
export const markMedicalRecordRead = (recordId: string, body: { clientId: string }, call?: CallOptions) =>
  apiFetch<unknown>("POST", `me/medical-records/${seg(recordId)}/read`, { json: body, ...as(call) });

/** Same-origin URL of the document route (the BFF passes a redirect to S3 through). */
export const medicalDocumentHref = (recordId: string) => url(`me/medical-records/${seg(recordId)}/document`);

/**
 * GET /me/medical-records/:recordId/document → a URL the browser can open: the pre-signed URL
 * from a JSON answer, an object URL for a binary answer, or the BFF route itself when the
 * backend redirects (the browser then follows the redirect natively).
 */
export async function getMedicalDocumentUrl(recordId: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(medicalDocumentHref(recordId), {
      headers: { accept: "application/json, application/pdf, image/*" },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    throw new ApiError("offline", 0, error instanceof Error ? error.message : "Network error");
  }
  if (res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400)) return medicalDocumentHref(recordId);
  if (!res.ok) {
    const data = await readBody(res);
    throw new ApiError(classifyStatus(res.status, data), res.status, `HTTP ${res.status}`, data);
  }
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const data = (await res.json()) as Record<string, unknown>;
    const found = [data.url, data.documentUrl, (data.document as { url?: unknown } | undefined)?.url].find(
      (u): u is string => typeof u === "string" && u.length > 0,
    );
    if (!found) throw new ApiError("rejected", res.status, "No document URL in the answer", data);
    return found;
  }
  return URL.createObjectURL(await res.blob());
}

/** POST /me/exercise/sessions/:sessionId/exertion — perceived exertion 1–10 (`{ value }`). */
export const postExertion = (sessionId: string, { clientId, perceivedExertion }: WithClientId<ExertionInput>, call?: CallOptions) =>
  apiFetch<{ session?: unknown }>("POST", `me/exercise/sessions/${seg(sessionId)}/exertion`, {
    json: { clientId, value: perceivedExertion },
    ...as(call),
  });

/** POST /sync/push — batch replay (measurement / hydration kinds on the current backend). */
export const syncPush = (operations: SyncOperation[]) =>
  apiFetch<{ accepted: string[]; rejected: { clientId: string; reason: string }[] }>("POST", "sync/push", {
    json: { operations },
  });

/* -------------------------------------------------------------------------------------------- */
/* Dashboard mapping (§6.1): gridstack w/h ↔ API width/height                                    */
/* -------------------------------------------------------------------------------------------- */

export function toApiLayout(widgets: DashboardWidget[]): ApiLayoutItem[] {
  return widgets.map(({ id, x, y, w, h, visible, period }) => ({ id, x, y, width: w, height: h, visible, period }));
}

/** API → gridstack widgets (unvalidated: the dashboard code filters ids and bounds). */
export function fromApiLayout(items: ApiLayoutItem[]): DashboardWidget[] {
  return items.map((i) => ({
    id: i.id as DashboardWidget["id"],
    x: i.x,
    y: i.y,
    w: i.width,
    h: i.height,
    visible: i.visible ?? true,
    period: i.period ?? "7d",
  }));
}
