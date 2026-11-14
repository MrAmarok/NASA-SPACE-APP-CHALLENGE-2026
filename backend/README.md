# NASA Hackathon API

Run `bun run simulation:start` from the repository root to start the API with
the MQTT simulator and its infrastructure. Database migrations and ingestion
key setup run automatically. Use `docker compose logs -f mqtt-bridge backend`
to follow delivery, and `bun run simulation:stop` to stop the stack.

## Development

```bash
bun install
bun run db:migrate
bun run db:seed   # LUNA-7 demo crew AX-01…AX-06, PIN 123456 (idempotent)
bun run dev
```

`bun run db:seed` loads the root `.env`, applies pending migrations and seeds
all six crew profiles. Every profile has seven days of vital-sign history,
five calendar months of sleep nights and three demo forecast nights, questionnaire answers, hydration,
exercise sessions, recovery readings, body mass and 42 cumulative radiation
readings. Medical histories include five exams with lab results, notes and
demo PDFs. The seed also supplies mission metadata, four habitat modules,
device states, alerts, reminders, requests, goals, preferences and dashboard
layouts. Deliberately missing readings and weak/offline sensors remain part
of the demo. Rerunning replaces seed-owned data and keeps API-created entries
and saved preferences.

Sleep backfill includes daily duration and quality for each astronaut. Environment
history covers the same five months at 15-minute intervals for each module and
metric. Environment readings belong to the mission and have no user owner, so
all crew members share them. The recent 14-night sleep scenario and environment
faults are preserved. Older values are deterministic synthetic demo data; this
history extends before the existing 42-day mission start. Other personal metrics
keep their original history lengths. The stored sleep forecasts are still demo
values, not predictions trained on this longer history.

The backend expects PostgreSQL/TimescaleDB, Redis, NATS, and S3-compatible
object storage from the
repository root Docker Compose stack. Copy `.env.example` to `.env` before
starting the services and export those values when running the backend.

API documentation is available at [http://localhost:3001/docs](http://localhost:3001/docs).
The raw OpenAPI document is available at
[http://localhost:3001/docs/json](http://localhost:3001/docs/json).

The API defines two user policies:

- **Authenticated users** use a session token returned by `POST /auth/register`.
- **Unauthenticated users** can send telemetry with a stable client-generated `anonymousId`.

Machine telemetry is sent to `POST /telemetry` with an `X-API-Key` header.
Dashboard interaction events are sent to `POST /telemetry/events`; these can be
anonymous or authenticated and use the `anonymousId` to link activity after sign-in.

Authenticated dashboard routes:

- `GET/PATCH /preferences`
- `GET/POST /dashboards`
- `PUT /dashboards/:id`

Connect to `ws://localhost:3001/events` for live telemetry events. Historical
telemetry remains available from the database, while new events are broadcast
to connected clients after persistence.

```bash
curl -X POST http://localhost:3001/telemetry \
  -H 'content-type: application/json' \
  -d '{"anonymousId":"visitor-123","name":"page_view","properties":{"path":"/"}}'
```
