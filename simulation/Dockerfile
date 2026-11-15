# Simulated station fleet, MQTT → API bridge and live monitor (compose.demo.yml).
FROM oven/bun:1.4.2-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY tsconfig.json ./
COPY src ./src
COPY monitor ./monitor
USER bun
CMD ["bun", "run", "src/fleet.ts"]
