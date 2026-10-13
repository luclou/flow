import { format } from "date-fns";
import { pt } from "date-fns/locale";
import { Area, Block, Comment, Contact, Goal, Label, List, RESPONSIBILITY_RINGS, Section, Task, TaskLink } from "@/src/types";
import { parseReference } from "@/src/lib/utils";
import { otherEndOf } from "@/src/lib/links";

/**
 * Exportação de um espaço para Markdown.
 *
 * Corre no cliente, e não no servidor, por uma razão que não é de comodidade:
 * num espaço cifrado o servidor só tem criptograma — o título e a descrição em
 * claro existem apenas aqui, depois de a chave ter sido usada. Um export feito
 * no servidor devolveria um ficheiro de `enc1:...`. Ver src/lib/task-crypto.ts.
 *
 * O formato é CommonMark simples, sem HTML: tem de se ler bem tanto em bruto,
 * num editor de texto, como renderizado no GitHub, no Obsidian ou colado num
 * email. Daí as caixas `- [ ]`/`- [x]`, que são a convenção que toda a gente
 * reconhece, e a metainformação numa cauda discreta a seguir ao título em vez
 * de em linhas próprias — uma lista de tarefas lê-se de relance, e uma tarefa
 * por linha é o que permite isso.
 */

interface RenderContext {
  areas: Area[];
  contacts: Contact[];
  labels: Label[];
  goals: Goal[];
  blocks: Block[];
  /** Título de cada tarefa do espaço, para nomear a outra ponta de uma ligação. */
  titles: Map<string, string>;
  linksByTask: Map<string, TaskLink[]>;
  commentsByTask: Map<string, Comment[]>;
}

const PRIORITY_NAMES: Record<number, string> = {
  1: "Urgente",
  2: "Alta",
  3: "Normal",
  4: "Baixa",
};

/**
 * Markdown não tem escape para tudo, mas os caracteres que estragam a linha de
 * uma tarefa são poucos: os que abrem ênfase ou uma ligação, e a barra que os
 * escaparia. Uma barra invertida à frente resolve, e o texto em bruto continua
 * legível.
 */
const escapeInline = (text: string): string => text.replace(/([\\`*_[\]<>])/g, "\\$1");

/** O título com o tratamento mínimo para não partir a lista: sem quebras de linha. */
const titleLine = (title: string): string => escapeInline(title.replace(/\s*\n\s*/g, " ").trim());

const checkbox = (task: Task): string => (task.status === "done" ? "[x]" : "[ ]");

/**
 * A cauda de metainformação. Só entra o que a tarefa tem de facto: uma tarefa
 * sem data, sem área e sem responsável fica com uma linha só, e é assim que a
 * maior parte fica.
 *
 * A prioridade "Baixa" é o valor por omissão do servidor para qualquer tarefa
 * criada sem escolher uma, por isso não se escreve — dizê-la em todas as linhas
 * seria ruído a fingir que é informação.
 */
const metaTail = (task: Task, ctx: RenderContext): string => {
  const bits: string[] = [];

  if (task.priority && task.priority !== 4) bits.push(`\`${PRIORITY_NAMES[task.priority]}\``);
  // Com a palavra à frente: duas datas soltas na mesma linha não se distinguiam.
  if (task.dueDate) bits.push(`planeada ${format(task.dueDate, "d MMM yyyy", { locale: pt })}`);
  if (task.deadline) bits.push(`prazo ${format(task.deadline, "d MMM yyyy", { locale: pt })}`);

  const area = task.areaId ? ctx.areas.find((a) => a.id === task.areaId) : undefined;
  const ring = task.responsibility != null ? RESPONSIBILITY_RINGS[task.responsibility] : undefined;
  if (area && ring) bits.push(`${escapeInline(area.name)} › ${ring.name}`);
  else if (area) bits.push(escapeInline(area.name));
  else if (ring) bits.push(ring.name);

  const assignee = task.assigneeId ? ctx.contacts.find((c) => c.id === task.assigneeId) : undefined;
  if (assignee) bits.push(`@${escapeInline(assignee.name)}`);

  const requester = task.requesterId ? ctx.contacts.find((c) => c.id === task.requesterId) : undefined;
  if (requester) bits.push(`pedido por @${escapeInline(requester.name)}`);

  const goal = task.goalId ? ctx.goals.find((g) => g.id === task.goalId) : undefined;
  if (goal) bits.push(`objetivo: ${escapeInline(goal.name)}`);

  const block = task.blockId ? ctx.blocks.find((b) => b.id === task.blockId) : undefined;
  if (block) bits.push(`bloco ${escapeInline(block.name)}`);

  // Só as pontas que vivem neste espaço: uma ligação é sempre dentro do mesmo
  // espaço, mas um título que não se consegue nomear não vale a pena mostrar.
  const linked = (ctx.linksByTask.get(task.id) ?? [])
    .map((l) => ctx.titles.get(otherEndOf(l, task.id)))
    .filter((t): t is string => !!t);
  if (linked.length > 0) bits.push(`ligada a ${linked.map((t) => `«${titleLine(t)}»`).join(", ")}`);

  const names = (task.labels ?? [])
    .map((id) => ctx.labels.find((l) => l.id === id)?.name)
    .filter((n): n is string => !!n);
  if (names.length > 0) bits.push(names.map((n) => `#${escapeInline(n)}`).join(" "));

  // A referência é a única que pode ser uma ligação a sério. `<...>` é a forma
  // automática do CommonMark e evita ter de escapar o que vai lá dentro.
  const ref = parseReference(task.reference);
  if (ref) bits.push(ref.kind === "url" ? `<${ref.href}>` : `\`${ref.display}\``);

  return bits.length > 0 ? ` — ${bits.join(" · ")}` : "";
};

/**
 * A descrição vai como citação, indentada para dentro do item.
 *
 * Uma citação pode interromper um parágrafo em CommonMark, o que é o que deixa
 * pôr isto na linha logo a seguir ao título sem uma linha em branco pelo meio —
 * e sem a linha em branco a lista fica "tight", que é a que não ganha espaço a
 * mais entre itens quando renderizada.
 *
 * Entre cada duas linhas vai um `>` sozinho. Sem ele, duas linhas seguidas de
 * uma citação são o MESMO parágrafo e a quebra desaparece ao renderizar — uma
 * descrição escrita em três linhas saía como um bloco corrido. O `>` vazio
 * separa-as em parágrafos sem introduzir uma linha em branco, que tornaria a
 * lista inteira "loose".
 */
const descriptionBlock = (description: string, indent: string): string[] => {
  const out: string[] = [];
  for (const line of description.replace(/\r\n/g, "\n").split("\n")) {
    if (out.length > 0) out.push(`${indent}>`);
    const text = line.trim();
    if (text) out.push(`${indent}> ${text}`);
  }
  return out;
};

/**
 * Os comentários são o registo do que se passou, não o que a tarefa é — por
 * isso vão depois da descrição e das subtarefas, num item próprio. Uma quebra
 * de linha dentro de um comentário sai como `\` no fim da linha (quebra
 * forçada do CommonMark), para não colar dois parágrafos num só.
 */
const commentBlock = (comments: Comment[]): string[] => {
  const out = ["  - **Comentários**"];
  for (const c of comments) {
    const [first, ...rest] = c.body.replace(/\r\n/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
    if (!first) continue;
    out.push(`    - *${format(c.createdAt, "d MMM yyyy", { locale: pt })}* — ${escapeInline(first)}${rest.length ? "\\" : ""}`);
    rest.forEach((line, i) => out.push(`      ${escapeInline(line)}${i < rest.length - 1 ? "\\" : ""}`));
  }
  return out;
};

const renderTask = (task: Task, subtasks: Task[], ctx: RenderContext): string[] => {
  const lines = [`- ${checkbox(task)} **${titleLine(task.title)}**${metaTail(task, ctx)}`];

  const description = (task.description ?? "").trim();
  if (description) lines.push(...descriptionBlock(description, "  "));

  for (const sub of subtasks) {
    lines.push(`  - ${checkbox(sub)} ${titleLine(sub.title)}`);
  }

  const comments = ctx.commentsByTask.get(task.id) ?? [];
  if (comments.length > 0) lines.push(...commentBlock(comments));

  return lines;
};

export interface ExportInput {
  list: List;
  sections: Section[];
  /** Já decifradas, se o espaço for cifrado. */
  tasks: Task[];
  subtasks: Task[];
  areas: Area[];
  contacts: Contact[];
  labels: Label[];
  goals?: Goal[];
  blocks?: Block[];
  links?: TaskLink[];
  /** Já decifrados, se o espaço for cifrado. */
  comments?: Comment[];
  /** Injectável para o teste poder fixar o relógio. */
  now?: number;
}

export const buildMarkdown = ({
  list,
  sections,
  tasks,
  subtasks,
  areas,
  contacts,
  labels,
  goals = [],
  blocks = [],
  links = [],
  comments = [],
  now = Date.now(),
}: ExportInput): string => {
  const titles = new Map([...tasks, ...subtasks].map((t) => [t.id, t.title]));

  const linksByTask = new Map<string, TaskLink[]>();
  for (const link of links) {
    for (const id of [link.taskId, link.linkedTaskId]) {
      linksByTask.set(id, [...(linksByTask.get(id) ?? []), link]);
    }
  }

  const commentsByTask = new Map<string, Comment[]>();
  for (const c of [...comments].sort((a, b) => a.createdAt - b.createdAt)) {
    commentsByTask.set(c.taskId, [...(commentsByTask.get(c.taskId) ?? []), c]);
  }

  const ctx: RenderContext = { areas, contacts, labels, goals, blocks, titles, linksByTask, commentsByTask };

  const subtasksByParent = new Map<string, Task[]>();
  for (const sub of subtasks) {
    if (!sub.parentId) continue;
    const list = subtasksByParent.get(sub.parentId);
    if (list) list.push(sub);
    else subtasksByParent.set(sub.parentId, [sub]);
  }
  for (const group of subtasksByParent.values()) group.sort((a, b) => a.order - b.order);

  const done = tasks.filter((t) => t.status === "done").length;
  const subDone = subtasks.filter((t) => t.status === "done").length;

  const out: string[] = [
    `# ${titleLine(list.name)}`,
    "",
    `*Exportado a ${format(now, "d 'de' MMMM 'de' yyyy 'às' HH:mm", { locale: pt })}*`,
    "",
  ];

  // O resumo é uma frase e não uma tabela: são três números, e uma tabela de
  // três linhas no topo de um ficheiro pesa mais do que o que diz.
  const summary = [`**${tasks.length}** ${tasks.length === 1 ? "tarefa" : "tarefas"}`];
  if (tasks.length > 0) summary.push(`${tasks.length - done} por fazer`, `${done} ${done === 1 ? "concluída" : "concluídas"}`);
  if (subtasks.length > 0) {
    summary.push(`**${subtasks.length}** ${subtasks.length === 1 ? "subtarefa" : "subtarefas"} (${subDone} ${subDone === 1 ? "concluída" : "concluídas"})`);
  }
  out.push(summary.join(" · "), "", "---", "");

  // As secções pela ordem do quadro; as tarefas sem secção vão para o fim, num
  // grupo próprio, para nunca desaparecerem de um export só por não terem sido
  // arrumadas.
  const ordered = [...sections].sort((a, b) => a.order - b.order);
  const groups: { name: string; description?: string | null; tasks: Task[] }[] = ordered.map((s) => ({
    name: s.name,
    description: s.description,
    tasks: tasks.filter((t) => t.sectionId === s.id),
  }));
  const loose = tasks.filter((t) => !t.sectionId || !ordered.some((s) => s.id === t.sectionId));
  if (loose.length > 0) groups.push({ name: "Sem secção", tasks: loose });

  if (tasks.length === 0) {
    out.push("*Este espaço não tem tarefas.*", "");
  }

  for (const group of groups) {
    // Uma secção vazia continua a aparecer: faz parte da estrutura do espaço, e
    // saber que uma coluna está vazia é informação.
    out.push(`## ${titleLine(group.name)}`, "");

    const note = (group.description ?? "").trim();
    if (note) out.push(...descriptionBlock(note, ""), "");

    if (group.tasks.length === 0) {
      out.push("*Sem tarefas.*", "");
      continue;
    }

    // Por fazer primeiro, concluídas no fim — a mesma ordem que a app mostra,
    // e a que serve para quem abre o ficheiro à procura do que falta.
    const pending = group.tasks.filter((t) => t.status !== "done").sort((a, b) => a.order - b.order);
    const finished = group.tasks.filter((t) => t.status === "done").sort((a, b) => b.updatedAt - a.updatedAt);

    for (const task of [...pending, ...finished]) {
      out.push(...renderTask(task, subtasksByParent.get(task.id) ?? [], ctx));
    }
    out.push("");
  }

  return `${out.join("\n").trimEnd()}\n`;
};

/**
 * `flow-principal-2026-09-16.md`. Sem acentos nem espaços: o ficheiro vai
 * parar a pastas, anexos e linhas de comando, e um nome com "ç" atravessa isso
 * tudo de formas diferentes conforme o sistema.
 */
export const exportFilename = (listName: string, now = Date.now()): string => {
  const slug = listName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `flow-${slug || "espaco"}-${format(now, "yyyy-MM-dd")}.md`;
};

/** Entrega o ficheiro ao browser. Sem rede: o conteúdo já está todo aqui. */
export const downloadMarkdown = (filename: string, content: string): void => {
  const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revogar já invalidava o download em curso no Safari; um tick chega.
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
