import { CalendarClock } from "lucide-react";
import { Task } from "@/src/types";
import { cn } from "@/src/lib/utils";
import { deadlineToneClass, describeDeadline, shortDeadline } from "@/src/lib/dates";

/**
 * O prazo de uma tarefa na linha dos metadados — a mesma peça no quadro, na
 * lista, no Hoje e no planeamento.
 *
 * Distingue-se da data planeada pelo ícone e, sobretudo, pela palavra: "prazo
 * amanhã" ao lado de "13 out" lê-se como duas coisas diferentes sem legenda.
 * Numa tarefa feita não aparece: o prazo deixou de importar.
 */
export const DeadlineChip = ({ task, className }: { task: Pick<Task, "deadline" | "status">; className?: string }) => {
  if (task.deadline == null || task.status === "done") return null;
  const d = shortDeadline(task.deadline);
  return (
    <span className={cn("ui-meta", deadlineToneClass[d.tone], className)} title={describeDeadline(task.deadline).text}>
      <CalendarClock size={12} aria-hidden /> {d.text}
    </span>
  );
};

/** Há um prazo a mostrar? Para decidir se a linha dos metadados aparece. */
export const hasDeadline = (task: Pick<Task, "deadline" | "status">) =>
  task.deadline != null && task.status !== "done";
