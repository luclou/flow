import React, { useState, useEffect, useMemo, useRef } from "react";
import { DragDropContext, Droppable, Draggable, DropResult, useKeyboardSensor, useTouchSensor } from "@hello-pangea/dnd";
import { useTolerantMouseSensor } from "@/src/lib/dnd-mouse-sensor";
import { CARD_BORDER } from "@/src/lib/task-visuals";
import { Plus, MoreHorizontal, Calendar as CalendarIcon, CheckCircle2, ArrowUpDown, Pencil, Trash2, ChevronRight, LockOpen, Link2, BellRing, Check, Hourglass } from "lucide-react";
import { Area, Goal, List, Section, Task, Contact, Label, TaskLink } from "@/src/types";
import { subscribeToTasks, subscribeToSubtasks, subscribeToSections, updateTask, createSection, createTask, updateSection, deleteSection, updateTasksBatch, subscribeToContacts, deleteTask, subscribeToLabels, subscribeToLinks, createLink, subscribeToAreas, subscribeToGoals } from "@/src/lib/api";
import { Button } from "../ui/button";
import { cn, parseReference } from "@/src/lib/utils";
import { chaseLabel, dueState, formatDue, dueChipClass } from "@/src/lib/dates";
import { classifyDue } from "@/src/lib/planning";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuLabel, DropdownMenuSeparator } from "../ui/dropdown-menu";
import { TaskModal } from "../TaskModal";
import { TaskReference } from "../TaskReference";
import { TaskLabels, hasLabels } from "../TaskLabels";
import { AssigneeBadge } from "../AssigneeBadge";
import { TaskCheckbox } from "../TaskCheckbox";
import { stepsOf } from "@/src/lib/task-steps";
import { ExecutoBadge } from "../ExecutoBadge";
import { ActiveFilters, FilterButton } from "../TaskFilters";
import { EMPTY_FILTERS, TaskFilters, applyFilters, matchesFilters } from "@/src/lib/task-filters";
import { useTaskSpotlight } from "@/src/lib/use-task-spotlight";
import { SubtaskHint, StepStem, createNextStep, groupByParent, hasNextStep } from "../SubtaskHint";
import { useCompletionGrace } from "@/src/lib/use-completion-grace";
import { useOpenTask } from "@/src/lib/use-open-task";
import { areLinked, indexLinks } from "@/src/lib/links";
import { LinkLayer } from "../LinkLayer";
import { EncryptedListLock } from "../EncryptedListLock";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay, encryptTaskFields } from "@/src/lib/task-crypto";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";

/**
 * O que um cartão precisa de saber sobre ligações. Vai num objecto só porque a
 * assinatura do KanbanCard já é longa, e são sete coisas que andam sempre
 * juntas.
 */
interface LinkApi {
  /** Há uma ligação a ser feita neste momento. */
  linking: boolean;
  countOf: (taskId: string) => number;
  isSource: (taskId: string) => boolean;
  start: (taskId: string) => void;
  complete: (taskId: string) => void;
  hover: (taskId: string | null) => void;
  register: (taskId: string, el: HTMLElement | null) => void;
}

export const BoardView = ({ list }: { list: List }) => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subtasks, setSubtasks] = useState<Task[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [newSectionName, setNewSectionName] = useState("");
  const [isAddingSection, setIsAddingSection] = useState(false);
  const [sectionToDelete, setSectionToDelete] = useState<Section | null>(null);
  // One drawer for the whole board, not one per column: completed work spread
  // across five columns is five places to look and five counts to read, for
  // something nobody is looking for.
  const [doneOpen, setDoneOpen] = useState(false);

  // Filters
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_FILTERS);
  useEffect(() => setFilters(EMPTY_FILTERS), [list.id]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [sortBy, setSortBy] = useState<"order" | "dueDate" | "alphabetic">("order");

  const { isUnlocked, getKey, lock } = useEncryption();
  const encryptKey = list.encrypted ? getKey(list.id) : undefined;

  useEffect(() => {
    const unsubTasks = subscribeToTasks(list.id, setTasks);
    const unsubSections = subscribeToSections(list.id, setSections);
    const unsubSubtasks = subscribeToSubtasks(list.id, setSubtasks);
    const unsubContacts = subscribeToContacts(setContacts);
    const unsubLabels = subscribeToLabels(setLabels);
    const unsubAreas = subscribeToAreas(setAreas);
    const unsubGoals = subscribeToGoals((all) => setGoals(all.filter((g) => g.status === "aberto" || g.status === "espera")));
    return () => { unsubTasks(); unsubSections(); unsubSubtasks(); unsubContacts(); unsubLabels(); unsubAreas(); unsubGoals(); };
  }, [list.id]);

  // See ListView for why this lives in an effect rather than the poller
  // callback: decryption is async, and it must react to `list` too (unlocking
  // mid-session should decrypt immediately, not wait for the next poll).
  const [displayTasks, setDisplayTasks] = useState<Task[]>([]);
  /**
   * O detalhe aberto vive aqui e não dentro do cartão.
   *
   * Dentro do cartão, mudar a tarefa de espaço de trabalho tirava-a desta
   * coluna, o cartão desmontava-se e levava o modal com ele a meio da edição.
   * Ao nível da vista, o modal sobrevive ao cartão que o abriu.
   */
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const openTask = useOpenTask(displayTasks, openTaskId);

  /**
   * Tarefas ligadas.
   *
   * `linkingFrom` é a tarefa de onde parte uma ligação a ser feita; enquanto
   * estiver definida, o quadro está noutro modo — um clique num cartão fecha a
   * ligação em vez de abrir a tarefa. `hoveredId` é só para mostrar as linhas
   * de quem está sob o rato.
   *
   * Os nós dos cartões ficam num Map de refs e não em estado: mudam a cada
   * arrasto e a cada render, e guardá-los em estado era um ciclo de renders
   * sem fim.
   */
  const [links, setLinks] = useState<TaskLink[]>([]);
  const [linkingFrom, setLinkingFrom] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const cardNodes = useRef(new Map<string, HTMLElement>());
  const linkIndex = useMemo(() => indexLinks(links), [links]);

  useEffect(() => subscribeToLinks(setLinks), []);

  // Escape desiste da ligação a meio. Sem saída, um clique acidental no
  // símbolo prendia o quadro num modo de onde só se saía ligando algo.
  useEffect(() => {
    if (!linkingFrom) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setLinkingFrom(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [linkingFrom]);

  const linkApi: LinkApi = {
    linking: linkingFrom !== null,
    countOf: (id) => linkIndex.get(id)?.length ?? 0,
    isSource: (id) => linkingFrom === id,
    start: (id) => { setLinkingFrom(id); setHoveredId(null); },
    complete: (id) => {
      const from = linkingFrom;
      setLinkingFrom(null);
      // Fechar a ligação no próprio cartão de onde partiu é o gesto de
      // desistir, e não um erro que valha uma mensagem.
      if (!from || from === id) return;
      if (areLinked(links, from, id)) return;
      // Optimista: a linha tem de aparecer no instante do clique, senão o
      // gesto parece não ter pegado durante os cinco segundos do poll.
      const pending: TaskLink = {
        id: `pendente-${from}-${id}`, taskId: from, linkedTaskId: id,
        ownerId: "", createdAt: Date.now(),
      };
      setLinks((prev) => [...prev, pending]);
      createLink(from, id).catch((err) => {
        console.error(err);
        setLinks((prev) => prev.filter((l) => l.id !== pending.id));
      });
    },
    hover: setHoveredId,
    register: (id, el) => {
      if (el) cardNodes.current.set(id, el);
      else cardNodes.current.delete(id);
    },
  };
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(tasks, [list], getKey).then((result) => {
      if (!cancelled) setDisplayTasks(result);
    });
    return () => { cancelled = true; };
  }, [tasks, list, getKey]);

  const [displaySubtasks, setDisplaySubtasks] = useState<Task[]>([]);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(subtasks, [list], getKey).then((r) => { if (!cancelled) setDisplaySubtasks(r); });
    return () => { cancelled = true; };
  }, [subtasks, list, getKey]);
  const subtasksByParent = useMemo(() => groupByParent(displaySubtasks), [displaySubtasks]);
  const heldDone = useCompletionGrace(displayTasks);

  const createTaskEncrypted = async (payload: Partial<Task>) => {
    const p = encryptKey ? await encryptTaskFields(payload, encryptKey) : payload;
    return createTask(p);
  };

  const handleDragEnd = async (result: DropResult) => {
    const { source, destination, draggableId, type } = result;
    if (!destination) return;

    // Disable reordering if not sorting by manual order
    if (sortBy !== "order") return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;

    if (type === "section") {
      const draggedSection = sections.find(s => s.id === draggableId);
      if (!draggedSection) return;

      const otherSections = sections.filter(s => s.id !== draggableId);
      
      let newOrder = 0;
      if (otherSections.length === 0) {
        newOrder = Date.now();
      } else if (destination.index === 0) {
        newOrder = otherSections[0].order - 1000;
      } else if (destination.index >= otherSections.length) {
        newOrder = otherSections[otherSections.length - 1].order + 1000;
      } else {
        newOrder = (otherSections[destination.index - 1].order + otherSections[destination.index].order) / 2;
      }

      setSections(sections.map(s => s.id === draggableId ? { ...s, order: newOrder } : s).sort((a,b) => a.order - b.order));
      await updateSection(draggedSection.id, { order: newOrder });
      return;
    }

    if (type === "task") {
      // Find the dragged task
      const task = tasks.find(t => t.id === draggableId);
      if (!task) return;

      // Filter tasks in destination column. Done tasks sit outside the
      // droppable in their own collapsed group, so they play no part in index math.
      const destTasks = tasks.filter(t => (t.sectionId || "unsectioned") === destination.droppableId && t.status !== "done").sort((a,b) => a.order - b.order);
      
      // Calculate new order
      let newOrder = 0;
      if (destTasks.length === 0) {
        newOrder = Date.now();
      } else if (destination.index === 0) {
        newOrder = destTasks[0].order - 1000;
      } else if (destination.index >= destTasks.length) {
        newOrder = destTasks[destTasks.length - 1].order + 1000;
      } else {
        newOrder = (destTasks[destination.index - 1].order + destTasks[destination.index].order) / 2;
      }

      const destSectionId = destination.droppableId === "unsectioned" ? null : destination.droppableId;
      
      // Optimistic update
      const newTasks = tasks.map(t => t.id === task.id ? { ...t, sectionId: destSectionId, order: newOrder } : t);
      setTasks(newTasks);

      await updateTask(task.id, {
        sectionId: destSectionId,
        order: newOrder
      });
    }
  };

  const handleAddSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSectionName.trim()) return;
    await createSection({ name: newSectionName, listId: list.id, order: sections.length * 1000 });
    setNewSectionName("");
    setIsAddingSection(false);
  };

  // Group tasks by section with filters and sort
  const handleSaveSection = (id: string, patch: SectionPatch) => {
    setSections(prev => prev.map(s => (s.id === id ? { ...s, ...patch } : s)));
    updateSection(id, patch).catch(console.error);
  };

  const handleDeleteSection = async () => {
    const section = sectionToDelete;
    if (!section) return;
    setSectionToDelete(null);

    // Deleting the section row alone would leave its tasks pointing at a
    // section that no longer exists: they match no column and vanish from the
    // board. Move them to "Sem Secção" first — deleting a column must not
    // delete work.
    const orphans = tasks.filter(t => t.sectionId === section.id);
    setTasks(prev => prev.map(t => (t.sectionId === section.id ? { ...t, sectionId: null } : t)));
    setSections(prev => prev.filter(s => s.id !== section.id));

    try {
      if (orphans.length) {
        await updateTasksBatch(orphans.map(t => ({ id: t.id, data: { sectionId: null } })));
      }
      await deleteSection(section.id);
    } catch (err) {
      console.error("Falhou a eliminar a secção", err);
    }
  };

  // Vinda da pesquisa: abre a gaveta se ela estiver lá dentro, larga os
  // filtros se a esconderem.
  useTaskSpotlight(displayTasks, (task) => {
    if (task.status === "done") setDoneOpen(true);
    if (!matchesFilters(task, filters)) setFilters(EMPTY_FILTERS);
  });

  // Completed tasks are grouped into their own collapsed section per column
  // (see DoneSection) rather than sorted in among the pending ones.
  const getTasksForSection = (sectionId: string | null) => {
    const result = applyFilters(displayTasks.filter(t => t.sectionId === sectionId), filters);

    // Um cartão acabado de concluir fica na coluna durante o tempo da
    // animação, em vez de saltar para a gaveta no mesmo fotograma — ver
    // useCompletionGrace.
    const pending = result.filter(t => t.status !== "done" || heldDone.has(t.id));
    pending.sort((a, b) => {
      if (sortBy === "dueDate") {
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate - b.dueDate;
      } else if (sortBy === "alphabetic") {
        return a.title.localeCompare(b.title);
      } else {
        return a.order - b.order;
      }
    });

    const done = result.filter(t => t.status === "done" && !heldDone.has(t.id)).sort((a, b) => b.updatedAt - a.updatedAt);

    return { pending, done };
  };

  const hasSectionNotes = sections.some((s) => !!s.description?.trim());

  // Sem secções: num quadro as colunas já o são.
  const filterSources = { areas, contacts, labels, goals };

  if (list.encrypted && !isUnlocked(list.id)) {
    return (
      <div className="h-full flex flex-col">
        <EncryptedListLock list={list} />
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* The board-wide quick-add bar that used to sit here went: every column
          already ends in "Adicionar tarefa", and this one always dropped the
          task into "Sem Secção" regardless of where you were looking. */}
      <section className="px-4 md:px-10 py-3 md:py-4 flex flex-wrap justify-end items-center gap-3">
        <ActiveFilters filters={filters} onChange={setFilters} sources={filterSources} className="mr-auto" />
        <div className="flex items-center gap-2 shrink-0">
          {!!list.encrypted && (
            <Button
              variant="ghost"
              size="sm"
              className="text-slate-500 dark:text-slate-400 h-8 px-2 gap-1.5"
              onClick={() => lock(list.id)}
              title="Bloquear este espaço"
            >
              <LockOpen size={14} /> Bloquear
            </Button>
          )}
          <FilterButton filters={filters} onChange={setFilters} sources={filterSources} />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-2 bg-white dark:bg-slate-900">
                <ArrowUpDown size={14} className="text-slate-500 dark:text-slate-400" />
                <span className="text-xs">Ordenar</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => setSortBy("order")} className="text-sm">
                <div className="flex w-full items-center justify-between">
                  <span>Manual (Arrastar)</span>
                  {sortBy === "order" && <CheckCircle2 size={14} className="text-blue-500" />}
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSortBy("dueDate")} className="text-sm">
                <div className="flex w-full items-center justify-between">
                  <span>Data de Vencimento</span>
                  {sortBy === "dueDate" && <CheckCircle2 size={14} className="text-blue-500" />}
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSortBy("alphabetic")} className="text-sm">
                <div className="flex w-full items-center justify-between">
                  <span>Alfabética</span>
                  {sortBy === "alphabetic" && <CheckCircle2 size={14} className="text-blue-500" />}
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </section>
      
      <div className="flex-1 overflow-x-auto overflow-y-hidden scroll-quiet px-4 md:px-10 pb-10">
        {/* Custom mouse sensor only — keyboard and touch keep the stock ones.
            See dnd-mouse-sensor.ts for why the built-in mouse sensor is out. */}
        <DragDropContext
          onDragEnd={handleDragEnd}
          enableDefaultSensors={false}
          sensors={[useTolerantMouseSensor, useKeyboardSensor, useTouchSensor]}
        >
          <div className="flex h-full gap-8 items-start">
            {(() => {
              const { pending: unsectionedPending } = getTasksForSection(null);
              // Só com trabalho por fazer (ou num quadro ainda sem secções). As
              // concluídas não chegam: apagar uma coluna manda para aqui as
              // tarefas dela, as fechadas também, e a coluna aparecia com um 0
              // no título. Essas continuam na gaveta das concluídas, em baixo.
              const showUnsectioned = unsectionedPending.length > 0 || sections.length === 0;

              if (!showUnsectioned) return null;

              return (
                <div key="unsectioned" className="w-64 shrink-0 max-h-full flex flex-col gap-4">
                  {/* A mesma altura do SectionHeader, notas incluídas, para
                      todas as colunas começarem na mesma linha. */}
                  <div className="mb-2">
                    <div className="flex h-6 items-center justify-between">
                      <h3 className="ui-column-title">
                        Sem secção <span className="ml-1.5 font-normal text-slate-400 dark:text-slate-500">{unsectionedPending.length}</span>
                      </h3>
                    </div>
                    {hasSectionNotes && <NotesBox />}
                  </div>

                  <Droppable droppableId="unsectioned" type="task">
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={cn(
                          // px/pt with matching negative margins: this box
                          // scrolls, and `overflow-y: auto` forces overflow-x to
                          // clip too, so a card flush against its edge had the
                          // whole side of its glow cut off. The inset gives the
                          // halo room to render inside the clip box without
                          // moving the column (the 32px gap between columns
                          // absorbs the bleed).
                          "flex-1 overflow-y-auto scroll-quiet px-5 -mx-5 pt-5 -mt-5 pb-6 space-y-4 min-h-[50px]",
                          snapshot.isDraggingOver && "bg-slate-100/50 dark:bg-slate-800/50 rounded-xl"
                        )}
                      >
                        {unsectionedPending.map((task, index) => (
                          <KanbanCard key={task.id} task={task} index={index} contacts={contacts} isDragDisabled={sortBy !== "order"} labels={labels} subtasks={subtasksByParent.get(task.id) ?? []} onOpen={setOpenTaskId} link={linkApi} />
                        ))}
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>

                  <div className="mt-2">
                    <AddCardComposer onAdd={(title, reference) => createTaskEncrypted({ title, reference, listId: list.id, sectionId: null })} />
                  </div>
                </div>
              );
            })()}

            <Droppable droppableId="board" type="section" direction="horizontal">
              {(provided) => (
                <div 
                  ref={provided.innerRef}
                  {...provided.droppableProps}
                  className="flex h-full gap-8 items-start"
                >
                  {sections.map((col, sectionIndex) => {
                    const { pending: colPending } = getTasksForSection(col.id);
                    return (
                      <Draggable key={col.id} draggableId={col.id} index={sectionIndex} isDragDisabled={sortBy !== "order"}>
                        {(provided, snapshot) => (
                          <div
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            style={provided.draggableProps.style as React.CSSProperties}
                            className={cn(
                              "w-64 shrink-0 max-h-full flex flex-col gap-4",
                              snapshot.isDragging && "opacity-50"
                            )}
                          >
                            <SectionHeader
                              section={col}
                              count={colPending.length}
                              dragHandleProps={provided.dragHandleProps}
                              onSave={(patch) => handleSaveSection(col.id, patch)}
                              onRequestDelete={() => setSectionToDelete(col)}
                              reserveNotes={hasSectionNotes}
                              noFollowUp={col.waiting ? colPending.filter(t => !t.dueDate).length : 0}
                            />

                            <Droppable droppableId={col.id} type="task">
                              {(provided, snapshot) => (
                                <div
                                  ref={provided.innerRef}
                                  {...provided.droppableProps}
                                  className={cn(
                                    // px/pt with matching negative margins: this box
                          // scrolls, and `overflow-y: auto` forces overflow-x to
                          // clip too, so a card flush against its edge had the
                          // whole side of its glow cut off. The inset gives the
                          // halo room to render inside the clip box without
                          // moving the column (the 32px gap between columns
                          // absorbs the bleed).
                          "flex-1 overflow-y-auto scroll-quiet px-5 -mx-5 pt-5 -mt-5 pb-6 space-y-4 min-h-[50px]",
                                    snapshot.isDraggingOver && "bg-slate-100/50 dark:bg-slate-800/50 rounded-xl"
                                  )}
                                >
                                  {colPending.map((task, index) => (
                                    <KanbanCard key={task.id} task={task} index={index} contacts={contacts} isDragDisabled={sortBy !== "order"} labels={labels} subtasks={subtasksByParent.get(task.id) ?? []} onOpen={setOpenTaskId} link={linkApi} waiting={!!col.waiting} />
                                  ))}
                                  {provided.placeholder}
                                </div>
                              )}
                            </Droppable>

                            <div className="mt-2 text-left">
                              <AddCardComposer onAdd={(title, reference) => createTaskEncrypted({ title, reference, listId: list.id, sectionId: col.id })} />
                            </div>
                          </div>
                        )}
                      </Draggable>
                    );
                  })}
                  {provided.placeholder}
                </div>
              )}
            </Droppable>

            <div className="w-64 shrink-0 mt-8">
              {isAddingSection ? (
                <form onSubmit={handleAddSection} className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                  <input
                    autoFocus
                    className="w-full text-sm p-2 bg-slate-50/50 rounded border border-transparent focus:border-slate-200 outline-none mb-3 text-slate-900 dark:bg-slate-800/50 dark:text-slate-50 dark:focus:border-slate-700"
                    placeholder="Nome da secção"
                    value={newSectionName}
                    onChange={e => setNewSectionName(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button type="submit" size="sm">Adicionar Secção</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setIsAddingSection(false)}>Cancelar</Button>
                  </div>
                </form>
              ) : (
                <Button 
                  variant="ghost" 
                  className="w-full justify-start text-slate-400 bg-white border border-dashed border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-500 dark:bg-slate-900 dark:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-50 h-14 rounded-xl"
                  onClick={() => setIsAddingSection(true)}
                >
                  <Plus size={16} className="mr-2" /> Adicionar outra secção
                </Button>
              )}
            </div>
            {/* Spacer */}
            <div className="w-4 shrink-0" />
          </div>
        </DragDropContext>
      </div>

      <LinkLayer
        cards={cardNodes}
        links={links}
        activeId={hoveredId}
        linkingFrom={linkingFrom}
      />

      {/* A faixa só existe enquanto se liga: é o que diz que o quadro está
          noutro modo, e onde se aprende que o Escape desiste. */}
      {linkingFrom && (
        <div role="status" className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900 shadow-lg dark:border-blue-500/30 dark:bg-blue-950/60 dark:text-blue-200">
            <Link2 size={14} className="shrink-0" />
            <span>Escolhe a tarefa a ligar.</span>
            <button
              type="button"
              onClick={() => setLinkingFrom(null)}
              className="rounded-lg px-2 py-0.5 font-medium transition-colors hover:bg-blue-100 dark:hover:bg-blue-500/20"
            >
              Esc para desistir
            </button>
          </div>
        </div>
      )}

      {openTask && (
        <TaskModal
          task={openTask}
          contacts={contacts}
          isOpen
          onClose={() => setOpenTaskId(null)}
          {...(() => {
            // A coluna da tarefa aberta, na ordem em que está no ecrã (filtros
            // e ordenação incluídos): é essa a ordem que ↑ e ↓ percorrem.
            const { pending, done } = getTasksForSection(openTask.sectionId ?? null);
            const column = [...pending, ...done];
            const i = column.findIndex((t) => t.id === openTask.id);
            if (i < 0) return {};
            return {
              onPrev: i > 0 ? () => setOpenTaskId(column[i - 1].id) : undefined,
              onNext: i < column.length - 1 ? () => setOpenTaskId(column[i + 1].id) : undefined,
            };
          })()}
        />
      )}

      <BoardDoneDrawer
        tasks={displayTasks.filter(t => t.status === "done" && !heldDone.has(t.id)).sort((a, b) => b.updatedAt - a.updatedAt)}
        sections={sections}
        isOpen={doneOpen}
        onToggle={() => setDoneOpen(v => !v)}
      />

      <Dialog open={!!sectionToDelete} onOpenChange={(open) => !open && setSectionToDelete(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Eliminar secção</DialogTitle>
          </DialogHeader>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            A secção <span className="font-medium text-slate-900 dark:text-slate-50">{sectionToDelete?.name}</span> vai ser eliminada.
            {(() => {
              const affected = tasks.filter(t => t.sectionId === sectionToDelete?.id).length;
              return affected === 0
                ? " Não contém tarefas."
                : affected === 1
                  ? " A tarefa que contém passa para “Sem Secção” — nenhuma tarefa é apagada."
                  : ` As ${affected} tarefas que contém passam para “Sem Secção” — nenhuma tarefa é apagada.`;
            })()}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setSectionToDelete(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={handleDeleteSection}>Eliminar secção</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

/**
 * Column header: drag handle, inline rename, and the menu that was a dead
 * button until now.
 */

/**
 * A caixa das notas de uma secção: duas linhas, sempre, em todas as colunas
 * quando pelo menos uma secção tem notas. Com altura livre, a coluna com notas
 * descia os cartões e o quadro ficava em degraus — o primeiro cartão de cada
 * coluna deixava de estar à mesma altura. O texto inteiro fica no `title` e em
 * "Nome e notas".
 */
/**
 * Uma tarefa à espera sem data de follow-up.
 *
 * É o caso mais fácil de perder: sem data, nada a traz de volta — não aparece
 * no Hoje, não fica âmbar, fica só ali, e "à espera" passa a "esquecida" sem
 * ninguém dar por isso. Por isso avisa, e o aviso é também a solução: um
 * clique e três datas à mão, sem abrir a tarefa. A data entra como qualquer
 * outra fora do planeamento, e nesse dia a tarefa aparece no Hoje.
 */
const FOLLOW_UPS: { label: string; days: number }[] = [
  { label: "Amanhã", days: 1 },
  { label: "Daqui a 3 dias", days: 3 },
  { label: "Daqui a uma semana", days: 7 },
];

const FollowUpPrompt = ({ task, onOpen }: { task: Task; onOpen: () => void }) => {
  const set = (days: number) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + days);
    updateTask(task.id, classifyDue(d.getTime(), "execution")).catch(console.error);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="ui-meta rounded-md border border-dashed px-1.5 font-medium border-amber-400 bg-amber-50 text-amber-800 outline-none hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-amber-400 dark:border-amber-500/50 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <BellRing size={12} aria-hidden /> sem follow-up · marcar
        </button>
      </DropdownMenuTrigger>
      {/* Os cliques num portal sobem pela árvore do React até ao cartão, que
          os tomava por "abrir a tarefa". */}
      <DropdownMenuContent align="start" className="w-48" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel className="text-xs">Fazer follow-up…</DropdownMenuLabel>
        {FOLLOW_UPS.map((f) => (
          <DropdownMenuItem key={f.days} onClick={() => set(f.days)}>{f.label}</DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onOpen}>Outra data…</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

type SectionPatch ={ name?: string; description?: string; waiting?: boolean };

const NotesBox = ({ text }: { text?: string | null }) => (
  <div className="mt-0.5 h-[2lh] text-xs leading-snug">
    {text && (
      <p title={text} className="line-clamp-2 whitespace-pre-wrap text-slate-500 dark:text-slate-400">
        {text}
      </p>
    )}
  </div>
);

const SectionHeader = ({
  section,
  count,
  dragHandleProps,
  onSave,
  onRequestDelete,
  reserveNotes,
  noFollowUp,
}: {
  section: Section;
  count: number;
  dragHandleProps: any;
  /** Alguma secção do quadro tem notas: esta guarda o mesmo espaço. */
  reserveNotes: boolean;
  /** Numa coluna de espera, quantas não têm data de follow-up — o que ninguém
   *  vai trazer de volta se não se marcar. */
  noFollowUp: number;
  onSave: (patch: SectionPatch) => void;
  onRequestDelete: () => void;
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(section.name);
  const [description, setDescription] = useState(section.description ?? "");

  useEffect(() => { setName(section.name); }, [section.name]);
  useEffect(() => { setDescription(section.description ?? ""); }, [section.description]);

  const save = () => {
    setIsEditing(false);
    const nextName = name.trim();
    const nextDescription = description.trim();
    if (!nextName) { setName(section.name); return; }
    // Send only what moved; an empty string is how the note gets cleared.
    const patch: { name?: string; description?: string } = {};
    if (nextName !== section.name) patch.name = nextName;
    if (nextDescription !== (section.description ?? "")) patch.description = nextDescription;
    if (Object.keys(patch).length) onSave(patch);
  };

  const cancel = () => {
    setName(section.name);
    setDescription(section.description ?? "");
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <div className="mb-2 space-y-2">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") cancel();
          }}
          aria-label="Nome da secção"
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-900 outline-none focus:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50 dark:focus:border-blue-800/60"
        />
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => {
            // Enter makes a new line here; only Escape and the buttons exit.
            if (e.key === "Escape") cancel();
          }}
          rows={3}
          placeholder="Notas sobre esta secção..."
          aria-label="Descrição da secção"
          className="w-full resize-none rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none placeholder:text-slate-400 focus:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:placeholder:text-slate-500 dark:focus:border-blue-800/60"
        />
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={save} className="h-7 text-xs">Guardar</Button>
          <Button size="sm" variant="ghost" onClick={cancel} className="h-7 text-xs">Cancelar</Button>
        </div>
      </div>
    );
  }

  return (
    // The drag handle stays off while editing, or a click into the field
    // starts dragging the column instead of placing the caret.
    <div className="group mb-2 cursor-grab active:cursor-grabbing" {...dragHandleProps}>
      <div className="flex h-6 items-center justify-between">
      <h3 className="ui-column-title flex min-w-0 items-center gap-1.5 truncate">
        {!!section.waiting && <Hourglass size={13} className="shrink-0 text-slate-400 dark:text-slate-500" aria-label="Coluna de espera" />}
        <span className="truncate">{section.name}</span> <span className="font-normal text-slate-400 dark:text-slate-500">{count}</span>
        {noFollowUp > 0 && (
          <span className="shrink-0 text-xs font-medium text-amber-700 dark:text-amber-300">· {noFollowUp} sem follow-up</span>
        )}
      </h3>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Opções da secção ${section.name}`}
            className="h-6 w-6 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
          >
            <MoreHorizontal size={14} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={() => setIsEditing(true)}>
            <Pencil size={14} className="mr-2 text-slate-400 dark:text-slate-500" /> Nome e notas
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onSave({ waiting: !section.waiting })}>
            <Hourglass size={14} className="mr-2 text-slate-400 dark:text-slate-500" />
            <span className="flex-1">Coluna de espera</span>
            {!!section.waiting && <Check size={14} className="text-blue-500" aria-label="ligada" />}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={onRequestDelete}
            className="text-red-600 focus:bg-red-50 focus:text-red-700 dark:text-red-400 dark:focus:bg-red-500/10 dark:focus:text-red-300"
          >
            <Trash2 size={14} className="mr-2" /> Eliminar secção
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      </div>

      {reserveNotes && <NotesBox text={section.description?.trim()} />}
    </div>
  );
};

/**
 * Every completed task on the board, gathered into one collapsed drawer at the
 * foot of it.
 *
 * They used to sit in a "Concluídas" fold inside each column, which scattered
 * finished work across as many places as there were columns — several counts to
 * read and several folds to open, for the one thing nobody is looking for.
 *
 * Rows, not cards: a card carries priority colour, dates, labels and the
 * subtask hint, all of which stop mattering once the work is done, and it would
 * give a finished task more presence than a pending one. What is kept is what
 * you would actually want when scanning back — the title, which column it came
 * from, and when it was finished — plus the circle, so a task completed by
 * accident is one click from coming back.
 */
const BoardDoneDrawer = ({
  tasks,
  sections,
  isOpen,
  onToggle,
}: {
  tasks: Task[];
  sections: Section[];
  isOpen: boolean;
  onToggle: () => void;
}) => {
  if (tasks.length === 0) return null;

  const sectionName = (id: string | null) =>
    id ? sections.find((s) => s.id === id)?.name ?? "Sem secção" : "Sem secção";

  return (
    <div className="shrink-0 border-t border-slate-100 px-4 md:px-10 dark:border-slate-800">
      <button
        onClick={onToggle}
        aria-expanded={isOpen}
        className="ui-eyebrow flex w-full items-center gap-1.5 py-3 hover:text-slate-600 dark:hover:text-slate-300"
      >
        <ChevronRight size={12} className={cn("transition-transform", isOpen && "rotate-90")} />
        Concluídas
        <span className="font-normal opacity-60">{tasks.length}</span>
      </button>

      {isOpen && (
        <ul className="max-h-64 overflow-y-auto scroll-quiet pb-4">
          {tasks.map((task) => (
            <li
              key={task.id}
              data-task-card={task.id}
              className="group flex items-center gap-2.5 border-b border-slate-50 py-1.5 last:border-0 dark:border-slate-800/60"
            >
              <button
                onClick={() => updateTask(task.id, { status: "pending" })}
                aria-label={`Marcar "${task.title}" como por fazer`}
                title="Marcar como por fazer"
                className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-slate-300 transition-colors hover:bg-slate-400 dark:bg-slate-600 dark:hover:bg-slate-500"
              >
                <svg className="h-1.5 w-1.5 text-white" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" />
                </svg>
              </button>

              <span className="min-w-0 flex-1 truncate text-sm text-slate-400 line-through dark:text-slate-500">
                {task.title}
              </span>

              <span className="hidden shrink-0 text-2xs font-mono text-slate-400 sm:block dark:text-slate-500">
                {sectionName(task.sectionId)}
              </span>
              <span className="w-16 shrink-0 text-right text-2xs font-mono text-slate-300 dark:text-slate-600">
                {formatDue(task.updatedAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/**
 * A referência só se vê com o rato por cima, mas ocupava o seu espaço sempre,
 * e empurrava as etiquetas até ficarem cortadas ou só com o ponto.
 *
 * Base zero e a crescer: fica só com o que SOBRA na linha, por isso nunca
 * obriga os outros a encolher. Dar-lhe só um factor de encolhimento maior não
 * chega — o flex reparte o aperto por todos, e uma fração de pixel tirada à
 * etiqueta já punha reticências no nome. `overflow-hidden` deixa-a ir até zero
 * sem o ícone transbordar; o `max-w` dela continua a pôr-lhe um tecto.
 */
const REF_SHRINKS_FIRST = "min-w-0 basis-0 grow overflow-hidden";

const KanbanCard = ({ task, index, contacts, isDragDisabled, labels, subtasks = [], draggable = true, onOpen, link, waiting = false }: { task: Task, index: number, contacts: Contact[], isDragDisabled: boolean, labels: Label[], subtasks?: Task[], draggable?: boolean, onOpen: (taskId: string) => void, link: LinkApi, waiting?: boolean }) => {
  const assignee = contacts?.find(c => c.id === task.assigneeId);
  const linkCount = link.countOf(task.id);
  const isSource = link.isSource(task.id);

  const toggleStatus = async () => {
    await updateTask(task.id, { status: task.status === "done" ? "pending" : "done" });
  };

  const handleDelete = async () => {
    await deleteTask(task.id);
  };

  const { getKey } = useEncryption();
  const isMulti = task.kind === "multi";
  // Numa coluna de espera a tarefa está com outra pessoa: o cartão encolhe e
  // diz de quem se espera e quando fazer follow-up. A árvore de passos e o "E agora?"
  // saem — com os passos todos dados, estar à espera JÁ é a resposta.
  const asWaiting = waiting && task.status !== "done";
  const waitsOnStep = !asWaiting && task.status !== "done" && hasNextStep(subtasks);
  const chase = asWaiting && task.dueDate ? chaseLabel(task.dueDate) : null;
  const description = (task.description ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";

  // As etiquetas também passam à linha dos metadados: ponto de cor e nome, em
  // vez de caixas em maiúsculas por cima do título. Duas no máximo, e "+n".
  const withLabels = hasLabels(task.labels, labels ?? []);

  // As ligações, na linha dos metadados. Só aparecem quando existem; ligar a
  // primeira faz-se pelo menu "⋯". A ligar, clicar aqui fecha a ligação.
  const linksChip = linkCount > 0 && (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); link.linking ? link.complete(task.id) : link.start(task.id); }}
      title={`${linkCount} ${linkCount === 1 ? "ligação" : "ligações"} — clicar para ligar a outra`}
      aria-label={`${linkCount} ${linkCount === 1 ? "ligação" : "ligações"}. Ligar a outra tarefa`}
      className="ui-meta rounded text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
    >
      <Link2 size={12} /> {linkCount}
    </button>
  );

  const renderCard = (
    innerRef?: (element: HTMLElement | null) => void,
    draggableProps?: any,
    dragHandleProps?: any,
    isDragging?: boolean,
  ) => (
          <div
            // Duas refs no mesmo nó: a do arrasto e a nossa, que serve para
            // medir onde o cartão está quando é preciso desenhar uma linha até
            // ele. Uma callback ref é a única maneira de as ter às duas.
            ref={(el) => { innerRef?.(el); link.register(task.id, el); }}
            data-task-card={task.id}
            {...draggableProps}
            {...dragHandleProps}
            style={draggableProps?.style as React.CSSProperties}
            className={cn(
              "bg-white px-3.5 py-3 rounded-xl border shadow-sm group transition-all cursor-pointer relative dark:bg-slate-900",
              CARD_BORDER,
              isDragging && "shadow-xl rotate-2 scale-105 border-blue-200 dark:border-blue-700",
              // A ligar: o cartão de origem fica marcado, e os outros
              // anunciam-se como alvo. Sem isto não havia como saber de onde
              // partiu a linha nem que um clique agora significa outra coisa.
              isSource && "ring-2 ring-blue-400 ring-offset-1 dark:ring-offset-slate-950",
              link.linking && !isSource && "hover:ring-2 hover:ring-blue-300 dark:hover:ring-blue-600",
            )}
            onMouseEnter={() => link.hover(task.id)}
            onMouseLeave={() => link.hover(null)}
            onClick={() => {
              // A ligar, o clique fecha a ligação em vez de abrir a tarefa.
              if (link.linking) { link.complete(task.id); return; }
              onOpen(task.id);
            }}
          >
            <div className="flex items-start gap-3 pr-6">
               <div className="flex flex-col self-stretch">
                 <TaskCheckbox status={task.status} priority={task.priority} onToggle={toggleStatus} muted={waitsOnStep} steps={stepsOf(task, subtasks)} className="mt-px" />
                 {waitsOnStep && <StepStem />}
               </div>
               {/* O nome só se edita no modal: o cartão inteiro é um alvo que o
                   abre, e um campo de edição no título tirava-lhe área de clique. */}
               <div className="flex-1 min-w-0">
                 <div className={cn("text-sm font-normal leading-normal break-words", waitsOnStep ? "text-slate-500 dark:text-slate-400" : "text-slate-900 dark:text-slate-50", task.status === "done" && "line-through text-slate-400 dark:text-slate-500")}>
                   <ExecutoBadge task={task} />
                   {task.title}
                 </div>
                 {/* Uma linha da descrição dá o contexto que um título curto não
                     dá — e é o que deixa o título ser curto. */}
                 {description && task.status !== "done" && (
                   <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" title={description}>{description}</p>
                 )}
               </div>
            </div>

            {/* Alinhado com o título, a seguir ao círculo de concluir. */}
            {asWaiting ? (
              hasNextStep(subtasks) && <SubtaskHint subtasks={subtasks} quiet wrap className="ml-[30px] mt-1.5" />
            ) : (
              <SubtaskHint
                subtasks={subtasks}
                multi={isMulti}
                priority={task.priority}
                wrap
                className="ml-[30px]"
                whatNow={task.status === "done" ? undefined : {
                  finish: toggleStatus,
                  addStep: async (title) => { await createNextStep(task, subtasks, title, getKey(task.listId)); },
                }}
              />
            )}

            {asWaiting && (
              <div className="mt-2 ml-[30px] flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="min-w-0">
                  à espera de{" "}
                  <span className="font-medium text-slate-800 dark:text-slate-100">{assignee?.name ?? "alguém"}</span>
                </span>
                {!task.dueDate && <FollowUpPrompt task={task} onOpen={() => onOpen(task.id)} />}
                {chase && (
                  <span
                    className={cn(
                      "ui-meta",
                      chase.due
                        ? "font-medium text-amber-700 dark:text-amber-300"
                        : "text-slate-500 dark:text-slate-400",
                    )}
                  >
                    <BellRing size={12} aria-hidden /> {chase.text}
                  </span>
                )}
                <TaskLabels ids={task.labels} labels={labels ?? []} />
                {linksChip}
                <TaskReference reference={task.reference} className={REF_SHRINKS_FIRST} />
              </div>
            )}

            {/* Tudo o que é SOBRE a tarefa numa linha só, por baixo e alinhada
                com o título, na mesma voz cinzenta — lê-se como uma frase. O
                responsável fecha a linha, à direita. Antes, as iniciais e as
                ligações viviam no canto de cima e disputavam-no com o menu.

                Sem stopPropagation geral: um já viveu aqui e engolia os
                cliques destinados a abrir a tarefa. Os filhos interactivos
                travam a propagação por sua conta. */}
            {!asWaiting && (task.dueDate || parseReference(task.reference) || linkCount > 0 || assignee || withLabels) && (
              <div className="mt-2 ml-[30px] flex min-w-0 items-center gap-3">
                {task.dueDate && (
                  <span className={cn("ui-meta", dueChipClass[dueState(task.dueDate, task.status)])}>
                    <CalendarIcon size={12} /> {formatDue(task.dueDate)}
                  </span>
                )}
                <TaskLabels ids={task.labels} labels={labels ?? []} />
                {linksChip}
                {/* A referência por último, e a primeira a encolher: só se vê
                    com o rato por cima, mas o espaço ocupa-o sempre. À frente
                    das etiquetas, empurrava-as e espremia-as até ao ponto. */}
                <TaskReference reference={task.reference} className={REF_SHRINKS_FIRST} />
                <AssigneeBadge person={assignee} className="ml-auto" />
              </div>
            )}

            <div className="absolute right-1.5 top-1.5" onClick={e => e.stopPropagation()}>
               <DropdownMenu>
                 <DropdownMenuTrigger asChild>
                   {/* `data-[state=open]` mantém-no visível com o menu aberto,
                       mesmo que o rato já tenha saído do cartão. */}
                   <Button variant="ghost" size="icon" aria-label="Opções da tarefa" className="h-6 w-6 opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100 focus-visible:opacity-100 text-slate-400 dark:text-slate-500"><MoreHorizontal size={12}/></Button>
                 </DropdownMenuTrigger>
                 <DropdownMenuContent align="end" className="w-48">
                   <DropdownMenuItem onClick={() => onOpen(task.id)}>Editar</DropdownMenuItem>
                   <DropdownMenuItem onClick={() => link.start(task.id)}>
                     <Link2 size={14} className="mr-2 text-slate-400 dark:text-slate-500" /> Ligar a outra tarefa
                   </DropdownMenuItem>
                   <DropdownMenuItem onClick={handleDelete} className="text-red-500 hover:text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-500/10">Eliminar</DropdownMenuItem>
                 </DropdownMenuContent>
               </DropdownMenu>
            </div>
          </div>
  );

  return draggable ? (
    <Draggable draggableId={task.id} index={index} isDragDisabled={isDragDisabled}>
      {(provided, snapshot) => renderCard(provided.innerRef, provided.draggableProps, provided.dragHandleProps, snapshot.isDragging)}
    </Draggable>
  ) : (
    renderCard()
  );
};

/**
 * Inline "add card" control for a kanban column. Stays open after Enter so a
 * column can be filled in one pass.
 */
const AddCardComposer = ({ onAdd }: { onAdd: (title: string, reference: string) => void }) => {
  const [isAdding, setIsAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [reference, setReference] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const cancel = () => { setIsAdding(false); setTitle(""); setReference(""); };

  // With text typed, blur alone no longer closed the composer and there was no
  // way out: clicking away did nothing and there was no cancel button.
  useEffect(() => {
    if (!isAdding) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !target.isConnected) return;
      if (formRef.current?.contains(target)) return;
      cancel();
    };
    const timer = window.setTimeout(() => document.addEventListener("mousedown", onMouseDown), 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [isAdding]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = title.trim();
    if (!next) return;
    onAdd(next, reference.trim());
    setTitle("");
    setReference("");
  };

  if (!isAdding) {
    return (
      <Button
        variant="ghost"
        className="w-full justify-start text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-500 dark:hover:text-slate-50 dark:hover:bg-slate-800 h-8 px-2 text-sm"
        onClick={() => setIsAdding(true)}
      >
        <Plus size={14} className="mr-2" /> Adicionar tarefa
      </Button>
    );
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      onKeyDown={(e) => { if (e.key === "Escape") cancel(); }}
      className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm transition-colors focus-within:border-blue-300 dark:bg-slate-900 dark:border-slate-700 dark:focus-within:border-blue-800/60"
    >
      <div className="flex items-start gap-2.5">
        <div className="mt-px h-[18px] w-[18px] rounded-full border-2 border-dashed border-slate-300 shrink-0 dark:border-slate-600" />
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Nome da tarefa"
          className="flex-1 min-w-0 bg-transparent border-none outline-none text-sm font-normal leading-normal placeholder-slate-400 text-slate-900 dark:text-slate-50 dark:placeholder-slate-500"
        />
      </div>

      {/* Open from the start, like the list composer: the reference is what
          links the task back to where it came from, and it is worth writing
          while that is still in mind. */}
      <div className="mt-2 ml-[26px] flex items-center gap-1.5">
        <Link2 size={11} className="shrink-0 text-slate-400 dark:text-slate-500" />
        <input
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="Referência"
          aria-label="Referência da nova tarefa"
          className="min-w-0 flex-1 bg-transparent text-xs text-slate-600 outline-none placeholder:text-slate-400 dark:text-slate-300 dark:placeholder:text-slate-500"
        />
      </div>
      <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
        <span className="ui-eyebrow font-mono hidden sm:block">↵ guardar · esc sair</span>
        <div className="ml-auto flex items-center gap-1">
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2.5 text-xs" onClick={cancel}>Cancelar</Button>
          <Button type="submit" size="sm" className="h-7 px-2.5 text-xs" disabled={!title.trim()}>Adicionar</Button>
        </div>
      </div>
    </form>
  );
};
