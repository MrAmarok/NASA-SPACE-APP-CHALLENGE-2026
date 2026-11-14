# Mission Monitoring API

The backend runs on `http://localhost:3000` during development.

Interactive documentation is available at:

- Scalar UI: `http://localhost:3000/docs`
- OpenAPI JSON: `http://localhost:3000/docs/json`

## Authentication

Register a user and keep the returned session token:

```bash
curl -X POST http://localhost:3000/auth/register \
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
curl http://localhost:3000/me \
  -H "authorization: Bearer $TOKEN"
```

Existing users can obtain a new session token with:

```bash
curl -X POST http://localhost:3000/auth/login \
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
curl http://localhost:3000/preferences \
  -H "authorization: Bearer $TOKEN"
```

Update display and dashboard preferences:

```bash
curl -X PATCH http://localhost:3000/preferences \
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
curl http://localhost:3000/dashboards \
  -H "authorization: Bearer $TOKEN"
```

Create a dashboard with a modular graph widget:

```bash
curl -X POST http://localhost:3000/dashboards \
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
curl -X PUT http://localhost:3000/dashboards/DASHBOARD_ID \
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
Run the seed command to create development data and print a demo ingestion key:

```bash
cd backend
bun run db:seed
```

Unauthenticated clients can submit telemetry using a stable,
client-generated `anonymousId` and a valid ingestion API key:

```bash
curl -X POST http://localhost:3000/telemetry \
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
curl -X POST http://localhost:3000/telemetry/events \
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
ws://localhost:3000/events
```

The server first sends:

```json
{"type":"ready"}
```

After telemetry is persisted, connected clients receive:

```json
{
  "type": "telemetry",
  "policy": "unauthenticated",
  "telemetry": {
    "id": "event-id",
    "anonymousId": "browser-visitor-123",
    "name": "metric",
    "missionId": "apollo-1",
    "metric": "oxygen_pressure",
    "value": "91.4",
    "unit": "kPa"
  }
}
```

Use REST requests for historical data and WebSocket events for live dashboard
updates.

## Health observations

Health observations are stored separately from generic application telemetry.
They require either a Bearer session belonging to the astronaut or an API key
owned by that astronaut. Each observation must include a client-generated
`idempotencyKey`; retries with the same key are ignored by the worker.

```bash
curl -X POST http://localhost:3000/health-observations \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $TOKEN" \
  -d '{
    "missionId": "apollo-1",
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

The server returns explicit empty collections or `501` responses for domains
whose persistence model is not yet available, such as medical records,
reminders, alerts, and exercise sessions.
