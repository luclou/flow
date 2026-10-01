import { Task } from "@/src/types";

/** Os passos de uma tarefa, para o anel do círculo. Nada numa tarefa simples. */
export const stepsOf = (task: Task, subtasks: Task[]): { done: number; total: number } | undefined =>
  task.kind === "multi"
    ? { done: subtasks.filter((s) => s.status === "done").length, total: subtasks.length }
    : undefined;
