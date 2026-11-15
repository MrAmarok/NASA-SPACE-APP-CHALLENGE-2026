# Production build of the OrVitals web app (Next.js), used by compose.demo.yml.
# Needs the backend as a second build context (PDF renderer shared with lib/pdf-export.ts):
#   docker build --build-context backend=backend frontend
FROM oven/bun:1.4.2-slim AS bun

FROM node:22-bookworm-slim AS deps
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app/frontend
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM deps AS build
# lib/pdf-export.ts renders PDFs with the backend's renderer; its pdf-lib import resolves
# to the app's own copy.
COPY --from=backend src/pdf /app/backend/src/pdf
RUN mkdir -p /app/backend/node_modules \
 && ln -s ../../frontend/node_modules/pdf-lib /app/backend/node_modules/pdf-lib
COPY . .
# Inlined in the browser bundle. A path resolves against the page's origin, so the
# gateway that serves the app also carries the mission server's WebSocket.
ARG NEXT_PUBLIC_ASTRA_WS_URL=/events
ENV NEXT_PUBLIC_ASTRA_WS_URL=$NEXT_PUBLIC_ASTRA_WS_URL \
    NEXT_TELEMETRY_DISABLED=1
RUN bun run build

FROM node:22-bookworm-slim
WORKDIR /app/frontend
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app/frontend/package.json /app/frontend/next.config.ts ./
COPY --from=build --chown=node:node /app/frontend/node_modules ./node_modules
COPY --from=build --chown=node:node /app/frontend/public ./public
COPY --from=build --chown=node:node /app/frontend/.next ./.next
USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
