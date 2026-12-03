# Bare-metal deployment (fallback)

These files run the site **directly on the host**, without Coolify:

| File | Purpose |
| --- | --- |
| `Caddyfile` | Reverse proxy + TLS + static/Node split |
| `saasideas.service` | systemd unit for the Astro Node server |
| `saasideas-hook.service` | systemd unit for the deploy webhook |
| `build.sh` | Atomic release deploy with `flock` debounce |
| `webhook.mjs` | Signed deploy trigger, called by a Directus Flow |

**This is not the active deployment.** The server runs Coolify, whose Traefik
proxy already owns ports 80/443 — starting Caddy here would fail and would
break every other application on the box.

See [`docs/DEPLOY-BARE-METAL-RO.md`](../../docs/DEPLOY-BARE-METAL-RO.md) for the
full runbook, and use it only if Coolify is removed from the server one day.

To reactivate this path you would need to:

1. Stop the `coolify-proxy` container (frees 80/443, breaks every other app)
2. Create a `deploy` user and `/srv/saasideas/{app,releases}`
3. Install Caddy on the host
4. Follow `DEPLOY-BARE-METAL-RO.md` from Faza 2
