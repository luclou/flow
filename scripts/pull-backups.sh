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
PI=luclou@192.168.1.132
KEY="$HOME/.ssh/pi"

mkdir -p "$DEST"
rsync -a --stats \
  -e "ssh -o IdentitiesOnly=yes -o ConnectTimeout=10 -i $KEY" \
  "$PI:~/flow/backups/" "$DEST/" | grep -E "Number of regular files transferred|Total file size"

echo "$(date -Iseconds) — $(ls -1 "$DEST"/flow-*.sqlite.gz 2>/dev/null | wc -l | tr -d ' ') snapshots em $DEST"
echo "mais recente: $(ls -1t "$DEST"/flow-*.sqlite.gz 2>/dev/null | head -1)"
