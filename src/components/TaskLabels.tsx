import { Label } from "@/src/types";
import { cn } from "@/src/lib/utils";

/**
 * As etiquetas de uma tarefa na linha dos metadados: um ponto da cor e o nome,
 * na voz cinzenta do resto da linha.
 *
 * Uma peça só para o quadro, a lista, o Hoje e o planeamento. Cada ecrã tinha
 * a sua — pílulas coloridas na lista (que no telemóvel nem apareciam), ponto e
 * nome no quadro, nada no Hoje nem no planeamento —, e a mesma etiqueta
 * parecia três coisas diferentes, ou nenhuma.
 *
 * Duas no máximo, e "+N" para o resto: numa linha de cartão não cabem mais
 * sem empurrarem a data e o responsável. Cada nome encolhe com reticências,
 * mas nunca abaixo de umas letras — só o ponto não diz nada.
 */
export const TaskLabels = ({
  ids,
  labels,
  className,
}: {
  ids: string[] | undefined;
  labels: Label[];
  className?: string;
}) => {
  const found = (ids ?? []).map((id) => labels.find((l) => l.id === id)).filter((l): l is Label => !!l);
  if (found.length === 0) return null;
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-2 whitespace-nowrap text-xs leading-5 text-slate-500 dark:text-slate-400",
        className,
      )}
    >
      {found.slice(0, 2).map((l) => (
        <span key={l.id} className="flex min-w-[3.5rem] items-center gap-1" title={l.name}>
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: l.color }} />
          <span className="truncate">{l.name}</span>
        </span>
      ))}
      {found.length > 2 && <span className="shrink-0">+{found.length - 2}</span>}
    </span>
  );
};

/** Há etiquetas desta tarefa que ainda existem? Para decidir se a linha dos
 *  metadados aparece — um id de uma etiqueta apagada não conta. */
export const hasLabels = (ids: string[] | undefined, labels: Label[]) =>
  (ids ?? []).some((id) => labels.some((l) => l.id === id));
