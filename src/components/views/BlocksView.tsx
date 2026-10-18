import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Clock, Compass, GripVertical, Info, LayoutGrid, Plus, Trash2, Pencil } from "lucide-react";
import { DragDropContext, Draggable, Droppable, DropResult, useKeyboardSensor, useTouchSensor } from "@hello-pangea/dnd";
import { useTolerantMouseSensor } from "@/src/lib/dnd-mouse-sensor";
import { Block, List, Section, Task } from "@/src/types";
import { subscribeToBlocks, createBlock, updateBlock, deleteBlock, subscribeToTasks, subscribeToLists, subscribeToAllSections } from "@/src/lib/api";
import { blockCapacity, stillInBlock } from "@/src/lib/blocks";
import { Button } from "../ui/button";
import { cn } from "@/src/lib/utils";

/**
 * Os blocos do dia — os pedaços em que a agenda está dividida.
 *
 * Ficam numa página própria, ao lado das Áreas, pela mesma razão que elas: são
 * um vocabulário pequeno que se define uma vez e depois se usa noutro sítio. O
 * planeamento é para arrumar trabalho nos blocos, não para andar a mexer nos
 * blocos enquanto se arruma.
 */

const MINUTE_PRESETS = [15, 30, 45, 60, 90, 120];

/** Minutos como "1h30" — 180 lê-se pior do que 3h. */
export const formatMinutes = (minutes: number): string => {
  if (!minutes) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
};

interface Draft {
  name: string;
  totalMinutes: number;
  perTaskMinutes: number;
  instructions: string;
  /** Vazio quer dizer "nenhuma". */
  sectionId: string;
}

const EMPTY: Draft = { name: "", totalMinutes: 90, perTaskMinutes: 15, instructions: "", sectionId: "" };

export const BlocksView = () => {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [lists, setLists] = useState<List[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubs = [
      subscribeToBlocks(setBlocks),
      subscribeToTasks(null, setTasks),
      subscribeToLists(setLists),
      subscribeToAllSections(setSections),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  /** "Principal / Focar", para o seletor e para a lista de blocos. */
  const sectionLabel = (sectionId: string | null | undefined) => {
    const s = sections.find((x) => x.id === sectionId);
    if (!s) return null;
    const l = lists.find((x) => x.id === s.listId);
    return l ? `${l.name} / ${s.name}` : s.name;
  };
  // As secções agrupadas por espaço, pela ordem da barra lateral. Uma secção
  // pode estar em vários blocos — o planeamento enche-os pela ordem da lista
  // abaixo —, e o seletor diz em que outros já está.
  const sectionGroups = useMemo(() => {
    return lists
      .filter((l) => l.id !== "inbox")
      .map((l) => ({
        list: l,
        sections: sections.filter((s) => s.listId === l.id).sort((a, b) => a.order - b.order),
      }))
      .filter((g) => g.sections.length > 0);
  }, [lists, sections]);
  const blocksUsing = (sectionId: string) => blocks.filter((b) => b.sectionId === sectionId && b.id !== editingId);

  /**
   * Arrastar muda a ordem dos blocos — a mesma que o Hoje mostra e que o
   * planeamento usa para encher, por ordem, os blocos de uma mesma secção.
   * Reescreve a ordem só dos que mudaram, com números seguidos.
   */
  const onDragEnd = (r: DropResult) => {
    if (!r.destination || r.destination.index === r.source.index) return;
    const next = [...blocks];
    const [moved] = next.splice(r.source.index, 1);
    next.splice(r.destination.index, 0, moved);
    const renumbered = next.map((b, i) => ({ ...b, order: i + 1 }));
    setBlocks(renumbered);
    for (const b of renumbered) {
      if (blocks.find((x) => x.id === b.id)?.order !== b.order) updateBlock(b.id, { order: b.order }).catch(console.error);
    }
  };

  const usage = useMemo(() => {
    // `stillInBlock` e não `task.blockId`: a coluna sobrevive ao dia, e contá-la
    // em cru fazia esta página anunciar tarefas arrumadas em blocos onde já não
    // havia nada — ver a explicação em src/lib/blocks.ts.
    const dayStart = new Date().setHours(0, 0, 0, 0);
    const counts = new Map<string, number>();
    for (const task of tasks) {
      if (!stillInBlock(task, dayStart)) continue;
      counts.set(task.blockId!, (counts.get(task.blockId!) ?? 0) + 1);
    }
    return counts;
  }, [tasks]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = draft.name.trim();
    if (!name) return;
    const payload = { ...draft, name, sectionId: draft.sectionId || null };
    try {
      if (editingId) await updateBlock(editingId, payload);
      else await createBlock(payload);
    } catch (err: any) {
      // O servidor recusa uma secção que já está noutro bloco (dois separadores
      // abertos podem chegar aqui à mesma).
      setError(err?.message || "Não foi possível guardar o bloco.");
      return;
    }
    setError(null);
    setDraft(EMPTY);
    setIsAdding(false);
    setEditingId(null);
  };

  const startEdit = (block: Block) => {
    setEditingId(block.id);
    setDraft({ name: block.name, totalMinutes: block.totalMinutes, perTaskMinutes: block.perTaskMinutes, instructions: block.instructions ?? "", sectionId: block.sectionId ?? "" });
    setIsAdding(true);
  };

  const cancel = () => { setIsAdding(false); setEditingId(null); setDraft(EMPTY); setError(null); };

  const remove = async (block: Block) => {
    const count = usage.get(block.id) ?? 0;
    const warning = count > 0
      ? `\n\n${count} ${count === 1 ? "tarefa está arrumada" : "tarefas estão arrumadas"} neste bloco. Não ${count === 1 ? "é apagada" : "são apagadas"} — ${count === 1 ? "fica" : "ficam"} sem bloco.`
      : "";
    if (!window.confirm(`Eliminar o bloco "${block.name}"?${warning}`)) return;
    await deleteBlock(block.id);
  };

  const form = (
    <form onSubmit={save} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="bloco-nome" className="ui-eyebrow mb-1.5 block">Nome</label>
          <input
            id="bloco-nome"
            autoFocus
            value={draft.name}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            placeholder="Ex: Manhã, Tarde, Fim do dia"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <MinutesField
            label="Duração total"
            hint="quanto tempo o bloco tem"
            value={draft.totalMinutes}
            onChange={(v) => setDraft((d) => ({ ...d, totalMinutes: v }))}
          />
          <MinutesField
            label="Por tarefa"
            hint="o que se conta por cada uma"
            value={draft.perTaskMinutes}
            onChange={(v) => setDraft((d) => ({ ...d, perTaskMinutes: v }))}
          />
        </div>

        <div>
          <label htmlFor="bloco-seccao" className="ui-eyebrow mb-1.5 flex items-baseline gap-1.5">
            Secção
            <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-slate-500">
              no planeamento, o «+» põe as tarefas desta secção aqui — com vários blocos, pela ordem, até cada um encher
            </span>
          </label>
          <select
            id="bloco-seccao"
            value={draft.sectionId}
            onChange={(e) => setDraft((d) => ({ ...d, sectionId: e.target.value }))}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
          >
            <option value="">Nenhuma</option>
            {sectionGroups.map(({ list, sections: secs }) => (
              <optgroup key={list.id} label={list.name}>
                {secs.map((s) => {
                  const others = blocksUsing(s.id);
                  return (
                    <option key={s.id} value={s.id}>
                      {s.name}{others.length ? ` — também em ${others.map((b) => `«${b.name}»`).join(", ")}` : ""}
                    </option>
                  );
                })}
              </optgroup>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="bloco-instr" className="ui-eyebrow mb-1.5 flex items-baseline gap-1.5">
            Instruções
            <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-slate-500">
              como executar este bloco
            </span>
          </label>
          <textarea
            id="bloco-instr"
            rows={3}
            value={draft.instructions}
            onChange={(e) => setDraft((d) => ({ ...d, instructions: e.target.value }))}
            placeholder="Ex: telefone em silêncio, email fechado. Uma tarefa de cada vez."
            className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
          />
        </div>

        {/* A conta feita à frente de quem a configura: é isto que o
            planeamento vai usar para dizer se o bloco está cheio. */}
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
          {draft.perTaskMinutes > 0 && draft.totalMinutes > 0
            ? <>Cabem <strong className="text-slate-900 dark:text-slate-50">{Math.floor(draft.totalMinutes / draft.perTaskMinutes)}</strong> tarefas em {formatMinutes(draft.totalMinutes)}.</>
            : "Preenche as duas durações para saber quantas tarefas cabem."}
        </p>

        {error && <p className="text-sm text-amber-700 dark:text-amber-500">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={cancel}>Cancelar</Button>
          <Button type="submit" disabled={!draft.name.trim()}>{editingId ? "Guardar" : "Criar bloco"}</Button>
        </div>
      </div>
    </form>
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-10">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">Blocos</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Os pedaços em que o teu dia está dividido. No planeamento, as tarefas são arrumadas neles.
          </p>
        </div>
        {!isAdding && (
          <Button onClick={() => { setDraft(EMPTY); setIsAdding(true); }} className="shrink-0 gap-2">
            <Plus size={16} /> Novo bloco
          </Button>
        )}
      </div>

      {isAdding && <div className="mb-4">{form}</div>}

      {blocks.length === 0 && !isAdding ? (
        <div className="rounded-xl border border-dashed border-slate-200 px-6 py-12 text-center dark:border-slate-700">
          <Clock size={28} className="mx-auto mb-3 text-slate-300 dark:text-slate-600" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Ainda não há blocos.<br />
            Cria um por cada pedaço do dia que reservas na agenda.
          </p>
        </div>
      ) : (
        // Sensor próprio, como no resto da app: 12px de tolerância antes de um
        // clique virar arrasto (ver dnd-mouse-sensor).
        <DragDropContext onDragEnd={onDragEnd} enableDefaultSensors={false} sensors={[useTolerantMouseSensor, useKeyboardSensor, useTouchSensor]}>
        <Droppable droppableId="blocos">
          {(dropProvided) => (
        <div ref={dropProvided.innerRef} {...dropProvided.droppableProps} className="flex flex-col gap-2">
          {blocks.map((block, index) => {
            const capacity = blockCapacity(block);
            const used = usage.get(block.id) ?? 0;
            return (
              <Draggable key={block.id} draggableId={block.id} index={index}>
                {(dragProvided, dragSnapshot) => (
              <div
                ref={dragProvided.innerRef}
                {...dragProvided.draggableProps}
                style={dragProvided.draggableProps.style as React.CSSProperties}
                data-block-row={block.name}
                className={cn(
                  "group flex items-center gap-3 rounded-xl border border-slate-200 bg-white py-3 pl-2 pr-4 dark:border-slate-800 dark:bg-slate-900",
                  editingId === block.id && "opacity-40",
                  dragSnapshot.isDragging && "shadow-lg ring-1 ring-slate-200 dark:ring-slate-700",
                )}
              >
                <span
                  {...dragProvided.dragHandleProps}
                  aria-label={`Mudar a ordem de "${block.name}"`}
                  title="Arrastar para mudar a ordem"
                  className="shrink-0 cursor-grab rounded p-1 text-slate-300 hover:text-slate-500 active:cursor-grabbing dark:text-slate-600 dark:hover:text-slate-400"
                >
                  <GripVertical size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{block.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span>{formatMinutes(block.totalMinutes)} no total</span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span>{formatMinutes(block.perTaskMinutes)} por tarefa</span>
                    {capacity > 0 && (
                      <>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span>cabem {capacity}</span>
                      </>
                    )}
                    {sectionLabel(block.sectionId) && (
                      <>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="flex items-center gap-1"><LayoutGrid size={11} /> {sectionLabel(block.sectionId)}</span>
                      </>
                    )}
                    {block.instructions?.trim() && (
                      <>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="flex items-center gap-1"><Info size={11} /> com instruções</span>
                      </>
                    )}
                    {used > 0 && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-2xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {used} {used === 1 ? "arrumada" : "arrumadas"}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => startEdit(block)}
                    aria-label={`Editar "${block.name}"`}
                    className="ui-hover-reveal rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(block)}
                    aria-label={`Eliminar "${block.name}"`}
                    className="ui-hover-reveal rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                  >
                    <Trash2 size={14} />
                  </button>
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
        </DragDropContext>
      )}

      {blocks.length > 0 && (
        <Link
          to="/planear"
          className="mt-6 inline-flex items-center gap-1.5 text-sm text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-50"
        >
          <Compass size={14} /> Ir planear o dia
        </Link>
      )}
    </div>
  );
};

/** Um campo de minutos com atalhos: escrever "90" à mão é sempre possível. */
const MinutesField: React.FC<{
  label: string;
  hint: string;
  value: number;
  onChange: (value: number) => void;
}> = ({ label, hint, value, onChange }) => (
  <div>
    <div className="ui-eyebrow mb-1.5 flex items-baseline gap-1.5">
      {label} <span className="font-normal normal-case tracking-normal text-slate-400 dark:text-slate-500">{hint}</span>
    </div>
    <div className="flex items-center gap-2">
      <input
        type="number"
        min={0}
        step={5}
        value={value || ""}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        aria-label={`${label} em minutos`}
        className="w-20 rounded-lg border border-slate-200 px-2.5 py-2 text-sm tabular-nums outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
      />
      <span className="text-xs text-slate-400 dark:text-slate-500">min</span>
    </div>
    <div className="mt-2 flex flex-wrap gap-1">
      {MINUTE_PRESETS.map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => onChange(m)}
          className={cn(
            "rounded-md px-2 py-1 text-2xs font-semibold transition-colors",
            value === m
              ? "bg-slate-900 text-white dark:bg-slate-50 dark:text-slate-900"
              : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700",
          )}
        >
          {formatMinutes(m)}
        </button>
      ))}
    </div>
  </div>
);
