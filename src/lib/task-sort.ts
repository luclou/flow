import { Task } from "@/src/types";

/**
 * As ordenações do botão "Ordenar", na lista e no quadro — uma regra só para
 * os dois, que até aqui a tinham copiada.
 */
export type TaskSort = "order" | "dueDate" | "deadline" | "alphabetic";

export const SORT_OPTIONS: { value: TaskSort; label: string }[] = [
  { value: "order", label: "Manual (Arrastar)" },
  { value: "dueDate", label: "Data planeada" },
  { value: "deadline", label: "Prazo" },
  { value: "alphabetic", label: "Alfabética" },
];

/** Datas em falta vão para o fim; entre duas sem data, fica a ordem manual. */
const byDate = (a: number | null | undefined, b: number | null | undefined) => {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a - b;
};

export const compareTasks = (sortBy: TaskSort) => (a: Task, b: Task): number => {
  if (sortBy === "dueDate") return byDate(a.dueDate, b.dueDate) || a.order - b.order;
  if (sortBy === "deadline") return byDate(a.deadline, b.deadline) || a.order - b.order;
  if (sortBy === "alphabetic") return a.title.localeCompare(b.title);
  return a.order - b.order;
};
