# syntax=docker/dockerfile:1

# ─────────────────────────────────────────────────────────────
# saasideas.space — Astro 7 in standalone Node mode.
# Built and run by Coolify (Traefik handles TLS in front).
# ─────────────────────────────────────────────────────────────

FROM node:24-slim AS base
# Pinned explicitly instead of relying on corepack shims.
RUN npm install -g pnpm@12.21.0
WORKDIR /app

# ── dependencies ────────────────────────────────────────────
FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# ── build ───────────────────────────────────────────────────
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Declared so Coolify's "Build Variables" reach the content loader.
# When USE_DIRECTUS=true the build fetches content over HTTPS from the CMS,
# so the build container never needs Docker-internal networking.
ARG USE_DIRECTUS=false
ARG DIRECTUS_URL=
ARG DIRECTUS_TOKEN=

ENV USE_DIRECTUS=$USE_DIRECTUS \
    DIRECTUS_URL=$DIRECTUS_URL \
    DIRECTUS_TOKEN=$DIRECTUS_TOKEN \
    NODE_ENV=production

RUN pnpm build

# ── runtime ─────────────────────────────────────────────────
FROM base AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4321

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./package.json

EXPOSE 4321

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4321/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/server/entry.mjs"]
