import React, { useState, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { pt } from "date-fns/locale";
import { Compass, Focus, Plus, CheckCircle2, Calendar as CalendarIcon, Tag, Link2, Trash2, ArrowUpDown, ChevronRight, LockOpen, Check } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { DragDropContext, Droppable, Draggable, DropResult, useKeyboardSensor, useTouchSensor } from "@hello-pangea/dnd";
import { useTolerantMouseSensor } from "@/src/lib/dnd-mouse-sensor";
import { classifyDue, countsForPlan, dayBucket, dayProgress, startOfDay, todayStart } from "@/src/lib/planning";
import { useCompletionGrace } from "@/src/lib/use-completion-grace";
import { useOpenTask } from "@/src/lib/use-open-task";
import { PlanDots, DayProgressPanel } from "@/src/components/PlanningBar";
import { DayBlocks } from "@/src/components/DayBlocks";
import { Task, Contact, List, Section, Label, Area, Block, Goal } from "@/src/types";
import { updateTask, createTask, subscribeToBlocks, updateBlock, subscribeToTasks, subscribeToSubtasks, subscribeToContacts, deleteTask, subscribeToLists, subscribeToAllSections, subscribeToLabels, subscribeToAreas, subscribeToGoals, taskLink } from "@/src/lib/api";
import { cn, copyToClipboard, parseReference } from "@/src/lib/utils";
import { dueState, formatDue, dueChipClass } from "@/src/lib/dates";
import { Button } from "../ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../ui/dropdown-menu";
import { TaskDetails } from "../TaskDetails";
import { TaskModal } from "../TaskModal";
import { TaskReference } from "../TaskReference";
import { TaskLabels, hasLabels } from "../TaskLabels";
import { DeadlineChip, hasDeadline } from "../DeadlineChip";
import { SORT_OPTIONS, TaskSort, compareTasks } from "@/src/lib/task-sort";
import { AssigneeBadge } from "../AssigneeBadge";
import { DayStepToast, DayStepCelebration } from "../DayStepToast";
import { TaskCheckbox } from "../TaskCheckbox";
import { SubtaskHint, StepStem, createNextStep, groupByParent, hasNextStep } from "../SubtaskHint";
import { stepsOf } from "@/src/lib/task-steps";
import { ExecutoBadge } from "../ExecutoBadge";
import { openFocus } from "../FocusMode";
import { ActiveFilters, FilterButton } from "../TaskFilters";
import { EMPTY_FILTERS, TaskFilters, applyFilters, matchesFilters } from "@/src/lib/task-filters";
import { useTaskSpotlight } from "@/src/lib/use-task-spotlight";
import { DatePicker } from "../ui/date-picker";
import { EncryptedListLock } from "../EncryptedListLock";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay, encryptTaskFields } from "@/src/lib/task-crypto";

/**
 * A porta para o ecrã de planeamento. Aparece em dois sítios no Hoje — dentro
 * do painel do dia, e sozinha quando não há painel — por isso vive aqui.
 */
const PlanDayLink = () => (
  <Link
    to="/planear"
    className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
  >
    <Compass size={14} /> Planear o dia
  </Link>
);

interface ListViewProps {
  listId: string | null;
  title: string;
  filter?: "today";
}

export const ListView: React.FC<ListViewProps> = ({ listId, title, filter }) => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  // One more 5s poller, for a table of a handful of rows: the expanded row is
  // the same panel the modal shows, and hiding the wheel fields only here would
  // make the two disagree.
  const [areas, setAreas] = useState<Area[]>([]);
  // Só os que ainda não fecharam: propor um objetivo já conseguido a uma tarefa não faz sentido.
  const [goals, setGoals] = useState<Goal[]>([]);
  // Só no Hoje: é lá que o plano é mostrado pelos blocos da agenda.
  const [blocks, setBlocks] = useState<Block[]>([]);
  // Editar a partir da vista de blocos: o modal, pelo id — a linha expansível
  // do resto da lista não existe dentro de um bloco.
  const [editingBlockTaskId, setEditingBlockTaskId] = useState<string | null>(null);
  // Uma tarefa aberta na linha que mudou de espaço e por isso saiu desta
  // lista: continua visível numa janela até ser fechada (ver renderTask).
  const [movedOut, setMovedOut] = useState<Task | null>(null);
  const [celebration, setCelebration] = useState<DayStepCelebration | null>(null);
  const [subtasks, setSubtasks] = useState<Task[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskDesc, setNewTaskDesc] = useState("");
  const [newTaskDue, setNewTaskDue] = useState<number | null>(null);
  const [newTaskLabels, setNewTaskLabels] = useState<string[]>([]);
  const [newTaskReference, setNewTaskReference] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const { isUnlocked, getKey, lock } = useEncryption();
  const currentList = listId ? lists.find(l => l.id === listId) : undefined;
  const encryptKey = currentList?.encrypted ? getKey(currentList.id) : undefined;

  // Raw `tasks` may be ciphertext for an encrypted list; this is the plaintext
  // view everything below renders from. Decryption is async so it lives in an
  // effect, not the poller callback — that also lets it react to `lists`
  // resolving after the first task fetch, not just before it.
  const [displayTasks, setDisplayTasks] = useState<Task[]>([]);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(tasks, lists, getKey).then((result) => {
      if (!cancelled) setDisplayTasks(result);
    });
    return () => { cancelled = true; };
  }, [tasks, lists, getKey]);
  
  const [displaySubtasks, setDisplaySubtasks] = useState<Task[]>([]);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(subtasks, lists, getKey).then((r) => { if (!cancelled) setDisplaySubtasks(r); });
    return () => { cancelled = true; };
  }, [subtasks, lists, getKey]);
  const subtasksByParent = useMemo(() => groupByParent(displaySubtasks), [displaySubtasks]);
  const heldDone = useCompletionGrace(displayTasks);
  // `useOpenTask` e não um `find` directo: mudar a tarefa de espaço tira-a de
  // `displayTasks` e o modal fechava-se sozinho a meio da edição.
  const editingBlockTask = useOpenTask(displayTasks, editingBlockTaskId);

  /** Quantas do plano de hoje em cada área da roda — a mesma leitura do
   *  planeamento, agora também durante o dia. */
  const areaTally = useMemo(() => {
    if (filter !== "today") return [];
    const planned = displayTasks.filter(t => dayBucket(t, todayStart()) === "plan");
    const counts = new Map<string, number>();
    for (const t of planned) counts.set(t.areaId ?? "", (counts.get(t.areaId ?? "") ?? 0) + 1);
    return [...counts.entries()]
      .map(([id, count]) => ({ id, count, area: areas.find(a => a.id === id) }))
      .sort((a, b) => b.count - a.count || (a.area?.name ?? "").localeCompare(b.area?.name ?? ""));
  }, [displayTasks, areas, filter]);

  // Sort and Filter state
  const [sortBy, setSortBy] = useState<TaskSort>("order");
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_FILTERS);
  // Um filtro é sobre o ecrã que se está a ver: mudar de espaço começa limpo,
  // em vez de levar para o seguinte um critério que já ninguém lembra.
  useEffect(() => setFilters(EMPTY_FILTERS), [listId, filter]);

  useEffect(() => {
    setHasLoaded(false);
    const unsubTasks = subscribeToTasks(filter === "today" ? "today" : listId, (next) => {
      setTasks(next);
      setHasLoaded(true);
    });
    const unsubContacts = subscribeToContacts(setContacts);
    const unsubLists = subscribeToLists(setLists);
    const unsubSections = subscribeToAllSections(setSections);
    const unsubLabels = subscribeToLabels(setLabels);
    const unsubAreas = subscribeToAreas(setAreas);
    const unsubGoals = subscribeToGoals((all) => setGoals(all.filter((g) => g.status === "aberto" || g.status === "espera")));
    const unsubBlocks = filter === "today" ? subscribeToBlocks(setBlocks) : undefined;
    const unsubSubtasks = subscribeToSubtasks(filter === "today" ? "today" : listId, setSubtasks);
    return () => { unsubTasks(); unsubContacts(); unsubLists(); unsubSections(); unsubLabels(); unsubAreas(); unsubGoals(); unsubSubtasks(); unsubBlocks?.(); };
  }, [listId, filter]);

  // Optimistic helpers: reflect changes in the UI immediately instead of
  // waiting up to 5s for the next poll to re-fetch.
  const applyLocal = (id: string, p: Partial<Task>) =>
    setTasks(prev => prev.map(t => (t.id === id ? { ...t, ...p, updatedAt: Date.now() } : t)));
  const removeLocal = (id: string) =>
    setTasks(prev => prev.filter(t => t.id !== id));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "n" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName ?? "")) return;
      // Don't open a composer hidden behind the search palette or an open menu.
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      e.preventDefault();
      setIsAdding(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const resetNewTask = () => {
    setNewTaskTitle("");
    setNewTaskDesc("");
    setNewTaskDue(null);
    setNewTaskLabels([]);
    setNewTaskReference("");
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    const description = newTaskDesc.trim();
    // On the "Hoje" view a task with no date would vanish the moment it is
    // created, so default it to today.
    const dueDate = newTaskDue ?? (filter === "today" ? Date.now() : null);
    const taskLabels = newTaskLabels;
    const reference = newTaskReference.trim();
    resetNewTask();
    titleInputRef.current?.focus();
    const targetListId = listId || "inbox";
    // Encrypt only what crosses the wire; the optimistic push below keeps the
    // plaintext so the just-created task reads normally without a round trip.
    const targetKey = currentList?.id === targetListId ? encryptKey : undefined;
    const payload = targetKey
      ? await encryptTaskFields({ title, description }, targetKey)
      : { title, description };
    const created = await createTask({
      ...payload,
      listId: targetListId,
      // Fora do ecrã de planeamento uma data é sempre reactiva: é
      // trabalho que apareceu, não trabalho que foi escolhido de véspera.
      ...classifyDue(dueDate, "execution"),
      labels: taskLabels,
      reference,
    });
    // Show it right away; the next poll will reconcile with the server.
    setTasks(prev => {
      if (prev.some(t => t.id === created.id)) return prev;
      const now = Date.now();
      return [...prev, {
        id: created.id, title, description, status: "pending", priority: 4,
        listId: targetListId, sectionId: null, ownerId: created.ownerId,
        dueDate, order: now,
        createdAt: now, updatedAt: now, labels: taskLabels, parentId: null,
        assigneeId: null, requesterId: null, reference,
      }];
    });
  };

  const currentListSections = useMemo(() => {
    return sections.filter(s => s.listId === listId);
  }, [sections, listId]);

  const filterSources = useMemo(() => ({
    areas, contacts, labels, goals,
    sections: filter === "today" ? [] : currentListSections,
  }), [areas, contacts, labels, goals, filter, currentListSections]);

  const filteredAndSortedTasks = useMemo(() => {
    let result = [...displayTasks];
    
    // Apply filters
    if (filter === "today") {
      // Só o próprio dia. Mostrar também os atrasados enchia o Hoje com o que
      // ficou para trás — que é o oposto do que a vista serve.
      //
      // Duas maneiras de pertencer a hoje, e tem de ser as duas: ter data de
      // hoje, OU estar planeada para hoje. A segunda parecia redundante e não
      // é — dar-se o passo do dia TIRA a data à tarefa, e com o filtro só por
      // data ela desaparecia do Hoje no mesmo instante em que se fazia o
      // trabalho, levando atrás o bloco inteiro quando era a última que lá
      // estava. O `plannedFor` é que diz a que dia a tarefa pertence; a data é
      // outra coisa.
      const startOfToday = todayStart();
      const endOfToday = new Date().setHours(23,59,59,999);
      result = result.filter(t =>
        (t.dueDate != null && t.dueDate >= startOfToday && t.dueDate <= endOfToday) ||
        dayBucket(t, startOfToday) !== "other"
      );
    }
    
    result = applyFilters(result, filters);

    // Sort pending tasks. Uma tarefa acabada de concluir conta ainda como
    // pendente durante o tempo da animação — ver useCompletionGrace.
    const pending = result.filter(t => t.status !== "done" || heldDone.has(t.id));
    pending.sort(compareTasks(sortBy));

    // Done tasks always sorted by updated/created
    const done = result.filter(t => t.status === "done" && !heldDone.has(t.id)).sort((a, b) => b.updatedAt - a.updatedAt);

    return { pending, done };
  }, [displayTasks, filters, sortBy, filter, heldDone]);

  /**
   * The board shows a workspace's sections; the list used to flatten them, so
   * the same tasks had structure in one view and none in the other. Views that
   * span several lists ("Hoje", "Entrada") have no sections to group by.
   */
  // Vinda da pesquisa: nada pode estar a esconder a tarefa quando se chega.
  useTaskSpotlight(displayTasks, (task, open) => {
    if (task.status === "done") setShowDone(true);
    if (!matchesFilters(task, filters)) setFilters(EMPTY_FILTERS);
    if (open) setEditingBlockTaskId(task.id);
  });

  // Inclui as concluídas: sem elas o plano não tem numerador. Na vista "Hoje"
  // o servidor passou a devolvê-las (ver o parâmetro dayStart em api.ts).
  const todayProgress = useMemo(
    () => dayProgress([...filteredAndSortedTasks.pending, ...filteredAndSortedTasks.done], todayStart(), subtasksByParent),
    [filteredAndSortedTasks, subtasksByParent],
  );

  const groups = useMemo(() => {
    const { pending } = filteredAndSortedTasks;
    // Na vista "Hoje" os grupos são os do planeamento, não as secções: o plano
    // do dia, o que foi acrescentado hoje, e o que vem de trás. O terceiro
    // grupo existe porque esta vista mostra tudo com data até ao fim de hoje,
    // atrasados incluídos — e uma tarefa planeada ontem e não feita não é
    // plano de hoje.
    if (filter === "today") {
      const day = todayStart();
      const out: { id: string; name: string; description?: string | null; tasks: Task[] }[] = [];
      // As concluídas ficam entre as outras, na zona de onde vieram, em vez de
      // arrumadas numa dobra no fim: aqui elas são a prova do trabalho do dia,
      // e esconder o que se fez é esconder metade da história.
      const all = [...pending, ...filteredAndSortedTasks.done];
      const plan = all.filter(t => dayBucket(t, day) === "plan");
      const extra = pending.filter(t => dayBucket(t, day) === "extra");


      // O plano parte-se pela origem de cada tarefa: a coluna do Principal de
      // onde veio, ou o nome do espaço quando não vem de lá.
      const principal = lists.find(l => l.slug === "principal");
      const originOf = (t: Task): { key: string; name: string; rank: number } => {
        if (principal && t.listId === principal.id) {
          const sec = sections.find(x => x.id === t.sectionId);
          if (sec) return { key: `sec:${sec.id}`, name: sec.name, rank: sec.order };
        }
        const list = lists.find(l => l.id === t.listId);
        // As de fora do Principal vão para o fim, com o nome do sítio de onde
        // vieram; "inbox" não é uma lista, é o destino por omissão.
        return { key: `list:${t.listId}`, name: list?.name ?? "Entrada", rank: Number.MAX_SAFE_INTEGER };
      };

      const zones = new Map<string, { name: string; rank: number; tasks: Task[] }>();
      for (const t of plan) {
        const o = originOf(t);
        const z = zones.get(o.key);
        if (z) z.tasks.push(t);
        else zones.set(o.key, { name: o.name, rank: o.rank, tasks: [t] });
      }
      [...zones.entries()]
        .sort((a, b) => a[1].rank - b[1].rank || a[1].name.localeCompare(b[1].name))
        .forEach(([key, z]) => out.push({ id: `plan:${key}`, name: z.name, tasks: z.tasks }));

      if (extra.length) out.push({ id: "extra", name: "Fora do plano com data de hoje", tasks: extra });
      // Sem nada classificado ainda, uma lista só evita cabeçalhos vazios.
      return out.length ? out : [{ id: "all", name: "", tasks: pending }];
    }
    if (currentListSections.length === 0) {
      return [{ id: "all", name: "", tasks: pending }];
    }
    const out: { id: string; name: string; description?: string | null; tasks: Task[] }[] = [];
    const loose = pending.filter(t => !t.sectionId);
    if (loose.length) out.push({ id: "unsectioned", name: "Sem secção", tasks: loose });
    for (const section of [...currentListSections].sort((a, b) => a.order - b.order)) {
      const inSection = pending.filter(t => t.sectionId === section.id);
      if (inSection.length) out.push({ id: section.id, name: section.name, description: section.description, tasks: inSection });
    }
    return out;
  }, [filteredAndSortedTasks, currentListSections, filter]);

  /**
   * The sort menu offered "Manual (Arrastar)" as the default, but the list had
   * no drag at all — only the board did. Order is a float between neighbours,
   * the same scheme the board uses, so a move never has to renumber the rest.
   */
  const handleDragEnd = async (result: DropResult) => {
    if (sortBy !== "order") return;
    const { source, destination, draggableId } = result;
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;

    const task = displayTasks.find(t => t.id === draggableId);
    if (!task) return;

    const destGroup = groups.find(g => g.id === destination.droppableId);
    if (!destGroup) return;
    // The dragged task still occupies its old slot in the source list.
    const neighbours = destGroup.tasks.filter(t => t.id !== task.id);

    let newOrder: number;
    if (neighbours.length === 0) newOrder = Date.now();
    else if (destination.index === 0) newOrder = neighbours[0].order - 1000;
    else if (destination.index >= neighbours.length) newOrder = neighbours[neighbours.length - 1].order + 1000;
    else newOrder = (neighbours[destination.index - 1].order + neighbours[destination.index].order) / 2;

    // Dropping into another section's group moves the task there too.
    const destSectionId =
      destGroup.id === "unsectioned" || destGroup.id === "all" || destGroup.id === "pending"
        ? null
        : destGroup.id;

    const patch: Partial<Task> = { order: newOrder };
    if (destSectionId !== task.sectionId && currentListSections.length > 0) patch.sectionId = destSectionId;

    applyLocal(task.id, patch);
    await updateTask(task.id, patch);
  };

  const renderGroup = (group: { id: string; name: string; description?: string | null; tasks: Task[] }) => (
    <div key={group.id} className={group.name ? "pt-4" : undefined}>
      {group.name && (
        // O fio por baixo do nome da secção é o que a separa: sem cartões, é
        // a única linha mais escura da folha.
        <div className="border-b border-slate-200 pb-1.5 dark:border-slate-700">
          <h3 className="ui-column-title flex items-center gap-2">
            {group.name}
            {group.id.startsWith("plan:") ? (
              <span className="flex items-center gap-1.5 font-normal">
                <PlanDots
                  done={group.tasks.filter(t => countsForPlan(t, subtasksByParent.get(t.id))).length}
                  total={group.tasks.length}
                />
                <span className="opacity-60">
                  {group.tasks.filter(t => countsForPlan(t, subtasksByParent.get(t.id))).length}/{group.tasks.length}
                </span>
              </span>
            ) : group.id === "extra" ? (
              <span className="font-normal opacity-60">{group.tasks.length}</span>
            ) : (
              <span className="font-normal opacity-60">{group.tasks.length}</span>
            )}
          </h3>
          {/* Read-only here: sections are created and edited on the
              board, which is where the column controls live. */}
          {group.description && (
            <p className="mt-1 whitespace-pre-wrap text-xs leading-snug text-slate-500 dark:text-slate-400">
              {group.description}
            </p>
          )}
        </div>
      )}
      <Droppable droppableId={group.id} type="task">
        {(provided, snapshot) => (
          <div
            ref={provided.innerRef}
            {...provided.droppableProps}
            className={cn(
              "rounded-lg transition-colors",
              snapshot.isDraggingOver && "bg-blue-50/60 dark:bg-blue-500/5",
            )}
          >
            {group.tasks.map((task, index) => renderTask(task, index))}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    </div>
  );

  const renderTask = (task: Task, index?: number) => {
    const item = (dragHandleProps?: any, isDragging?: boolean) => (
      <TaskItem
        inTodayView={filter === "today"}
        task={task}
        contacts={contacts}
        lists={lists}
        sections={sections}
        labels={labels}
        areas={areas}
        goals={goals}
        subtasks={subtasksByParent.get(task.id) ?? []}
        onSubtasksChange={(next) => setSubtasks(prev => [...prev.filter(s => s.parentId !== task.id), ...next])}
        applyLocal={applyLocal}
        removeLocal={removeLocal}
        dragHandleProps={dragHandleProps}
        isDragging={isDragging}
        onSpaceChanged={(moved) => {
          // Saiu do espaço desta lista: a linha (e o detalhe aberto nela) vai
          // desaparecer. O detalhe continua numa janela por cima, como no
          // quadro, até ser fechado. No Hoje e afins a tarefa não sai da
          // vista, e a linha basta.
          if (listId && moved.listId !== listId) setMovedOut(moved);
        }}
      />
    );

    // Done tasks and the non-manual sorts are not reorderable, so they render
    // outside a Draggable entirely.
    if (index === undefined) return <div key={task.id}>{item()}</div>;

    return (
      <Draggable key={task.id} draggableId={task.id} index={index} isDragDisabled={sortBy !== "order"}>
        {(provided, snapshot) => (
          <div ref={provided.innerRef} {...provided.draggableProps} style={provided.draggableProps.style as React.CSSProperties}>
            {item(provided.dragHandleProps, snapshot.isDragging)}
          </div>
        )}
      </Draggable>
    );
  };

  if (currentList?.encrypted && !isUnlocked(currentList.id)) {
    return (
      <div className="max-w-3xl mx-auto py-6 md:py-12 px-4 md:px-6 lg:px-8">
        <EncryptedListLock list={currentList} />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto pt-2 pb-6 md:pt-4 md:pb-12 px-4 md:px-6 lg:px-8">
      {/* O título vive no conteúdo, alinhado com a lista, e não na barra de
          cima: é o que diz onde se está, e tem de estar onde está o olhar. As
          ferramentas da vista ficam ao lado dele, discretas. */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {filter === "today" ? "Hoje" : currentList?.name ?? title}
          </h1>
          {/* No Hoje a data por extenso vem por baixo, mais pequena: enquadra o
              dia sem ser um segundo título. */}
          {filter === "today" && (
            <p className="mt-0.5 text-sm text-slate-500 first-letter:uppercase dark:text-slate-400">
              {format(Date.now(), "EEEE, d 'de' MMMM", { locale: pt })}
            </p>
          )}
        </div>
        <div className="-mr-2 flex items-center gap-1">
          {!!currentList?.encrypted && (
            <Button
              variant="ghost"
              size="sm"
              className="text-slate-500 dark:text-slate-400 h-8 px-2 gap-1.5"
              onClick={() => lock(currentList.id)}
              title="Bloquear este espaço"
            >
              <LockOpen size={14} /> Bloquear
            </Button>
          )}
          <FilterButton filters={filters} onChange={setFilters} sources={filterSources} align="start" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-slate-500 dark:text-slate-400">
                <ArrowUpDown size={14} />
                <span className="text-xs">Ordenar</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {SORT_OPTIONS.map((o) => (
                <DropdownMenuItem key={o.value} onClick={() => setSortBy(o.value)} className="text-sm">
                  <div className="flex w-full items-center justify-between">
                    <span>{o.label}</span>
                    {sortBy === o.value && <CheckCircle2 size={14} className="text-blue-500" />}
                  </div>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      
      <ActiveFilters filters={filters} onChange={setFilters} sources={filterSources} className="mb-4 -mt-2" />

      {/* O resultado do dia em grande, antes das tarefas. */}
      {filter === "today" && hasLoaded && (
        <>
          {/* A contagem por área acima da barra: diz de que é feito o dia antes
              de dizer quanto dele já foi. */}
          {areaTally.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 px-1">
              {areaTally.map(({ id, count, area }) => (
                <span key={id || "sem-area"} className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span
                    className={cn("h-2 w-2 shrink-0 rounded-full", !area && "border border-dashed border-slate-300 dark:border-slate-600")}
                    style={area ? { backgroundColor: area.color } : undefined}
                  />
                  {area?.name ?? "Sem área"}
                  <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">{count}</span>
                </span>
              ))}
            </div>
          )}
          <DayProgressPanel
            progress={todayProgress}
            action={<PlanDayLink />}
          />
          {/* Fora do painel também, porque o painel não existe num dia sem nada
              planeado — e é exactamente aí que a porta para o planeamento tem
              de estar à vista. */}
          {todayProgress.planTotal === 0 && todayProgress.extraTotal === 0 && (
            <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-900">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                O dia ainda não tem plano.
              </p>
              <PlanDayLink />
            </section>
          )}
        </>
      )}

      <div className="space-y-6 mb-2">
        {/* Until the first fetch answers, saying "no pending tasks" is a claim
            we cannot make yet — it used to flash on every view change. */}
        {!hasLoaded ? (
          <div>
            {[90, 65, 80].map((width, i) => (
              <div key={i} className="flex items-center gap-3 border-b border-slate-100 py-3 pl-1 dark:border-slate-800">
                <span className="w-4 h-4 rounded-full bg-slate-100 dark:bg-slate-800 shrink-0" />
                <span className="h-3 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" style={{ width: `${width * 0.5}%` }} />
              </div>
            ))}
          </div>
        ) : filteredAndSortedTasks.pending.length === 0 && !isAdding ? (
          // Sem caixa: um estado vazio não é um objecto, é a ausência deles.
          <div className="py-10 text-center">
             <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">Sem tarefas pendentes.</p>
             <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">Crie uma nova tarefa abaixo ou mude de filtro.</p>
          </div>
        ) : (
          // Same tolerant mouse sensor as the board: a list row is a click
          // target too, so it had the same swallowed-click problem.
          <DragDropContext
            onDragEnd={handleDragEnd}
            enableDefaultSensors={false}
            sensors={[useTolerantMouseSensor, useKeyboardSensor, useTouchSensor]}
          >
            {(() => {
              // No Hoje as zonas do plano vivem dentro de uma caixa própria: é
              // o que separa, de relance, o que foi planeado do que apareceu
              // depois. Sem ela as secções ficavam ao mesmo nível do grupo
              // "Fora do plano com data de hoje" e a distinção perdia-se.
              const planGroups = groups.filter(g => g.id.startsWith("plan:"));
              const otherGroups = groups.filter(g => !g.id.startsWith("plan:"));
              const planDone = planGroups.reduce(
                (n, g) => n + g.tasks.filter(t => countsForPlan(t, subtasksByParent.get(t.id))).length,
                0,
              );
              const planTotal = planGroups.reduce((n, g) => n + g.tasks.length, 0);

              return (
                <>
                  {/* Com blocos configurados, o dia vive-se por blocos e não
                      por secção de origem — foi para isso que foram arrumadas
                      lá no planeamento. Sem blocos, fica como estava. */}
                  {planGroups.length > 0 && blocks.length > 0 && (
                    <DayBlocks
                      blocks={blocks}
                      tasks={planGroups.flatMap(g => g.tasks)}
                      subtasksByParent={subtasksByParent}
                      subtasks={displaySubtasks}
                      contacts={contacts}
                      labels={labels}
                      onReorder={(taskId, p2) => { applyLocal(taskId, p2); updateTask(taskId, p2).catch(console.error); }}
                      onReorderBlock={(blockId, order) => {
                        setBlocks(prev => prev.map(b => (b.id === blockId ? { ...b, order } : b)));
                        updateBlock(blockId, { order }).catch(console.error);
                      }}
                      onToggle={(target) => {
                        const next = target.status === "done" ? "pending" : "done";
                        const isSubtask = !displayTasks.some(t => t.id === target.id);
                        const now = Date.now();

                        if (!isSubtask) applyLocal(target.id, { status: next, completedAt: next === "done" ? now : null });
                        else setSubtasks(prev => prev.map(s2 => (
                          s2.id === target.id ? { ...s2, status: next, completedAt: next === "done" ? now : null } : s2
                        )));
                        updateTask(target.id, { status: next }).catch(console.error);

                        if (next !== "done") return;
                        const planTasks = planGroups.flatMap(g => g.tasks);
                        const parent = isSubtask
                          ? planTasks.find(t => t.id === target.parentId)
                          : planTasks.find(t => t.id === target.id);
                        if (!parent) return;

                        // A data de hoje sai da tarefa: o que ela pedia hoje
                        // ficou feito, e deixá-la com a data de hoje fazia-a
                        // aparecer amanhã como atrasada. Sai SÓ a data — o
                        // `planned`/`plannedFor` fica, senão a tarefa caía do
                        // plano de hoje no mesmo instante em que se fez o
                        // trabalho, e o bloco perdia a prova dele.
                        const day = todayStart();
                        const dateCleared = isSubtask && parent.dueDate != null && startOfDay(parent.dueDate) === day;
                        if (dateCleared) {
                          applyLocal(parent.id, { dueDate: null });
                          updateTask(parent.id, { dueDate: null }).catch(console.error);
                        }

                        const block = blocks.find(b => b.id === parent.blockId) ?? null;
                        const inBlock = planTasks.filter(t => t.blockId === parent.blockId);
                        const done = inBlock.filter(t => (
                          // Esta acabou de contar; as outras respondem por si.
                          t.id === parent.id || countsForPlan(t, subtasksByParent.get(t.id), day)
                        )).length;

                        setCelebration({
                          id: now,
                          what: target.title,
                          blockName: block?.name ?? null,
                          done,
                          total: inBlock.length,
                          dateCleared,
                        });
                      }}
                      onEdit={(task) => setEditingBlockTaskId(task.id)}
                    />
                  )}
                  {planGroups.length > 0 && blocks.length === 0 && (
                    <section className="mb-8 rounded-2xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-900/30">
                      <div className="mb-4 flex items-baseline gap-2 px-1">
                        <h2 className="ui-eyebrow text-slate-600 dark:text-slate-300">Plano de hoje</h2>
                        <span className="text-2xs font-mono text-slate-400 dark:text-slate-500">
                          {planDone}/{planTotal}
                        </span>
                      </div>
                      <div className="space-y-6">
                        {planGroups.map(group => renderGroup(group))}
                      </div>
                    </section>
                  )}
                  {otherGroups.map(group => renderGroup(group))}
                </>
              );
            })()}
          </DragDropContext>
        )}
      </div>

      {isAdding ? (
        <form
          onSubmit={handleAddTask}
          onKeyDown={(e) => {
            if (e.key === "Escape") { setIsAdding(false); resetNewTask(); }
          }}
          className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm transition-colors focus-within:border-blue-300 dark:bg-slate-900 dark:border-slate-700 dark:focus-within:border-blue-800/60"
        >
          <div className="flex items-start gap-3">
             <div className="mt-px h-[18px] w-[18px] rounded-full border-2 border-dashed border-slate-300 flex-shrink-0 dark:border-slate-600"></div>
             <div className="flex-1 min-w-0">
                <input
                  autoFocus
                  ref={titleInputRef}
                  className="w-full bg-transparent border-none outline-none text-sm font-normal placeholder-slate-400 leading-normal text-slate-900 dark:text-slate-50 dark:placeholder-slate-500"
                  placeholder="Nome da tarefa"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                />
                {/* The description only earns its place once there is a task to
                    describe; showing it upfront made the composer look like a form. */}
                {newTaskTitle.trim() && (
                  <input
                    className="w-full bg-transparent border-none outline-none text-sm placeholder-slate-400 mt-1.5 text-slate-600 dark:text-slate-300 dark:placeholder-slate-500"
                    placeholder="Descrição"
                    value={newTaskDesc}
                    onChange={(e) => setNewTaskDesc(e.target.value)}
                  />
                )}
             </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-3 ml-7">
            <DatePicker value={newTaskDue} onChange={setNewTaskDue}>
              <button type="button" className={cn(COMPOSER_CHIP, "hover:bg-slate-50 dark:hover:bg-slate-800")}>
                <CalendarIcon size={12} /> {newTaskDue ? format(newTaskDue, "dd MMM") : "Planear"}
              </button>
            </DatePicker>
            {/* Always open, never behind a chip: the reference is what links a
                task back to the email it came from, and it is worth writing at
                the moment the task is created, not after hunting for a button.
                No autoFocus — the title keeps the caret. */}
            <label className={cn(COMPOSER_CHIP, "focus-within:border-blue-300 dark:focus-within:border-blue-800/60")}>
              <Link2 size={12} className="shrink-0" />
              <input
                className="w-28 bg-transparent text-slate-700 outline-none placeholder:text-slate-400 dark:text-slate-200 dark:placeholder:text-slate-500"
                placeholder="Referência"
                aria-label="Referência da nova tarefa"
                value={newTaskReference}
                onChange={(e) => setNewTaskReference(e.target.value)}
              />
            </label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className={cn(COMPOSER_CHIP, "hover:bg-slate-50 dark:hover:bg-slate-800")}>
                  <Tag size={12} /> Etiqueta
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                {labels.length === 0 ? (
                  <div className="text-center py-4 text-xs text-slate-500 dark:text-slate-400">Sem etiquetas criadas</div>
                ) : labels.map(label => {
                  const isSelected = newTaskLabels.includes(label.id);
                  return (
                    <DropdownMenuItem
                      key={label.id}
                      onClick={(e) => {
                        e.preventDefault();
                        setNewTaskLabels(prev => isSelected ? prev.filter(id => id !== label.id) : [...prev, label.id]);
                      }}
                    >
                      <div className="flex items-center justify-between w-full">
                        <div className="flex items-center gap-2">
                          <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: label.color }} />
                          <span className="text-sm">{label.name}</span>
                        </div>
                        {isSelected && <CheckCircle2 size={14} className="text-blue-500" />}
                      </div>
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
            {newTaskLabels.map(labelId => {
              const label = labels.find(l => l.id === labelId);
              if (!label) return null;
              return (
                <span key={label.id} className="ui-chip flex items-center gap-1.5" style={{ backgroundColor: `${label.color}20`, color: label.color }}>
                  <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: label.color }} />
                  {label.name}
                </span>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 mt-3 pt-3">
            <span className="hidden sm:block text-xs text-slate-400 dark:text-slate-500">
              <kbd className="font-sans font-medium">↵</kbd> guardar · <kbd className="font-sans font-medium">esc</kbd> fechar
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <Button type="button" variant="ghost" size="sm" onClick={() => { setIsAdding(false); resetNewTask(); }}>Fechar</Button>
              <Button type="submit" variant="default" size="sm" disabled={!newTaskTitle.trim()}>Adicionar</Button>
            </div>
          </div>
        </form>
      ) : (
        <button
          onClick={() => setIsAdding(true)}
          // Uma linha como as outras, sem moldura: o "+" azul basta para dizer
          // que é aqui que se acrescenta.
          className="group flex w-full items-center gap-3 py-2.5 pl-1 text-sm text-slate-500 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
        >
          <Plus size={18} className="shrink-0 text-blue-600 dark:text-blue-400" />
          <span>Nova tarefa</span>
          <span className="ui-eyebrow font-mono ml-auto opacity-0 group-hover:opacity-100 transition-opacity">n</span>
        </button>
      )}

      {filter !== "today" && filteredAndSortedTasks.done.length > 0 && (
        <div className="mt-12">
          <button
            onClick={() => setShowDone(v => !v)}
            className="ui-eyebrow mb-4 flex items-center gap-1.5 hover:text-slate-600 dark:hover:text-slate-300"
          >
            <ChevronRight size={12} className={cn("transition-transform", showDone && "rotate-90")} />
            Concluídas
            <span className="font-normal opacity-60">{filteredAndSortedTasks.done.length}</span>
          </button>
          {showDone && (
            <div>
              {filteredAndSortedTasks.done.map(task => renderTask(task))}
            </div>
          )}
        </div>
      )}

      <DayStepToast celebration={celebration} onDismiss={() => setCelebration(null)} />

      {movedOut && (
        <TaskModal task={movedOut} contacts={contacts} isOpen onClose={() => setMovedOut(null)} />
      )}

      {editingBlockTask && (
        <TaskModal
          task={editingBlockTask}
          contacts={contacts}
          isOpen
          onClose={() => setEditingBlockTaskId(null)}
        />
      )}
    </div>
  );
};

// As três peças por baixo do nome de uma tarefa nova. Iguais entre si: antes
// "PLANEAR" e "ETIQUETA" iam em maiúsculas e a "Referência" não, e as três
// liam-se como coisas de natureza diferente.
const COMPOSER_CHIP = "flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400";

// Os botões que aparecem na linha ao passar o rato: só o ícone, sem caixa, e
// um fundo leve apenas por baixo do que está debaixo do cursor.
const ROW_ACTION = "flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200";

const TaskItem = ({ task, contacts, lists, sections, labels, areas, goals, subtasks, onSubtasksChange, applyLocal, removeLocal, dragHandleProps, isDragging, inTodayView, onSpaceChanged }: { task: Task, contacts: Contact[], lists: List[], sections: Section[], labels: Label[], areas: Area[], goals: Goal[], subtasks: Task[], onSubtasksChange: (next: Task[]) => void, applyLocal: (id: string, patch: Partial<Task>) => void, removeLocal: (id: string) => void, dragHandleProps?: any, isDragging?: boolean, inTodayView?: boolean, onSpaceChanged?: (moved: Task) => void }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const [editTitle, setEditTitle] = useState(task.title);
  const titleFocused = useRef(false);

  // O rascunho parte do título actual sempre que o painel abre, e acompanha
  // alterações vindas de fora — menos enquanto se está a escrever nele.
  useEffect(() => {
    if (isExpanded && !titleFocused.current) setEditTitle(task.title);
  }, [isExpanded, task.title]);

  // Num ecrã estreito a tira de metadados é uma LINHA própria, por isso uma
  // tira vazia deixou de ser inofensiva: passava a acrescentar o espaçamento
  // da coluna a cada tarefa que não tem nada para mostrar ali.
  const hasMeta = !!(
    task.assigneeId ||
    parseReference(task.reference) ||
    task.dueDate ||
    hasDeadline(task) ||
    hasLabels(task.labels, labels)
  );

  // Update the local list immediately, then persist to the server.
  const { getKey } = useEncryption();
  // Optimistic UI always gets the plaintext patch; only what reaches the
  // server for an encrypted list's task is encrypted first.
  const patch = async (p: Partial<Task>) => {
    applyLocal(task.id, p);
    const key = getKey(task.listId);
    return updateTask(task.id, key ? await encryptTaskFields(p, key) : p);
  };

  const [linkCopied, setLinkCopied] = useState(false);
  const copyLink = async () => {
    if (!(await copyToClipboard(taskLink(task.id)))) return;
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 1600);
  };

  const toggleStatus = async () => {
    await patch({ status: task.status === "done" ? "pending" : "done" });
  };

  const handleSaveTitle = async () => {
    titleFocused.current = false;
    const next = editTitle.trim();
    if (next && next !== task.title) {
      await patch({ title: next });
    } else {
      setEditTitle(task.title);
    }
  };

  const handleDelete = async () => {
    removeLocal(task.id);
    await deleteTask(task.id);
  };

  // Clicking away closes the panel, the same as the modal on the board.
  // The card is matched by a data attribute rather than a ref: `contains` on a
  // ref proved unreliable here, and closest() answers the same question without
  // depending on when the ref happens to be attached. Menus and the calendar
  // render in a portal outside the card, so a click inside one of those is not
  // "outside".
  useEffect(() => {
    if (!isExpanded) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !target.isConnected) return;
      if (target.closest(`[data-task-card="${task.id}"]`)) return;
      if (target.closest('[role="menu"],[role="dialog"],[data-radix-popper-content-wrapper]')) return;
      // Fechar desmonta o campo do nome antes de o browser lhe tirar o foco, e
      // sem blur o que se escreveu perdia-se.
      (document.activeElement as HTMLElement | null)?.blur?.();
      setIsExpanded(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsExpanded(false);
    };
    // Deferred by a tick so the interaction that opened the panel cannot reach
    // the listener and close it again.
    const timer = window.setTimeout(() => {
      document.addEventListener("mousedown", onMouseDown);
      document.addEventListener("keydown", onKeyDown);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isExpanded, task.id]);

  // Enquanto houver um passo por dar, a tarefa recua e o passo é que aparece.
  const waitsOnStep = !isExpanded && task.status !== "done" && hasNextStep(subtasks);
  // A primeira linha da descrição, por baixo do título: o contexto que um
  // título curto não dá.
  const descriptionLine = (task.description ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";

  return (
    <div 
      ref={cardRef}
      data-task-card={task.id}
      className={cn(
        "group relative transition-[background-color,box-shadow,border-color,margin] duration-200",
        // Fechada, a tarefa é uma linha da folha e não um cartão: um fio por
        // baixo, sem caixa nem sombra. Era a caixa à volta de cada uma que
        // fazia a lista pesar — sete tarefas ocupavam o dobro da altura, e o
        // ecrã lia-se como uma pilha de objectos em vez de uma lista. A
        // prioridade continua no círculo.
        //
        // Aberta, passa a cartão: é aí que se trabalha nela, e tem de se
        // destacar das vizinhas.
        isExpanded
          ? "my-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-md dark:border-slate-700 dark:bg-slate-900"
          : "border-b border-slate-100 dark:border-slate-800",
        !isExpanded && task.status !== "done" && "cursor-pointer",
        isDragging && "rounded-lg border-transparent bg-white shadow-lg ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700",
      )}
      onClick={() => {
        if (!isExpanded) setIsExpanded(true);
      }}
    >
      {/* A tira de metadados vive por baixo do título em todas as larguras.
          Ao lado, num iPhone, a bolinha do responsável, a referência e a data
          somavam 250px dos 326 disponíveis e deixavam ~32px para o título. */}
      <div className={cn("flex items-start gap-3", isExpanded ? "p-4" : "py-2.5 pl-1 pr-1")} {...(isExpanded ? {} : dragHandleProps)}>
        {/* `items-start` porque o título passou a poder ter várias linhas:
            centrado, o círculo descia para o meio do parágrafo. O `mt-[2px]`
            centra-o na PRIMEIRA linha (círculo de 18px numa linha de 21). */}
        <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3 min-w-0">
          {/* A coluna do círculo estica até à altura do título: é nela que a
              haste desce para o passo, seja qual for o número de linhas. */}
          <div className="flex flex-col self-stretch">
            <TaskCheckbox status={task.status} priority={task.priority} onToggle={toggleStatus} muted={waitsOnStep} steps={stepsOf(task, subtasks)} className="mt-[2px]" />
            {waitsOnStep && <StepStem />}
          </div>

          {/* Column, not row: the subtask hint sits under the title rather than
              beside it, so a long title still gets the full width. */}
          <div className="flex-1 min-w-0 flex flex-col justify-center">
            {/* O nome só se edita com o painel aberto — fechado, o título é
                texto e o clique em cima abre a tarefa, como em qualquer outro
                ponto do cartão. `break-words` e não `truncate`: um título
                cortado a meio não diz o que a tarefa é. */}
            {isExpanded ? (
              <input
                aria-label="Nome da tarefa"
                className={cn("w-full bg-transparent border-none outline-none text-sm font-normal leading-normal", task.status === "done" ? "line-through text-slate-400 dark:text-slate-500" : "text-slate-900 dark:text-slate-50")}
                value={editTitle}
                onChange={e => setEditTitle(e.target.value)}
                onFocus={() => { titleFocused.current = true; }}
                onBlur={handleSaveTitle}
                onKeyDown={e => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') {
                    setEditTitle(task.title);
                    titleFocused.current = false;
                  }
                }}
              />
            ) : (
              <div className={cn("text-sm font-normal leading-normal break-words", waitsOnStep ? "text-slate-500 dark:text-slate-400" : "text-slate-900 dark:text-slate-50", task.status === "done" && "line-through text-slate-400 dark:text-slate-500")}>
                <ExecutoBadge task={task} />
                {task.title}
              </div>
            )}
            {!isExpanded && task.status !== "done" && descriptionLine && (
              <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" title={descriptionLine}>{descriptionLine}</p>
            )}
            {/* O que se diz sobre a tarefa vem logo por baixo do título, alinhado
                com ele, como uma segunda linha da mesma frase. Na ponta direita
                ficava a 700px do título, e o olho tinha de atravessar a linha
                para juntar as duas coisas. `flex-wrap`: se não couber, passa à
                linha seguinte em vez de espremer. */}
            {!isExpanded && hasMeta && (
              // The reference is interactive and stops propagation itself; the
              // rest of the strip is inert, so this stays without a blanket
              // handler — one used to live here and swallowed clicks meant to
              // open the task.
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <AssigneeBadge person={contacts.find(c => c.id === task.assigneeId)} />
                <TaskLabels ids={task.labels} labels={labels} />
                <TaskReference reference={task.reference} />
                {task.dueDate && (
                   <span className={cn("ui-meta", dueChipClass[dueState(task.dueDate, task.status)])}>
                     <CalendarIcon size={12} /> {formatDue(task.dueDate)}
                   </span>
                )}
                <DeadlineChip task={task} />
              </div>
            )}
          </div>
        </div>
        {/* `wrap` pela mesma razão do título: o passo diz o que fazer, e cortado
            a meio não diz nada. `ml-[30px]` alinha-o com o título, e o cotovelo
            liga-o ao círculo da tarefa. */}
        {!isExpanded && (
          <SubtaskHint
            subtasks={subtasks}
            multi={task.kind === "multi"}
            priority={task.priority}
            wrap
            className="ml-[30px] max-w-xl"
            whatNow={task.status === "done" || sections.find(s => s.id === task.sectionId)?.waiting ? undefined : {
              finish: toggleStatus,
              addStep: async (title) => {
                const created = await createNextStep(task, subtasks, title, getKey(task.listId));
                onSubtasksChange([...subtasks, created]);
              },
            }}
          />
        )}
        </div>

        {/* As acções de todos os dias aparecem ao passar o rato: a linha em
            repouso fica calma, e quem vai à procura encontra. Só em ecrãs com
            rato — num telemóvel ficavam sempre à vista e a linha voltava a
            pesar; lá, abre-se a tarefa. */}
        {!isExpanded && task.status !== "done" && (
          <div
            className="hidden shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:hover)]:flex"
            onClick={(e) => e.stopPropagation()}
          >
            <DatePicker value={task.dueDate} onChange={(dueDate) => patch(classifyDue(dueDate, "execution"))} align="end">
              <button type="button" className={ROW_ACTION} aria-label="Planear" title="Planear">
                <CalendarIcon size={15} />
              </button>
            </DatePicker>
            <button type="button" className={ROW_ACTION} aria-label="Uma coisa só" title="Uma coisa só" onClick={() => openFocus(task)}>
              <Focus size={15} />
            </button>
          </div>
        )}
      </div>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
          >
            <div className="px-4 md:px-11 pb-4 pt-2 border-t border-slate-50 dark:border-slate-800" onClick={e => e.stopPropagation()}>
              <TaskDetails
                task={task}
                contacts={contacts}
                lists={lists}
                sections={sections}
                labels={labels}
                areas={areas}
                goals={goals}
                subtasks={subtasks}
                onSubtasksChange={onSubtasksChange}
                onEncrypt={async (p) => {
                  const key = getKey(task.listId);
                  return key ? encryptTaskFields(p, key) : p;
                }}
                onPatch={patch}
                onMoved={() => { setIsExpanded(false); removeLocal(task.id); }}
                onSpaceChanged={(dest) => onSpaceChanged?.({ ...task, ...dest })}
              />
              
              <div className="sticky bottom-0 -mx-4 md:-mx-11 mt-4 flex items-center justify-between border-t border-slate-100 bg-white/95 px-4 pt-4 pb-1 backdrop-blur-sm md:px-11 dark:border-slate-800 dark:bg-slate-900/95">
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={handleDelete} className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-500/10 h-8 px-2 text-xs">
                    <Trash2 size={14} className="mr-1.5" /> Eliminar
                  </Button>
                  {/* O mesmo "Copiar link" do modal: na lista a tarefa abre-se
                      aqui, na própria linha, e o modal não aparece. */}
                  <Button variant="ghost" size="sm" onClick={copyLink} className="h-8 px-2 text-xs text-slate-500 dark:text-slate-400">
                    {linkCopied
                      ? <><Check size={14} className="mr-1.5" /> Link copiado</>
                      : <><Link2 size={14} className="mr-1.5" /> Copiar link</>}
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  {task.status !== "done" && (
                    <Button variant="ghost" size="sm" onClick={() => { setIsExpanded(false); openFocus(task); }} className="h-8 text-xs">
                      <Focus size={14} className="mr-1.5" /> Uma coisa só
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setIsExpanded(false)} className="h-8 text-xs">
                    Fechar
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
