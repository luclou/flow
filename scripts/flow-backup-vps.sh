#!/bin/sh
# Backup nocturno do Flow no VPS. Corre como root, por /etc/cron.d/flow-backup:
#   15 3 * * * root /srv/flow/flow-backup.sh >> /var/log/flow-backup.log 2>&1
#
# Usa a API de backup do SQLite através do python3, que o Ubuntu já traz, e
# nunca cp: em modo WAL as escritas recentes vivem fora do ficheiro principal.
#
# Estas cópias ficam no mesmo disco que a base. Protegem de um engano, não da
# perda do VPS: para isso é preciso que outra máquina as venha buscar.
set -eu
umask 077

DIR=/srv/flow
DEST="$DIR/backups"
KEEP=14

mkdir -p "$DEST"
TMP="$DEST/flow-$(date +%Y%m%d-%H%M%S).sqlite"
trap 'rm -f "$TMP"' EXIT

python3 - "$DIR/data/database.sqlite" "$TMP" <<'PY'
import sqlite3, sys
src = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
dst = sqlite3.connect(sys.argv[2])
src.backup(dst)
# Um backup que não abre é pior do que nenhum, porque parece um.
if dst.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
    sys.exit("FALHOU: integrity_check")
dst.execute("PRAGMA journal_mode=DELETE")
dst.close()
PY

gzip -9 "$TMP"
chown lucio:lucio "$DEST" "$TMP.gz"
ls -1t "$DEST"/flow-*.sqlite.gz | tail -n +$((KEEP + 1)) | xargs -r rm -f
echo "$(date -Is) ok: $TMP.gz ($(du -h "$TMP.gz" | cut -f1))"
