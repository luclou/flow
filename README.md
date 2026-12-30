# Flow

A calm, self-hosted task manager designed with ADHD in mind.

Flow never paints late work red or calls it a failure. Overdue tasks sit in
their own quiet section below today's, and the interface tries to show the next
thing to do rather than everything you have not done.

The interface is in European Portuguese. There is no translation yet.

## Features

- **Inbox, Today and Calendar.** Capture first, organise later. Today shows
  what is dated for today, with overdue tasks underneath.
- **Spaces as lists or boards**, with sections, subtasks, labels and comments.
- **Goals and a responsibility wheel**, to see which areas of your life or work
  the tasks belong to.
- **Encrypted spaces.** Titles, descriptions and comments are encrypted in the
  browser (AES-256-GCM, key derived from a passphrase with PBKDF2). The server
  only stores ciphertext. Dates, status and the names of spaces and sections are
  not encrypted, and a lost passphrase cannot be recovered.
- **Your data stays yours.** Markdown export of unfinished tasks, and a
  read-only calendar feed (`.ics`) for Outlook, Google Calendar or iPhone.
- **Installable** on phone and desktop as a web app.

## Stack

React 19, TypeScript, Vite and Tailwind v4 on the client. A single Express
process with SQLite serves both the API and the files. It is light enough to
run on a Raspberry Pi 2.

## Run locally

Requires Node.js 20.19 or later.

```sh
npm ci
ADMIN_EMAIL=you@example.com npm run dev
```

Open <http://localhost:3000> and register with that email. It is the only
address that can register without an invitation; invite other people from the
Admin page.

## Configuration

Copy `.env.example` to `.env`. Docker Compose reads it.

| Variable | Required | What it does |
|---|---|---|
| `JWT_SECRET` | yes | Signs sessions. Generate it with `openssl rand -hex 32`. In production the server refuses to start without it or with an example value. |
| `ADMIN_EMAIL` | yes | The administrator's email. |
| `APP_URL` | no | Public address, used in password reset links. |
| `SMTP_*` | no | Sends password reset links by email. Without `SMTP_HOST` and `APP_URL`, links are written to the server log. |

Two more are read by the server but not passed on by the Compose file:
`DB_PATH`, the location of the SQLite file, and `TRUST_PROXY`, the proxies
whose `X-Forwarded-For` is believed (default: loopback and `172.16.0.0/12`,
Docker's usual networks). If your proxy connects from another address, set
`TRUST_PROXY`, or every visitor will share one login rate limit.

## Deploy with Docker

The bundle is built **before** the image, on your own machine. Small boards such
as the Raspberry Pi 2 cannot run Vite reliably, so the image only installs the
dependencies and copies the finished `dist/`.

```sh
npm ci
npm run build
docker compose up -d --build
```

To deploy to another machine, build locally and copy the project there,
including `dist/` but not `node_modules/`, `data/` or `.env`. Create the `.env`
there, then run `docker compose up -d --build`. The first build compiles `sqlite3`, which
takes about 20 minutes on a Pi 2.

The database lives in `./data/database.sqlite`, outside the container.

Put Flow behind HTTPS if it can be reached from outside your network. Encrypted
spaces need it too: browsers only offer the encryption functions on HTTPS or
`localhost`.

### Without Docker

```sh
npm ci
npm run build
DB_PATH=./data/database.sqlite JWT_SECRET=$(openssl rand -hex 32) \
  ADMIN_EMAIL=you@example.com npm start
```

Create `data/` first, and keep the same `JWT_SECRET` between restarts: a new one
signs everybody out.

### Backups

Use `sqlite3 data/database.sqlite ".backup copy.sqlite"`, never `cp`. The
database runs in WAL mode, and copying the file silently misses recent writes.
`scripts/` has the nightly backup used by the author's installation, as an
example.

## Project notes

- [`CLAUDE.md`](CLAUDE.md) (in Portuguese) has the working rules and code
  conventions. Flow is developed with Claude Code.
- `src/lib/changelog.ts` lists what changed in each version. The app shows it on
  its "Novidades" page.
- The timer button in the sidebar opens a separate app,
  [2e Timer](https://github.com/luclou/2e-timer). `/2et`, its old address,
  redirects there.

## License

[MIT](LICENSE)
