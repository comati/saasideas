# Deploy pe Hetzner — varianta bare-metal (de rezervă)

> ## 🛑 Nu folosi documentul ăsta
>
> Serverul are **Coolify** instalat, iar `coolify-proxy` (Traefik) ocupă deja
> porturile 80 și 443. Pașii de mai jos presupun un server gol și intră în
> conflict cu Coolify.
>
> **Mergi la [`DEPLOY-COOLIFY-RO.md`](DEPLOY-COOLIFY-RO.md).**
>
> Acest document rămâne util doar dacă, într-o zi, scoți Coolify de pe server
> și vrei să rulezi site-ul direct pe host.

De la un server gol la site live cu Directus, TLS și auto-deploy la publicare.
Timp estimat: **60–90 minute**, din care 10 sunt așteptare.

> ## ⚠️ Important: serverul rulează deja DeepSeek Harness
>
> Site-ul se instalează pe **aceeași mașină** care găzduiește DSH. Asta e perfect
> normal și nu intră în conflict, cu trei condiții:
>
> 1. **Nu opri și nu reconfigura nimic legat de DSH.** Portul GUI-ului DSH
>    (`127.0.0.1:3079`) rămâne legat pe localhost și nu e atins de Caddy.
> 2. **Verifică porturile 80 și 443** înainte de a porni Caddy:
>    `sudo ss -tlnp | grep -E ':80 |:443 '` — trebuie să iasă gol.
> 3. **Memoria**: build-ul Astro consumă 1,5–2 GB peak. Pe 8 GB e confortabil,
>    dar nu rula build-ul în timp ce faci altceva greu pe server.
>
> Comenzile de mai jos se rulează pe **host**, prin SSH, nu în containerul DSH.

Verifică sistemul de operare înainte de a începe — comenzile merg pe
**Debian 12** și **Ubuntu 22.04/24.04**:

```bash
cat /etc/os-release | head -2
```

Comenzile se rulează ca `deploy` (sau `root`, dacă încă n-ai creat userul),
cu `sudo` acolo unde e nevoie.

---

## Faza 0 — Ce cumperi

| Resursă | Recomandare | Cost |
| --- | --- | --- |
| VPS | **CX32** (4 vCPU, 8 GB RAM, 80 GB) | ~€7.5/lună |
| Domeniu | deja ai | — |
| Cloudflare | plan Free | €0 |

> **De ce CX32 și nu CX22:** un build Astro cu imagini consumă 1,5–2 GB peak,
> iar Directus + Postgres îți mai iau ~600 MB. Pe 4 GB ajungi la limită exact
> când faci deploy. Dacă ai deja CX22, adaugă 2 GB de swap (vezi Anexa A) și
> merge, dar mai lent.

---

## Faza 1 — Repo-ul local

```bash
cd /root/saasideas
git init -b main
git add .
git commit -m "feat: initial saasideas.space scaffold"
```

Creează repo-ul pe GitHub (poate fi **privat**), apoi:

```bash
git remote add origin git@github.com:<user>/saasideas.git
git push -u origin main
```

Verifică înainte de push că `.env` **nu** e în commit:

```bash
git status --short | grep -c "\.env$"   # trebuie să afișeze 0
```

---

## Faza 2 — Serverul: acces și securizare

### 2.1 Prima conectare

Hetzner îți dă un IP și îți cere o cheie SSH la creare. Conectează-te ca `root`:

```bash
ssh root@<IP_SERVER>
```

### 2.2 Utilizator de lucru

```bash
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy/
```

### 2.3 SSH doar cu cheie

```bash
sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
systemctl restart ssh
```

Deschide un **al doilea terminal** și verifică `ssh deploy@<IP_SERVER>` înainte
să închizi sesiunea de root.

### 2.4 Firewall

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable
sudo ufw status
```

> Portul `8055` (Directus) și `9999` (webhook) **nu** se deschid niciodată.
> Sunt accesibile doar local și din rețeaua Docker.

### 2.5 Update-uri automate de securitate

```bash
sudo apt-get update && sudo apt-get -y upgrade
sudo apt-get install -y unattended-upgrades fail2ban
sudo dpkg-reconfigure -plow unattended-upgrades
```

---

## Faza 3 — Pachete

### 3.1 Node 24 + pnpm

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs
sudo corepack enable
sudo corepack prepare pnpm@latest --activate
node -v && pnpm -v
```

> Ai nevoie de Node ≥ 22.23.4 pentru Astro 7.

### 3.2 Docker

Debian 12 **nu** are `docker-compose-v2` în repo-urile implicite, așa că folosim
scriptul oficial (funcționează identic pe Debian și Ubuntu):

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo systemctl enable --now docker
sudo usermod -aG docker deploy
newgrp docker
docker compose version
```

### 3.3 Caddy

```bash
sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
  | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
  | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt-get update && sudo apt-get install -y caddy
```

### 3.4 Structura de directoare

```bash
sudo mkdir -p /srv/saasideas/{app,releases} /etc/saasideas
sudo chown -R deploy:www-data /srv/saasideas
sudo chmod -R g+rsX /srv/saasideas
sudo chmod g+s /srv/saasideas /srv/saasideas/releases
```

### 3.5 Clonează repo-ul

Pentru repo **privat**, fă întâi o cheie de deploy pe server:

```bash
ssh-keygen -t ed25519 -C "hetzner-saasideas" -f ~/.ssh/deploy_key -N ""
cat ~/.ssh/deploy_key.pub
```

Copiază output-ul în GitHub → repo → **Settings → Deploy keys → Add deploy key**
(bifează doar *read access*; scrierea nu e necesară).

```bash
cat >> ~/.ssh/config <<'EOF'
Host github.com
  IdentityFile ~/.ssh/deploy_key
  IdentitiesOnly yes
EOF
chmod 600 ~/.ssh/config

cd /srv/saasideas
git clone git@github.com:<user>/saasideas.git app
```

Pentru repo **public**, e suficient
`git clone https://github.com/<user>/saasideas.git app`.

### 3.6 Permisiune de restart pentru deploy

```bash
echo 'deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart saasideas' \
  | sudo tee /etc/sudoers.d/saasideas-deploy
sudo chmod 440 /etc/sudoers.d/saasideas-deploy
sudo visudo -c
```

---

## Faza 4 — DNS + Cloudflare

Domeniul e cumpărat de la Namecheap, iar nameserverele au fost deja schimbate
către Cloudflare — deci **toate înregistrările se adaugă în Cloudflare**, nu în
Namecheap. Verifică o dată că propagarea e completă:

```bash
dig +short NS saasideas.space @1.1.1.1
# așteptat: două nume care se termină în .ns.cloudflare.com
```

În Cloudflare, **DNS → Records**, adaugă trei înregistrări `A` către
`157.90.123.127`:

| Name | Type | Content | Proxy status |
| --- | --- | --- | --- |
| `@` | A | `157.90.123.127` | **DNS only** (gri) |
| `www` | A | `157.90.123.127` | **DNS only** (gri) |
| `cms` | A | `157.90.123.127` | **DNS only** (gri) |

> Lasă-le pe gri până când Caddy a obținut certificatele (Faza 5). Dacă le pui
> pe portocaliu din prima, validarea HTTP-01 poate eșua și rămâi fără TLS.

După ce TLS-ul funcționează, treci `@` și `www` pe **Proxied** (portocaliu), iar
în **SSL/TLS → Overview** setează modul **Full (strict)**.

Pentru `cms`, cel mai sigur e să rămână pe gri și să limitezi accesul altfel
(Cloudflare Access, sau basic auth din Caddyfile).

---

## Faza 5 — Caddy

```bash
sudo cp /srv/saasideas/app/deploy/Caddyfile /etc/caddy/Caddyfile
```

Editează emailul din prima linie (`admin@saasideas.space`) și eventual
decomentează blocul `basic_auth` pentru `cms`.

```bash
sudo mkdir -p /var/log/caddy
sudo chown caddy:caddy /var/log/caddy
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
sudo journalctl -u caddy -f
```

Așteaptă să vezi `certificate obtained successfully` pentru ambele domenii.

Abia acum poți trece DNS-ul pe portocaliu în Cloudflare.

---

## Faza 6 — Directus

### 6.1 Configurare

```bash
cd /srv/saasideas/app
cp .env.example .env
nano .env
```

Minim necesar pentru a porni:

```dotenv
DB_PASSWORD=<parolă lungă, random>
DIRECTUS_SECRET=<string random de 64 caractere>
ADMIN_EMAIL=tu@exemplu.com
ADMIN_PASSWORD=<parolă lungă, random>
PUBLIC_URL=https://cms.saasideas.space

USE_DIRECTUS=false
DIRECTUS_URL=http://localhost:8055
DIRECTUS_TOKEN=
DEPLOY_SECRET=<încă un string random>
```

Generează valorile cu `openssl rand -base64 32`.

> Până la Faza 6.5, `USE_DIRECTUS` rămâne `false`. Site-ul merge din MDX,
> deci poți publica chiar dacă Directus nu e gata.

### 6.2 Pornire

```bash
docker compose up -d
docker compose logs -f directus     # Ctrl+C când vezi "Server started"
docker compose ps
```

### 6.3 Admin

Deschide **https://cms.saasideas.space** și loghează-te cu `ADMIN_EMAIL` /
`ADMIN_PASSWORD`.

> Dacă DNS-ul e încă pe gri și Caddy nu are certificat, folosește un tunel:
> `ssh -L 8055:127.0.0.1:8055 deploy@<IP_SERVER>` și intră pe
> `http://localhost:8055`.

### 6.4 Modelul de date

Urmează **pas cu pas** [`directus/SCHEMA.md`](../directus/SCHEMA.md):

1. Creează colecțiile `verticals` și `ideas` cu câmpurile exacte
2. Creează policy-ul `Build` (read-only) + user + token → `DIRECTUS_TOKEN`
3. Creează policy-ul `MCP Editor` cu validarea `status == draft`
4. Activează MCP din **Settings → AI → Model Context Protocol**

> Nu sări peste validarea de la pasul 3. E gardul care împiedică agentul AI
> să publice ceva neverificat.

### 6.5 Migrează conținutul existent

```bash
cd /srv/saasideas/app
DIRECTUS_URL=http://localhost:8055 \
DIRECTUS_TOKEN=<token admin temporar> \
pnpm seed
```

Scriptul e idempotent: rulează-l de câte ori vrei, nu duplică nimic.

> Folosește un token **admin** doar pentru seed (are nevoie de scriere).
> Șterge-l din profilul de admin după ce ai terminat.

### 6.6 Comută site-ul pe Directus

```dotenv
USE_DIRECTUS=true
DIRECTUS_TOKEN=<tokenul read-only al userului Build>
```

---

## Faza 7 — Aplicația Astro

### 7.1 Prima rulare manuală

```bash
cd /srv/saasideas/app
pnpm install --frozen-lockfile
pnpm build
```

Verifică: `ls dist/client` trebuie să conțină `index.html`, `ideas/`, `verticals/`.

### 7.2 Scriptul de deploy

```bash
cd /srv/saasideas/app
chmod +x deploy/build.sh
```

Testează-l (creează primul release și symlink-ul `current`):

```bash
/srv/saasideas/app/deploy/build.sh
```

> Scriptul face `git reset --hard origin/main`, deci **orice modificare făcută
> direct pe server se pierde**. Lucrează local, fă push, apoi deploy.

### 7.3 Serviciul systemd

```bash
sudo cp deploy/saasideas.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now saasideas
sudo systemctl status saasideas
curl -I http://127.0.0.1:4321/
```

### 7.4 Verifică site-ul

```bash
curl -I https://saasideas.space/
```

Trebui să vezi `200 OK` și `cache-control: public, max-age=0, must-revalidate`.

---

## Faza 8 — Auto-deploy din GitHub (CI/CD)

Workflow-ul e deja în repo: `.github/workflows/deploy.yml`. Fiecare push pe `main`
declanșează un build **pe server**, nu pe GitHub.

### 8.1 Cheie SSH dedicată pentru GitHub Actions

Pe server, ca `deploy`:

```bash
ssh-keygen -t ed25519 -C "github-actions@saasideas" -f ~/.ssh/gh_deploy -N ""
cat ~/.ssh/gh_deploy.pub
```

Adaugă cheia publică în `authorized_keys` **cu comandă forțată** — cheia nu
poate deschide shell, poate doar să ruleze scriptul de deploy:

```bash
KEY=$(cat ~/.ssh/gh_deploy.pub)
printf 'command="/srv/saasideas/app/deploy/build.sh",no-agent-forwarding,no-port-forwarding,no-pty,no-user-rc %s\n' "$KEY" \
  >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
tail -1 ~/.ssh/authorized_keys
```

> Ăsta e cel mai important detaliu de securitate din tot setup-ul: chiar dacă
> cheia din GitHub ar leakui, atacatorul nu poate rula decât deploy-ul.

### 8.2 Secrete în GitHub

Repo → **Settings → Secrets and variables → Actions → New repository secret**.
Adaugă exact acestea patru:

| Secret | Valoare |
| --- | --- |
| `DEPLOY_HOST` | `157.90.123.127` — **IP-ul**, nu domeniul |
| `DEPLOY_USER` | `deploy` |
| `DEPLOY_SSH_KEY` | conținutul **integral** al `~/.ssh/gh_deploy` (cheia privată, cu liniile BEGIN/END) |
| `SITE_URL` | `https://saasideas.space` (opțional, activează smoke test-ul) |

Cheia privată o copiezi cu:

```bash
cat ~/.ssh/gh_deploy
```

> Folosește IP-ul, nu `saasideas.space`. Dacă mai târziu pui Cloudflare pe
> portocaliu, domeniul nu mai duce la portul 22.

### 8.3 Primul test

Repo → **Actions** → `Deploy to Hetzner` → **Run workflow**.

Așteptat: ~60 secunde, apoi `deploy done → /srv/saasideas/releases/...`.
Dacă `SITE_URL` e setat, ultimul pas verifică patru rute și pică dacă nu
răspund cu 200.

### 8.4 Ce se întâmplă de fapt

```
git push → GitHub Actions → ssh deploy@IP → (comandă forțată) build.sh
                                                    │
                       git fetch + reset --hard ────┤
                       pnpm install + pnpm build ───┤
                       symlink atomic ──────────────┤
                       systemctl restart saasideas ─┘
```

Comanda trimisă de workflow în pasul SSH este ignorată de server, pentru că
`authorized_keys` forțează `build.sh`. E comportamentul dorit, nu un bug.

---

## Faza 9 — Auto-deploy din Directus (la publicare)

### 8.1 Webhook-ul

```bash
sudo tee /etc/saasideas/hook.env > /dev/null <<EOF
DEPLOY_SECRET=$(grep '^DEPLOY_SECRET=' /srv/saasideas/app/.env | cut -d= -f2-)
HOST=0.0.0.0
PORT=9999
BUILD_SCRIPT=/srv/saasideas/app/deploy/build.sh
EOF
sudo chown root:deploy /etc/saasideas/hook.env
sudo chmod 640 /etc/saasideas/hook.env
```

> `HOST=0.0.0.0` e necesar pentru ca containerul Directus să ajungă la webhook
> prin `host.docker.internal`. Portul rămâne inaccesibil din internet — UFW
> blochează incoming, iar secretul e obligatoriu.

```bash
sudo cp deploy/saasideas-hook.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now saasideas-hook
curl http://127.0.0.1:9999/health
```

### 8.2 Flow-ul din Directus

**Settings → Flows → Create Flow**:

- Trigger: **Event Hook**, scope `items.create` + `items.update`, collection `ideas`
- Operation: **Webhook**
  - Method `POST`
  - URL `http://host.docker.internal:9999/deploy`
  - Header `x-deploy-secret` = valoarea din `.env`
  - Body `{}`

Testează: schimbă titlul unei idei în admin → în ~40 secunde site-ul e actualizat.

```bash
sudo journalctl -u saasideas-hook -f      # vezi cererile
sudo journalctl -u saasideas -f           # vezi restartul
```

---

## Faza 10 — Checklist final

**Server & coexistență cu DSH**
- [ ] `sudo ss -tlnp | grep -E ':80 |:443 '` arată doar Caddy
- [ ] GUI-ul DSH răspunde în continuare pe `127.0.0.1:3079`
- [ ] `systemctl status saasideas` → `active (running)`
- [ ] `free -h` arată > 1 GB disponibil după un build

**Site**
- [ ] `https://saasideas.space` răspunde 200, cu certificat valid
- [ ] `https://www.saasideas.space` redirectează sau servește la fel
- [ ] `https://saasideas.space/sitemap-index.xml` listează toate paginile
- [ ] `https://saasideas.space/rss.xml` e valid
- [ ] `https://cms.saasideas.space/admin` e accesibil (și protejat)

**Automatizare**
- [ ] `git push` pe `main` → Actions verde → site actualizat în ~60s
- [ ] O idee publicată în Directus apare pe site în < 2 minute
- [ ] `http://127.0.0.1:9999/health` răspunde, `https://saasideas.space:9999` **nu**
- [ ] Rollback testat: `ln -sfn` către release-ul anterior funcționează

**Backup & securitate**
- [ ] Backup: `docker compose exec db pg_dump -U directus directus > backup.sql`
- [ ] Cloudflare: SSL/TLS pe **Full (strict)**, `@` și `www` proxied
- [ ] `authorized_keys` conține linia cu `command="...build.sh"` pentru CI

---

## Faza 11 — Ce urmează

Ordinea care are sens după lansare:

1. **Newsletter** — creează cont Buttondown, înlocuiește `saasideas` din
   `src/pages/newsletter.astro` cu username-ul tău. Dublu opt-in.
2. **Google Search Console** — verifică domeniul, trimite sitemap-ul.
3. **Plausible sau Umami** — analytics fără cookie-uri (nu-ți trebuie banner).
4. **Paywall** — Lemon Squeezy + rută `/premium/ideas/[slug]` cu
   `export const prerender = false` + sesiune semnată.
5. **Email tranzacțional** — Resend sau Postmark pentru magic links.
6. **Backup automat** — cron zilnic cu `pg_dump` + `restic` către Hetzner
   Storage Box (~€4/lună).

---

## Anexa A — Swap (doar dacă ai 4 GB RAM)

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

## Anexa B — Comenzi de zi cu zi

```bash
# deploy manual
/srv/saasideas/app/deploy/build.sh

# loguri
sudo journalctl -u saasideas -n 100 --no-pager
sudo journalctl -u saasideas-hook -n 50 --no-pager
docker compose -f /srv/saasideas/app/docker-compose.yml logs -n 50 directus

# restart
sudo systemctl restart saasideas

# rollback la release-ul anterior
ls -1dt /srv/saasideas/releases/* | head -3
sudo ln -sfn /srv/saasideas/releases/<RELEASE> /srv/saasideas/current
sudo systemctl restart saasideas

# backup bază de date
docker compose -f /srv/saasideas/app/docker-compose.yml \
  exec -T db pg_dump -U directus directus | gzip > /root/backup-$(date +%F).sql.gz
```

## Anexa C — Dacă ceva nu merge

| Simptom | Cauză probabilă | Fix |
| --- | --- | --- |
| Caddy nu obține certificat | DNS încă pe proxied | Treci pe gri, `systemctl reload caddy`, apoi înapoi |
| `502` pe site | Node nu rulează | `systemctl status saasideas` |
| Build pică cu `Killed` | RAM insuficient | Anexa A (swap) sau CX32 |
| Directus nu pornește | Parolă DB schimbată după primul boot | `docker compose down -v` (pierzi datele) sau resetează `DB_PASSWORD` la cea veche |
| Site-ul nu se actualizează după publicare | Flow-ul nu ajunge la webhook | `curl -X POST http://127.0.0.1:9999/deploy -H "x-deploy-secret: ..."` |
| `EACCES` la build | Permisiuni pe `/srv/saasideas` | `chown -R deploy:www-data` + `chmod -R g+rsX` |
