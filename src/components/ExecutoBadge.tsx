import React from "react";
import { Hand } from "lucide-react";
import { Task } from "@/src/types";
import { cn } from "@/src/lib/utils";

/**
 * A mão roxa antes do título: "isto é contigo, e só contigo".
 *
 * Existe para o anel "Executo" se ver sem abrir a tarefa — com PHDA, o que não
 * está à frente dos olhos não existe, e é nas tarefas que dependem só de nós
 * que a falta de um lembrete custa mais. Roxo porque era a única cor livre
 * (azul é "Hoje" e "com subtarefas", a borda é a prioridade); a forma da mão e
 * o texto para leitores de ecrã fazem com que a cor não fale sozinha.
 *
 * Inline e não flex, para viver dentro do próprio texto do título: assim
 * acompanha a primeira linha num título comprido e cabe num `truncate`.
 * Nada numa tarefa concluída — aí já não há nada a pedir.
 */
export const ExecutoBadge: React.FC<{ task: Pick<Task, "responsibility" | "status">; className?: string }> = ({
  task,
  className,
}) => {
  if (task.responsibility !== 0 || task.status === "done") return null;
  return (
    <span
      title="Executo — depende só de ti"
      className={cn(
        "mr-1.5 inline-grid h-4 w-4 shrink-0 place-items-center rounded-full bg-violet-600 align-[-2px] text-white no-underline dark:bg-violet-500",
        className,
      )}
    >
      <Hand aria-hidden="true" className="h-2.5 w-2.5" strokeWidth={2.75} />
      <span className="sr-only">Executo: </span>
    </span>
  );
};
