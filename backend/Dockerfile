# Production image of the mission server (Bun + Elysia), used by compose.demo.yml.
# The same image runs the one-shot demo setup: migrations, ingestion key, ARTEMIS-5 seed.
FROM oven/bun:1.4.2-slim AS deps
WORKDIR /app/backend
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM oven/bun:1.4.2-slim
WORKDIR /app/backend
ENV NODE_ENV=production
COPY --from=deps /app/backend/node_modules ./node_modules
COPY package.json bun.lock tsconfig.json migrate.ts ./
COPY drizzle-pg ./drizzle-pg
COPY src ./src
# Shared with the MQTT bridge through a volume: the setup writes the ingestion key here.
RUN mkdir -p /var/lib/orvitals && chown bun:bun /var/lib/orvitals
USER bun
EXPOSE 3001
CMD ["bun", "run", "src/index.ts"]
