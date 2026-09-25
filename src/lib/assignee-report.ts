import { Contact, List, Task } from "@/src/types";
import { parseReference } from "@/src/lib/utils";

/** Um endereço, por oposição a texto livre. A mesma classificação que a app
 *  usa nos cartões — para não haver duas ideias do que é uma ligação. */
const isLink = (value: string): boolean => {
  const parsed = parseReference(value);
  return !!parsed && parsed.kind !== "text";
};

/**
 * A lista das tarefas de uma pessoa, em texto pronto a colar.
 *
 * Texto simples e não Markdown: isto vai para um email, um Teams ou uma
 * mensagem, onde o Markdown aparece como lixo de asteriscos. A exportação de um
 * espaço (src/lib/markdown-export.ts) serve outro fim — um ficheiro para
 * guardar — e por isso continua a ser Markdown.
 *
 * Só o que está por fazer. É uma lista para combinar trabalho com alguém, e as
 * tarefas já fechadas não são assunto; o número aberto vai no cabeçalho para
 * quem recebe saber de quanto se fala.
 */

const PRIORITY_WORD: Record<number, string> = { 1: "urgente", 2: "alta", 3: "normal" };

const pad = (n: number) => String(n).padStart(2, "0");

/** "25/09/2026 14:32" — sem depender do locale de quem lê. */
const stamp = (ms: number): string => {
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** "22/09/2026" */
const shortDate = (ms: number): string => {
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

export interface AssigneeReportInput {
  contact: Contact;
  /** Já decifradas, e já só as desta pessoa. */
  tasks: Task[];
  subtasksByParent: Map<string, Task[]>;
  lists: List[];
  now?: number;
}

export const buildAssigneeReport = ({
  contact, tasks, subtasksByParent, lists, now = Date.now(),
}: AssigneeReportInput): string => {
  const open = tasks.filter((t) => t.status !== "done");
  const lines: string[] = [];

  lines.push(`Tarefas de ${contact.name}`);
  lines.push(`${open.length} ${open.length === 1 ? "tarefa aberta" : "tarefas abertas"} · lista gerada a ${stamp(now)}`);

  if (open.length === 0) {
    lines.push("");
    lines.push("Não há nada atribuído a esta pessoa.");
    return lines.join("\n");
  }

  // Agrupadas pelo espaço onde vivem: é a divisão que quem recebe reconhece,
  // e sem ela uma lista de vinte tarefas é uma parede.
  const nameOfList = (id: string) => lists.find((l) => l.id === id)?.name ?? "Entrada";
  const groups = new Map<string, Task[]>();
  for (const task of open) {
    const key = nameOfList(task.listId);
    groups.set(key, [...(groups.get(key) ?? []), task]);
  }

  let n = 0;
  for (const [listName, group] of [...groups].sort(([a], [b]) => a.localeCompare(b, "pt"))) {
    lines.push("");
    lines.push(listName.toUpperCase());

    // Prioridade primeiro, depois quem tem data mais próxima. Uma tarefa sem
    // data vai para o fim do seu nível: não é mais urgente por não ter prazo.
    const sorted = [...group].sort(
      (a, b) =>
        (a.priority ?? 4) - (b.priority ?? 4) ||
        (a.dueDate ?? Number.MAX_SAFE_INTEGER) - (b.dueDate ?? Number.MAX_SAFE_INTEGER),
    );

    for (const task of sorted) {
      n += 1;
      const marks: string[] = [];
      // Só as prioridades que dizem alguma coisa: marcar "baixa" em metade das
      // linhas é ruído, e "normal" não é informação nenhuma.
      if (task.priority != null && task.priority <= 2) marks.push(PRIORITY_WORD[task.priority]);
      if (task.dueDate != null) marks.push(`para ${shortDate(task.dueDate)}`);
      const tail = marks.length ? `  (${marks.join(", ")})` : "";
      lines.push(`${n}. ${task.title.replace(/\s*\n\s*/g, " ").trim()}${tail}`);

      // A linha dos passos só existe quando ainda há passos POR FAZER. Sem
      // subtarefas não há nada a dizer; com todas feitas também não — quem
      // recebe esta lista quer saber o que falta, e "está tudo feito mas a
      // tarefa continua aberta" é assunto de quem a gere, não de quem a faz.
      const subs = subtasksByParent.get(task.id) ?? [];
      const next = [...subs].sort((a, b) => a.order - b.order).find((s) => s.status !== "done");
      if (next) {
        const done = subs.filter((s) => s.status === "done").length;
        const word = subs.length === 1 ? "passo feito" : "passos feitos";
        lines.push(`   ${done} de ${subs.length} ${word} · a seguir: ${next.title.replace(/\s*\n\s*/g, " ").trim()}`);
      }

      // A referência só entra quando é TEXTO — um assunto de email, um número
      // de processo. Um endereço fica de fora: os do Planner têm duzentos
      // caracteres, e cinco deles transformam uma lista de cinco tarefas numa
      // parede que ninguém lê na mensagem para onde isto vai. Quem recebe
      // chega ao sítio pelos seus próprios meios; o que precisa daqui é de
      // saber DE QUE tarefa se fala.
      const ref = task.reference?.trim();
      if (ref && !isLink(ref)) lines.push(`   ref: ${ref}`);
    }
  }

  return lines.join("\n");
};

/** "tarefas-alexandre-reis-20260925.txt" */
export const reportFilename = (contact: Contact, now = Date.now()): string => {
  const slug = contact.name
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "contacto";
  const d = new Date(now);
  return `tarefas-${slug}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.txt`;
};
