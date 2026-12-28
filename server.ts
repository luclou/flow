import express from "express";
import path from "path";
import fs from "fs";
import sqlite3 from "sqlite3";
import { open } from "sqlite";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "crypto";
import nodemailer from "nodemailer";
import { buildIcs } from "./src/lib/ics";

const IS_PRODUCTION = process.env.NODE_ENV === "production";

/**
 * O código é público, e com ele estes dois valores: o de desenvolvimento e o
 * do .env.example. Quem os conhecesse assinava sessões de qualquer conta, por
 * isso em produção o servidor recusa-se a arrancar com eles em vez de avisar.
 */
const DEV_JWT_SECRET = "super_secret_key_123";
const PUBLIC_SECRETS = [DEV_JWT_SECRET, "change_me_generate_with_openssl_rand_hex_32"];
const JWT_SECRET = process.env.JWT_SECRET || DEV_JWT_SECRET;
if (IS_PRODUCTION && PUBLIC_SECRETS.includes(JWT_SECRET)) {
  console.error("JWT_SECRET em falta ou com um valor de exemplo. Gere um com: openssl rand -hex 32");
  process.exit(1);
}

/**
 * Quem administra esta instalação: pode registar-se sem convite e convida os
 * outros. Vem do ambiente e não do código, senão a mesma pessoa era
 * administradora de todas as instalações da Flow.
 */
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const isAdminEmail = (email: string) => ADMIN_EMAIL !== "" && email === ADMIN_EMAIL;

/**
 * O último dia em que os blocos de cada utilizador foram libertados. Em memória
 * de propósito: se o processo reiniciar, a varredura corre outra vez e não faz
 * mal nenhum — é idempotente.
 */
const lastBlockSweep = new Map<string, number>();

const DB_PATH = process.env.DB_PATH || "./database.sqlite";

async function setupDatabase() {
  const db = await open({
    filename: DB_PATH,
    driver: sqlite3.Database,
  });

  // WAL lets reads and writes happen concurrently; busy_timeout makes writers
  // wait instead of throwing SQLITE_BUSY under the app's frequent polling.
  await db.exec(`PRAGMA journal_mode = WAL;`);
  await db.exec(`PRAGMA busy_timeout = 5000;`);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      uid TEXT PRIMARY KEY,
      email TEXT UNIQUE,
      password TEXT,
      displayName TEXT,
      photoURL TEXT,
      isAdmin BOOLEAN DEFAULT 0,
      createdAt INTEGER
    );
    CREATE TABLE IF NOT EXISTS allowed_users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE,
      addedAt INTEGER
    );
    CREATE TABLE IF NOT EXISTS lists (
      id TEXT PRIMARY KEY,
      name TEXT,
      ownerId TEXT,
      color TEXT,
      icon TEXT,
      workspaceId TEXT,
      viewType TEXT,
      createdAt INTEGER,
      encrypted BOOLEAN DEFAULT 0,
      encSalt TEXT,
      encCheck TEXT
    );
    CREATE TABLE IF NOT EXISTS sections (
      id TEXT PRIMARY KEY,
      name TEXT,
      listId TEXT,
      ownerId TEXT,
      "order" INTEGER
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT,
      description TEXT,
      status TEXT,
      priority INTEGER,
      listId TEXT,
      sectionId TEXT,
      ownerId TEXT,
      dueDate INTEGER,
      "order" INTEGER,
      createdAt INTEGER,
      updatedAt INTEGER,
      labels TEXT, -- JSON array
      parentId TEXT,
      assigneeId TEXT,
      requesterId TEXT,
      reference TEXT
    );
    CREATE TABLE IF NOT EXISTS labels (
      id TEXT PRIMARY KEY,
      name TEXT,
      color TEXT,
      ownerId TEXT
    );
    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      name TEXT,
      email TEXT,
      avatarUrl TEXT,
      ownerId TEXT,
      createdAt INTEGER
    );
  `);

  // Create default admin user if allowed users is empty
  const taskColumns = await db.all(`PRAGMA table_info(tasks)`);
  if (!taskColumns.some((c: any) => c.name === "reference")) {
    await db.exec(`ALTER TABLE tasks ADD COLUMN reference TEXT`);
    console.log("migração: coluna tasks.reference adicionada");
  }

  // O link do calendário para subscrever (Outlook, Google, iPhone). Uma linha
  // por pessoa, criada só quando ela pede o link.
  await db.exec(`
    CREATE TABLE IF NOT EXISTS calendar_feeds (
      uid TEXT PRIMARY KEY,
      token TEXT UNIQUE NOT NULL,
      deadlines INTEGER DEFAULT 0,
      createdAt INTEGER
    );
  `);

  // Os links para repor a palavra-passe. Guarda-se só o hash do token: quem
  // lesse a base (um backup esquecido, por exemplo) não ficava com links que
  // abrem contas. Usar um link apaga a linha, e é isso que o torna de uso único.
  await db.exec(`
    CREATE TABLE IF NOT EXISTS password_resets (
      tokenHash TEXT PRIMARY KEY,
      uid TEXT NOT NULL,
      expiresAt INTEGER NOT NULL,
      createdAt INTEGER
    );
  `);

  // A versão das sessões de cada pessoa, que vai dentro do JWT. Mudar a
  // palavra-passe incrementa-a, e os tokens antigos — de outros dispositivos,
  // ou de quem tivesse entrado sem autorização — deixam de servir. Anulável:
  // sem valor conta como 0, que é também o que traz um token emitido antes
  // disto, por isso ninguém perde a sessão com a migração.
  const userColumns = await db.all(`PRAGMA table_info(users)`);
  if (!userColumns.some((c: any) => c.name === "tokenVersion")) {
    await db.exec(`ALTER TABLE users ADD COLUMN tokenVersion INTEGER`);
    console.log("migração: coluna users.tokenVersion adicionada");
  }

  const listColumns = await db.all(`PRAGMA table_info(lists)`);
  if (!listColumns.some((c: any) => c.name === "encrypted")) {
    await db.exec(`
      ALTER TABLE lists ADD COLUMN encrypted BOOLEAN DEFAULT 0;
      ALTER TABLE lists ADD COLUMN encSalt TEXT;
      ALTER TABLE lists ADD COLUMN encCheck TEXT;
    `);
    console.log("migração: colunas lists.encrypted/encSalt/encCheck adicionadas");
  }

  // Roda de responsabilidade: área (fatia) e grau de responsabilidade (anel).
  // Ambas nullable — uma tarefa sem elas fica na bandeja "por classificar", e
  // não há regra automática que as preencha (decisão do utilizador).
  if (!taskColumns.some((c: any) => c.name === "areaId")) {
    await db.exec(`
      ALTER TABLE tasks ADD COLUMN areaId TEXT;
      ALTER TABLE tasks ADD COLUMN responsibility INTEGER;
    `);
    console.log("migração: colunas tasks.areaId/responsibility adicionadas");
  }

  // A free-text note under a section's name: what the column is for, a limit,
  // a convention. Nullable, so existing sections are untouched.
  const sectionColumns = await db.all(`PRAGMA table_info(sections)`);
  if (!sectionColumns.some((c: any) => c.name === "description")) {
    await db.exec(`ALTER TABLE sections ADD COLUMN description TEXT`);
    console.log("migração: coluna sections.description adicionada");
  }
  // Coluna de espera: o trabalho que está com outra pessoa. Os cartões dela
  // dizem de quem se espera e quando fazer follow-up, em vez de alarmar a vermelho.
  // As secções que já se chamavam assim são marcadas UMA vez, ao criar a
  // coluna — depois disso a marca é do utilizador, e desligá-la fica desligado.
  if (!sectionColumns.some((c: any) => c.name === "waiting")) {
    await db.exec(`ALTER TABLE sections ADD COLUMN waiting INTEGER`);
    const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    const all = await db.all(`SELECT id, name FROM sections`);
    const named = all.filter((s: any) => /^(a |em )?espera$/.test(fold(s.name ?? "")));
    for (const s of named) await db.run(`UPDATE sections SET waiting = 1 WHERE id = ?`, [s.id]);
    console.log(`migração: coluna sections.waiting adicionada (${named.length} marcadas)`);
  }

  // Modo Planeamento vs Execução. `planned` guarda se a tarefa entrou no dia
  // de propósito ou reactivamente; `plannedFor` o DIA a que foi atribuída, que
  // é o que permite ao plano de hoje não herdar o que ficou de ontem; e
  // `plannedAt` o instante, só para auditoria.
  if (!taskColumns.some((c: any) => c.name === "planned")) {
    await db.exec(`
      ALTER TABLE tasks ADD COLUMN planned INTEGER;
      ALTER TABLE tasks ADD COLUMN plannedFor INTEGER;
      ALTER TABLE tasks ADD COLUMN plannedAt INTEGER;
    `);
    console.log("migração: colunas tasks.planned/plannedFor/plannedAt adicionadas");
  }

  /**
   * Comentários de uma tarefa: o registo do que foi acontecendo enquanto ela
   * esteve aberta. Separados da descrição de propósito — a descrição diz o que
   * a tarefa é, os comentários dizem o que se passou, e misturar as duas coisas
   * num campo só faz perder as duas.
   *
   * `body` é cifrado quando a tarefa vive num espaço cifrado, com a mesma chave
   * do título: um comentário costuma dizer mais do que o nome da tarefa, e
   * deixá-lo em claro esvaziava a cifra.
   */
  await db.exec(`
    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      taskId TEXT,
      body TEXT,
      ownerId TEXT,
      createdAt INTEGER,
      updatedAt INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_comments_task ON comments(taskId);
  `);

  /**
   * Ligações entre tarefas do mesmo espaço.
   *
   * Uma ligação não tem dono nem direcção: A–B é exactamente a mesma coisa que
   * B–A. Para isso não precisar de ser lembrado em cada consulta, o par é
   * guardado sempre ORDENADO (o id menor em `taskId`), e o índice único trata
   * do resto — ligar duas vezes as mesmas tarefas, em qualquer ordem, dá
   * sempre a mesma linha. Sem essa normalização, o mesmo par podia existir
   * duas vezes e apagar um lado deixava o outro para trás.
   */
  await db.exec(`
    CREATE TABLE IF NOT EXISTS links (
      id TEXT PRIMARY KEY,
      taskId TEXT,
      linkedTaskId TEXT,
      ownerId TEXT,
      createdAt INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_links_pair ON links(ownerId, taskId, linkedTaskId);
    CREATE INDEX IF NOT EXISTS idx_links_task ON links(taskId);
    CREATE INDEX IF NOT EXISTS idx_links_linked ON links(linkedTaskId);
  `);

  /**
   * Blocos: os pedaços em que o dia está dividido na agenda ("Manhã", "Tarde").
   * `totalMinutes` é quanto tempo o bloco tem, `perTaskMinutes` o que se conta
   * por cada tarefa que lá entra — é a multiplicação dos dois que diz se o
   * bloco tem folga, está cheio ou sobrealocado.
   */
  await db.exec(`
    CREATE TABLE IF NOT EXISTS blocks (
      id TEXT PRIMARY KEY,
      name TEXT,
      totalMinutes INTEGER,
      perTaskMinutes INTEGER,
      instructions TEXT,
      ownerId TEXT,
      "order" INTEGER,
      createdAt INTEGER
    );
  `);

  const blockColumns = await db.all(`PRAGMA table_info(blocks)`);
  if (blockColumns.length > 0 && !blockColumns.some((c: any) => c.name === "instructions")) {
    await db.exec(`ALTER TABLE blocks ADD COLUMN instructions TEXT`);
    console.log("migração: coluna blocks.instructions adicionada");
  }
  // A secção que um bloco recebe: no planeamento, acrescentar uma tarefa
  // dessa secção põe-na logo neste bloco. Vários blocos podem receber a mesma
  // secção: enchem-se pela ordem dos blocos (ver o planeamento).
  if (blockColumns.length > 0 && !blockColumns.some((c: any) => c.name === "sectionId")) {
    await db.exec(`ALTER TABLE blocks ADD COLUMN sectionId TEXT`);
    console.log("migração: coluna blocks.sectionId adicionada");
  }

  if (!taskColumns.some((c: any) => c.name === "blockId")) {
    await db.exec(`ALTER TABLE tasks ADD COLUMN blockId TEXT`);
    console.log("migração: coluna tasks.blockId adicionada");
  }

  /**
   * Quando a tarefa foi dada por concluída.
   *
   * Nasce NULL em todas, incluindo nas que já estão fechadas. O `updatedAt`
   * parecia servir de substituto e não serve: é carimbado por qualquer
   * escrita, e reordenar subtarefas reescreve a `order` de todas as irmãs no
   * mesmo segundo — uma subtarefa fechada há uma semana ficava a dizer que
   * tinha sido feita hoje. Preencher a coluna nova a partir dele era importar
   * essa mentira para dentro dela; mais vale não saber. A partir daqui, sabe-se.
   */
  if (!taskColumns.some((c: any) => c.name === "completedAt")) {
    await db.exec(`ALTER TABLE tasks ADD COLUMN completedAt INTEGER`);
    console.log("migração: coluna tasks.completedAt adicionada");
  }

  /**
   * Objetivos: o que se pretende atingir, e o contexto de uma série de tarefas.
   * Ver o comentário longo em src/types.ts para o desenho; aqui fica só o que é
   * da base.
   *
   * Um objetivo NÃO contém tarefas — as tarefas apontam para ele, como já
   * apontam para uma área. Uma segunda árvore por cima das subtarefas
   * confundiria as duas, e a conta de "quanto está feito" seria uma mentira
   * precisa: as tarefas que faltam podem ser as difíceis.
   *
   * ISTO CHAMOU-SE `matters` DURANTE UM DIA, e nunca chegou a produção — só
   * bases de desenvolvimento passaram por lá. As duas renomeações estão
   * guardadas por existência das tabelas e não por número de versão, e por
   * isso são idempotentes e inofensivas onde não se aplicam: numa base que
   * nunca viu `matters` nada disto corre.
   */
  const tableExists = async (name: string) =>
    !!(await db.get(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, [name]));

  if ((await tableExists("matters")) && !(await tableExists("goals"))) {
    await db.exec(`ALTER TABLE matters RENAME TO goals`);
    console.log("migração: tabela matters renomeada de volta para goals");
  }

  await db.exec(`
    CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY,
      name TEXT,
      why TEXT,
      areaId TEXT,
      horizon TEXT,
      status TEXT,
      ownerId TEXT,
      "order" INTEGER,
      createdAt INTEGER,
      closedAt INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_goals_owner ON goals(ownerId);
  `);

  const goalColumns = await db.all(`PRAGMA table_info(goals)`);
  for (const [col, decl] of [
    ["dueDate", "INTEGER"],
    ["requesterId", "TEXT"],
    ["reference", "TEXT"],
    ["waitingOnId", "TEXT"],
    ["waitingSince", "INTEGER"],
    ["note", "TEXT"],
    ["noteAt", "INTEGER"],
  ] as const) {
    if (!goalColumns.some((c: any) => c.name === col)) {
      await db.exec(`ALTER TABLE goals ADD COLUMN ${col} ${decl}`);
      console.log(`migração: coluna goals.${col} adicionada`);
    }
  }

  // `nextStepId` existiu durante umas horas para fixar o próximo passo à mão.
  // Arrastar o passo para o topo diz a mesma coisa e é o gesto que o
  // utilizador já esperava ter, por isso ficou só a ordem (tasks.goalOrder).
  // Esta coluna nunca saiu de desenvolvimento.
  if (goalColumns.some((c: any) => c.name === "nextStepId")) {
    await db.exec(`ALTER TABLE goals DROP COLUMN nextStepId`);
    console.log("migração: coluna goals.nextStepId removida (substituída por tasks.goalOrder)");
  }

  // Vocabulário antigo → novo. Idempotente por construção: depois de correr
  // uma vez já não há linhas com os valores antigos.
  //
  // `espera` manteve o nome mas mudou de sentido — era "pausei isto", passa a
  // ser "está com alguém" — e é por isso que não leva UPDATE nenhum. E
  // `conseguido` sobreviveu às duas mudanças de vocabulário: o UPDATE a partir
  // de `resolvido` existe só para as bases que apanharam o nome do meio.
  await db.run(`UPDATE goals SET status = 'aberto' WHERE status = 'activo'`);
  await db.run(`UPDATE goals SET status = 'conseguido' WHERE status = 'resolvido'`);
  await db.run(`UPDATE goals SET status = 'arquivado' WHERE status = 'posto-de-lado'`);

  if (!taskColumns.some((c: any) => c.name === "goalId")) {
    if (taskColumns.some((c: any) => c.name === "matterId")) {
      await db.exec(`ALTER TABLE tasks RENAME COLUMN matterId TO goalId`);
      console.log("migração: coluna tasks.matterId renomeada de volta para goalId");
    } else {
      await db.exec(`ALTER TABLE tasks ADD COLUMN goalId TEXT`);
      console.log("migração: coluna tasks.goalId adicionada");
    }
  }

  if (!taskColumns.some((c: any) => c.name === "goalOrder")) {
    await db.exec(`ALTER TABLE tasks ADD COLUMN goalOrder INTEGER`);
    console.log("migração: coluna tasks.goalOrder adicionada");
  }

  // Tipo da tarefa: atómica (`mono`) ou feita de passos (`multi`). As que já
  // existiam ficam com o tipo que o que têm indica — com subtarefas, `multi`;
  // sem elas, `mono`. O UPDATE corre sobre o que ainda é NULL e não só quando a
  // coluna acaba de ser criada, para que uma migração interrompida a meio se
  // complete no arranque seguinte; num arranque normal não apanha nenhuma linha.
  if (!taskColumns.some((c: any) => c.name === "kind")) {
    await db.exec(`ALTER TABLE tasks ADD COLUMN kind TEXT`);
    console.log("migração: coluna tasks.kind adicionada");
  }
  const kindBackfill = await db.run(`
    UPDATE tasks SET kind = CASE
      WHEN parentId IS NULL AND EXISTS (SELECT 1 FROM tasks c WHERE c.parentId = tasks.id) THEN 'multi'
      ELSE 'mono'
    END
    WHERE kind IS NULL
  `);
  if (kindBackfill.changes) console.log(`migração: tipo atribuído a ${kindBackfill.changes} tarefas`);

  // Uma subtarefa que era uma tarefa independente e foi posta dentro de outra
  // ("Mover para dentro de…"). Só serve para a deixar voltar a ser
  // independente mais tarde — e é por isso que se marca: um passo criado já
  // como passo não tem para onde voltar.
  if (!taskColumns.some((c: any) => c.name === "movedIn")) {
    await db.exec(`ALTER TABLE tasks ADD COLUMN movedIn INTEGER`);
    console.log("migração: coluna tasks.movedIn adicionada");
  }

  // O prazo: até quando a tarefa TEM de estar feita, quase sempre porque
  // alguém de fora o disse. Fica ao lado do `dueDate`, que passa a ler-se como
  // "quando a planeio fazer" — o plano do dia continua a viver só desse. Nulo
  // na maioria: nem toda a tarefa tem um prazo, e inventar um era mentir.
  if (!taskColumns.some((c: any) => c.name === "deadline")) {
    await db.exec(`ALTER TABLE tasks ADD COLUMN deadline INTEGER`);
    console.log("migração: coluna tasks.deadline adicionada");
  }

  // A âncora do dia: a única tarefa que TEM de acontecer, escolhida no
  // planeamento. Guarda o dia (meia-noite) e não um sim/não, para a âncora de
  // ontem não continuar a sê-lo hoje sem ninguém a escolher de novo.
  if (!taskColumns.some((c: any) => c.name === "anchorFor")) {
    await db.exec(`ALTER TABLE tasks ADD COLUMN anchorFor INTEGER`);
    console.log("migração: coluna tasks.anchorFor adicionada");
  }

  // Subtarefas deixadas noutro espaço quando a mãe mudou de sítio — mudar de
  // espaço não as levava. O ecrã procura-as no espaço da mãe, por isso
  // deixavam de aparecer. Só se reparam entre espaços sem cifra: as cifradas
  // teriam de ser re-cifradas, e o servidor não tem as chaves (não há nenhuma
  // destas em produção). Idempotente: depois de reparadas, não há o que mudar.
  const strayed = await db.run(`
    UPDATE tasks SET
      listId = (SELECT p.listId FROM tasks p WHERE p.id = tasks.parentId),
      sectionId = (SELECT p.sectionId FROM tasks p WHERE p.id = tasks.parentId)
    WHERE parentId IS NOT NULL
      AND listId IS NOT (SELECT p.listId FROM tasks p WHERE p.id = tasks.parentId)
      AND EXISTS (SELECT 1 FROM tasks p WHERE p.id = tasks.parentId)
      AND listId NOT IN (SELECT id FROM lists WHERE encrypted = 1)
      AND (SELECT p.listId FROM tasks p WHERE p.id = tasks.parentId) NOT IN (SELECT id FROM lists WHERE encrypted = 1)
  `);
  if (strayed.changes) console.log(`migração: ${strayed.changes} subtarefas devolvidas ao espaço da mãe`);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS areas (
      id TEXT PRIMARY KEY,
      name TEXT,
      color TEXT,
      ownerId TEXT,
      "order" INTEGER,
      createdAt INTEGER
    );
  `);

  // Principal e Backlog deixaram de ser espaços como os outros: ganharam
  // funcionalidades próprias e passam a fazer parte da aplicação. `slug` é a
  // única fonte de verdade disso — não-nulo quer dizer "do sistema", e é também
  // o endereço (/principal, /backlog). Duas colunas separadas para classificar
  // e para encaminhar podiam divergir; esta não pode.
  if (!listColumns.some((c: any) => c.name === "slug")) {
    await db.exec(`ALTER TABLE lists ADD COLUMN slug TEXT`);
    console.log("migração: coluna lists.slug adicionada");
  }

  // A rede de segurança contra duplicados. ensureSystemLists corre a cada
  // listagem e a app tem vários pollers: no primeiro arranque, dois pedidos
  // simultâneos chegaram a criar um "Principal" a mais — um adoptou o que já
  // existia, e o outro, ao procurar por nome, já não o encontrou (o slug tinha
  // acabado de ser posto) e criou outro. O índice torna isso impossível,
  // independentemente do que o código tente.
  await db.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_lists_owner_slug ON lists(ownerId, slug) WHERE slug IS NOT NULL`,
  );

  const allowedCount = await db.get(`SELECT COUNT(*) as c FROM allowed_users`);
  if (allowedCount.c === 0) {
    if (ADMIN_EMAIL) {
      await db.run(`INSERT INTO allowed_users (id, email, addedAt) VALUES (?, ?, ?)`, ["default", ADMIN_EMAIL, Date.now()]);
    } else {
      console.warn("ADMIN_EMAIL por definir: ninguém se pode registar nesta instalação.");
    }
  }

  return db;
}

/** Os espaços que são parte da aplicação, com as colunas de origem. */
const SYSTEM_LISTS: { slug: string; name: string; viewType: "list" | "kanban"; sections: string[] }[] = [
  { slug: "principal", name: "Principal", viewType: "kanban", sections: ["Backlog da semana", "Despachar", "Focar", "À Espera"] },
  { slug: "backlog", name: "Backlog", viewType: "kanban", sections: ["Por começar", "Despachar", "Focar"] },
  // O que não é para agora mas não se quer perder. Uma lista simples e sem
  // colunas: é um sítio para pousar, não para gerir.
  { slug: "um-dia", name: "Um dia/Talvez", viewType: "list", sections: [] },
];

/**
 * Garante que cada utilizador tem os espaços do sistema, sem nunca duplicar o
 * que já existe: primeiro procura pelo slug, depois adopta um espaço que já
 * tenha o nome (é o caso desta base de dados, onde ambos foram criados à mão),
 * e só cria de raiz se não houver nenhum. Idempotente — corre a cada listagem.
 */
async function ensureSystemLists(db: any, ownerId: string) {
  // Uma contagem em vez de uma cache de processo: é igualmente barata (a
  // coluna está indexada) e nunca fica desactualizada. Com cache, apagar as
  // linhas por fora deixava o processo a achar para sempre que existiam.
  const have = await db.get(
    "SELECT count(*) AS c FROM lists WHERE ownerId = ? AND slug IS NOT NULL",
    [ownerId],
  );
  if (have?.c === SYSTEM_LISTS.length) return;

  for (const spec of SYSTEM_LISTS) {
    const bySlug = await db.get("SELECT id FROM lists WHERE ownerId = ? AND slug = ?", [ownerId, spec.slug]);
    if (bySlug) continue;

    const byName = await db.get(
      "SELECT id FROM lists WHERE ownerId = ? AND name = ? AND (slug IS NULL OR slug = '')",
      [ownerId, spec.name],
    );
    if (byName) {
      await db.run("UPDATE lists SET slug = ? WHERE id = ?", [spec.slug, byName.id]);
      console.log(`espaço "${spec.name}" adoptado como do sistema (slug ${spec.slug})`);
      continue;
    }

    const id = generateId();
    try {
      await db.run(
        "INSERT INTO lists (id, name, ownerId, viewType, createdAt, slug) VALUES (?, ?, ?, ?, ?, ?)",
        [id, spec.name, ownerId, spec.viewType, Date.now(), spec.slug],
      );
    } catch (err: any) {
      // O índice único recusou: outro pedido criou-o entretanto. Nada a fazer,
      // e sobretudo nada de secções órfãs de uma lista que não chegou a existir.
      if (String(err?.message || "").includes("UNIQUE")) continue;
      throw err;
    }
    let order = 0;
    for (const name of spec.sections) {
      await db.run('INSERT INTO sections (id, name, listId, ownerId, "order") VALUES (?, ?, ?, ?, ?)',
        [generateId(), name, id, ownerId, order]);
      order += 1000;
    }
    console.log(`espaço do sistema "${spec.name}" criado`);
  }
}

function generateId() {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

// Wraps an async route handler so a rejected promise is forwarded to the error
// handler instead of leaving the request hanging (Express 4 does not catch these).
type AsyncHandler = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) => Promise<unknown>;
const ah =
  (fn: AsyncHandler) =>
  (req: express.Request, res: express.Response, next: express.NextFunction) =>
    Promise.resolve(fn(req, res, next)).catch(next);

// Minimal in-memory rate limiter (no external dependency). Keyed by client IP;
// used to throttle brute-force attempts on the auth endpoints. Resets on restart.
const RL_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RL_MAX_ATTEMPTS = 10; // per window, per IP
const rlHits = new Map<string, { count: number; first: number }>();

// Periodically drop expired entries so the map does not grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [key, rec] of rlHits) {
    if (now - rec.first > RL_WINDOW_MS) rlHits.delete(key);
  }
}, RL_WINDOW_MS).unref();

/**
 * A quem se contam as tentativas. Em IPv6 conta a rede /64 e não a morada:
 * cada casa recebe uma /64 inteira, e mudando de morada a cada pedido o limite
 * não limitava nada.
 */
const rateLimitKey = (ip: string | undefined) => {
  if (!ip) return "unknown";
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const groups = [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill("0"), ...end];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
};

const authRateLimit = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const key = rateLimitKey(req.ip);
  const now = Date.now();
  const rec = rlHits.get(key);
  if (!rec || now - rec.first > RL_WINDOW_MS) {
    rlHits.set(key, { count: 1, first: now });
    return next();
  }
  rec.count++;
  if (rec.count > RL_MAX_ATTEMPTS) {
    res.status(429).json({ error: "Demasiadas tentativas. Tenta novamente mais tarde." });
    return;
  }
  next();
};

// --- Sessões e palavra-passe ---

const MIN_PASSWORD_LENGTH = 8;
const RESET_TTL_MS = 60 * 60 * 1000; // pedido pela própria pessoa: 1 hora
const ADMIN_RESET_TTL_MS = 24 * 60 * 60 * 1000; // gerado pelo admin e passado à mão: 24 horas
// Um "esqueci-me" repetido não manda outro email dentro deste intervalo: sem
// isto, quem soubesse uma morada podia enchê-la de emails a partir de vários IPs.
const RESET_COOLDOWN_MS = 2 * 60 * 1000;

/** `tv` é a versão das sessões (ver users.tokenVersion e o authMiddleware). */
const signSession = (user: { uid: string; email: string; isAdmin: any; tokenVersion?: number | null }) =>
  jwt.sign({ uid: user.uid, email: user.email, isAdmin: !!user.isAdmin, tv: user.tokenVersion ?? 0 }, JWT_SECRET, {
    expiresIn: "30d",
  });

const hashResetToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * O envio de email, só para os links de repor a palavra-passe. Conta como
 * configurado apenas com SMTP_HOST *e* APP_URL: o link de um email tem de
 * partir de uma morada fixa, e nunca do cabeçalho Host do pedido — esse
 * escreve-o quem pede, e um "esqueci-me" com outro Host mandava à vítima um
 * link verdadeiro a apontar para um sítio alheio.
 */
const APP_URL = (process.env.APP_URL || "").replace(/\/+$/, "");
const SMTP_PORT = Number(process.env.SMTP_PORT) || 587;
const mailer =
  process.env.SMTP_HOST && APP_URL
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: SMTP_PORT,
        secure: SMTP_PORT === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      })
    : null;
if (process.env.SMTP_HOST && !APP_URL) {
  console.warn("SMTP_HOST sem APP_URL: os emails para repor a palavra-passe ficam desligados.");
}

/** Devolve false quando não há email configurado — quem chama decide o que fazer ao link. */
const sendResetEmail = async (to: string, link: string, validFor: string) => {
  if (!mailer) return false;
  await mailer.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject: "Repor a palavra-passe da Flow",
    text: [
      `Foi pedido para repor a palavra-passe da conta ${to} na Flow.`,
      "",
      "Para escolher uma nova, abra este link:",
      link,
      "",
      `O link só serve uma vez e é válido durante ${validFor}.`,
      "Se não foi você que pediu, pode ignorar este email: a palavra-passe atual continua a funcionar.",
    ].join("\n"),
  });
  return true;
};

async function startServer() {
  const db = await setupDatabase();
  const app = express();
  const PORT = 3000;

  // O cloudflared corre no Pi e fala com o contentor pela porta publicada, por
  // isso chega com a morada da rede do Docker (172.16.0.0/12) e não com a de
  // loopback. Só com "loopback" todos os visitantes contavam como um: dez
  // tentativas de um estranho fechavam a entrada a toda a gente. Quem vem
  // direto da rede local traz a sua morada, e o X-Forwarded-For dele não conta.
  app.set("trust proxy", process.env.TRUST_PROXY || "loopback, 172.16.0.0/12");
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    // Só por https: na rede local a app também se abre por http.
    if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=15552000");
    next();
  });

  app.use(express.json());

  // --- Escritas idempotentes ---
  // Num POST que se perde na rede não se sabe se chegou: o cliente volta a
  // tentar, e sem isto uma tarefa criada no comboio podia ficar duplicada. O
  // cliente manda a mesma Idempotency-Key em todas as tentativas; a primeira
  // corre, as outras recebem a resposta guardada. Em memória chega: as
  // tentativas acontecem em segundos, e um reinício do servidor entre elas é
  // raro o bastante para não justificar uma tabela.
  type Remembered = { status: number; type: string | undefined; body: any } | Promise<void>;
  const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
  const remembered = new Map<string, { at: number; entry: Remembered }>();
  setInterval(() => {
    const cutoff = Date.now() - IDEMPOTENCY_TTL_MS;
    for (const [k, v] of remembered) if (v.at < cutoff) remembered.delete(k);
  }, 60 * 1000).unref();

  app.use("/api", async (req, res, next) => {
    const key = req.get("Idempotency-Key");
    if (req.method !== "POST" || !key || key.length > 100) return next();
    // Por sessão: a chave de outra pessoa nunca devolve a resposta dela.
    const id = createHash("sha256").update(`${req.get("Authorization") ?? ""}\n${req.path}\n${key}`).digest("hex");

    let seen = remembered.get(id);
    // Uma tentativa que chega com a primeira ainda a correr espera por ela.
    if (seen?.entry instanceof Promise) {
      await seen.entry;
      seen = remembered.get(id);
    }
    if (seen && !(seen.entry instanceof Promise)) {
      const { status, type, body } = seen.entry;
      res.setHeader("Idempotent-Replayed", "true");
      if (type) res.setHeader("Content-Type", type);
      return res.status(status).send(body);
    }

    let settle!: () => void;
    remembered.set(id, { at: Date.now(), entry: new Promise<void>((r) => (settle = r)) });
    let captured: any;
    const send = res.send.bind(res);
    res.send = (body?: any) => {
      captured = body;
      return send(body);
    };
    const finish = () => {
      // Um erro do servidor não se guarda: a próxima tentativa deve correr de
      // novo, que pode ter sido passageiro.
      if (res.statusCode >= 500 || !res.writableFinished) remembered.delete(id);
      else remembered.set(id, { at: Date.now(), entry: { status: res.statusCode, type: res.get("Content-Type"), body: captured } });
      settle();
    };
    res.once("finish", finish);
    res.once("close", () => { if (!res.writableFinished) finish(); });
    next();
  });

  // --- Auth Middleware ---
  const authMiddleware = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
       res.status(401).json({ error: "Missing token" });
       return;
    }
    const token = authHeader.split(" ")[1];
    let decoded: any;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (e) {
      res.status(401).json({ error: "Invalid token" });
      return;
    }
    // Um token de antes da última mudança de palavra-passe já não entra (ver
    // users.tokenVersion). Apanha também uma conta que deixou de existir, que
    // até aqui continuava a entrar até o token expirar.
    let row: any;
    try {
      row = await db.get("SELECT tokenVersion FROM users WHERE uid = ?", [decoded.uid]);
    } catch (err) {
      // Uma falha da base não diz nada sobre o token: tem de dar 500, e não
      // 401 — perante um 401 o cliente apaga a sessão.
      next(err);
      return;
    }
    if (!row || (row.tokenVersion ?? 0) !== (decoded.tv ?? 0)) {
      res.status(401).json({ error: "Sessão terminada" });
      return;
    }
    req.user = decoded; // { uid, email, isAdmin, tv }
    next();
  };

  const requireAdmin = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.user || !req.user.isAdmin) {
      res.status(403).json({ error: "Admin required" });
      return;
    }
    next();
  };

  // --- API Routes ---
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.post("/api/auth/register", authRateLimit, ah(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
       res.status(400).json({ error: "Missing email or password" });
       return;
    }
    if (typeof password !== "string" || password.length < 8) {
       res.status(400).json({ error: "A palavra-passe deve ter pelo menos 8 caracteres." });
       return;
    }
    const normalizedEmail = email.trim().toLowerCase();

    // Check if allowed
    const isMasterAdmin = isAdminEmail(normalizedEmail);
    const allowed = await db.get("SELECT * FROM allowed_users WHERE email = ?", [normalizedEmail]);
    if (!isMasterAdmin && !allowed) {
      res.status(403).json({ error: "Email not allowed" });
      return;
    }

    const existing = await db.get("SELECT * FROM users WHERE email = ?", [normalizedEmail]);
    if (existing) {
       res.status(409).json({ error: "Email já em uso." });
       return;
    }

    const uid = generateId();
    const hash = await bcrypt.hash(password, 10);
    const isAdmin = isMasterAdmin ? 1 : 0;

    await db.run(
      "INSERT INTO users (uid, email, password, displayName, isAdmin, createdAt) VALUES (?, ?, ?, ?, ?, ?)",
      [uid, normalizedEmail, hash, normalizedEmail.split('@')[0], isAdmin, Date.now()]
    );

    const token = signSession({ uid, email: normalizedEmail, isAdmin, tokenVersion: 0 });
    res.json({ token, user: { uid, email: normalizedEmail, displayName: normalizedEmail.split('@')[0], isAdmin: !!isAdmin } });
  }));

  app.post("/api/auth/login", authRateLimit, ah(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
       res.status(400).json({ error: "Missing email or password" });
       return;
    }
    const normalizedEmail = email.trim().toLowerCase();

    const user = await db.get("SELECT * FROM users WHERE email = ?", [normalizedEmail]);
    if (!user) {
       res.status(401).json({ error: "Invalid credentials" });
       return;
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
       res.status(401).json({ error: "Invalid credentials" });
       return;
    }

    // Always check allowed again to revoke access dynamically
    const isMasterAdmin = isAdminEmail(normalizedEmail);
    const allowed = await db.get("SELECT * FROM allowed_users WHERE email = ?", [normalizedEmail]);
    if (!isMasterAdmin && !allowed) {
      res.status(403).json({ error: "Acesso revogado." });
      return;
    }

    const token = signSession(user);
    res.json({ token, user: { uid: user.uid, email: user.email, displayName: user.displayName, isAdmin: !!user.isAdmin } });
  }));

  // --- Palavra-passe ---
  // Três caminhos que acabam todos em setPassword: mudar com a atual nas
  // Definições, o "esqueci-me" por email, e o link que o admin gera.

  const isAllowed = async (email: string) =>
    isAdminEmail(email) || !!(await db.get("SELECT 1 FROM allowed_users WHERE email = ?", [email]));

  /** Troca a palavra-passe e termina todas as sessões dessa pessoa. */
  const setPassword = async (uid: string, password: string) => {
    const hash = await bcrypt.hash(password, 10);
    await db.run("UPDATE users SET password = ?, tokenVersion = COALESCE(tokenVersion, 0) + 1 WHERE uid = ?", [hash, uid]);
    // Um link pendente não sobrevive a uma palavra-passe nova: quem o tivesse
    // podia desfazer a mudança.
    await db.run("DELETE FROM password_resets WHERE uid = ?", [uid]);
  };

  /** Cria o link (só o hash fica na base) e devolve o token em claro, para ir no URL. */
  const createResetToken = async (uid: string, ttlMs: number) => {
    const now = Date.now();
    await db.run("DELETE FROM password_resets WHERE expiresAt < ?", [now]);
    // Só o link mais recente serve: pedir outro desliga os anteriores.
    await db.run("DELETE FROM password_resets WHERE uid = ?", [uid]);
    const token = randomBytes(32).toString("base64url");
    await db.run("INSERT INTO password_resets (tokenHash, uid, expiresAt, createdAt) VALUES (?, ?, ?, ?)", [
      hashResetToken(token),
      uid,
      now + ttlMs,
      now,
    ]);
    return token;
  };

  // O token vai no fragmento (#), que o browser nunca envia: não fica nos logs
  // do servidor nem da Cloudflare, nem segue no Referer.
  const resetLink = (req: express.Request, token: string) =>
    `${APP_URL || `${req.protocol}://${req.get("host")}`}/reset-password#token=${token}`;

  // "Esqueci-me". A resposta é sempre a mesma, exista a conta ou não, e sai
  // antes de o email ser enviado: nem o texto nem o tempo de resposta dizem a
  // quem experimente moradas quais têm conta.
  app.post("/api/auth/forgot", authRateLimit, ah(async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!email) {
      res.status(400).json({ error: "Indique o email da conta." });
      return;
    }
    res.json({ ok: true });

    try {
      const user = await db.get("SELECT uid, email FROM users WHERE email = ?", [email]);
      if (!user || !(await isAllowed(email))) return;
      const recent = await db.get("SELECT 1 FROM password_resets WHERE uid = ? AND createdAt > ?", [
        user.uid,
        Date.now() - RESET_COOLDOWN_MS,
      ]);
      if (recent) return;
      const link = resetLink(req, await createResetToken(user.uid, RESET_TTL_MS));
      let sent = false;
      try {
        sent = await sendResetEmail(user.email, link, "1 hora");
      } catch (err) {
        console.error("envio do email para repor a palavra-passe falhou:", err);
      }
      // Sem email (ou com o envio a falhar), o link fica no log do servidor:
      // chega para desenvolvimento e para quem tem acesso ao Pi.
      if (!sent) console.log(`repor palavra-passe de ${user.email}: ${link}`);
    } catch (err) {
      // A resposta já saiu; aqui só se pode registar.
      console.error("pedido para repor a palavra-passe falhou:", err);
    }
  }));

  app.post("/api/auth/reset", authRateLimit, ah(async (req, res) => {
    const { token, password } = req.body ?? {};
    if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({ error: `A palavra-passe deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.` });
      return;
    }
    const tokenHash = typeof token === "string" && token ? hashResetToken(token) : "";
    const row = tokenHash
      ? await db.get("SELECT uid FROM password_resets WHERE tokenHash = ? AND expiresAt > ?", [tokenHash, Date.now()])
      : undefined;
    // Apagar e contar as linhas apagadas é o que torna o link de uso único:
    // com dois pedidos ao mesmo tempo, só um deles apaga a linha.
    const claimed = !!row && (await db.run("DELETE FROM password_resets WHERE tokenHash = ?", [tokenHash])).changes === 1;
    if (!claimed) {
      res.status(400).json({ error: "Este link já não é válido: expirou ou já foi usado. Peça um novo." });
      return;
    }
    await setPassword(row.uid, password);
    res.json({ ok: true });
  }));

  app.post("/api/auth/password", authMiddleware, authRateLimit, ah(async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof newPassword !== "string" || newPassword.length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({ error: `A nova palavra-passe deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.` });
      return;
    }
    const user = await db.get("SELECT uid, password FROM users WHERE uid = ?", [req.user.uid]);
    const ok =
      !!user?.password && typeof currentPassword === "string" && (await bcrypt.compare(currentPassword, user.password));
    if (!ok) {
      // 400 e não 401: o cliente lê um 401 como sessão terminada (ver fetchApi).
      res.status(400).json({ error: "A palavra-passe atual não está certa." });
      return;
    }
    await setPassword(user.uid, newPassword);
    // Esta sessão continua, com um token da versão nova; as outras terminam.
    const fresh = await db.get("SELECT uid, email, isAdmin, tokenVersion FROM users WHERE uid = ?", [user.uid]);
    res.json({ token: signSession(fresh) });
  }));

  // --- Calendário para subscrever ---
  // Um calendário (.ics) que o Outlook, o Google ou o iPhone vão buscar de
  // tempos a tempos. Só se lê: mexer num evento lá fora não muda a Flow.
  //
  // Esses programas não mandam sessão nenhuma, por isso a autorização vai no
  // próprio endereço: uma chave aleatória por pessoa. Fica guardada tal e qual
  // (e não como hash) para o link se poder voltar a copiar nas Definições; é
  // o mesmo nível de cuidado do resto da base, que já guarda os títulos. Gerar
  // um link novo apaga a chave antiga e o link que andava por aí deixa de dar.
  const feedFor = (row: { token: string; deadlines: number } | undefined, req: express.Request) =>
    row ? { url: `${req.protocol}://${req.get("host")}/cal/${row.token}.ics`, deadlines: !!row.deadlines } : { url: null, deadlines: false };

  app.get("/api/calendar-feed", authMiddleware, ah(async (req, res) => {
    res.json(feedFor(await db.get("SELECT token, deadlines FROM calendar_feeds WHERE uid = ?", [req.user.uid]), req));
  }));

  // Cria o link, ou troca-o por um novo (o antigo deixa de funcionar).
  app.post("/api/calendar-feed", authMiddleware, ah(async (req, res) => {
    const token = randomBytes(24).toString("base64url");
    await db.run(
      `INSERT INTO calendar_feeds (uid, token, deadlines, createdAt) VALUES (?, ?, 0, ?)
       ON CONFLICT(uid) DO UPDATE SET token = excluded.token, createdAt = excluded.createdAt`,
      [req.user.uid, token, Date.now()],
    );
    res.json(feedFor(await db.get("SELECT token, deadlines FROM calendar_feeds WHERE uid = ?", [req.user.uid]), req));
  }));

  app.put("/api/calendar-feed", authMiddleware, ah(async (req, res) => {
    await db.run("UPDATE calendar_feeds SET deadlines = ? WHERE uid = ?", [req.body?.deadlines ? 1 : 0, req.user.uid]);
    res.json(feedFor(await db.get("SELECT token, deadlines FROM calendar_feeds WHERE uid = ?", [req.user.uid]), req));
  }));

  app.delete("/api/calendar-feed", authMiddleware, ah(async (req, res) => {
    await db.run("DELETE FROM calendar_feeds WHERE uid = ?", [req.user.uid]);
    res.json({ url: null, deadlines: false });
  }));

  app.get("/cal/:token.ics", ah(async (req, res) => {
    const feed = await db.get("SELECT uid, deadlines FROM calendar_feeds WHERE token = ?", [req.params.token]);
    if (!feed) {
      res.status(404).type("text/plain").send("Calendário não encontrado.");
      return;
    }
    const DAY = 24 * 60 * 60 * 1000;
    const from = Date.now() - 60 * DAY;
    const to = Date.now() + 400 * DAY;
    // Os espaços cifrados ficam de fora: o servidor só tem o título cifrado,
    // e um calendário cheio de criptograma não diz nada a ninguém.
    const tasks = await db.all(
      `SELECT t.id, t.title, t.dueDate, t.deadline, t.listId, l.name AS listName, l.slug AS listSlug
         FROM tasks t LEFT JOIN lists l ON l.id = t.listId
        WHERE t.ownerId = ? AND t.parentId IS NULL AND t.status != 'done'
          AND COALESCE(l.encrypted, 0) = 0
          AND ((t.dueDate BETWEEN ? AND ?) OR (? = 1 AND t.deadline BETWEEN ? AND ?))`,
      [feed.uid, from, to, feed.deadlines, from, to],
    );
    const origin = `${req.protocol}://${req.get("host")}`;
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", 'inline; filename="flow.ics"');
    res.setHeader("Cache-Control", "no-cache");
    res.send(buildIcs(tasks, { origin, deadlines: !!feed.deadlines, host: req.get("host") || "flow" }));
  }));

  app.get("/api/auth/me", authMiddleware, ah(async (req, res) => {
    const user = await db.get("SELECT uid, email, displayName, photoURL, isAdmin FROM users WHERE uid = ?", [req.user.uid]);
    if (!user) {
       res.status(404).json({ error: "User not found" });
       return;
    }

    const isMasterAdmin = isAdminEmail(user.email);
    const allowed = await db.get("SELECT * FROM allowed_users WHERE email = ?", [user.email]);
    if (!isMasterAdmin && !allowed) {
      res.status(403).json({ error: "Acesso revogado." });
      return;
    }

    res.json({ user: { ...user, isAdmin: !!user.isAdmin } });
  }));

  // Data endpoints
  app.get("/api/lists", authMiddleware, ah(async (req, res) => {
    await ensureSystemLists(db, req.user.uid);
    const lists = await db.all("SELECT * FROM lists WHERE ownerId = ? ORDER BY createdAt ASC", [req.user.uid]);
    res.json(lists);
  }));

  app.post("/api/lists", authMiddleware, ah(async (req, res) => {
    const list = req.body;
    const id = generateId();
    // encSalt/encCheck are opaque to the server — a random salt and a blob it
    // cannot decrypt without the passphrase, which never leaves the browser.
    await db.run(
      "INSERT INTO lists (id, name, ownerId, color, icon, workspaceId, viewType, createdAt, encrypted, encSalt, encCheck) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [id, list.name || "Nova Lista", req.user.uid, list.color || "#000000", list.icon || "list", list.workspaceId || "default", list.viewType || "list", Date.now(), list.encrypted ? 1 : 0, list.encSalt || null, list.encCheck || null]
    );
    res.json({ ...list, id, ownerId: req.user.uid });
  }));

  app.put("/api/lists/:id", authMiddleware, ah(async (req, res) => {
    const { name, color, icon, viewType } = req.body;
    await db.run(
      "UPDATE lists SET name = COALESCE(?, name), color = COALESCE(?, color), icon = COALESCE(?, icon), viewType = COALESCE(?, viewType) WHERE id = ? AND ownerId = ?",
      [name, color, icon, viewType, req.params.id, req.user.uid]
    );
    res.json({ success: true });
  }));

  app.delete("/api/lists/:id", authMiddleware, ah(async (req, res) => {
    // A guarda vive aqui e não só no menu: o botão pode desaparecer da UI, o
    // endereço não.
    const target = await db.get("SELECT slug FROM lists WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    if (target?.slug) {
      res.status(400).json({ error: "Este espaço faz parte da aplicação e não pode ser eliminado." });
      return;
    }
    // Leva tudo o que só existe dentro do espaço. Era o cliente que o fazia,
    // tarefa a tarefa: dezenas de pedidos ao Pi, e um que falhasse a meio
    // deixava o espaço meio apagado. Quem quer guardar as tarefas muda-as
    // primeiro para a Entrada (ver src/lib/move-space.ts) — o servidor não as
    // pode mover ele próprio, porque não sabe decifrá-las.
    const uid = req.user.uid;
    const inList = "SELECT id FROM tasks WHERE listId = ? AND ownerId = ?";
    await db.run(`DELETE FROM comments WHERE ownerId = ? AND taskId IN (${inList})`, [uid, req.params.id, uid]);
    await db.run(
      `DELETE FROM links WHERE ownerId = ? AND (taskId IN (${inList}) OR linkedTaskId IN (${inList}))`,
      [uid, req.params.id, uid, req.params.id, uid],
    );
    await db.run("DELETE FROM tasks WHERE listId = ? AND ownerId = ?", [req.params.id, uid]);
    await db.run(
      "UPDATE blocks SET sectionId = NULL WHERE ownerId = ? AND sectionId IN (SELECT id FROM sections WHERE listId = ? AND ownerId = ?)",
      [uid, req.params.id, uid],
    );
    await db.run("DELETE FROM sections WHERE listId = ? AND ownerId = ?", [req.params.id, uid]);
    await db.run("DELETE FROM lists WHERE id = ? AND ownerId = ?", [req.params.id, uid]);
    res.json({ success: true });
  }));

  app.get("/api/sections", authMiddleware, ah(async (req, res) => {
    const { listId } = req.query;
    let sections;
    if (listId) {
      sections = await db.all("SELECT * FROM sections WHERE ownerId = ? AND listId = ? ORDER BY \"order\" ASC", [req.user.uid, listId]);
    } else {
      sections = await db.all("SELECT * FROM sections WHERE ownerId = ? ORDER BY \"order\" ASC", [req.user.uid]);
    }
    res.json(sections);
  }));

  app.post("/api/sections", authMiddleware, ah(async (req, res) => {
    const section = req.body;
    const id = generateId();
    await db.run(
      "INSERT INTO sections (id, name, description, listId, ownerId, \"order\") VALUES (?, ?, ?, ?, ?, ?)",
      [id, section.name || "Nova Secção", section.description ?? null, section.listId || "", req.user.uid, section.order || 0]
    );
    res.json({ ...section, id, ownerId: req.user.uid });
  }));

  app.put("/api/sections/:id", authMiddleware, ah(async (req, res) => {
    const { name, order, description, waiting } = req.body;
    // COALESCE keeps a field that was not sent. An empty string is a real value
    // here — it is how the description gets cleared.
    const waitingValue = typeof waiting === "boolean" ? (waiting ? 1 : 0) : null;
    await db.run(
      "UPDATE sections SET name = COALESCE(?, name), \"order\" = COALESCE(?, \"order\"), description = COALESCE(?, description), waiting = COALESCE(?, waiting) WHERE id = ? AND ownerId = ?",
      [name, order, description, waitingValue, req.params.id, req.user.uid]
    );
    res.json({ success: true });
  }));

  app.delete("/api/sections/:id", authMiddleware, ah(async (req, res) => {
    // O bloco que recebia esta secção fica sem nenhuma, e não a apontar para
    // uma que já não existe.
    await db.run("UPDATE blocks SET sectionId = NULL WHERE sectionId = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    await db.run("DELETE FROM sections WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    res.json({ success: true });
  }));

  app.get("/api/tasks", authMiddleware, ah(async (req, res) => {
    const { listId, only } = req.query;
    // Subtasks are ordinary task rows with parentId set. Excluding them here,
    // rather than in each view, is deliberate: every consumer of /api/tasks
    // (board, list, hoje, entrada, roda, pesquisa, contagens de etiquetas,
    // contactos e áreas) would otherwise have to remember to filter, and one
    // that forgot would show subtasks as top-level cards. `only=subtasks`
    // asks for the other half.
    const parentClause = only === "subtasks" ? "AND parentId IS NOT NULL" : "AND parentId IS NULL";
    let tasks;
    if (only === "subtasks") {
      // Uma subtarefa viaja com a sua tarefa-mãe e não tem data nem vida
      // próprias, por isso não se lhe aplicam os filtros de estado ou de dia.
      // Aplicá-los escondia justamente as concluídas — que são as que fazem
      // uma tarefa planeada contar para o plano.
      tasks = listId && listId !== "today"
        ? await db.all(
            "SELECT * FROM tasks WHERE ownerId = ? AND listId = ? AND parentId IS NOT NULL",
            [req.user.uid, listId],
          )
        : await db.all("SELECT * FROM tasks WHERE ownerId = ? AND parentId IS NOT NULL", [req.user.uid]);
    } else if (listId === "today") {
      // Um bloco é a arrumação de UM dia. Passado esse dia, uma tarefa que
      // ficou por fazer deixa de pertencer ao bloco onde estava — senão, ao
      // ser replaneada, reaparecia no bloco da semana passada como se a
      // decisão ainda valesse. Corre à primeira leitura do Hoje de cada dia e
      // não em cada poll: são 12 leituras por minuto e o UPDATE só tem
      // trabalho para fazer uma vez.
      const dayStartForSweep = Number(req.query.dayStart);
      if (Number.isFinite(dayStartForSweep) && dayStartForSweep > 0 && lastBlockSweep.get(req.user.uid) !== dayStartForSweep) {
        lastBlockSweep.set(req.user.uid, dayStartForSweep);
        await db.run(
          `UPDATE tasks SET blockId = NULL
             WHERE ownerId = ? AND blockId IS NOT NULL AND status != 'done'
               AND (plannedFor IS NOT NULL AND plannedFor < ? OR plannedFor IS NULL AND dueDate < ?)`,
          [req.user.uid, dayStartForSweep, dayStartForSweep],
        );
      }

      // As concluídas de hoje têm de vir também, senão o progresso do plano
      // ("3/5") não tem numerador. O limite do dia chega do cliente, que é
      // quem conhece o fuso; sem ele, só as pendentes.
      const dayStart = Number(req.query.dayStart);
      tasks = Number.isFinite(dayStart) && dayStart > 0
        ? await db.all(
            `SELECT * FROM tasks WHERE ownerId = ?
               AND (status IN ('pending','doing')
                    OR (status = 'done' AND (dueDate >= ? OR plannedFor >= ?)))
             ${parentClause}`,
            [req.user.uid, dayStart, dayStart],
          )
        : await db.all(`SELECT * FROM tasks WHERE ownerId = ? AND status IN ('pending', 'doing') ${parentClause}`, [req.user.uid]);
    } else if (listId) {
      tasks = await db.all(`SELECT * FROM tasks WHERE ownerId = ? AND listId = ? ${parentClause}`, [req.user.uid, listId]);
    } else {
      tasks = await db.all(`SELECT * FROM tasks WHERE ownerId = ? ${parentClause}`, [req.user.uid]);
    }
    // Parse JSON labels
    tasks = tasks.map(t => ({ ...t, labels: t.labels ? JSON.parse(t.labels) : [] }));
    res.json(tasks);
  }));

  // Onde vive uma tarefa, para o link `/t/<id>` saber que espaço abrir. Só o
  // sítio e não a tarefa: o link é estável justamente porque não leva o espaço
  // no endereço, e uma tarefa muda de espaço sem o link mudar. Uma subtarefa
  // responde com a mãe — não tem cartão próprio onde se aterre.
  app.get("/api/tasks/:id/where", authMiddleware, ah(async (req, res) => {
    let row = await db.get("SELECT id, listId, parentId FROM tasks WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    if (row?.parentId) {
      row = await db.get("SELECT id, listId, parentId FROM tasks WHERE id = ? AND ownerId = ?", [row.parentId, req.user.uid]);
    }
    if (!row) return res.status(404).json({ error: "Tarefa não encontrada" });
    const list = await db.get("SELECT slug FROM lists WHERE id = ? AND ownerId = ?", [row.listId, req.user.uid]);
    res.json({ id: row.id, listId: row.listId, listSlug: list?.slug ?? null });
  }));

  app.post("/api/tasks", authMiddleware, ah(async (req, res) => {
    const task = req.body;
    const id = generateId();
    await db.run(
      "INSERT INTO tasks (id, title, description, status, priority, listId, sectionId, ownerId, dueDate, \"order\", createdAt, updatedAt, completedAt, labels, parentId, assigneeId, requesterId, reference, areaId, responsibility, planned, plannedFor, plannedAt, blockId, goalId, goalOrder, kind, deadline) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      // areaId/responsibility use `?? null`, not `|| null`: responsibility 0
      // ("Executo") is a legitimate value that `||` would turn into null.
      [id, task.title || "", task.description || "", task.status || "pending", task.priority || 4, task.listId || "inbox", task.sectionId || null, req.user.uid, task.dueDate || null, task.order || Date.now(), Date.now(), Date.now(), task.status === "done" ? Date.now() : null, JSON.stringify(task.labels || []), task.parentId || null, task.assigneeId || null, task.requesterId || null, task.reference || null, task.areaId ?? null, task.responsibility ?? null, task.planned === undefined ? null : (task.planned ? 1 : 0), task.plannedFor ?? null, task.plannedAt ?? null, task.blockId ?? null, task.goalId ?? null, task.goalOrder ?? null, task.kind === "multi" ? "multi" : "mono", task.deadline ?? null]
    );
    // Uma tarefa com subtarefas é sempre `multi`. O ecrã já não deixa criar
    // subtarefas numa `mono`, mas um separador aberto antes desta versão ainda
    // deixa, e a subtarefa ficava escondida: a zona onde se veem só existe nas
    // compostas.
    if (task.parentId) {
      await db.run("UPDATE tasks SET kind = 'multi' WHERE id = ? AND ownerId = ? AND kind IS NOT 'multi'", [task.parentId, req.user.uid]);
    }
    res.json({ ...task, id, ownerId: req.user.uid, kind: task.kind === "multi" ? "multi" : "mono" });
  }));

  app.put("/api/tasks/:id", authMiddleware, ah(async (req, res) => {
    const updates = req.body;
    const t = await db.get("SELECT * FROM tasks WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    if (!t) {
      res.status(404).json({ error: "Not found" }); return;
    }

    // `completedAt` é decidido aqui e nunca vem do cliente. São muitos os
    // sítios que fecham uma tarefa — o círculo da lista, o do quadro, o do
    // plano do dia, o do modal — e um que se esquecesse de o mandar deixava a
    // coluna a mentir. Só a transição conta: reescrever `status: "done"` numa
    // tarefa já fechada (o que acontece a cada reordenação) não mexe no
    // instante, que é precisamente o erro que o `updatedAt` tinha.
    const nextStatus = updates.status !== undefined ? updates.status : t.status;

    // Pôr uma tarefa dentro de outra ("Mover para dentro de…"). A regra vive
    // aqui e não só no ecrã: só há um nível de passos, por isso nem a mãe pode
    // ser ela própria uma subtarefa, nem a tarefa que entra pode ter as suas.
    const newParent = updates.parentId && updates.parentId !== t.parentId ? updates.parentId : null;
    if (newParent) {
      if (newParent === req.params.id) {
        res.status(400).json({ error: "Uma tarefa não pode ficar dentro de si própria." }); return;
      }
      const parent = await db.get("SELECT id, parentId FROM tasks WHERE id = ? AND ownerId = ?", [newParent, req.user.uid]);
      if (!parent || parent.parentId) {
        res.status(400).json({ error: "Só se pode entrar numa tarefa principal, não numa subtarefa." }); return;
      }
      if (await db.get("SELECT 1 FROM tasks WHERE parentId = ? AND ownerId = ? LIMIT 1", [req.params.id, req.user.uid])) {
        res.status(400).json({ error: "Esta tarefa tem subtarefas, e só há um nível de passos." }); return;
      }
    }
    const completedAt =
      nextStatus === "done"
        ? (t.status === "done" ? t.completedAt : Date.now())
        : null;

    // Tornar `mono` uma tarefa que tem subtarefas deixava-as sem sítio onde
    // aparecer; fica `multi` até elas serem apagadas.
    let kind = updates.kind !== undefined ? (updates.kind === "multi" ? "multi" : "mono") : t.kind;
    if (kind === "mono" && await db.get("SELECT 1 FROM tasks WHERE parentId = ? AND ownerId = ? LIMIT 1", [req.params.id, req.user.uid])) {
      kind = "multi";
    }

    await db.run(
      "UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, listId = ?, sectionId = ?, dueDate = ?, \"order\" = ?, updatedAt = ?, completedAt = ?, labels = ?, parentId = ?, assigneeId = ?, requesterId = ?, reference = ?, areaId = ?, responsibility = ?, planned = ?, plannedFor = ?, plannedAt = ?, blockId = ?, goalId = ?, goalOrder = ?, kind = ?, movedIn = ?, deadline = ?, anchorFor = ? WHERE id = ? AND ownerId = ?",
      [
        updates.title !== undefined ? updates.title : t.title,
        updates.description !== undefined ? updates.description : t.description,
        updates.status !== undefined ? updates.status : t.status,
        updates.priority !== undefined ? updates.priority : t.priority,
        updates.listId !== undefined ? updates.listId : t.listId,
        updates.sectionId !== undefined ? updates.sectionId : t.sectionId,
        updates.dueDate !== undefined ? updates.dueDate : t.dueDate,
        updates.order !== undefined ? updates.order : t.order,
        Date.now(),
        completedAt,
        updates.labels !== undefined ? JSON.stringify(updates.labels) : t.labels,
        updates.parentId !== undefined ? updates.parentId : t.parentId,
        updates.assigneeId !== undefined ? updates.assigneeId : t.assigneeId,
        updates.requesterId !== undefined ? updates.requesterId : t.requesterId,
        updates.reference !== undefined ? updates.reference : t.reference,
        // `undefined` means "not sent, keep it"; an explicit null means
        // "unclassify", which is how a task is sent back to the tray.
        updates.areaId !== undefined ? updates.areaId : t.areaId,
        updates.responsibility !== undefined ? updates.responsibility : t.responsibility,
        updates.planned === undefined ? t.planned : (updates.planned === null ? null : (updates.planned ? 1 : 0)),
        updates.plannedFor !== undefined ? updates.plannedFor : t.plannedFor,
        updates.plannedAt !== undefined ? updates.plannedAt : t.plannedAt,
        updates.blockId !== undefined ? updates.blockId : t.blockId,
        updates.goalId !== undefined ? updates.goalId : t.goalId,
        updates.goalOrder !== undefined ? updates.goalOrder : t.goalOrder,
        kind,
        updates.movedIn !== undefined ? (updates.movedIn ? 1 : null) : t.movedIn,
        updates.deadline !== undefined ? updates.deadline : t.deadline,
        updates.anchorFor !== undefined ? updates.anchorFor : t.anchorFor,
        req.params.id,
        req.user.uid
      ]
    );

    // Uma âncora por dia: escolher outra tira-a à anterior. A regra vive aqui
    // para não depender de o ecrã se lembrar de limpar a velha — e de dois
    // separadores abertos não acabarem com duas.
    if (updates.anchorFor != null) {
      await db.run(
        "UPDATE tasks SET anchorFor = NULL WHERE anchorFor = ? AND ownerId = ? AND id <> ?",
        [updates.anchorFor, req.user.uid, req.params.id],
      );
    }

    // A nova mãe passa a ser feita de passos, como quando se lhe cria um.
    if (newParent) {
      await db.run("UPDATE tasks SET kind = 'multi' WHERE id = ? AND ownerId = ? AND kind IS NOT 'multi'", [newParent, req.user.uid]);
    }

    res.json({ success: true });
  }));

  app.delete("/api/tasks/:id", authMiddleware, ah(async (req, res) => {
    const uid = req.user.uid, id = req.params.id;
    // A tarefa e as suas subtarefas. A ORDEM importa: comentários e ligações
    // são encontrados através das subtarefas, por isso saem antes delas. Ao
    // contrário — como esteve — a subconsulta já não achava nenhuma subtarefa
    // e os comentários delas ficavam invisíveis mas eternos.
    const family = "SELECT id FROM tasks WHERE (id = ? OR parentId = ?) AND ownerId = ?";
    await db.run(`DELETE FROM comments WHERE ownerId = ? AND taskId IN (${family})`, [uid, id, id, uid]);
    // As ligações de ambos os lados: uma ligação sem uma das pontas não é
    // meia ligação, é lixo que nenhum ecrã consegue mostrar.
    await db.run(
      `DELETE FROM links WHERE ownerId = ? AND (taskId IN (${family}) OR linkedTaskId IN (${family}))`,
      [uid, id, id, uid, id, id, uid],
    );
    // Subtasks are rows of their own, so deleting only the parent would leave
    // them orphaned: invisible everywhere (they are filtered out of the task
    // lists) but still counted in the database forever.
    await db.run("DELETE FROM tasks WHERE parentId = ? AND ownerId = ?", [id, uid]);
    await db.run("DELETE FROM tasks WHERE id = ? AND ownerId = ?", [id, uid]);
    res.json({ success: true });
  }));

  app.get("/api/labels", authMiddleware, ah(async (req, res) => {
    const labels = await db.all("SELECT * FROM labels WHERE ownerId = ? ORDER BY name ASC", [req.user.uid]);
    res.json(labels);
  }));

  app.post("/api/labels", authMiddleware, ah(async (req, res) => {
    const label = req.body;
    const id = generateId();
    await db.run("INSERT INTO labels (id, name, color, ownerId) VALUES (?, ?, ?, ?)", [id, label.name || "Nova Etiqueta", label.color || "#e2e8f0", req.user.uid]);
    res.json({ ...label, id, ownerId: req.user.uid });
  }));

  app.delete("/api/labels/:id", authMiddleware, ah(async (req, res) => {
    // Tirar a etiqueta das tarefas que a tinham. O id ficava no array para
    // sempre — nenhum ecrã o mostra, mas contava em todas as filtragens.
    await db.run(
      `UPDATE tasks SET labels = (SELECT json_group_array(value) FROM json_each(tasks.labels) WHERE value <> ?)
       WHERE ownerId = ? AND json_valid(labels) AND labels LIKE '%"' || ? || '"%'`,
      [req.params.id, req.user.uid, req.params.id],
    );
    await db.run("DELETE FROM labels WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    res.json({ success: true });
  }));

  app.get("/api/areas", authMiddleware, ah(async (req, res) => {
    const areas = await db.all(`SELECT * FROM areas WHERE ownerId = ? ORDER BY "order" ASC, name ASC`, [req.user.uid]);
    res.json(areas);
  }));

  app.post("/api/areas", authMiddleware, ah(async (req, res) => {
    const area = req.body;
    const id = generateId();
    // Appended at the end: the wheel draws slices in this order, so a new area
    // must not reshuffle the ones already there.
    const last = await db.get(`SELECT MAX("order") as m FROM areas WHERE ownerId = ?`, [req.user.uid]);
    const order = typeof area.order === "number" ? area.order : (last?.m ?? -1) + 1;
    await db.run(
      `INSERT INTO areas (id, name, color, ownerId, "order", createdAt) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, area.name || "Nova área", area.color || "#2563eb", req.user.uid, order, Date.now()]
    );
    res.json({ id, name: area.name || "Nova área", color: area.color || "#2563eb", ownerId: req.user.uid, order, createdAt: Date.now() });
  }));

  app.put("/api/areas/:id", authMiddleware, ah(async (req, res) => {
    const existing = await db.get("SELECT * FROM areas WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    const u = req.body;
    await db.run(
      `UPDATE areas SET name = ?, color = ?, "order" = ? WHERE id = ? AND ownerId = ?`,
      [
        u.name !== undefined ? u.name : existing.name,
        u.color !== undefined ? u.color : existing.color,
        u.order !== undefined ? u.order : existing.order,
        req.params.id,
        req.user.uid,
      ]
    );
    res.json({ success: true });
  }));

  app.delete("/api/areas/:id", authMiddleware, ah(async (req, res) => {
    // Tasks are not deleted with the area — they fall back to unclassified, so
    // removing an area never loses work.
    await db.run("UPDATE tasks SET areaId = NULL WHERE areaId = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    await db.run("DELETE FROM areas WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    res.json({ success: true });
  }));

  app.get("/api/comments", authMiddleware, ah(async (req, res) => {
    const { taskId } = req.query;
    const rows = taskId
      ? await db.all("SELECT * FROM comments WHERE ownerId = ? AND taskId = ? ORDER BY createdAt ASC", [req.user.uid, taskId])
      : await db.all("SELECT * FROM comments WHERE ownerId = ? ORDER BY createdAt ASC", [req.user.uid]);
    res.json(rows);
  }));

  app.post("/api/comments", authMiddleware, ah(async (req, res) => {
    const { taskId, body } = req.body;
    if (!taskId || !body?.trim()) return res.status(400).json({ error: "Falta a tarefa ou o texto." });
    const id = generateId();
    const now = Date.now();
    await db.run(
      "INSERT INTO comments (id, taskId, body, ownerId, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)",
      [id, taskId, body, req.user.uid, now, now],
    );
    res.json({ id, taskId, body, ownerId: req.user.uid, createdAt: now, updatedAt: now });
  }));

  app.put("/api/comments/:id", authMiddleware, ah(async (req, res) => {
    const existing = await db.get("SELECT * FROM comments WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    if (!existing) return res.status(404).json({ error: "Comentário não encontrado" });
    const body = req.body.body;
    if (!body?.trim()) return res.status(400).json({ error: "O comentário não pode ficar vazio." });
    // `reseal`: o mesmo texto, cifrado para outro espaço porque a tarefa mudou
    // de sítio. Não é uma edição, e não deve aparecer como "editado".
    const updatedAt = req.body.reseal ? existing.updatedAt : Date.now();
    await db.run("UPDATE comments SET body = ?, updatedAt = ? WHERE id = ? AND ownerId = ?", [body, updatedAt, req.params.id, req.user.uid]);
    res.json({ success: true });
  }));

  app.delete("/api/comments/:id", authMiddleware, ah(async (req, res) => {
    await db.run("DELETE FROM comments WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    res.json({ success: true });
  }));

  app.get("/api/goals", authMiddleware, ah(async (req, res) => {
    const rows = await db.all(`SELECT * FROM goals WHERE ownerId = ? ORDER BY "order" ASC, createdAt ASC`, [req.user.uid]);
    res.json(rows);
  }));

  app.post("/api/goals", authMiddleware, ah(async (req, res) => {
    const { name, why, areaId, horizon, dueDate, requesterId, reference } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: "O objetivo precisa de um nome." });
    const id = generateId();
    const last = await db.get(`SELECT MAX("order") as m FROM goals WHERE ownerId = ?`, [req.user.uid]);
    const order = (last?.m ?? 0) + 1;
    const row = {
      id, name: name.trim(), why: why?.trim() || null, areaId: areaId ?? null,
      // Sem horizonte por omissão. Um assunto que chega de fora traz prazo e
      // não horizonte, e pôr-lhe "este trimestre" só por pôr é inventar uma
      // decisão que ninguém tomou.
      horizon: horizon ?? null,
      dueDate: dueDate ?? null,
      requesterId: requesterId ?? null,
      reference: reference?.trim() || null,
      status: "aberto",
      waitingOnId: null, waitingSince: null, note: null, noteAt: null,
      ownerId: req.user.uid, order, createdAt: Date.now(), closedAt: null,
    };
    await db.run(
      `INSERT INTO goals (id, name, why, areaId, horizon, dueDate, requesterId, reference,
                            status, waitingOnId, waitingSince, note, noteAt,
                            ownerId, "order", createdAt, closedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.name, row.why, row.areaId, row.horizon, row.dueDate, row.requesterId, row.reference,
       row.status, row.waitingOnId, row.waitingSince, row.note, row.noteAt,
       row.ownerId, row.order, row.createdAt, row.closedAt],
    );
    res.json(row);
  }));

  app.put("/api/goals/:id", authMiddleware, ah(async (req, res) => {
    const existing = await db.get("SELECT * FROM goals WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    if (!existing) return res.status(404).json({ error: "Objetivo não encontrado" });
    const u = req.body;
    const status = u.status !== undefined ? u.status : existing.status;

    // `closedAt` decidido aqui e nunca vindo do cliente, como o completedAt
    // das tarefas: só a transição para um estado fechado o grava, e reabrir
    // limpa-o. Regravar o mesmo estado não mexe no instante.
    const fechado = status === "conseguido" || status === "arquivado";
    const eraFechado = existing.status === "conseguido" || existing.status === "arquivado";
    const closedAt = fechado ? (eraFechado ? existing.closedAt : Date.now()) : null;

    // `waitingSince` pela mesma razão, com uma diferença: trocar de pessoa a
    // meio começa uma espera nova. Estar à espera do Bruno há duas semanas
    // porque se esteve à espera da Ana antes dele seria um número a mentir —
    // e este número existe precisamente para se poder confiar nele.
    const waitingOnId = u.waitingOnId !== undefined ? (u.waitingOnId ?? null) : existing.waitingOnId;
    const espera = status === "espera";
    const eraEspera = existing.status === "espera";
    const waitingSince = !espera
      ? null
      : (eraEspera && waitingOnId === existing.waitingOnId ? existing.waitingSince : Date.now());

    // O ponto de situação carimba-se quando MUDA, e não a cada gravação: a
    // data ao lado dele responde "de quando é esta leitura", e recarimbá-la
    // por se ter mexido no prazo tornava-a inútil.
    const note = u.note !== undefined ? (u.note?.trim() || null) : existing.note;
    const noteAt = note === existing.note ? existing.noteAt : (note ? Date.now() : null);

    await db.run(
      `UPDATE goals SET name = ?, why = ?, areaId = ?, horizon = ?, dueDate = ?, requesterId = ?,
                          reference = ?, status = ?, waitingOnId = ?, waitingSince = ?,
                          note = ?, noteAt = ?, "order" = ?, closedAt = ?
       WHERE id = ? AND ownerId = ?`,
      [
        u.name?.trim() || existing.name,
        u.why !== undefined ? (u.why?.trim() || null) : existing.why,
        u.areaId !== undefined ? u.areaId : existing.areaId,
        u.horizon !== undefined ? u.horizon : existing.horizon,
        u.dueDate !== undefined ? u.dueDate : existing.dueDate,
        u.requesterId !== undefined ? u.requesterId : existing.requesterId,
        u.reference !== undefined ? (u.reference?.trim() || null) : existing.reference,
        status,
        espera ? waitingOnId : null,
        waitingSince,
        note,
        noteAt,
        u.order !== undefined ? u.order : existing.order,
        closedAt,
        req.params.id,
        req.user.uid,
      ],
    );
    res.json({ success: true });
  }));

  app.delete("/api/goals/:id", authMiddleware, ah(async (req, res) => {
    // Como nas áreas e nos blocos: as tarefas não são apagadas com o objetivo,
    // só deixam de lhe pertencer. Apagar nunca pode perder trabalho.
    await db.run("UPDATE tasks SET goalId = NULL, goalOrder = NULL WHERE goalId = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    await db.run("DELETE FROM goals WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    res.json({ success: true });
  }));

  app.get("/api/links", authMiddleware, ah(async (req, res) => {
    const rows = await db.all("SELECT * FROM links WHERE ownerId = ?", [req.user.uid]);
    res.json(rows);
  }));

  app.post("/api/links", authMiddleware, ah(async (req, res) => {
    const a = String(req.body.taskId ?? "");
    const b = String(req.body.linkedTaskId ?? "");
    if (!a || !b) return res.status(400).json({ error: "Faltam as duas tarefas." });
    if (a === b) return res.status(400).json({ error: "Uma tarefa não se liga a si própria." });

    // As duas têm de existir, ser do próprio, e viver no MESMO espaço. A última
    // condição é o que a funcionalidade promete; sem a verificar aqui, bastava
    // um pedido à mão para criar uma ligação que nenhum quadro consegue
    // desenhar, porque as pontas estão em ecrãs diferentes.
    const rows = await db.all(
      "SELECT id, listId FROM tasks WHERE ownerId = ? AND id IN (?, ?)",
      [req.user.uid, a, b],
    );
    if (rows.length !== 2) return res.status(404).json({ error: "Tarefa não encontrada." });
    if (rows[0].listId !== rows[1].listId) {
      return res.status(400).json({ error: "As tarefas estão em espaços diferentes." });
    }

    // Ordenado: A–B e B–A são a mesma ligação, e é o índice único que o garante.
    const [taskId, linkedTaskId] = a < b ? [a, b] : [b, a];
    const existing = await db.get(
      "SELECT * FROM links WHERE ownerId = ? AND taskId = ? AND linkedTaskId = ?",
      [req.user.uid, taskId, linkedTaskId],
    );
    // Ligar o que já está ligado não é um erro — é um clique repetido, e a
    // resposta certa é a ligação que já existe.
    if (existing) return res.json(existing);

    const id = generateId();
    const createdAt = Date.now();
    await db.run(
      "INSERT INTO links (id, taskId, linkedTaskId, ownerId, createdAt) VALUES (?, ?, ?, ?, ?)",
      [id, taskId, linkedTaskId, req.user.uid, createdAt],
    );
    res.json({ id, taskId, linkedTaskId, ownerId: req.user.uid, createdAt });
  }));

  app.delete("/api/links/:id", authMiddleware, ah(async (req, res) => {
    await db.run("DELETE FROM links WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    res.json({ success: true });
  }));

  app.get("/api/blocks", authMiddleware, ah(async (req, res) => {
    const blocks = await db.all(`SELECT * FROM blocks WHERE ownerId = ? ORDER BY "order" ASC, createdAt ASC`, [req.user.uid]);
    res.json(blocks);
  }));

  // Uma secção pode alimentar vários blocos (ex.: Focar → Trabalho Focado 1 e
  // 2): o planeamento enche-os pela ordem dos blocos. Chegou a ser um só, e
  // obrigava a escolher entre dois blocos que eram para o mesmo trabalho.
  app.post("/api/blocks", authMiddleware, ah(async (req, res) => {
    const { name, totalMinutes, perTaskMinutes, instructions, sectionId } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: "O bloco precisa de um nome." });
    const id = generateId();
    const last = await db.get(`SELECT MAX("order") as m FROM blocks WHERE ownerId = ?`, [req.user.uid]);
    const order = (last?.m ?? 0) + 1;
    await db.run(
      `INSERT INTO blocks (id, name, totalMinutes, perTaskMinutes, instructions, sectionId, ownerId, "order", createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, name.trim(), Number(totalMinutes) || 0, Number(perTaskMinutes) || 0, instructions?.trim() || null, sectionId || null, req.user.uid, order, Date.now()],
    );
    res.json({ id, name: name.trim(), totalMinutes: Number(totalMinutes) || 0, perTaskMinutes: Number(perTaskMinutes) || 0, instructions: instructions?.trim() || null, sectionId: sectionId || null, ownerId: req.user.uid, order });
  }));

  app.put("/api/blocks/:id", authMiddleware, ah(async (req, res) => {
    const existing = await db.get("SELECT * FROM blocks WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    if (!existing) return res.status(404).json({ error: "Bloco não encontrado" });
    const { name, totalMinutes, perTaskMinutes, instructions, order, sectionId } = req.body;
    // `undefined` é "não mexer"; `null` (ou vazio) tira a secção ao bloco.
    await db.run(
      `UPDATE blocks SET name = ?, totalMinutes = ?, perTaskMinutes = ?, instructions = ?, "order" = ?, sectionId = ? WHERE id = ? AND ownerId = ?`,
      [
        name?.trim() || existing.name,
        totalMinutes === undefined ? existing.totalMinutes : Number(totalMinutes) || 0,
        perTaskMinutes === undefined ? existing.perTaskMinutes : Number(perTaskMinutes) || 0,
        instructions === undefined ? existing.instructions : (instructions?.trim() || null),
        order === undefined ? existing.order : order,
        sectionId === undefined ? existing.sectionId : (sectionId || null),
        req.params.id,
        req.user.uid,
      ],
    );
    res.json({ success: true });
  }));

  app.delete("/api/blocks/:id", authMiddleware, ah(async (req, res) => {
    // Como nas áreas: as tarefas não são apagadas com o bloco, só deixam de lhe
    // pertencer. Apagar um bloco nunca pode perder trabalho.
    await db.run("UPDATE tasks SET blockId = NULL WHERE blockId = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    await db.run("DELETE FROM blocks WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    res.json({ success: true });
  }));

  app.get("/api/contacts", authMiddleware, ah(async (req, res) => {
    const contacts = await db.all("SELECT * FROM contacts WHERE ownerId = ? ORDER BY name ASC", [req.user.uid]);
    res.json(contacts);
  }));

  app.get("/api/contacts/search", authMiddleware, ah(async (req, res) => {
    const { email } = req.query;
    if (!email) { res.status(400).json({ error: "Missing email" }); return; }
    // Case-insensitive: "Nome@Dominio.pt" and "nome@dominio.pt" are the same
    // person, and senders arrive with whatever case their client used.
    const contact = await db.get("SELECT * FROM contacts WHERE ownerId = ? AND LOWER(email) = LOWER(?)", [req.user.uid, email]);
    if (!contact) { res.status(404).json({ error: "Not found" }); return; }
    res.json(contact);
  }));

  app.post("/api/contacts", authMiddleware, ah(async (req, res) => {
    const contact = req.body;
    const id = generateId();
    await db.run("INSERT INTO contacts (id, name, email, avatarUrl, ownerId, createdAt) VALUES (?, ?, ?, ?, ?, ?)", [id, contact.name || "Novo Contacto", contact.email || "", contact.avatarUrl || "", req.user.uid, Date.now()]);
    res.json({ ...contact, id, ownerId: req.user.uid });
  }));

  app.put("/api/contacts/:id", authMiddleware, ah(async (req, res) => {
    const { name, email, avatarUrl } = req.body;
    await db.run(
      "UPDATE contacts SET name = COALESCE(?, name), email = COALESCE(?, email), avatarUrl = COALESCE(?, avatarUrl) WHERE id = ? AND ownerId = ?",
      [name, email, avatarUrl, req.params.id, req.user.uid]
    );
    res.json({ success: true });
  }));

  app.delete("/api/contacts/:id", authMiddleware, ah(async (req, res) => {
    // Como nas áreas: quem fazia ou pediu a tarefa deixa de estar indicado, e
    // a tarefa fica. Um id de um contacto que já não existe não se vê em lado
    // nenhum, mas continuava a contar nos filtros e no relatório por pessoa.
    const uid = req.user.uid, id = req.params.id;
    await db.run("UPDATE tasks SET assigneeId = NULL WHERE assigneeId = ? AND ownerId = ?", [id, uid]);
    await db.run("UPDATE tasks SET requesterId = NULL WHERE requesterId = ? AND ownerId = ?", [id, uid]);
    await db.run("UPDATE goals SET requesterId = NULL WHERE requesterId = ? AND ownerId = ?", [id, uid]);
    await db.run("UPDATE goals SET waitingOnId = NULL WHERE waitingOnId = ? AND ownerId = ?", [id, uid]);
    await db.run("DELETE FROM contacts WHERE id = ? AND ownerId = ?", [req.params.id, req.user.uid]);
    res.json({ success: true });
  }));

  // Admin routes
  app.get("/api/admin/users", authMiddleware, requireAdmin, ah(async (req, res) => {
    const users = await db.all("SELECT id, email, addedAt FROM allowed_users ORDER BY addedAt DESC");
    res.json(users);
  }));

  app.post("/api/admin/users", authMiddleware, requireAdmin, ah(async (req, res) => {
    const { email } = req.body;
    if (!email) {
      res.status(400).json({ error: "Missing email" }); return;
    }
    const id = generateId();
    await db.run("INSERT INTO allowed_users (id, email, addedAt) VALUES (?, ?, ?)", [id, email.trim().toLowerCase(), Date.now()]);
    res.json({ id, email: email.trim().toLowerCase(), addedAt: Date.now() });
  }));

  app.delete("/api/admin/users/:id", authMiddleware, requireAdmin, ah(async (req, res) => {
    await db.run("DELETE FROM allowed_users WHERE id = ?", [req.params.id]);
    res.json({ success: true });
  }));

  // Um link para quem se esqueceu da palavra-passe, gerado pelo admin. Fica à
  // vista para o passar à mão, e segue também por email se houver SMTP. O
  // admin nunca escolhe nem vê a palavra-passe de ninguém, e a atual continua
  // a funcionar até o link ser usado.
  app.post("/api/admin/users/:id/reset-link", authMiddleware, requireAdmin, ah(async (req, res) => {
    const allowed = await db.get("SELECT email FROM allowed_users WHERE id = ?", [req.params.id]);
    const user = allowed && (await db.get("SELECT uid, email FROM users WHERE email = ?", [allowed.email]));
    if (!user) {
      res.status(404).json({ error: allowed ? "Esta pessoa ainda não criou conta." : "Utilizador não encontrado." });
      return;
    }
    const link = resetLink(req, await createResetToken(user.uid, ADMIN_RESET_TTL_MS));
    let emailed = false;
    try {
      emailed = await sendResetEmail(user.email, link, "24 horas");
    } catch (err) {
      console.error("envio do email para repor a palavra-passe falhou:", err);
    }
    res.json({ email: user.email, link, emailed });
  }));

  /**
   * Uma app estática à parte, servida em /2et.
   *
   * Não tem nada a ver com a Flow: é uma PWA independente que aproveita este
   * endereço e este servidor. Vive em `extra/` e não em `src/` justamente para
   * a separação ser visível — não entra no build da Flow, não partilha código,
   * e apagá-la não mexe em nada aqui.
   *
   * Montada ANTES do vite (em desenvolvimento) e do catch-all da SPA (em
   * produção): qualquer um dos dois responde a tudo o que não reconhece com o
   * index.html da Flow, e engolia estes caminhos.
   *
   * Sem autenticação, como o resto do que é servido em estático — é uma página
   * pública, e quem souber o endereço abre-a.
   */
  app.use(
    "/2et",
    express.static(path.join(process.cwd(), "extra", "2etimer"), {
      setHeaders: (res, filePath) => {
        // O service worker nunca pode vir de cache: uma cópia velha dele fica
        // a decidir o que a app vê durante horas, e é o único ficheiro que se
        // auto-perpetua se for mal guardado.
        if (filePath.endsWith("sw.js")) res.setHeader("Cache-Control", "no-cache");
      },
    }),
  );

  // --- Vite Middleware ---
  if (!IS_PRODUCTION) {
    // Importado só aqui: em produção não há razão para o carregar.
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Só o cliente. O servidor compilado e o seu .map ficam em dist/, um nível
    // acima, e já estiveram à vista de quem pedisse /server.cjs.
    const distPath = path.join(process.cwd(), "dist", "client");

    // A sessão vive no localStorage, por isso um script injetado levava-a. A
    // política só deixa correr os ficheiros da Flow e o script em linha do
    // index.html (o do tema), reconhecido pelo hash: calculado no arranque para
    // não se desatualizar quando o script mudar.
    const indexHtml = fs.readFileSync(path.join(distPath, "index.html"), "utf8");
    const inlineHashes = [...indexHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
      ([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`,
    );
    const csp = [
      "default-src 'self'",
      ["script-src 'self'", ...inlineHashes].join(" "),
      // As bibliotecas de arrasto e de animação escrevem estilos em linha.
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ");
    app.use((req, res, next) => {
      res.setHeader("Content-Security-Policy", csp);
      next();
    });
    // O service worker e o index.html são por onde o browser descobre que há
    // versão nova: nunca podem ficar em cache HTTP, senão um deploy fica
    // escondido atrás da casca antiga. Os ficheiros em assets/ têm o hash no
    // nome, por isso podem ficar em cache para sempre.
    const noCache = (filePath: string) =>
      /(^|[\\/])(sw\.js|workbox-[^\\/]+\.js|index\.html)$/.test(filePath);
    app.use(express.static(distPath, {
      setHeaders(res, filePath) {
        if (noCache(filePath)) res.setHeader("Cache-Control", "no-cache");
        else if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      },
    }));
    // Unknown API routes should 404 as JSON, not fall through to the SPA shell.
    app.use("/api", (req, res) => {
      res.status(404).json({ error: "Not found" });
    });
    app.get('*', (req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Global error handler: turns a thrown/rejected handler into a 500 JSON
  // response instead of a hung request.
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error("Unhandled route error:", err);
    if (res.headersSent) return next(err);
    res.status(500).json({ error: "Internal server error" });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

// extend express request
declare global {
  namespace Express {
    interface Request {
      user?: any;
    }
  }
}

startServer().catch(console.error);
