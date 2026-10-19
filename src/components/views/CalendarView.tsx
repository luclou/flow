import React, { useEffect, useMemo, useState } from "react";
import {
  addDays, addMonths, format, isSameMonth, startOfMonth, startOfWeek, endOfMonth, endOfWeek, isToday,
} from "date-fns";
import { pt } from "date-fns/locale";
import { CalendarClock, Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { Area, Contact, Label, List, Task } from "@/src/types";
import {
  subscribeToAreas, subscribeToContacts, subscribeToLabels, subscribeToLists, subscribeToTasks,
} from "@/src/lib/api";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay } from "@/src/lib/task-crypto";
import { startOfDay } from "@/src/lib/planning";
import { deadlineToneClass, shortDeadline } from "@/src/lib/dates";
import { EMPTY_FILTERS, TaskFilters, applyFilters } from "@/src/lib/task-filters";
import { ActiveFilters, FilterButton } from "@/src/components/TaskFilters";
import { useOpenTask } from "@/src/lib/use-open-task";
import { TaskModal } from "@/src/components/TaskModal";
import { Popover, PopoverContent, PopoverTrigger } from "@/src/components/ui/popover";
import { priorityBorder } from "@/src/lib/task-visuals";
import { cn } from "@/src/lib/utils";

/**
 * O calendário: as datas planeadas e os prazos das tarefas, num mês.
 *
 * São duas coisas diferentes e lêem-se diferentes, como no resto da app: a
 * data planeada é "quando conto fazer" (o ícone do calendário, cinzento); o
 * prazo é "até quando tem de estar" (o ícone do prazo, e âmbar quando está
 * perto ou já passou — nunca vermelho). Uma tarefa com as duas aparece nos
 * dois dias.
 *
 * Só se vê e abre: mudar uma data faz-se no detalhe, que é onde as datas já
 * vivem. O que está no "Um dia/Talvez" entra também — se tem data, é porque
 * alguém lha deu.
 */

type Kind = "planned" | "deadline";
interface Entry { task: Task; kind: Kind }

/** Quantas por dia na grelha antes do "+N": mais do que isto e o mês deixa de se ler. */
const PER_DAY = 3;

const dayKey = (ms: number) => startOfDay(ms);

export const CalendarView: React.FC = () => {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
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

  // A grelha: de segunda a domingo, das semanas que tocam o mês.
  const days = useMemo(() => {
    const first = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
    const last = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
    const out: Date[] = [];
    for (let d = first; d <= last; d = addDays(d, 1)) out.push(d);
    return out;
  }, [month]);

  // O que cai em cada dia, pela ordem: prazos primeiro (são de fora), depois
  // as planeadas; dentro de cada um, pela prioridade.
  const byDay = useMemo(() => {
    const visible = applyFilters(tasks.filter((t) => show.done || t.status !== "done"), filters);
    const map = new Map<number, Entry[]>();
    const add = (ms: number, e: Entry) => {
      const k = dayKey(ms);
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

  const monthDays = days.filter((d) => isSameMonth(d, month));
  const monthCount = monthDays.reduce((n, d) => n + (byDay.get(d.getTime())?.length ?? 0), 0);

  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-4 md:px-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-[86rem] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 first-letter:uppercase dark:text-slate-50" data-calendar-title="">
              {format(month, "MMMM 'de' yyyy", { locale: pt })}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
              <button type="button" aria-label="Mês anterior" onClick={() => setMonth((m) => addMonths(m, -1))} className="rounded-l-lg p-2 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800"><ChevronLeft size={16} /></button>
              <button type="button" onClick={() => setMonth(startOfMonth(new Date()))} className="border-x border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Hoje</button>
              <button type="button" aria-label="Mês seguinte" onClick={() => setMonth((m) => addMonths(m, 1))} className="rounded-r-lg p-2 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800"><ChevronRight size={16} /></button>
            </div>
            {/* O que se vê: as duas datas, e as concluídas à parte — por
                omissão escondidas, porque o calendário é para o que falta. */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              {([["planned", "Planeadas", CalendarIcon], ["deadline", "Prazos", CalendarClock], ["done", "Concluídas", null]] as const).map(([k, label, Icon]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={show[k]}
                  onClick={() => setShow((s) => ({ ...s, [k]: !s[k] }))}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    show[k]
                      ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-50"
                      : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200",
                  )}
                >
                  {Icon && <Icon size={13} aria-hidden />} {label}
                </button>
              ))}
            </div>
            <FilterButton filters={filters} onChange={setFilters} sources={{ areas, contacts, labels }} />
          </div>
        </div>
        <div className="mx-auto max-w-[86rem]">
          <ActiveFilters filters={filters} onChange={setFilters} sources={{ areas, contacts, labels }} className="mt-3" />
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-quiet">
        {/* Mês em grelha a partir do tablet. */}
        <div className="mx-auto hidden max-w-[86rem] p-4 md:block md:p-8">
          <div className="grid grid-cols-7 border-l border-t border-slate-200 dark:border-slate-800" role="grid" aria-label="Mês">
            {["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map((d) => (
              <div key={d} className="border-b border-r border-slate-200 bg-slate-50 px-2 py-1.5 text-2xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">{d}</div>
            ))}
            {days.map((d) => {
              const entries = byDay.get(d.getTime()) ?? [];
              const inMonth = isSameMonth(d, month);
              return (
                <div
                  key={d.getTime()}
                  role="gridcell"
                  data-day={format(d, "yyyy-MM-dd")}
                  className={cn(
                    "flex min-h-[7.5rem] flex-col gap-1 border-b border-r border-slate-200 p-1.5 dark:border-slate-800",
                    inMonth ? "bg-white dark:bg-slate-950" : "bg-slate-50/70 dark:bg-slate-900/50",
                  )}
                >
                  <span className={cn(
                    "ml-auto flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs tabular-nums",
                    isToday(d) ? "bg-blue-600 font-semibold text-white" : inMonth ? "text-slate-700 dark:text-slate-300" : "text-slate-400 dark:text-slate-600",
                  )}>
                    {format(d, "d")}
                  </span>
                  {entries.slice(0, PER_DAY).map((e) => (
                    <EntryChip key={`${e.kind}:${e.task.id}`} entry={e} onOpen={() => setOpenId(e.task.id)} />
                  ))}
                  {entries.length > PER_DAY && (
                    <DayPopover date={d} entries={entries} placeOf={placeOf} onOpen={setOpenId} more={entries.length - PER_DAY} />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* No telemóvel a grelha não cabe: uma agenda, só com os dias que têm
            alguma coisa. */}
        <div className="p-4 md:hidden">
          {monthCount === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Nada com data neste mês.
            </p>
          ) : (
            <div className="space-y-4">
              {monthDays.filter((d) => (byDay.get(d.getTime())?.length ?? 0) > 0).map((d) => (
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
    <button
      type="button"
      onClick={onOpen}
      title={`${task.title} — ${label}`}
      data-entry={kind}
      className={cn(
        "flex w-full min-w-0 items-center gap-1.5 rounded-md border px-1.5 text-left transition-colors",
        roomy ? "py-1.5 text-sm" : "py-0.5 text-xs",
        kind === "deadline"
          ? "border-amber-200 bg-amber-50/60 hover:bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
          : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800",
        done && "opacity-50",
      )}
    >
      {kind === "deadline"
        ? <CalendarClock size={roomy ? 14 : 12} aria-label="Prazo" className={cn("shrink-0", tone ? deadlineToneClass[tone.tone] : "text-slate-400")} />
        : <span aria-label="Planeada" className={cn("h-2.5 w-2.5 shrink-0 rounded-full border-2", priorityBorder(task.priority))} />}
      <span className={cn("min-w-0 flex-1 truncate text-slate-800 dark:text-slate-200", done && "line-through")}>{task.title}</span>
      {place && <span className="shrink-0 truncate text-2xs text-slate-400 dark:text-slate-500">{place}</span>}
    </button>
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
