# Data needs and API routes of the ASTRA interface

> **Purpose:** list, screen by screen, the data shown in the Figma mockups, then derive the API routes and models they need.
> **Mockups:** Figma file "Hackaton NASA".
> - Page `🛰 Dashboard UI — Dark`: plain V1, screens 01 to 10.
> - Page `🌱 Dashboard UI — V2 simple`: the same screens, simplified, plus the customize mode `03b` and the "Gridstack specification" sheet.
>
> V2 shows **a subset** of the V1 data, worded differently ("All good", "19 min left"). The routes below cover both.
> **References:** `docs/Dashboard_Measurements.md` (measurement catalog, rules), `docs/Tech_Stack.md` (offline-first, outbox), `docs/api.md` (existing routes).

Route status legend:

| Status | Meaning |
|---|---|
| ✅ | already exists in `backend/src/routes` |
| 🔧 | exists but needs changes |
| 🆕 | to create |
| 💻 | data computed or stored on the frontend only (Dexie, UI state), no route |

---

## 1. Shared conventions

| Topic | Rule |
|---|---|
| Authentication | `Authorization: Bearer <token>` (existing `user_session` sessions). The `/me/*` routes apply to the signed-in astronaut. |
| User → astronaut link | A `user` maps to an `astronaut` (code `AX-01`, role, mission). `GET /me` must return it. |
| Timestamps | Always ISO 8601 UTC. `measuredAt` (when the measurement was taken) is distinct from `receivedAt` (server reception, useful with delayed sync). |
| Provenance | Every value carries `origin` and `source`. `origin` is `manual`, `simulated_device`, `real_device`, `historical_dataset`, `derived` or `predicted`, and is shown as a tag: Self-reported / Simulated / Measured / Historical / Calculated / Predicted. `source` is the device or the entry ("Watch (simulated)"). |
| Quality | `quality` is `valid`, `suspect` (with `qualityReason`, e.g. "motion artifact") or `missing`. |
| Missing data | An unanswered request or a silent sensor is returned **explicitly** (`quality: "missing"`, `value: null`), never interpolated or replaced. |
| Period | `period` parameter: `24h`, `7d`, `30d` or `custom` (with `from` and `to`). The period picker is on every category screen. |
| Thresholds | **No invented medical thresholds.** "References" are the computed **personal ranges** (e.g. 30 d). Official thresholds stay absent until they are validated (see §5.9). |
| Forecasts | Always kept apart from observations (`origin: "predicted"`, `experimental: true`), with `method`, `horizon` and the uncertainty (`lower` / `upper`). |
| Idempotency | Every write from the frontend carries a `clientId` (UUID v7 generated locally): a resend from the outbox never creates a duplicate. |
| Pagination | `?limit=&cursor=` on lists (history, measurements, questionnaires). |

---

## 2. Data shown per screen → routes

### 01 — Crew selection (`/`, before sign-in)

| Data shown | Mockup example | Route |
|---|---|---|
| Mission name, mission day, mission clock | "MISSION ARTEMIS-5", "T+120d 04:12:07", "Mission day 120" | 🆕 `GET /missions/:missionId`. The clock is computed on the frontend 💻 from `startedAt`. |
| Connection state to the mission server | "Mission server offline · local network active" | 💻 detected on the frontend (failed `GET /health`). |
| Data waiting to sync | "12 items queued" | 💻 number of entries in the Dexie outbox |
| Last sync | "Last sync 13:41 UTC" | 💻 recorded by the frontend after a successful `POST /sync/push` |
| Crew cards | name, role, AX-0x code, initials, status (nominal / caution / alarm), HR, SpO₂, last night's sleep, main alert, number of readings to enter | 🆕 `GET /missions/:missionId/crew` |
| Status breakdown | "1 alarm · 2 caution · 3 nominal" | derived from `/crew` 💻 |
| Alarm banner (V1) / Important alerts (V2) | severity, message, member, time, acknowledged or not | 🆕 `GET /missions/:missionId/alerts?status=active` |
| "Acknowledge" button | — | 🆕 `POST /alerts/:alertId/acknowledge` |
| "Crew status" table (V1) | member, status, HR, SpO₂, sleep, to enter, member's last sync | same response as `/crew` |
| Cabin (summary) | CO₂ 2.9 mmHg, cumulative dose 26.83 mGy, temp. 22.1 °C, humidity 45 % | 🆕 `GET /missions/:missionId/environment/latest` |
| Simulated sensors | "7 / 8 active", Watch ✓, Vest ✓, Oximeter ✓, Dosimeter ⚠ | 🆕 `GET /missions/:missionId/devices` |

> ⚠️ **Privacy:** this screen is shown **before** sign-in, on a shared device. See open point §8.1.

### 02 — Sign in (`/sign-in/[astronautId]`)

| Data / action | Route |
|---|---|
| Chosen profile (name, role, code, mission, number of alerts and of readings to enter) | reuses the `/crew` card |
| 6-digit PIN | 🆕 `POST /auth/crew-login` |
| "Use my badge" | 🆕 `POST /auth/badge` |
| "Session encrypted locally · available offline" | 💻 see §8.2 (offline sign-in) |

### 03 — Personal dashboard (V1) / Overview (`/dashboard`): V2 · 03 read-only and 03b in customize mode

| Data shown | Route |
|---|---|
| "Hello, Elena", date, MET, "3 items need your attention" | 🔧 `GET /me`, plus 🆕 `GET /me/overview` (aggregator) |
| **Top priority** trend alert: title, explanation, 5-night average, reference, deviation, provenance, last 7 nights | 🆕 `GET /me/alerts?status=active` (with `evidence`) and 🆕 `GET /me/sleep?nights=7` |
| Alert actions: "See the trend", "Sleep questionnaire", "Notify the medical team" | navigation, plus 🆕 `POST /alerts/:alertId/escalate` |
| **Readings to enter**: overdue questionnaire, BP due at 15:00, hydration 1.2/2.5 L | 🆕 `GET /me/requests?date=today&status=pending,overdue` |
| HR / SpO₂ / breathing rate widgets: value, unit, sparkline, personal reference, source, age | 🆕 `GET /me/metrics/latest` and 🆕 `GET /me/metrics/:metric/series` |
| Blood pressure widget: 118/76, "reading expected at 15:00", "last: yesterday 15:02" | `latest` (composite value) and `requests` |
| Sleep widget: last night, deviation from the reference, perceived quality 2/5, bedtime and wake time, 14 nights | 🆕 `GET /me/sleep?nights=14` |
| Exercise widget: 41/60 min, 68 %, next session | 🆕 `GET /me/exercise/daily?days=1` and 🆕 `GET /me/goals` |
| Hydration widget: 1.2/2.5 L | 🆕 `GET /me/hydration?date=today` |
| Fatigue & mood widget: fatigue, mood, stress (1–5), report date | 🆕 `GET /me/questionnaires?limit=1` |
| Environment & radiation widget | 🆕 `GET /missions/:missionId/environment/latest` and 🆕 `GET /me/radiation` |
| Trends & forecasts widget (experimental) | 🆕 `GET /me/forecasts/:metric?horizon=3` |
| Widget layout (gridstack): positions, sizes, visibility, period | 🔧 `GET/PUT /dashboards` (see §6) |
| Status bar: offline, outbox, sensors, last sync | 💻 and `GET /me/devices` |
| Customize mode 03b: "Add a widget" catalog | 💻 frontend constant (catalog §6.2) |

### 04 — Vitals (`/vitals`)

| Data shown | Route |
|---|---|
| "4 measurements tracked · 1 reading expected at 15:00" | derived from `latest` and `requests` |
| HR, SpO₂, BP, breathing rate tiles: value, personal reference, provenance, age, "expected" state | `GET /me/metrics/latest?category=vitals` |
| 7-day HR history: points aggregated per 3 h, reference band 62–78, avg / min / max / number of points, "peak during exercise" annotation | `GET /me/metrics/heart_rate/series?period=7d&bucket=3h` |
| "Latest readings": time, measurement, value, source, kind, quality (valid / suspect / missing, with the reason) | 🆕 `GET /me/measurements?category=vitals&limit=7` |
| "Add a reading" / "Enter now" (BP) | 🆕 `POST /me/measurements` |

### 05 — Sleep & Mind (`/sleep`)

| Data shown | Route |
|---|---|
| Sleep trend alert (same fields as in 03) | `GET /me/alerts?category=sleep_mind` |
| Tiles: last night's sleep (and time), perceived quality, fatigue, mood, stress (1–5, with the scale labels) | `GET /me/sleep?nights=1`, `GET /me/questionnaires?limit=1` |
| 14-night chart: duration, nights below the reference, 14-night avg., avg. of the last 5, 30-d ref., plus 3 forecast nights ± 35 min | `GET /me/sleep?nights=14` and `GET /me/forecasts/sleep_duration?horizon=3` |
| "Questionnaires" table: date, fatigue, mood, stress, quality, status (overdue / completed / skipped / waiting to sync), sync time | 🆕 `GET /me/questionnaires?limit=6` ("waiting to sync" is 💻) |
| Privacy notice | 🔧 `GET /preferences` (`settings.privacy`) |

### 06 — Activity & Recovery (`/activity`)

| Data shown | Route |
|---|---|
| Exercise 41/60 min (68 %), perceived exertion 6/10, recovery HR −24 bpm at 1 min (142 → 118) | `GET /me/exercise/daily?days=1`, `GET /me/metrics/latest?metrics=perceived_exertion,recovery_hr_1min` |
| Exercise minutes over 14 d against the 60-min goal, rest days, current day, 14-d avg., "goal reached 6/13", breakdown by type, next planned session | 🆕 `GET /me/exercise/daily?days=14` |
| Today's hydration log: time, drink, volume, total, goal, next requested entry | 🆕 `GET /me/hydration?date=today` |
| "− amount +" stepper (+ logs the amount, − corrects an entry logged by mistake) | 🆕 `POST /me/hydration` (negative `volumeMl` = correction) |
| Body mass 68.4 kg, last measurement, deviation, next measurement | `GET /me/metrics/body_mass/series?period=30d` and `requests` |
| "Sessions" table: date, type, duration, avg. HR, perceived exertion (or "not recorded"), source | 🆕 `GET /me/exercise/sessions?limit=6` |
| Exertion entry after a session | 🆕 `POST /me/exercise/sessions/:sessionId/exertion` |

### 07 — Environment (`/environment`)

| Data shown | Route |
|---|---|
| CO₂, O₂ partial pressure, cabin pressure, temperature, humidity: value, 24-h average, module, time | `GET /missions/:missionId/environment/latest` |
| "Alert thresholds not configured" | 🆕 `GET /missions/:missionId/thresholds` (returns `[]` until anything is validated) |
| **Personal dose**: 26.83 mGy cumulative since day 1, rate 9.1 µGy/h (24-h avg.), daily avg., last dosimeter packet, "weak signal" state | 🆕 `GET /me/radiation` |
| **Ambient radiation** (cabin): 14.6 µGy/h, kept apart from the personal dose | included in `environment/latest` (`ambient_radiation_rate`) |
| CO₂ over 24 h (min, max, average, module) | 🆕 `GET /missions/:missionId/environment/series?metric=co2&period=24h` |
| Cumulative dose from day 1 to day 120 | 🆕 `GET /me/radiation/series?period=mission` |
| Readings per module: CO₂, temperature, humidity, sensor, status (nominal / partial), "not received since 11:20" | 🆕 `GET /missions/:missionId/modules` |
| "Export readings" | 🆕 `GET /missions/:missionId/environment/export?format=csv&period=` |

### 08 — Medical history (`/history`)

| Data shown | Route |
|---|---|
| Filters with counters (All 5, Lab tests 1, Imaging 2…), search | 🆕 `GET /me/medical-records?type=&q=` (returns `counts`) |
| List: date, type, title, source (import / entry), author, status (New / Read), attachments (PDF, IMG) | same |
| Detail: sampling, analyzer, document (pages, size), imported by, sync, reference | 🆕 `GET /me/medical-records/:recordId` |
| Results: parameter, value, unit, **lab range**, lab flag ("below range"), with no interpretation | same (`results[]`) |
| Notes, "Add a note" | 🆕 `POST /me/medical-records/:recordId/notes` |
| "Open the PDF" | 🆕 `GET /me/medical-records/:recordId/document` (S3 pre-signed URL) |
| "Import a document" | 🆕 `POST /me/medical-records` (multipart) |
| Change from "New" to "Read" | 🆕 `POST /me/medical-records/:recordId/read` |

### 09 — Settings (`/settings`)

| Tab / data | Route |
|---|---|
| **Widgets**: order, visible, size S/M/L, default period | 🔧 `GET/PUT /dashboards/:dashboardId` (same object as gridstack) |
| **Reminders** (`reminder_rules`): measurement, cadence, time, conditions, active | 🆕 `GET/POST /me/reminder-rules`, `PATCH/DELETE /me/reminder-rules/:ruleId` |
| **Sources**: device, simulated or not, last activity, state (connected / weak signal / manual), "Pair" | 🆕 `GET /me/devices`, `POST /me/devices/pair` |
| **Privacy**: who sees the questionnaires, sharing with command, offline retention, session lock, local wipe | ✅ `GET/PATCH /preferences` (`settings.privacy`); the local wipe is 💻 |
| "Save" / "Reset" / "3 unsaved changes" | 💻 form state, then `PATCH /preferences`, `PUT /dashboards` and `PATCH /me/reminder-rules/:ruleId` |

### 10 — Fatigue & mood questionnaire (`/questionnaire`)

| Data / action | Route |
|---|---|
| Questionnaire definition: 4 questions, help text, 1–5 scale and end-point labels | 🆕 `GET /questionnaires/daily-wellbeing` (or a frontend constant) |
| Linked request: due at 12:00, overdue by 2 h, reason ("daily reminder…") | `GET /me/requests/:requestId` |
| Measured sleep duration recalled in question 4 | `GET /me/sleep?nights=1` |
| "Your latest answers" | `GET /me/questionnaires?limit=4` |
| "Send" (works offline) | 🆕 `POST /me/questionnaires` (through the outbox) |
| "Skip this request" | 🆕 `POST /me/requests/:requestId/skip` |

---

## 3. Route catalog

### 3.1 Auth & profile

| Method | Route | Status | Role |
|---|---|---|---|
| POST | `/auth/register` | ✅ | account creation (dev / seed) |
| POST | `/auth/login` | ✅ | email + password |
| POST | `/auth/crew-login` | 🆕 | `{ astronautId, pin }` → `{ token, expiresAt, astronaut }` |
| POST | `/auth/badge` | 🆕 | `{ badgeUid }` → same response |
| POST | `/auth/logout` | 🆕 | invalidates the session ("Sign out") |
| GET | `/me` | 🔧 | add `astronaut`: `{ id, code, firstname, lastname, initials, role, missionId }` |

### 3.2 Mission, crew, alerts

| Method | Route | Status | Role |
|---|---|---|---|
| GET | `/health` | 🆕 | lightweight ping to detect online / offline mode |
| GET | `/missions/:missionId` | 🆕 | name, `startedAt` (→ MET / mission day), crew size |
| GET | `/missions/:missionId/crew` | 🆕 | `CrewMemberSummary[]` (screen 01) |
| GET | `/missions/:missionId/alerts` | 🆕 | `?status=active\|acknowledged&sort=severity` → `Alert[]` sorted by severity, then by time |
| GET | `/me/alerts` | 🆕 | alerts of the signed-in astronaut, `?category=` |
| POST | `/alerts/:alertId/acknowledge` | 🆕 | acknowledgement (returns `acknowledgedBy`, `acknowledgedAt`) |
| POST | `/alerts/:alertId/escalate` | 🆕 | "Notify the medical team" `{ message? }` |
| GET | `/me/overview` | 🆕 | dashboard aggregator: attention counter, alerts, today's requests |

### 3.3 Measurements, series, references

| Method | Route | Status | Role |
|---|---|---|---|
| POST | `/telemetry` | 🔧 | machine ingestion (`X-API-Key`). `source` (device) must be linked → `astronautId` to feed `measurement` (§7). |
| GET | `/me/metrics/latest` | 🆕 | `?metrics=heart_rate,spo2,…` or `?category=vitals` → `LatestValue[]` |
| GET | `/me/metrics/:metric/series` | 🆕 | `?period=7d&bucket=3h` → points, personal reference, summary (avg / min / max / count) |
| GET | `/me/references` | 🆕 | personal ranges per metric (30-d window, method) |
| GET | `/me/measurements` | 🆕 | raw list with quality and gaps, `?category=&limit=&cursor=` |
| POST | `/me/measurements` | 🆕 | manual entry (BP, temperature, mass…) with `clientId`, `measuredAt`, `requestId?` |

### 3.4 Requests, reminders, questionnaires

| Method | Route | Status | Role |
|---|---|---|---|
| GET | `/me/requests` | 🆕 | `data_requests`: `?status=pending,overdue&date=today` |
| GET | `/me/requests/:requestId` | 🆕 | detail and reason |
| POST | `/me/requests/:requestId/skip` | 🆕 | moves the request to `skipped` |
| GET | `/me/reminder-rules` | 🆕 | reminder rules |
| POST | `/me/reminder-rules` | 🆕 | adds a reminder |
| PATCH | `/me/reminder-rules/:ruleId` | 🆕 | enable or disable, change the time or the cadence |
| DELETE | `/me/reminder-rules/:ruleId` | 🆕 | deletion |
| GET | `/questionnaires/daily-wellbeing` | 🆕 | definition (questions, scales, labels) |
| GET | `/me/questionnaires` | 🆕 | answers and statuses (completed / overdue / skipped) |
| POST | `/me/questionnaires` | 🆕 | answer `{ clientId, requestId, answeredAt, answers, note? }` |

A request is completed by the write that references it (`requestId` in `POST /me/measurements`, `/me/questionnaires` or `/me/hydration`). The server moves it to `overdue` (scheduled job) and emits the WS event `request.updated`.

### 3.5 Sleep, activity, forecasts

| Method | Route | Status | Role |
|---|---|---|---|
| GET | `/me/sleep` | 🆕 | `?nights=14` → nights, reference, stats (14-night avg., avg. of the last 5) |
| GET | `/me/forecasts/:metric` | 🆕 | `?horizon=3` → experimental forecast with uncertainty |
| GET | `/me/goals` | 🆕 | individual goals (exercise 60 min, hydration 2.5 L) |
| GET | `/me/exercise/daily` | 🆕 | `?days=14` → minutes/day, goal, rest, in progress, breakdown, next session |
| GET | `/me/exercise/sessions` | 🆕 | sessions (type, duration, avg. HR, exertion, source) |
| POST | `/me/exercise/sessions/:sessionId/exertion` | 🆕 | perceived exertion 1–10 |
| GET | `/me/hydration` | 🆕 | `?date=today` → entries, total, goal, next request |
| POST | `/me/hydration` | 🆕 | `{ clientId, volumeMl, drink, at, requestId? }` — `volumeMl` < 0 is a correction (`drink: "Correction"`, no `requestId`); 400 if it would take the UTC day's total below 0 mL (`/sync/push` rejects it with the same reason) |

### 3.6 Environment, radiation, devices

| Method | Route | Status | Role |
|---|---|---|---|
| GET | `/missions/:missionId/environment/latest` | 🆕 | latest values and 24-h avg. per metric (including `ambient_radiation_rate`) |
| GET | `/missions/:missionId/environment/series` | 🆕 | `?metric=co2&period=24h&module=habitat` |
| GET | `/missions/:missionId/modules` | 🆕 | status per module (nominal / partial / offline, last reading) |
| GET | `/missions/:missionId/environment/export` | 🆕 | CSV (S3 / LocalStack storage, pre-signed URL) |
| GET | `/missions/:missionId/thresholds` | 🆕 | validated thresholds (empty by default) |
| GET | `/me/radiation` | 🆕 | cumulative personal dose, rate, dosimeter state |
| GET | `/me/radiation/series` | 🆕 | `?period=mission` |
| GET | `/missions/:missionId/devices` | 🆕 | sensor summary (active / total, state) |
| GET | `/me/devices` | 🆕 | the astronaut's devices, plus the "manual entry" pseudo-source |
| POST | `/me/devices/pair` | 🆕 | pairs a device |

### 3.7 Medical history

| Method | Route | Status | Role |
|---|---|---|---|
| GET | `/me/medical-records` | 🆕 | `?type=&q=&cursor=` → list and `counts` per type |
| GET | `/me/medical-records/:recordId` | 🆕 | metadata, `results[]`, `notes[]` |
| GET | `/me/medical-records/:recordId/document` | 🆕 | pre-signed URL of the PDF or the images |
| POST | `/me/medical-records` | 🆕 | multipart import (PDF, images, optional structured results) |
| POST | `/me/medical-records/:recordId/notes` | 🆕 | adds a note |
| POST | `/me/medical-records/:recordId/read` | 🆕 | marks as read |

### 3.8 Preferences, dashboards, sync, real time

| Method | Route | Status | Role |
|---|---|---|---|
| GET / PATCH | `/preferences` | ✅ | `theme`, `timezone`, `defaultDashboardId`, `settings` (including `privacy`, §5.10) |
| GET | `/dashboards` | ✅ | the user's dashboards |
| POST | `/dashboards` | ✅ | creation |
| PUT | `/dashboards/:dashboardId` | 🔧 | gridstack layout (§6); use `version` to detect conflicts |
| GET | `/dashboards/:dashboardId` | 🆕 | single read (optional, otherwise `defaultDashboardId` + list) |
| POST | `/sync/push` | 🆕 | sends an outbox batch → `{ accepted: clientId[], rejected: [...] }` |
| GET | `/sync/pull` | 🆕 | `?cursor=` → changes since the cursor, plus `serverTime` |
| WS | `/events` | 🔧 | add event types and a subscription per mission or astronaut (§4) |
| POST | `/telemetry/events` | ✅ | interaction analytics (unchanged) |

---

## 4. Real-time events (`ws://…/events`)

The existing server only sends `ready` and `telemetry`. To add:

```jsonc
// client → server, after connecting
{ "type": "subscribe", "missionId": "artemis-5", "astronautId": "AX-01" }

// server → client
{ "type": "measurement.created", "measurement": Measurement }
{ "type": "alert.created",       "alert": Alert }
{ "type": "alert.updated",       "alert": Alert }        // acknowledged, resolved
{ "type": "request.updated",     "request": DataRequest } // pending → overdue / completed / skipped
{ "type": "device.status",       "device": Device }       // e.g. dosimeter "weak_signal"
{ "type": "environment.reading", "reading": EnvironmentReading }
```

---

## 5. Response types

### 5.1 Crew and alerts

```ts
type Severity = "nominal" | "caution" | "critical";      // ■ NOMINAL · ◆ CAUTION · ▲ ALARM

type CrewMemberSummary = {
  astronautId: string;          // "AX-01"
  firstname: string; lastname: string; initials: string;
  role: string;                 // "Commander"
  status: Severity;
  headline: string | null;      // "Sleep declining over 5 nights"
  latest: {
    heartRate: LatestValue | null;
    spo2: LatestValue | null;
    sleepLastNight: LatestValue | null;
  };
  pendingRequests: number;      // "2 readings to enter"
  lastSyncAt: string | null;    // "4 min ago"
};

type Alert = {
  id: string;
  astronautId: string;
  category: "vitals" | "sleep_mind" | "activity" | "environment" | "device";
  severity: Exclude<Severity, "nominal">;
  kind: "validated_rule" | "experimental_trend";  // keep apart (docs rule §9.6)
  title: string;                // "SpO₂ LOW 91 %"
  message: string;              // explanatory text, no diagnosis
  evidence?: {                  // content of "Top priority"
    metric: string; window: string;     // "5 nights"
    observed: number; reference: number; delta: number; unit: string;
  };
  origin: DataOrigin; source: string;
  raisedAt: string;
  acknowledgedAt: string | null; acknowledgedBy: string | null;
  escalatedAt: string | null;
};
```

### 5.2 Measurements

```ts
type DataOrigin = "manual" | "simulated_device" | "real_device" | "historical_dataset" | "derived" | "predicted";
type Quality = "valid" | "suspect" | "missing";

type Measurement = {
  id: string; clientId?: string;
  astronautId: string;
  metric: MetricKey;
  value: number | null;                 // null if quality = "missing"
  components?: Record<string, number>;  // BP: { systolic: 118, diastolic: 76 }
  unit: string;
  measuredAt: string; receivedAt: string;
  origin: DataOrigin;
  source: { kind: "device" | "manual" | "import"; deviceId?: string; label: string };
  quality: Quality; qualityReason?: string;   // "motion artifact", "unanswered request"
  requestId?: string;
  context?: Record<string, string | number | boolean>;
};

type LatestValue = Measurement & {
  reference?: PersonalReference;        // "Personal ref. 62–78 bpm"
  position?: "below" | "within" | "above";  // V2: "Within your usual range"
  nextExpectedAt?: string;              // BP: "reading expected at 15:00"
};

type PersonalReference = { metric: MetricKey; low: number; high: number; unit: string; window: "30d"; method: string };

type MetricSeries = {
  metric: MetricKey; unit: string; period: Period; bucket?: string;
  points: { at: string; value: number | null; min?: number; max?: number; count: number }[];
  reference?: PersonalReference;
  summary: { avg: number; min: number; max: number; points: number };
  annotations?: { at: string; label: string }[];   // "peak during exercise"
};
```

### 5.3 Requests and reminders

```ts
type DataRequest = {
  id: string; ruleId: string | null;
  metric: MetricKey | "questionnaire.daily_wellbeing";
  dueAt: string;
  status: "pending" | "completed" | "skipped" | "overdue";
  completedAt: string | null; skippedAt: string | null;
  reason: string;               // "Daily reminder set in your settings"
  progress?: { current: number; target: number; unit: string };  // hydration 1.2 / 2.5 L
};

type ReminderRule = {
  id: string; metric: DataRequest["metric"];
  cadence: "daily" | "every_n_hours" | "on_wake" | "weekly";
  everyHours?: number; time?: string; window?: { from: string; to: string }; weekday?: number;
  condition?: string;           // "Follow up after 2 h without an answer"
  isMedicalProtocol: boolean;   // personal preference ≠ validated protocol
  active: boolean;
};
```

### 5.4 Questionnaire

```ts
type QuestionnaireDefinition = {
  id: "daily_wellbeing"; version: number;
  questions: { key: "fatigue" | "mood" | "stress" | "sleep_quality"; label: string; help: string;
               scale: { min: 1; max: 5; minLabel: string; maxLabel: string } }[];
};

type QuestionnaireResponse = {
  id: string; clientId: string; requestId: string | null;
  answeredAt: string; syncedAt: string | null;
  answers: Partial<Record<"fatigue" | "mood" | "stress" | "sleep_quality", 1 | 2 | 3 | 4 | 5>>;
  note?: string;                // ≤ 500 characters
  status: "completed" | "skipped" | "overdue";
};
```

### 5.5 Sleep and forecasts

```ts
type SleepNight = {
  date: string;                 // night from … to …
  durationMin: number | null; bedAt: string | null; wakeAt: string | null;
  perceivedQuality: number | null;   // from the questionnaire
  origin: DataOrigin; source: string;
};
type SleepResponse = {
  nights: SleepNight[];
  reference: PersonalReference;       // 6h 50m
  stats: { avgAll: number; avgLast5: number; nightsBelowReference: number };
};

type Forecast = {
  metric: MetricKey; experimental: true;
  method: "linear_regression"; trainingWindow: string;  // "14 nights"
  horizon: number; generatedAt: string;
  points: { at: string; value: number; lower: number; upper: number }[];  // ± 35 min
};
```

### 5.6 Activity and hydration

```ts
type ExerciseDay = { date: string; minutes: number | null; goal: number; restDay: boolean; inProgress: boolean };
type ExerciseDailyResponse = {
  days: ExerciseDay[];
  stats: { avgMinutes: number; goalReachedDays: number; countedDays: number };
  breakdown: { type: string; minutes: number; share: number }[];   // treadmill / ARED / cycle
  nextSession: { type: string; at: string; durationMin: number } | null;
};
type ExerciseSession = {
  id: string; startedAt: string; type: "treadmill" | "ared" | "cycle" | string;
  durationMin: number; avgHeartRate: number | null;
  perceivedExertion: number | null;    // null = "not recorded"
  origin: DataOrigin; source: string;
};
type HydrationDay = {
  date: string; totalMl: number; goalMl: number;
  entries: { id: string; at: string; drink: string; volumeMl: number; origin: "manual" }[];
  nextRequestAt: string | null;
};
```

### 5.7 Environment and radiation

```ts
type EnvironmentLatest = {
  readings: { metric: EnvMetricKey; value: number | null; unit: string; at: string;
              avg24h: number | null; module: string; origin: DataOrigin; quality: Quality }[];
};
type ModuleStatus = {
  module: "laboratory" | "habitat" | "node_2" | "airlock" | string;
  sensorId: string; simulated: boolean;
  status: "nominal" | "partial" | "offline";
  lastReadingAt: string | null;
  values: Partial<Record<"co2" | "cabin_temperature" | "humidity", number | null>>;
};
type RadiationStatus = {
  cumulativeDoseMGy: number; since: string; missionDay: number;
  doseRateUGyH: { value: number; window: "24h" };
  dailyAvgMGy: number;
  dosimeter: { id: string; status: "ok" | "weak_signal" | "offline"; lastPacketAt: string };
};
```

### 5.8 Devices

```ts
type Device = {
  id: string; kind: "watch" | "vest" | "oximeter" | "dosimeter" | "env_sensor" | "manual";
  label: string; simulated: boolean;
  status: "connected" | "weak_signal" | "offline" | "manual";
  lastSeenAt: string | null; assignedAstronautId?: string; module?: string;
};
```

### 5.9 Medical history

```ts
type MedicalRecord = {
  id: string; type: "lab" | "imaging" | "cognitive" | "observation" | "reference_exam";
  title: string; performedAt: string; preflight: boolean;
  source: "import" | "entry"; author: string;
  status: "new" | "read";
  attachments: { kind: "pdf" | "image"; count: number; sizeBytes?: number; pages?: number }[];
  syncStatus: "synced" | "pending";
  reference?: string;           // "LAB-2026-1108-01"
  results?: { parameter: string; value: number | string; unit: string;
              labRange: { low?: number; high?: number; text: string };
              labFlag: "within" | "below" | "above" | null }[];  // the lab's flag, no interpretation
  notes?: { id: string; author: string; at: string; text: string }[];
};
```

### 5.10 Preferences (`settings` of `/preferences`)

```ts
type UserSettings = {
  defaultPeriod: "24h" | "7d" | "30d";
  privacy: {
    questionnaireVisibility: "me_and_medical_team";
    shareReadinessWithCommand: boolean;   // operational readiness, no details
    offlineRetentionDays: number;
    sessionLockMinutes: number;
  };
};
```

---

## 6. Customizable dashboard (gridstack.js)

### 6.1 Expected format

The existing backend stores `layout: { id, x, y, width, height }[]` and `widgets: { id, type, query, display }[]`. Gridstack and the mockup use `w` / `h`, plus `visible` and `period` per widget (docs `DashboardWidget`).

Two options:
- **Recommended option:** keep the existing schema. The frontend converts `w` ↔ `width` and `h` ↔ `height`, and two optional fields are added to `DashboardLayoutItem`: `visible: boolean` and `period: "24h" | "7d" | "30d" | "custom"`.
- **Alternative option:** store the result of `grid.save(false)` directly in `layout`.

Example of `PUT /dashboards/:dashboardId` for Elena's layout ("Gridstack specification" sheet):

```json
{
  "name": "Elena — personal",
  "layout": [
    { "id": "heart-rate",     "x": 0, "y": 0, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "spo2",           "x": 3, "y": 0, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "sleep",          "x": 6, "y": 0, "width": 6, "height": 4, "visible": true, "period": "7d" },
    { "id": "blood-pressure", "x": 0, "y": 2, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "activity",       "x": 3, "y": 2, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "mood",           "x": 0, "y": 4, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "habitat",        "x": 3, "y": 4, "width": 3, "height": 2, "visible": true, "period": "7d" },
    { "id": "forecast-sleep", "x": 6, "y": 4, "width": 6, "height": 2, "visible": true, "period": "7d" }
  ],
  "widgets": [
    { "id": "heart-rate", "type": "metric", "query": { "metric": "heart_rate" } },
    { "id": "sleep",      "type": "sleep",  "query": { "nights": 14 } }
  ]
}
```

Conflicts: the existing `version` is incremented on each `PUT`. Send the known version and answer `409` if it is outdated; the frontend then applies "most recent wins" (`updatedAt`), as in the sheet.

### 6.2 Widget catalog (frontend constant) → data used

| id | Label | Category | Data route(s) |
|---|---|---|---|
| `heart-rate` | Heart rate | Vitals | `metrics/latest`, `metrics/heart_rate/series` |
| `spo2` | Blood oxygen | Vitals | `metrics/latest`, `metrics/spo2/series` |
| `blood-pressure` | Blood pressure | Vitals | `metrics/latest`, `requests` |
| `respiration` | Breathing rate | Vitals | `metrics/latest`, `metrics/respiratory_rate/series` |
| `hr-trend-7d` | Heart rate trend (7 d) | Vitals | `metrics/heart_rate/series?period=7d` |
| `sleep` | Sleep | Sleep & Mind | `sleep?nights=14` |
| `mood` | Fatigue & mood | Sleep & Mind | `questionnaires?limit=1` |
| `forecast-sleep` | Sleep forecast (exp.) | Sleep & Mind | `forecasts/sleep_duration` |
| `activity` | Exercise | Activity & Recovery | `exercise/daily`, `goals` |
| `hydration` | Hydration | Activity & Recovery | `hydration?date=today` |
| `habitat` | Cabin | Environment | `environment/latest` |
| `radiation` | Radiation | Environment | `me/radiation` |
| `pending-requests` | Readings to enter | Follow-up | `requests` |

Default sizes and bounds (`minW`, `minH`, `maxW`, `maxH`) are in the Figma sheet. The V2 "To do today" block is **outside the grid**: it uses `GET /me/overview`.

---

## 7. Metric catalog (`MetricKey`)

| Key | Unit | Category | Origin (demo) | Notes |
|---|---|---|---|---|
| `heart_rate` | bpm | vitals | simulated watch | P0 |
| `respiratory_rate` | /min | vitals | simulated vest | P0 |
| `spo2` | % | vitals | simulated oximeter | P0 |
| `blood_pressure` | mmHg | vitals | entry | composite value `systolic` / `diastolic` |
| `body_temperature` | °C | vitals | entry | P1, widget can be hidden |
| `sleep_duration` | min | sleep_mind | simulated watch / entry | P0 |
| `sleep_quality` | 1–5 | sleep_mind | questionnaire | P0 |
| `fatigue` / `mood` / `stress` | 1–5 | sleep_mind | questionnaire | sensitive data |
| `exercise_duration` | min | activity | simulated watch / entry | P0 |
| `perceived_exertion` | 1–10 | activity | entry after a session | P1 |
| `recovery_hr_1min` | bpm (Δ) | activity | simulated watch | P1 |
| `hydration` | mL | activity | entry | P0 |
| `body_mass` | kg | activity | instrument | periodic |
| `co2` | mmHg | environment | simulated cabin sensor | P0 |
| `o2_partial_pressure` | kPa | environment | cabin sensor | P1 |
| `cabin_pressure` | kPa | environment | cabin sensor | P1 |
| `cabin_temperature` | °C | environment | cabin sensor | ⚠️ the simulator sends the unit `"C"`, to normalize to `"°C"` |
| `humidity` | % | environment | cabin sensor | P1 |
| `radiation_dose_cumulative` | mGy | environment (personal) | personal dosimeter | P0, **received dose** |
| `radiation_dose_rate` | µGy/h | environment (personal) | personal dosimeter | P1 |
| `ambient_radiation_rate` | µGy/h | environment (cabin) | habitat sensor | **≠ received dose**, never added to it |

The current MQTT simulator produces `oxygen_pressure` (kPa), `cabin_temperature` and `battery_charge`. We will need to:
- map `oxygen_pressure` → `o2_partial_pressure` or `cabin_pressure`, depending on what it represents;
- add the physiological profiles (HR, SpO₂, breathing rate, sleep) and the dosimeter ones.

---

## 8. Open points / decisions to make

1. **Health data before sign-in (screen 01).** V1 shows every member's HR, SpO₂ and sleep on a shared screen, before sign-in. Three options:
   - protect `GET /missions/:missionId/crew` with a "station device" key;
   - before sign-in, return only the status and the number of requests, as V2 already does;
   - or both.
2. **Offline sign-in.** The PIN must be verifiable without a server ("available offline"). This needs a local key derivation (PBKDF2 / WebCrypto) stored after a first online sign-in. Session expiry and session lock (`sessionLockMinutes`) are still to be defined.
3. **Who can acknowledge an alert?** Only the astronaut concerned, or the medical team too? Does `user` need a `medical` role?
4. **`measurement` table vs `telemetry_event`.** The existing schema stores generic events without `astronautId`. Proposal:
   - keep `telemetry_event` as the raw ingestion stream;
   - add a `measurement` table normalized per astronaut, fed at ingestion through a `device` registry (device → astronaut) and by manual entries.
5. **Tables to create** (consistent with `Tech_Stack.md` §8): `mission`, `astronaut`, `device`, `measurement`, `personal_reference`, `reminder_rule`, `data_request`, `questionnaire_response`, `alert` (with acknowledgement and escalation), `exercise_session`, `medical_record`, `medical_result`, `medical_note`, `sync_event`.
6. **Computing forecasts and references.** On the server (`/me/forecasts`, `/me/references`) or on the frontend ("local forecasts" in the docs)? For offline mode, the frontend must be able to recompute; the server can act as the reference.
7. **Official thresholds.** `GET /missions/:missionId/thresholds` stays empty until a validated source is provided. `validated_rule` alerts depend on them; without them, only `experimental_trend` trends are produced.
8. **Files.** PDF import and viewing go through S3 / LocalStack (already in `docker-compose`). For an offline demo, a local copy (Cache API) may be needed.
