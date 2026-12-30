#!/bin/sh
# Nightly backup of the Flow Pi: the database, and the machine's own configuration.
#
# The database uses sqlite3 ".backup", not cp: it runs in WAL mode, so recent
# writes live in database.sqlite-wal and a plain file copy would silently
# produce an incomplete snapshot. ".backup" takes a consistent online copy while
# the app keeps serving.
#
# The config archive exists because restoring only the data would still leave
# the Pi to rebuild by hand — the tunnel, the SSH hardening, this script and its
# cron entry are not versioned anywhere else. It contains the tunnel
# credentials, so it is written 600 and must stay out of git.
set -eu

SRC=/home/luclou/flow/data/database.sqlite
# Com a produção no VPS, a base viva aqui é a cópia que o flow-standby traz; a
# de data/ está parada desde a última activação. O Mac vem buscar estes
# snapshots, por isso é assim que também ele recebe dados do dia.
STANDBY=/home/luclou/flow/standby
if [ -e "$STANDBY/latest.sqlite" ] && [ ! -e "$STANDBY/ACTIVO" ]; then
  SRC="$STANDBY/latest.sqlite"
fi
DEST=/home/luclou/flow/backups
KEEP=14

mkdir -p "$DEST"
STAMP=$(date +%Y%m%d-%H%M%S)
TMP="$DEST/flow-$STAMP.sqlite"

sqlite3 "$SRC" ".backup '$TMP'"

# A backup that cannot be opened is worse than none, because it looks like one.
if ! sqlite3 "$TMP" "PRAGMA integrity_check;" | grep -qx "ok"; then
  echo "$(date -Is) FALHOU: integrity_check do snapshot $TMP" >&2
  rm -f "$TMP"
  exit 1
fi

gzip -9 "$TMP"
chown luclou:luclou "$TMP.gz"
chmod 600 "$TMP.gz"

# --- configuração da máquina ------------------------------------------------
CONF="$DEST/config-$STAMP.tar.gz"
tar -czf "$CONF" \
  -C / \
  home/luclou/.cloudflared/config.yml \
  home/luclou/.cloudflared/4b24572c-8a5d-4c02-86b1-9de9916045af.json \
  etc/ssh/sshd_config.d/01-flow-hardening.conf \
  etc/cron.d/flow-backup \
  usr/local/bin/flow-backup.sh \
  home/luclou/flow/docker-compose.yml \
  home/luclou/flow/.env 2>/dev/null || true
chown luclou:luclou "$CONF"
chmod 600 "$CONF"

# Rotation: keep the newest $KEEP of each kind, drop the rest.
ls -1t "$DEST"/flow-*.sqlite.gz 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm -f
ls -1t "$DEST"/config-*.tar.gz 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm -f

echo "$(date -Is) ok: $TMP.gz ($(du -h "$TMP.gz" | cut -f1)) + $(basename "$CONF") ($(du -h "$CONF" | cut -f1)), $(ls -1 "$DEST"/flow-*.sqlite.gz | wc -l) snapshots"
