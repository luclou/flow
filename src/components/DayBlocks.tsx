import React, { useState } from "react";
import { ChevronDown, ChevronRight, Info } from "lucide-react";
import { Block, Task } from "@/src/types";
import { BLOCK_FILL_CLASS, FILL_LABEL, blockLoad, formatLoad } from "@/src/lib/blocks";
import { nextPendingSubtask } from "@/src/components/SubtaskList";
import { countsForPlan } from "@/src/lib/planning";
import { TaskCheckbox } from "@/src/components/TaskCheckbox";
import { cn } from "@/src/lib/utils";

/**
 * O plano do dia mostrado pelos blocos da agenda.
 *
 * Substitui o agrupamento por secção: uma vez que o dia foi arrumado em blocos
 * no planeamento, é assim que ele se vive. A barra de cada bloco é a mesma do
 * ecrã de planeamento — mesma conta, mesmas cores, vindas de src/lib/blocks.ts.
 *
 * SOBRE O CLIQUE DE CONCLUIR: numa tarefa com subtarefas, o círculo fecha a
 * PRIMEIRA SUBTAREFA por fazer, e não a tarefa-mãe. É o que corresponde ao
 * compromisso que foi assumido no planeamento — numa tarefa grande, o que se
 * planeia para o dia é o próximo passo dela, não o todo. Fechar a tarefa
 * inteira continua a ser possível abrindo-a.
 */

export interface DayBlocksProps {
  blocks: Block[];
  /** As tarefas do plano do dia, já decifradas. */
  tasks: Task[];
  subtasksByParent: Map<string, Task[]>;
  /** Fecha (ou reabre) o que o clique no círculo deve fechar. */
  onToggle: (task: Task) => void;
  onEdit: (task: Task) => void;
}

/** O que um clique no círculo desta tarefa vai fechar. */
export const targetOfClick = (task: Task, subtasks: Task[]): Task =>
  nextPendingSubtask(subtasks) ?? task;

export const DayBlocks: React.FC<DayBlocksProps> = ({ blocks, tasks, subtasksByParent, onToggle, onEdit }) => {
  // Só o que o utilizador abriu ou fechou à mão fica guardado; o resto segue a
  // regra — o primeiro bloco aberto, os outros fechados. O dia começa no
  // primeiro bloco, e ver os cinco ao mesmo tempo é ver trabalho que ainda não
  // é para agora.
  const [openState, setOpenState] = useState<Record<string, boolean>>({});
  const [showInstructions, setShowInstructions] = useState<Record<string, boolean>>({});

  const zones = [
    ...blocks.map((block) => ({ block, tasks: tasks.filter((t) => t.blockId === block.id) })),
    { block: null, tasks: tasks.filter((t) => !t.blockId || !blocks.some((b) => b.id === t.blockId)) },
  ].filter((z) => z.tasks.length > 0);

  if (zones.length === 0) return null;

  const keyOf = (block: Block | null) => block?.id ?? "sem-bloco";
  const isOpen = (block: Block | null, index: number) => openState[keyOf(block)] ?? index === 0;

  return (
    <div className="mb-8 space-y-3">
      {zones.map(({ block, tasks: inBlock }, index) => {
        const load = block ? blockLoad(block, inBlock) : null;
        const tone = load ? BLOCK_FILL_CLASS[load.fill] : BLOCK_FILL_CLASS.vazio;
        // `countsForPlan` e não "a tarefa está fechada": uma tarefa grande
        // conta assim que uma subtarefa dela estiver feita. É a mesma regra da
        // barra do dia — se aqui fosse outra, os dois números discordavam no
        // mesmo ecrã, que foi exactamente o que aconteceu no primeiro teste.
        const done = inBlock.filter((t) => countsForPlan(t, subtasksByParent.get(t.id) ?? [])).length;
        const open = isOpen(block, index);

        return (
          <section
            key={block?.id ?? "sem-bloco"}
            className={cn("overflow-hidden rounded-2xl border bg-white dark:bg-slate-900", tone.ring)}
          >
            <header className={cn("px-4 py-3", open && "border-b border-slate-100 dark:border-slate-800")}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOpenState((prev) => ({ ...prev, [keyOf(block)]: !open }))}
                    aria-expanded={open}
                    className="flex min-w-0 items-center gap-1.5 text-left"
                  >
                    {open
                      ? <ChevronDown size={14} className="shrink-0 text-slate-400" />
                      : <ChevronRight size={14} className="shrink-0 text-slate-400" />}
                    <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
                      {block?.name ?? "Sem bloco"}
                    </h3>
                  </button>
                  {/* O sinal das instruções fica encostado ao título, e não no
                      corpo do bloco: é uma nota sobre como executar, para ler
                      quando se entra no bloco, não conteúdo a ocupar espaço. */}
                  {block?.instructions?.trim() && (
                    <button
                      type="button"
                      onClick={() => setShowInstructions((prev) => ({ ...prev, [block.id]: !prev[block.id] }))}
                      aria-expanded={!!showInstructions[block.id]}
                      aria-label={`Instruções de "${block.name}"`}
                      title="Instruções"
                      className={cn(
                        "shrink-0 rounded-full p-0.5 transition-colors",
                        showInstructions[block.id]
                          ? "text-blue-600 dark:text-blue-400"
                          : "text-slate-300 hover:text-slate-600 dark:text-slate-600 dark:hover:text-slate-300",
                      )}
                    >
                      <Info size={14} />
                    </button>
                  )}
                </div>
                <span className={cn("text-2xs tabular-nums", tone.text)}>
                  {load ? formatLoad(load) : `${inBlock.length} ${inBlock.length === 1 ? "tarefa" : "tarefas"}`}
                </span>
              </div>

              {block?.instructions?.trim() && showInstructions[block.id] && (
                <p className="mt-2 whitespace-pre-wrap rounded-lg bg-blue-50/70 px-3 py-2 text-xs text-slate-600 dark:bg-blue-950/30 dark:text-slate-300">
                  {block.instructions}
                </p>
              )}

              {load && (
                <div className="mt-2 flex items-center gap-1.5">
                  {/* Duas barras sobrepostas: a clara diz quanto do bloco está
                      ocupado, a escura por cima quanto disso já está feito. É
                      a mesma leitura do planeamento, mais o progresso. */}
                  <div className="relative flex h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <span
                      className={cn("absolute inset-y-0 left-0 rounded-full opacity-30", tone.bar)}
                      style={{ width: `${load.ratio * 100}%` }}
                    />
                    <span
                      className={cn("absolute inset-y-0 left-0 rounded-full transition-all duration-300", tone.bar)}
                      style={{ width: `${(inBlock.length ? done / inBlock.length : 0) * load.ratio * 100}%` }}
                    />
                  </div>
                  {load.overMinutes > 0 && (
                    <span className={cn("h-2 w-6 shrink-0 rounded-full opacity-30", BLOCK_FILL_CLASS.excesso.bar)} />
                  )}
                  <span className={cn("shrink-0 text-2xs tabular-nums", tone.text)}>
                    {done}/{inBlock.length}
                  </span>
                  <span className={cn("shrink-0 text-2xs", tone.text)}>{FILL_LABEL[load.fill]}</span>
                </div>
              )}
            </header>

            {open && (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {inBlock.map((task) => {
                const subs = subtasksByParent.get(task.id) ?? [];
                const target = targetOfClick(task, subs);
                const isSubtask = target.id !== task.id;
                const finished = target.status === "done";
                return (
                  // Todo o rectângulo abre a tarefa. O círculo trava a
                  // propagação por sua conta, senão concluir abria o modal.
                  <li
                    key={task.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onEdit(task)}
                    onKeyDown={(e) => { if (e.key === "Enter") onEdit(task); }}
                    className="group flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <TaskCheckbox
                      status={target.status}
                      priority={task.priority}
                      onToggle={() => onToggle(target)}
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className={cn(
                        "break-words text-sm text-slate-800 dark:text-slate-200",
                        // Riscar a tarefa-mãe quando o que fechou foi uma
                        // subtarefa seria mentira: ela continua por fazer.
                        !isSubtask && finished && "text-slate-400 line-through dark:text-slate-500",
                      )}>
                        {task.title}
                      </div>
                      {isSubtask && (
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs">
                          <span aria-hidden className="shrink-0 text-slate-300 dark:text-slate-600">↳</span>
                          <span className={cn(
                            "min-w-0 break-words",
                            finished ? "text-slate-400 line-through dark:text-slate-500" : "text-slate-500 dark:text-slate-400",
                          )}>
                            {target.title}
                          </span>
                          <span className="shrink-0 font-mono text-2xs text-slate-400 dark:text-slate-500">
                            {subs.filter((s) => s.status === "done").length}/{subs.length}
                          </span>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            )}
          </section>
        );
      })}
    </div>
  );
};
