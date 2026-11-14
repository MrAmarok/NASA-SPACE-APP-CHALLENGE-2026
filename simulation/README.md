Run `bun run simulation:start` from the repository root to connect the full
simulation to the backend. It creates `.env` when missing, waits for the
infrastructure, migrates the database, saves an ingestion key, and starts the
backend before the bridge and devices. Follow delivery with
`docker compose logs -f mqtt-bridge backend`. Stop with `bun run simulation:stop`.

For a backend running directly on the host, use the manual steps below.
Copy `.env.example` to `.env` if you do not have one. Start the infrastructure,
then run setup to migrate the database and save a valid ingestion key to the
root `.env`. Setup reuses a valid configured key and never prints its secret.

The simulation includes its own read-only monitoring backoffice, independent
of `frontend` and the backend. To observe the MQTT broker and simulated devices:

```bash
cd simulation
bun install --frozen-lockfile
bun run monitor
```

Open http://127.0.0.1:3002. The monitor discovers devices from telemetry and
retained MQTT online/offline statuses, displays sensor charts and message
traffic, and supports machine filtering, pausing the table, and JSON export.
It connects to `mqtt://localhost:1883` by default. Override `MQTT_URL`,
`MISSION_ID`, `MONITOR_PORT`, or `MONITOR_HOST` when needed. It binds to
loopback by default and reconnects automatically when the broker returns.
No ingestion key is required. Start the broker and devices using the steps below.

Status comes from MQTT, not container inspection. If the monitor loses its
broker connection, device status is shown as unknown. Reading ages remain
visible even when a device still reports online. Backend ingestion and
persistence are not measured by this monitor. The last 120 telemetry messages
are kept in memory and cleared when the monitor restarts; charts show up to
40 available readings per device. The message rate is a lower bound when the
120-message buffer fills within a minute. Pause affects only the traffic table;
export uses the table's current filter and the available live or paused buffer.

```bash
# From the repository root. The temporary value is only for Compose validation.
TELEMETRY_API_KEY=setup-pending docker compose up -d timescaledb redis nats object-storage mqtt
cd backend
bun install
bun run simulation:setup
bun run simulation:backend
```

The database URL in `.env` must match the PostgreSQL credentials. If you copied
an older example containing `mission:change-me`, replace `change-me` with your
configured `POSTGRES_PASSWORD`.

In another terminal at the repository root, start the bridge and three independent device containers:

```bash
docker compose --profile simulation up -d --no-deps mqtt-bridge oxygen-device temperature-device battery-device additional-devices
docker compose logs -f mqtt-bridge
```

On Linux/NixOS the bridge uses host networking to reach the backend and the
loopback-bound MQTT port. This avoids routing requests through the host firewall
from Docker's bridge network. Device containers use the Compose network.

The oxygen device publishes every 2 seconds, cabin temperature every 3 seconds,
and battery charge every 5 seconds. Each has its own MQTT connection, sequence
counter, and process. Readings fluctuate around a baseline and use mission
`demo-mission`, matching the seeded oxygen and temperature dashboard widgets.
Sequences restart when a device restarts.

```bash
docker compose stop oxygen-device
docker compose start oxygen-device
```

The other devices keep publishing when one stops. Devices publish retained
`online`/`offline` status and an MQTT last will for unexpected disconnections.
Telemetry uses QoS 1 and is not retained. The bridge subscribes with a persistent
MQTT session, validates readings, and sends them to `POST /telemetry` using
`X-API-Key`. The backend then uses its existing NATS, database, Redis, S3, and
WebSocket pipeline. API failures retry every 2 seconds. Delivery is at least once;
an ambiguous HTTP failure can produce duplicate readings. Broker offline queues
have Mosquitto's default limits, so this is not a lossless telemetry archive.

To run a device or the bridge directly on NixOS with Bun installed:

```bash
cd simulation
bun install --frozen-lockfile
TELEMETRY_API_KEY=your-saved-key bun run bridge
# In separate terminals, from simulation/:
DEVICE_PROFILE=oxygen DEVICE_ID=oxygen-01 bun run device
DEVICE_PROFILE=temperature DEVICE_ID=temperature-01 bun run device
DEVICE_PROFILE=battery DEVICE_ID=battery-01 bun run device
```

Override `MQTT_URL`, `API_URL` for the bridge, or `MISSION_ID`, `DEVICE_ID`,
`DEVICE_PROFILE`, and `INTERVAL_MS` for a device. Use unique device IDs.
Topics are `missions/<missionId>/devices/<deviceId>/telemetry` and `/status`.
The simulator `.env` is ignored by Git. Bun reads it when running in that folder;
Docker Compose reads the root `.env`.

The broker allows anonymous connections for local development and its host port
is bound to loopback. Add broker authentication and TLS before exposing it.

Run `bun test` in this folder to check MQTT delivery and the bridge behavior.

The simulation profile also starts `additional-devices`, which runs the full
metric catalogue from `docs/Interface_Donnees_API.md`: vitals, sleep, wellbeing,
activity, hydration, body mass, cabin atmosphere, and personal and ambient radiation.
Run `bun run fleet` alongside the original three devices for the same coverage
without Docker. Any catalogue metric name can be used as `DEVICE_PROFILE`.
The legacy `oxygen_pressure` remains for the existing ML models; explicit
`o2_partial_pressure` and `cabin_pressure` readings remove its ambiguity.
Temperature readings use `°C`.

The bridge sends personal measurements to `/health-observations` with
`synthetic: true`, provenance, and a stable idempotency key for retries.
Environment and battery readings use `/telemetry`. Run `simulation:setup` again
to attach an older unowned ingestion key to a simulation user. All personal
profiles belong to that key's user. Blood pressure stores its systolic value
as the scalar and both components in provenance. Questionnaire and activity
values are synthetic observations, not submissions to the planned dedicated APIs.
The cumulative dose starts at zero on device restart. These are accelerated
live demo streams, not historical records or clinically validated measurements.
