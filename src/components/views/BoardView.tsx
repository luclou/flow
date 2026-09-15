import React, { useState, useEffect, useMemo, useRef } from "react";
import { DragDropContext, Droppable, Draggable, DropResult, useKeyboardSensor, useTouchSensor } from "@hello-pangea/dnd";
import { useTolerantMouseSensor } from "@/src/lib/dnd-mouse-sensor";
import { glowsToday, priorityBorder, todayGlowClass } from "@/src/lib/task-visuals";
import { Plus, MoreHorizontal, Calendar as CalendarIcon, ListFilter, X, CheckCircle2, ArrowUpDown, Pencil, Trash2, ChevronRight, LockOpen, Link2 } from "lucide-react";
import { List, Section, Task, Contact, Label } from "@/src/types";
import { subscribeToTasks, subscribeToSubtasks, subscribeToSections, subscribeToLists, subscribeToAllSections, updateTask, createSection, createTask, updateSection, deleteSection, updateTasksBatch, subscribeToContacts, deleteTask, subscribeToLabels } from "@/src/lib/api";
import { Button } from "../ui/button";
import { cn, parseReference } from "@/src/lib/utils";
import { dueState, formatDue, dueChipClass } from "@/src/lib/dates";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuLabel, DropdownMenuSeparator } from "../ui/dropdown-menu";
import { TaskModal } from "../TaskModal";
import { TaskReference } from "../TaskReference";
import { TaskCheckbox } from "../TaskCheckbox";
import { SubtaskHint, groupByParent } from "../SubtaskHint";
import { PlanningBoard, PlanningZone } from "../PlanningBoard";
import { usePlanning } from "@/src/lib/planning-provider";
import { useCompletionGrace } from "@/src/lib/use-completion-grace";
import { classifyDue, tomorrowStart } from "@/src/lib/planning";
import { EncryptedListLock } from "../EncryptedListLock";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay, encryptTaskFields } from "@/src/lib/task-crypto";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";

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
  const [filterAssignee, setFilterAssignee] = useState<string | "unassigned" | null>(null);
  const [sortBy, setSortBy] = useState<"order" | "dueDate" | "alphabetic">("order");

  const { isPlanning, setMode } = usePlanning();
  // A prancha só existe no Principal e no Backlog, e só em quadro.
  const planningSurface = isPlanning && (list.slug === "principal" || list.slug === "backlog");
  const [allLists, setAllLists] = useState<List[]>([]);
  const [allSections, setAllSections] = useState<Section[]>([]);

  // Subscrições extra só enquanto a prancha está aberta: fora do planeamento
  // não há razão para o quadro andar a perguntar por listas e secções alheias.
  useEffect(() => {
    if (!planningSurface) return;
    const unsubLists = subscribeToLists(setAllLists);
    const unsubSections = list.slug === "backlog" ? subscribeToAllSections(setAllSections) : undefined;
    return () => { unsubLists(); unsubSections?.(); };
  }, [planningSurface, list.slug]);

  const principalList = allLists.find(l => l.slug === "principal");
  const backlogList = allLists.find(l => l.slug === "backlog");

  const planningZones: PlanningZone[] = useMemo(() => {
    if (!planningSurface) return [];
    if (list.slug === "principal") {
      return [
        { id: "plan:today", label: "Fazer hoje", hint: "marca com a data de hoje" },
        // Planear à noite para o dia seguinte é tão comum como planear de
        // manhã para o próprio dia, e sem esta zona a única saída era abrir a
        // tarefa e escolher a data à mão.
        { id: "plan:tomorrow", label: "Fazer amanhã", hint: "marca com a data de amanhã" },
        { id: "plan:backlog", label: "Backlog", hint: "move para o Backlog" },
      ];
    }
    // No Backlog o planeamento é mais largo: as zonas são as secções do
    // Principal, e largar lá move a tarefa para essa coluna.
    return allSections
      .filter(sec => principalList && sec.listId === principalList.id)
      .sort((a, b) => a.order - b.order)
      .map(sec => ({ id: `plan:section:${sec.id}`, label: sec.name, hint: "move para o Principal" }));
  }, [planningSurface, list.slug, allSections, principalList]);

  const { isUnlocked, getKey, lock } = useEncryption();
  const encryptKey = list.encrypted ? getKey(list.id) : undefined;

  useEffect(() => {
    const unsubTasks = subscribeToTasks(list.id, setTasks);
    const unsubSections = subscribeToSections(list.id, setSections);
    const unsubSubtasks = subscribeToSubtasks(list.id, setSubtasks);
    const unsubContacts = subscribeToContacts(setContacts);
    const unsubLabels = subscribeToLabels(setLabels);
    return () => { unsubTasks(); unsubSections(); unsubSubtasks(); unsubContacts(); unsubLabels(); };
  }, [list.id]);

  // See ListView for why this lives in an effect rather than the poller
  // callback: decryption is async, and it must react to `list` too (unlocking
  // mid-session should decrypt immediately, not wait for the next poll).
  const [displayTasks, setDisplayTasks] = useState<Task[]>([]);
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

  /** Largar numa zona da prancha. Devolve true se tratou do assunto. */
  const handlePlanningDrop = async (zoneId: string, task: Task): Promise<boolean> => {
    // Optimista: a tarefa que sai do quadro desaparece já da coluna, e volta
    // se a escrita falhar.
    const before = tasks;
    const removeLocally = () => setTasks(prev => prev.filter(t => t.id !== task.id));
    const restore = (err: unknown) => { console.error("Falhou o planeamento", err); setTasks(before); };

    // Hoje e amanhã só diferem na data: a tarefa fica onde está, e é o
    // `plannedFor` que decide em que dia aparece no Hoje. Como `classifyDue`
    // guarda o dia de destino e não o da classificação, o que for planeado esta
    // noite para amanhã entra no plano de amanhã quando amanhã chegar.
    if (zoneId === "plan:today" || zoneId === "plan:tomorrow") {
      // Estamos em modo Planeamento por definição — a prancha só existe aqui —,
      // portanto isto conta como plano do dia e não como extra.
      const patch = classifyDue(zoneId === "plan:today" ? Date.now() : tomorrowStart(), "planning");
      setTasks(prev => prev.map(t => (t.id === task.id ? { ...t, ...patch } : t)));
      updateTask(task.id, patch).catch(restore);
      return true;
    }

    if (zoneId === "plan:backlog") {
      if (!backlogList) return true;
      removeLocally();
      updateTask(task.id, { listId: backlogList.id, sectionId: null }).catch(restore);
      return true;
    }

    if (zoneId.startsWith("plan:section:")) {
      const sectionId = zoneId.slice("plan:section:".length);
      if (!principalList) return true;
      removeLocally();
      updateTask(task.id, { listId: principalList.id, sectionId }).catch(restore);
      return true;
    }

    return false;
  };

  const handleDragEnd = async (result: DropResult) => {
    const { source, destination, draggableId, type } = result;
    if (!destination) return;

    // As zonas da prancha vêm primeiro, e antes da guarda da ordenação: largar
    // numa zona é uma acção, não uma reordenação, e continuar a funcionar com a
    // lista ordenada por data é o que se espera.
    if (destination.droppableId.startsWith("plan:")) {
      const task = tasks.find(t => t.id === draggableId);
      if (task && await handlePlanningDrop(destination.droppableId, task)) return;
      return;
    }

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
  const handleSaveSection = (id: string, patch: { name?: string; description?: string }) => {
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

  // Completed tasks are grouped into their own collapsed section per column
  // (see DoneSection) rather than sorted in among the pending ones.
  const getTasksForSection = (sectionId: string | null) => {
    let result = displayTasks.filter(t => t.sectionId === sectionId);

    if (filterAssignee) {
      if (filterAssignee === "unassigned") {
        result = result.filter(t => !t.assigneeId);
      } else {
        result = result.filter(t => t.assigneeId === filterAssignee);
      }
    }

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

  const allColumns = [
    { id: "unsectioned", name: "Sem Secção" },
    ...sections
  ];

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
          {(filterAssignee || sortBy !== "order") && (
            <Button
              variant="ghost"
              size="sm"
              className="text-slate-500 dark:text-slate-400 h-8 px-2"
              onClick={() => { setFilterAssignee(null); setSortBy("order"); }}
            >
              <X size={14} className="mr-1" /> Limpar
            </Button>
          )}
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-2 bg-white dark:bg-slate-900">
                <ListFilter size={14} className="text-slate-500 dark:text-slate-400" />
                <span className="text-xs">Filtros</span>
                {filterAssignee && <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Responsável</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => setFilterAssignee(null)} className="text-sm">
                <div className="flex w-full items-center justify-between">
                  <span>Qualquer</span>
                  {!filterAssignee && <CheckCircle2 size={14} className="text-blue-500" />}
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setFilterAssignee("unassigned")} className="text-sm">
                <div className="flex w-full items-center justify-between">
                  <span>Não atribuído</span>
                  {filterAssignee === "unassigned" && <CheckCircle2 size={14} className="text-blue-500" />}
                </div>
              </DropdownMenuItem>
              {contacts.map(c => (
                <DropdownMenuItem key={c.id} onClick={() => setFilterAssignee(c.id)} className="text-sm">
                  <div className="flex w-full items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded-full bg-blue-100 dark:bg-blue-500/20 flex items-center justify-center text-2xs font-bold text-blue-700 dark:text-blue-400">
                        {c.name.charAt(0).toUpperCase()}
                      </div>
                      <span className="truncate">{c.name}</span>
                    </div>
                    {filterAssignee === c.id && <CheckCircle2 size={14} className="text-blue-500" />}
                  </div>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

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
          {planningSurface && (
            <PlanningBoard
              title={list.slug === "principal" ? "Planeamento do dia" : "Planeamento alargado"}
              subtitle={
                list.slug === "principal"
                  ? "Arrasta tarefas para escolher o que é para hoje ou para amanhã, ou manda-as para o Backlog."
                  : "Arrasta tarefas para a coluna do Principal onde querem entrar."
              }
              zones={planningZones}
              onFinish={() => setMode("execution")}
            />
          )}
          <div className="flex h-full gap-8 items-start">
            {(() => {
              const { pending: unsectionedPending, done: unsectionedDone } = getTasksForSection(null);
              const showUnsectioned = unsectionedPending.length > 0 || unsectionedDone.length > 0 || sections.length === 0;

              if (!showUnsectioned) return null;

              return (
                <div key="unsectioned" className="w-72 shrink-0 max-h-full flex flex-col gap-4">
                  {/* h-6 matches SectionHeader so every column starts at the same line. */}
                  <div className="flex h-6 items-center justify-between mb-2">
                    <h3 className="ui-eyebrow">
                      Sem Secção <span className="ml-1 font-normal opacity-50">({unsectionedPending.length})</span>
                    </h3>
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
                          <KanbanCard key={task.id} task={task} index={index} contacts={contacts} isDragDisabled={sortBy !== "order"} labels={labels} subtasks={subtasksByParent.get(task.id) ?? []} />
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
                    const { pending: colPending, done: colDone } = getTasksForSection(col.id);
                    return (
                      <Draggable key={col.id} draggableId={col.id} index={sectionIndex} isDragDisabled={sortBy !== "order"}>
                        {(provided, snapshot) => (
                          <div
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            style={provided.draggableProps.style as React.CSSProperties}
                            className={cn(
                              "w-72 shrink-0 max-h-full flex flex-col gap-4",
                              snapshot.isDragging && "opacity-50"
                            )}
                          >
                            <SectionHeader
                              section={col}
                              count={colPending.length}
                              dragHandleProps={provided.dragHandleProps}
                              onSave={(patch) => handleSaveSection(col.id, patch)}
                              onRequestDelete={() => setSectionToDelete(col)}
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
                                    <KanbanCard key={task.id} task={task} index={index} contacts={contacts} isDragDisabled={sortBy !== "order"} labels={labels} subtasks={subtasksByParent.get(task.id) ?? []} />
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

            <div className="w-72 shrink-0 mt-8">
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
const SectionHeader = ({
  section,
  count,
  dragHandleProps,
  onSave,
  onRequestDelete,
}: {
  section: Section;
  count: number;
  dragHandleProps: any;
  onSave: (patch: { name?: string; description?: string }) => void;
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
      <h3 className="ui-eyebrow truncate">
        {section.name} <span className="ml-1 font-normal opacity-50">({count})</span>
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
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={() => setIsEditing(true)}>
            <Pencil size={14} className="mr-2 text-slate-400 dark:text-slate-500" /> Nome e notas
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

      {section.description && (
        <p className="mt-0.5 whitespace-pre-wrap text-xs leading-snug text-slate-500 dark:text-slate-400">
          {section.description}
        </p>
      )}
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

const KanbanCard = ({ task, index, contacts, isDragDisabled, labels, subtasks = [], draggable = true }: { task: Task, index: number, contacts: Contact[], isDragDisabled: boolean, labels: Label[], subtasks?: Task[], draggable?: boolean }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditingTitleInline, setIsEditingTitleInline] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const { getKey } = useEncryption();

  const toggleStatus = async () => {
    await updateTask(task.id, { status: task.status === "done" ? "pending" : "done" });
  };

  const handleSaveTitle = async () => {
    if (editTitle.trim()) {
      const key = getKey(task.listId);
      const title = editTitle.trim();
      await updateTask(task.id, key ? await encryptTaskFields({ title }, key) : { title });
    }
    setIsEditingTitleInline(false);
  };

  const handleDelete = async () => {
    await deleteTask(task.id);
  };

  const renderCard = (
    innerRef?: (element: HTMLElement | null) => void,
    draggableProps?: any,
    dragHandleProps?: any,
    isDragging?: boolean,
  ) => (
          <div
            ref={innerRef}
            {...draggableProps}
            {...dragHandleProps}
            style={draggableProps?.style as React.CSSProperties}
            className={cn(
              "bg-white px-3.5 py-3 rounded-xl border shadow-sm group transition-all cursor-pointer relative dark:bg-slate-900",
              priorityBorder(task.priority),
              glowsToday(task.dueDate, task.status) && todayGlowClass,
              isDragging && "shadow-xl rotate-2 scale-105 border-blue-200 dark:border-blue-700"
            )}
            onClick={() => setIsModalOpen(true)}
          >
            {/* The priority flag went: the completion circle already carries the
                priority colour, so the flag repeated it. */}
            {(task.labels?.length || 0) > 0 && (
            <div className="flex gap-1.5 mb-2 flex-wrap items-center pr-6">
               {task.labels?.slice(0, 3).map(labelId => {
                 const label = labels?.find(l => l.id === labelId);
                 if (!label) return null;
                 return (
                   <span key={label.id} className="ui-chip flex gap-1 items-center" style={{ backgroundColor: `${label.color}20`, color: label.color }}>
                     <div className="w-1 h-1 rounded-full" style={{ backgroundColor: label.color }} />
                     {label.name}
                   </span>
                 );
               })}
               {(task.labels?.length || 0) > 3 && (
                  <span className="ui-chip bg-slate-100 text-slate-500 flex items-center gap-1 dark:bg-slate-800 dark:text-slate-400">
                    +{(task.labels?.length || 0) - 3}
                  </span>
               )}
            </div>
            )}
            {/* `pr-6` guarda o canto para o menu "⋯", que é absoluto: sem isso
                um título comprido corria por baixo dele. O espaço é reservado
                sempre, com ou sem o rato em cima, para nada saltar no hover. */}
            <div className="flex items-start gap-3 pr-6">
               <TaskCheckbox status={task.status} priority={task.priority} onToggle={toggleStatus} className="mt-px" />
               <div className="flex-1 min-w-0" onClick={e => {
                 if (isEditingTitleInline) {
                   e.stopPropagation();
                 }
               }}>
                 {isEditingTitleInline ? (
                    <input
                      autoFocus
                      className="w-full bg-transparent border-none outline-none text-sm font-normal leading-normal mb-0.5 text-slate-900 dark:text-slate-50"
                      value={editTitle}
                      onChange={e => setEditTitle(e.target.value)}
                      onBlur={handleSaveTitle}
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleSaveTitle();
                        if (e.key === 'Escape') {
                          setEditTitle(task.title);
                          setIsEditingTitleInline(false);
                        }
                      }}
                    />
                 ) : (
                    <div 
                      className={cn("text-sm font-normal leading-normal inline-block hover:bg-slate-50 dark:hover:bg-slate-800 px-1 -ml-1 rounded cursor-text text-slate-900 dark:text-slate-50", task.status === "done" && "line-through text-slate-400 dark:text-slate-500")}
                      onClick={e => {
                        e.stopPropagation();
                        setEditTitle(task.title);
                        setIsEditingTitleInline(true);
                      }}
                    >
                      {task.title}
                    </div>
                 )}
               </div>
            </div>

            {/* Alinhado com o título, a seguir ao círculo de concluir. */}
            <SubtaskHint subtasks={subtasks} className="mt-1.5 ml-[30px]" />

            {/* A tira de baixo só existe quando tem o que mostrar. Antes era
                incondicional e um cartão só com título gastava ali 40px em
                branco, reservados para um menu que só aparece em hover — o
                menu mudou-se para o canto, e o espaço deixou de ser preciso.

                Sem stopPropagation geral: um já viveu aqui e engolia os
                cliques destinados a abrir a tarefa. Os dois filhos
                interactivos travam a propagação por sua conta. */}
            {(task.dueDate || parseReference(task.reference)) && (
              <div className="flex items-center gap-2 mt-2.5 ml-[30px] min-w-0">
                {task.dueDate && (
                  <div className={cn("ui-chip flex items-center gap-1 shrink-0", dueChipClass[dueState(task.dueDate, task.status)])}>
                    <CalendarIcon size={10} /> {formatDue(task.dueDate)}
                  </div>
                )}
                <TaskReference reference={task.reference} />
              </div>
            )}

            <div className="absolute right-1.5 top-1.5" onClick={e => e.stopPropagation()}>
               <DropdownMenu>
                 <DropdownMenuTrigger asChild>
                   {/* `data-[state=open]` mantém-no visível com o menu aberto,
                       mesmo que o rato já tenha saído do cartão. */}
                   <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100 text-slate-400 dark:text-slate-500"><MoreHorizontal size={12}/></Button>
                 </DropdownMenuTrigger>
                 <DropdownMenuContent align="end" className="w-32">
                   <DropdownMenuItem onClick={() => setIsModalOpen(true)}>Editar</DropdownMenuItem>
                   <DropdownMenuItem onClick={handleDelete} className="text-red-500 hover:text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-500/10">Eliminar</DropdownMenuItem>
                 </DropdownMenuContent>
               </DropdownMenu>
            </div>
          </div>
  );

  return (
    <>
      {draggable ? (
        <Draggable draggableId={task.id} index={index} isDragDisabled={isDragDisabled}>
          {(provided, snapshot) => renderCard(provided.innerRef, provided.draggableProps, provided.dragHandleProps, snapshot.isDragging)}
        </Draggable>
      ) : (
        renderCard()
      )}

      {isModalOpen && (
        <TaskModal
          task={task}
          contacts={contacts}
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </>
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
