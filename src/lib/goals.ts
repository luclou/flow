import { Goal, GoalHorizon, GoalStatus, Task } from "@/src/types";

/**
 * Objetivos: o vocabulário, as contas e o próximo passo.
 *
 * O QUE ISTO DELIBERADAMENTE NÃO TEM: percentagem de conclusão. Um objetivo não
 * está 40% alcançado por estarem fechadas 4 das 10 tarefas — as que faltam
 * podem ser as difíceis, e as que se fizeram podem ter sido as erradas. Um
 * número falsamente preciso desencoraja a única pergunta que interessa, que é
 * "isto está a levar-me lá?".
 *
 * E não tem sinal de "parado há N semanas". Uma lista do que não andou não
 * produz acção: produz fuga da aplicação inteira. O que se mostra é o
 * contrário — as provas do que JÁ andou, que são combustível.
 */

export const HORIZON_LABEL: Record<GoalHorizon, string> = {
  mes: "este mês",
  trimestre: "este trimestre",
  ano: "este ano",
  "um-dia": "um dia",
};

/** Do mais perto ao mais longe — é a ordem em que se escolhe e em que se lê. */
export const HORIZONS: GoalHorizon[] = ["mes", "trimestre", "ano", "um-dia"];

export const STATUS_LABEL: Record<GoalStatus, string> = {
  activo: "a andar",
  espera: "em espera",
  conseguido: "conseguido",
  // Não "abandonado": é a mesma informação sem a palavra que envergonha, e
  // deixa a porta aberta para voltar.
  "posto-de-lado": "já não é para agora",
};

/** Um objetivo fechado — conseguido ou posto de lado — sai da frente. */
export const isClosed = (goal: Goal): boolean =>
  goal.status === "conseguido" || goal.status === "posto-de-lado";

/**
 * O próximo passo de um objetivo: a tarefa aberta de maior prioridade que
 * aponta para ele.
 *
 * É a peça central da funcionalidade, e não um extra. A dificuldade não é
 * querer — é começar, e um objetivo sem uma acção concreta ao lado é uma
 * declaração de intenções. Declarações de intenções não movem ninguém.
 */
export const nextStepOf = (goalId: string, tasks: Task[]): Task | undefined =>
  tasks
    .filter((t) => t.goalId === goalId && t.status !== "done" && t.parentId == null)
    .sort((a, b) => (a.priority ?? 4) - (b.priority ?? 4) || a.order - b.order)[0];

export interface GoalTally {
  /** Tarefas fechadas que apontam para este objetivo — as provas. */
  done: number;
  open: number;
}

export const tallyOf = (goalId: string, tasks: Task[]): GoalTally => {
  let done = 0;
  let open = 0;
  for (const t of tasks) {
    if (t.goalId !== goalId || t.parentId != null) continue;
    if (t.status === "done") done++;
    else open++;
  }
  return { done, open };
};

/**
 * A ordem em que os objetivos se lêem: primeiro os que andam, depois os que
 * esperam, e no fim os fechados — os mais recentes à cabeça, porque o que se
 * fechou ontem ainda interessa e o de há um ano é história.
 */
const RANK: Record<GoalStatus, number> = { activo: 0, espera: 1, conseguido: 2, "posto-de-lado": 3 };

export const byReadingOrder = (a: Goal, b: Goal): number =>
  RANK[a.status] - RANK[b.status] ||
  (isClosed(a) ? (b.closedAt ?? 0) - (a.closedAt ?? 0) : a.order - b.order);
