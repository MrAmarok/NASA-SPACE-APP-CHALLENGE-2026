# NASA Hackathon API

Run `bun run simulation:start` from the repository root to start the API with
the MQTT simulator and its infrastructure. Database migrations and ingestion
key setup run automatically. Use `docker compose logs -f mqtt-bridge backend`
to follow delivery, and `bun run simulation:stop` to stop the stack.

## Development

```bash
bun install
bun run db:migrate
bun run db:seed   # ARTEMIS-5 demo crew AX-01…AX-05, PIN 123456 (idempotent)
bun run dev
```

`bun run db:seed` loads the root `.env`, applies pending migrations and seeds
the five crew profiles of mission ARTEMIS-5 (mission day 120 at the seed time):
Elena Vasquez (AX-01, Commander), Kenji Mori (AX-02, Pilot), Amara Okafor
(AX-03, Medical officer), Lukas Brandt (AX-04, Systems engineer) and Sofia
Lindqvist (AX-05, Mission specialist). It runs in about 10 s.

Every profile has 4 months of history generated from its own story
(`src/seed/story.ts`): heart rate (hourly aggregates, raw readings every minute
over the last 26 h), SpO₂ and breathing rate (3-hour aggregates, then raw),
blood pressure, body temperature, sleep and sleep quality every night, daily
questionnaires, drinks, weigh-ins, exercise sessions with recovery and
exertion, the personal dose rate and cumulative dose, 30-day personal
references and the sleep forecast. Medical histories hold preflight exams,
monthly blood panels with lab results, follow-up observations and notes by the
medical officer, and demo PDFs. The seed also supplies mission metadata, four
habitat modules (hourly aggregates, raw readings every 5 min over the last
26 h), device states, alerts, reminders, requests, goals, preferences and a
dashboard per astronaut. Deliberately missing readings and weak/offline sensors
remain part of the demo. The latest readings and doses equal the live
simulation baselines. Rerunning replaces seed-owned data and keeps API-created
entries and saved preferences; `SEED_RESET=1` replaces everything of the crew.

The stories: Elena carries a heavy workload, with stress up during the EVA
preparation of month 2 and short nights over the last 5 ("Sleep to watch");
Kenji had a 4-day viral illness in month 3, now resolved ("All good"); Amara is
steady but her SpO₂ dropped to 91 % today ("SpO₂ to recheck"); Lukas misses
exercise sessions and loses body mass slowly; Sofia trains a lot and often
drinks less than her 2.5 L goal ("Hydration to watch"). Values are
deterministic synthetic demo data. The sleep forecast endpoint trains on up to
160 daily observations for the current user and ignores the fixed demo forecast
events. It selects a 7-night mean, 28-night mean or direct Ridge autoregression
for each requested horizon using chronological validation. The following block
calibrates nominal 90% error intervals, and the final block measures held-out
error and coverage. These intervals have no guaranteed coverage on dependent
synthetic data. Fewer than 100 consecutive nights use the existing 14-observation
linear fallback. Forecasts remain experimental.

Run `bun run ml:train-sleep` from `backend` to reproduce training on all five
4-month seed histories. It writes the selected models, candidate validation
errors, held-out errors, coverage and next three nights to
`ml/artifacts/sleep_duration/evaluation.json`. The API fits the same models on
database observations at request time, so new valid nights enter training
without reseeding. The report evaluates synthetic seed data only.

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
