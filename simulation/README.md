Copy `.env.example` to `.env` if you do not have one. Start the infrastructure,
then run setup to migrate the database and save a valid ingestion key to the
root `.env`. Setup reuses a valid configured key and never prints its secret.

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
docker compose --profile simulation up -d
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
