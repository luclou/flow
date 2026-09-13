import React from "react";
import { Compass, Play } from "lucide-react";
import { cn } from "@/src/lib/utils";
import { DayProgress } from "@/src/lib/planning";
import { usePlanning } from "@/src/lib/planning-provider";

/**
 * Indicador de modo e progresso do dia.
 *
 * Sobre a linguagem: um plano não cumprido não é mostrado como falha. Não há
 * vermelho, nem ícone de aviso, nem palavras como "falta" ou "incompleto" —
 * só os dois números lado a lado. Pontos em vez de percentagem porque se leem
 * de relance, e separados porque plano e extra respondem a perguntas
 * diferentes: um diz se o dia correu como querias, o outro o que apareceu.
 */

/** Pontos preenchidos até `done`, vazios até `total`. */
export const PlanDots: React.FC<{ done: number; total: number; max?: number }> = ({
  done,
  total,
  max = 8,
}) => {
  // Acima de `max` os pontos deixam de se contar de relance e o número fala
  // melhor por si.
  if (total > max) return null;
  return (
    <span className="flex items-center gap-[3px]" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-[7px] w-[7px] rounded-full",
            i < done
              ? "bg-slate-700 dark:bg-slate-200"
              : "border border-slate-300 dark:border-slate-600",
          )}
        />
      ))}
    </span>
  );
};

/** "Plano 3/5 · Extra +2" — a versão compacta, para cabeçalhos. */
export const PlanSummary: React.FC<{ progress: DayProgress; className?: string }> = ({
  progress,
  className,
}) => {
  const { planTotal, planDone, extraDone } = progress;
  if (planTotal === 0 && extraDone === 0) return null;

  return (
    <div className={cn("flex items-center gap-2.5 text-2xs font-mono text-slate-500 dark:text-slate-400", className)}>
      {planTotal > 0 && (
        <span className="flex items-center gap-1.5">
          <PlanDots done={planDone} total={planTotal} />
          Plano {planDone}/{planTotal}
        </span>
      )}
      {extraDone > 0 && (
        <>
          {planTotal > 0 && <span className="text-slate-300 dark:text-slate-600">·</span>}
          <span>Extra +{extraDone}</span>
        </>
      )}
    </div>
  );
};

/**
 * O interruptor de modo. Planeamento é o estado excepcional, por isso é o que
 * se apresenta cheio e escuro; Execução, onde se passa o dia, fica discreto.
 * A diferença entre os dois lê-se pela mancha, antes de se ler o texto.
 */
export const PlanningModeToggle: React.FC<{ className?: string }> = ({ className }) => {
  const { isPlanning, toggle } = usePlanning();

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={isPlanning}
      title={
        isPlanning
          ? "Em Planeamento: o que marcares para hoje entra no plano. Clica para passar a Execução."
          : "Em Execução: o que marcares para hoje entra como extra. Clica para planear."
      }
      className={cn(
        "ui-chip flex items-center gap-1.5 border transition-colors",
        // Azul em Planeamento, a condizer com a prancha; cinzento discreto em
        // Execução, que é onde se passa o dia.
        isPlanning
          ? "border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500"
          : "border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800",
        className,
      )}
    >
      {isPlanning ? <Compass size={11} /> : <Play size={11} />}
      {isPlanning ? "Planeamento" : "Execução"}
    </button>
  );
};
