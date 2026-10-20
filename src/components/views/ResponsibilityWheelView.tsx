import React, { useEffect, useMemo, useState } from "react";
import { Area, Contact, List, RESPONSIBILITY_RINGS, Responsibility, Task } from "@/src/types";
import { subscribeToAreas, subscribeToContacts, subscribeToLists, subscribeToTasks, updateTask } from "@/src/lib/api";
import { TaskModal } from "@/src/components/TaskModal";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay } from "@/src/lib/task-crypto";
import { formatDue } from "@/src/lib/dates";
import { cn } from "@/src/lib/utils";
import { useOpenTask } from "@/src/lib/use-open-task";
import { Cell, TaskWheel, dotState } from "@/src/components/TaskWheel";

/** Remembered across sessions, like the other views' view-mode toggles. */
const DENSE_KEY = "flow-wheel-dense";
const SHOW_DONE_KEY = "flow-wheel-show-done";

const readFlag = (key: string) => {
  try { return localStorage.getItem(key) === "1"; } catch { return false; }
};
const writeFlag = (key: string, value: boolean) => {
  try { localStorage.setItem(key, value ? "1" : "0"); } catch { /* private mode */ }
};

const ringName = (r: Responsibility) => RESPONSIBILITY_RINGS[r].name;

export const ResponsibilityWheelView: React.FC = () => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const { getKey } = useEncryption();

  const [selected, setSelected] = useState<Cell | null>(null);
  const [hovered, setHovered] = useState<Cell | null>(null);
  const [hoveredTask, setHoveredTask] = useState<Task | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [dense, setDense] = useState(() => readFlag(DENSE_KEY));
  const [showDone, setShowDone] = useState(() => readFlag(SHOW_DONE_KEY));
  /** The task whose full detail is open. Clicking a dot opens it. */
  const [modalTaskId, setModalTaskId] = useState<string | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);

  // The three subscriptions this view needs. No new pollers beyond areas —
  // tasks and lists are the same ones every other view uses.
  useEffect(() => subscribeToTasks(null, setTasks), []);
  useEffect(() => subscribeToLists(setLists), []);
  useEffect(() => subscribeToAreas(setAreas), []);
  // Only while the modal needs them: the detail panel shows assignee and
  // requester, and an idle poller on a Pi 2 is a poller worth not having.
  useEffect(() => {
    if (!modalTaskId) return;
    return subscribeToContacts(setContacts);
  }, [modalTaskId]);

  // Titles are shown in the tray, the list and the tooltips, so they must come
  // through the decryption path — never `task.title` raw.
  const [displayTasks, setDisplayTasks] = useState<Task[]>([]);
  const modalTask = useOpenTask(displayTasks, modalTaskId);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(tasks, lists, getKey).then((r) => { if (!cancelled) setDisplayTasks(r); });
    return () => { cancelled = true; };
  }, [tasks, lists, getKey]);

  const visible = useMemo(
    () => (showDone ? displayTasks : displayTasks.filter((t) => t.status !== "done")),
    [displayTasks, showDone],
  );

  const unclassified = useMemo(
    () => visible.filter((t) => !t.areaId || t.responsibility == null),
    [visible],
  );
  const classified = useMemo(
    () => visible.filter((t) => t.areaId && t.responsibility != null),
    [visible],
  );

  const areaName = (id: string | null | undefined) => areas.find((a) => a.id === id)?.name ?? "—";

  /** Grouped by area, in the wheel's own slice order so the list reads the same
   *  way round as the diagram. Inside a group, most urgent first. */
  const grouped = useMemo(() => {
    const base = selected
      ? classified.filter((t) => t.areaId === selected.areaId && t.responsibility === selected.ring)
      : classified;
    const byArea = new Map<string, Task[]>();
    for (const t of base) {
      const list = byArea.get(t.areaId!);
      if (list) list.push(t);
      else byArea.set(t.areaId!, [t]);
    }
    for (const list of byArea.values()) {
      list.sort((a, b) => (a.dueDate ?? Infinity) - (b.dueDate ?? Infinity));
    }
    return areas
      .filter((a) => byArea.has(a.id))
      .map((a) => ({ area: a, tasks: byArea.get(a.id)! }));
  }, [classified, selected, areas]);

  const countFor = (cell: Cell) =>
    classified.filter((t) => t.areaId === cell.areaId && t.responsibility === cell.ring).length;

  /** Optimistic, then the write — same shape as the kanban's patch helper. */
  const allocate = (taskId: string, cell: Cell) => {
    const before = tasks.find((t) => t.id === taskId);
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, areaId: cell.areaId, responsibility: cell.ring } : t)),
    );
    setPicked(null);
    updateTask(taskId, { areaId: cell.areaId, responsibility: cell.ring }).catch((err) => {
      console.error("Não consegui classificar a tarefa", err);
      if (before) setTasks((prev) => prev.map((t) => (t.id === taskId ? before : t)));
    });
  };

  const unclassify = (taskId: string) => {
    const before = tasks.find((t) => t.id === taskId);
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, areaId: null, responsibility: null } : t)));
    updateTask(taskId, { areaId: null, responsibility: null }).catch((err) => {
      console.error("Não consegui devolver a tarefa à bandeja", err);
      if (before) setTasks((prev) => prev.map((t) => (t.id === taskId ? before : t)));
    });
  };

  const onActivateCell = (cell: Cell) => {
    if (picked) { allocate(picked, cell); return; }
    setSelected((s) => (s && s.areaId === cell.areaId && s.ring === cell.ring ? null : cell));
  };

  const pickedTask = picked ? visible.find((t) => t.id === picked) : undefined;

  // A dot beats the cell it sits in: if the pointer found a specific task, the
  // useful thing to say is which one, not how many are around it.
  const statusLine = pickedTask
    ? `"${pickedTask.title}" selecionada — clica numa célula para a alocar.`
    : hoveredTask
      ? `${hoveredTask.title} — ${areaName(hoveredTask.areaId)} / ${ringName(hoveredTask.responsibility as Responsibility)}${
          hoveredTask.dueDate ? ` · ${formatDue(hoveredTask.dueDate)}` : ""
        }${hoveredTask.status === "done" ? " · concluída" : ""}`
      : hovered
        ? `${areaName(hovered.areaId)} / ${ringName(hovered.ring)} — ${countFor(hovered)} tarefa${countFor(hovered) === 1 ? "" : "s"}. Clica para filtrar.`
        : "Passa o rato por um ponto para saber que tarefa é, e clica para a abrir. Numa célula, o rato dá a contagem e o clique filtra.";

  return (
    <div className="p-4 md:p-10 max-w-[1400px] mx-auto">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="ui-eyebrow mb-1.5">Vista de responsabilidade</div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Roda de tarefas
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
            Fatias são áreas; anéis são o grau de responsabilidade — quanto mais perto do centro,
            mais a execução depende de ti. Arrasta uma tarefa da bandeja para uma célula, ou clica
            na tarefa e depois na célula.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ToggleChip active={dense} onClick={() => { setDense(!dense); writeFlag(DENSE_KEY, !dense); }}>
            {dense ? "Vista: densidade" : "Vista: pontos"}
          </ToggleChip>
          <ToggleChip active={showDone} onClick={() => { setShowDone(!showDone); writeFlag(SHOW_DONE_KEY, !showDone); }}>
            Mostrar concluídas
          </ToggleChip>
        </div>
      </header>

      {areas.length === 0 ? (
        <EmptyAreas />
      ) : (
        // The wheel takes the room: rings fill up and dots need space to stay
        // apart. The list is text and reads fine narrow, so it is capped.
        <div className="flex flex-wrap gap-8">
          <section className="min-w-[320px] flex-[3_1_640px]">
            <TaskWheel
              areas={areas}
              tasks={classified}
              dense={dense}
              selected={selected}
              picked={picked}
              onHoverCell={setHovered}
              onHoverTask={setHoveredTask}
              onActivateCell={onActivateCell}
              onOpenTask={(t) => setModalTaskId(t.id)}
              onDropTask={allocate}
            />

            <div className="mt-6 min-h-[46px] rounded-xl border border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              {statusLine}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
              <LegendDot state="todo" label="a fazer" />
              <LegendDot state="today" label="para hoje" />
              <LegendDot state="overdue" label="atrasada" />
              <LegendDot state="done" label="concluída" />
            </div>
          </section>

          <section className="min-w-[280px] max-w-[400px] flex-[1_1_320px]">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <div className="ui-eyebrow">Não classificadas</div>
              <div className="text-2xs font-mono text-slate-400 dark:text-slate-500">
                {unclassified.length} por classificar
              </div>
            </div>

            <div className="rounded-xl border border-dashed border-slate-200 p-2 dark:border-slate-800">
              {unclassified.length === 0 ? (
                <p className="px-2 py-4 text-center text-sm text-slate-400 dark:text-slate-500">
                  Tudo classificado.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {unclassified.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", t.id);
                          e.dataTransfer.effectAllowed = "move";
                          setPicked(t.id);
                        }}
                        onDragEnd={() => setPicked(null)}
                        onClick={() => setPicked((p) => (p === t.id ? null : t.id))}
                        className={cn(
                          "w-full cursor-grab rounded-lg border px-3 py-2 text-left text-sm transition-colors active:cursor-grabbing",
                          picked === t.id
                            ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                            : "border-slate-200 bg-white text-slate-900 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-50 dark:hover:border-slate-700",
                        )}
                      >
                        <span className="block truncate">{t.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-8 mb-2 flex items-baseline justify-between gap-3">
              <div className="ui-eyebrow">
                {selected ? `${areaName(selected.areaId)} / ${ringName(selected.ring)}` : "Todas as tarefas classificadas"}
              </div>
              {selected && (
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="text-2xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  limpar filtro
                </button>
              )}
            </div>

            {grouped.length === 0 ? (
              <p className="py-4 text-sm text-slate-400 dark:text-slate-500">Nada aqui.</p>
            ) : (
              grouped.map(({ area, tasks: areaTasks }) => (
              <div key={area.id} className="mb-5 last:mb-0">
                <div className="mb-1 flex items-center gap-2 border-b border-slate-100 pb-1.5 dark:border-slate-800">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: area.color }} />
                  <span className="ui-eyebrow flex-1 truncate">{area.name}</span>
                  <span className="text-2xs font-mono text-slate-400 dark:text-slate-500">{areaTasks.length}</span>
                </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {areaTasks.map((t) => {
                  const st = dotState(t);
                  const overdue = st === "overdue";
                  return (
                    <li key={t.id} className="flex items-center gap-3 py-2.5">
                      <span
                        className={cn(
                          "h-2.5 w-2.5 shrink-0 rounded-full border-2",
                          st === "done" && "border-transparent bg-slate-300 dark:bg-slate-600",
                          st === "today" && "border-transparent bg-slate-900 dark:bg-slate-100",
                          st === "overdue" && "border-red-600",
                          st === "todo" && "border-slate-400 dark:border-slate-500",
                        )}
                      />
                      <button
                        type="button"
                        onClick={() => setModalTaskId(t.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className={cn("truncate text-sm text-slate-900 hover:underline dark:text-slate-50", st === "done" && "text-slate-400 line-through dark:text-slate-500")}>
                          {t.title}
                        </div>
                        {/* The area is now the group heading, so the row only
                            needs the ring. */}
                        <div className="truncate text-2xs font-mono text-slate-400 dark:text-slate-500">
                          {ringName(t.responsibility as Responsibility)}
                        </div>
                      </button>
                      {t.dueDate && (
                        <span className={cn("shrink-0 text-2xs font-mono", overdue ? "font-semibold text-slate-700 dark:text-slate-300" : "text-slate-400 dark:text-slate-500")}>
                          {formatDue(t.dueDate)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => unclassify(t.id)}
                        title="Devolver à bandeja"
                        className="shrink-0 text-2xs text-slate-300 transition-colors hover:text-slate-600 dark:text-slate-600 dark:hover:text-slate-300"
                      >
                        ✕
                      </button>
                    </li>
                  );
                })}
              </ul>
              </div>
              ))
            )}
          </section>
        </div>
      )}

      {/* Resolvida pelo id contra a lista viva, para uma edição feita dentro do
          modal se reflectir aqui em vez de envelhecer — e com a última versão
          guardada, para o modal não se fechar sozinho quando a tarefa muda de
          espaço e sai desta lista. */}
      {modalTask && (
        <TaskModal
          task={modalTask}
          contacts={contacts}
          isOpen
          onClose={() => setModalTaskId(null)}
        />
      )}
    </div>
  );
};

const ToggleChip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({
  active, onClick, children,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      "ui-chip border transition-colors",
      active
        ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
        : "border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800",
    )}
  >
    {children}
  </button>
);

const LegendDot: React.FC<{ state: "todo" | "today" | "overdue" | "done"; label: string }> = ({ state, label }) => (
  <span className="flex items-center gap-2">
    <span
      className={cn(
        "h-3 w-3 rounded-full border-2",
        state === "done" && "h-2.5 w-2.5 border-transparent bg-slate-300 dark:bg-slate-600",
        state === "today" && "border-transparent bg-slate-900 dark:bg-slate-100",
        state === "overdue" && "border-red-600",
        state === "todo" && "border-slate-400 dark:border-slate-500",
      )}
    />
    {label}
  </span>
);

const EmptyAreas: React.FC = () => (
  <div className="rounded-2xl border border-dashed border-slate-200 px-6 py-16 text-center dark:border-slate-800">
    <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Ainda não há áreas.</p>
    <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
      A roda divide-se pelas tuas áreas de trabalho. Cria-as nas Definições para começar a
      classificar tarefas.
    </p>
  </div>
);
