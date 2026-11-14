# External services

The root `docker-compose.yml` provides the infrastructure planned for
production-style telemetry ingestion:

| Service | Purpose | Local address |
| --- | --- | --- |
| TimescaleDB | Relational data and time-series telemetry | `localhost:5432` |
| Redis | Cache, latest values, and lightweight WebSocket fan-out | `localhost:6379` |
| NATS JetStream | Durable telemetry event transport | `localhost:4222` |
| LocalStack S3 | S3-compatible raw telemetry and export storage | `localhost:4566` |

Start the stack with:

```bash
cp .env.example .env
docker compose up -d
docker compose ps
```

The backend uses these services for PostgreSQL storage, event transport,
latest-value caching, and raw telemetry object storage. Run migrations after the
database is healthy:

```bash
cd backend
bun run db:migrate
```

Stop the stack without deleting data:

```bash
docker compose down
```

Remove service data as well:

```bash
docker compose down -v
```
