import React from "react";
import { Contact } from "@/src/types";
import { cn } from "@/src/lib/utils";

/**
 * O responsável por uma tarefa, em miniatura.
 *
 * Uma tarefa atribuída a outra pessoa lê-se de maneira completamente diferente
 * de uma tarefa nossa — não é trabalho para fazer, é trabalho para acompanhar —
 * e isso tinha de se ver sem abrir o detalhe. Estava só no planeamento e nos
 * blocos do dia; passa a estar também na lista e no quadro, que é onde se olha
 * para as tarefas a maior parte do tempo.
 *
 * Só se desenha quando há alguém. Um "não atribuído" gastava espaço em todos os
 * cartões para anunciar o caso normal.
 */
export const AssigneeChip: React.FC<{
  person?: Contact;
  /** Esconde o nome abaixo de `sm`, deixando só a inicial. */
  compact?: boolean;
  className?: string;
}> = ({ person, compact = false, className }) => {
  if (!person) return null;
  return (
    <span
      title={`Responsável: ${person.name}`}
      className={cn("flex min-w-0 items-center gap-1 text-2xs text-slate-500 dark:text-slate-400", className)}
    >
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[9px] font-bold text-blue-700 dark:bg-blue-500/20 dark:text-blue-400">
        {person.name.charAt(0).toUpperCase()}
      </span>
      <span className={cn("truncate", compact && "hidden sm:inline")}>{person.name}</span>
    </span>
  );
};
