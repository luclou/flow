import React from "react";
import { Task } from "@/src/types";
import { nextPendingSubtask } from "@/src/components/SubtaskList";
import { cn } from "@/src/lib/utils";

/**
 * What a card shows about its subtasks: the next one still to do, plus how far
 * the task has got.
 *
 * The point is to say what the work in progress actually is — a card called
 * "Renovar contrato" tells you nothing about whether you are waiting on a quote
 * or on a signature. It is deliberately quieter than the title: smaller, muted,
 * and prefixed with a turnstile so it reads as a continuation rather than a
 * second title competing with the first.
 *
 * Nothing is rendered when a task has no subtasks, so cards that do not use
 * them are unchanged.
 */
export const SubtaskHint: React.FC<{
  subtasks: Task[];
  className?: string;
  /** No planeamento o nome tem de se ler inteiro: é com a subtarefa que se
   *  assume o compromisso do dia, e cortá-la a meio esconde justamente isso. */
  wrap?: boolean;
}> = ({ subtasks, className, wrap = false }) => {
  if (subtasks.length === 0) return null;

  const next = nextPendingSubtask(subtasks);
  const done = subtasks.filter((s) => s.status === "done").length;
  const allDone = !next;

  return (
    <div className={cn("flex min-w-0 gap-1.5 text-xs", wrap ? "items-start" : "items-center", className)}>
      <span
        aria-hidden
        className={cn("shrink-0", allDone ? "text-green-600 dark:text-green-500" : "text-slate-300 dark:text-slate-600")}
      >
        {allDone ? "✓" : "↳"}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1",
          wrap ? "break-words" : "truncate",
          allDone ? "text-slate-400 dark:text-slate-500" : "text-slate-500 dark:text-slate-400",
        )}
        title={next ? next.title : undefined}
      >
        {next ? next.title : "Subtarefas concluídas"}
      </span>
      <span className="shrink-0 font-mono text-2xs text-slate-400 dark:text-slate-500">
        {done}/{subtasks.length}
      </span>
    </div>
  );
};

/** Groups subtasks by their parent id, once per render. */
export const groupByParent = (subtasks: Task[]): Map<string, Task[]> => {
  const map = new Map<string, Task[]>();
  for (const s of subtasks) {
    if (!s.parentId) continue;
    const list = map.get(s.parentId);
    if (list) list.push(s);
    else map.set(s.parentId, [s]);
  }
  return map;
};
