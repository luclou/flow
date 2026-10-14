import React, { useState } from "react";
import { DragDropContext, Draggable, Droppable, DropResult, useKeyboardSensor, useTouchSensor } from "@hello-pangea/dnd";
import { Anchor, Check, ChevronDown, ChevronRight, GripVertical, Info } from "lucide-react";
import { Block, Contact, Label, Task } from "@/src/types";
import { TaskLabels, hasLabels } from "@/src/components/TaskLabels";
import { DeadlineChip, hasDeadline } from "@/src/components/DeadlineChip";
import { BLOCK_FILL_CLASS, FILL_LABEL, blockLoad, formatLoad } from "@/src/lib/blocks";
import { nextPendingSubtask } from "@/src/components/SubtaskList";
import { countsForPlan, stepTakenOn, todayStart } from "@/src/lib/planning";
import { useCompletionGrace } from "@/src/lib/use-completion-grace";
import { useTolerantMouseSensor } from "@/src/lib/dnd-mouse-sensor";
import { TaskCheckbox } from "@/src/components/TaskCheckbox";
import { stepsOf } from "@/src/lib/task-steps";
import { TaskReference } from "@/src/components/TaskReference";
import { AssigneeBadge } from "@/src/components/AssigneeBadge";
import { ExecutoBadge } from "@/src/components/ExecutoBadge";
import { cn } from "@/src/lib/utils";

/**
 * O plano do dia mostrado pelos blocos da agenda.
 *
 * Substitui o agrupamento por secção: uma vez que o dia foi arrumado em blocos
 * no planeamento, é assim que ele se vive. A barra de cada bloco é a mesma do
 * ecrã de planeamento — mesma conta, mesmas cores, vindas de src/lib/blocks.ts.
 *
 * ONDE ESTÁ O CÍRCULO DE CONCLUIR: numa tarefa com uma subtarefa por fazer, o
 * círculo está NA LINHA DA SUBTAREFA e não na da tarefa-mãe. É o que
 * corresponde ao compromisso assumido no planeamento — numa tarefa grande, o
 * que se planeia para o dia é o próximo passo dela — e evita a ambiguidade de
 * um único círculo fechar duas coisas diferentes conforme o estado. Fechar a
 * tarefa inteira faz-se abrindo-a.
 */

export interface DayBlocksProps {
  blocks: Block[];
  /** As tarefas do plano do dia, já decifradas. */
  tasks: Task[];
  subtasksByParent: Map<string, Task[]>;
  /** Todas as subtarefas do dia, para a rede de graça saber o que fechou agora. */
  subtasks: Task[];
  contacts: Contact[];
  labels: Label[];
  /** Fecha (ou reabre) o que o clique no círculo deve fechar. */
  onToggle: (task: Task) => void;
  onEdit: (task: Task) => void;
  /** Guarda a nova ordem (e o bloco, se mudou) depois de arrastar. */
  onReorder: (taskId: string, patch: { order: number; blockId: string | null }) => void;
  /** Guarda a nova posição de um bloco. É a ordem dos próprios blocos, a mesma
   *  que o planeamento e a lista de blocos seguem — não uma ordem só de hoje. */
  onReorderBlock: (blockId: string, order: number) => void;
}

/**
 * Que blocos é que ficaram abertos, entre sessões.
 *
 * Guarda-se no browser e não no servidor, como as outras preferências de vista
 * (ver o `flow-wheel-dense`): é uma escolha sobre como se olha para o ecrã
 * neste aparelho, não um dado da tarefa. No telemóvel apetece tudo fechado, no
 * monitor grande não, e sincronizar isso entre os dois só ia dar luta.
 *
 * Guarda apenas o que foi decidido À MÃO. Um bloco em que nunca se tocou não
 * aparece aqui e continua a seguir a regra — o primeiro por despachar aberto,
 * os outros fechados —, que é o que faz a regra continuar a valer para os
 * blocos criados de novo.
 */
const OPEN_KEY = "flow-day-blocks-open";

const readOpenState = (): Record<string, boolean> => {
  try {
    const raw = localStorage.getItem(OPEN_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    // Um valor estragado à mão não pode deitar o ecrã abaixo.
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const writeOpenState = (value: Record<string, boolean>) => {
  try { localStorage.setItem(OPEN_KEY, JSON.stringify(value)); } catch { /* private mode */ }
};

export const DayBlocks: React.FC<DayBlocksProps> = ({
  blocks, tasks, subtasksByParent, subtasks, contacts, labels, onToggle, onEdit, onReorder, onReorderBlock,
}) => {
  // Só o que o utilizador abriu ou fechou à mão fica guardado; o resto segue a
  // regra — o primeiro bloco por despachar aberto, os outros fechados.
  const [openState, setOpenState] = useState<Record<string, boolean>>(readOpenState);
  const [showInstructions, setShowInstructions] = useState<Record<string, boolean>>({});

  // Uma subtarefa acabada de fechar fica à vista, riscada, durante o tempo da
  // animação. Sem isto a linha saltava logo para a subtarefa seguinte e o
  // trabalho feito desaparecia sem se ver — a mesma rede que segura uma tarefa
  // concluída na lista antes de ela sair.
  const heldSubtasks = useCompletionGrace(subtasks);
  const heldDone = useCompletionGrace(tasks);

  const anchor = tasks.find((t) => t.anchorFor === todayStart());

  /**
   * Uma tarefa fechada vai para o fim do bloco.
   *
   * Fica à vista e riscada — serviu-se dela hoje, e apagá-la do bloco era
   * esconder trabalho feito —, mas deixa de se meter à frente do que ainda
   * falta. Só conta o `status === "done"`: uma tarefa apenas COMEÇADA (com uma
   * subtarefa fechada) continua a ser trabalho por fazer e não se mexe do
   * sítio, por mais que conte para o plano.
   *
   * A rede de graça segura no lugar a que acabou de fechar: sem ela a linha
   * saltava para o fim no mesmo fotograma do clique e o risco nunca se via a
   * ser desenhado.
   */
  const dayStart = todayStart();

  /**
   * Os três estados de uma tarefa dentro do dia, por ordem de atenção:
   *
   *   0 — por fazer, ou acabada de mexer (a rede de graça segura-a no sítio
   *       durante a animação; sem isso saltava de tier no mesmo fotograma do
   *       clique e não se via nada acontecer)
   *   1 — o passo do dia está dado: fechou-se hoje a subtarefa activa. A
   *       tarefa continua por fazer, mas a acção que o plano lhe pedia hoje
   *       está cumprida, e deixa de disputar atenção com o que falta
   *   2 — concluída
   */
  const rankOf = (task: Task): number => {
    const subs = subtasksByParent.get(task.id) ?? [];
    if (heldDone.has(task.id) || subs.some((s) => heldSubtasks.has(s.id))) return 0;
    if (task.status === "done") return 2;
    return stepTakenOn(subs, dayStart) ? 1 : 0;
  };

  const byPlanOrder = (a: Task, b: Task) => rankOf(a) - rankOf(b) || a.order - b.order;

  const zones = [
    ...[...blocks].sort((a, b) => a.order - b.order).map((block) => ({ block, tasks: tasks.filter((t) => t.blockId === block.id) })),
    { block: null, tasks: tasks.filter((t) => !t.blockId || !blocks.some((b) => b.id === t.blockId)) },
  ]
    .filter((z) => z.tasks.length > 0)
    .map((z) => {
      // `countsForPlan` e não "a tarefa está fechada": uma tarefa grande conta
      // assim que lhe for dado o passo do dia. É a mesma regra da barra do dia,
      // e se aqui fosse outra os dois números discordavam no mesmo ecrã.
      const done = z.tasks.filter((t) => countsForPlan(t, subtasksByParent.get(t.id) ?? [], dayStart)).length;
      return { ...z, done, settled: done === z.tasks.length };
    });

  if (zones.length === 0) return null;

  /**
   * Os blocos despachados descem para o fim, pela mesma razão que as tarefas
   * concluídas: ficam à vista — o dia fez-se com eles, e escondê-los era apagar
   * metade da história — mas deixam de disputar atenção com o que falta.
   *
   * Antes desapareciam por completo, e com eles o seu contributo para o
   * progresso do dia: fechar o último trabalho de um bloco fazia o bloco todo
   * evaporar-se e a barra recuar, como se aquilo nunca tivesse sido planeado.
   */
  const zonesInOrder = [...zones].sort((a, b) => Number(a.settled) - Number(b.settled));

  const keyOf = (block: Block | null) => block?.id ?? "sem-bloco";
  // Abre-se o primeiro que ainda tem trabalho, não o primeiro da lista: um
  // bloco já despachado aberto à cabeça punha o que está feito à frente do que
  // falta. Os despachados ficam fechados, e abrem-se ao clique como os outros.
  const firstUnsettled = zonesInOrder.find((z) => !z.settled);
  const isOpen = (zone: (typeof zones)[number]) =>
    openState[keyOf(zone.block)] ?? zone === firstUnsettled;

  /** O que o círculo desta tarefa fecha, e onde ele deve aparecer. */
  const targetOf = (task: Task) => {
    const subs = subtasksByParent.get(task.id) ?? [];
    // A que acabou de fechar tem precedência sobre a seguinte: é ela que fica
    // à vista enquanto a rede de graça a segurar.
    const justClosed = subs.find((s) => heldSubtasks.has(s.id));
    // E a seguir a ela, o passo de hoje — durante o resto do dia, e não só os
    // 620ms da animação. Saltar logo para a subtarefa seguinte apagava a prova
    // do trabalho feito e punha no lugar dela um passo que já é de amanhã: a
    // linha voltava a parecer por começar um segundo depois de se ter feito o
    // que o dia lhe pedia.
    return justClosed ?? stepTakenOn(subs, dayStart) ?? nextPendingSubtask(subs) ?? task;
  };

  /**
   * Só os blocos por despachar, e só os que existem de facto, se arrastam.
   *
   * Os despachados descem sozinhos para o fim e «Sem bloco» não tem posição
   * para guardar; deixá-los arrastar era prometer uma ordem que o ecrã logo
   * desfazia. Ficam de fora do contentor arrastável, na mesma sequência em que
   * já apareciam: primeiro os por despachar, depois os despachados.
   */
  const movable = zonesInOrder.filter((z) => z.block && !z.settled);
  const fixed = zonesInOrder.filter((z) => !(z.block && !z.settled));

  const handleBlockDragEnd = (result: DropResult) => {
    const { source, destination, draggableId } = result;
    if (!destination || source.index === destination.index) return;
    const moved = movable[source.index];
    if (!moved?.block || `block:${moved.block.id}` !== draggableId) return;

    // A ordem é a média dos vizinhos que ficam à volta; nos extremos afasta-se
    // 1, que é o passo dos blocos (o servidor numera-os de 1 em 1).
    const others = movable.filter((z) => z !== moved);
    const before = others[destination.index - 1]?.block;
    const after = others[destination.index]?.block;
    let order: number;
    if (before && after) order = (before.order + after.order) / 2;
    else if (before) order = before.order + 1;
    else order = (after?.order ?? 0) - 1;

    onReorderBlock(moved.block.id, order);
  };

  const handleDragEnd = (result: DropResult) => {
    if (result.type === "day-block") return handleBlockDragEnd(result);
    const { source, destination, draggableId } = result;
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;

    const destId = destination.droppableId.slice("day:".length);
    const blockId = destId === "sem-bloco" ? null : destId;
    // A MESMA ordenação que o ecrã mostra. Com `a.order - b.order` aqui e as
    // concluídas no fim lá em cima, o índice que o arrasto devolve apontava
    // para outra tarefa e a linha largada aterrava no sítio errado.
    const destTasks = (zones.find((z) => keyOf(z.block) === destId)?.tasks ?? [])
      .filter((t) => t.id !== draggableId)
      .sort(byPlanOrder);

    // A mesma aritmética do quadro: a ordem é a média dos vizinhos, e nos
    // extremos afasta-se 1000 para haver sempre espaço entre duas.
    let order: number;
    if (destTasks.length === 0) order = Date.now();
    else if (destination.index === 0) order = destTasks[0].order - 1000;
    else if (destination.index >= destTasks.length) order = destTasks[destTasks.length - 1].order + 1000;
    else order = (destTasks[destination.index - 1].order + destTasks[destination.index].order) / 2;

    onReorder(draggableId, { order, blockId });
  };

  return (
    <DragDropContext
      onDragEnd={handleDragEnd}
      enableDefaultSensors={false}
      sensors={[useTolerantMouseSensor, useKeyboardSensor, useTouchSensor]}
    >
      <div className="mb-5">
        {/* A âncora do dia, escolhida no planeamento, à cabeça de tudo: é a
            que tem mesmo de acontecer, e se o dia correr mal foi esta que se
            protegeu. Continua também no seu bloco, marcada. */}
        {anchor && (() => {
          // A mesma regra das linhas dos blocos (ver `targetOf`): numa tarefa
          // com passos, o que o dia pede é o passo — o de hoje se já foi dado,
          // senão o próximo — e é esse que o círculo fecha.
          const subs = subtasksByParent.get(anchor.id) ?? [];
          const target = targetOf(anchor);
          const onStep = target.id !== anchor.id;
          const stepDone = onStep && target.status === "done";
          return (
            <div
              className={cn(
                "mb-4 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-500/40 dark:bg-amber-500/10",
                (anchor.status === "done" || stepDone) && "opacity-70",
              )}
              data-anchor-banner=""
            >
              {!onStep && (
                <TaskCheckbox status={anchor.status} priority={anchor.priority} onToggle={() => onToggle(anchor)} steps={stepsOf(anchor, subs)} className="mt-1" />
              )}
              <div className="min-w-0 flex-1">
                <button type="button" onClick={() => onEdit(anchor)} className="block w-full text-left">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                    <Anchor size={13} aria-hidden /> {anchor.status === "done" || stepDone ? "A âncora de hoje — feita" : "A âncora de hoje"}
                  </span>
                  <span className={cn(
                    "mt-0.5 block break-words text-base font-semibold text-slate-900 dark:text-slate-50",
                    anchor.status === "done" && "text-slate-400 line-through dark:text-slate-500",
                  )}>
                    <ExecutoBadge task={anchor} />
                    {anchor.title}
                  </span>
                </button>
                {onStep && (
                  <div className="mt-1.5 flex items-start gap-2" data-anchor-step="">
                    <TaskCheckbox status={target.status} priority={anchor.priority} onToggle={() => onToggle(target)} label="Concluir o passo" className="mt-px" />
                    <span className={cn(
                      "min-w-0 flex-1 break-words text-sm",
                      target.status === "done" ? "text-slate-400 line-through dark:text-slate-500" : "text-slate-700 dark:text-slate-200",
                    )}>
                      {target.title}
                    </span>
                    <span className="mt-0.5 shrink-0 font-mono text-2xs text-slate-400 dark:text-slate-500">
                      {subs.filter((s) => s.status === "done").length}/{subs.length}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
        {(() => {
          const renderZone = (zone: (typeof zones)[number], dragProvided?: any, isDragging = false) => {
          const { block, tasks: inBlock, done, settled } = zone;
          const load = block ? blockLoad(block, inBlock) : null;
          const tone = load ? BLOCK_FILL_CLASS[load.fill] : BLOCK_FILL_CLASS.vazio;
          const open = isOpen(zone);
          const ordered = [...inBlock].sort(byPlanOrder);

          return (
            <section
              key={keyOf(block)}
              ref={dragProvided?.innerRef}
              {...dragProvided?.draggableProps}
              style={dragProvided?.draggableProps.style as React.CSSProperties | undefined}
              className={cn(
                "mb-3 overflow-hidden rounded-2xl border bg-white dark:bg-slate-900",
                isDragging && "shadow-xl ring-1 ring-slate-200 dark:ring-slate-700",
                // Um bloco despachado veste-se de arrumado: moldura neutra em
                // vez da cor da carga, que já não diz nada de útil sobre um
                // bloco que acabou.
                settled ? "border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/50" : tone.ring,
              )}
            >
              <header className={cn("group px-4 py-3", open && "border-b border-slate-100 dark:border-slate-800")}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {dragProvided && movable.length > 1 && (
                      <span
                        {...dragProvided.dragHandleProps}
                        aria-label={`Reordenar o bloco "${block?.name}"`}
                        className="ui-hover-reveal -ml-1 shrink-0 cursor-grab p-0.5 text-slate-300 active:cursor-grabbing dark:text-slate-600"
                      >
                        <GripVertical size={14} />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setOpenState((prev) => {
                        const next = { ...prev, [keyOf(block)]: !open };
                        // Poda o que já não existe. Feito aqui e não à
                        // montagem porque os blocos chegam do servidor: à
                        // montagem a lista ainda está vazia e podar nesse
                        // momento apagava a memória toda.
                        const alive = new Set([...blocks.map((b) => b.id), "sem-bloco"]);
                        const kept = Object.fromEntries(
                          Object.entries(next).filter(([id]) => alive.has(id)),
                        );
                        writeOpenState(kept);
                        return kept;
                      })}
                      aria-expanded={open}
                      className="flex min-w-0 items-center gap-1.5 text-left"
                    >
                      {open
                        ? <ChevronDown size={14} className="shrink-0 text-slate-400" />
                        : <ChevronRight size={14} className="shrink-0 text-slate-400" />}
                      {/* O visto vem com a palavra ao lado, nunca sozinho: a
                          cor e o ícone não podem carregar a informação por si. */}
                      {settled && (
                        <Check size={13} strokeWidth={3} className="shrink-0 text-slate-500 dark:text-slate-400" />
                      )}
                      <h3 className={cn(
                        "truncate text-sm font-semibold",
                        settled ? "text-slate-500 dark:text-slate-400" : "text-slate-900 dark:text-slate-50",
                      )}>
                        {block?.name ?? "Sem bloco"}
                      </h3>
                      {settled && (
                        <span className="shrink-0 rounded-md bg-slate-200/70 px-1.5 text-xs font-medium leading-5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          Despachado
                        </span>
                      )}
                    </button>
                    {/* O sinal das instruções fica encostado ao título: é uma
                        nota sobre como executar, para ler quando se entra no
                        bloco, não conteúdo a ocupar espaço permanente. */}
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
                    {/* Duas barras sobrepostas: a clara diz quanto do bloco
                        está ocupado, a escura por cima quanto disso já está
                        feito. */}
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
                    <span className={cn("shrink-0 text-2xs tabular-nums", tone.text)}>{done}/{inBlock.length}</span>
                    <span className={cn("shrink-0 text-2xs", tone.text)}>{FILL_LABEL[load.fill]}</span>
                  </div>
                )}
              </header>

              {open && (
                <Droppable droppableId={`day:${keyOf(block)}`} type="day-task">
                  {(dropProvided, dropSnapshot) => (
                    <ul
                      ref={dropProvided.innerRef}
                      {...dropProvided.droppableProps}
                      className={cn(
                        "divide-y divide-slate-100 transition-colors dark:divide-slate-800",
                        dropSnapshot.isDraggingOver && "bg-blue-50/40 dark:bg-blue-950/20",
                      )}
                    >
                      {ordered.map((task, taskIndex) => (
                        <Draggable key={task.id} draggableId={task.id} index={taskIndex}>
                          {(dragProvided, dragSnapshot) => (
                            <DayTaskRow
                              task={task}
                              target={targetOf(task)}
                              subs={subtasksByParent.get(task.id) ?? []}
                              stepDone={rankOf(task) === 1}
                              isAnchor={task.id === anchor?.id}
                              assignee={contacts.find((c) => c.id === task.assigneeId)}
                              labels={labels}
                              onToggle={onToggle}
                              onEdit={onEdit}
                              dragProvided={dragProvided}
                              isDragging={dragSnapshot.isDragging}
                            />
                          )}
                        </Draggable>
                      ))}
                      {dropProvided.placeholder}
                    </ul>
                  )}
                </Droppable>
              )}
            </section>
          );
          };

          return (
            <>
              <Droppable droppableId="day-blocks" type="day-block">
                {(blocksProvided) => (
                  <div ref={blocksProvided.innerRef} {...blocksProvided.droppableProps}>
                    {movable.map((zone, index) => (
                      <Draggable key={keyOf(zone.block)} draggableId={`block:${zone.block!.id}`} index={index}>
                        {(dragProvided, dragSnapshot) => renderZone(zone, dragProvided, dragSnapshot.isDragging)}
                      </Draggable>
                    ))}
                    {blocksProvided.placeholder}
                  </div>
                )}
              </Droppable>
              {fixed.map((zone) => renderZone(zone))}
            </>
          );
        })()}
      </div>
    </DragDropContext>
  );
};

/**
 * Uma linha do plano do dia.
 *
 * O rectângulo inteiro abre a tarefa; o círculo, a referência e a alça de
 * arrasto travam a propagação por sua conta. O `role="button"` no <li> não
 * impede o arrasto — o @hello-pangea/dnd olha para o nome da etiqueta e não
 * para o papel, e foi por a face de um cartão ser um <button> que o arrasto das
 * candidatas não pegava.
 */
const DayTaskRow: React.FC<{
  task: Task;
  target: Task;
  subs: Task[];
  /** O passo que o plano pedia hoje está dado — a tarefa em si continua aberta. */
  stepDone: boolean;
  assignee?: Contact;
  labels: Label[];
  isAnchor?: boolean;
  onToggle: (task: Task) => void;
  onEdit: (task: Task) => void;
  dragProvided: any;
  isDragging: boolean;
}> = ({ task, target, subs, stepDone, assignee, labels, isAnchor, onToggle, onEdit, dragProvided, isDragging }) => {
  const onSubtask = target.id !== task.id;
  const finished = target.status === "done";
  const doneSubs = subs.filter((s) => s.status === "done").length;
  const description = (task.description ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  // O que o dia pedia desta tarefa já está feito: sai do caminho. Ao lado das
  // por fazer parecia tudo igual, e os olhos tinham de ler cada linha para
  // saber onde ainda há trabalho. Apagada e não escondida — continua a contar
  // como feita no bloco, e passar-lhe o rato por cima devolve-a inteira.
  const quiet = stepDone || task.status === "done";

  return (
    <li
      ref={dragProvided.innerRef}
      {...dragProvided.draggableProps}
      style={dragProvided.draggableProps.style as React.CSSProperties}
      role="button"
      tabIndex={0}
      onClick={() => onEdit(task)}
      onKeyDown={(e) => { if (e.key === "Enter") onEdit(task); }}
      className={cn(
        "group flex cursor-pointer items-start gap-2 bg-white px-2 py-3 transition-colors dark:bg-slate-900",
        "hover:bg-slate-50 dark:hover:bg-slate-800/40",
        isDragging && "rounded-lg shadow-lg ring-1 ring-slate-200 dark:ring-slate-700",
        quiet && !isDragging && "opacity-60 hover:opacity-100 focus-visible:opacity-100",
      )}
    >
      <span
        {...dragProvided.dragHandleProps}
        onClick={(e) => e.stopPropagation()}
        aria-label={`Reordenar "${task.title}"`}
        className="ui-hover-reveal mt-0.5 shrink-0 cursor-grab p-0.5 text-slate-300 active:cursor-grabbing dark:text-slate-600"
      >
        <GripVertical size={14} />
      </span>

      {/* Sem subtarefa activa o círculo fica na linha do título, como sempre. */}
      {!onSubtask && (
        <TaskCheckbox status={task.status} priority={task.priority} onToggle={() => onToggle(task)} muted={quiet} steps={stepsOf(task, subs)} className="mt-0.5" />
      )}

      <div className="min-w-0 flex-1">
        <div className={cn(
          "min-w-0 break-words text-sm text-slate-800 dark:text-slate-200",
          // O risco segue o estado da TAREFA e não o do que o círculo fecha.
          // Riscá-la porque uma subtarefa fechou seria mentira — ela continua
          // por fazer; e não a riscar quando ela própria está fechada era a
          // mentira simétrica, que acontecia numa tarefa dada por concluída
          // com uma subtarefa ainda em aberto.
          task.status === "done" && "text-slate-400 line-through dark:text-slate-500",
        )}>
          {isAnchor && <Anchor size={13} aria-label="Âncora do dia" className="mr-1 inline -translate-y-px text-amber-600 dark:text-amber-400" />}
          <ExecutoBadge task={task} />
          {task.title}
        </div>
        {/* A primeira linha da descrição, como nos quadros e nas listas. */}
        {description && !quiet && (
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" title={description}>{description}</p>
        )}

        {onSubtask && (
          <div className="mt-1.5 flex items-start gap-2">
            <TaskCheckbox
              status={target.status}
              priority={task.priority}
              onToggle={() => onToggle(target)}
              muted={quiet}
              className="mt-px"
            />
            <span className={cn(
              "min-w-0 flex-1 break-words text-sm",
              finished ? "text-slate-400 line-through dark:text-slate-500" : "text-slate-600 dark:text-slate-300",
            )}>
              {target.title}
            </span>
            <span className="mt-0.5 shrink-0 font-mono text-2xs text-slate-400 dark:text-slate-500">
              {doneSubs}/{subs.length}
            </span>
          </div>
        )}

        {/* O que é sobre a tarefa numa linha só, como nos quadros: o passo do
            dia dado, as etiquetas, a referência, e o responsável a fechar a
            linha. */}
        {(task.reference || stepDone || assignee || hasDeadline(task) || hasLabels(task.labels, labels)) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            {/* Sem juízo e sem verde de "parabéns": diz o que ficou feito, não
                avalia. E a palavra vem sempre, porque a cor sozinha não pode
                carregar a informação. */}
            {stepDone && (
              <span className="ui-meta text-slate-500 dark:text-slate-400">
                <Check size={12} aria-hidden /> Feito por hoje
              </span>
            )}
            <DeadlineChip task={task} />
            <TaskLabels ids={task.labels} labels={labels} />
            <TaskReference reference={task.reference} revealOnHover={false} />
            <AssigneeBadge person={assignee} className="ml-auto" />
          </div>
        )}
      </div>
    </li>
  );
};
