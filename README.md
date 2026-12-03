# saasideas.space

A database of documented SaaS ideas — each one scored on pain, willingness to pay
and competition, backed by verbatim evidence and competitor pricing.

Built with **Astro 7** (static-first) and **Directus 11** (admin + API + MCP),
designed to run on a single Hetzner VPS for ~€7/month.

---

## Quick start (local)

```bash
pnpm install
pnpm dev          # → http://localhost:4321
```

That's it. Content comes from local MDX files by default; no database needed.

```bash
pnpm build        # static site → dist/client
pnpm check        # type check
pnpm og           # regenerate public/og.png
```

---

## Two content sources, one codebase

The content layer is swappable and the application never knows the difference.

| `USE_DIRECTUS` | Source | Use it for |
| --- | --- | --- |
| `false` (default) | `src/content/**/*.mdx` | Local dev, git-backed content, fast iteration |
| `true` | Directus at `DIRECTUS_URL` | Admin UI, MCP/AI, multi-user, thousands of pages |

Both paths share **the same zod schema** in [`src/content.config.ts`](src/content.config.ts),
so validation, types and page templates are identical. Switching is one env var.

```bash
# .env
USE_DIRECTUS=true
DIRECTUS_URL=http://localhost:8055
DIRECTUS_TOKEN=<read-only static token>
```

---

## Architecture

```
Internet ──► Cloudflare (DNS)
                │
                ▼
          coolify-proxy / Traefik  :80 :443
                │
      ┌─────────┴──────────┐
      ▼                    ▼
 saasideas.space      cms.saasideas.space
 Astro container      Directus container
      :4321                :8055 ──► PostgreSQL + Redis
```

Two Coolify resources, one domain each, automatic Let's Encrypt certificates.
The Astro container runs Node in standalone mode, so the paywalled routes can
be added later without changing the deployment.

The Docker image is built with `USE_DIRECTUS` / `DIRECTUS_URL` / `DIRECTUS_TOKEN`
as build arguments, so content is fetched from the CMS **at build time** over
HTTPS — the build container never needs Docker-internal networking.

---

## Project layout

```
src/
├── content.config.ts        # zod schemas + loader switch (the contract)
├── content/
│   ├── ideas/*.mdx          # one file = one idea dossier
│   └── verticals/*.md       # one file = one industry hub
├── lib/
│   ├── ideas.ts             # Idea Score, formatting, sorting
│   └── site.ts              # site config: name, nav, description
├── components/              # IdeaCard, ScoreBadge, ScoreBars, Evidence, Competitors
├── layouts/Base.astro
└── pages/                   # index, ideas/, verticals/, methodology, premium, rss

directus/SCHEMA.md           # exact data model + roles + MCP guardrails
Dockerfile                   # multi-stage build used by Coolify
deploy/bare-metal/           # fallback: Caddyfile, systemd, build.sh, webhook
docs/DEPLOY-COOLIFY-RO.md    # step-by-step runbook (Romanian)
```

---

## The Idea Score

A single 0–100 number so unrelated ideas can be compared:

```
score = (pain×0.30 + wtp×0.25 + frequency×0.15
         + (6−competition)×0.20 + timing×0.10) ÷ 5 × 100
```

Implementation: [`src/lib/ideas.ts`](src/lib/ideas.ts). Rubric: `/methodology`.

---

## Editorial guardrail

Every idea requires **at least one piece of evidence** — enforced by the schema,
so the build fails without it. In Directus, the AI agent's role has an item
validation rule (`status == draft`) meaning **it physically cannot publish**.
See [`directus/SCHEMA.md`](directus/SCHEMA.md).

---

## Deployment

The server runs **Coolify** (Traefik owns ports 80/443), so the site is deployed
as two Coolify resources: an Astro application and a Directus service.

→ **[docs/DEPLOY-COOLIFY-RO.md](docs/DEPLOY-COOLIFY-RO.md)** — step-by-step runbook.

`deploy/bare-metal/` holds a self-hosted fallback (Caddy + systemd + webhook) for
the case where Coolify is removed from the server. Do not use it alongside Coolify.
