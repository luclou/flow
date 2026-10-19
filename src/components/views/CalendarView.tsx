import React, { useEffect, useMemo, useState } from "react";
import {
  addDays, addMonths, addWeeks, format, isSameMonth, startOfMonth, startOfWeek, endOfMonth, endOfWeek, isToday,
} from "date-fns";
import { pt } from "date-fns/locale";
import { CalendarClock, Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { DragDropContext, Draggable, Droppable, DropResult, useKeyboardSensor } from "@hello-pangea/dnd";
import { Area, Contact, Label, List, Task } from "@/src/types";
import {
  subscribeToAreas, subscribeToContacts, subscribeToLabels, subscribeToLists, subscribeToTasks, updateTask,
} from "@/src/lib/api";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay } from "@/src/lib/task-crypto";
import { classifyDue, startOfDay } from "@/src/lib/planning";
import { deadlineToneClass, shortDeadline } from "@/src/lib/dates";
import { EMPTY_FILTERS, TaskFilters, applyFilters } from "@/src/lib/task-filters";
import { ActiveFilters, FilterButton } from "@/src/components/TaskFilters";
import { useOpenTask } from "@/src/lib/use-open-task";
import { useTolerantMouseSensor } from "@/src/lib/dnd-mouse-sensor";
import { TaskModal } from "@/src/components/TaskModal";
import { showUndo } from "@/src/components/UndoToast";
import { Popover, PopoverContent, PopoverTrigger } from "@/src/components/ui/popover";
import { priorityBorder } from "@/src/lib/task-visuals";
import { cn } from "@/src/lib/utils";

/**
 * O calendário: as datas planeadas e os prazos das tarefas, num mês ou numa
 * semana.
 *
 * São duas coisas diferentes e lêem-se diferentes, como no resto da app: a
 * data planeada é "quando conto fazer" (o círculo da prioridade); o prazo é
 * "até quando tem de estar" (o ícone do prazo, e âmbar quando está perto ou
 * já passou — nunca vermelho). Uma tarefa com as duas aparece nos dois dias.
 *
 * Arrastar muda só a data PLANEADA. O prazo é uma data de fora e não se
 * arrasta; muda-se no detalhe, se mudou mesmo. E mudar de dia tira a tarefa do
 * plano e do bloco do dia antigo — nada entra num plano sem passar pelo
 * planeamento —, com um "Desfazer" que repõe tudo.
 */

type Kind = "planned" | "deadline";
type Mode = "month" | "week";
interface Entry { task: Task; kind: Kind }

/** Quantas por dia na grelha do mês antes do "+N": mais e o mês deixa de se ler. */
const PER_DAY = 3;
const MODE_KEY = "flow-calendar-mode";
const NOON = 12 * 60 * 60 * 1000;

export const CalendarView: React.FC = () => {
  const [mode, setMode] = useState<Mode>(() => {
    try { return localStorage.getItem(MODE_KEY) === "week" ? "week" : "month"; } catch { return "month"; }
  });
  const [anchor, setAnchor] = useState(() => new Date());
  const [rawTasks, setRawTasks] = useState<Task[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_FILTERS);
  const [show, setShow] = useState({ planned: true, deadline: true, done: false });
  const [openId, setOpenId] = useState<string | null>(null);
  const { getKey } = useEncryption();

  useEffect(() => {
    const unsubs = [
      subscribeToTasks(null, setRawTasks),
      subscribeToLists(setLists),
      subscribeToAreas(setAreas),
      subscribeToContacts(setContacts),
      subscribeToLabels(setLabels),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(rawTasks, lists, getKey).then((r) => { if (!cancelled) setTasks(r); });
    return () => { cancelled = true; };
  }, [rawTasks, lists, getKey]);

  const switchMode = (m: Mode) => {
    setMode(m);
    try { localStorage.setItem(MODE_KEY, m); } catch { /* modo privado */ }
  };

  // Os dias à vista: as semanas que tocam o mês, ou a semana — de segunda a
  // domingo nos dois casos.
  const days = useMemo(() => {
    const first = mode === "month"
      ? startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 })
      : startOfWeek(anchor, { weekStartsOn: 1 });
    const last = mode === "month"
      ? endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 })
      : endOfWeek(anchor, { weekStartsOn: 1 });
    const out: Date[] = [];
    for (let d = first; d <= last; d = addDays(d, 1)) out.push(d);
    return out;
  }, [anchor, mode]);

  // O que cai em cada dia: prazos primeiro (são de fora), depois as
  // planeadas; dentro de cada um, pela prioridade.
  const byDay = useMemo(() => {
    const visible = applyFilters(tasks.filter((t) => show.done || t.status !== "done"), filters);
    const map = new Map<number, Entry[]>();
    const add = (ms: number, e: Entry) => {
      const k = startOfDay(ms);
      map.set(k, [...(map.get(k) ?? []), e]);
    };
    for (const t of visible) {
      if (show.planned && t.dueDate != null) add(t.dueDate, { task: t, kind: "planned" });
      if (show.deadline && t.deadline != null) add(t.deadline, { task: t, kind: "deadline" });
    }
    for (const list of map.values()) {
      list.sort((a, b) =>
        (a.kind === "deadline" ? 0 : 1) - (b.kind === "deadline" ? 0 : 1) ||
        (a.task.priority ?? 4) - (b.task.priority ?? 4) ||
        a.task.title.localeCompare(b.task.title));
    }
    return map;
  }, [tasks, filters, show]);

  const placeOf = (t: Task) => (t.listId === "inbox" ? "Entrada" : lists.find((l) => l.id === t.listId)?.name ?? "");
  const openTask = useOpenTask(tasks, openId);

  /** Muda a data planeada para outro dia — ver o comentário do topo. */
  const moveTo = (taskId: string, dayStart: number) => {
    const task = rawTasks.find((t) => t.id === taskId);
    if (!task || task.dueDate == null || startOfDay(task.dueDate) === dayStart) return;
    const before = {
      dueDate: task.dueDate, planned: task.planned ?? null, plannedFor: task.plannedFor ?? null,
      plannedAt: task.plannedAt ?? null, blockId: task.blockId ?? null, anchorFor: task.anchorFor ?? null,
    };
    const next = { ...classifyDue(dayStart + NOON, "execution"), blockId: null, anchorFor: null };
    const apply = (p: Partial<Task>) => setRawTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...p } : t)));
    apply(next);
    updateTask(taskId, next).catch((err) => { console.error("Falhou mudar a data", err); apply(before); });
    const shown = tasks.find((t) => t.id === taskId)?.title ?? task.title;
    const name = shown.length > 40 ? `${shown.slice(0, 40)}…` : shown;
    showUndo({
      message: `«${name}» passou para ${format(dayStart, "EEEE, d MMM", { locale: pt })}`,
      undo: async () => { apply(before); await updateTask(taskId, before); },
    });
  };

  const onDragEnd = (r: DropResult) => {
    if (!r.destination || !r.destination.droppableId.startsWith("day:")) return;
    const dayStart = Number(r.destination.droppableId.slice(4));
    moveTo(r.draggableId.replace(/^planned:/, ""), dayStart);
  };

  const step = (dir: 1 | -1) => setAnchor((a) => (mode === "month" ? addMonths(a, dir) : addWeeks(a, dir)));
  const title = mode === "month"
    ? format(anchor, "MMMM 'de' yyyy", { locale: pt })
    : (() => {
        const a = days[0], b = days[days.length - 1];
        return a.getMonth() === b.getMonth()
          ? `${format(a, "d")}–${format(b, "d 'de' MMMM yyyy", { locale: pt })}`
          : `${format(a, "d MMM", { locale: pt })} – ${format(b, "d MMM yyyy", { locale: pt })}`;
      })();

  // Na agenda do telemóvel: só os dias do mês (ou da semana) com alguma coisa.
  const agendaDays = days.filter((d) => (mode === "week" || isSameMonth(d, anchor)) && (byDay.get(d.getTime())?.length ?? 0) > 0);

  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-4 md:px-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-[86rem] flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 first-letter:uppercase dark:text-slate-50" data-calendar-title="">
            {title}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
              <button type="button" aria-label={mode === "month" ? "Mês anterior" : "Semana anterior"} onClick={() => step(-1)} className="rounded-l-lg p-2 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800"><ChevronLeft size={16} /></button>
              <button type="button" onClick={() => setAnchor(new Date())} className="border-x border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Hoje</button>
              <button type="button" aria-label={mode === "month" ? "Mês seguinte" : "Semana seguinte"} onClick={() => step(1)} className="rounded-r-lg p-2 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800"><ChevronRight size={16} /></button>
            </div>
            <Segmented
              items={[["month", "Mês"], ["week", "Semana"]] as const}
              isOn={(k) => mode === k}
              onToggle={(k) => switchMode(k)}
            />
            {/* O que se vê: as duas datas, e as concluídas à parte — por
                omissão escondidas, porque o calendário é para o que falta. */}
            <Segmented
              items={[["planned", "Planeadas", CalendarIcon], ["deadline", "Prazos", CalendarClock], ["done", "Concluídas"]] as const}
              isOn={(k) => show[k]}
              onToggle={(k) => setShow((s) => ({ ...s, [k]: !s[k] }))}
            />
            <FilterButton filters={filters} onChange={setFilters} sources={{ areas, contacts, labels }} />
          </div>
        </div>
        <div className="mx-auto max-w-[86rem]">
          <ActiveFilters filters={filters} onChange={setFilters} sources={{ areas, contacts, labels }} className="mt-3" />
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-quiet">
        {/* A grelha a partir do tablet, com arrastar. */}
        <div className="mx-auto hidden max-w-[86rem] p-4 md:block md:p-8">
          <DragDropContext onDragEnd={onDragEnd} enableDefaultSensors={false} sensors={[useTolerantMouseSensor, useKeyboardSensor]}>
            <div className="grid grid-cols-7 border-l border-t border-slate-200 dark:border-slate-800" role="grid" aria-label={mode === "month" ? "Mês" : "Semana"}>
              {days.slice(0, 7).map((d) => (
                <div key={`h${d.getDay()}`} className={cn(
                  "border-b border-r border-slate-200 bg-slate-50 px-2 py-1.5 text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400",
                  mode === "week" && isToday(d) && "text-blue-600 dark:text-blue-400",
                )}>
                  {format(d, mode === "month" ? "EEE" : "EEE d", { locale: pt })}
                </div>
              ))}
              {days.map((d) => (
                <DayCell
                  key={d.getTime()}
                  date={d}
                  entries={byDay.get(d.getTime()) ?? []}
                  dim={mode === "month" && !isSameMonth(d, anchor)}
                  limit={mode === "month" ? PER_DAY : Infinity}
                  tall={mode === "week"}
                  placeOf={placeOf}
                  onOpen={setOpenId}
                  showNumber={mode === "month"}
                />
              ))}
            </div>
          </DragDropContext>
          <p className="mt-3 text-2xs text-slate-400 dark:text-slate-500">
            Arrasta uma tarefa planeada para outro dia para lhe mudar a data. Os prazos não se arrastam.
          </p>
        </div>

        {/* No telemóvel a grelha não cabe: uma agenda, só com os dias que têm
            alguma coisa. Aí a data muda-se no detalhe. */}
        <div className="p-4 md:hidden">
          {agendaDays.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Nada com data {mode === "month" ? "neste mês" : "nesta semana"}.
            </p>
          ) : (
            <div className="space-y-4">
              {agendaDays.map((d) => (
                <section key={d.getTime()} data-agenda-day={format(d, "yyyy-MM-dd")}>
                  <h2 className={cn("mb-1.5 text-sm font-semibold first-letter:uppercase", isToday(d) ? "text-blue-600 dark:text-blue-400" : "text-slate-900 dark:text-slate-50")}>
                    {format(d, "EEEE, d 'de' MMMM", { locale: pt })}
                  </h2>
                  <div className="flex flex-col gap-1">
                    {byDay.get(d.getTime())!.map((e) => (
                      <EntryChip key={`${e.kind}:${e.task.id}`} entry={e} place={placeOf(e.task)} onOpen={() => setOpenId(e.task.id)} roomy />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>

      {openTask && <TaskModal task={openTask} contacts={contacts} isOpen onClose={() => setOpenId(null)} />}
    </div>
  );
};

/** Botões de ligar e desligar lado a lado, no estilo dos do planeamento. */
function Segmented<K extends string>({ items, isOn, onToggle }: {
  items: readonly (readonly [K, string] | readonly [K, string, React.ElementType])[];
  isOn: (k: K) => boolean;
  onToggle: (k: K) => void;
}) {
  return (
    <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
      {items.map(([k, label, Icon]) => (
        <button
          key={k}
          type="button"
          aria-pressed={isOn(k)}
          onClick={() => onToggle(k)}
          className={cn(
            "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
            isOn(k)
              ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-50"
              : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200",
          )}
        >
          {Icon && <Icon size={13} aria-hidden />} {label}
        </button>
      ))}
    </div>
  );
}

/**
 * Um dia, no mês ou na semana. Os prazos ficam em cima e não se arrastam; as
 * planeadas vivem numa zona de largar, para se poderem arrastar de dia para
 * dia. No mês mostra até `limit` e um "+N"; na semana mostra tudo.
 */
const DayCell: React.FC<{
  date: Date;
  entries: Entry[];
  dim: boolean;
  limit: number;
  tall: boolean;
  showNumber: boolean;
  placeOf: (t: Task) => string;
  onOpen: (id: string) => void;
}> = ({ date, entries, dim, limit, tall, showNumber, placeOf, onOpen }) => {
  const shownEntries = entries.slice(0, limit);
  const deadlines = shownEntries.filter((e) => e.kind === "deadline");
  const planned = shownEntries.filter((e) => e.kind === "planned");
  const more = entries.length - shownEntries.length;
  return (
    <div
      role="gridcell"
      data-day={format(date, "yyyy-MM-dd")}
      className={cn(
        "flex flex-col gap-1 border-b border-r border-slate-200 p-1.5 dark:border-slate-800",
        tall ? "min-h-[28rem]" : "min-h-[7.5rem]",
        dim ? "bg-slate-50/70 dark:bg-slate-900/50" : "bg-white dark:bg-slate-950",
      )}
    >
      {showNumber ? (
        <span className={cn(
          "ml-auto flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs tabular-nums",
          isToday(date) ? "bg-blue-600 font-semibold text-white" : dim ? "text-slate-400 dark:text-slate-600" : "text-slate-700 dark:text-slate-300",
        )}>
          {format(date, "d")}
        </span>
      ) : (
        isToday(date) && <span className="h-1 rounded-full bg-blue-600" aria-label="Hoje" />
      )}
      {deadlines.map((e) => (
        <EntryChip key={`deadline:${e.task.id}`} entry={e} place={tall ? placeOf(e.task) : undefined} onOpen={() => onOpen(e.task.id)} roomy={tall} />
      ))}
      <Droppable droppableId={`day:${date.getTime()}`} type="planned">
        {(drop, snap) => (
          <div
            ref={drop.innerRef}
            {...drop.droppableProps}
            className={cn("flex min-h-6 flex-1 flex-col gap-1 rounded-md transition-colors", snap.isDraggingOver && "bg-blue-50 ring-1 ring-blue-300 dark:bg-blue-950/30 dark:ring-blue-700")}
          >
            {planned.map((e, i) => (
              <Draggable key={e.task.id} draggableId={`planned:${e.task.id}`} index={i} isDragDisabled={e.task.status === "done"}>
                {(drag) => (
                  <div ref={drag.innerRef} {...drag.draggableProps} {...drag.dragHandleProps} style={drag.draggableProps.style as React.CSSProperties}>
                    <EntryChip entry={e} place={tall ? placeOf(e.task) : undefined} onOpen={() => onOpen(e.task.id)} roomy={tall} />
                  </div>
                )}
              </Draggable>
            ))}
            {drop.placeholder}
          </div>
        )}
      </Droppable>
      {more > 0 && <DayPopover date={date} entries={entries} placeOf={placeOf} onOpen={onOpen} more={more} />}
    </div>
  );
};

/**
 * Uma tarefa num dia. A data planeada lê-se calma; o prazo leva o seu ícone e,
 * perto ou passado, o âmbar — com a palavra no título, porque a cor sozinha
 * não chega.
 */
const EntryChip: React.FC<{ entry: Entry; onOpen: () => void; place?: string; roomy?: boolean }> = ({ entry, onOpen, place, roomy }) => {
  const { task, kind } = entry;
  const done = task.status === "done";
  const tone = kind === "deadline" && !done ? shortDeadline(task.deadline!) : null;
  const label = kind === "deadline" ? (tone ? tone.text : "prazo") : "planeada";
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter") onOpen(); }}
      title={`${task.title} — ${label}`}
      data-entry={kind}
      className={cn(
        // `select-none`: arrastar um prazo (que não se arrasta) selecionava o
        // texto do cartão em vez de não fazer nada.
        "flex w-full min-w-0 cursor-pointer select-none gap-1.5 rounded-md border px-1.5 text-left transition-colors",
        roomy ? "items-start py-1.5 text-sm" : "items-center py-0.5 text-xs",
        kind === "deadline"
          ? "border-amber-200 bg-amber-50/60 hover:bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
          : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800",
        done && "opacity-50",
      )}
    >
      {kind === "deadline"
        ? <CalendarClock size={roomy ? 14 : 12} aria-label="Prazo" className={cn("shrink-0", roomy && "mt-0.5", tone ? deadlineToneClass[tone.tone] : "text-slate-400")} />
        : <span aria-label="Planeada" className={cn("h-2.5 w-2.5 shrink-0 rounded-full border-2", roomy && "mt-[5px]", priorityBorder(task.priority))} />}
      {roomy ? (
        // Com espaço (semana, agenda, dia aberto): o título inteiro, a
        // quebrar linha, e o espaço por baixo — ao lado roubava-lhe a largura
        // numa coluna da semana e o nome ficava cortado.
        <span className="min-w-0 flex-1">
          <span className={cn("block break-words text-slate-800 dark:text-slate-200", done && "line-through")}>{task.title}</span>
          {place && <span className="block truncate text-2xs text-slate-400 dark:text-slate-500">{place}</span>}
        </span>
      ) : (
        <span className={cn("min-w-0 flex-1 truncate text-slate-800 dark:text-slate-200", done && "line-through")}>{task.title}</span>
      )}
    </div>
  );
};

/** O "+N" de um dia cheio: abre o dia inteiro, por cima da grelha. */
const DayPopover: React.FC<{
  date: Date;
  entries: Entry[];
  more: number;
  placeOf: (t: Task) => string;
  onOpen: (id: string) => void;
}> = ({ date, entries, more, placeOf, onOpen }) => {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="self-start rounded px-1 text-2xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800">
          +{more} {more === 1 ? "outra" : "outras"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-3">
        <p className="mb-2 text-sm font-semibold text-slate-900 first-letter:uppercase dark:text-slate-50">
          {format(date, "EEEE, d 'de' MMMM", { locale: pt })}
        </p>
        <div className="flex max-h-80 flex-col gap-1 overflow-y-auto">
          {entries.map((e) => (
            <EntryChip key={`${e.kind}:${e.task.id}`} entry={e} place={placeOf(e.task)} onOpen={() => { setOpen(false); onOpen(e.task.id); }} roomy />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
};
