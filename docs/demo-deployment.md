# Run the OrVitals demo stack

`compose.demo.yml` runs OrVitals for a demo. It uses production builds of the web app and the
mission server, seeds the ARTEMIS-5 scenario, and keeps the simulated station fleet streaming
live readings. Everything runs in Docker. You need only Docker with the Compose plugin; Bun
and Node are not required on the host.

```bash
docker compose -f compose.demo.yml up -d --build --wait     # or: bun run demo:up
```

The first build takes a few minutes, mostly for the Next.js production build. Later starts take
a few seconds.

| URL | What |
| --- | --- |
| [localhost:8080](http://localhost:8080) | OrVitals. Pick a crew member (AX-01…AX-06) and sign in with PIN `123456` |
| [localhost:8080/docs](http://localhost:8080/docs) | Mission server API docs |
| [localhost:8081](http://localhost:8081) | Simulation monitor: devices, readings, MQTT traffic |

Both ports listen on every interface. Another device on the same network can open
`http://<this machine's IP>:8080`. Over plain HTTP, session cookies are not marked `Secure`,
so sign-in works from any host name.

## What runs

```
browser ──► gateway (Caddy, :8080) ──► frontend (next start)  ──► backend (Bun/Elysia)
               └── /events, /docs ─────────────────────────────►  │
                                                                   ├─ TimescaleDB, Redis
station-devices ──MQTT──► mosquitto ──► mqtt-bridge ──HTTP──────►  ├─ NATS JetStream
                              └──────► monitor (:8081)             └─ LocalStack S3
```

| Service | Role |
| --- | --- |
| `setup` | Runs once on each `up`, then exits. It applies the migrations, checks or creates the ingestion API key, and saves the key to the `simulation-key` volume for the bridge. It then re-seeds ARTEMIS-5, anchored on the current time. |
| `backend` | Mission server, `NODE_ENV=production`. Not published on the host; the gateway reaches it. |
| `frontend` | `next build` output served by `next start`. It talks to the backend over the internal network, and the browser reaches the backend's live socket through the gateway (`/events`). |
| `gateway` | Single entry point: the app, plus `/events` (WebSocket) and `/docs` from the backend on the same origin. |
| `station-devices` | Wearables of the 6 crew members (watch, vest, oximeter, dosimeter) and the habitat sensors, about one reading per device per minute. |
| `mqtt-bridge` | MQTT → `POST /telemetry` and `/health-observations` with the ingestion key. |
| `monitor` | Live view of the MQTT fleet. |
| `timescaledb`, `redis`, `nats`, `object-storage`, `mqtt` | Infrastructure, internal only. |

The stack has its own Compose project (`orvitals-demo`), network and volumes, and publishes only
ports 8080 and 8081. It can run next to the dev stack (`docker-compose.yml`) and the dev servers
on 3000/3001 without touching their data.

## Before a demo

The seeded history is anchored on the time of the last `up`. Re-seed right before you present,
so the history ends at the current time:

```bash
bun run demo:reseed
# without Bun:
docker compose -f compose.demo.yml run --rm setup
```

A re-seed keeps the entries made in the app (hydration, questionnaires, notes…). To also
remove them and start from the scenario alone:

```bash
DEMO_SEED_RESET=1 docker compose -f compose.demo.yml run --rm setup
```

To wipe everything (database, queues, archive), remove the volumes:

```bash
docker compose -f compose.demo.yml down -v
```

## Common commands

| Command | Effect |
| --- | --- |
| `bun run demo:up` | Build if needed, start, and wait until everything is healthy |
| `bun run demo:logs` | Follow the logs of the backend, bridge and fleet |
| `bun run demo:reseed` | Re-anchor the scenario on now |
| `bun run demo:down` | Stop and remove the containers; data volumes are kept |
| `docker compose -f compose.demo.yml stop station-devices` | Cut the fleet: devices go offline in the monitor, and live updates stop in the app |
| `docker compose -f compose.demo.yml start station-devices` | Bring the fleet back |
| `docker compose -f compose.demo.yml up -d --build frontend` | Rebuild the app after a code change |

## Settings

Compose reads these variables from the shell or from the root `.env`; `.env.example` lists them
all with their demo defaults. None is required.

| Variable | Default | Effect |
| --- | --- | --- |
| `DEMO_PORT` | `8080` | Host port of the app |
| `DEMO_MONITOR_PORT` | `8081` | Host port of the simulation monitor |
| `DEMO_BIND` | `0.0.0.0` | Host address both ports listen on; `127.0.0.1` keeps the demo on this machine |
| `DEMO_PIN` | `123456` | PIN of the 6 crew accounts (6 digits) |
| `DEMO_SEED_RESET` | `0` | `1` also clears the entries made in the app at seed time |
| `DEMO_SESSION_SECRET` | demo value | Key of the app's encrypted sync cookie. Set your own if the demo is reachable from outside |
| `DEMO_POSTGRES_PASSWORD` | `orvitals-demo` | Database password. It is set when the volume is first created, so change it before the first `up` or together with `down -v` |
| `DEMO_LOG_LEVEL` | `info` | Mission server log level |
| `DEMO_ENABLE_AIRLOCK` | `false` | `true` adds the airlock sensor to the fleet |
| `DEMO_WATCH_INTERVAL_MS`, `DEMO_VEST_INTERVAL_MS`, `DEMO_OXIMETER_INTERVAL_MS`, `DEMO_DOSIMETER_INTERVAL_MS`, `DEMO_WEAK_DOSIMETER_INTERVAL_MS`, `DEMO_ENV_INTERVAL_MS` | 60 s (300 s for AX-01's weak-signal dosimeter) | Emission period of each device kind; for example `10000` for faster live changes on stage |

Example of a faster fleet for a short presentation, limited to this machine:

```bash
DEMO_BIND=127.0.0.1 DEMO_WATCH_INTERVAL_MS=10000 DEMO_ENV_INTERVAL_MS=15000 bun run demo:up
```

## Limits

- All data is synthetic, and the credentials are demo values. Do not expose this stack on the
  internet as is.
- The stack serves plain HTTP. For HTTPS, put it behind a TLS reverse proxy that sets
  `X-Forwarded-Proto: https`; the app then marks its cookies `Secure` and opens the live
  socket over `wss:`.
- LocalStack (the free edition) does not keep S3 objects across its own restarts. The raw
  telemetry archive therefore starts empty after a restart. The seeded medical PDFs are put
  back by the next `setup` run (`bun run demo:reseed`).
