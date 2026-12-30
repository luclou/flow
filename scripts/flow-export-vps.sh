#!/bin/sh
# Escreve no stdout uma cópia coerente da base do Flow, comprimida.
#
# É o comando forçado da chave SSH do Pi (authorized_keys, com `restrict`):
# quem tiver essa chave só consegue isto, seja qual for o comando que peça.
set -eu
umask 077
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
python3 - /srv/flow/data/database.sqlite "$T/s.sqlite" <<'PY'
import sqlite3, sys
src = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
dst = sqlite3.connect(sys.argv[2])
src.backup(dst)
dst.execute("PRAGMA journal_mode=DELETE")
dst.close()
PY
gzip -c "$T/s.sqlite"
# O flow-alertas do VPS lê esta hora para saber se o Pi continua a vir cá.
touch /srv/flow/.ultima-exportacao
