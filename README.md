<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/66584ab4-97e4-4718-8796-0b259bcd48d0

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
   # edit .env and set JWT_SECRET, e.g.:  openssl rand -hex 32
   ```
3. On the Pi, build and run:
   ```sh
   docker compose up -d --build
   ```
   The first build compiles the native `sqlite3` module (~20 min on a Pi 2);
   later builds reuse the cached layer and are fast.
4. Open `http://<pi-ip>:3000`. Register with `luclou@gmail.com` (the master
   admin) and manage allowed users from there.

To update later: `npm run build` on your dev machine, `rsync` (as above), then
`docker compose up -d --build` on the Pi.

The SQLite database is stored in `./data/database.sqlite` (persisted via the
Docker volume). Back up that folder to keep your data.

### Without Docker (bare Node 18/20)

```sh
npm ci
npm run build
DB_PATH=./data/database.sqlite JWT_SECRET=$(openssl rand -hex 32) npm start
```
