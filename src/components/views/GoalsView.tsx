import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, CalendarClock, Check, ChevronDown, Clock3, GripVertical,
  Pencil, Plus, Target, Trash2, Undo2, UserRound,
} from "lucide-react";
import { DragDropContext, Draggable, Droppable, DropResult } from "@hello-pangea/dnd";
import { Area, Contact, List, Goal, GoalHorizon, Task } from "@/src/types";
import {
  createGoal, createTask, deleteGoal, deleteTask, subscribeToAreas, subscribeToContacts,
  subscribeToLists, subscribeToGoals, subscribeToSubtasks, subscribeToTasks, updateGoal, updateTask,
} from "@/src/lib/api";
import {
  HORIZON_LABEL, HORIZONS, GoalSituation, SITUATION_LABEL, byClosedAt,
  byDeadlineThenOrder, countSituations, describeDeadline, describeWaiting,
  doneStepsOf, isClosed, openStepsOf, reorderSteps, situationOf, tallyOf,
} from "@/src/lib/goals";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay } from "@/src/lib/task-crypto";
import { DatePicker } from "@/src/components/ui/date-picker";
import { TaskCheckbox } from "@/src/components/TaskCheckbox";
import { ExecutoBadge } from "@/src/components/ExecutoBadge";
import { groupByParent } from "@/src/components/SubtaskHint";
import { stepsOf } from "@/src/lib/task-steps";
import { TaskModal } from "@/src/components/TaskModal";
import { useOpenTask } from "@/src/lib/use-open-task";
import { dueChipClass, dueState, formatDue } from "@/src/lib/dates";
import { dayBucket } from "@/src/lib/planning";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/src/components/ui/dropdown-menu";
import { Button } from "../ui/button";
import { cn } from "@/src/lib/utils";

/**
 * Objetivos.
 *
 * O que esta vista é: "o que está em aberto, e de quem é a bola".
 * O que ela NÃO é: "os meus objetivos e a percentagem de cada um".
 *
 * Quatro decisões que vêm daí:
 *
 *  - Agrupa por SITUAÇÃO e não por estado guardado. A pergunta das nove da
 *    manhã é "o que está parado por minha causa?", e nenhum campo responde a
 *    isso sozinho — deriva das tarefas que apontam para cada objetivo.
 *  - "Sem próximo passo" vem primeiro e destacado. É a situação em que um
 *    objetivo vivo se torna invisível: acabou-se um passo, ainda não se decidiu
 *    o seguinte, e ninguém se lembra dele outra vez.
 *  - O que está à espera de outra pessoa mostra HÁ QUANTO TEMPO. É o único
 *    sítio da app onde o tempo parado aparece, e é de propósito: esse silêncio
 *    não é uma falha de quem cá está.
 *  - O porquê está sempre à vista, e o ponto de situação edita-se no cartão.
 *    Voltar a um objetivo duas semanas depois custa reconstruir onde se ia, e
 *    esse custo é o que faz desistir dele.
 */

const EMPTY = {
  name: "", why: "", horizon: null as GoalHorizon | null, areaId: null as string | null,
  dueDate: null as number | null, requesterId: null as string | null, reference: "",
};

type Draft = typeof EMPTY;

/** A ordem em que as situações se lêem, e o que se diz sobre cada uma. */
const SECTIONS: { key: GoalSituation; title: string; hint?: string }[] = [
  {
    key: "sem-proximo-passo",
    title: "Sem próximo passo",
    hint: "Andaram, e neste momento não há nada a seguir. É aqui que um objetivo se perde.",
  },
  { key: "por-clarificar", title: "Por clarificar", hint: "Chegaram, e ainda não se sabe o que envolvem." },
  { key: "comigo", title: "Comigo" },
  { key: "espera", title: "À espera de outros" },
];

export const GoalsView: React.FC = () => {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [rawTasks, setRawTasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  /**
   * Qual objetivo tem a lista de tarefas aberta. UM DE CADA VEZ: com
   * reordenar, apagar e criar lá dentro, cada cartão expandido é uma
   * mini-lista, e dois ou três abertos ao mesmo tempo apagam a leitura que
   * esta vista existe para dar.
   */
  const [expandedId, setExpandedId] = useState<string | null>(null);
  /**
   * A tarefa aberta para edição. Abre o TaskModal, que é o editor completo que
   * o resto da app já usa — descrição, data, responsável, subtarefas,
   * comentários, ligações. Inventar aqui um editor mais pequeno daria duas
   * maneiras de editar a mesma coisa, e a mais pobre seria a que está mais à
   * mão.
   */
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const { getKey } = useEncryption();
  // Só para o anel dos passos no círculo: conta-se o estado, o título não é
  // lido — por isso não há nada a decifrar aqui.
  const [subtasks, setSubtasks] = useState<Task[]>([]);
  const subtasksByParent = useMemo(() => groupByParent(subtasks), [subtasks]);

  useEffect(() => {
    const unsubs = [
      subscribeToGoals(setGoals),
      subscribeToTasks(null, setRawTasks),
      subscribeToSubtasks(null, setSubtasks),
      subscribeToLists(setLists),
      subscribeToAreas(setAreas),
      subscribeToContacts(setContacts),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(rawTasks, lists, getKey).then((r) => { if (!cancelled) setTasks(r); });
    return () => { cancelled = true; };
  }, [rawTasks, lists, getKey]);

  /**
   * `useOpenTask` e não um `find` directo: fechar a tarefa dentro do modal
   * tira-a da lista de passos por dar, e o modal desmontava-se a meio da
   * edição — como se a acção tivesse corrido mal, quando tinha corrido bem.
   */
  const openTask = useOpenTask(tasks, openTaskId);

  const open = useMemo(() => goals.filter((m) => !isClosed(m)), [goals]);
  const closed = useMemo(() => goals.filter(isClosed).sort(byClosedAt), [goals]);
  const counts = useMemo(() => countSituations(goals, tasks), [goals, tasks]);

  const grouped = useMemo(() => {
    const by = new Map<GoalSituation, Goal[]>();
    for (const m of open) {
      const s = situationOf(m, tasks);
      by.set(s, [...(by.get(s) ?? []), m]);
    }
    for (const list of by.values()) list.sort(byDeadlineThenOrder);
    return by;
  }, [open, tasks]);

  /**
   * O aviso conta só os que estão COMIGO, e não o total.
   *
   * O total não é uma escolha minha — os objetivos chegam de fora, e avisar de
   * que são muitos é repreender por trabalho que não se pediu. O número em que
   * se pode mexer é o dos que têm um passo meu por dar.
   */
  const comigo = counts.comigo + counts["sem-proximo-passo"];

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = draft.name.trim();
    if (!name) return;
    const payload = { ...draft, name, reference: draft.reference.trim() || null };
    if (editingId) await updateGoal(editingId, payload);
    else await createGoal(payload);
    setDraft(EMPTY);
    setIsAdding(false);
    setEditingId(null);
  };

  const startEdit = (m: Goal) => {
    setEditingId(m.id);
    setDraft({
      name: m.name, why: m.why ?? "", horizon: m.horizon ?? null, areaId: m.areaId ?? null,
      dueDate: m.dueDate ?? null, requesterId: m.requesterId ?? null, reference: m.reference ?? "",
    });
    setIsAdding(true);
  };

  const remove = async (m: Goal) => {
    const { done, open: abertas } = tallyOf(m.id, tasks);
    const n = done + abertas;
    const aviso = n > 0
      ? `\n\n${n} ${n === 1 ? "tarefa aponta" : "tarefas apontam"} para este objetivo. Não ${n === 1 ? "é apagada" : "são apagadas"} — ${n === 1 ? "fica" : "ficam"} sem objetivo.`
      : "";
    if (!window.confirm(`Eliminar o objetivo "${m.name}"?${aviso}`)) return;
    await deleteGoal(m.id);
  };

  const frase = (["comigo", "espera", "por-clarificar"] as GoalSituation[])
    .filter((s) => counts[s] > 0)
    .map((s) => `${counts[s]} ${SITUATION_LABEL[s]}`)
    .join(" · ");

  const cardProps = (m: Goal) => ({
    goal: m,
    tasks,
    contacts,
    area: areas.find((a) => a.id === m.areaId),
    onEdit: () => startEdit(m),
    onRemove: () => remove(m),
    expanded: expandedId === m.id,
    onToggleExpand: () => setExpandedId((id) => (id === m.id ? null : m.id)),
    onOpenTask: setOpenTaskId,
  });

  return (
    <SubtasksContext.Provider value={subtasksByParent}>
    <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-10">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">Objetivos</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            O que está em aberto, e o passo que vem a seguir em cada um.
          </p>
        </div>
        {!isAdding && (
          <Button onClick={() => { setDraft(EMPTY); setIsAdding(true); }} className="shrink-0 gap-2">
            <Plus size={16} /> Novo objetivo
          </Button>
        )}
      </div>

      {/* A leitura de topo é uma frase, não um painel. */}
      {frase && (
        <p className="mb-5 text-sm text-slate-600 dark:text-slate-300">{frase}</p>
      )}

      {isAdding && (
        <div className="mb-4">
          <GoalForm
            draft={draft}
            setDraft={setDraft}
            areas={areas}
            contacts={contacts}
            editing={editingId != null}
            onSubmit={save}
            onCancel={() => { setIsAdding(false); setEditingId(null); setDraft(EMPTY); }}
          />
        </div>
      )}

      {/* Um convite, não uma repreensão. */}
      {comigo > 5 && (
        <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
          {comigo} objetivos à espera de um passo teu. Passar algum para "à espera" de quem o pode
          destravar não é desistir dele — é dizer onde está mesmo a bola.
        </p>
      )}

      {goals.length === 0 && !isAdding ? (
        <div className="rounded-xl border border-dashed border-slate-200 px-6 py-12 text-center dark:border-slate-700">
          <Target size={28} className="mx-auto mb-3 text-slate-300 dark:text-slate-600" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Ainda não há objetivos.<br />
            Um objetivo é uma coisa em aberto que tem de ser resolvida — não é um projeto
            nem uma tarefa grande. Os passos vão aparecendo.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {SECTIONS.map(({ key, title, hint }) => {
            const list = grouped.get(key) ?? [];
            if (list.length === 0) return null;
            const urgente = key === "sem-proximo-passo";
            return (
              <section key={key}>
                <h2 className={cn(
                  "ui-eyebrow",
                  urgente ? "text-amber-600 dark:text-amber-500" : "text-slate-400 dark:text-slate-500",
                )}>
                  {title} · {list.length}
                </h2>
                {hint && (
                  <p className="mb-3 mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>
                )}
                <div className={cn("space-y-3", !hint && "mt-3")}>
                  {list.map((m) => <GoalCard key={m.id} {...cardProps(m)} highlight={urgente} />)}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {openTask && (
        <TaskModal
          task={openTask}
          contacts={contacts}
          isOpen
          onClose={() => setOpenTaskId(null)}
        />
      )}

      {closed.length > 0 && (
        <details className="mt-8">
          <summary className="ui-eyebrow cursor-pointer text-slate-400 dark:text-slate-500">
            Fechados · {closed.length}
          </summary>
          <div className="mt-3 space-y-3">
            {closed.map((m) => <GoalCard key={m.id} {...cardProps(m)} />)}
          </div>
        </details>
      )}
    </div>
    </SubtasksContext.Provider>
  );
};

/* ------------------------------------------------------------------ */

/**
 * O formulário. Só o nome e o porquê estão à vista; prazo, quem pediu,
 * referência, horizonte e área vivem atrás de "mais campos".
 *
 * Criar um objetivo tem de custar uma linha de texto. Um formulário com sete
 * campos à frente no momento em que uma coisa acabou de chegar é o mesmo que
 * não a registar de todo.
 */
const GoalForm: React.FC<{
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft>>;
  areas: Area[];
  contacts: Contact[];
  editing: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}> = ({ draft, setDraft, areas, contacts, editing, onSubmit, onCancel }) => {
  // Aberto de início quando já há lá alguma coisa — a editar, esconder um
  // campo preenchido seria escondê-lo de quem o preencheu.
  const [expanded, setExpanded] = useState(
    () => draft.dueDate != null || draft.requesterId != null || !!draft.reference || draft.horizon != null || draft.areaId != null,
  );
  const requester = contacts.find((c) => c.id === draft.requesterId);
  const prazo = draft.dueDate != null ? describeDeadline(draft.dueDate) : null;

  return (
    <form onSubmit={onSubmit} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="ass-nome" className="ui-eyebrow mb-1.5 block">O objetivo</label>
          <input
            id="ass-nome"
            autoFocus
            value={draft.name}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            placeholder="Ex: Parecer sobre o regulamento do S600"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
          />
        </div>

        <div>
          <label htmlFor="ass-porque" className="ui-eyebrow mb-1.5 flex items-baseline gap-1.5">
            Porquê
            <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-slate-500">
              fica sempre à vista
            </span>
          </label>
          <textarea
            id="ass-porque"
            rows={2}
            value={draft.why}
            onChange={(e) => setDraft((d) => ({ ...d, why: e.target.value }))}
            placeholder="O que muda quando isto estiver conseguido, ou ao que vem se foi pedido"
            className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
          />
        </div>

        {!expanded ? (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="flex items-center gap-1.5 self-start text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <ChevronDown size={13} /> Prazo, quem pediu, referência…
          </button>
        ) : (
          <div className="flex flex-col gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="ui-eyebrow mb-1.5 flex items-baseline gap-1.5">
                  Prazo
                  <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-slate-500">
                    uma data a sério
                  </span>
                </div>
                <DatePicker value={draft.dueDate} onChange={(v) => setDraft((d) => ({ ...d, dueDate: v }))}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-left outline-none hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600"
                  >
                    <CalendarClock size={13} className="shrink-0 text-slate-400" />
                    <span className={cn("truncate", !prazo && "text-slate-400 dark:text-slate-500")}>
                      {prazo ? prazo.text : "Sem prazo"}
                    </span>
                  </button>
                </DatePicker>
              </div>

              <div>
                <div className="ui-eyebrow mb-1.5 flex items-baseline gap-1.5">
                  Quem pediu
                  <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-slate-500">opcional</span>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-left outline-none hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600"
                    >
                      <UserRound size={13} className="shrink-0 text-slate-400" />
                      <span className={cn("truncate", !requester && "text-slate-400 dark:text-slate-500")}>
                        {requester?.name ?? "Ninguém — fui eu"}
                      </span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="max-h-72 w-64 overflow-y-auto">
                    <DropdownMenuItem onClick={() => setDraft((d) => ({ ...d, requesterId: null }))}>
                      <span className="text-slate-500 dark:text-slate-400">Ninguém — fui eu</span>
                    </DropdownMenuItem>
                    {contacts.map((c) => (
                      <DropdownMenuItem key={c.id} onClick={() => setDraft((d) => ({ ...d, requesterId: c.id }))}>
                        <span className="truncate">{c.name}</span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            <div>
              <label htmlFor="ass-ref" className="ui-eyebrow mb-1.5 flex items-baseline gap-1.5">
                Referência
                <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-slate-500">
                  o objetivo do email, o número do processo
                </span>
              </label>
              <input
                id="ass-ref"
                value={draft.reference}
                onChange={(e) => setDraft((d) => ({ ...d, reference: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="ui-eyebrow mb-1.5 flex items-baseline gap-1.5">
                  Horizonte
                  <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-slate-500">
                    para o que é escolha minha
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Chip active={draft.horizon == null} onClick={() => setDraft((d) => ({ ...d, horizon: null }))}>
                    nenhum
                  </Chip>
                  {HORIZONS.map((h) => (
                    <Chip key={h} active={draft.horizon === h} onClick={() => setDraft((d) => ({ ...d, horizon: h }))}>
                      {HORIZON_LABEL[h]}
                    </Chip>
                  ))}
                </div>
              </div>

              {areas.length > 0 && (
                <div>
                  <div className="ui-eyebrow mb-1.5 flex items-baseline gap-1.5">
                    Área
                    <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-slate-500">opcional</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <Chip active={!draft.areaId} onClick={() => setDraft((d) => ({ ...d, areaId: null }))}>
                      nenhuma
                    </Chip>
                    {areas.map((a) => (
                      <Chip key={a.id} active={draft.areaId === a.id} onClick={() => setDraft((d) => ({ ...d, areaId: a.id }))}>
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: a.color }} />
                        {a.name}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
          <Button type="submit" disabled={!draft.name.trim()}>{editing ? "Guardar" : "Criar objetivo"}</Button>
        </div>
      </div>
    </form>
  );
};

const Chip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({ active, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-2xs font-semibold transition-colors",
      active
        ? "bg-slate-900 text-white dark:bg-slate-50 dark:text-slate-900"
        : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700",
    )}
  >
    {children}
  </button>
);

/* ------------------------------------------------------------------ */

const GoalCard: React.FC<{
  goal: Goal;
  tasks: Task[];
  contacts: Contact[];
  area?: Area;
  highlight?: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onOpenTask: (id: string) => void;
  onEdit: () => void;
  onRemove: () => void;
}> = ({ goal, tasks, contacts, area, highlight, expanded, onToggleExpand, onOpenTask, onEdit, onRemove }) => {
  const passos = openStepsOf(goal.id, tasks);
  const feitos = doneStepsOf(goal.id, tasks);
  const next = passos[0];
  const { done, open } = tallyOf(goal.id, tasks);
  const fechado = isClosed(goal);
  const prazo = goal.dueDate != null && !fechado ? describeDeadline(goal.dueDate) : null;
  const requester = contacts.find((c) => c.id === goal.requesterId);
  const waitingOn = contacts.find((c) => c.id === goal.waitingOnId);

  const patch = (data: Partial<Goal>) => updateGoal(goal.id, data).catch(console.error);

  return (
    // `group` é o que faz o `ui-hover-reveal` dos botões funcionar: sem ele a
    // regra `.group:hover &` nunca casa e eles ficam a opacity 0 para sempre,
    // o que tornava "editar", "eliminar" e "ficar à espera" inalcançáveis no
    // computador. No telemóvel apareciam à mesma — o utilitário só esconde sob
    // `@media (hover: hover)` — e foi por isso que passou despercebido.
    <section className={cn(
      "group rounded-2xl border bg-white p-4 dark:bg-slate-900",
      fechado && "border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/50",
      !fechado && highlight && "border-amber-300 dark:border-amber-500/40",
      !fechado && !highlight && "border-slate-200 dark:border-slate-800",
    )}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className={cn(
            "break-words text-base font-semibold",
            fechado ? "text-slate-500 dark:text-slate-400" : "text-slate-900 dark:text-slate-50",
            goal.status === "conseguido" && "line-through",
          )}>
            {goal.name}
          </h3>

          {/* O porquê sempre à vista, e nunca dobrado. */}
          {goal.why?.trim() && (
            <p className="mt-1 break-words text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              {goal.why}
            </p>
          )}

          {/* O prazo tem linha própria: é a única coisa aqui que não foi
              decidida por quem está a ler, e misturá-la com as etiquetas
              perdia-a no meio delas. */}
          {prazo && (
            <p className={cn(
              "mt-2 flex items-center gap-1.5 text-xs font-medium",
              prazo.tone === "calm"
                ? "text-slate-500 dark:text-slate-400"
                : "text-amber-700 dark:text-amber-500",
            )}>
              <CalendarClock size={13} className="shrink-0" />
              {prazo.text}
            </p>
          )}

          {goal.status === "espera" && (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <Clock3 size={13} className="shrink-0 text-slate-400" />
              à espera de {waitingOn ? waitingOn.name : "alguém"}
              {goal.waitingSince != null && (
                <span className="font-normal text-slate-400 dark:text-slate-500">
                  · {describeWaiting(goal.waitingSince)}
                </span>
              )}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-slate-400 dark:text-slate-500">
            {goal.horizon && <span>{HORIZON_LABEL[goal.horizon]}</span>}
            {requester && <span>pedido por {requester.name}</span>}
            {area && (
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: area.color }} />
                {area.name}
              </span>
            )}
            {goal.reference && <span className="truncate" title={goal.reference}>{goal.reference}</span>}
            {/* As provas. */}
            {done > 0 && <span>{done} {done === 1 ? "passo dado" : "passos dados"}</span>}
            {open > 0 && <span>{open} por dar</span>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!fechado && (
            <>
              {goal.status === "espera" ? (
                <button
                  type="button"
                  onClick={() => patch({ status: "aberto" })}
                  title="A bola voltou para mim"
                  aria-label="A bola voltou para mim"
                  className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                >
                  <Undo2 size={14} />
                </button>
              ) : (
                <WaitPicker contacts={contacts} onPick={(id) => patch({ status: "espera", waitingOnId: id })} />
              )}
              <button
                type="button"
                onClick={() => patch({ status: "conseguido" })}
                title="Dar por conseguido"
                aria-label="Dar por conseguido"
                className="rounded-md p-2 text-slate-400 hover:bg-green-50 hover:text-green-700 dark:hover:bg-green-500/10 dark:hover:text-green-400"
              >
                <Check size={14} />
              </button>
            </>
          )}
          {fechado && (
            <button
              type="button"
              onClick={() => patch({ status: "aberto" })}
              title="Voltar a abrir"
              aria-label="Voltar a abrir"
              className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <Undo2 size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Editar "${goal.name}"`}
            className="ui-hover-reveal rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <Pencil size={14} />
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Eliminar "${goal.name}"`}
            className="ui-hover-reveal rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {!fechado && (
        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          {next ? (
            <StepList
              goal={goal}
              passos={passos}
              feitos={feitos}
              aberto={expanded}
              onToggle={onToggleExpand}
              onOpenTask={onOpenTask}
            />
          ) : goal.status === "espera" ? null : (
            <>
              <FirstStep goal={goal} virgem={done + open === 0} />
              {/* Sem próximo passo, a lista de passos não existe — mas as
                  provas do que já se fez têm de continuar a ser alcançáveis,
                  senão fechar o último passo escondia o histórico todo do
                  objetivo e não havia por onde reabrir nenhum. */}
              <DoneSteps feitos={feitos} onOpenTask={onOpenTask} />
            </>
          )}

          <StatusNote goal={goal} />
        </div>
      )}
    </section>
  );
};

/**
 * O próximo passo em destaque — e, atrás de um clique, o resto do plano.
 *
 * DUAS COISAS AO MESMO TEMPO, e é de propósito. Fechado, o cartão mostra UM
 * passo: ver seis coisas por fazer onde se queria ver a próxima é exactamente o
 * peso que esta vista existe para não criar. Aberto, mostra tudo o que já está
 * montado para este objetivo, porque um objetivo também serve para dar contexto
 * a uma série de tarefas — e não se pode dar contexto escondendo a série.
 *
 * O que nunca acontece é o meio-termo antigo: escolher um de seis sem dizer que
 * havia seis. Um ecrã que esconde a própria escolha ensina a não confiar nele.
 *
 * ARRASTAR PARA O TOPO é o gesto que põe um passo à frente. Chegou a haver um
 * campo `nextStepId` para o fixar por um botão; foi deitado fora, porque as duas
 * coisas dizem o mesmo e ter dois gestos para uma intenção é ensinar duas
 * maneiras de fazer o mesmo.
 */
const StepList: React.FC<{
  goal: Goal;
  passos: Task[];
  feitos: Task[];
  aberto: boolean;
  onToggle: () => void;
  onOpenTask: (id: string) => void;
}> = ({ goal, passos, feitos, aberto, onToggle, onOpenTask }) => {
  /**
   * A ordem local enquanto a gravação não volta.
   *
   * O poll é de 5 segundos: sem isto, um passo arrastado voltava visivelmente
   * ao sítio antigo e só depois assentava no novo. Fica a valer até a lista que
   * chega do servidor já vir na ordem que pedimos.
   */
  const [ordem, setOrdem] = useState<Task[] | null>(null);
  const mostrados = ordem ?? passos;

  useEffect(() => {
    if (!ordem) return;
    const iguais = passos.length === ordem.length && passos.every((t, i) => t.id === ordem[i].id);
    if (iguais) setOrdem(null);
  }, [passos, ordem]);

  const arrastou = (r: DropResult) => {
    if (!r.destination || r.destination.index === r.source.index) return;
    const novos = reorderSteps(mostrados, r.source.index, r.destination.index);
    const porId = new Map(novos.map((n) => [n.id, n.goalOrder]));
    setOrdem(novos.map((n) => {
      const t = mostrados.find((x) => x.id === n.id)!;
      return { ...t, goalOrder: n.goalOrder };
    }));
    // Todos, e não só o que se mexeu: ver `reorderSteps`.
    Promise.all(novos.map((n) => updateTask(n.id, { goalOrder: porId.get(n.id) }))).catch(console.error);
  };

  const [primeiro] = mostrados;

  return (
    <div>
      <div className="flex items-start gap-2">
        <ArrowRight size={13} className="mt-0.5 shrink-0 text-blue-500 dark:text-blue-400" />
        <div className="min-w-0 flex-1">
          <div className="ui-eyebrow text-slate-400 dark:text-slate-500">A seguir</div>
          <p className="break-words text-sm text-slate-700 dark:text-slate-200">{primeiro?.title}</p>
          <button
            type="button"
            onClick={onToggle}
            className="mt-1 flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
          >
            <ChevronDown size={12} className={cn("shrink-0 transition-transform", aberto && "rotate-180")} />
            {aberto
              ? "esconder as tarefas"
              : `${mostrados.length === 1 ? "ver a 1 tarefa" : `ver as ${mostrados.length} tarefas`}${feitos.length ? ` · ${feitos.length} ${feitos.length === 1 ? "feita" : "feitas"}` : ""}`}
          </button>
        </div>
      </div>

      {aberto && (
        <div className="mt-3 border-l border-slate-100 pl-3 dark:border-slate-800">
          <DragDropContext onDragEnd={arrastou}>
            <Droppable droppableId={`goal-${goal.id}`}>
              {(drop) => (
                <div ref={drop.innerRef} {...drop.droppableProps} className="space-y-0.5">
                  {mostrados.map((t, i) => (
                    <Draggable key={t.id} draggableId={t.id} index={i}>
                      {(drag, snap) => (
                        // O `style` do dnd precisa do cast, como no ListView: o
                        // Radix aumenta o CSSProperties global com as suas
                        // custom properties e os dois tipos deixam de casar.
                        <div
                          ref={drag.innerRef}
                          {...drag.draggableProps}
                          style={drag.draggableProps.style as React.CSSProperties}
                          className={cn("rounded-md", snap.isDragging && "bg-white shadow-md dark:bg-slate-800")}
                        >
                          <StepRow task={t} primeiro={i === 0} onOpen={onOpenTask} dragHandleProps={drag.dragHandleProps} />
                        </div>
                      )}
                    </Draggable>
                  ))}
                  {drop.placeholder}
                </div>
              )}
            </Droppable>
          </DragDropContext>

          <NewStep goal={goal} />

          <DoneSteps feitos={feitos} onOpenTask={onOpenTask} />
        </div>
      )}
    </div>
  );
};

/** As provas: o que já se fez neste objetivo, dobrado e clicável. */
const DoneSteps: React.FC<{ feitos: Task[]; onOpenTask: (id: string) => void }> = ({ feitos, onOpenTask }) => {
  if (feitos.length === 0) return null;
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-xs text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300">
        {feitos.length} {feitos.length === 1 ? "já feita" : "já feitas"}
      </summary>
      <ul className="mt-1 space-y-0.5">
        {feitos.map((t) => (
          <li key={t.id} className="pl-6">
            <button
              type="button"
              onClick={() => onOpenTask(t.id)}
              className="min-w-0 break-words py-1 text-left text-sm text-slate-400 line-through hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
            >
              {t.title}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
};

/**
 * Uma tarefa do objetivo: pega de arrasto, fecho, data, e eliminar.
 *
 * A pega existe porque o `@hello-pangea/dnd` recusa iniciar um arrasto quando o
 * `mousedown` cai num elemento interactivo — e esta linha tem uma caixa de
 * fecho e um botão de eliminar. Sem pega própria, metade da linha não arrastava.
 *
 * A DATA está aqui porque "ver o que já está planeado" é metade da razão de
 * abrir isto: uma lista só de títulos diz que tarefas existem, não o que já
 * está marcado. E a etiqueta "plano de hoje" distingue o que foi escolhido
 * para hoje do que apenas calha vencer hoje.
 */
/** As subtarefas por tarefa, para o `StepRow` desenhar o anel sem que cada
 *  nível do meio as tenha de passar adiante. */
const SubtasksContext = React.createContext<Map<string, Task[]>>(new Map());

const StepRow: React.FC<{
  task: Task;
  primeiro: boolean;
  onOpen: (id: string) => void;
  dragHandleProps?: any;
}> = ({ task, primeiro, onOpen, dragHandleProps }) => {
  const subsByParent = React.useContext(SubtasksContext);
  const noPlanoDeHoje = dayBucket(task) === "plan";
  const estado = task.dueDate != null ? dueState(task.dueDate, task.status) : null;

  const eliminar = async () => {
    if (!window.confirm(`Eliminar a tarefa "${task.title}"?`)) return;
    await deleteTask(task.id).catch(console.error);
  };

  return (
    <div className="group/step -mx-1 flex items-start gap-2 rounded-md px-1 py-1 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60">
      <span
        {...dragHandleProps}
        aria-label={`Mudar a ordem de "${task.title}"`}
        className="mt-1 shrink-0 cursor-grab text-slate-300 hover:text-slate-500 active:cursor-grabbing dark:text-slate-600 dark:hover:text-slate-400"
      >
        <GripVertical size={13} />
      </span>

      <TaskCheckbox
        status={task.status}
        priority={task.priority}
        onToggle={() => updateTask(task.id, { status: task.status === "done" ? "pending" : "done" }).catch(console.error)}
        steps={stepsOf(task, subsByParent.get(task.id) ?? [])}
        className="mt-0.5 shrink-0"
      />

      {/* Num ecrã estreito a etiqueta passa para BAIXO do título, em vez de
          disputar a mesma linha com ele — o mesmo que o ListView faz com a sua
          tira de metadados, e pela mesma razão. Com `shrink-0` ao lado, a
          etiqueta ganhava sempre: num iPhone, "no plano de hoje" deixava ~120px
          para o título e partia-o em sete linhas. */}
      <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
        {/* Botão e não texto: é daqui que se edita a tarefa, e uma coisa em
            que se clica tem de o anunciar ao teclado e ao rato. Não interfere
            com o arrasto — esse tem pega própria. */}
        <button
          type="button"
          onClick={() => onOpen(task.id)}
          className={cn(
            "min-w-0 break-words text-left text-sm hover:underline",
            primeiro ? "font-medium text-slate-700 dark:text-slate-200" : "text-slate-500 dark:text-slate-400",
          )}
        >
          <ExecutoBadge task={task} />
          {task.title}
        </button>

        {(noPlanoDeHoje || (task.dueDate != null && estado)) && (
          <span className="flex shrink-0 items-center gap-1.5">
            {noPlanoDeHoje ? (
              <span className="ui-chip border border-blue-200 text-blue-600 dark:border-blue-500/30 dark:text-blue-400">
                plano de hoje
              </span>
            ) : (
              <span className={cn("ui-chip", dueChipClass[estado!])}>{formatDue(task.dueDate!)}</span>
            )}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={eliminar}
        aria-label={`Eliminar "${task.title}"`}
        className="shrink-0 rounded-md p-1 text-slate-300 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover/step:opacity-100 dark:text-slate-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
      >
        <Trash2 size={12} />
      </button>
    </div>
  );
};

/**
 * Criar uma tarefa sem sair do objetivo.
 *
 * Vai para a ENTRADA, como o primeiro passo. É onde se tria, e mandá-la já para
 * um espaço a partir daqui seria decidir por adivinhação em que espaço ela
 * devia viver. Nasce sem `goalOrder`, portanto entra no fim da ordem manual em
 * vez de saltar à frente do que alguém arrumou.
 */
const NewStep: React.FC<{ goal: Goal }> = ({ goal }) => {
  const [title, setTitle] = useState("");
  const busy = useRef(false);

  const submit = async () => {
    const value = title.trim();
    if (!value || busy.current) return;
    busy.current = true;
    setTitle("");
    try {
      await createTask({ title: value, listId: "inbox", order: Date.now(), goalId: goal.id });
    } catch (err) {
      console.error(err);
      setTitle(value);
    } finally {
      busy.current = false;
    }
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="mt-1 flex items-center gap-2 pl-1">
      <Plus size={13} className="shrink-0 text-slate-300 dark:text-slate-600" />
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => submit()}
        onKeyDown={(e) => { if (e.key === "Escape") setTitle(""); }}
        placeholder="Nova tarefa para este objetivo"
        aria-label={`Nova tarefa para ${goal.name}`}
        className="min-w-0 flex-1 bg-transparent py-1 text-sm outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500"
      />
    </form>
  );
};

/**
 * "À espera de quem?" — com a hipótese de não dizer.
 *
 * Obrigar a escolher um contacto para poder registar uma espera fazia perder a
 * informação que interessa (que a bola não está comigo) por falta de uma que
 * não interessa tanto (o nome exacto de quem a tem).
 */
const WaitPicker: React.FC<{ contacts: Contact[]; onPick: (id: string | null) => void }> = ({ contacts, onPick }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button
        type="button"
        title="Ficar à espera de alguém"
        aria-label="Ficar à espera de alguém"
        className="ui-hover-reveal rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
      >
        <Clock3 size={14} />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="max-h-72 w-60 overflow-y-auto">
      <DropdownMenuItem onClick={() => onPick(null)}>
        <span className="text-slate-500 dark:text-slate-400">Alguém — sem nome</span>
      </DropdownMenuItem>
      {contacts.map((c) => (
        <DropdownMenuItem key={c.id} onClick={() => onPick(c.id)}>
          <span className="truncate">{c.name}</span>
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>
);

/**
 * O ponto de situação: onde isto vai, em texto livre, editável no cartão.
 *
 * Guarda-se ao sair do campo, como as subtarefas — escrever uma linha e clicar
 * noutro sítio não pode perder o que se escreveu. A data ao lado responde "de
 * quando é esta leitura", e é o servidor que a carimba, só quando o texto muda.
 */
const StatusNote: React.FC<{ goal: Goal }> = ({ goal }) => {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(goal.note ?? "");
  const busy = useRef(false);

  // O poll de 5s não pode escrever por cima de uma nota a ser escrita.
  useEffect(() => { if (!editing) setText(goal.note ?? ""); }, [goal.note, editing]);

  const commit = async () => {
    setEditing(false);
    const next = text.trim();
    if (busy.current || next === (goal.note ?? "")) return;
    busy.current = true;
    try {
      await updateGoal(goal.id, { note: next || null });
    } catch (err) {
      console.error(err);
    } finally {
      busy.current = false;
    }
  };

  if (editing) {
    return (
      <textarea
        autoFocus
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Escape") { setText(goal.note ?? ""); setEditing(false); }
        }}
        placeholder="Onde isto vai — o que já se percebeu, o que falta saber"
        aria-label={`Ponto de situação de ${goal.name}`}
        className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-slate-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800/60 dark:placeholder:text-slate-500 dark:focus:bg-slate-800"
      />
    );
  }

  if (!goal.note) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="text-xs font-medium text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
      >
        + ponto de situação
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className="-mx-2 block w-full rounded-md px-2 py-1 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
    >
      <span className="ui-eyebrow text-slate-400 dark:text-slate-500">
        Ponto de situação
        {goal.noteAt != null && ` · ${describeWaiting(goal.noteAt)}`}
      </span>
      <span className="mt-0.5 block whitespace-pre-wrap break-words text-sm text-slate-600 dark:text-slate-300">
        {goal.note}
      </span>
    </button>
  );
};

/**
 * Um objetivo sem passo nenhum pede um, ali mesmo.
 *
 * O texto muda conforme a história: um objetivo que ainda não teve passo nenhum
 * é quase sempre uma coisa que acabou de chegar e cujo conteúdo ainda não se
 * conhece — aí a pergunta certa não é "o que vais fazer", é "o que precisas de
 * saber primeiro". Um que já andou e ficou sem passos é outra conversa.
 */
const FirstStep: React.FC<{ goal: Goal; virgem: boolean }> = ({ goal, virgem }) => {
  const [title, setTitle] = useState("");
  const [saved, setSaved] = useState(false);
  const busy = useRef(false);

  const submit = async () => {
    const value = title.trim();
    if (!value || busy.current) return;
    busy.current = true;
    setTitle("");
    try {
      await createTask({ title: value, listId: "inbox", order: Date.now(), goalId: goal.id });
      setSaved(true);
    } catch (err) {
      console.error(err);
      setTitle(value);
    } finally {
      busy.current = false;
    }
  };

  if (saved) {
    return (
      <p className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
        <Check size={13} className="shrink-0 text-green-600 dark:text-green-500" />
        Está na Entrada. É por aí que isto anda.
      </p>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <label className="ui-eyebrow mb-1.5 block text-slate-400 dark:text-slate-500">
        {virgem ? "O que precisas de saber primeiro?" : "E agora, qual é o próximo passo?"}
      </label>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => submit()}
        onKeyDown={(e) => { if (e.key === "Escape") setTitle(""); }}
        placeholder="Uma coisa concreta, que se possa fazer de uma assentada"
        aria-label={`Próximo passo de ${goal.name}`}
        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-slate-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800/60 dark:placeholder:text-slate-500 dark:focus:bg-slate-800"
      />
    </form>
  );
};
