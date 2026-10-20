import React from "react";
import { Hand, ListFilter, X } from "lucide-react";
import { Area, Contact, Goal, Label, RESPONSIBILITY_RINGS, Section } from "@/src/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/src/components/ui/popover";
import { Button } from "@/src/components/ui/button";
import { EMPTY_FILTERS, FilterKey, NONE, TaskFilters, activeCount, toggle } from "@/src/lib/task-filters";
import { cn } from "@/src/lib/utils";

/**
 * O painel de filtros e a fila dos que estão ligados.
 *
 * Chips em vez de um menu de uma escolha por vez: o menu antigo fechava a cada
 * clique e só deixava UM responsável, e combinar critérios ("Casa, em que
 * executo, atrasadas") obrigava a abri-lo três vezes. Os chips ficam abertos,
 * acumulam, e a fila por baixo do cabeçalho diz sempre porque é que o ecrã
 * mostra menos do que devia — um filtro esquecido ligado é o pior bug que um
 * filtro pode ter.
 */

interface Option {
  value: string | number;
  label: string;
  /** Uma bolinha de cor (área, etiqueta, prioridade). */
  color?: string;
  /** A mão do "Executo", a mesma das tarefas. */
  hand?: boolean;
}

interface Group {
  key: FilterKey;
  title: string;
  options: Option[];
}

export interface FilterSources {
  areas?: Area[];
  contacts?: Contact[];
  labels?: Label[];
  goals?: Goal[];
  /** Só nas listas com secções; num quadro as colunas já são as secções. */
  sections?: Section[];
}

const PRIORITIES: Option[] = [
  { value: 1, label: "Urgente", color: "#f87171" },
  { value: 2, label: "Alta", color: "#fb923c" },
  { value: 3, label: "Normal", color: "#60a5fa" },
  { value: 4, label: "Baixa", color: "#cbd5e1" },
];

const buildGroups = ({ areas = [], contacts = [], labels = [], goals = [], sections = [] }: FilterSources): Group[] => {
  const groups: Group[] = [
    {
      key: "rings",
      title: "Grau",
      options: [
        ...RESPONSIBILITY_RINGS.map((r) => ({ value: String(r.value), label: r.name, hand: r.value === 0 })),
        { value: NONE, label: "Por classificar" },
      ],
    },
    {
      key: "areas",
      title: "Área",
      options: areas.length
        ? [...areas.map((a) => ({ value: a.id, label: a.name, color: a.color })), { value: NONE, label: "Sem área" }]
        : [],
    },
    {
      key: "due",
      title: "Planeada",
      options: [
        { value: "overdue", label: "Atrasadas" },
        { value: "today", label: "Hoje" },
        { value: "week", label: "Próximos 7 dias" },
        { value: NONE, label: "Sem data" },
      ],
    },
    {
      key: "deadlines",
      title: "Prazo",
      options: [
        // "Já passou" e não "Atrasadas": o prazo é de fora, e passá-lo é um
        // facto, não uma falta (ver describeDeadline).
        { value: "past", label: "Já passou" },
        { value: "week", label: "Próximos 7 dias" },
        { value: NONE, label: "Sem prazo" },
      ],
    },
    { key: "priorities", title: "Prioridade", options: PRIORITIES },
    {
      key: "assignees",
      title: "Responsável",
      options: contacts.length
        ? [{ value: NONE, label: "Não atribuído" }, ...contacts.map((c) => ({ value: c.id, label: c.name }))]
        : [],
    },
    {
      key: "labels",
      title: "Etiquetas",
      options: labels.length
        ? [...labels.map((l) => ({ value: l.id, label: l.name, color: l.color })), { value: NONE, label: "Sem etiqueta" }]
        : [],
    },
    {
      key: "goals",
      title: "Objetivo",
      options: goals.length
        ? [...goals.map((g) => ({ value: g.id, label: g.name })), { value: NONE, label: "Sem objetivo" }]
        : [],
    },
    {
      key: "kinds",
      title: "Tipo",
      options: [
        { value: "mono", label: "Simples" },
        { value: "multi", label: "Com subtarefas" },
      ],
    },
    {
      key: "sections",
      title: "Secção",
      options: sections.length
        ? [...sections.map((s) => ({ value: s.id, label: s.name })), { value: NONE, label: "Sem secção" }]
        : [],
    },
  ];
  return groups.filter((g) => g.options.length > 0);
};

const Dot: React.FC<{ option: Option }> = ({ option }) =>
  option.hand ? (
    <span className="grid h-3.5 w-3.5 place-items-center rounded-full bg-violet-600 text-white dark:bg-violet-500">
      <Hand aria-hidden="true" className="h-2 w-2" strokeWidth={3} />
    </span>
  ) : option.color ? (
    <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: option.color }} />
  ) : null;

export const FilterButton: React.FC<{
  filters: TaskFilters;
  onChange: (next: TaskFilters) => void;
  sources: FilterSources;
  /** Do lado em que o botão está, para o painel não tapar o que filtra. */
  align?: "start" | "end";
}> = ({ filters, onChange, sources, align = "end" }) => {
  const groups = buildGroups(sources);
  const count = activeCount(filters);

  return (
    <Popover>
      <PopoverTrigger asChild>
        {/* Sem moldura enquanto não há filtros: é uma ferramenta, não o
            conteúdo, e não deve competir com as tarefas. Com filtros activos
            ganha fundo — aí já diz uma coisa sobre o que se está a ver. */}
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            "h-8 gap-1.5 px-2 text-slate-500 dark:text-slate-400",
            count > 0 && "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-50",
          )}
        >
          <ListFilter size={14} />
          <span className="text-xs">Filtros</span>
          {count > 0 && (
            <span className="grid h-4 min-w-4 place-items-center rounded-full bg-slate-900 px-1 font-mono text-2xs text-white dark:bg-slate-100 dark:text-slate-900">
              {count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-[min(380px,calc(100vw-2rem))] p-0">
        <div className="max-h-[min(70vh,560px)] space-y-4 overflow-y-auto p-4">
          {groups.map((g) => (
            <fieldset key={g.key}>
              <legend className="ui-eyebrow mb-2">{g.title}</legend>
              <div className="flex flex-wrap gap-1.5">
                {g.options.map((o) => {
                  const on = (filters[g.key] as (string | number)[]).includes(o.value);
                  return (
                    <button
                      key={String(o.value)}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onChange(toggle(filters, g.key, o.value as never))}
                      className={cn(
                        "flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                        "outline-none focus-visible:ring-2 focus-visible:ring-blue-400",
                        on
                          ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                          : "border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800",
                      )}
                    >
                      <Dot option={o} />
                      <span className="truncate">{o.label}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-2xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>No mesmo grupo somam; entre grupos estreitam.</span>
          {count > 0 && (
            <button
              type="button"
              onClick={() => onChange(EMPTY_FILTERS)}
              className="font-medium text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              Limpar tudo
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};

/** A fila dos filtros ligados, com um × em cada. Nada quando não há nenhum. */
export const ActiveFilters: React.FC<{
  filters: TaskFilters;
  onChange: (next: TaskFilters) => void;
  sources: FilterSources;
  className?: string;
}> = ({ filters, onChange, sources, className }) => {
  if (activeCount(filters) === 0) return null;
  const groups = buildGroups(sources);

  const chips = groups.flatMap((g) =>
    (filters[g.key] as (string | number)[]).map((value) => {
      const o = g.options.find((x) => x.value === value);
      return { g, value, option: o ?? { value, label: "?" } };
    }),
  );

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} aria-label="Filtros ativos">
      {chips.map(({ g, value, option }) => (
        <span
          key={`${g.key}:${value}`}
          className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-2.5 pr-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          <Dot option={option} />
          <span className="text-slate-400 dark:text-slate-500">{g.title}:</span>
          <span className="max-w-[12rem] truncate">{option.label}</span>
          <button
            type="button"
            aria-label={`Tirar o filtro ${option.label}`}
            onClick={() => onChange(toggle(filters, g.key, value as never))}
            className="grid h-4 w-4 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X size={10} />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={() => onChange(EMPTY_FILTERS)}
        className="px-1 text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
      >
        Limpar
      </button>
    </div>
  );
};
