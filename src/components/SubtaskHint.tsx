import React from "react";
import { ArrowRight } from "lucide-react";
import { updateTask } from "@/src/lib/api";
import { TaskCheckbox } from "@/src/components/TaskCheckbox";
import { Task } from "@/src/types";
import { nextPendingSubtask } from "@/src/components/SubtaskList";
import { cn } from "@/src/lib/utils";

/**
 * O que um cartão mostra das suas subtarefas: o próximo passo, como uma linha
 * de árvore por baixo da tarefa — com o seu próprio círculo, a ligar ao da
 * tarefa —, e quantos já estão dados.
 *
 * A tarefa-mãe diz de que se trata (e recua, esmaecida); isto diz o que fazer
 * AGORA, e é a única coisa que a pessoa tem de ler para começar. O texto tem o
 * peso do título e a estrutura em árvore diz que é um passo sem depender da
 * cor. Já não havendo nada por fazer, volta a ser discreto.
 *
 * Uma tarefa simples não desenha nada. Uma «com subtarefas» ainda vazia desenha
 * uma caixa tracejada: fica claro que é uma tarefa de passos e que lhe falta o
 * primeiro.
 */
export const SubtaskHint: React.FC<{
  subtasks: Task[];
  className?: string;
  /** No planeamento o nome tem de se ler inteiro: é com a subtarefa que se
   *  assume o compromisso do dia, e cortá-la a meio esconde justamente isso. */
  wrap?: boolean;
  /** A versão discreta, de uma linha. É a do planeamento do dia: aí a pessoa já
   *  está a escolher o que fazer, e o destaque competiria com essa escolha. */
  quiet?: boolean;
  /** A tarefa é `multi`. Sem subtarefas ainda, diz que faltam em vez de se calar. */
  multi?: boolean;
  /** A prioridade da tarefa-mãe: o círculo do passo herda-lhe a cor. */
  priority?: number;
}> = ({ subtasks, className, wrap = false, quiet = false, multi = false, priority }) => {
  if (subtasks.length === 0) {
    if (!multi || quiet) return null;
    return (
      <div
        className={cn(
          "mt-2 flex min-w-0 items-center gap-2 rounded-md border border-dashed border-slate-300 px-2 py-1.5 text-xs text-slate-500 dark:border-slate-600 dark:text-slate-400",
          className,
        )}
      >
        <ArrowRight aria-hidden size={13} className="shrink-0 text-slate-400 dark:text-slate-500" />
        <span className="min-w-0 flex-1 truncate">Ainda sem subtarefas</span>
      </div>
    );
  }

  const next = nextPendingSubtask(subtasks);
  const done = subtasks.filter((s) => s.status === "done").length;

  if (quiet) {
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
  }

  if (!next) {
    return (
      <div className={cn("mt-2 flex min-w-0 items-center gap-1.5 text-xs", className)}>
        <span aria-hidden className="shrink-0 text-green-600 dark:text-green-500">✓</span>
        <span className="min-w-0 flex-1 truncate text-slate-400 dark:text-slate-500">Subtarefas concluídas</span>
        <span className="shrink-0 font-mono text-2xs text-slate-400 dark:text-slate-500">
          {done}/{subtasks.length}
        </span>
      </div>
    );
  }

  return (
    <div className={cn("relative mt-2 flex min-w-0 items-start gap-2", className)}>
      {/* O cotovelo da árvore: sobe até à haste que o cartão desenha por baixo
          do círculo da tarefa (8px de margem + meio círculo da subtarefa) e
          vira para ela. Em coordenadas fixas porque as duas peças assentam na
          mesma grelha: círculo de 18px, 12px de intervalo, este bloco a 30px. */}
      <span
        aria-hidden
        className="absolute -left-[21px] -top-2 h-[17px] w-[21px] rounded-bl-lg border-b border-l border-slate-300 dark:border-slate-600"
      />
      <TaskCheckbox
        status={next.status}
        priority={priority}
        label="Concluir subtarefa"
        onToggle={() => updateTask(next.id, { status: "done" }).catch(console.error)}
      />
      <div
        className={cn(
          "min-w-0 flex-1 text-xs font-medium leading-[18px] text-slate-900 dark:text-slate-50",
          wrap ? "break-words" : "line-clamp-2 break-words",
        )}
        title={next.title}
      >
        <span className="sr-only">A seguir: </span>
        {next.title}
      </div>
      <span className="shrink-0 font-mono text-2xs leading-[18px] text-blue-600 dark:text-blue-400">
        {done}/{subtasks.length}
      </span>
    </div>
  );
};

/** Há um passo por dar. É o que faz a tarefa-mãe recuar no cartão, para o
 *  olho ir dar ao passo. */
export const hasNextStep = (subtasks: Task[]): boolean => nextPendingSubtask(subtasks) !== undefined;

/** A haste que liga o círculo da tarefa ao cotovelo do passo, por baixo dele.
 *  Vive na coluna do círculo, que estica até à altura do título — por isso
 *  acompanha um título de várias linhas sem medir nada. */
export const StepStem: React.FC = () => (
  <span aria-hidden className="ml-[9px] mt-px w-px flex-1 bg-slate-300 dark:bg-slate-600" />
);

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
