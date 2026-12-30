# syntax=docker/dockerfile:1

# Single build for the "flow" web app.
# Works on Raspberry Pi 2 B (linux/arm/v7): Docker builds for the host arch.

# ---- deps: install once, compile native sqlite3, then drop devDependencies ----
# The frontend/server bundle in dist/ is built on the dev machine (see README)
# and shipped in the build context — the Pi 2 cannot run vite/esbuild reliably.
FROM node:20-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Resilient install on slow/flaky connections (Pi over Wi-Fi, etc.).
RUN npm ci \
      --fetch-retries=5 \
      --fetch-retry-factor=2 \
      --fetch-retry-mintimeout=20000 \
      --fetch-timeout=600000
# Em x86 (o VPS) o sqlite3 descarrega um binário já feito, que pede uma glibc
# mais nova do que a do bookworm e rebenta ao arrancar. Compila-se aqui. No Pi
# não há binário para arm/v7 e o npm ci já compilou. É um passo à parte, e não
# uma opção no npm ci, para não deitar fora a camada em cache do Pi (~20 min).
RUN if [ "$(uname -m)" = "x86_64" ]; then npm rebuild sqlite3 --build-from-source; fi
COPY . .
# Drop devDependencies for the runtime image (no network needed, keeps sqlite3).
RUN npm prune --omit=dev

# ---- runtime (slim image, no build tools) ----
FROM node:20-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV DB_PATH=/app/data/database.sqlite
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
RUN mkdir -p /app/data
EXPOSE 3000
CMD ["node", "dist/server.cjs"]
