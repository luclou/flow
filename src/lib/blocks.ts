import { Block, Task } from "@/src/types";

/**
 * Quanto de um bloco é que as tarefas nele arrumadas ocupam.
 *
 * O cálculo é uma multiplicação — tarefas × minutos por tarefa — e mesmo assim
 * vive aqui em vez de estar escrito em cada sítio. São três ecrãs a mostrar o
 * mesmo número (a configuração dos blocos, o planeamento e o Hoje), e a lição
 * do `countsForPlan` foi essa: quando a mesma conta está escrita em três
 * sítios, mais tarde ou mais cedo dizem coisas diferentes.
 */

export type BlockFill = "vazio" | "folga" | "cheio" | "excesso";

export interface BlockLoad {
  /** Quantas tarefas lá estão. */
  count: number;
  /** Quantas cabem, pela configuração do bloco. */
  capacity: number;
  usedMinutes: number;
  totalMinutes: number;
  /** 0–1 para desenhar a barra; o que passa de 1 é excesso e conta à parte. */
  ratio: number;
  /** Minutos a mais, se houver. */
  overMinutes: number;
  fill: BlockFill;
}

export const blockCapacity = (block: Block): number =>
  block.perTaskMinutes > 0 ? Math.floor(block.totalMinutes / block.perTaskMinutes) : 0;

export const blockLoad = (block: Block, tasks: Task[]): BlockLoad => {
  const count = tasks.length;
  const usedMinutes = count * (block.perTaskMinutes || 0);
  const totalMinutes = block.totalMinutes || 0;
  const overMinutes = Math.max(0, usedMinutes - totalMinutes);
  const ratio = totalMinutes > 0 ? Math.min(1, usedMinutes / totalMinutes) : 0;

  // "cheio" é a partir do momento em que não cabe mais uma tarefa, e não só
  // quando os minutos batem certo: um bloco de 90 minutos com tarefas de 45
  // está cheio com duas, e a terceira já é excesso.
  let fill: BlockFill = "folga";
  if (count === 0) fill = "vazio";
  else if (usedMinutes > totalMinutes) fill = "excesso";
  else if (totalMinutes - usedMinutes < (block.perTaskMinutes || 0)) fill = "cheio";

  return { count, capacity: blockCapacity(block), usedMinutes, totalMinutes, ratio, overMinutes, fill };
};

/**
 * As cores de cada estado.
 *
 * Sem semáforo: o excesso é âmbar e não vermelho, porque um dia com trabalho a
 * mais é uma informação e não uma falha — a mesma regra que rege a barra do
 * plano do dia. O cheio é escuro em vez de verde pela mesma razão: nada aqui
 * felicita nem repreende, só diz quanto é que já lá está.
 */
export const BLOCK_FILL_CLASS: Record<BlockFill, { bar: string; text: string; ring: string }> = {
  vazio: {
    bar: "bg-slate-200 dark:bg-slate-700",
    text: "text-slate-400 dark:text-slate-500",
    ring: "border-slate-200 dark:border-slate-800",
  },
  folga: {
    bar: "bg-blue-400 dark:bg-blue-500",
    text: "text-slate-500 dark:text-slate-400",
    ring: "border-slate-200 dark:border-slate-800",
  },
  cheio: {
    bar: "bg-slate-800 dark:bg-slate-200",
    text: "text-slate-700 dark:text-slate-200",
    ring: "border-slate-300 dark:border-slate-600",
  },
  excesso: {
    bar: "bg-amber-500 dark:bg-amber-400",
    text: "text-amber-700 dark:text-amber-400",
    ring: "border-amber-300 dark:border-amber-500/50",
  },
};

/** "45 de 90 min" / "90 de 90 min · 30 a mais" */
export const formatLoad = (load: BlockLoad): string => {
  if (load.totalMinutes === 0) return `${load.count} ${load.count === 1 ? "tarefa" : "tarefas"}`;
  const base = `${load.usedMinutes} de ${load.totalMinutes} min`;
  return load.overMinutes > 0 ? `${base} · ${load.overMinutes} a mais` : base;
};

/** Uma palavra para o estado, para quem não lê a barra. */
export const FILL_LABEL: Record<BlockFill, string> = {
  vazio: "vazio",
  folga: "com folga",
  cheio: "cheio",
  excesso: "a abarrotar",
};
