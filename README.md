# Flow

Gestor de tarefas pessoal, pensado para PHDA: Entrada, espaços em lista ou
quadro, plano do dia por blocos, objetivos e a roda de responsabilidades.
Espaços podem ser cifrados no browser (o servidor só vê criptograma).

React 19 + TypeScript + Vite + Tailwind v4 no cliente; um único processo
Express + SQLite serve a API e os ficheiros. Corre em produção num Raspberry Pi
2 B em https://flow.luclou.com.

Como se trabalha neste repositório — fluxo, verificações, deploy — está no
[`CLAUDE.md`](CLAUDE.md). O que mudou em cada versão está em
`src/lib/changelog.ts` (e na página "Novidades" da app).

## Run Locally

**Prerequisites:**  Node.js

1. Install dependencies:
   `npm install`
2. Run the app:
   `npm run dev`

## Deploy on Raspberry Pi 2 B (Docker)

> Note: this does **not** work on a Synology DS213j — that model has no Docker
> support and too old a glibc for modern Node. A Raspberry Pi (Pi OS, Docker
> installed) is the recommended target.

The frontend/server bundle (`dist/`) is **built on your dev machine**, not on the
Pi — a Pi 2 cannot run vite/esbuild reliably (crashes with SIGILL). The Docker
image only compiles the native `sqlite3` module and copies the prebuilt `dist/`.

1. On your dev machine, build the bundle and copy the project to the Pi
   (including `dist/`, excluding `node_modules`/`data`):
   ```sh
   npm ci
   npm run build
   rsync -a --exclude node_modules --exclude data --exclude .git ./ <user>@<pi>:~/flow/
   ```
2. On the Pi, create the secret file:
   ```sh
   cp .env.example .env
   # edit .env: set JWT_SECRET (openssl rand -hex 32) and ADMIN_EMAIL
   ```
3. On the Pi, build and run:
   ```sh
   docker compose up -d --build
   ```
   The first build compiles the native `sqlite3` module (~20 min on a Pi 2);
   later builds reuse the cached layer and are fast.
4. Open `http://<pi-ip>:3000`. Register with the address you set as
   `ADMIN_EMAIL` and invite other people from the Admin page.

To update later: `npm run build` on your dev machine, `rsync` (as above), then
`docker compose up -d --build` on the Pi. The `docker compose` step keeps
running on the Pi even if the SSH connection drops — only the log stream is
lost.

The SQLite database is stored in `./data/database.sqlite` (persisted via the
Docker volume). See *Backups* below.

## Reaching the Pi

SSH rides the same Cloudflare tunnel that serves the app, so **no port is
forwarded on the router** and the Pi is reachable from anywhere. Two host
aliases in `~/.ssh/config` on the dev machine:

```
Host flow-pi          # from anywhere, through the tunnel
  HostName ssh.luclou.com
  User luclou
  IdentityFile ~/.ssh/pi
  IdentitiesOnly yes
  ProxyCommand /opt/homebrew/bin/cloudflared access ssh --hostname %h

Host flow-pi-lan      # direct, on the local network (faster, skips Access)
  HostName 192.168.1.132
  User luclou
  IdentityFile ~/.ssh/pi
  IdentitiesOnly yes
```

Deploy commands work with either: `rsync -a -e ssh … flow-pi:~/flow/`.

Two locks guard it:

- **Cloudflare Access** on `ssh.luclou.com` — a self-hosted app with an
  Allow-by-email policy and a one-time PIN, session 24h. Cloudflare refuses the
  connection at the edge, so the Pi's sshd never sees an unauthenticated
  attempt.
- **Key-only SSH** — `/etc/ssh/sshd_config.d/01-flow-hardening.conf` sets
  `PasswordAuthentication no`. The `01-` prefix matters: sshd keeps the *first*
  value it sees for each option, and `50-cloud-init.conf` re-enables passwords.

> When the Access session has expired, `ssh flow-pi` does not fail — it waits
> for a browser login. Run `cloudflared access login ssh.luclou.com` first
> (needs `brew install cloudflared`). On the LAN, `flow-pi-lan` skips all of it.

Tunnel ingress lives in `~/.cloudflared/config.yml` on the Pi: `flow.luclou.com`
to `http://localhost:3000`, `ssh.luclou.com` to `ssh://localhost:22`.

## Backups

`/usr/local/bin/flow-backup.sh` runs nightly at 03:15 (`/etc/cron.d/flow-backup`)
and writes to `~/flow/backups`, keeping the last 14:

- a snapshot of the database taken with `sqlite3 .backup` — **not** `cp`, because
  the database runs in WAL mode and a file copy would silently miss recent
  writes. The snapshot is verified with `PRAGMA integrity_check` and discarded
  if it fails.
- `config-<stamp>.tar.gz` with the machine's own configuration: the tunnel
  ingress and credentials, the sshd drop-in, the backup script and its cron
  entry. Restoring the data alone would still leave the Pi to rebuild by hand.

Those copies live on the same SD card as the database they protect, so pull them
to the dev machine with `./scripts/pull-backups.sh` (default `~/Backups/flow`).

> The config archive contains the **tunnel credentials**. Keep it out of git and
> off shared storage; it is written `600`.

### Without Docker (bare Node 18/20)

```sh
npm ci
npm run build
DB_PATH=./data/database.sqlite JWT_SECRET=$(openssl rand -hex 32) ADMIN_EMAIL=you@example.com npm start
```
