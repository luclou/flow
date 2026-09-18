#!/bin/sh
# Pulls the Pi's Flow snapshots to this Mac.
#
# The Pi makes a snapshot every night (/etc/cron.d/flow-backup), but those live
# on the same SD card as the database they protect. This is the copy that
# survives the card dying.
#
#   ./scripts/pull-backups.sh [destino]      (default: ~/Backups/flow)
#
# Corre à mão, e também sozinho: ver scripts/com.luclou.flow-pull-backups.plist,
# que é o agente launchd que o chama uma vez por dia.
set -eu

DEST="${1:-$HOME/Backups/flow}"
# flow-pi atravessa o túnel Cloudflare e funciona de qualquer sítio; flow-pi-lan
# vai direto ao IP e dispensa o login do Access. O agendado usa o segundo de
# propósito — ver o SSH_OPTS abaixo.
PI="${PI_HOST:-flow-pi}"

# Um trabalho agendado NUNCA pode ficar pendurado. Sem estas opções, o
# `cloudflared access ssh` do flow-pi fica à espera de um login no browser
# quando a sessão do Access expira — e um launchd à espera de um browser espera
# para sempre. BatchMode corta qualquer pergunta interactiva (frase-passe,
# confirmação de chave de host); o ConnectTimeout limita o tempo a estabelecer
# a ligação; e o ServerAlive tapa o caso que os outros dois não apanham — a
# rede cair A MEIO da transferência, onde o ssh espera para sempre por um
# pacote que não vem. Quatro sondas de 15s: desiste ao fim de um minuto.
SSH_OPTS="${SSH_OPTS:--o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 -o ServerAliveCountMax=4}"

mkdir -p "$DEST"

if ! rsync -a --stats -e "ssh $SSH_OPTS" "$PI:~/flow/backups/" "$DEST/" \
  | grep -E "Number of regular files transferred|Total file size"; then
  echo "$(date -Iseconds) — FALHOU: não consegui chegar a $PI" >&2
  exit 1
fi

# Sem --delete de propósito: o Pi só guarda 14 snapshots e vai rodando os
# antigos: aqui ficam todos. É o lado bom de a cópia ser noutra máquina — dá
# histórico além de dar redundância.
echo "$(date -Iseconds) — $(ls -1 "$DEST"/flow-*.sqlite.gz 2>/dev/null | wc -l | tr -d ' ') snapshots em $DEST"
echo "mais recente: $(ls -1t "$DEST"/flow-*.sqlite.gz 2>/dev/null | head -1)"
echo "config:       $(ls -1t "$DEST"/config-*.tar.gz 2>/dev/null | head -1)"
