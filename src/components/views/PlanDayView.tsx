import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronDown, ChevronRight, Plus, X, Sun, Sunrise, Calendar as CalendarIcon, Undo2 } from "lucide-react";
import { Area, List, Section, Task } from "@/src/types";
import { subscribeToTasks, subscribeToLists, subscribeToAllSections, subscribeToAreas, subscribeToSubtasks, updateTask } from "@/src/lib/api";
import { classifyDue, dayBucket, todayStart, tomorrowStart } from "@/src/lib/planning";
import { dueChipClass, dueState, formatDue } from "@/src/lib/dates";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay } from "@/src/lib/task-crypto";
import { priorityBorder } from "@/src/lib/task-visuals";
import { groupByParent } from "@/src/components/SubtaskHint";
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
 */

type DayChoice = "today" | "tomorrow";
type Pane = "candidatas" | "plano";

interface Group {
  id: string;
  label: string;
  hint?: string;
  tasks: Task[];
  openByDefault: boolean;
}

/** Os campos de data que este ecrã escreve, para os poder repor tal e qual. */
type DateFields = Pick<Task, "dueDate" | "planned" | "plannedFor" | "plannedAt">;

const noonOf = (dayStart: number): number => dayStart + 12 * 60 * 60 * 1000;

export const PlanDayView: React.FC = () => {
  const navigate = useNavigate();
  const [day, setDay] = useState<DayChoice>("today");
  const [pane, setPane] = useState<Pane>("candidatas");
  const [rawTasks, setRawTasks] = useState<Task[]>([]);
  const [subtasks, setSubtasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [openState, setOpenState] = useState<Record<string, boolean>>({});
  const [justAdded, setJustAdded] = useState<Set<string>>(() => new Set());
  const { getKey } = useEncryption();

  // O que cada tarefa tinha antes de ser posta no plano nesta sessão. Sem isto,
  // tirar do plano apagava a data a uma tarefa que já vinha com data de outro
  // sítio — e "tirar" passava a destruir o que "pôr" não tinha criado.
  const beforeAdd = useRef(new Map<string, DateFields>());

  useEffect(() => {
    const unsubTasks = subscribeToTasks(null, setRawTasks);
    const unsubSubtasks = subscribeToSubtasks(null, setSubtasks);
    const unsubLists = subscribeToLists(setLists);
    const unsubSections = subscribeToAllSections(setSections);
    const unsubAreas = subscribeToAreas(setAreas);
    return () => { unsubTasks(); unsubSubtasks(); unsubLists(); unsubSections(); unsubAreas(); };
  }, []);

  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(rawTasks, lists, getKey).then((r) => { if (!cancelled) setTasks(r); });
    return () => { cancelled = true; };
  }, [rawTasks, lists, getKey]);

  const subtasksByParent = useMemo(() => groupByParent(subtasks), [subtasks]);
  const dayStart = day === "today" ? todayStart() : tomorrowStart();

  const patch = (id: string, p: Partial<Task>) => {
    setRawTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...p } : t)));
    updateTask(id, p).catch((err) => console.error("Falhou o planeamento", err));
  };

  const addToPlan = (task: Task) => {
    beforeAdd.current.set(task.id, {
      dueDate: task.dueDate ?? null,
      planned: task.planned ?? null,
      plannedFor: task.plannedFor ?? null,
      plannedAt: task.plannedAt ?? null,
    });
    // Uma tarefa que já tinha data nesse dia mantém a hora que tinha; só passa
    // a estar comprometida.
    const due = task.dueDate != null && Math.floor((task.dueDate - dayStart) / 86_400_000) === 0
      ? task.dueDate
      : noonOf(dayStart);
    patch(task.id, classifyDue(due, "planning"));

    setJustAdded((prev) => new Set(prev).add(task.id));
    window.setTimeout(() => setJustAdded((prev) => {
      const next = new Set(prev);
      next.delete(task.id);
      return next;
    }), 500);
  };

  // Tirar desfaz exactamente o que pôr fez. Para uma tarefa que já estava
  // planeada de antes desta sessão não há nada a repor, e limpar a data é o
  // que significa "não é para este dia".
  const removeFromPlan = (task: Task) => {
    const previous = beforeAdd.current.get(task.id);
    beforeAdd.current.delete(task.id);
    patch(task.id, previous ?? classifyDue(null, "planning"));
  };

  const plan = useMemo(
    () => tasks
      .filter((t) => dayBucket(t, dayStart) === "plan")
      .sort((a, b) => (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0) || a.order - b.order),
    [tasks, dayStart],
  );

  const groups = useMemo<Group[]>(() => {
    const inPlan = new Set(plan.map((t) => t.id));
    const open = tasks.filter((t) => t.status !== "done" && !inPlan.has(t.id));

    const late = open.filter((t) => t.dueDate != null && t.dueDate < dayStart);
    const lateIds = new Set(late.map((t) => t.id));
    const rest = open.filter((t) => !lateIds.has(t.id));

    const out: Group[] = [];
    if (late.length > 0) {
      out.push({
        id: "atrasadas",
        label: "Por terminar",
        // A planear amanhã este grupo inclui o que ficou por fazer hoje, e
        // chamar-lhe "de dias anteriores" era mentira.
        hint: day === "today" ? "de dias anteriores" : "de hoje e antes",
        tasks: late.sort((a, b) => (a.dueDate ?? 0) - (b.dueDate ?? 0)),
        openByDefault: true,
      });
    }

    const principal = lists.find((l) => l.slug === "principal");
    if (principal) {
      const cols = sections.filter((s) => s.listId === principal.id).sort((a, b) => a.order - b.order);
      for (const col of cols) {
        const inCol = rest.filter((t) => t.listId === principal.id && t.sectionId === col.id);
        if (inCol.length > 0) {
          out.push({ id: `sec:${col.id}`, label: col.name, hint: principal.name, tasks: inCol.sort((a, b) => a.order - b.order), openByDefault: true });
        }
      }
      const loose = rest.filter((t) => t.listId === principal.id && !cols.some((c) => c.id === t.sectionId));
      if (loose.length > 0) out.push({ id: "principal:loose", label: "Sem secção", hint: principal.name, tasks: loose, openByDefault: true });
    }

    // O Backlog e os projectos vêm fechados: são a reserva, e abri-los todos
    // faria a coluna esquerda começar com dezenas de cartões.
    const backlog = lists.find((l) => l.slug === "backlog");
    if (backlog) {
      const inBacklog = rest.filter((t) => t.listId === backlog.id);
      if (inBacklog.length > 0) out.push({ id: "backlog", label: backlog.name, tasks: inBacklog.sort((a, b) => a.order - b.order), openByDefault: false });
    }

    const inbox = rest.filter((t) => t.listId === "inbox");
    if (inbox.length > 0) out.push({ id: "inbox", label: "Entrada", tasks: inbox, openByDefault: false });

    for (const project of lists.filter((l) => !l.slug && l.id !== "inbox")) {
      const inProject = rest.filter((t) => t.listId === project.id);
      if (inProject.length > 0) {
        out.push({ id: `proj:${project.id}`, label: project.name, hint: "Projeto", tasks: inProject.sort((a, b) => a.order - b.order), openByDefault: false });
      }
    }

    return out;
  }, [tasks, lists, sections, plan, dayStart, day]);

  const isOpen = (g: Group) => openState[g.id] ?? g.openByDefault;
  const toggleGroup = (g: Group) => setOpenState((prev) => ({ ...prev, [g.id]: !isOpen(g) }));

  const pending = plan.filter((t) => t.status !== "done");
  const areaOf = (task: Task) => areas.find((a) => a.id === task.areaId);
  const subCount = (task: Task) => (subtasksByParent.get(task.id) ?? []).length;

  return (
    <div className="flex h-full flex-col bg-slate-50/60 dark:bg-slate-950">
      <header className="shrink-0 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-8">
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
            punha o plano a centenas de pixels de scroll das candidatas — longe
            demais para se ver o que se está a construir. Separadores põem cada
            metade a um toque da outra. */}
        <div className="mx-auto flex w-full max-w-6xl gap-1 px-4 pb-2 md:hidden">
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
        {/* max-w-6xl porque sem limite os cartões esticavam-se pelo ecrã todo:
            uma tarefa de três palavras numa linha de 1200px é impossível de
            percorrer com os olhos. */}
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:flex-row md:gap-8 md:p-8">
          <section className={cn("min-w-0 flex-1", pane === "plano" && "hidden md:block")} aria-label="Candidatas">
            <div className="ui-eyebrow mb-3">Candidatas</div>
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
                        // Grelha em vez de linhas: em duas colunas cada cartão
                        // fica com uma largura que se lê de um relance.
                        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                          {group.tasks.map((task) => {
                            const area = areaOf(task);
                            const subs = subCount(task);
                            return (
                              <button
                                key={task.id}
                                type="button"
                                onClick={() => addToPlan(task)}
                                className={cn(
                                  "group flex min-h-[3.25rem] items-center gap-3 rounded-xl border bg-white p-3 text-left shadow-sm transition-all",
                                  "hover:-translate-y-px hover:border-blue-300 hover:shadow-md dark:bg-slate-900 dark:hover:border-blue-700",
                                  priorityBorder(task.priority),
                                )}
                              >
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm text-slate-800 dark:text-slate-200">{task.title}</span>
                                  {(task.dueDate || area || subs > 0) && (
                                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                                      {/* A data fica à vista porque é o que
                                          distingue "já lhe tinha posto hoje"
                                          de "nunca lhe toquei". */}
                                      {task.dueDate && (
                                        <span className={cn("ui-chip flex items-center gap-1", dueChipClass[dueState(task.dueDate, task.status)])}>
                                          <CalendarIcon size={9} /> {formatDue(task.dueDate)}
                                        </span>
                                      )}
                                      {area && (
                                        <span className="flex items-center gap-1 text-2xs text-slate-400 dark:text-slate-500">
                                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: area.color }} />
                                          <span className="max-w-[9rem] truncate">{area.name}</span>
                                        </span>
                                      )}
                                      {subs > 0 && (
                                        <span className="text-2xs text-slate-400 dark:text-slate-500">{subs} subtarefas</span>
                                      )}
                                    </span>
                                  )}
                                </span>
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-400 transition-colors group-hover:bg-blue-600 group-hover:text-white dark:bg-slate-800 dark:text-slate-500 dark:group-hover:bg-blue-500">
                                  <Plus size={15} />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className={cn("min-w-0 md:w-80 md:shrink-0", pane === "candidatas" && "hidden md:block")} aria-label="O plano">
            <div className="md:sticky md:top-0">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-end justify-between">
                  <span className="ui-eyebrow">O plano · {day === "today" ? "hoje" : "amanhã"}</span>
                  <span className="text-3xl font-semibold leading-none tabular-nums text-slate-900 dark:text-slate-50">
                    {pending.length}
                  </span>
                </div>

                {/* Um traço por tarefa escolhida. Diz o tamanho do dia de
                    relance, sem número nenhum a julgá-lo — os primeiros seis
                    traços são mais largos, e daí para cima vão-se apertando,
                    que é a única coisa que a barra "diz" sobre um dia cheio. */}
                <div className="mt-3 flex h-1.5 items-stretch gap-1 overflow-hidden rounded-full">
                  {pending.length === 0 ? (
                    <span className="flex-1 rounded-full bg-slate-100 dark:bg-slate-800" />
                  ) : (
                    Array.from({ length: pending.length }, (_, i) => (
                      <span key={i} className="min-w-[3px] flex-1 rounded-full bg-slate-900 dark:bg-slate-100" />
                    ))
                  )}
                </div>

                <div className="mt-4">
                  {plan.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-400 dark:text-slate-500">
                      Ainda sem nada.<br />
                      <span className="text-xs">Escolhe das candidatas.</span>
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {plan.map((task) => (
                        <li
                          key={task.id}
                          className={cn(
                            "group flex items-center gap-2.5 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2 transition-colors dark:border-slate-800 dark:bg-slate-800/40",
                            task.status === "done" && "opacity-60",
                            justAdded.has(task.id) && "animate-plan-land",
                          )}
                        >
                          <span className={cn("h-3 w-3 shrink-0 rounded-full border-2", priorityBorder(task.priority))} />
                          <span className={cn("truncate text-sm text-slate-800 dark:text-slate-200", task.status === "done" && "line-through")}>
                            {task.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeFromPlan(task)}
                            title="Tirar do plano"
                            aria-label={`Tirar "${task.title}" do plano`}
                            className="ml-auto shrink-0 rounded p-1 text-slate-300 transition-colors hover:text-red-600 md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100 dark:text-slate-600 dark:hover:text-red-400"
                          >
                            <X size={14} />
                          </button>
                        </li>
                      ))}
                    </ul>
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
      </div>
    </div>
  );
};
