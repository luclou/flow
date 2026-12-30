# Flow — como trabalhar neste repositório

Notas para quem (ou o quê) pegar neste código. A secção do orçamento vem
primeiro por ter sido o problema mais caro até hoje, e não por ser o mais
importante do projeto.

---

## Orçamento de contexto: o erro a não repetir

Medido no transcrito da sessão de 12–18 set 2026:

```
1287 turnos do assistente para 51 pedidos   →  25 turnos por pedido
198 desses turnos (15%) foram a sondar o log de um build já em curso
31 resultados de comandos acima de 12k caracteres, 5,4 MB ao todo
```

**Cada turno reenvia a conversa inteira.** Um `tail -1` ao log do Pi no turno
1200 custa quase o mesmo que uma operação grande, porque leva o contexto todo
atrás. Os comandos em si valiam 0,4 MB; os 198 turnos é que pesaram.

### Regras

1. **Deploy sem sondagens.** Lançar o build, armar UM watcher em segundo plano
   (`until … ; do sleep 20; done` com `run_in_background: true`), e calar até
   ele disparar. Não perguntar "já?" ao Pi. O watcher existe para isso.

2. **Ler o que é determinístico, correr o que é emergente.**
   - Ler o código: uma string está no bundle, uma rota existe, uma função
     devolve X, um campo persiste.
   - Correr o browser: disposição, arrasto, animação, o que uma biblioteca
     recusa fazer. Estes não se vêem em leitura nenhuma — ver os exemplos em
     "O que testar", abaixo.
   - Uma passagem de browser por funcionalidade, no fim. Não por sub-alteração.

3. **Nunca deixar um comando despejar tudo.** Filtrar à saída (`head`, `tail`,
   colunas escolhidas). O maior resultado desta sessão tinha 482k caracteres.

4. **Selectores de teste por nome, nunca por posição.** Um `.first()` numa base
   de dados com dados reais já pôs uma tarefa do utilizador no plano por engano.
   E um selector errado obriga a repetir a suite inteira — aconteceu cinco
   vezes, cada uma a arrancar um browser do zero.

5. **Uma verificação agrupada**, não seis corridas separadas.

6. **Editar com a ferramenta Edit.** Reescrever ficheiros com python faz o
   sistema devolver o ficheiro inteiro de volta ao contexto.

---

## O que testar (e porquê vale a pena)

Estes bugs foram todos apanhados a correr a app, e nenhum era visível em
revisão de código. Servem de calibração do que justifica um browser:

| Bug | Porque a leitura não o mostrava |
|---|---|
| Arrastar não pegava | `@hello-pangea/dnd` recusa iniciar um arrasto quando o `mousedown` cai num elemento interactivo (`<button>`) |
| Animação de concluir nunca tocava | o CSS estava correto; a linha desmontava-se no mesmo fotograma |
| Contador de bloco a recuar 1/1 → 0/1 | só aparece depois de fechar uma subtarefa |
| "Eliminar tarefa" cortado | mínimo automático de um item de `grid` é `min-content`, não zero |
| Porta do planeamento a desaparecer | o painel devolve `null` num dia sem plano |

Falsos alarmes do **teste**, não da app (verificar antes de reportar um bug):
- `.click()` dentro de `page.evaluate` não dispara `pointerdown`, e o Radix abre
  os menus em `pointerdown`.
- `[data-rfd-draggable-id]` também apanha secções, que contêm o texto dos seus
  cartões.
- `[role="dialog"] li` apanha as subtarefas antes dos comentários.

---

## Fluxo de trabalho

1. **Implementar**, incluindo a entrada no changelog (`src/lib/changelog.ts`) —
   faz parte da mesma alteração, nunca de uma seguinte.
2. **Verificar**: `tsc --noEmit` e `vite build` têm de passar. Dizer claramente
   o que foi lido e o que foi visto a correr.
3. **O utilizador revê localmente** — servidor de dev a correr, e esperar pela
   palavra dele. **Nunca fazer deploy sem ser pedido.**
4. **Commit depois da aprovação, antes do deploy**, para todo o estado que
   chegou ao Pi ter um commit correspondente.
5. **Deploy** e confirmar (ver abaixo).

Git: correções pequenas vão direto a `main`; trabalho grande ou especulativo
leva um ramo. **Não mostrar `git diff` antes do deploy** — o utilizador não
quer.

### GitHub

O `origin` é `luclou/flow` e é **público**, por escolha do utilizador. O push
não faz parte do deploy: faz-se quando é pedido, e **antes de cada um
procuram-se segredos nos commits novos** — o que chega a um repositório público
não se retira com garantia.

Os commits e pushes do agente saem com a conta `luclou-ops`, sem linha
`Co-Authored-By`. A identidade vai em cada comando e não no `git config`, para
os commits feitos à mão continuarem em nome do utilizador:

```
git -c user.name=luclou-ops \
    -c user.email=374856075+luclou-ops@users.noreply.github.com commit …

GH_TOKEN=$(gh auth token --user luclou-ops) git -c credential.helper= \
    -c credential.helper='!gh auth git-credential' push origin main
```

### Limpar sempre a base de dados de dev

Criar dados de teste com prefixo `ZZ`, apagá-los no fim, e **diferenciar contra
uma cópia tirada antes**. A base de dev tem dados reais do utilizador.

A cópia tira-se com `sqlite3 … ".backup"`, **nunca com `cp`** — e isto vale para
a base de dev tanto como para a de produção. Um `cp` lê só o ficheiro principal
e deixa o WAL para trás, portanto a "cópia de antes" fica com um estado
arbitrariamente velho: escritas que já aconteceram faltam, apagamentos que já
aconteceram continuam lá. O `comm -23` contra ela acusa perdas e ganhos que
nunca existiram, e passa-se o tempo a investigar um fantasma.

Para uma sessão de teste vale ainda mais a pena apontar ao `DB_PATH` de uma
base descartável, se o trabalho não precisar dos dados reais.

---

## Deploy

**A produção é o VPS desde 30 dez 2026. O Pi é o servidor passivo**: recebe uma
cópia dos dados de 15 em 15 minutos e tem a app instalada mas **parada**.

> **Nunca correr `docker compose up` do Flow no Pi num deploy.** Com o VPS vivo
> ficavam duas bases a receber escritas, e isso não se junta depois. No Pi
> constrói-se a imagem e mais nada.

### 1. VPS (produção)

`ssh -o HostName=$VPS vector`, app em `/srv/flow`, atrás do túnel
Cloudflare `hetzner`, que chega a `http://flow-app:3000` pela rede `web`.

**O endereço do VPS não entra neste repositório**, que é público. Está em
`~/.config/flow/vps.env` no Mac e em `/etc/flow-standby.conf` no Pi, ambos com
uma linha `VPS=…`.

```
npm run build
. ~/.config/flow/vps.env
rsync -az Dockerfile .dockerignore package.json package-lock.json dist \
  -e "ssh -o HostName=$VPS" vector:/srv/flow/
rsync -az -e "ssh -o HostName=$VPS" compose.vps.yaml vector:/srv/flow/compose.yaml
```

Antes: `sudo /srv/flow/flow-backup.sh` no VPS. Depois:
`cd /srv/flow && docker compose up -d --build`. Sem `--delete`: `data/`,
`backups/` e `.env` só existem lá.

### 2. Pi (passivo), logo a seguir

Enviar o mesmo código e correr só `docker compose build`. Se ficar para trás,
no dia da avaria arranca uma versão velha sobre dados novos; e nesse dia pode
não haver internet para construir. Um `.env` mudado no VPS copia-se também.

### Se o VPS se perder

```
ssh flow-pi-lan              # flow-pi: fora de casa
sudo flow-standby estado     # idade da última cópia
sudo flow-standby activar    # --sem-dns se não houver internet
```

Sem internet a app abre em `http://192.168.1.132:3000`, mas os espaços cifrados
não: `crypto.subtle` só existe em https ou em localhost. Contorna-se com
`ssh -N -L 3000:localhost:3000 flow-pi-lan` e `http://localhost:3000`.

O regresso faz-se do Mac, com `scripts/flow-regressar.sh`. Uma mudança de DNS
leva uns 2 minutos a estabilizar, com 502 pelo meio.

### Alertas

`flow-alertas` corre de 5 em 5 minutos nas duas máquinas e manda email ao
`ADMIN_EMAIL`: o Pi avisa se o site falhar três vezes seguidas ou se a cópia
passar de uma hora; o VPS avisa se o Pi deixar de a vir buscar. Um email quando
começa, outro quando passa. Testar com `sudo flow-alertas pi --teste` (ou
`vps`). Se as duas máquinas caírem ao mesmo tempo, ninguém avisa.

Os scripts são versionados aqui e copiados à mão: `flow-standby.sh` →
`/usr/local/bin/flow-standby` no Pi, `flow-backup.sh` → `/usr/local/bin/` no Pi,
`flow-export-vps.sh` → `/srv/flow/flow-export.sh`, `flow-backup-vps.sh` →
`/srv/flow/flow-backup.sh`, `flow-alertas.py` → `/usr/local/bin/flow-alertas` nas
duas máquinas.

### Notas do Pi

Escritas quando ele era a produção. Valem para o que ainda lá se faz: enviar
código, construir a imagem, chegar por SSH.

- **Escolher o caminho antes de tudo o resto.** Há dois hosts no
  `~/.ssh/config` e não são intermutáveis:

  | host | quando | custo |
  |---|---|---|
  | `flow-pi-lan` | na mesma rede que o Pi (`192.168.1.x`) | directo, rápido |
  | `flow-pi` | de qualquer outro sítio | túnel Cloudflare |

  Confirmar em que rede se está (`ipconfig getifaddr en0`) **antes** de
  começar. Fora da LAN, o `flow-pi-lan` dá `Connection refused` na porta 22 —
  que parece o Pi em baixo e não é. Todos os comandos desta secção, incluindo
  o `rsync`, trocam o host em conformidade.

  O `flow-pi` passa por **Cloudflare Access, e a sessão expira**. Quando
  expira, o primeiro `ssh` fica pendurado em
  `Connection timed out during banner exchange` depois de abrir uma janela do
  browser — **é uma autenticação à espera de uma pessoa**, não uma falha de
  rede, e não há nada a fazer do lado do agente senão pedir ao utilizador que
  a conclua. Repetir o `ssh` depois disso resolve.

  Corolário: **um deploy pode ficar bloqueado à espera do utilizador.** Fazer
  esta verificação cedo — antes do backup e do build — para o bloqueio não
  apanhar a meio.
- `dist/` é construído no Mac (`npm run build`) e enviado — o Pi não aguenta o
  vite/esbuild em contentor.
  O cliente sai para `dist/client/`, a única pasta servida ao público; o
  `dist/server.cjs` fica fora dela de propósito.
- O `.env` do Pi tem de ter `JWT_SECRET` **e** `ADMIN_EMAIL`: sem qualquer um
  deles o `docker compose` recusa-se a arrancar.
- `rm -rf ~/flow/dist` no Pi, depois `rsync` **incluindo** `dist/`.
- **`--delete` exige excluir o `.env`.** Ele só existe no Pi — aqui há apenas
  um `.env.example` —, por isso um `rsync -a --delete` apaga-o, e o
  `docker compose` recusa-se a arrancar com
  `required variable JWT_SECRET is missing a value`. Aconteceu. A lista
  mínima:

  ```
  rsync -az --delete \
    --exclude .git --exclude node_modules --exclude data \
    --exclude backups --exclude 'database.sqlite*' --exclude .env \
    --exclude .claude --exclude standby --exclude 'data-antes-*' \
    -e ssh ./ flow-pi-lan:~/flow/     # flow-pi: se não estiver na LAN
  ```

  O `.claude` está na lista por outra razão: é lá que vivem os worktrees das
  sessões, cada um com o seu `node_modules`. Medido em dez 2026: 279 MB que
  iriam para o Pi a cada deploy feito da pasta principal.

  E **confirmar que ele sobreviveu**, em vez de assumir que a exclusão pegou:
  `ssh <host> 'grep -c JWT_SECRET ~/flow/.env'` tem de dar 1.

  Regra geral: **o que só existe no servidor tem de ser excluído**, senão o
  `--delete` trata-o como lixo a limpar. Dentro de `~/flow/` isso é hoje o
  `.env`, `standby/` e as `data-antes-*`; confirma-se com `tar tzf backups/config-*.tar.gz`.

  Se acontecer outra vez, o segredo recupera-se de dois sítios, sem inventar um
  novo (um segredo novo invalida os tokens e põe toda a gente fora):
  `docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' flow-app`
  no contentor que ainda corre, ou o `config-*.tar.gz` do backup nocturno.
- `docker compose build` (sem `up`, ver acima) lançado destacado
  (`(setsid nohup … &)`), porque a ligação SSH cai e isso já me levou a
  reportar um deploy falhado que tinha corrido bem.
- **Capturar o `StartedAt` do contentor ANTES de lançar o build.** Capturá-lo
  depois já deixou um watcher à espera de uma mudança que já tinha acontecido.
- **O veredicto tem de ficar escrito no Pi**, não na ligação SSH. Um watcher
  que vive dentro de um `ssh` morre com ele — e a ligação ao Pi cai mesmo, a
  meio de um build. Lançar a comparação destacada a escrever para
  `/tmp/flow-deploy-verdict.txt` e depois ler o ficheiro: uma queda passa a
  custar uma reconexão em vez de todo o deploy.

### Confirmar, sempre

- Backup de produção **antes** (`sqlite3 .backup`, com `sudo` — a base é do
  root e o WAL exige escrita; nunca `cp`).
- SHA-256 do JS/CSS servido contra o build local.
- `comm -23` dos ids das tarefas contra o backup pré-deploy.
- `PRAGMA integrity_check`.
- Uma rota nova prova-se por **comparação**: 401 numa rota que existe, 404 numa
  inventada. Um 401 sozinho não prova nada.
- Migrações: confirmar o esquema, não o log — a linha de migração pode ainda
  não estar escrita quando se lê `docker logs`.

---

## Convenções do código

- Comentários e texto de interface em **pt-PT**. Os comentários explicam
  **porquê**, sobretudo quando o código parece estranho por uma razão.
- Tailwind v4, configuração em CSS (`@theme` em `src/index.css`). Não há
  `tailwind.config.js`.
- Escala de tipos fixa: `text-2xl` título, `text-lg` diálogo, `text-sm` corpo,
  `text-xs` secundário, `text-2xs` micro. Utilitários `ui-eyebrow` e `ui-chip`.
  Não inventar tamanhos.
- **Todas as escritas passam por `mutate()`** e todas as leituras por
  `createPoller()` (`src/lib/api.ts`). Um `fetchApi` cru reintroduz a corrida
  que fazia o ecrã saltar para trás.
- Migrações à mão em `setupDatabase()`: `PRAGMA table_info` + `ALTER TABLE`,
  sempre aditivas e idempotentes, colunas anuláveis.
- Apagar uma entidade tem de levar o que só existe dentro dela (subtarefas,
  comentários) ou ficam invisíveis e eternas.
- Espaços cifrados: título, descrição e comentários são cifrados no cliente. O
  servidor só vê criptograma — por isso a exportação para Markdown corre no
  browser.
- Uma conta que apareça em três ecrãs vive numa função só (`stepsOf` em
  `task-steps.ts`; `isDueOn` e `isOverdue` em `planning.ts`). Quando está
  escrita em três sítios, acaba por discordar.
- Sem juízo na interface: uma tarefa atrasada não é vermelha nem tem palavras
  de falha. Um prazo passado é âmbar, e a cor nunca carrega a informação
  sozinha — vem sempre uma palavra ao lado.
- O planeamento do dia (plano/extra, blocos, âncoras) saiu na v1.60.0. As
  colunas `planned`, `plannedFor`, `plannedAt`, `blockId` e `anchorFor` ficaram
  na base e as rotas `/api/blocks` no servidor, mas o cliente não as usa. Não
  construir nada em cima delas.
