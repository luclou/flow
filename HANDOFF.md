# Flow — contexto técnico para handoff de design

Documento para dar ao Claude Design antes de ele gerar código. Tudo aqui foi
lido do código em 8 de setembro de 2026, não é de memória.

## Stack

**React 19 SPA**, não é server-rendered. Um único processo Express serve a API e
os ficheiros estáticos na mesma origem (porta 3000), portanto não há CORS nem
uma segunda base URL.

| Camada | O quê |
|---|---|
| UI | React 19.0.1 + TypeScript 5.8 (strict) |
| Build | Vite 6.2 |
| Estilos | Tailwind CSS v4.1 (config-in-CSS, `@theme` em `src/index.css` — **não há `tailwind.config.js`**) |
| Router | react-router-dom 7.18 |
| Primitivas | Radix UI (dialog, dropdown-menu, popover, checkbox) via wrappers em `src/components/ui/` |
| Ícones | lucide-react |
| Animação | `motion` 12 (o pacote novo, não `framer-motion`) |
| Drag & drop | @hello-pangea/dnd 18, **com sensor de rato personalizado** (ver abaixo) |
| Datas | date-fns 4, locale `pt` |
| Servidor | Express 4 + SQLite (`sqlite3` + wrapper `sqlite`), JWT em `localStorage` |

Alias de import: `@` aponta para a **raiz do repo**, por isso os caminhos são
`@/src/lib/...` e não `@/lib/...`.

Idioma da interface: **português de Portugal**. Toda a copy visível é pt-PT.

## Tabela `tasks`

```sql
CREATE TABLE tasks (
  id          TEXT PRIMARY KEY,   -- string gerada na app, não autoincremento
  title       TEXT,
  description TEXT,
  status      TEXT,               -- "pending" | "doing" | "done"
  priority    INTEGER,            -- 1..4, 1 = mais alta; omitido → 4
  listId      TEXT,               -- "inbox" ou lists.id
  sectionId   TEXT,               -- NULL = sem secção
  ownerId     TEXT,               -- users.uid
  dueDate     INTEGER,            -- epoch ms, NULL se sem data
  "order"     INTEGER,            -- posição manual; aspas obrigatórias, é palavra reservada
  createdAt   INTEGER,            -- epoch ms
  updatedAt   INTEGER,
  labels      TEXT,               -- array JSON de labels.id, guardado como string
  parentId    TEXT,               -- subtarefas
  assigneeId  TEXT,               -- contacts.id
  requesterId TEXT,               -- contacts.id
  reference   TEXT                -- texto livre: assunto de email ou URL
);
```

Tipo TypeScript correspondente em `src/types.ts`:

```ts
export interface Task {
  id: string;
  title: string;
  description: string;
  status: "pending" | "doing" | "done";
  priority: number;              // 1 a 4 (1 é a mais alta)
  listId: string;
  sectionId: string | null;
  ownerId: string;
  dueDate: number | null;
  order: number;
  createdAt: number;
  updatedAt: number;
  labels: string[];              // IDs; o servidor faz JSON.parse/stringify
  parentId: string | null;
  assigneeId?: string | null;
  requesterId?: string | null;
  reference?: string | null;
}
```

Outras tabelas: `users`, `allowed_users`, `lists` (com `encrypted`, `encSalt`,
`encCheck`), `sections`, `labels`, `contacts`. Sem chaves estrangeiras
declaradas e sem índices além das PK — o volume é de uma pessoa.

**Migrações** são feitas à mão no arranque em `server.ts` (`setupDatabase`):
lê-se `PRAGMA table_info`, e se a coluna não existir corre-se um
`ALTER TABLE ... ADD COLUMN`. Não há ferramenta de migrações. Colunas novas têm
de ser sempre nullable ou ter default, porque as linhas existentes não são
reescritas.

## API

REST, mesma origem, `Authorization: Bearer <jwt>`. Rotas existentes:

```
GET/POST         /api/tasks          PUT/DELETE /api/tasks/:id
GET/POST         /api/lists          PUT/DELETE /api/lists/:id
GET/POST         /api/sections       PUT/DELETE /api/sections/:id
GET/POST         /api/labels         DELETE     /api/labels/:id
GET/POST         /api/contacts       PUT/DELETE /api/contacts/:id
GET              /api/contacts/search
GET              /api/auth/me        POST /api/auth/login, /api/auth/register
GET/POST         /api/admin/users    DELETE /api/admin/users/:id
GET              /api/health
```

## Três coisas que partem se forem ignoradas

Se o código gerado tocar em dados, tem de respeitar isto. São armadilhas reais,
todas já pagas uma vez.

### 1. Barreira de escrita em `src/lib/api.ts`

Não há websockets: cada `subscribeToX` é um **poll de 5 s**. Uma resposta que
saiu antes de uma escrita local podia aterrar depois dela e apagá-la
silenciosamente (o kanban a saltar para lista, uma tarefa a desmarcar-se
sozinha). A solução foi um `writeEpoch` a nível de módulo: `createPoller` marca
cada resposta com a época em que foi pedida e **descarta** as de época velha, e
`mutate()` agenda um refresh com debounce.

> **Endpoint novo → tem de passar por `createPoller` (leitura) e `mutate()`
> (escrita).** Um `fetchApi` de escrita à solta reintroduz a race.

### 2. Espaços de trabalho cifrados (v1.6.0)

Uma lista pode ter `encrypted: true`. Nesse caso `title` e `description` são
cifrados **no browser** com uma passphrase que o servidor nunca vê; `dueDate`,
`priority`, `labels` e `reference` ficam em claro (metadados, mesmo
compromisso do Signal/Bitwarden).

- Chaves vivem em memória, por sessão, em `src/lib/encryption-provider.tsx`
  (`useEncryption()`). Um reload volta a trancar tudo.
- `src/lib/task-crypto.ts` tem `encryptTaskFields` (antes de escrever) e
  `decryptTasksForDisplay` (depois de ler). Uma lista trancada mostra um
  placeholder, não o ciphertext.

> Qualquer ecrã novo que **leia** títulos/descrições tem de passar por
> `decryptTasksForDisplay`, e qualquer um que **escreva** por
> `encryptTaskFields`. Caso contrário mostra ciphertext ou grava texto em claro
> num espaço que devia ser cifrado.

### 3. Sensor de rato do drag & drop

`@hello-pangea/dnd` fixa um limiar de 5 px e não o expõe; qualquer clique com
5 px de deriva era engolido e os cartões pareciam mortos. `src/lib/dnd-mouse-sensor.ts`
substitui **só** o sensor do rato, com 12 px:

```tsx
<DragDropContext
  onDragEnd={...}
  enableDefaultSensors={false}
  sensors={[useTolerantMouseSensor, useKeyboardSensor, useTouchSensor]}
/>
```

Um `DragDropContext` novo deve copiar estas três linhas, ou volta a ter o bug.

## Sistema de desenho — usar, não reinventar

- **Primária/CTA**: `slate-900` (`hover:slate-800`), via a variante `default` do
  `Button`. Não introduzir `bg-blue-600`/`bg-indigo-600` por botão.
- **Acento**: azul (`blue-600/500/100`) para links, activo e foco.
- **Neutro**: `slate` em todo o lado. **Perigo**: `red-600`.
- **Raios**: botões e inputs `rounded-lg`; cartões `rounded-xl`; secções
  grandes `rounded-2xl`.
- **Escala de tipos** (definida em `src/index.css`, não inventar tamanhos):
  `text-2xl` título de página · `text-lg` diálogo e cabeçalho · `text-base`
  título de cartão · `text-sm` corpo · `text-xs` secundário · `text-2xs`
  (token de 11 px) micro.
- Duas utilidades partilhadas: `ui-eyebrow` (rótulos maiúsculos) e `ui-chip`.
- **Tipo de letra**: a do sistema (`-apple-system`/`Segoe UI`). Não há webfont e
  não se deve acrescentar nenhuma.
- **Tema escuro** é opt-in por classe `.dark` no `<html>` (`@custom-variant`),
  não por `prefers-color-scheme`. Todo o CSS novo precisa das variantes `dark:`.
- Sinais visuais da tarefa em `src/lib/task-visuals.ts`: a prioridade pinta o
  rebordo, a data de hoje acende um halo dourado por fora.

## Onde encaixar uma secção nova

1. Componente em `src/components/views/`.
2. Rota em `src/App.tsx` (as rotas existentes são `/inbox`, `/today`,
   `/contacts`, `/labels`, `/settings`, `/admin`, `/list/:listId`, `/changelog`).
   Todas menos `/changelog` são envolvidas pelo `AppLayout`.
3. Entrada na barra lateral em `src/components/layout/AppLayout.tsx`.
4. Se precisar de dados novos: coluna via `ALTER TABLE` no arranque + rota no
   `server.ts` + `createPoller`/`mutate` no `api.ts`.

## Restrições de execução

Corre num **Raspberry Pi 2 B** com Docker, atrás de um túnel Cloudflare. Duas
consequências para o código gerado:

- O `dist/` é construído no Mac e enviado — o Pi não aguenta vite/esbuild.
- CPU fraco. Abrir um kanban já dispara 4 pollers ao mesmo tempo. Convém evitar
  desenhos que multipliquem subscrições ou re-renders por linha.

Há um changelog visível para o utilizador em `src/lib/changelog.ts`; toda a
alteração que se veja leva lá uma entrada em pt-PT, no mesmo commit.
