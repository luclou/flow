import React from "react";
import { Contact } from "@/src/types";
import { cn } from "@/src/lib/utils";

/**
 * O responsável por uma tarefa, reduzido a uma bolinha com as iniciais.
 *
 * Começou por ser bolinha mais nome por extenso. Em cartões que já carregam
 * título, referência, data, área e contador de subtarefas, um "Lúcio Lourenço"
 * inteiro roubava uma linha a cada tarefa atribuída — e o nome não é o que se
 * procura de relance. O que se procura é "isto é meu ou de outra pessoa?", e a
 * essa pergunta duas letras respondem tão bem como vinte.
 *
 * O nome por extenso não se perde: fica no `title` e no rótulo acessível, que é
 * onde ele serve — para desfazer a dúvida quando duas pessoas partilham
 * iniciais, e não a ocupar espaço permanente por causa disso.
 */

/** "Lúcio Lourenço" → "LL"; "Melânia" → "M"; nomes do meio ignoram-se. */
export const initialsOf = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0].charAt(0);
  // Primeiro e ÚLTIMO, não os dois primeiros: "José Maria Silva" é "JS", que é
  // como a pessoa é conhecida, e não "JM".
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : "";
  return (first + last).toUpperCase();
};

export const AssigneeBadge: React.FC<{ person?: Contact; className?: string }> = ({ person, className }) => {
  if (!person) return null;
  return (
    <span
      role="img"
      title={`Responsável: ${person.name}`}
      aria-label={`Responsável: ${person.name}`}
      className={cn(
        "flex h-5 w-5 shrink-0 select-none items-center justify-center rounded-full",
        "bg-blue-100 text-[10px] font-bold leading-none tracking-tight text-blue-700",
        "dark:bg-blue-500/20 dark:text-blue-400",
        className,
      )}
    >
      {initialsOf(person.name)}
    </span>
  );
};
