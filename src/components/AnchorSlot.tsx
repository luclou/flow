import React, { useMemo, useState } from "react";
import { Anchor, Check, Search } from "lucide-react";
import { Task } from "@/src/types";
import { cn } from "@/src/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/src/components/ui/popover";
import { ExecutoBadge } from "@/src/components/ExecutoBadge";
import { DeadlineChip } from "@/src/components/DeadlineChip";
import { SubtaskHint } from "@/src/components/SubtaskHint";

/**
 * O lugar da âncora, no topo do plano: um só, para a tarefa que tem MESMO de
 * acontecer no dia. Vem preenchido com a proposta (a primeira da ordem das
 * candidatas) e troca-se com "Trocar" — a lista que se abre é a mesma ordem,
 * para a escolha óbvia estar à cabeça.
 */
export const AnchorSlot: React.FC<{
  anchor: Task | null;
  /** As subtarefas da âncora, para mostrar o próximo passo. */
  subtasks: Task[];
  /** "hoje" ou "amanhã" — o dia que se está a planear. */
  dayLabel: string;
  placeOf: (task: Task) => string;
  choices: Task[];
  onChoose: (task: Task) => void;
  onOpen: (task: Task) => void;
}> = ({ anchor, subtasks, dayLabel, placeOf, choices, onChoose, onOpen }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const q = fold(query.trim());
    return (q ? choices.filter((t) => fold(t.title).includes(q)) : choices).slice(0, 40);
  }, [choices, query]);

  return (
    <div
      className="rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-sm dark:border-amber-500/40 dark:bg-amber-500/10"
      aria-label="Âncora do dia"
      data-anchor-slot=""
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
          <Anchor size={13} aria-hidden /> O que tem mesmo de acontecer {dayLabel}?
        </p>
        <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQuery(""); }}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-500/20"
            >
              {anchor ? "Trocar" : "Escolher"}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-0">
            <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
              <Search size={13} className="shrink-0 text-slate-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Procurar uma tarefa…"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
              />
            </div>
            <ul className="max-h-80 overflow-y-auto py-1">
              {shown.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">Nada com esse nome.</li>}
              {shown.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => { onChoose(t); setOpen(false); setQuery(""); }}
                    className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span className="mt-0.5 w-3.5 shrink-0">{anchor?.id === t.id && <Check size={14} className="text-amber-600" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm text-slate-800 dark:text-slate-100">{t.title}</span>
                      <span className="block truncate text-2xs text-slate-400 dark:text-slate-500">{placeOf(t)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      </div>

      {anchor ? (
        // Um div e não um <button>: o passo seguinte, por baixo, é desenhado
        // pelo SubtaskHint, e um botão não pode conter outro.
        <div
          role="button"
          tabIndex={0}
          onClick={() => onOpen(anchor)}
          onKeyDown={(e) => { if (e.key === "Enter") onOpen(anchor); }}
          className="mt-2 block w-full cursor-pointer text-left"
          title="Abrir a tarefa"
        >
          <span className={cn(
            "block break-words text-base font-semibold text-slate-900 dark:text-slate-50",
            anchor.status === "done" && "text-slate-400 line-through dark:text-slate-500",
          )}>
            <ExecutoBadge task={anchor} />
            {anchor.title}
          </span>
          {/* A mesma regra das candidatas e do plano: numa tarefa com passos,
              o que se protege no dia é o próximo passo, e é ele que se vê. */}
          <SubtaskHint subtasks={subtasks} wrap quiet className="mt-1" />
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="ui-meta text-slate-500 dark:text-slate-400">{placeOf(anchor)}</span>
            <DeadlineChip task={anchor} />
          </span>
        </div>
      ) : (
        <p className="mt-2 text-sm text-amber-900/70 dark:text-amber-200/70">
          Ainda por escolher. Se o dia correr mal, que esta seja a que acontece.
        </p>
      )}
    </div>
  );
};
