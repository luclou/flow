import React from "react";
import { List } from "lucide-react";
import { cn } from "@/src/lib/utils";

/**
 * A pontinha azul no canto do cartão de uma tarefa feita de passos.
 *
 * É um canto e não uma cor nem um ícone junto ao título: a cor do cartão já é
 * a prioridade, o halo é "para hoje" e o azul da borda é "aberta", e um ícone
 * ao lado do título muda de sítio com o comprimento dele. O canto está sempre
 * no mesmo ponto, e o pai tem de ser `relative` — no quadro, os controlos que
 * lá viviam (responsável, ligação, menu) descem para lhe dar lugar.
 */
export const MultiCorner: React.FC<{ dimmed?: boolean }> = ({ dimmed }) => (
  <span
    className={cn(
      "pointer-events-none absolute right-0 top-0 h-7 w-7 rounded-tr-[11px] bg-blue-600 [clip-path:polygon(0_0,100%_0,100%_100%)] dark:bg-blue-500",
      dimmed && "opacity-40",
    )}
  >
    <List aria-hidden="true" className="absolute right-[3px] top-[3px] h-2.5 w-2.5 text-white" strokeWidth={3} />
    <span className="sr-only">Tarefa com subtarefas</span>
  </span>
);
