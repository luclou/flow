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

/**
 * Se uma tarefa está MESMO arrumada no bloco que a sua linha diz.
 *
 * O `blockId` fica na linha depois de o dia passar, por duas razões que não são
 * enganos:
 *
 *  - as concluídas guardam o bloco onde foram feitas (a varredura da meia-noite
 *    salta-as de propósito, `status != 'done'`), que é o que permite olhar para
 *    trás e ver onde o trabalho caiu;
 *  - e uma tarefa sem `plannedFor` e sem `dueDate` escapa à varredura por
 *    construção, porque a condição dela compara datas, e comparar com NULL em
 *    SQL nunca dá verdadeiro.
 *
 * Nenhuma das duas está arrumada em lado nenhum hoje — o plano do dia, que só
 * mostra o que está planeado, não as mostra. A página dos Blocos mostrava, e
 * anunciava tarefas em blocos onde já não havia nada, às vezes de semanas
 * atrás. Esta é a pergunta que ela devia ter feito desde o início.
 *
 * Uma tarefa planeada para amanhã conta: está de facto arrumada naquele bloco,
 * só que ainda não chegou o dia.
 */
export const stillInBlock = (task: Task, dayStart: number): boolean => {
  if (!task.blockId) return false;
  if (task.status === "done") return false;
  const day = task.plannedFor ?? task.dueDate;
  return day != null && day >= dayStart;
};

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
