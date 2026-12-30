#!/bin/bash
# Devolve a produção ao VPS depois de o Pi ter estado activo. Corre no Mac,
# que é quem chega aos dois.
#
# A ordem é o que importa: o Pi pára ANTES da cópia, para nenhuma escrita ficar
# para trás, e o DNS só muda depois de o VPS responder com os dados novos.
#
#   PI=flow-pi-lan ./scripts/flow-regressar.sh     (na rede do Pi)
set -euo pipefail
PI=${PI:-flow-pi}
# Traz VPS=<endereço>. Fica fora do repositório, que é público.
. ~/.config/flow/vps.env
TUNEL_VPS=89a399a3-a062-40ed-80fa-7a9028f29a3c
TS=$(date +%Y%m%d-%H%M%S)
# Com -n: sem ele o ssh lê o stdin do script e engole a resposta à pergunta.
P() { ssh -n -o BatchMode=yes -o ConnectTimeout=20 "$PI" "$@"; }
SSH_V=(ssh -o HostName="$VPS" -o BatchMode=yes -o ConnectTimeout=10)
V() { "${SSH_V[@]}" -n vector "$@"; }

P 'sudo test -e ~/flow/standby/ACTIVO' || { echo "O Pi nao esta activo: nada a devolver."; exit 1; }
V 'test -f /srv/flow/compose.yaml && docker image inspect flow-flow-app >/dev/null' \
  || { echo "O VPS ainda nao tem o Flow instalado (ver CLAUDE.md)."; exit 1; }
read -r -p "Parar o Flow no Pi e devolver a producao ao VPS? (sim) " r
[ "$r" = sim ] || exit 1

trap 'echo "FALHOU: volto a ligar o Pi, que continua a ser a producao."; V "docker stop flow-app" || true; P "docker start flow-app"' ERR
V 'cd /srv/flow && docker compose down'
P 'docker stop flow-app'
P "sudo sqlite3 ~/flow/data/database.sqlite \".backup '/home/luclou/flow/standby/regresso-$TS.sqlite'\""
P "sudo cat ~/flow/standby/regresso-$TS.sqlite" | "${SSH_V[@]}" vector 'umask 077; cat > /srv/flow/nova.sqlite'
A=$(P "sudo sha256sum ~/flow/standby/regresso-$TS.sqlite" | cut -d' ' -f1)
B=$(V 'sha256sum /srv/flow/nova.sqlite' | cut -d' ' -f1)
[ "$A" = "$B" ]
V "set -e; cd /srv/flow; [ -d data ] && mv data data-antes-$TS; install -d -m 700 data; mv nova.sqlite data/database.sqlite
docker compose up -d --no-build
for i in \$(seq 1 30); do curl -fsS -m 3 http://127.0.0.1:3000/api/health && exit 0; sleep 2; done; exit 1"
P "cloudflared tunnel route dns --overwrite-dns $TUNEL_VPS flow.luclou.com"
trap - ERR
P 'sudo flow-standby desactivar'
echo "Producao no VPS. O endereco leva uns 2 minutos a estabilizar."
