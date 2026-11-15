# Station device simulation

Simulated MQTT devices for the ARTEMIS-5 demo mission. They carry on the seeded
scenario (`backend/src/seed/crew.ts`, `backend/src/seed/scenario.ts`) without
contradicting it. They use the same mission (`artemis-5`), crew codes
(AX-01…AX-05), device ids, units, latest values and cumulative doses, so the
live readings continue the 4-month seeded history in the app.

Only real sensor metrics are simulated. Declared data is entered by people
through the app and is never streamed by a device: questionnaires (fatigue,
mood, stress), sleep quality, hydration, blood pressure, body mass and
perceived exertion. Sleep duration and recovery heart rate are also left to the
seed, because they are daily or per-session summaries, not live streams.

## Quick start

Run `bun run simulation:start` from the repository root. It creates `.env` when
missing, waits for the infrastructure, migrates and seeds the database, saves an
ingestion key, and starts the backend, the bridge and the fleet. Follow delivery
with `docker compose logs -f mqtt-bridge backend`. Stop with
`bun run simulation:stop`.

## Device catalogue

The fleet runs in **one process** (`bun run fleet`), with one MQTT client per
device. Each device keeps its own retained `…/status` (`online`/`offline`) and
last will.

### Wearables, per crew member AX-0n

| Device | Kind | Metric (unit) | Interval | Baseline |
|---|---|---|---|---|
| `watch-0n` | watch | `heart_rate` (`bpm`) | 60 s | crew latest value, ±3 bpm |
| `vest-0n` | vest | `respiratory_rate` (`/min`) | 60 s | crew latest value, ±1 |
| `oxi-0n` | oximeter | `spo2` (`%`) | 60 s | crew latest value, ±1, ≤ 100 |
| `DP-0n` | dosimeter | `radiation_dose_rate` (`µGy/h`) and `radiation_dose_cumulative` (`mGy`) | 60 s | 9.1 µGy/h ± 0.25; dose = start dose + rate × elapsed time |

Latest seeded values per crew member (mission day 120):

| Crew | HR (bpm) | SpO₂ (%) | RR (/min) | Cumulative dose (mGy) |
|---|---|---|---|---|
| AX-01 Elena Vasquez, Commander | 74 | 97 | 14 | 26.83 |
| AX-02 Kenji Mori, Pilot | 66 | 98 | 13 | 26.71 |
| AX-03 Amara Okafor, Medical officer | 88 | **91** | 17 | 26.44 |
| AX-04 Lukas Brandt, Systems engineer | 70 | 98 | 14 | 26.78 |
| AX-05 Sofia Lindqvist, Mission specialist | 79 | 97 | 15 | 26.86 |

- Amara (AX-03) stays around 91 % SpO₂, so the "SpO₂ to recheck" alert story
  holds.
- AX-01's dosimeter keeps the scenario's weak signal. `DP-01` sends rare
  packets (every 5 min) tagged `properties.signal: "weak"`.
- Each dosimeter's cumulative dose continues its astronaut's seeded mission dose
  (table above, mission day 120) instead of restarting at 0. It integrates the
  dose rate over the whole elapsed time, so it stays correct between rare
  packets. It restarts from the start dose when the fleet restarts.
- Vitals are integers, like the seed. Each value drifts slowly (6–20 min
  period) around its baseline, with a little jitter. The first readings equal
  the seeded latest values.

### Habitat sensors

These publish every 60 s, one message per metric, tagged with
`properties.module`.

| Device | Module | Metrics (baseline) |
|---|---|---|
| `ENV-LAB-1` | `laboratory` | co2 2.9 mmHg, cabin_temperature 22.4 °C, humidity 44 % |
| `ENV-HAB-1` | `habitat` | co2 2.9 mmHg, o2_partial_pressure 21.3 kPa, cabin_pressure 101.2 kPa, cabin_temperature 22.1 °C, humidity 45 %, ambient_radiation_rate 14.6 µGy/h |
| `ENV-N2-1` | `node_2` | co2 3.0 mmHg, cabin_temperature 21.8 °C, humidity 47 % |
| `ENV-SAS-1` | `airlock` | co2 3.1 mmHg, cabin_temperature 19.6 °C, humidity 49 %. **Silent by default**, so the scenario's "no data since" story (last packet about 3 h before the seed time) stays true. Set `ENABLE_AIRLOCK=true` to start it. |

The default fleet has 20 wearables and 3 habitat sensors. It sends about
35 messages per minute: about one reading a minute per device, like a real
wearable syncing. Each reading reaches the open app within seconds over the
backend's WebSocket (`/events`), so the dashboard, Vitals and Environment cards
update live, about once a minute, without reloading the page. Lower the
intervals below for a faster demo (e.g. `WATCH_INTERVAL_MS=10000`).

## Environment variables

### Fleet (`bun run fleet`)

| Variable | Default | Meaning |
|---|---|---|
| `MQTT_URL` | `mqtt://localhost:1883` | Broker |
| `MISSION_ID` | `artemis-5` | Mission in the topics and payloads |
| `CREW` | `AX-01,AX-02,AX-03,AX-04,AX-05` | Crew codes; 4 wearables each (`AX-07` → `watch-07`…) |
| `WATCH_INTERVAL_MS` | `60000` | Heart rate |
| `VEST_INTERVAL_MS` | `60000` | Respiratory rate |
| `OXIMETER_INTERVAL_MS` | `60000` | SpO₂ |
| `DOSIMETER_INTERVAL_MS` | `60000` | Dosimeters |
| `WEAK_DOSIMETER_INTERVAL_MS` | `300000` | Dosimeters with a weak signal |
| `WEAK_SIGNAL_CREW` | `AX-01` | Crew whose dosimeter has a weak signal (empty: none) |
| `ENV_INTERVAL_MS` | `60000` | Habitat sensors |
| `START_DOSE_MGY` | each member's seeded dose (26.44–26.86; 26.83 for an unknown code) | Mission dose when the dosimeters start; when set, the same value for every dosimeter |
| `ENABLE_AIRLOCK` | `false` | Also run `ENV-SAS-1` |

Intervals must be at least 100 ms.

### Single device (`bun run device`)

The same catalogue runs as one standalone device. It accepts the variables
above plus the following.

| Variable | Meaning |
|---|---|
| `DEVICE_KIND` | Required: `watch`, `vest`, `oximeter`, `dosimeter` or `env_sensor` |
| `ASTRONAUT_ID` | Crew code of a wearable, e.g. `AX-02` |
| `MODULE` | Module of an `env_sensor`: `laboratory`, `habitat`, `node_2` or `airlock` |
| `DEVICE_ID` | Overrides the catalogue id. It must not be the id of a device the fleet already runs |
| `INTERVAL_MS` | Overrides the catalogue interval |

```bash
cd simulation
DEVICE_KIND=watch ASTRONAUT_ID=AX-02 bun run device      # watch-02
DEVICE_KIND=env_sensor MODULE=airlock bun run device     # ENV-SAS-1
```

`DEVICE_PROFILE` (`oxygen`, `temperature`, `battery`…) no longer exists.

### Bridge (`bun run bridge`)

| Variable | Default | Meaning |
|---|---|---|
| `TELEMETRY_API_KEY` | required | Ingestion key saved by `simulation:setup` |
| `API_URL` | `http://localhost:3001` | Backend |
| `MQTT_URL` | `mqtt://localhost:1883` | Broker |

### Monitor (`bun run monitor`)

| Variable | Default | Meaning |
|---|---|---|
| `MQTT_URL` | `mqtt://localhost:1883` | Broker |
| `MISSION_ID` | `artemis-5` | Mission to observe |
| `MONITOR_PORT` | `3002` | HTTP port |
| `MONITOR_HOST` | `127.0.0.1` | Bind address |

## MQTT contract

- Topics: `missions/<missionId>/devices/<deviceId>/telemetry` (QoS 1, not
  retained) and `missions/<missionId>/devices/<deviceId>/status`
  (`online`/`offline`, retained, also the last will).
- Each message holds one metric. A dosimeter packet is two messages: dose rate
  and cumulative dose. `sequence` counts messages per device and restarts when
  the device restarts.

```json
{
  "anonymousId": "oxi-03", "name": "metric", "missionId": "artemis-5", "source": "oxi-03",
  "metric": "spo2", "value": 91, "unit": "%", "sequence": 12,
  "timestamp": "2026-11-14T14:12:00.000Z",
  "properties": {
    "deviceId": "oxi-03", "kind": "oximeter", "sourceLabel": "Oximeter (simulated)",
    "origin": "simulated_device", "simulated": true, "quality": "valid",
    "astronautId": "AX-03", "observationType": "health"
  }
}
```

- Every reading carries `properties.deviceId`. The backend's device registry
  computes "last seen" from it.
- Wearable readings carry `astronautId` and `observationType: "health"`.
- Habitat readings carry `module` instead.
- `sourceLabel` matches the seeded measurement labels.

## Bridge routing

The bridge subscribes to `missions/+/devices/+/telemetry` with a persistent
session and validates every message (`parseReading`). Then:

- Health readings (`observationType: "health"`) go to `POST /health-observations`
  as `{ astronautId: "AX-0n", missionId, metric, value, unit, measuredAt,
  source: "simulated_device", synthetic: true, quality, deviceId, sequence,
  idempotencyKey, provenance: <all properties> }`. The ingestion key may post
  for any crew member of the mission by crew code.
- Habitat readings go to `POST /telemetry` unchanged.

Both requests send `X-API-Key`. The idempotency key is
`<mission>:<device>:<metric>:<timestamp>:<sequence>`.

Network errors, 5xx, 401, 408 and 429 are retried every 2 seconds. Messages are
forwarded in order, so during an outage they wait in the broker. A reading the API rejects permanently (400, 403, 404, 422) is logged and
dropped, so it cannot stall the session. For example, a crew code that the
mission does not know is rejected this way.

Delivery is at least once. Broker offline queues have Mosquitto's default
limits, so this is not a lossless archive. These are live demo streams, not
clinically validated measurements.

## Manual run

For a backend running directly on the host, copy `.env.example` to `.env` if you
do not have one. Then start the infrastructure, migrate, save an ingestion key,
seed ARTEMIS-5 and start the backend:

```bash
# From the repository root. The temporary value is only for Compose validation.
TELEMETRY_API_KEY=setup-pending docker compose up -d timescaledb redis nats object-storage mqtt
cd backend
bun install
bun run simulation:setup
bun run db:seed
bun run simulation:backend
```

The database URL in `.env` must match the PostgreSQL credentials.

In other terminals, from `simulation/`:

```bash
bun install --frozen-lockfile
TELEMETRY_API_KEY=your-saved-key bun run bridge
bun run fleet
bun run monitor   # optional, http://127.0.0.1:3002
```

With Docker, the bridge and the fleet run as the `mqtt-bridge` and
`station-devices` services of the `simulation` profile:

```bash
docker compose --profile simulation up -d --no-deps mqtt-bridge station-devices
docker compose stop station-devices   # every device publishes offline
docker compose start station-devices
```

On Linux/NixOS the bridge uses host networking to reach the backend and the
loopback-bound MQTT port. This avoids routing requests through the host
firewall. The fleet uses the Compose network.

The simulator `.env` is ignored by Git. Bun reads it when running in this
folder; Docker Compose reads the root `.env`. The broker allows anonymous
connections for local development and its host port is bound to loopback. Add
broker authentication and TLS before exposing it.

## Monitor

`bun run monitor` serves a read-only backoffice on http://127.0.0.1:3002. It
does not depend on the frontend or the backend, and needs no ingestion key. It
discovers devices from telemetry and retained statuses. It groups them by crew
member (AX-01…) and then by habitat module.

- Each card shows the main metric with a chart, plus the other metrics of the
  device (habitat sensors, dosimeter dose) and its weak-signal tag.
- The traffic table can be filtered by device or by group, paused, and exported
  as JSON.

Status comes from MQTT, not container inspection. When the monitor loses the
broker, statuses show as unknown. Backend ingestion is not measured by the
monitor. It keeps the last 150 messages and 40 points per device and metric in
memory, and clears them on restart. The message rate is a lower bound when that
buffer fills within a minute.

## Tests

```bash
bun test            # catalogue, units, tagging, dose, routing, parsing, MQTT end to end, monitor
bun run typecheck
```
