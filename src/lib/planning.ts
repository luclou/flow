import { Task } from "@/src/types";

/**
 * O dia, para o Hoje.
 *
 * Houve aqui um planeamento do dia (plano vs extra, blocos, âncoras). Saiu na
 * v1.60: o Hoje passou a ser só o que tem data de hoje, e por baixo o que
 * ficou para trás. As colunas `planned`, `plannedFor`, `plannedAt`, `blockId`
 * e `anchorFor` continuam na base, mas nada as lê nem as escreve.
 */

/** Meia-noite do dia de um instante, na hora local. */
export const startOfDay = (ms: number): number => new Date(ms).setHours(0, 0, 0, 0);

export const todayStart = (): number => startOfDay(Date.now());

/** A data planeada cai no dia `day` (meia-noite local). */
export const isDueOn = (task: Pick<Task, "dueDate">, day: number = todayStart()): boolean =>
  task.dueDate != null && startOfDay(task.dueDate) === day;

/**
 * Por fazer e já passou de data: a data planeada OU o prazo são anteriores ao
 * dia `day`. Uma tarefa com data de hoje fica no Hoje mesmo com o prazo
 * ultrapassado — o prazo vê-se no chip dela, e mostrá-la nas duas zonas era
 * contá-la duas vezes.
 */
export const isOverdue = (task: Pick<Task, "dueDate" | "deadline" | "status">, day: number = todayStart()): boolean =>
  task.status !== "done" &&
  !isDueOn(task, day) &&
  ((task.dueDate != null && task.dueDate < day) || (task.deadline != null && task.deadline < day));
