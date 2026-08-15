#!/bin/sh
# Pulls the Pi's Flow snapshots to this Mac.
#
# The Pi makes a snapshot every night (/etc/cron.d/flow-backup), but those live
# on the same SD card as the database they protect. This is the copy that
# survives the card dying, so run it while the Mac is on.
#
#   ./scripts/pull-backups.sh [destino]      (default: ~/Backups/flow)
set -eu

DEST="${1:-$HOME/Backups/flow}"
# flow-pi goes through the Cloudflare tunnel and works from anywhere; on the
# local network flow-pi-lan is faster and skips the Access login. See README.
PI="${PI_HOST:-flow-pi}"

mkdir -p "$DEST"
rsync -a --stats -e ssh "$PI:~/flow/backups/" "$DEST/" \
  | grep -E "Number of regular files transferred|Total file size"

echo "$(date -Iseconds) — $(ls -1 "$DEST"/flow-*.sqlite.gz 2>/dev/null | wc -l | tr -d ' ') snapshots em $DEST"
echo "mais recente: $(ls -1t "$DEST"/flow-*.sqlite.gz 2>/dev/null | head -1)"
echo "config:       $(ls -1t "$DEST"/config-*.tar.gz 2>/dev/null | head -1)"
