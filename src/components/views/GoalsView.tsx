import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Pause, Play, Plus, Target, Trash2, Undo2 } from "lucide-react";
import { Area, Goal, GoalHorizon, GoalStatus, List, Task } from "@/src/types";
import {
  createGoal, createTask, deleteGoal, subscribeToAreas, subscribeToGoals,
  subscribeToLists, subscribeToTasks, updateGoal,
} from "@/src/lib/api";
import { HORIZON_LABEL, HORIZONS, STATUS_LABEL, byReadingOrder, isClosed, nextStepOf, tallyOf } from "@/src/lib/goals";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay } from "@/src/lib/task-crypto";
import { Button } from "../ui/button";
import { cn } from "@/src/lib/utils";

/**
 * Objetivos.
 *
 * O que esta vista é: "o que vem a seguir em cada coisa que me importa".
 * O que ela NÃO é: "os meus objetivos e a percentagem de cada um".
 *
 * Três decisões que vêm daí:
 *
 *  - O porquê está sempre à vista, por baixo do nome. É o que reacende o
 *    interesse que criou o objetivo, e é o interesse que move — não a
 *    importância.
 *  - Cada objetivo mostra o PRÓXIMO PASSO. Sem uma acção concreta ao lado, um
 *    objetivo é uma declaração de intenções, e essas não movem ninguém.
 *  - Um objetivo sem tarefa nenhuma pede uma, ali mesmo. Deixá-lo a existir
 *    como intenção é a maneira de ele morrer em silêncio.
 *
 * E o que se mostra do passado são as PROVAS — quantas tarefas já lá foram —
 * e nunca há quanto tempo está parado. Uma lista do que não andou não produz
 * acção, produz fuga.
 */

const EMPTY = { name: "", why: "", horizon: "trimestre" as GoalHorizon, areaId: null as string | null };

export const GoalsView: React.FC = () => {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [rawTasks, setRawTasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [draft, setDraft] = useState(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const { getKey } = useEncryption();

  useEffect(() => {
    const unsubs = [
      subscribeToGoals(setGoals),
      subscribeToTasks(null, setRawTasks),
      subscribeToLists(setLists),
      subscribeToAreas(setAreas),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(rawTasks, lists, getKey).then((r) => { if (!cancelled) setTasks(r); });
    return () => { cancelled = true; };
  }, [rawTasks, lists, getKey]);

  const ordered = useMemo(() => [...goals].sort(byReadingOrder), [goals]);
  const open = ordered.filter((g) => !isClosed(g));
  const closed = ordered.filter(isClosed);
  const activos = open.filter((g) => g.status === "activo").length;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = draft.name.trim();
    if (!name) return;
    if (editingId) await updateGoal(editingId, { ...draft, name });
    else await createGoal({ ...draft, name });
    setDraft(EMPTY);
    setIsAdding(false);
    setEditingId(null);
  };

  const startEdit = (goal: Goal) => {
    setEditingId(goal.id);
    setDraft({ name: goal.name, why: goal.why ?? "", horizon: goal.horizon, areaId: goal.areaId ?? null });
    setIsAdding(true);
  };

  const remove = async (goal: Goal) => {
    const { done, open: abertas } = tallyOf(goal.id, tasks);
    const n = done + abertas;
    const aviso = n > 0
      ? `\n\n${n} ${n === 1 ? "tarefa aponta" : "tarefas apontam"} para este objetivo. Não ${n === 1 ? "é apagada" : "são apagadas"} — ${n === 1 ? "fica" : "ficam"} sem objetivo.`
      : "";
    if (!window.confirm(`Eliminar o objetivo "${goal.name}"?${aviso}`)) return;
    await deleteGoal(goal.id);
  };

  const form = (
    <form onSubmit={save} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="obj-nome" className="ui-eyebrow mb-1.5 block">O objetivo</label>
          <input
            id="obj-nome"
            autoFocus
            value={draft.name}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            placeholder="Ex: Migrar a rede do S600"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
          />
        </div>

        <div>
          <label htmlFor="obj-porque" className="ui-eyebrow mb-1.5 flex items-baseline gap-1.5">
            Porquê
            <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-slate-500">
              fica sempre à vista
            </span>
          </label>
          <textarea
            id="obj-porque"
            rows={2}
            value={draft.why}
            onChange={(e) => setDraft((d) => ({ ...d, why: e.target.value }))}
            placeholder="O que muda quando isto estiver feito?"
            className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <div className="ui-eyebrow mb-1.5">Horizonte</div>
            <div className="flex flex-wrap gap-1">
              {HORIZONS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, horizon: h }))}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-2xs font-semibold transition-colors",
                    draft.horizon === h
                      ? "bg-slate-900 text-white dark:bg-slate-50 dark:text-slate-900"
                      : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700",
                  )}
                >
                  {HORIZON_LABEL[h]}
                </button>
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
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, areaId: null }))}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-2xs font-semibold transition-colors",
                    !draft.areaId ? "bg-slate-900 text-white dark:bg-slate-50 dark:text-slate-900"
                      : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400",
                  )}
                >
                  nenhuma
                </button>
                {areas.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, areaId: a.id }))}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-2xs font-semibold transition-colors",
                      draft.areaId === a.id ? "bg-slate-900 text-white dark:bg-slate-50 dark:text-slate-900"
                        : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400",
                    )}
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: a.color }} />
                    {a.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => { setIsAdding(false); setEditingId(null); setDraft(EMPTY); }}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!draft.name.trim()}>{editingId ? "Guardar" : "Criar objetivo"}</Button>
        </div>
      </div>
    </form>
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-10">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">Objetivos</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            O porquê do trabalho, e o passo que vem a seguir em cada um.
          </p>
        </div>
        {!isAdding && (
          <Button onClick={() => { setDraft(EMPTY); setIsAdding(true); }} className="shrink-0 gap-2">
            <Plus size={16} /> Novo objetivo
          </Button>
        )}
      </div>

      {isAdding && <div className="mb-4">{form}</div>}

      {/* Um convite, não uma repreensão: a app não impede nada, só torna
          visível a escolha que é difícil de fazer sozinho. */}
      {activos > 5 && (
        <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
          {activos} objetivos a andar ao mesmo tempo. Pôr alguns em espera não é desistir deles — é dizer quais são os desta temporada.
        </p>
      )}

      {goals.length === 0 && !isAdding ? (
        <div className="rounded-xl border border-dashed border-slate-200 px-6 py-12 text-center dark:border-slate-700">
          <Target size={28} className="mx-auto mb-3 text-slate-300 dark:text-slate-600" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Ainda não há objetivos.<br />
            Um objetivo é o porquê de um conjunto de tarefas — não é uma tarefa grande.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {open.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              tasks={tasks}
              area={areas.find((a) => a.id === goal.areaId)}
              onEdit={() => startEdit(goal)}
              onRemove={() => remove(goal)}
            />
          ))}
        </div>
      )}

      {closed.length > 0 && (
        <details className="mt-8">
          <summary className="ui-eyebrow cursor-pointer text-slate-400 dark:text-slate-500">
            Arrumados · {closed.length}
          </summary>
          <div className="mt-3 space-y-3">
            {closed.map((goal) => (
              <GoalCard
                key={goal.id}
                goal={goal}
                tasks={tasks}
                area={areas.find((a) => a.id === goal.areaId)}
                onEdit={() => startEdit(goal)}
                onRemove={() => remove(goal)}
              />
            ))}
          </div>
        </details>
      )}
    </div>
  );
};

const GoalCard: React.FC<{
  goal: Goal;
  tasks: Task[];
  area?: Area;
  onEdit: () => void;
  onRemove: () => void;
}> = ({ goal, tasks, area, onEdit, onRemove }) => {
  const next = nextStepOf(goal.id, tasks);
  const { done, open } = tallyOf(goal.id, tasks);
  const fechado = isClosed(goal);

  const setStatus = (status: GoalStatus) => updateGoal(goal.id, { status }).catch(console.error);

  return (
    <section className={cn(
      "rounded-2xl border bg-white p-4 dark:bg-slate-900",
      fechado
        ? "border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/50"
        : "border-slate-200 dark:border-slate-800",
    )}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className={cn(
            "break-words text-base font-semibold",
            fechado ? "text-slate-500 dark:text-slate-400" : "text-slate-900 dark:text-slate-50",
            goal.status === "conseguido" && "line-through",
          )}>
            {goal.name}
          </h2>

          {/* O porquê sempre à vista, e nunca dobrado. */}
          {goal.why?.trim() && (
            <p className="mt-1 break-words text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              {goal.why}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-slate-400 dark:text-slate-500">
            <span>{HORIZON_LABEL[goal.horizon]}</span>
            {area && (
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: area.color }} />
                {area.name}
              </span>
            )}
            {goal.status !== "activo" && (
              <span className="ui-chip bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                {STATUS_LABEL[goal.status]}
              </span>
            )}
            {/* As provas. Nunca "parado há N semanas". */}
            {done > 0 && <span>{done} {done === 1 ? "tarefa já feita" : "tarefas já feitas"}</span>}
            {open > 0 && <span>{open} por fazer</span>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!fechado && (
            <>
              <button
                type="button"
                onClick={() => setStatus(goal.status === "activo" ? "espera" : "activo")}
                title={goal.status === "activo" ? "Pôr em espera" : "Voltar a pôr a andar"}
                aria-label={goal.status === "activo" ? "Pôr em espera" : "Voltar a pôr a andar"}
                className="ui-hover-reveal rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                {goal.status === "activo" ? <Pause size={14} /> : <Play size={14} />}
              </button>
              <button
                type="button"
                onClick={() => setStatus("conseguido")}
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
              onClick={() => setStatus("activo")}
              title="Voltar a pôr a andar"
              aria-label="Voltar a pôr a andar"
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
            <Target size={14} />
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
        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          {next ? (
            <div className="flex items-start gap-2">
              <ArrowRight size={13} className="mt-0.5 shrink-0 text-blue-500 dark:text-blue-400" />
              <div className="min-w-0">
                <div className="ui-eyebrow text-slate-400 dark:text-slate-500">A seguir</div>
                <p className="break-words text-sm text-slate-700 dark:text-slate-200">{next.title}</p>
              </div>
            </div>
          ) : (
            <FirstStep goal={goal} />
          )}
        </div>
      )}
    </section>
  );
};

/**
 * Um objetivo sem nenhuma tarefa pede uma, ali mesmo.
 *
 * A alternativa era deixá-lo a existir como intenção — e uma intenção sem
 * primeiro passo é exactamente a forma que um objetivo tem de morrer em
 * silêncio. A tarefa vai para a Entrada, já a apontar para o objetivo.
 */
const FirstStep: React.FC<{ goal: Goal }> = ({ goal }) => {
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
        Está na Entrada. É por aí que isto começa.
      </p>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <label className="ui-eyebrow mb-1.5 block text-slate-400 dark:text-slate-500">
        Qual é o primeiro passo?
      </label>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => submit()}
        onKeyDown={(e) => { if (e.key === "Escape") setTitle(""); }}
        placeholder="Uma coisa concreta, que se possa fazer de uma assentada"
        aria-label={`Primeiro passo de ${goal.name}`}
        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-slate-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800/60 dark:placeholder:text-slate-500 dark:focus:bg-slate-800"
      />
    </form>
  );
};
