# Run OrVitals locally

How to start the whole stack on a dev machine: the Docker infrastructure, the backend, the
frontend and the simulation. It also covers offline sync.

Prerequisites: [Bun](https://bun.sh) ≥ 1.2, Docker with the Compose plugin, and a running
Docker daemon. The simulation uses `host` networking (Linux).

## How the backend connects to Docker

The backend does not have to run in Docker. It reads the **`.env` file at the repo root**,
whose URLs point to the ports the containers expose on `localhost`:

| Service | Variable(s) in `.env` | Default port |
| --- | --- | --- |
| TimescaleDB (PostgreSQL) | `POSTGRES_PORT`, `DATABASE_URL` | 5432 |
| Redis | `REDIS_PORT`, `REDIS_URL` | 6379 |
| NATS JetStream | `NATS_PORT`, `NATS_URL` | 4222 |
| LocalStack S3 | `S3_PORT`, `S3_ENDPOINT` | 4566 |
| Mosquitto (MQTT) | `MQTT_PORT`, `MQTT_URL` | 1883 |
| Simulation ingestion key | `TELEMETRY_API_KEY` | written by `simulation:setup` |

If another project already uses a port, change **both** variables of the service. For
example, for NATS on 4223: `NATS_PORT=4223` and `NATS_URL=nats://localhost:4223`. Compose
publishes the new port and the backend connects to it.

Create the file the first time (without overwriting an existing `.env`):

```bash
[ -f .env ] || cp .env.example .env
```

## Option 1 — Everything in one command (recommended)

From the repo root:

```bash
bun run simulation:start
```

What `scripts/start-simulation.ts` does, in order:

1. starts `timescaledb`, `redis`, `nats`, `object-storage` and `mqtt`, then waits until they
   are ready;
2. installs the backend dependencies;
3. applies the migrations and creates the ingestion key (`simulation:setup`, which writes it
   to `.env`);
4. loads the ARTEMIS-5 demo scenario (`db:seed`): crew AX-01 to AX-06, PIN `123456`;
5. starts the **backend in a container** on http://localhost:3001, the MQTT bridge and the
   simulated sensors (`station-devices`).

```bash
docker compose logs -f backend mqtt-bridge   # follow the backend and ingestion
bun run simulation:stop                       # stop everything (data is kept)
```

Port **3001 must be free** before you start: see [Troubleshooting](#troubleshooting).

## Option 2 — Backend on the host, infrastructure in Docker

Handy to see the backend logs in your terminal or to restart it after each change.

```bash
# Repo root: infrastructure only
docker compose up -d timescaledb redis nats object-storage mqtt
docker compose ps        # wait for "healthy"

# Backend
cd backend
bun install --frozen-lockfile
bun run simulation:setup   # first time: migrations + ingestion key in ../.env
bun run db:seed            # demo data (run it again before a demo)
bun run simulation:backend # API on http://localhost:3001
```

- For automatic reload: `bun --env-file=../.env run --watch src/index.ts`.
- `simulation:backend`, `simulation:setup` and `db:seed` load **`../.env`**. `bun run dev`
  and `bun run start` do not: without environment variables, they cannot reach the
  containers.
- On a brand-new `.env`, `TELEMETRY_API_KEY` is empty. If Compose then refuses to start,
  prefix the first command: `TELEMETRY_API_KEY=setup-pending docker compose up -d …`.
- `db:seed` is idempotent: it re-anchors the history on the current time and keeps the
  entries made through the API. `SEED_RESET=1 bun run db:seed` starts from scratch;
  `SEED_PIN=xxxxxx` changes the crew PIN.

To add the sensor simulation to this local backend:

```bash
docker compose --profile simulation up -d --no-deps mqtt-bridge station-devices
```

## The frontend

```bash
cd frontend
bun install --frozen-lockfile
bun run dev            # http://localhost:3000
```

The frontend never talks to the backend directly: the browser goes through the Next BFF
(`/api/astra/*`). Settings go in **`frontend/.env.local`**; a commented template is in
`frontend/.env.example`:

| Variable | Purpose | Default |
| --- | --- | --- |
| `ASTRA_API_URL` | Backend URL | `http://localhost:3001` |
| `ASTRA_SESSION_SECRET` | Encryption key for the sync cookies and the offline PINs | random at each start |
| `ASTRA_OFFLINE_LOGIN` | `false` = no sign-in when the backend does not answer | enabled |
| `NEXT_PUBLIC_ASTRA_WS_URL` | WebSocket for live updates | `ws://localhost:3001/events` |

Set `ASTRA_SESSION_SECRET` once and for all. Without it, each frontend restart makes the
credentials kept on the device unreadable. The entries of a signed-out astronaut then wait
for their next sign-in instead of being sent on their own.

```bash
echo "ASTRA_SESSION_SECRET=$(openssl rand -base64 32)" >> frontend/.env.local
```

Sign in: pick an astronaut on the crew screen, PIN `123456`.

## Offline mode and sync

Entries made in the browser go through a local queue (IndexedDB). They are sent as soon as
the backend answers, whether or not someone is signed in on the device.

- **Sign-in without a backend**: the crew screen and the PIN stay available.
  - If the astronaut has already signed in **online on this device**, their PIN is checked
    offline. After 5 wrong attempts, their PIN is locked for 5 minutes.
  - Otherwise (demo crew only), they get in without a check and the server verifies the PIN
    when it is back.
  - Offline, the screens show the demo data.
- **Backend back online**: the frontend detects it within 10 s. The offline session becomes
  a real session, without typing the PIN again, then everything waiting is sent. If the
  server refuses the PIN, the astronaut goes back to the sign-in screen.
- **Signing out with entries still waiting**: they are still sent when the backend is back,
  with the credentials kept encrypted on the device.
- **Sync card (sidebar)**:
  - "Retry sync" resends everything, including the refused entries;
  - "Discard" deletes the refused entries.

To test it: sign in, stop the backend (`Ctrl+C`, or `docker compose stop backend` with
option 1), add an entry, then restart the backend and wait about 10 s.

Implementation: `frontend/lib/outbox.ts`, `frontend/app/api/astra/bff.ts`,
`frontend/lib/server/{sync-jar,crew-pins,auth-actions}.ts`.

## Useful addresses

| Address | Purpose |
| --- | --- |
| http://localhost:3000 | OrVitals frontend |
| http://localhost:3001/docs | Interactive API documentation |
| `ws://localhost:3001/events` | Live events |
| http://127.0.0.1:3002 | Simulation MQTT monitor (`cd simulation && bun run monitor`) |

## Stopping

```bash
bun run simulation:stop                       # stops all containers, data kept
docker compose --profile simulation down      # removes the containers, keeps the volumes
```

A backend or frontend started by hand stops with `Ctrl+C`.

## Troubleshooting

**Port 3001 already in use.** Another backend is already running, for example started in
another terminal. Find it, then stop it with `kill <pid>`:

```bash
ss -ltnp | grep ':3001 '
```

With option 1 this is a trap: the container health check queries `localhost:3001` and would
take the **old** backend for the new one.

**"Another next dev server is already running".** A `next dev` is already running in
`frontend/`. Stop it (`ss -ltnp | grep next`) or use the one that is running.

**The frontend shows demo data while the backend is running.** The frontend cannot reach the
backend:

1. Check that `curl localhost:3001/health` answers.
2. Check the `ASTRA_API_URL` the Next server actually sees. A variable exported in the shell
   takes precedence over `.env.local`:
   `cat /proc/<next-server pid>/environ | tr '\0' '\n' | grep ASTRA`

**The backend cannot reach NATS, Redis or Postgres.**

1. Check that `docker compose ps` shows the services as `healthy`.
2. Check that the ports in `.env` match the published ones (`docker compose port nats 4222`).
3. Check that the backend was started with `--env-file=../.env`.

**"1 entry refused by the server" that never goes away.** Look for the 4xx in the
`next dev` log:

```bash
grep -E 'api/astra.* 4[0-9][0-9] '
```

It is usually an action on demo data the real server does not know: "Retry sync" deletes it
if it has no content; otherwise use "Discard".
