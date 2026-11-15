# NASA Space Apps Challenge 2026 — Health Monitoring Software

## Technical recommendations and architecture

**Project:** Smart dashboard for astronaut health monitoring  
**Approach:** Offline-first, simulated data, delayed synchronization, customizable interface  
**Main stack:** Next.js + ElysiaJS + TypeScript

---

## 1. Product concept

The application helps astronauts collect, view and understand their health indicators, including when the connection to the server or to Earth is unavailable.

### Smart dashboard

- **Automatic reminders** for data that needs manual entry (mood, fatigue, symptoms, sleep questionnaire, etc.).
- **Integration with simulated devices**: watch, connected vest and other sensors, without claiming to receive real medical data.
- **Experimental forecasts** of some time series from their history, with the uncertainty shown and no automated medical diagnosis.
- Charts and measurement history, with the source and quality of each data point.

### Offline operation

- Reading and entering data without Internet thanks to local storage.
- A persistent queue of changes and automatic synchronization when the mission server becomes reachable.
- Option to demo a **local Wi-Fi network** that the simulated devices join.
- Operation continues even if the link to Earth is cut.

### Customizable dashboard

- Widgets shown per user.
- Widgets can be moved and resized.
- Choice of the display period (24 h, 7 days, 30 days, etc.).
- Personal reminders and points of attention.
- History and status of measurement requests.
- Preference sync across devices when possible.

---

## 2. Recommended tech stack

| Layer                             | Technologies                          | Role                                                | Priority |
| --------------------------------- | ------------------------------------- | --------------------------------------------------- | -------- |
| Frontend                          | **Next.js**, React, TypeScript        | User interface and PWA                              | P0       |
| UI                                | Tailwind CSS, shadcn/ui, lucide-react | Components and design                               | P0       |
| Dashboard                         | **react-grid-layout**                 | Draggable and resizable widgets                     | P0       |
| Charts                            | **recharts**                          | Measurement visualization                           | P0       |
| UI state                          | zustand                               | Preferences and interface state                     | P0       |
| Query cache                       | @tanstack/react-query                 | Requests and API cache management                   | P1       |
| Browser storage                   | **dexie**, dexie-react-hooks          | IndexedDB and durable local data                    | P0       |
| PWA                               | **@serwist/next**, serwist            | Service worker and asset cache                      | P0       |
| Backend                           | **ElysiaJS**, Bun                     | API and business logic                              | P0       |
| Typed API client                  | **@elysia/eden**                      | Typed contract between frontend and backend         | P1       |
| Validation                        | Elysia schemas (`t`) or Zod           | Validation of incoming data                         | P0       |
| ORM                               | **drizzle-orm**, drizzle-kit          | Data model and migrations                           | P0       |
| Server database                   | **SQLite** (`bun:sqlite`)             | Storage on the local mission server                 | P0       |
| Dates                             | **date-fns**                          | Reminders and time windows                          | P0       |
| MVP forecasts                     | **simple-statistics**                 | Trends, moving averages, regression                 | P1       |
| Advanced ML                       | onnxruntime-web                       | Local execution of a pre-trained model              | P2       |
| Simulated IoT                     | **MQTT.js**, Eclipse Mosquitto        | Sensor messages over the local network              | P2       |
| Real-time communication           | WebSocket (ElysiaJS)                  | Pushing new measurements to the dashboard           | P1       |
| Tests                             | Vitest, Playwright                    | Unit and end-to-end tests                           | P1       |
| Native notifications (optional)   | Capacitor + local notifications       | More reliable reminders when the app is closed      | P2       |

**Recommendation:** favor an all-TypeScript stack and keep the external services required to run to a minimum.

---

## 3. Offline-first architecture

```text
┌──────────────────────────────────────────────┐
│ Astronaut's device                           │
│ Next.js PWA                                  │
│ ├── Personal dashboard                       │
│ ├── Measurements / reminders / trends        │
│ ├── Dexie + IndexedDB                        │
│ ├── Sync outbox                              │
│ └── Local forecasts                          │
└─────────────────────┬────────────────────────┘
                      │ Local Wi-Fi, intermittent
                      ▼
┌──────────────────────────────────────────────┐
│ Local mission server                         │
│ ElysiaJS + Bun                               │
│ ├── REST / WebSocket API                     │
│ ├── Drizzle ORM + SQLite                     │
│ ├── Sync service                             │
│ └── MQTT collector (optional)                │
└─────────────────────┬────────────────────────┘
                      │ Delayed synchronization
                      ▼
┌──────────────────────────────────────────────┐
│ Remote server / Earth (optional)             │
│ Not required for local use                   │
└──────────────────────────────────────────────┘
```

### Architecture rules

1. **Save entries and measurements locally first**, in IndexedDB.
2. Never depend on an API call to display data that is already available locally.
3. Add operations to a **persistent outbox** before sending them to the server.
4. Give each event a unique identifier so requests are **idempotent** (no duplicates after a retry).
5. Sync on open, when the app returns to the foreground, when a connection is detected, and periodically while the app is active.
6. Keep the provenance, timestamp and sync status of each observation.
7. Plan an explicit conflict-resolution strategy: measurements are ideally immutable; dashboard preferences need a versioning or last-write-wins policy.

### Proposed sync API

```http
POST /sync/push
GET  /sync/pull?cursor=...
```

The server confirms the persisted events; the client then removes the matching entries from the outbox. The pull cursor lets it resume from the last known event.

> **Caution:** the TanStack Query cache does not replace an offline business database. Dexie stays the local source of truth. Background tasks in the browser are not guaranteed on every platform; sync must also work when the app returns to the foreground.

---

## 4. Customizable dashboard

**Main libraries:** `react-grid-layout`, `recharts`, `zustand`, `dexie`.

Example of a serializable representation:

```ts
type DashboardWidget = {
  id: string;
  type: "heart-rate" | "sleep" | "mood" | "forecast";
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  period: "24h" | "7d" | "30d";
};
```

Each user owns their widgets, their positions, the chosen period and the related settings. Preferences are saved to Dexie immediately, then synced with the server.

### Recommended widgets for the MVP

- Heart rate and trends.
- Sleep over several days.
- Self-reported mood / fatigue.
- Expected measurements and pending reminders.
- Alerts with an explanation and data quality.
- Experimental forecast (kept apart from medical alerts).

---

## 5. AI and time-series forecasting

### MVP: explainable statistics

With `simple-statistics`:

- Moving averages.
- Simple linear regression.
- Change against a personal reference.
- Trend and outlier detection with transparent rules.

The module must show the prediction horizon, the amount of data used and the limits of the method. **A mathematical trend must not be presented as a validated medical diagnosis or prognosis.**

### Advanced option

`onnxruntime-web` can run, locally in the browser, a time-series model trained elsewhere and exported to ONNX. Consider it only once the pipeline is validated and suitable data is available.

**Avoid:** training a model on purely synthetic data and then claiming real medical performance.

---

## 6. Simulated connected devices

**Proposal:** Bun/TypeScript scripts simulate several devices that publish measurements over MQTT.

```text
Watch simulator ───┐
Vest simulator ────┼──> Mosquitto broker ──> ElysiaJS ──> SQLite
Air simulator ─────┘                                 └──> WebSocket UI
```

Example message:

```json
{
  "deviceId": "watch-01",
  "metric": "heart_rate",
  "value": 74,
  "unit": "bpm",
  "timestamp": "2026-11-14T10:00:00Z",
  "source": "simulator",
  "synthetic": true
}
```

### Wi-Fi access point

The hotspot is created by **the operating system**, not by Next.js or ElysiaJS. On Linux, NetworkManager can manage it if the Wi-Fi interface supports it:

```bash
nmcli device wifi hotspot \
  ifname wlan0 \
  ssid MISSION-HEALTH \
  password "DemoMission2026"
```

Replace `wlan0` with the actual interface name. A local hotspot connects several devices without Internet. That does not automatically give them access to a secure PWA: service workers normally require HTTPS, with `localhost` as the main exception.

**Priority:** validate the software simulators first, and only then try a demo on a physical network.

---

## 7. Automatic reminders and request tracking

Recommended business model:

| Entity           | Purpose                                                           |
| ---------------- | ----------------------------------------------------------------- |
| `reminder_rules` | Defines the frequency, the measurement type and the user          |
| `data_requests`  | Created instances, due dates, history and status                  |
| `measurements`   | Values actually recorded                                          |

Possible states: `pending`, `completed`, `skipped`, `overdue`.

An uncompleted reminder means **missing data**, not a normal measurement. Follow-ups and due dates must be kept locally. Notifications while the PWA is fully closed may be limited by the browser; for a stronger guarantee, look into Capacitor and native local notifications.

---

## 8. Base data model

Suggested entities:

- `users`: astronaut profile and the minimum information needed.
- `devices`: watches, vests and simulated devices.
- `measurements`: physiological and environmental observations.
- `dashboard_layouts`: widgets and personal preferences.
- `reminder_rules`: scheduled entry rules.
- `data_requests`: history of requests and answers.
- `alerts`: alerts with context and justification.
- `sync_events`: sync log and metadata.

Minimum fields of a measurement:

```ts
type Measurement = {
  id: string;
  userId: string;
  metric: string;
  value: number;
  unit: string;
  measuredAt: string;
  receivedAt: string;
  source: "manual" | "simulator" | "dataset" | "device";
  synthetic: boolean;
  quality: "ok" | "suspect" | "missing_context";
  deviceId?: string;
};
```

It is essential **not to mix, without distinction,** historical NASA data, manual measurements, environmental data and simulations.

---

## 9. Monorepo layout

```text
health-monitoring/
├── apps/
│   ├── web/                   # Next.js PWA
│   │   ├── app/
│   │   ├── components/
│   │   │   ├── dashboard/
│   │   │   ├── charts/
│   │   │   └── reminders/
│   │   ├── lib/
│   │   │   ├── db/           # Dexie
│   │   │   ├── sync/         # Outbox / pull / push
│   │   │   └── forecast/     # Local forecasts
│   │   └── stores/           # Zustand
│   ├── api/                   # ElysiaJS
│   │   ├── src/
│   │   │   ├── routes/
│   │   │   ├── services/
│   │   │   ├── db/           # Drizzle + SQLite
│   │   │   └── integrations/
│   │   └── drizzle/
│   └── simulator/             # Simulated sensors
├── packages/
│   └── shared/                # Shared types and schemas
├── package.json
└── bun.lock
```

A monorepo with **Bun Workspaces** to share the TypeScript schemas and API contracts.

---

## 10. Installing dependencies

After initializing each application and setting up the monorepo:

### Frontend (`apps/web`)

```bash
bun add recharts react-grid-layout lucide-react
bun add zustand @tanstack/react-query
bun add dexie dexie-react-hooks date-fns
bun add @elysia/eden simple-statistics
bun add -d @serwist/next @serwist/cli serwist esbuild concurrently
```

Optional shadcn/ui setup:

```bash
bunx shadcn@latest init
```

Follow the instructions for the Next.js and Serwist versions in use to set up service worker generation. Tailwind and TypeScript can be included when the project is created.

### Backend (`apps/api`)

```bash
bun add elysia @elysia/openapi
bun add drizzle-orm
bun add -d drizzle-kit
```

`bun:sqlite` is built into Bun. The Drizzle driver and migrations must be configured explicitly.

### Optional IoT (`apps/simulator` or backend)

```bash
bun add mqtt
```

Install or run **Eclipse Mosquitto** separately, for example in a Docker container.

### Tests

```bash
bun add -d vitest @playwright/test
```

---

## 11. Hackathon priorities

### P0 — Core demonstrator

- Personal, responsive dashboard.
- Simulated measurements and manual entries.
- Time-series charts.
- Reminders and request history.
- Data saved in Dexie and usable without a network.

### P1 — Technical differentiation

- ElysiaJS API and SQLite storage.
- Robust two-way sync with an outbox.
- Explainable local forecasts.
- Alerts with context.
- Full demo of a connection loss followed by a resync.

### P2 — Bonus if time allows

- MQTT and independent simulated devices.
- A real Wi-Fi hotspot.
- A local ONNX model.
- Native notifications.
- Sync to a ground server.

### Ideal demo scenario

1. A simulated device sends an astronaut's measurements.
2. The dashboard shows them with their provenance.
3. A gradual decline in sleep is visible.
4. The system asks for a fatigue self-assessment.
5. The connection is cut: entries and data stay available.
6. The connection comes back: changes are synced without duplicates.
7. The astronaut customizes the dashboard and finds their preferences again.

---

## 12. Points to watch

- **Data security:** health data is sensitive, even in a simulation; minimize collection and secure storage, access and transport if real data is ever used.
- **Scientific validity:** do not apply Earth thresholds to astronauts in microgravity without justification; do not invent diagnoses.
- **Traceability:** clearly label each data point as real, historical, manual or synthetic.
- **Offline reliability:** test refresh, restart, network loss and repeated syncs.
- **Browser limits:** a PWA cannot create a hotspot itself; background notifications behave differently across platforms.
- **Conflict resolution:** design the rules from the start, especially if several devices change the same preferences.

---

## 13. Documentation resources

- [Official NASA Space Apps challenge](https://www.spaceappschallenge.org/2026/challenges/health-monitoring-software/)
- [Next.js](https://nextjs.org/docs)
- [ElysiaJS](https://elysiajs.com/)
- [Eden Treaty](https://elysiajs.com/eden/treaty/overview)
- [Dexie.js](https://dexie.org/)
- [Serwist](https://serwist.pages.dev/)
- [React Grid Layout](https://github.com/react-grid-layout/react-grid-layout)
- [Recharts](https://recharts.org/)
- [Drizzle ORM](https://orm.drizzle.team/)
- [Bun SQLite](https://bun.sh/docs/api/sqlite)
- [TanStack Query](https://tanstack.com/query/latest)
- [MQTT.js](https://github.com/mqttjs/MQTT.js)
- [Eclipse Mosquitto](https://mosquitto.org/)
- [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/)
- [NASA OSDR](https://osdr.nasa.gov/)

---

## Conclusion

**Final recommended stack for the MVP:**

> **Next.js + ElysiaJS + Bun + Dexie/IndexedDB + Drizzle/SQLite + React Grid Layout + Recharts + Serwist + TypeScript**

Add **simple-statistics** for an explainable local forecast, then consider **MQTT/Mosquitto** and **ONNX Runtime Web** only once the core product is stable.

The technical priority is to make the **measurement → local save → dashboard → synchronization** chain work flawlessly before adding AI complexity and hardware integrations.
