import { Task } from "@/src/types";

/** As subtarefas de uma tarefa, para o anel do círculo. Nada numa tarefa sem
 *  subtarefas — qualquer tarefa pode tê-las, e o anel aparece quando as tem. */
export const stepsOf = (subtasks: Task[]): { done: number; total: number } | undefined =>
  subtasks.length > 0
    ? { done: subtasks.filter((s) => s.status === "done").length, total: subtasks.length }
    : undefined;
