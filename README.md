# OrVitals

A hackathon prototype for monitoring spacecraft telemetry and astronaut health. The goal is a customizable mission dashboard that brings together sensor readings, personal observations, and local forecasts.

The current implementation includes a telemetry ingestion API, three simulated devices, a live MQTT monitor, and an independent machine learning package. All device readings and model training data are synthetic. The application frontend is still the Next.js starter page; the working visualization is the simulation monitor.

| Directory                    | Contents                                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [`backend/`](backend/)       | Bun and Elysia API, Drizzle database schemas and migrations, authentication, dashboard layouts, preferences, and health observations |
| [`simulation/`](simulation/) | MQTT devices for oxygen pressure, cabin temperature, and battery charge, an HTTP ingestion bridge, and a browser monitor             |
| [`frontend/`](frontend/)     | Next.js, React, and Tailwind CSS application scaffold                                                                                |
| [`ml/`](ml/)                 | Python forecasting and anomaly detection, exported ONNX models, evaluation fixtures, and reports                                     |
| [`docs/`](docs/)             | Project ideas, API notes, infrastructure design, dashboard specifications, and the [local run guide](docs/local-setup.md)            |

Devices publish readings to Mosquitto over MQTT. A bridge validates messages and submits them to the API with an ingestion key. The API publishes to NATS JetStream, then a worker writes readings to PostgreSQL/TimescaleDB, caches the latest values in Redis, archives raw payloads in S3-compatible storage, and broadcasts events over WebSocket. Docker Compose supplies the infrastructure, including LocalStack for local S3 storage.

The browser monitor subscribes directly to MQTT. It shows device status, charts, and message traffic, with filtering and JSON export. It does not verify backend persistence. The ML package runs separately and is not yet connected to live ingestion.

To run the local demo, install Bun and Docker with the Compose plugin, and start the Docker daemon. The simulation bridge uses host networking for Linux/NixOS. Python tooling is only needed for the optional ML commands below.

From the repository root, run `bun run simulation:start` to start the infrastructure,
migrate the database, configure the ingestion key, seed the ARTEMIS-5 demo scenario
(crew AX-01…AX-05, PIN `123456`), and start the backend, MQTT bridge, and the
station devices. The command waits for service health before starting
the bridge. An existing `.env` is preserved. Use `bun run simulation:stop` to
stop the stack while keeping its data. Port 3001 must be available.

To present the app rather than develop it, `bun run demo:up` (or
`docker compose -f compose.demo.yml up -d --build --wait`) builds and starts everything in
Docker: production builds of the app and API, the seeded ARTEMIS-5 scenario and the live
station fleet. Open [localhost:8080](http://localhost:8080), and see
[docs/demo-deployment.md](docs/demo-deployment.md). The demo stack runs next to the dev
stack without sharing its ports or data.

To work on one part, run it from the repository root. Each command installs that part's
dependencies first, and extra arguments go to the underlying tool.

| Command                | Starts                                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- |
| `bun backend [--seed]` | Infrastructure in Docker, migrations and ingestion key, then the API on port 3001 in watch mode (`--seed` refreshes the ARTEMIS-5 scenario first) |
| `bun frontend`         | The Next.js app on [localhost:3000](http://localhost:3000), reading the API on port 3001                     |
| `bun video`            | The 30-second product video, see [video/README.md](video/README.md)                                         |
| `bun slidev [deck.md]` | The live presentation deck (`presentation.md`), or `bun slidev slides.md` for the pitch                     |

The steps below are an alternative for running the backend directly on the host.

1. From the repository root, create the environment file and start the infrastructure. Keep an existing `.env` if you already have one.

   ```bash
   cp .env.example .env
   TELEMETRY_API_KEY=setup-pending docker compose up -d timescaledb redis nats object-storage mqtt
   docker compose ps
   ```

   Wait for the services with health checks to report healthy. The temporary key only satisfies Compose configuration validation; setup creates the real key. If you change PostgreSQL credentials or ports, update `DATABASE_URL` in `.env` to match.

2. Install backend dependencies, migrate the database, create an ingestion key, and start the API.

   ```bash
   cd backend
   bun install --frozen-lockfile
   bun run simulation:setup
   bun run db:seed
   bun run simulation:backend
   ```

   `db:seed` creates or refreshes the idempotent ARTEMIS-5 demo scenario: mission `artemis-5`, crew AX-01…AX-05 (sign in with `POST /auth/crew-login`, PIN `123456` unless `SEED_PIN` is set) and 4 months of history (mission day 120) anchored on the current time. Re-run it right before a demo; `SEED_RESET=1` also clears entries made through the API.

   Setup saves a valid key to the root `.env` without printing it and reuses it on later runs. These scripts explicitly load that file. Keep this terminal running. The API listens on port 3001 (`PORT` overrides it).

3. In another terminal, from the repository root, start the bridge and devices.

   ```bash
   docker compose --profile simulation up -d --no-deps mqtt-bridge station-devices
   docker compose logs -f mqtt-bridge
   ```

   `station-devices` runs the ARTEMIS-5 fleet in one process under mission `artemis-5`: for each crew member a watch (heart rate, 60 s), a vest (respiratory rate, 60 s), an oximeter (SpO₂, 60 s) and a personal dosimeter (dose rate and cumulative dose, 60 s; AX-01's dosimeter keeps its weak signal, one packet every 5 min), plus the habitat sensors of the laboratory, habitat and node 2 (every 60 s; the airlock stays silent unless `ENABLE_AIRLOCK=true`). Health readings go to `/health-observations` attributed to the crew member, cabin readings to `/telemetry`. See [simulation/README.md](simulation/README.md).

4. In another terminal, start the monitor.

   ```bash
   cd simulation
   bun install --frozen-lockfile
   bun run monitor
   ```

   Open [the live monitor](http://127.0.0.1:3002) to see readings and online/offline status. Stop the station fleet to watch every device switch to offline (retained status and last will), then start it again.

   ```bash
   # From the repository root
   docker compose stop station-devices
   docker compose start station-devices
   ```

| Local endpoint                                              | Purpose                         |
| ----------------------------------------------------------- | ------------------------------- |
| [localhost:3001](http://localhost:3001)                     | API description                 |
| [localhost:3001/docs](http://localhost:3001/docs)           | Interactive API documentation   |
| [localhost:3001/docs/json](http://localhost:3001/docs/json) | OpenAPI document                |
| `ws://localhost:3001/events`                                | Live persisted telemetry events |
| [127.0.0.1:3002](http://127.0.0.1:3002)                     | MQTT simulation monitor         |
| `mqtt://localhost:1883`                                     | Local MQTT broker               |

Machine readings use `POST /telemetry` with an `X-API-Key` header. Dashboard interaction events use `POST /telemetry/events` and can be anonymous or associated with a user session. Authenticated users can store dashboard layouts and preferences. Use the generated API documentation for request schemas and authentication requirements.

Run the application frontend on port 3000. Port 3001 is reserved for the API;
running the frontend there prevents the backend from starting and breaks crew login.

```bash
cd frontend
bun install --frozen-lockfile
bun run dev --port 3000
```

Open [localhost:3000](http://localhost:3000). With the simulation stack running,
select a ARTEMIS-5 crew profile and sign in with PIN `123456`, unless `SEED_PIN` was
set during seeding. The frontend calls the API at `http://localhost:3001` by
default. Copy `frontend/.env.example` to `frontend/.env.local` to change it.
The step-by-step local guide (Docker connection, frontend settings, offline
mode and troubleshooting) is in [docs/local-setup.md](docs/local-setup.md).

The ML package forecasts the next 10 values from 60 consecutive measurements of a single metric. It compares Ridge regression with a temporal convolutional network and combines forecast errors with Isolation Forest scores for anomaly detection. Checked-in ONNX artifacts support local CPU inference without a remote API.

On NixOS, use the provided shell to run a prediction against a bundled fixture, evaluate the package, or retrain on CPU. These commands require Nix and access to a local nixpkgs channel; the shell provides Python and uv.

```bash
cd ml
nix-shell --run 'uv run --locked python predict.py --model artifacts/oxygen_pressure --input artifacts/oxygen_pressure/fixture.json'
nix-shell --run 'uv run --locked python -m unittest -v'
nix-shell --run 'uv run --locked python train.py --device cpu'
nix-shell --run 'uv run --locked python report.py'
```

Training replaces model artifacts after validation. CUDA training is available with `--device cuda` and a compatible NVIDIA driver. See the [ML README](ml/README.md) for calibration, evaluation, stream handling, and GPU requirements. The generated [evaluation report](ml/artifacts/report.html) is also included in the repository. Results describe synthetic data, not validated spacecraft behavior or an approved operational alert policy.

For development checks, run these commands from their respective directories.

```bash
# backend/
bun run check
bun test

# simulation/
bun test

# frontend/
bun run lint
bun run build
```

Use `bun test` directly in the backend; its `test` package script is a placeholder. The ML test command is shown above.

Stop the API and monitor with Ctrl+C. From the repository root, stop the containers with:

```bash
docker compose --profile simulation down
```

This preserves the named data volumes for the next run. The demo uses local development credentials and an anonymous MQTT broker bound to loopback. Telemetry delivery is at least once, so retries can produce duplicate readings. See the [simulation guide](simulation/README.md) for delivery limits, configuration overrides, and monitor behavior, and the [backend guide](backend/README.md) for API development notes.
