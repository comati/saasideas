# Deploy pe Coolify — runbook

Serverul are deja **Coolify** instalat, iar `coolify-proxy` (Traefik v3.7) ține
porturile 80 și 443. Deci **nu instalăm Caddy, nu folosim systemd, nu avem nevoie
de GitHub Actions**. Coolify face TLS, deploy și auto-deploy.

> Rulează **nimic** din [`DEPLOY-BARE-METAL-RO.md`](DEPLOY-BARE-METAL-RO.md).
> Ăla e planul de rezervă, dacă vreodată scoți Coolify de pe server.

---

## Arhitectura

```
Internet ──► Cloudflare (DNS)
                │
                ▼
          coolify-proxy / Traefik  :80 :443   ← deja rulează
                │
      ┌─────────┴──────────┐
      ▼                    ▼
 saasideas.space      cms.saasideas.space
 (Astro, :4321)       (Directus, :8055)
                            │
                       PostgreSQL + Redis
```

Două resurse Coolify, fiecare cu domeniul ei, certificate Let's Encrypt automat.

---

## Faza 0 — Ce ai deja (nu atinge)

| Componentă | Stare |
| --- | --- |
| Ubuntu 24.04, 8 GB RAM, 36 GB liberi | ✅ |
| Coolify + Traefik (`coolify-proxy`) | ✅ ocupă 80/443 |
| Docker, Node 24, pnpm, git | ✅ instalate |
| Caddy pe host | inactiv — **rămâne așa** |
| Tailscale | activ |

**Nu porni Caddy-ul de pe host.** Ar crăpa cu `address already in use` și ar
concura cu Traefik.

---

## Faza 1 — DNS în Cloudflare (5 min)

Cloudflare → **DNS → Records**, trei înregistrări `A` către `157.90.123.127`:

| Name | Type | Content | Proxy |
| --- | --- | --- | --- |
| `@` | A | `157.90.123.127` | **DNS only** (gri) |
| `www` | A | `157.90.123.127` | **DNS only** (gri) |
| `cms` | A | `157.90.123.127` | **DNS only** (gri) |

> Gri la început: Traefik cere certificate prin HTTP-01, iar Cloudflare proxied
> poate interfera. După ce certificatele sunt emise, poți trece `@` și `www` pe
> portocaliu + **SSL/TLS → Full (strict)**.

Verifică propagarea:

```bash
dig +short A saasideas.space @1.1.1.1
dig +short A cms.saasideas.space @1.1.1.1
```

---

## Faza 2 — Directus (15 min)

Directus **înainte** de Astro, pentru că build-ul site-ului citește conținut din el.

### 2.1 Creează serviciul

În Coolify:

1. **Projects → + Add** → nume `saasideas`
2. În proiect: **+ New Resource → Service**
3. Caută **`directus`**
4. Alege **Directus with PostgreSQL** (nu varianta SQLite)
5. **Continue / Deploy**

### 2.2 Setează credențialele ÎNAINTE de primul deploy

După creare, deschide serviciul → tab **Environment Variables** și verifică:

| Variabilă | Valoare |
| --- | --- |
| `SERVICE_FQDN_DIRECTUS_8055` | `cms.saasideas.space` |
| `ADMIN_EMAIL` | emailul tău |
| `ADMIN_PASSWORD` | o parolă lungă, pe care o ții |
| `PUBLIC_URL` | `https://cms.saasideas.space` |

> Dacă `ADMIN_PASSWORD` e generat automat de Coolify (`$SERVICE_PASSWORD_...`),
> **înlocuiește-l cu o valoare cunoscută** înainte de primul deploy. Altfel ajungi
> să-l cauți prin containere.

Salvează, apoi **Deploy**.

### 2.3 Verifică

```bash
curl -I https://cms.saasideas.space/server/health
# așteptat: HTTP/2 200
```

Deschide `https://cms.saasideas.space` și loghează-te cu `ADMIN_EMAIL` /
`ADMIN_PASSWORD`.

---

## Faza 3 — Modelul de date (10 min)

Urmează [`directus/SCHEMA.md`](../directus/SCHEMA.md):

1. Colecțiile `verticals` și `ideas` cu câmpurile exacte (respectă camelCase)
2. Policy `Build` (read-only) + user + token → ăsta e `DIRECTUS_TOKEN`
3. Policy `MCP Editor` cu validarea `status == draft` + user + token
4. **Settings → AI → Model Context Protocol** → enable, **Allow Deletes off**

Notează tokenul read-only — îl folosești la Faza 5.

---

## Faza 4 — Aplicația Astro (15 min)

### 4.1 Conectează GitHub la Coolify

Repo-ul e privat, deci Coolify are nevoie de acces.

**Settings → Sources → + Add → GitHub App** → urmează pașii (instalează app-ul
pe contul `comati`, dă-i acces doar la repo-ul `saasideas`).

> Alternativă: **Deploy Key** în loc de GitHub App, dar atunci nu ai auto-deploy
> nativ pe push.

### 4.2 Creează aplicația

**+ New Resource → Application → Private Repository (with GitHub App)**:

| Câmp | Valoare |
| --- | --- |
| Repository | `comati/saasideas` |
| Branch | `main` |
| Build Pack | **Dockerfile** |
| Dockerfile location | `/Dockerfile` |
| Base Directory | `/` |
| Ports Exposes | `4321` |

### 4.3 Domeniul

Tab **General → Domains**:

```
https://saasideas.space
```

(opțional, în același câmp: `https://www.saasideas.space` — Coolify face
redirect de la www la non-www dacă le pui pe amândouă)

---

## Faza 5 — Variabilele de build (5 min)

Tab **Environment Variables**. Adaugă exact astea și bifează
**„Build Variable"** la fiecare — altfel nu ajung în `docker build`:

| Key | Value | Build Variable |
| --- | --- | --- |
| `USE_DIRECTUS` | `false` | ✅ |
| `DIRECTUS_URL` | `https://cms.saasideas.space` | ✅ |
| `DIRECTUS_TOKEN` | tokenul read-only de la Faza 3 | ✅ |

> **Începe cu `USE_DIRECTUS=false`.** Site-ul pornește din fișierele MDX din repo,
> deci ai ceva live în 2 minute, fără să depindă de Directus. Treci pe `true`
> abia după ce ai conținut în CMS (Faza 7).

---

## Faza 6 — Primul deploy (5 min)

Apasă **Deploy**. Prima dată durează 2–4 minute (fără cache).

Verifică în log-uri:

```
✓ Completed in 1.7s.
[build] Complete!
```

Apoi:

```bash
curl -I https://saasideas.space
# HTTP/2 200
```

Și în browser: home, `/ideas/`, `/verticals/`, `/methodology/`.

> Dacă vezi `404` de la Traefik, domeniul nu e salvat sau deploy-ul nu s-a
> terminat. Verifică tab **General → Domains** și starea din **Deployments**.

---

## Faza 7 — Treci pe Directus

1. Populează Directus (manual din admin, sau prin `pnpm seed`)
2. În Coolify: schimbă `USE_DIRECTUS` în `true`
3. **Deploy** (forced rebuild, ca să nu ia cache la build)

Build-ul va lua acum conținutul din `https://cms.saasideas.space`.

> **De ce prin HTTPS public și nu prin rețeaua Docker:** build-ul rulează într-un
> container efemer, care nu e atașat la rețeaua serviciului Directus. URL-ul
> public funcționează întotdeauna. Costul e neglijabil la câteva sute de pagini.

### Seed din local

```bash
DIRECTUS_URL=https://cms.saasideas.space \
DIRECTUS_TOKEN=<token admin> \
pnpm seed
```

---

## Faza 8 — Auto-deploy

### 8.1 La push pe GitHub

Deja funcționează dacă ai folosit GitHub App la 4.1: fiecare push pe `main`
declanșează deploy. Verifică **General → Autodeploy** să fie activ.

### 8.2 La publicare în Directus

Ca o idee publicată în CMS să ajungă pe site, Directus trebuie să declanșeze
un deploy Coolify.

**Pas 1 — token Coolify:** Keys & Tokens → **API tokens** → Create.
Nume `directus-trigger`, permisiune **deploy**. Copiază tokenul.

**Pas 2 — UUID-ul aplicației:** deschide aplicația Astro în Coolify; UUID-ul
apare în URL (`/project/.../application/<UUID>`) sau în tab **General**.

**Pas 3 — Flow în Directus:**

Settings → Flows → Create Flow:

- Trigger: **Event Hook**, `items.create` + `items.update`, collection `ideas`
- Operation: **Webhook**
  - Method: `POST`
  - URL: `https://<COOLIFY_URL>/api/v1/deploy?uuid=<APP_UUID>`
  - Headers: `Authorization: Bearer <TOKEN_COOLIFY>`
  - Body: `{}`

**Pas 4 — test:** schimbă titlul unei idei → în ~2 minute apare pe site.

---

## Faza 9 — Checklist

- [ ] `https://saasideas.space` → 200, certificat valid
- [ ] `https://cms.saasideas.space` → admin funcțional
- [ ] `https://saasideas.space/sitemap-index.xml` listează paginile
- [ ] Push pe `main` → deploy automat în Coolify
- [ ] Publicare în Directus → deploy automat în ~2 min
- [ ] `coolify-proxy` rămâne singurul pe 80/443 (`sudo ss -tlnp | grep ':80 '`)
- [ ] Caddy pe host rămâne **inactiv**
- [ ] `USE_DIRECTUS=true` după ce CMS-ul are conținut

---

## Faza 10 — Ce urmează

1. **Newsletter** — Buttondown, înlocuiește `saasideas` în `src/pages/newsletter.astro`
2. **Search Console** — verifică domeniul, trimite sitemap-ul
3. **Analytics** — Umami/Plausible ca serviciu în Coolify (ai deja Postgres)
4. **Paywall** — Lemon Squeezy + rută `/premium/ideas/[slug]` cu `prerender = false`
5. **Backup** — Coolify → Databases → Postgres → **Backups** (S3 sau local)

---

## Anexa A — Dacă vrei să nu folosești Coolify

Fișierele pentru varianta clasică sunt în [`deploy/bare-metal/`](../deploy/bare-metal/).
Dar ar trebui să oprești `coolify-proxy` ca să eliberezi 80/443, ceea ce ar rupe
toate celelalte aplicații de pe server. **Nu recomand.**

## Anexa B — De ce nu `git pull` pe server

Coolify construiește imaginea din repo, nu clonează în `/srv`. Nu există
`/srv/saasideas`, nu există `build.sh`, nu există `systemctl restart`.
Tot ciclul e: push → build imagine → container nou → Traefik comută → container
vechi oprit. Rollback = buton în Coolify.
