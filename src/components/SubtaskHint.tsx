import React from "react";
import { ListTree } from "lucide-react";
import { updateTask } from "@/src/lib/api";
import { TaskCheckbox } from "@/src/components/TaskCheckbox";
import { Task } from "@/src/types";
import { nextPendingSubtask } from "@/src/components/SubtaskList";
import { useCompletionGrace } from "@/src/lib/use-completion-grace";
import { cn } from "@/src/lib/utils";

/**
 * As subtarefas no cartão, à maneira do Todoist: um chip «n/m» na linha dos
 * metadados e, por baixo, as que estão por fazer, uma por linha, com o seu
 * círculo e um fio a separá-las.
 *
 * Qualquer tarefa pode ter subtarefas. Já houve um tipo «Com subtarefas», e
 * com ele um cartão que dizia «Ainda sem subtarefas» ou perguntava «E agora?»
 * quando os passos acabavam — mensagens sobre a forma da tarefa em vez de
 * sobre o trabalho. Agora uma tarefa sem subtarefas não desenha nada, e uma
 * com todas feitas mostra só o chip.
 */

const sortByOrder = (subtasks: Task[]) => [...subtasks].sort((a, b) => a.order - b.order);

/** «⌥ 1/3» — quantas estão feitas. Nada numa tarefa sem subtarefas. */
export const SubtaskChip: React.FC<{ subtasks: Task[]; className?: string }> = ({ subtasks, className }) => {
  if (subtasks.length === 0) return null;
  const done = subtasks.filter((s) => s.status === "done").length;
  return (
    <span
      className={cn("ui-meta text-slate-500 dark:text-slate-400", className)}
      title={`${done} de ${subtasks.length} subtarefas concluídas`}
    >
      <ListTree size={12} aria-hidden />
      <span className="font-mono text-2xs">{done}/{subtasks.length}</span>
    </span>
  );
};

/**
 * As subtarefas por fazer, uma por linha. As concluídas saem (o chip diz
 * quantas são), mas só depois da animação: sem `useCompletionGrace` a linha
 * desmontava-se no mesmo fotograma do clique e o círculo nunca chegava a
 * celebrar.
 *
 * `card`: no cartão do quadro os fios vão de borda a borda, como no Todoist, e
 * os círculos alinham com o da tarefa. `row`: na lista a tarefa já é uma linha
 * da folha, por isso as subtarefas recuam para debaixo do título.
 *
 * O título da linha não é botão: o clique segue para o cartão (que abre a
 * tarefa) e o arrasto continua a pegar daqui — o @hello-pangea/dnd recusa
 * começar um arrasto num elemento interactivo. Só o círculo é botão.
 */
export const SubtaskRows: React.FC<{
  subtasks: Task[];
  variant: "card" | "row";
  className?: string;
}> = ({ subtasks, variant, className }) => {
  const held = useCompletionGrace(subtasks);
  const shown = sortByOrder(subtasks).filter((s) => s.status !== "done" || held.has(s.id));
  if (shown.length === 0) return null;

  return (
    <ul
      aria-label="Subtarefas"
      className={cn(
        variant === "card"
          ? "-mx-3.5 -mb-1 mt-2.5 border-t border-slate-100 dark:border-slate-800"
          : "mt-1 ml-[30px] max-w-xl",
        className,
      )}
    >
      {shown.map((s) => {
        const done = s.status === "done";
        return (
          <li
            key={s.id}
            data-subtask-row={s.id}
            className={cn(
              "flex min-w-0 items-start gap-3 border-slate-100 dark:border-slate-800",
              variant === "card"
                ? "border-t px-3.5 py-2 first:border-t-0"
                : "border-t py-1.5",
            )}
          >
            <TaskCheckbox
              status={s.status}
              priority={s.priority}
              label="Concluir subtarefa"
              onToggle={() => updateTask(s.id, { status: done ? "pending" : "done" }).catch(console.error)}
              className="mt-px"
            />
            <span
              className={cn(
                "min-w-0 flex-1 break-words text-sm leading-5",
                done ? "text-slate-400 line-through dark:text-slate-500" : "text-slate-700 dark:text-slate-200",
              )}
            >
              {s.title}
            </span>
          </li>
        );
      })}
    </ul>
  );
};

/**
 * A versão discreta, de uma linha: o próximo passo e quantos estão dados. É a
 * do planeamento do dia — aí a pessoa já está a escolher o que fazer, e uma
 * lista inteira competiria com essa escolha — e a das colunas de espera, onde
 * o cartão encolhe de propósito.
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

  return (
    <div className={cn("flex min-w-0 gap-1.5 text-xs", wrap ? "items-start" : "items-center", className)}>
      <span aria-hidden className={cn("shrink-0", next ? "text-slate-300 dark:text-slate-600" : "text-green-600 dark:text-green-500")}>
        {next ? "↳" : "✓"}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1",
          wrap ? "break-words" : "truncate",
          next ? "text-slate-500 dark:text-slate-400" : "text-slate-400 dark:text-slate-500",
        )}
        title={next?.title}
      >
        {next ? next.title : "Subtarefas concluídas"}
      </span>
      <span className="shrink-0 font-mono text-2xs text-slate-400 dark:text-slate-500">
        {done}/{subtasks.length}
      </span>
    </div>
  );
};

/** Há uma subtarefa por fazer. */
export const hasNextStep = (subtasks: Task[]): boolean => nextPendingSubtask(subtasks) !== undefined;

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
