# Mission Monitoring API

The backend runs on `http://localhost:3001` during development.

Interactive documentation is available at:

- Scalar UI: `http://localhost:3001/docs`
- OpenAPI JSON: `http://localhost:3001/docs/json`

## Authentication

Register a user and keep the returned session token:

```bash
curl -X POST http://localhost:3001/auth/register \
  -H 'content-type: application/json' \
  -d '{
    "email":"ada@example.com",
    "password":"correct-horse-battery-staple",
    "firstname":"Ada",
    "lastname":"Lovelace"
  }'
```

Send the token on authenticated requests:

```bash
curl http://localhost:3001/me \
  -H "authorization: Bearer $TOKEN"
```

Existing users can obtain a new session token with:

```bash
curl -X POST http://localhost:3001/auth/login \
  -H 'content-type: application/json' \
  -d '{
    "email":"ada@example.com",
    "password":"correct-horse-battery-staple"
  }'
```

Passwords are stored as hashes in the `user_credential` table; plaintext
passwords are never persisted.

Authenticated routes return `401` when the token is missing or expired.

## Preferences

Get the current user's preferences:

```bash
curl http://localhost:3001/preferences \
  -H "authorization: Bearer $TOKEN"
```

Update display and dashboard preferences:

```bash
curl -X PATCH http://localhost:3001/preferences \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $TOKEN" \
  -d '{
    "theme": "dark",
    "timezone": "UTC",
    "settings": {
      "showTelemetryLegend": true
    }
  }'
```

Supported fields are `theme`, `timezone`, `defaultDashboardId`, and an
arbitrary `settings` object.

## Dashboards

List dashboards owned by the current user:

```bash
curl http://localhost:3001/dashboards \
  -H "authorization: Bearer $TOKEN"
```

Create a dashboard with a modular graph widget:

```bash
curl -X POST http://localhost:3001/dashboards \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $TOKEN" \
  -d '{
    "name": "Mission overview",
    "layout": [
      {"id":"oxygen-graph","x":0,"y":0,"width":6,"height":4}
    ],
    "widgets": [
      {
        "id": "oxygen-graph",
        "type": "line",
        "query": {"missionId":"apollo-1","metric":"oxygen_pressure"},
        "display": {"title":"Cabin oxygen pressure","unit":"kPa"}
      }
    ]
  }'
```

Replace a dashboard:

```bash
curl -X PUT http://localhost:3001/dashboards/DASHBOARD_ID \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $TOKEN" \
  -d '{
    "name": "Mission overview",
    "layout": [],
    "widgets": []
  }'
```

Dashboard updates increment the stored configuration version.

## Telemetry acquisition

Machine telemetry acquisition requires an API key in the `X-API-Key` header.
`bun run simulation:setup` creates one and saves it as `TELEMETRY_API_KEY` in
the gitignored root `.env` without printing it.

### Demo scenario (ARTEMIS-5)

```bash
cd backend
bun --env-file=../.env run src/seed.ts
```

The seed is idempotent, runs in about 10 s and prints no secret. It creates:

- mission `artemis-5` ("ARTEMIS-5"), started exactly 120 days before the seed
  time (mission day 120);
- crew AX-01…AX-05: Elena Vasquez (Commander), Kenji Mori (Pilot), Amara
  Okafor (Medical officer, the mission doctor), Lukas Brandt (Systems
  engineer), Sofia Lindqvist (Mission specialist). Emails
  `ax-0N@artemis-5.astra.local`, badge UIDs `ARTEMIS5-AX-0N`. Sign in with
  `POST /auth/crew-login {"astronautId":"AX-01","pin":"123456"}`. The PIN
  comes from `SEED_PIN` (default `123456`). Email/password login is only
  enabled when `SEED_PASSWORD` is set. The former AX-06 account leaves the
  crew (its astronaut profile is removed);
- each member's own preferences (default period, sleep hours, privacy, daily
  goals in `settings.goals`) and personal gridstack dashboard, built around
  their role;
- 4 months of telemetry generated from each astronaut's story
  (`src/seed/story.ts`, `src/seed/scenario.ts`, deterministic noise from
  `src/seed/random.ts`): heart rate as hourly aggregates plus raw readings every
  minute over the last 26 h, SpO₂ and breathing rate as 3-hour aggregates plus
  raw readings, manual blood pressure, a daily body temperature, nightly sleep
  and sleep quality, daily questionnaires, drinks, weigh-ins, recovery and
  exertion after sessions, a daily dose rate and the cumulative dose, personal
  30-day references, the sleep forecast, devices and crew assessments; the 4
  habitat modules as hourly aggregates plus raw readings every 5 min. About
  95,000 rows. The latest readings equal the live simulation baselines
  (`simulation/src/catalogue.ts`), so the fleet continues the history;
- the exercise sessions, alerts, reminder rules, data requests and medical
  records of the same stories (`src/seed/plan.ts`, written by
  `src/seed/domains.ts`).

Re-running re-anchors the scenario on the new time and replaces only the
seeded rows (`anonymous_id = 'seed:artemis-5'`, domain rows by their id
prefixes). Entries created through the API are kept, and so are a dashboard and
preferences the astronaut changed. To also wipe them, use `SEED_RESET=1`.

Scenario rows use these `telemetry_event.name` values:

| `name` | Meaning |
|---|---|
| `metric`, `measurement` | raw reading. `properties`: `origin`, `quality`, `qualityReason`, `deviceId`, `sourceLabel`, `components`, `module` (environment) |
| `measurement.aggregate` | device readings pre-aggregated by 1 h or 3 h (`bucket`, `count`, `min`, `max`, optional `annotation`) |
| `reference.personal` | personal 30-day range (`low`, `high`, `method`, `mean`) |
| `forecast` | experimental prediction (`origin: predicted`, `lower`, `upper`, `generatedAt`) |
| `device.status` | device registry entry (`kind`, `label`, `status`, `module`) |
| `crew.status` | stored crew assessment (wording used while live alerts agree) |
| `sync.completed` | last app sync of a crew member |
| `mission.started` | mission metadata (`name`), `occurred_at` = mission day 1 |

Unauthenticated clients can submit telemetry using a stable,
client-generated `anonymousId` and a valid ingestion API key:

```bash
curl -X POST http://localhost:3001/telemetry \
  -H 'content-type: application/json' \
  -H "X-API-Key: $INGESTION_API_KEY" \
  -d '{
    "anonymousId": "browser-visitor-123",
    "name": "metric",
    "missionId": "apollo-1",
    "source": "oxygen-sensor-4",
    "metric": "oxygen_pressure",
    "value": 91.4,
    "unit": "kPa",
    "sequence": 12345,
    "timestamp": "2026-11-14T10:00:00Z",
    "properties": {"quality":"nominal"}
  }'
```

## Application interaction events

Dashboard clients can record interaction telemetry without an ingestion key:

```bash
curl -X POST http://localhost:3001/telemetry/events \
  -H 'content-type: application/json' \
  -d '{
    "anonymousId": "browser-visitor-123",
    "name": "dashboard_opened",
    "properties": {"dashboardId":"dashboard-id"}
  }'
```

Authenticated interaction events can include a Bearer token and are linked to
both the anonymous visitor and the authenticated user.

## Real-time events

Connect to:

```text
ws://localhost:3001/events
```

The server first sends:

```json
{"type":"ready"}
```

By default a socket receives every event. To filter, send a subscription.
Each new `subscribe` replaces the previous one; an empty one clears the
filter:

```json
{"type":"subscribe","missionId":"artemis-5","astronautId":"AX-01"}
```

The server replies with
`{"type":"subscribed","missionId":"artemis-5","astronautId":"AX-01"}`. An invalid
message gets `{"type":"error","error":"…"}`. `astronautId` accepts the
astronaut code (`AX-01`) or the user id. Delivery rules:

- `missionId` drops events of other missions;
- `astronautId` drops events about other astronauts. Mission-wide events
  (environment readings, environment sensors) still pass;
- events with neither a mission nor an astronaut, such as anonymous
  interaction telemetry, only reach unfiltered sockets.

Events (server → client). Every typed event carries `missionId`, and
personal events also carry `astronautId` (code):

| `type` | Emitted when | Payload |
|---|---|---|
| `telemetry` | any telemetry is persisted by the ingestion worker | `policy`, `telemetry` (raw row) |
| `health-observation` | a health observation is persisted | `observation` |
| `measurement.created` | a personal reading is persisted (ingestion worker, `POST /me/measurements`, `POST /me/hydration`, `POST /sync/push`) | `measurement`: `Measurement` (§5.2) |
| `environment.reading` | an environment metric (`co2`, `o2_partial_pressure`, `cabin_pressure`, `cabin_temperature`, `humidity`, `ambient_radiation_rate`) is persisted | `reading`: `{ metric, label, value, unit, at, module, moduleLabel, sensorId, origin, quality }` (no `avg24h`) |
| `device.status` | a `device.status` telemetry event is persisted | `device`: `Device` (§5.8) |
| `alert.updated` | an alert is acknowledged or escalated. `alert.created` is reserved for alert raising, which has no server-side path yet | `alert`: `Alert` (§5.1) |
| `request.updated` | a request is completed or skipped | `request`: `DataRequest` (§5.3) |

Example:

```json
{
  "type": "measurement.created",
  "missionId": "artemis-5",
  "astronautId": "AX-01",
  "measurement": {
    "id": "…", "astronautId": "AX-01", "metric": "heart_rate", "value": 74,
    "unit": "bpm", "measuredAt": "…", "receivedAt": "…",
    "origin": "simulated_device",
    "source": {"kind":"device","deviceId":"watch-01","label":"Watch (simulated)"},
    "quality": "valid"
  }
}
```

A device or bridge reports a status change through `POST /telemetry`:
`{"name":"device.status","missionId":"artemis-5","source":"DP-01","properties":{"kind":"dosimeter","label":"Personal dosimeter","status":"weak_signal"}}`.

Server-side publishing (`backend/src/services`):

- `realtime.publishPersistedTelemetry(row)`: after a `telemetry_event` row is
  inserted outside the ingestion worker. It emits the typed events above.
- `realtime.publishForUser(userId, type, payload, missionId?)`: any event
  about an astronaut. It adds `missionId` and `astronautId` (code) and scopes
  the delivery.
- `telemetryHub.publish(type, payload, scope?)` /
  `telemetryHub.broadcast(event, scope?)`: low level. Without an explicit
  scope, the hub reads `missionId` / `astronautId` from the event (top level,
  or nested `telemetry`, `measurement`, `reading`, `device`, `alert`,
  `request`). `domain-events.publishDomainEvent` relies on this.

Events are delivered by the API instance that persisted the data. With
several instances on one NATS server, only the instance that owns the
`telemetry-worker` consumer emits the ingestion events.

Use REST requests for historical data and WebSocket events for live dashboard
updates.

## Health observations

Health observations are stored separately from generic application telemetry.
They require either a Bearer session belonging to the astronaut or an ingestion
API key (`X-API-Key`). Each observation must include a client-generated
`idempotencyKey`; retries with the same key are ignored by the worker.

- With a Bearer session, observations are always attributed to the signed-in
  astronaut (`astronautId`, if sent, must be their user id or crew code).
- With an ingestion key (station gateway, MQTT bridge, simulated devices),
  `astronautId` may be any crew member of `missionId`, by user id or crew code
  (`"AX-01"`); otherwise the request is rejected with `403`. Without
  `astronautId`, the key owner is used.
- Once persisted, each observation is also mirrored into `telemetry_event` as a
  personal reading (`name: "metric"`, `properties.deviceId`, quality `ok` →
  `valid`), so it appears in the `/me/*` interface routes, updates the device's
  `lastSeenAt` and emits `measurement.created` on `/events`.

```bash
curl -X POST http://localhost:3001/health-observations \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $TOKEN" \
  -d '{
    "missionId": "artemis-5",
    "metric": "heart_rate",
    "value": 72,
    "unit": "bpm",
    "measuredAt": "2026-11-14T10:00:00Z",
    "source": "device",
    "synthetic": false,
    "quality": "ok",
    "deviceId": "watch-01",
    "idempotencyKey": "watch-01-000123",
    "provenance": {"firmware":"1.0.0"}
  }'
```

Accepted `source` and `quality` values are intentionally not hard-coded yet;
the API preserves the vocabulary supplied by simulators and devices for the
upcoming device/provenance feature.

## ASTRA interface routes

The interface-facing routes are grouped under mission and authenticated
astronaut resources:

- `GET /health`, `/missions/:missionId`, `/missions/:missionId/crew`,
  `/missions/:missionId/environment/*`, and `/missions/:missionId/devices`
  expose mission and telemetry-backed summaries.
- Authenticated `/me/*` routes expose metrics, measurements, sleep, activity,
  hydration, questionnaires, radiation, devices, and synchronization.
- `POST /me/measurements`, `POST /me/hydration`, and
  `POST /me/questionnaires` use a client ID so outbox retries are idempotent.

Alerts, reminder rules, data requests, medical records and exercise sessions
are persisted (tables `alert`, `reminder_rule`, `data_request`,
`medical_record`, `medical_result`, `medical_note`, `exercise_session`,
migration `0005_persistence_domains`). Response types follow
`docs/Data_API_Interface.md` §5; the extra fields listed below are
additive. Device pairing (`POST /me/devices/pair`) still answers `501`.

### Alerts

| Route | Response |
|---|---|
| `GET /missions/:missionId/alerts?status=` | `{ alerts: Alert[] }` |
| `GET /me/alerts?status=&category=` | `{ astronautId, alerts: Alert[] }` |
| `POST /alerts/:alertId/acknowledge` | `{ alert }` |
| `POST /alerts/:alertId/escalate` `{ message? }` | `{ alert }` |

- Alerts are sorted by severity (critical first), then most recent first.
- `status=active` returns unresolved alerts, acknowledged or not (the crew
  banner shows both). `acknowledged` and `unacknowledged` narrow them;
  `resolved` returns closed alerts. Without `status`, all alerts are returned.
- `Alert` has §5.1 fields plus `summary` (short V2 sentence) and `resolvedAt`.
  `astronautId` and `acknowledgedBy` are astronaut codes (`AX-01`).
- §8.3 decision: the astronaut concerned and any astronaut of the same mission
  can acknowledge or escalate. Other users get `404`. The first
  acknowledgement and the first escalation time are kept. Both actions emit
  `alert.updated` on the event stream.
- `GET /me/overview` counts `attentionCount` = active alerts + today's
  pending/overdue requests, and returns both lists.

```bash
curl -X POST http://localhost:3001/alerts/al-sleep-ax01/escalate \
  -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"message":"I have been sleeping badly for 5 nights"}'
```

### Reminder rules and data requests

| Route | Response |
|---|---|
| `GET /me/reminder-rules` | `{ rules: ReminderRule[] }` |
| `POST /me/reminder-rules` | `201 { rule }` |
| `PATCH /me/reminder-rules/:ruleId` | `{ rule }` |
| `DELETE /me/reminder-rules/:ruleId` | `{ deleted: true }` |
| `GET /me/requests?date=today&status=pending,overdue` | `{ date, requests: DataRequest[] }` |
| `GET /me/requests/:requestId` | `{ request }` |
| `POST /me/requests/:requestId/skip` | `{ request }` |

- `ReminderRule` has §5.3 fields plus `label` and `sentence` ("Every day at
  12:00"). Times are `HH:MM` UTC, and `weekday` runs from 0 (Sunday) to 6.
  `daily` needs `time`, `weekly` needs `time` and `weekday`, and
  `every_n_hours` needs `everyHours` plus an optional `window`. `on_wake`
  uses `time` when set, otherwise 07:00, until wake detection is wired.
- Rules created through the API are personal preferences
  (`isMedicalProtocol: false`). Medical-protocol rules can only be enabled or
  disabled: other changes and `DELETE` return `403`.
- `GET /me/requests` first materializes the requests of `date` (UTC day,
  default today) from the active rules. This is idempotent: each slot has a
  `(rule_id, slot_key)` unique key. Today it creates the elapsed slots plus the
  next upcoming one, so an every-3-hours rule shows one open request at a
  time. Slots that fell before the rule was created or re-enabled are never
  created. Changing a rule's schedule or disabling it removes its upcoming
  pending requests.
- `DataRequest` has §5.3 fields plus `title`. A stored `pending` request past
  `dueAt` is reported `overdue`. Hydration requests carry
  `progress: { current, target: 2.5, unit: "L" }` from the day's hydration
  entries.
- A request is completed by the entry that references it: `requestId` in
  `POST /me/measurements` (same metric), `POST /me/hydration`,
  `POST /me/questionnaires`, or the `measurement` / `hydration` operations of
  `POST /sync/push`. A missing value (`value: null` / `quality: "missing"`) or
  an empty questionnaire never completes a request. Skipping records no value,
  and skipping a completed request returns `409`. Both changes emit
  `request.updated`.

### Medical records

| Route | Response |
|---|---|
| `GET /me/medical-records?type=&q=&cursor=&limit=` | `{ records, counts, nextCursor }` |
| `GET /me/medical-records/:recordId` | `{ record }` with `results[]` and `notes[]` |
| `POST /me/medical-records/:recordId/notes` `{ text, clientId? }` | `201 { note, duplicate }` |
| `POST /me/medical-records/:recordId/read` | `{ record }` (status `read`) |
| `GET /me/medical-records/:recordId/document` | `{ recordId, url, expiresAt, documents[] }` |
| `POST /me/medical-records` (multipart) | `201 { record, duplicate }` |

- `MedicalRecord` has §5.9 fields plus `sourceLabel`, `summary`, and an
  optional `details` object (`sampledAt`, `analyzer`, `importedBy`,
  `syncedAt`). The list omits `results` and `notes`.
- `counts` is `{ all, lab, imaging, cognitive, observation, reference_exam }`
  for the current `q` search, ignoring `type`. `q` searches the title, summary,
  author, source, reference and result parameters.
- Results show the lab's range and the lab's own flag (`labFlag`), stored as
  given and never computed or interpreted.
- Files are stored in the S3 bucket (`S3_*`, LocalStack in development) under
  `medical-records/<userId>/<recordId>/`. `document` returns pre-signed GET
  URLs valid for 5 minutes (`404` when the record has no stored file).
- Import parts: one or more `file` (PDF, PNG, JPEG or WebP, 20 MB each),
  `type`, `title`, `performedAt` (ISO 8601), and optional `preflight`,
  `reference`, `summary`, `sourceLabel`, `clientId`, and `results` (a JSON
  array of `{ parameter, value, unit, labRange: { low, high, text }, labFlag }`).
  Re-sending the same `clientId` returns the existing record with
  `duplicate: true`.

```bash
curl -X POST http://localhost:3001/me/medical-records \
  -H "authorization: Bearer $TOKEN" \
  -F "file=@iron-panel.pdf;type=application/pdf" -F type=lab \
  -F "title=Iron panel" -F performedAt=2026-11-12T08:00:00Z \
  -F 'results=[{"parameter":"Ferritin","value":38,"unit":"µg/L","labRange":{"low":15,"high":150,"text":"15 – 150"},"labFlag":"within"}]'
```

### Exercise sessions

| Route | Response |
|---|---|
| `GET /me/exercise/sessions?limit=` | `{ sessions: ExerciseSession[] }` (completed, newest first) |
| `POST /me/exercise/sessions/:sessionId/exertion` `{ value: 1–10 }` | `{ session }` |
| `GET /me/exercise/daily?days=14` | `ExerciseDailyResponse` |

- `type` is a code (`treadmill`, `ared`, `cycle`). The extra `label` field
  holds the display text ("Treadmill"). `breakdown[]` and `nextSession`
  also carry `label`.
- Daily minutes are the sum of the day's completed sessions against the daily
  goal: the astronaut's `settings.goals.exercise_duration` preference, else
  60 min. A day without any session has `minutes: null`; it is never shown as 0.
  A planned rest day (a `rest` row) is `restDay`, and today is `inProgress`.
- `stats.avgMinutes` counts rest days as 0 and ignores days without data.
  `goalReachedDays` / `countedDays` only count finished days. The extra fields
  `stats.todayMinutes` and `stats.goalMinutes` are also returned.
- Exertion can only be recorded on a completed session (`409` otherwise).

### Data export

| Route | Response |
|---|---|
| `GET /me/export` | `text/csv` (UTF-8 with BOM), `content-disposition: attachment; filename="orvitals-<code>-<date>.csv"` |

Everything recorded about the signed-in crew member, as one streamed CSV in
long format — one row per record, the same columns for every kind of record:

```text
category,id,occurred_at,ended_at,metric,value,unit,source,origin,quality,details
```

- `category`: `profile`, `preference`, `dashboard`, `reminder_rule`,
  `data_request`, `alert`, `exercise_session`, `medical_record`,
  `medical_result`, `medical_note`, `health_observation`, or the telemetry
  event name (`measurement`, `measurement.aggregate`,
  `questionnaire.daily_wellbeing`, `forecast`…). Rows are ordered by category
  (the profile first), then by `occurred_at`.
- `details`: a JSON object with the rest of the record (components, sleep
  `bedAt`/`wakeAt`, questionnaire answers, alert text and acknowledgement,
  note text, dashboard layout…). Timestamps are ISO 8601 UTC.
- Medical documents are listed (storage key, file name, type, size), not
  included. PIN and password hashes, badge ids, sessions and API keys are
  never exported.

The frontend offers it in Settings → Your data
(`/api/astra/me/export` through the BFF).

### Demo seed

`buildDomainPlan` (`src/seed/plan.ts`) derives the domain rows of AX-01…AX-05
from the same stories as the telemetry, and `seedDomains`
(`src/seed/domains.ts`, called by `src/seed.ts`) writes them. It is idempotent
and keyed by deterministic ids (`ex-ax01-…`, `al-ax01-…`, `rr-…-ax01`,
`rq-ax01-…`, `mr-ax01-…`):

- alerts: today's three (Elena's sleep, acknowledged; Amara's critical
  SpO₂ 91 %; Sofia's hydration) and about 20 resolved ones over the 4 months
  (solar particle event, habitat CO₂, Elena's EVA preparation stress, Kenji's
  fever, Lukas' exercise and body mass, Sofia's hydration);
- reminder rules per astronaut and every request since each rule was created
  (completed, skipped, or left pending, i.e. overdue). Today's requests give
  the crew cards their counts at any time of day: AX-01 the questionnaire and
  blood pressure, AX-03 the SpO₂ re-check, AX-04 the questionnaire, AX-05 one
  hydration slot. Rule clock times are on the station clock (UTC);
- 120 days of exercise sessions (treadmill, ARED, cycle), a planned rest day a
  week and the next planned session;
- medical records: a preflight baseline exam and DXA, four monthly blood panels
  with lab results, vigilance tests, a ground medical conference, and the
  medical officer's follow-up observations and notes (Kenji's viral illness,
  Elena's EVA clearance and sleep, Lukas' body mass, Sofia's hydration). Demo
  PDFs are uploaded to the object store.
