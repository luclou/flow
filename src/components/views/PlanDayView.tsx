import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronDown, ChevronRight, Clock, Plus, X, Sun, Sunrise, Calendar as CalendarIcon, Undo2 } from "lucide-react";
import { Link } from "react-router-dom";
import { DragDropContext, Droppable, Draggable, DropResult, useKeyboardSensor, useTouchSensor } from "@hello-pangea/dnd";
import { useTolerantMouseSensor } from "@/src/lib/dnd-mouse-sensor";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/src/components/ui/dropdown-menu";
import { BLOCK_FILL_CLASS, FILL_LABEL, blockLoad, formatLoad, type BlockLoad } from "@/src/lib/blocks";
import { Area, Block, Contact, Label, List, RESPONSIBILITY_RINGS, Section, Task } from "@/src/types";
import { TaskLabels, hasLabels } from "@/src/components/TaskLabels";
import { DeadlineChip, hasDeadline } from "@/src/components/DeadlineChip";
import { createTask, subscribeToTasks, subscribeToLists, subscribeToAllSections, subscribeToAreas, subscribeToBlocks, subscribeToContacts, subscribeToLabels, subscribeToSubtasks, updateTask } from "@/src/lib/api";
import { classifyDue, dayBucket, needsTriage, nextMondayStart, todayStart, tomorrowStart } from "@/src/lib/planning";
import { TriagePile, TriageDecision } from "@/src/components/TriagePile";
import { showUndo } from "@/src/components/UndoToast";
import { moveTaskToSpace } from "@/src/lib/move-space";
import { useOpenTask } from "@/src/lib/use-open-task";
import { dueChipClass, dueState, formatDue } from "@/src/lib/dates";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay } from "@/src/lib/task-crypto";
import { CARD_BORDER, priorityBorder } from "@/src/lib/task-visuals";
import { SubtaskHint, groupByParent } from "@/src/components/SubtaskHint";
import { AssigneeBadge } from "@/src/components/AssigneeBadge";
import { ActiveFilters, FilterButton } from "@/src/components/TaskFilters";
import { EMPTY_FILTERS, TaskFilters, applyFilters } from "@/src/lib/task-filters";
import { ExecutoBadge } from "@/src/components/ExecutoBadge";
import { TaskModal } from "@/src/components/TaskModal";
import { cn } from "@/src/lib/utils";

/**
 * Planear o dia.
 *
 * Substitui o modo global Planeamento/Execução e a prancha do quadro. Marcar
 * uma data dava dois resultados diferentes conforme um interruptor que se podia
 * esquecer ligado, e que se aplicava também no modal e na vista lista, onde não
 * havia nada no ecrã a avisar. Aqui `planned` vem do SÍTIO: o que se acrescenta
 * nesta página é plano, o que ganha data noutro lado é extra.
 *
 * TER DATA NÃO É ESTAR NO PLANO. A coluna da direita mostra só o que tem
 * `planned` — e não tudo o que calha ter data desse dia. Uma primeira versão
 * misturava as duas coisas e contradizia-se com o Hoje, que decide pelo
 * `planned`: a mesma tarefa aparecia dentro do plano aqui e fora dele lá. Uma
 * tarefa com data de hoje posta no quadro é uma intenção, não um compromisso,
 * por isso fica nas candidatas — com a data à vista — à espera de ser escolhida.
 *
 * Os cartões mostram o título inteiro e a próxima subtarefa por fazer, porque é
 * com ela que o compromisso do dia é assumido numa tarefa grande. Nada aqui
 * trunca títulos: se não se lê o nome todo, não se escolhe com confiança.
 */

type DayChoice = "today" | "tomorrow";
type Pane = "candidatas" | "plano";
/** Por que critério as candidatas se arrumam. */
type GroupBy = "seccao" | "responsabilidade";

interface Group {
  id: string;
  label: string;
  /** O espaço a que a secção pertence, quando o nome dela não chega. */
  hint?: string;
  tasks: Task[];
  openByDefault: boolean;
}

/** Os campos de data que este ecrã escreve, para os poder repor tal e qual. */
type DateFields = Pick<Task, "dueDate" | "planned" | "plannedFor" | "plannedAt" | "blockId">;

const noonOf = (dayStart: number): number => dayStart + 12 * 60 * 60 * 1000;

/** A primeira linha não vazia da descrição: o contexto que vai por baixo do título. */
const firstLine = (text?: string | null): string => (text ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";

/** Prioridade primeiro (1 é a mais alta), depois a ordem do quadro. */
const byPriority = (a: Task, b: Task) => (a.priority ?? 4) - (b.priority ?? 4) || a.order - b.order;

export const PlanDayView: React.FC = () => {
  const navigate = useNavigate();
  const [day, setDay] = useState<DayChoice>("today");
  const [pane, setPane] = useState<Pane>("candidatas");
  const [groupBy, setGroupBy] = useState<GroupBy>("seccao");
  // Os mesmos filtros das listas e dos quadros, mas só sobre as candidatas: o
  // plano à direita é o que já se escolheu, e escondê-lo enganava a conta.
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_FILTERS);
  const [rawTasks, setRawTasks] = useState<Task[]>([]);
  const [rawSubtasks, setRawSubtasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [openState, setOpenState] = useState<Record<string, boolean>>({});
  const [justAdded, setJustAdded] = useState<Set<string>>(() => new Set());
  // Guarda o id e não a tarefa: com o objecto congelado em estado, o modal
  // deixava de ver o que o poll de 5s traz — ou o que o próprio modal grava.
  const [editingId, setEditingId] = useState<string | null>(null);
  const { getKey } = useEncryption();

  // O que cada tarefa tinha antes de ser posta no plano nesta sessão. Sem isto,
  // tirar do plano apagava a data a uma tarefa que já vinha com data de outro
  // sítio — e "tirar" passava a destruir o que "pôr" não tinha criado.
  const beforeAdd = useRef(new Map<string, DateFields>());

  // Seis subscrições, que é muito para um Pi 2 — mas este ecrã abre-se uma vez
  // por dia e fecha-se a seguir, e sem contactos e áreas os cartões não podem
  // dizer quem é o responsável nem de que área é a tarefa.
  // O primeiro passo (a pilha do que ficou para trás) só pode decidir se
  // aparece depois de as tarefas E os espaços terem chegado: sem espaços não
  // se sabe qual é o "Um dia/Talvez" nem se decifra nada, e sem esta espera o
  // ecrã de atribuição piscava antes de a pilha aparecer.
  const tasksArrived = useRef(false);
  const listsArrived = useRef(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const unsubs = [
      subscribeToTasks(null, (t) => { tasksArrived.current = true; setRawTasks(t); }),
      subscribeToSubtasks(null, setRawSubtasks),
      subscribeToLists((l) => { listsArrived.current = true; setLists(l); }),
      subscribeToAllSections(setSections),
      subscribeToAreas(setAreas),
      subscribeToContacts(setContacts),
      subscribeToLabels(setLabels),
      subscribeToBlocks(setBlocks),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(rawTasks, lists, getKey).then((r) => {
      if (cancelled) return;
      setTasks(r);
      if (tasksArrived.current && listsArrived.current) setReady(true);
    });
    return () => { cancelled = true; };
  }, [rawTasks, lists, getKey]);

  const [subtasks, setSubtasks] = useState<Task[]>([]);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(rawSubtasks, lists, getKey).then((r) => { if (!cancelled) setSubtasks(r); });
    return () => { cancelled = true; };
  }, [rawSubtasks, lists, getKey]);

  const subtasksByParent = useMemo(() => groupByParent(subtasks), [subtasks]);
  const dayStart = day === "today" ? todayStart() : tomorrowStart();

  const patch = (id: string, p: Partial<Task>) => {
    setRawTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...p } : t)));
    updateTask(id, p).catch((err) => console.error("Falhou o planeamento", err));
  };

  const addToPlan = (task: Task, blockId: string | null = null) => {
    beforeAdd.current.set(task.id, {
      dueDate: task.dueDate ?? null,
      planned: task.planned ?? null,
      plannedFor: task.plannedFor ?? null,
      plannedAt: task.plannedAt ?? null,
      blockId: task.blockId ?? null,
    });
    // Uma tarefa que já tinha data nesse dia mantém a hora que tinha; só passa
    // a estar comprometida.
    const due = task.dueDate != null && Math.floor((task.dueDate - dayStart) / 86_400_000) === 0
      ? task.dueDate
      : noonOf(dayStart);
    patch(task.id, { ...classifyDue(due, "planning"), blockId });

    setJustAdded((prev) => new Set(prev).add(task.id));
    window.setTimeout(() => setJustAdded((prev) => {
      const next = new Set(prev);
      next.delete(task.id);
      return next;
    }), 500);
  };

  /**
   * Cria uma tarefa nova, como CANDIDATA e não dentro do plano.
   *
   * Esteve no plano numa primeira versão e estava errado: o que se lembra a
   * meio do planeamento não é necessariamente para hoje — muitas vezes é só
   * uma coisa que não podia ficar por escrever. Entra com as outras, por
   * escolher, e vai para o plano pelo mesmo caminho de todas: arrastada ou
   * pelo botão de acrescentar.
   *
   * Vai para a Entrada, que é o destino por omissão do que ainda não tem casa
   * — escolher o espaço a meio do planeamento era interromper o que se estava
   * a fazer para responder a uma pergunta que pode esperar.
   *
   * O acrescento local é feito à mão porque o poll só a traria daqui a cinco
   * segundos, e a meio de um planeamento isso é uma eternidade a olhar para um
   * sítio onde não apareceu nada. E o grupo da Entrada abre-se, senão a tarefa
   * nasce dentro de um grupo fechado e parece que não aconteceu nada.
   */
  const createCandidate = async (title: string) => {
    const created = await createTask({ title, listId: "inbox", order: Date.now() });
    setRawTasks((prev) => [
      ...prev,
      { ...(created as Task), id: created.id, title, status: "pending", priority: 4 } as Task,
    ]);
    setOpenState((prev) => ({ ...prev, inbox: true }));
  };

  // Tirar desfaz exactamente o que pôr fez. Para uma tarefa que já estava
  // planeada de antes desta sessão não há nada a repor, e limpar a data é o
  // que significa "não é para este dia".
  const removeFromPlan = (task: Task) => {
    const previous = beforeAdd.current.get(task.id);
    beforeAdd.current.delete(task.id);
    patch(task.id, previous ?? { ...classifyDue(null, "planning"), blockId: null });
  };

  const plan = useMemo(
    () => tasks.filter((t) => dayBucket(t, dayStart) === "plan"),
    [tasks, dayStart],
  );

  /**
   * A pilha do primeiro passo: o que ficou para trás (ver `needsTriage`), do
   * mais antigo para o mais recente. Enquanto tiver cartões, a atribuição aos
   * blocos não aparece — é um passo de passagem obrigatória. Vazia, nem se vê.
   */
  const somedayList = lists.find((l) => l.slug === "um-dia");
  const pile = useMemo(() => {
    const when = (t: Task) => Math.min(t.dueDate ?? Infinity, t.deadline ?? Infinity);
    return tasks.filter((t) => needsTriage(t, somedayList?.id)).sort((a, b) => when(a) - when(b) || a.order - b.order);
  }, [tasks, somedayList?.id]);
  // O total do contador ("3 de 7") conta tudo o que passou pela pilha nesta
  // visita, e não só o que lá está: senão o "de 7" ia encolhendo a cada
  // decisão e o contador nunca saía do 1.
  const seenInPile = useRef(new Set<string>());
  for (const t of pile) seenInPile.current.add(t.id);
  const pileTotal = seenInPile.current.size;
  const pilePosition = pileTotal - pile.length + 1;

  const placeOf = (task: Task) => {
    if (task.listId === "inbox") return "Entrada";
    const list = lists.find((l) => l.id === task.listId)?.name ?? "";
    const section = sections.find((s2) => s2.id === task.sectionId)?.name;
    return section ? `${list} / ${section}` : list;
  };
  const dropBlockedFor = (task: Task) => {
    const list = lists.find((l) => l.id === task.listId);
    if (!somedayList) return "Não há um espaço «Um dia/Talvez»";
    if (list?.encrypted && !getKey(list.id)) return "O espaço desta tarefa está trancado: abre-o para a poderes largar";
    return undefined;
  };

  /**
   * Uma decisão sobre o cartão da pilha. Todas se desfazem pelo aviso do
   * fundo: largar, sobretudo, não pode parecer arriscado — não apaga nada e
   * volta atrás com um clique.
   */
  const decide = async (task: Task, d: TriageDecision) => {
    const before = {
      dueDate: task.dueDate ?? null,
      planned: task.planned ?? null,
      plannedFor: task.plannedFor ?? null,
      plannedAt: task.plannedAt ?? null,
      blockId: task.blockId ?? null,
    };
    const name = task.title.length > 40 ? `${task.title.slice(0, 40)}…` : task.title;

    if (d.kind === "today" || d.kind === "later") {
      const target =
        d.kind === "today" ? noonOf(todayStart())
          : d.when === "tomorrow" ? noonOf(tomorrowStart())
          : d.when === "monday" ? noonOf(nextMondayStart())
          : null;
      // "planning" e não "execution": isto é planear, e é o que faz uma
      // tarefa posta em "hoje" entrar no plano — sem bloco, à espera da
      // atribuição que vem a seguir.
      patch(task.id, { ...classifyDue(target, "planning"), blockId: null });
      const label = d.kind === "today" ? "hoje"
        : d.when === "tomorrow" ? "amanhã"
        : d.when === "monday" ? "a próxima segunda"
        : "sem data";
      showUndo({ message: `«${name}» — ${label}`, undo: () => patch(task.id, before) });
      return;
    }

    if (d.kind === "done") {
      patch(task.id, { status: "done" });
      showUndo({ message: `«${name}» dada por feita`, undo: () => patch(task.id, { status: task.status }) });
      return;
    }

    // Largar: para o "Um dia/Talvez", sem data — lá não há datas a perseguir.
    // A mudança de espaço vai pelo caminho que re-cifra o texto e leva as
    // subtarefas e os comentários (ver move-space.ts); por isso o estado local
    // muda já e o servidor vem a seguir, e não o contrário.
    if (!somedayList || dropBlockedFor(task)) return;
    const from = { listId: task.listId, sectionId: task.sectionId };
    const fromList = lists.find((l) => l.id === from.listId);
    const cleared = { ...classifyDue(null, "planning"), blockId: null };
    setRawTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, ...cleared, listId: somedayList.id, sectionId: null } : t)));
    try {
      await moveTaskToSpace(task.id, from.listId, { listId: somedayList.id, sectionId: null }, { from: getKey(from.listId), toEncrypted: false });
      await updateTask(task.id, cleared);
    } catch (err) {
      console.error("Falhou largar a tarefa", err);
      setRawTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, ...before, ...from } : t)));
      return;
    }
    showUndo({
      message: `«${name}» foi para Um dia/Talvez`,
      undo: async () => {
        setRawTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, ...before, ...from } : t)));
        await moveTaskToSpace(task.id, somedayList.id, from, { to: getKey(from.listId), toEncrypted: !!fromList?.encrypted });
        await updateTask(task.id, before);
      },
    });
  };

  /**
   * Candidatas por secção, para todos os espaços — e não só para o Principal.
   * Houve um grupo "Por terminar" à cabeça, com o que estava atrasado; saiu
   * porque partia a arrumação: a mesma secção aparecia em dois sítios conforme
   * a data de cada tarefa. Uma tarefa atrasada continua bem visível pela
   * etiqueta vermelha da data, no sítio onde ela vive.
   */
  const groups = useMemo<Group[]>(() => {
    const inPlan = new Set(plan.map((t) => t.id));
    const open = applyFilters(tasks.filter((t) => t.status !== "done" && !inPlan.has(t.id)), filters);

    // Pelo grau de responsabilidade: os anéis da roda, do centro para fora, e
    // no fim o que ainda não foi classificado. A ordem dos anéis é a da roda e
    // não a alfabética — "Executo" vem primeiro porque é o trabalho que é mesmo
    // meu, e é por aí que se começa a olhar para o dia.
    if (groupBy === "responsabilidade") {
      const out: Group[] = [];
      for (const ring of RESPONSIBILITY_RINGS) {
        const inRing = open.filter((t) => t.responsibility === ring.value);
        if (inRing.length > 0) {
          out.push({ id: `ring:${ring.value}`, label: ring.name, tasks: inRing.sort(byPriority), openByDefault: true });
        }
      }
      const unclassified = open.filter((t) => t.responsibility == null);
      if (unclassified.length > 0) {
        out.push({ id: "ring:none", label: "Por definir", hint: "sem grau de responsabilidade", tasks: unclassified.sort(byPriority), openByDefault: false });
      }
      return out;
    }

    const out: Group[] = [];
    const ordered = [
      ...lists.filter((l) => l.slug === "principal"),
      ...lists.filter((l) => l.slug === "backlog"),
      ...lists.filter((l) => !l.slug && l.id !== "inbox"),
      // Por último e fechado: o que lá está não é para agora, mas um dia pode
      // ser — escondê-lo de vez obrigava a ir buscá-lo antes de o planear.
      ...lists.filter((l) => l.slug === "um-dia"),
    ];

    for (const list of ordered) {
      const isPrincipal = list.slug === "principal";
      const cols = sections.filter((s2) => s2.listId === list.id).sort((a, b) => a.order - b.order);
      for (const col of cols) {
        const inCol = open.filter((t) => t.listId === list.id && t.sectionId === col.id);
        if (inCol.length > 0) {
          out.push({ id: `sec:${col.id}`, label: col.name, hint: list.name, tasks: inCol.sort(byPriority), openByDefault: isPrincipal });
        }
      }
      const loose = open.filter((t) => t.listId === list.id && !cols.some((c) => c.id === t.sectionId));
      if (loose.length > 0) {
        out.push({ id: `list:${list.id}`, label: list.name, hint: cols.length > 0 ? "sem secção" : undefined, tasks: loose.sort(byPriority), openByDefault: isPrincipal });
      }
    }

    const inbox = open.filter((t) => t.listId === "inbox");
    if (inbox.length > 0) out.push({ id: "inbox", label: "Entrada", tasks: inbox.sort(byPriority), openByDefault: false });

    return out;
  }, [tasks, lists, sections, plan, groupBy, filters]);

  /**
   * O plano arrumado pelos blocos da agenda. Os blocos existem todos, mesmo
   * vazios — são zonas onde se larga, e uma zona que só aparece depois de ter
   * conteúdo não serve para lá pôr o primeiro.
   */
  const planByBlock = useMemo(() => {
    const out = blocks.map((block) => ({
      block,
      tasks: plan.filter((t) => t.blockId === block.id).sort(byPriority),
    }));
    const loose = plan.filter((t) => !t.blockId || !blocks.some((b) => b.id === t.blockId));
    return { blocks: out, loose: loose.sort(byPriority) };
  }, [plan, blocks]);

  const tasksByBlock = useMemo(
    () => new Map(planByBlock.blocks.map(({ block, tasks: inBlock }) => [block.id, inBlock])),
    [planByBlock],
  );

  /** Quantas do plano em cada área da roda. Sem área conta como um grupo. */
  const areaTally = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of plan) counts.set(task.areaId ?? "", (counts.get(task.areaId ?? "") ?? 0) + 1);
    return [...counts.entries()]
      .map(([id, count]) => ({ id, count, area: areas.find((a) => a.id === id) }))
      .sort((a, b) => b.count - a.count || (a.area?.name ?? "").localeCompare(b.area?.name ?? ""));
  }, [plan, areas]);

  /**
   * Arrastar. Os ids das zonas dizem o que cada uma é: `block:<id>` é um bloco,
   * `block:none` a zona sem bloco, `cand:<id>` um grupo de candidatas. Largar
   * numa candidata tira do plano, que é o gesto inverso e sai de graça.
   */
  const handleDragEnd = (result: DropResult) => {
    const { destination, draggableId } = result;
    if (!destination) return;
    const task = tasks.find((t) => t.id === draggableId);
    if (!task) return;

    if (destination.droppableId.startsWith("block:")) {
      const id = destination.droppableId.slice("block:".length);
      const blockId = id === "none" ? null : id;
      // Já no plano: é só mudar de bloco, sem mexer na data nem reiniciar a
      // memória do "tirar do plano".
      if (dayBucket(task, dayStart) === "plan") patch(task.id, { blockId });
      else addToPlan(task, blockId);
      return;
    }

    if (destination.droppableId.startsWith("cand:") && dayBucket(task, dayStart) === "plan") {
      removeFromPlan(task);
    }
  };

  const isOpen = (g: Group) => openState[g.id] ?? g.openByDefault;
  const toggleGroup = (g: Group) => setOpenState((prev) => ({ ...prev, [g.id]: !isOpen(g) }));

  const pending = plan.filter((t) => t.status !== "done");
  const areaOf = (task: Task) => areas.find((a) => a.id === task.areaId);
  const assigneeOf = (task: Task) => contacts.find((c) => c.id === task.assigneeId);
  // `useOpenTask` e não um `find` directo: mudar a tarefa de espaço tira-a de
  // `tasks` e o modal fechava-se sozinho a meio da edição.
  const editingTask = useOpenTask(tasks, editingId);

  return (
    <div className="flex h-full flex-col bg-slate-50/60 dark:bg-slate-950">
      <header className="shrink-0 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex w-full max-w-[86rem] flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-8">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">Planear o dia</h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Escolhe o que vais mesmo fazer. O resto fica onde está.
            </p>
          </div>

          <div className="flex items-center gap-2 md:gap-3">
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              {([["today", "Hoje", Sun], ["tomorrow", "Amanhã", Sunrise]] as const).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setDay(value)}
                  aria-pressed={day === value}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors md:px-3",
                    day === value
                      ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-50"
                      : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200",
                  )}
                >
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => navigate("/today")}
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 md:px-4 dark:bg-slate-50 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <Check size={14} /> <span className="hidden sm:inline">Concluir planeamento</span><span className="sm:hidden">Concluir</span>
            </button>
          </div>
        </div>

        {/* Em telemóvel as duas colunas não cabem lado a lado, e empilhá-las
            punha o plano a centenas de píxeis de scroll das candidatas — longe
            demais para se ver o que se está a construir. */}
        <div className={cn("mx-auto flex w-full max-w-[86rem] gap-1 px-4 pb-2 md:hidden", ready && pile.length > 0 && "hidden")}>
          {([["candidatas", "Candidatas"], ["plano", `O plano · ${pending.length}`]] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setPane(value)}
              aria-pressed={pane === value}
              className={cn(
                "flex-1 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                pane === value
                  ? "bg-slate-900 text-white dark:bg-slate-50 dark:text-slate-900"
                  : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-quiet">
        {/* Primeiro a pilha do que ficou para trás; só com ela vazia é que
            aparece a atribuição aos blocos. Antes de tudo ter chegado não se
            mostra nada — nem uma coisa nem a outra. */}
        {!ready ? null : pile.length > 0 ? (
          <TriagePile
            task={pile[0]}
            position={pilePosition}
            total={pileTotal}
            subtasks={subtasksByParent.get(pile[0].id) ?? []}
            place={placeOf(pile[0])}
            labels={labels}
            dropBlocked={dropBlockedFor(pile[0])}
            onDecide={(d) => decide(pile[0], d)}
            onOpen={() => setEditingId(pile[0].id)}
          />
        ) : (
        /* Sensor próprio: 12px de tolerância em vez dos 5px da biblioteca, ou
            um clique com a mão menos firme vira arrasto — ver dnd-mouse-sensor. */
        <DragDropContext
          onDragEnd={handleDragEnd}
          enableDefaultSensors={false}
          sensors={[useTolerantMouseSensor, useKeyboardSensor, useTouchSensor]}
        >
        <div className="mx-auto flex w-full max-w-[86rem] flex-col gap-6 p-4 md:flex-row md:gap-8 md:p-8">
          <section className={cn("min-w-0 flex-1", pane === "plano" && "hidden md:block")} aria-label="Candidatas">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="ui-column-title">Candidatas</span>
              <div className="flex items-center gap-2">
              <FilterButton filters={filters} onChange={setFilters} sources={{ areas, contacts, labels }} />
              {/* Dois critérios para olhar para a mesma lista: por secção, que
                  é onde o trabalho vive, ou pelo grau de responsabilidade, que
                  é quanto dele é mesmo meu. A ordem dentro de cada grupo é
                  sempre por prioridade. */}
              <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                {([["seccao", "Secção"], ["responsabilidade", "Responsabilidade"]] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setGroupBy(value)}
                    aria-pressed={groupBy === value}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-2xs font-semibold transition-colors",
                      groupBy === value
                        ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-50"
                        : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              </div>
            </div>
            <ActiveFilters filters={filters} onChange={setFilters} sources={{ areas, contacts, labels }} className="mb-3" />

            {/* Fora de qualquer zona de largar, e do lado das candidatas: o
                que se escreve aqui é uma tarefa como as outras, por escolher.
                Acima dos grupos para estar sempre à mão — a lista é comprida e
                no fundo dela obrigava a percorrê-la para escrever duas
                palavras. */}
            <div className="mb-3">
              <NewCandidate onCreate={createCandidate} />
            </div>

            {groups.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Não há mais nada por fazer. Está tudo no plano.
              </p>
            ) : (
              <div className="space-y-3">
                {groups.map((group) => {
                  const open = isOpen(group);
                  return (
                    <div key={group.id}>
                      <button
                        type="button"
                        onClick={() => toggleGroup(group)}
                        aria-expanded={open}
                        className="mb-2 flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/50"
                      >
                        {open ? <ChevronDown size={14} className="shrink-0 text-slate-400" /> : <ChevronRight size={14} className="shrink-0 text-slate-400" />}
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{group.label}</span>
                        {group.hint && <span className="truncate text-xs text-slate-400 dark:text-slate-500">{group.hint}</span>}
                        <span className="ml-auto shrink-0 rounded-full bg-slate-200/70 px-2 py-0.5 text-2xs font-semibold tabular-nums text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          {group.tasks.length}
                        </span>
                      </button>
                      {open && (
                        <Droppable droppableId={`cand:${group.id}`} type="task" direction="vertical">
                          {(dropProvided) => (
                        <div ref={dropProvided.innerRef} {...dropProvided.droppableProps} className="grid grid-cols-1 gap-2 xl:grid-cols-2">
                          {group.tasks.map((task, index) => {
                            const area = areaOf(task);
                            const assignee = assigneeOf(task);
                            const subs = subtasksByParent.get(task.id) ?? [];
                            return (
                              // Um <button> não pode conter outro, e aqui há
                              // três acções — arrastar, acrescentar e editar.
                              // Daí o cartão ser uma caixa com botões irmãos.
                              <Draggable key={task.id} draggableId={task.id} index={index}>
                                {(dragProvided, dragSnapshot) => (
                              <div
                                ref={dragProvided.innerRef}
                                {...dragProvided.draggableProps}
                                {...dragProvided.dragHandleProps}
                                style={dragProvided.draggableProps.style as React.CSSProperties}
                                className={cn(
                                  "group relative flex items-start rounded-xl border bg-white shadow-sm transition-shadow",
                                  "hover:shadow-md dark:bg-slate-900",
                                  CARD_BORDER,
                                  dragSnapshot.isDragging && "rotate-1 shadow-xl",
                                )}
                              >
                                {/* Um div e não um <button>: o
                                    @hello-pangea/dnd recusa-se a iniciar um
                                    arrasto quando o mousedown cai dentro de um
                                    elemento interactivo, e com a face do cartão
                                    a ser botão o arrasto só pegava nas frestas
                                    entre os controlos. Agora a face é a alça, e
                                    o clique — que o limiar de 12px distingue do
                                    arrasto — abre a tarefa. */}
                                <div
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => setEditingId(task.id)}
                                  onKeyDown={(e) => { if (e.key === "Enter") setEditingId(task.id); }}
                                  title="Abrir a tarefa"
                                  className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 p-3 pr-1 text-left"
                                >
                                  <span className="min-w-0 flex-1">
                                    <span className="block min-w-0 break-words text-sm text-slate-800 dark:text-slate-200"><ExecutoBadge task={task} />{task.title}</span>
                                    {/* A primeira linha da descrição, como nos quadros. */}
                                    {firstLine(task.description) && (
                                      <span className="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400" title={firstLine(task.description)}>
                                        {firstLine(task.description)}
                                      </span>
                                    )}
                                    <SubtaskHint subtasks={subs} wrap quiet className="mt-1" />
                                    {/* Tudo o que é sobre a tarefa numa linha só, com o
                                        responsável a fechá-la à direita — o mesmo
                                        arranjo dos cartões dos quadros. */}
                                    {(task.dueDate || hasDeadline(task) || area || assignee || hasLabels(task.labels, labels)) && (
                                      <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                                        {task.dueDate && (
                                          <span className={cn("ui-meta", dueChipClass[dueState(task.dueDate, task.status)])}>
                                            <CalendarIcon size={12} /> {formatDue(task.dueDate)}
                                          </span>
                                        )}
                                        <DeadlineChip task={task} />
                                        {area && (
                                          <span className="ui-meta min-w-0 text-slate-500 dark:text-slate-400">
                                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: area.color }} />
                                            <span className="truncate">{area.name}</span>
                                          </span>
                                        )}
                                        <TaskLabels ids={task.labels} labels={labels} />
                                        <AssigneeBadge person={assignee} className="ml-auto" />
                                      </span>
                                    )}
                                  </span>
                                </div>

                                <div className="flex shrink-0 flex-col items-center gap-1 p-2">
                                  {/* Arrastar é o gesto principal no
                                      computador. Este menu é o caminho para
                                      telemóvel — onde as duas metades vivem em
                                      separadores e não há como arrastar entre
                                      elas — e para teclado. */}
                                  <AddButton task={task} blocks={blocks} tasksByBlock={tasksByBlock} onAdd={addToPlan} />
                                </div>
                              </div>
                                )}
                              </Draggable>
                            );
                          })}
                          {dropProvided.placeholder}
                        </div>
                          )}
                        </Droppable>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className={cn("min-w-0 md:w-[27rem] md:shrink-0", pane === "candidatas" && "hidden md:block")} aria-label="O plano">
            <div className="md:sticky md:top-0">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-end justify-between">
                  <span className="ui-column-title">O plano · {day === "today" ? "hoje" : "amanhã"}</span>
                  <span className="text-3xl font-semibold leading-none tabular-nums text-slate-900 dark:text-slate-50">
                    {pending.length}
                  </span>
                </div>

                <div className="mt-3 flex h-1.5 items-stretch gap-1 overflow-hidden rounded-full">
                  {pending.length === 0 ? (
                    <span className="flex-1 rounded-full bg-slate-100 dark:bg-slate-800" />
                  ) : (
                    Array.from({ length: pending.length }, (_, i) => (
                      <span key={i} className="min-w-[3px] flex-1 rounded-full bg-slate-900 dark:bg-slate-100" />
                    ))
                  )}
                </div>

                {/* Quanto de cada área é que o dia leva. É a leitura que a roda
                    da responsabilidade dá ao mês, aplicada ao dia que se está a
                    montar — sem juízo nenhum sobre o equilíbrio, só a conta. */}
                {areaTally.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                    {areaTally.map(({ id, count, area }) => (
                      <span key={id || "sem-area"} className="flex items-center gap-1.5 text-2xs text-slate-500 dark:text-slate-400">
                        <span
                          className={cn("h-2 w-2 shrink-0 rounded-full", !area && "border border-dashed border-slate-300 dark:border-slate-600")}
                          style={area ? { backgroundColor: area.color } : undefined}
                        />
                        {/* Sem truncate: o contador só serve se se souber de que área é. */}
                        <span>{area?.name ?? "Sem área"}</span>
                        <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">{count}</span>
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-4 space-y-2.5">
                  {blocks.length === 0 && (
                    <Link
                      to="/blocos"
                      className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 px-3 py-4 text-sm text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-700 dark:border-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      <Clock size={15} className="shrink-0" />
                      Ainda não tens blocos. Cria-os para arrumar o dia por pedaços de tempo.
                    </Link>
                  )}

                  {planByBlock.blocks.map(({ block, tasks: inBlock }) => (
                    <BlockZone
                      key={block.id}
                      droppableId={`block:${block.id}`}
                      title={block.name}
                      load={blockLoad(block, inBlock)}
                      tasks={inBlock}
                      subtasksByParent={subtasksByParent}
                      justAdded={justAdded}
                      onRemove={removeFromPlan}
                      onOpen={(t) => setEditingId(t.id)}
                    />
                  ))}

                  {/* A zona sem bloco existe sempre que há blocos: é onde uma
                      tarefa espera enquanto ainda não se sabe em que pedaço do
                      dia cabe. Sem ela, acrescentar ao plano obrigava a decidir
                      duas coisas ao mesmo tempo. */}
                  {(blocks.length > 0 || planByBlock.loose.length > 0) && (
                    <BlockZone
                      droppableId="block:none"
                      title="Sem bloco"
                      load={null}
                      tasks={planByBlock.loose}
                      subtasksByParent={subtasksByParent}
                      justAdded={justAdded}
                      onRemove={removeFromPlan}
                      onOpen={(t) => setEditingId(t.id)}
                    />
                  )}

                </div>
              </div>

              {plan.length > 0 && (
                <p className="mt-3 flex items-start gap-1.5 px-1 text-xs text-slate-400 dark:text-slate-500">
                  <Undo2 size={12} className="mt-0.5 shrink-0" />
                  Tirar do plano devolve a tarefa ao estado em que estava.
                </p>
              )}
            </div>
          </section>
        </div>
        </DragDropContext>
        )}
      </div>

      {editingTask && (
        <TaskModal task={editingTask} contacts={contacts} isOpen onClose={() => setEditingId(null)} />
      )}
    </div>
  );
};

/**
 * Um bloco como zona onde se larga trabalho.
 *
 * A barra é o que diz o estado, e as palavras vêm a seguir para quem não a lê:
 * a cor sozinha nunca carrega a informação. O excesso não é vermelho — um dia
 * com trabalho a mais é uma informação, não uma falha, e é a mesma regra que
 * rege a barra do plano do dia.
 */
const BlockZone: React.FC<{
  droppableId: string;
  title: string;
  /** Nulo na zona sem bloco, que não tem capacidade nenhuma para medir. */
  load: BlockLoad | null;
  tasks: Task[];
  subtasksByParent: Map<string, Task[]>;
  justAdded: Set<string>;
  onRemove: (task: Task) => void;
  onOpen: (task: Task) => void;
}> = ({ droppableId, title, load, tasks, subtasksByParent, justAdded, onRemove, onOpen }) => {
  const tone = load ? BLOCK_FILL_CLASS[load.fill] : BLOCK_FILL_CLASS.vazio;

  return (
    <Droppable droppableId={droppableId} type="task">
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.droppableProps}
          className={cn(
            "rounded-xl border p-3 transition-colors",
            tone.ring,
            snapshot.isDraggingOver
              ? "border-blue-400 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30"
              : "bg-slate-50/50 dark:bg-slate-800/30",
          )}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{title}</span>
            <span className={cn("shrink-0 text-2xs tabular-nums", tone.text)}>
              {load ? formatLoad(load) : `${tasks.length} ${tasks.length === 1 ? "tarefa" : "tarefas"}`}
            </span>
          </div>

          {load && (
            <div className="mt-2 flex items-center gap-1.5">
              <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700">
                <span className={cn("h-full rounded-full transition-all duration-300", tone.bar)} style={{ width: `${load.ratio * 100}%` }} />
              </div>
              {/* O excesso sai para fora da barra em vez de a repintar: a barra
                  cheia continua a valer o tempo do bloco, e o que transborda
                  lê-se como o que é — trabalho que não lá cabe. */}
              {load.overMinutes > 0 && (
                <span className={cn("h-1.5 w-6 shrink-0 rounded-full", BLOCK_FILL_CLASS.excesso.bar)} />
              )}
              <span className={cn("shrink-0 text-2xs", tone.text)}>{FILL_LABEL[load.fill]}</span>
            </div>
          )}

          <ul className="mt-2.5 space-y-1.5 empty:mt-0">
            {tasks.map((task, index) => (
              <Draggable key={task.id} draggableId={task.id} index={index}>
                {(dragProvided, dragSnapshot) => (
                  <li
                    ref={dragProvided.innerRef}
                    {...dragProvided.draggableProps}
                    {...dragProvided.dragHandleProps}
                    style={dragProvided.draggableProps.style as React.CSSProperties}
                    className={cn(
                      "group flex items-start gap-2.5 rounded-lg border border-slate-100 bg-white px-2.5 py-2 transition-shadow dark:border-slate-800 dark:bg-slate-900",
                      task.status === "done" && "opacity-60",
                      justAdded.has(task.id) && "animate-plan-land",
                      dragSnapshot.isDragging && "rotate-1 shadow-lg",
                    )}
                  >
                    <span className={cn("mt-1 h-3 w-3 shrink-0 rounded-full border-2", priorityBorder(task.priority))} />
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpen(task)}
                      onKeyDown={(e) => { if (e.key === "Enter") onOpen(task); }}
                      title="Abrir a tarefa"
                      className="min-w-0 flex-1 cursor-pointer"
                    >
                      <span className={cn("block break-words text-sm text-slate-800 dark:text-slate-200", task.status === "done" && "line-through")}>
                        <ExecutoBadge task={task} />
                        {task.title}
                      </span>
                      <SubtaskHint subtasks={subtasksByParent.get(task.id) ?? []} wrap quiet className="mt-0.5" />
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemove(task)}
                      title="Tirar do plano"
                      aria-label={`Tirar "${task.title}" do plano`}
                      className="mt-0.5 shrink-0 rounded p-1 text-slate-300 transition-colors hover:text-red-600 md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100 dark:text-slate-600 dark:hover:text-red-400"
                    >
                      <X size={14} />
                    </button>
                  </li>
                )}
              </Draggable>
            ))}
            {provided.placeholder}
          </ul>

          {tasks.length === 0 && !snapshot.isDraggingOver && (
            <p className="mt-2 text-2xs text-slate-400 dark:text-slate-500">Larga aqui uma tarefa.</p>
          )}
        </div>
      )}
    </Droppable>
  );
};

/**
 * O "+" do cartão. Com blocos configurados abre a lista deles; sem blocos
 * acrescenta ao plano e pronto, porque não há escolha nenhuma a oferecer.
 */
/**
 * "Nova tarefa" no topo das candidatas.
 *
 * Segue a regra que o resto da app passou a ter: Enter cria e deixa o campo
 * aberto, para se escreverem várias de enfiada; sair do campo cria também, em
 * vez de deitar o texto fora; e Escape é a forma de desistir.
 */
const NewCandidate: React.FC<{ onCreate: (title: string) => Promise<void> }> = ({ onCreate }) => {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const busy = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async (keepOpen: boolean) => {
    const value = title.trim();
    // Guarda em ref e não em estado: `setTitle("")` só se vê no render
    // seguinte, e o Enter seguido de blur entrava aqui duas vezes com o
    // mesmo texto.
    if (!value || busy.current) return;
    busy.current = true;
    setTitle("");
    try {
      await onCreate(value);
      if (keepOpen) inputRef.current?.focus();
      else setOpen(false);
    } catch (err) {
      console.error(err);
      setTitle(value); // o texto volta em vez de se perder
    } finally {
      busy.current = false;
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => { setOpen(true); window.setTimeout(() => inputRef.current?.focus(), 0); }}
        className="flex w-full items-center gap-2 rounded-xl border border-dashed border-slate-200 px-3 py-2.5 text-sm text-slate-400 transition-colors hover:border-slate-300 hover:text-slate-600 dark:border-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
      >
        <Plus size={14} className="shrink-0" /> Nova tarefa
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); submit(true); }}
      className="flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 dark:border-slate-600"
    >
      <Plus size={14} className="shrink-0 text-slate-400 dark:text-slate-500" />
      <input
        ref={inputRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => { if (title.trim()) submit(false); else setOpen(false); }}
        onKeyDown={(e) => { if (e.key === "Escape") { setTitle(""); setOpen(false); } }}
        placeholder="O que é preciso fazer?"
        aria-label="Nova tarefa"
        className="min-w-0 flex-1 bg-transparent py-0.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-50 dark:placeholder:text-slate-500"
      />
    </form>
  );
};

const AddButton: React.FC<{
  task: Task;
  blocks: Block[];
  /** As tarefas já arrumadas em cada bloco, para o menu dizer quanto lá cabe. */
  tasksByBlock: Map<string, Task[]>;
  onAdd: (task: Task, blockId: string | null) => void;
}> = ({ task, blocks, tasksByBlock, onAdd }) => {
  const trigger = (
    <button
      type="button"
      aria-label={`Acrescentar "${task.title}" ao plano`}
      title={blocks.length > 0 ? "Acrescentar a um bloco" : "Acrescentar ao plano"}
      className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-400 transition-colors group-hover:bg-blue-600 group-hover:text-white dark:bg-slate-800 dark:text-slate-500 dark:group-hover:bg-blue-500"
    >
      <Plus size={15} />
    </button>
  );

  if (blocks.length === 0) {
    return React.cloneElement(trigger, { onClick: () => onAdd(task, null) });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {blocks.map((block) => {
          const load = blockLoad(block, tasksByBlock.get(block.id) ?? []);
          return (
            <DropdownMenuItem key={block.id} onClick={() => onAdd(task, block.id)}>
              <div className="flex w-full items-center justify-between gap-3">
                <span className="truncate">{block.name}</span>
                <span className={cn("shrink-0 text-2xs tabular-nums", BLOCK_FILL_CLASS[load.fill].text)}>
                  {load.count}/{load.capacity || "—"}
                </span>
              </div>
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuItem onClick={() => onAdd(task, null)}>
          <span className="text-slate-500 dark:text-slate-400">Sem bloco</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
