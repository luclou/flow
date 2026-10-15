import React, { useMemo, useState } from "react";
import { Anchor, Check, Search } from "lucide-react";
import { Task } from "@/src/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/src/components/ui/popover";

/**
 * A âncora do dia: a tarefa que tem MESMO de acontecer. Vive na linha do seu
 * bloco, com o destaque âmbar (ver BlockZone no planeamento e DayTaskRow no
 * Hoje) — esteve num cartão à parte, no topo, e aparecia assim duas vezes.
 *
 * Aqui ficam as duas peças que não dependem de onde ela está: o seletor
 * ("Trocar"/"Escolher"), com a lista na ordem das candidatas para a escolha
 * óbvia estar à cabeça, e o lugar vazio do topo do plano, para quando ainda
 * não há âncora — e portanto bloco onde a mostrar.
 */

export const AnchorPicker: React.FC<{
  anchor: Task | null;
  placeOf: (task: Task) => string;
  choices: Task[];
  onChoose: (task: Task) => void;
}> = ({ anchor, placeOf, choices, onChoose }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const q = fold(query.trim());
    return (q ? choices.filter((t) => fold(t.title).includes(q)) : choices).slice(0, 40);
  }, [choices, query]);

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQuery(""); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 rounded-md px-2 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-500/20"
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
  );
};

/** A pergunta da âncora, a pequena etiqueta âmbar por cima do título. */
export const AnchorQuestion: React.FC<{ dayLabel: string; done?: boolean }> = ({ dayLabel, done }) => (
  <span className="flex items-center gap-1.5 text-2xs font-semibold text-amber-800 dark:text-amber-300">
    <Anchor size={12} aria-hidden /> {done ? `A âncora de ${dayLabel} — feita` : `O que tem mesmo de acontecer ${dayLabel}?`}
  </span>
);

/** As classes do destaque âmbar, iguais no planeamento e no Hoje. */
export const ANCHOR_HIGHLIGHT = "border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10";

/** O lugar vazio, no topo do plano, enquanto não há âncora escolhida. */
export const AnchorSlot: React.FC<{
  dayLabel: string;
  placeOf: (task: Task) => string;
  choices: Task[];
  onChoose: (task: Task) => void;
}> = ({ dayLabel, placeOf, choices, onChoose }) => (
  <div className={`rounded-2xl border p-4 shadow-sm ${ANCHOR_HIGHLIGHT}`} aria-label="Âncora do dia" data-anchor-slot="">
    <div className="flex items-center justify-between gap-2">
      <AnchorQuestion dayLabel={dayLabel} />
      <AnchorPicker anchor={null} placeOf={placeOf} choices={choices} onChoose={onChoose} />
    </div>
    <p className="mt-2 text-sm text-amber-900/70 dark:text-amber-200/70">
      Ainda por escolher. Se o dia correr mal, que esta seja a que acontece.
    </p>
  </div>
);
