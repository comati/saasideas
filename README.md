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
Internet ──► Cloudflare (CDN, WAF, TLS)
                │
                ▼
             Caddy ──► static files  /srv/saasideas/current/dist/client
                │
                └───► Node :4321     dist/server/entry.mjs  (dynamic routes only)

             Directus :8055 ──► Postgres        (Docker, admin + API + /mcp)
```

Static pages are served from disk. Only `/api/*`, `/premium/*` and `/dashboard/*`
hit Node — which is where the paywall will live.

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
deploy/                      # Caddyfile, systemd units, build.sh, webhook
docs/DEPLOY-RO.md            # step-by-step Hetzner runbook (Romanian)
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

See **[docs/DEPLOY-RO.md](docs/DEPLOY-RO.md)** — complete runbook from a blank
Hetzner VPS to a live site with Directus, TLS, and auto-deploy on publish.
