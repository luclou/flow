#!/bin/bash
# O Flow passivo, no Pi. Em produção está o VPS; aqui guarda-se uma cópia
# recente dos dados e a app parada, pronta a arrancar se o VPS se perder.
#
#   sudo flow-standby estado
#   sudo flow-standby activar             VPS perdido: arranca aqui e muda o DNS
#   sudo flow-standby activar --sem-dns   sem internet, ou para ensaiar
#   sudo flow-standby desactivar          volta a passivo (depois do regresso)
#   flow-standby sincronizar              é o que o cron corre, de 15 em 15 min
#
# Activar não precisa de internet: imagem, .env e dados já cá estão.
set -euo pipefail
umask 077

FLOW=/home/luclou/flow
STANDBY=$FLOW/standby
LATEST=$STANDBY/latest.sqlite
# Enquanto existir, este Pi é o activo e a sincronização não corre: a base do
# VPS seria a antiga, e não pode passar por cima da que está a receber escritas.
FLAG=$STANDBY/ACTIVO
# Traz VPS=<endereço>. Fica fora do repositório, que é público. Só a cópia
# precisa dele: activar tem de funcionar mesmo que este ficheiro falte.
CONF=/etc/flow-standby.conf
KEY=/root/.ssh/flow-standby
KEEP=96 # um dia, a uma cópia cada 15 minutos
CF=(sudo -u luclou cloudflared --config /home/luclou/.cloudflared/config.yml)
TUNEL_PI=4b24572c-8a5d-4c02-86b1-9de9916045af

[ "$(id -u)" = 0 ] || { echo "Corre com sudo." >&2; exit 1; }
mkdir -p "$STANDBY"

a_correr() { [ "$(docker inspect -f '{{.State.Running}}' flow-app 2>/dev/null)" = true ]; }
tarefas() { sqlite3 -readonly "$1" 'select count(*) from tasks'; }
idade() { echo $((($(date +%s) - $(stat -c %Y "$LATEST")) / 60)); }

sincronizar() {
  exec 9>"$STANDBY/.lock"
  flock -n 9 || { echo "$(date -Is) ja ha uma copia a correr"; exit 0; }
  if [ -e "$FLAG" ] || a_correr; then
    echo "$(date -Is) este Pi esta activo: nao copio"
    exit 0
  fi
  . "$CONF"
  local new; new="$STANDBY/flow-$(date +%Y%m%d-%H%M%S).sqlite"
  trap 'rm -f "'"$new"'"' EXIT
  timeout 120 ssh -n -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes \
    -o ConnectTimeout=15 -o ServerAliveInterval=15 lucio@$VPS | gunzip -c > "$new"
  # Uma cópia estragada ou vazia nunca substitui a boa.
  [ "$(sqlite3 -readonly "$new" 'PRAGMA integrity_check;')" = ok ]
  [ "$(sqlite3 -readonly "$new" 'select count(*) from users;')" -gt 0 ]
  # Troca atómica: a activação lê sempre uma cópia inteira.
  ln -f "$new" "$LATEST.tmp" && mv -f "$LATEST.tmp" "$LATEST"
  trap - EXIT
  ls -1t "$STANDBY"/flow-*.sqlite | tail -n +$((KEEP + 1)) | xargs -r rm -f
  echo "$(date -Is) ok: $(tarefas "$LATEST") tarefas"
}

estado() {
  if [ -e "$FLAG" ]; then echo "modo: ACTIVO desde $(cat "$FLAG")"; else echo "modo: passivo"; fi
  if a_correr; then echo "app: a correr"; else echo "app: parada"; fi
  if [ -e "$LATEST" ]; then echo "copia: ha $(idade) min, $(tarefas "$LATEST") tarefas"; else echo "copia: NENHUMA"; fi
}

activar() {
  [ -e "$FLAG" ] && { echo "Ja esta activo."; exit 1; }
  [ -s "$LATEST" ] || { echo "Nao ha copia para arrancar." >&2; exit 1; }
  estado
  if [ "${1:-}" != --sem-dns ]; then
    # Duas bases a receber escritas não se juntam depois. O Pi não consegue
    # saber sozinho se o VPS caiu ou se foi só ele que o deixou de ver.
    if curl -fsS -m 10 https://flow.luclou.com/api/health >/dev/null 2>&1; then
      echo "ATENCAO: flow.luclou.com esta a responder, ou seja, o VPS parece vivo."
    fi
    read -r -p "Escreve ACTIVAR para este Pi passar a producao: " r
    [ "$r" = ACTIVAR ] || { echo "Cancelado."; exit 1; }
  fi
  date -Is > "$FLAG"
  # A base antiga guarda-se inteira, com o WAL dela, em vez de se apagar.
  [ -d "$FLOW/data" ] && mv "$FLOW/data" "$FLOW/data-antes-$(date +%Y%m%d-%H%M%S)"
  mkdir -m 700 "$FLOW/data"
  cp "$LATEST" "$FLOW/data/database.sqlite"
  (cd "$FLOW" && docker compose up -d --no-build --pull never)
  local ok=
  for _ in $(seq 1 45); do
    curl -fsS -m 3 http://127.0.0.1:3000/api/health >/dev/null 2>&1 && { ok=1; break; }
    sleep 2
  done
  [ "$ok" ] || { echo "A app NAO respondeu: ver docker logs flow-app" >&2; exit 1; }
  echo "App a responder em http://$(hostname -I | cut -d' ' -f1):3000"
  if [ "${1:-}" != --sem-dns ]; then
    if "${CF[@]}" tunnel route dns --overwrite-dns "$TUNEL_PI" flow.luclou.com; then
      echo "flow.luclou.com aponta para o Pi (ate uns 2 minutos a estabilizar)."
    else
      echo "O DNS NAO mudou. Na rede de casa funciona; muda-o no painel da Cloudflare." >&2
    fi
  fi
}

desactivar() {
  docker stop flow-app >/dev/null
  rm -f "$FLAG"
  echo "Passivo outra vez. A base que estava em uso ficou em $FLOW/data."
}

case "${1:-}" in
  sincronizar | estado | desactivar) "$1" ;;
  activar) activar "${2:-}" ;;
  *) sed -n '5,9s/^# *//p' "$0"; exit 1 ;;
esac
