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
export const PlanningModeToggle: React.FC<{ className?: string; readOnly?: boolean }> = ({
  className,
  readOnly = false,
}) => {
  const { isPlanning, toggle } = usePlanning();

  // No Hoje o modo é informação, não comando: ali não se planeia, olha-se para
  // o resultado. O botão continua onde o planeamento acontece.
  if (readOnly) {
    return (
      <span
        className={cn(
          "ui-chip flex items-center gap-1.5 border",
          isPlanning
            ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-300"
            : "border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400",
          className,
        )}
      >
        {isPlanning ? <Compass size={11} /> : <Play size={11} />}
        {isPlanning ? "Planeamento" : "Execução"}
      </span>
    );
  }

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

/**
 * O progresso do dia em grande, para o topo do Hoje.
 *
 * Uma barra segmentada em vez de uma percentagem: cada tarefa do plano é um
 * bloco, e vê-se de relance quantos são e quantos estão feitos — contar cinco
 * blocos é imediato, interpretar "60%" não é. Os extras entram como blocos
 * próprios a seguir a um intervalo, para se perceber que foram trabalho a mais
 * e não parte do plano.
 *
 * Sem vermelho e sem juízo: um plano por acabar são blocos por preencher.
 */
export const DayProgressPanel: React.FC<{ progress: DayProgress; mode: React.ReactNode }> = ({
  progress,
  mode,
}) => {
  const { planDone, planTotal, extraDone, extraTotal } = progress;
  if (planTotal === 0 && extraTotal === 0) return null;

  return (
    <section className="mb-8 rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <span className="text-3xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-slate-50">
            {planDone}
          </span>
          <span className="text-lg text-slate-400 dark:text-slate-500">/ {planTotal}</span>
          <span className="ui-eyebrow ml-1">do plano</span>
          {extraDone > 0 && (
            <span className="ml-2 text-sm font-medium text-slate-500 dark:text-slate-400">
              +{extraDone} extra
            </span>
          )}
        </div>
        {mode}
      </div>

      <div className="flex items-center gap-1.5">
        {Array.from({ length: planTotal }, (_, i) => (
          <span
            key={`p${i}`}
            className={cn(
              "h-2.5 flex-1 rounded-full transition-colors",
              i < planDone ? "bg-slate-800 dark:bg-slate-100" : "bg-slate-150 border border-slate-200 dark:border-slate-700 dark:bg-slate-800",
            )}
          />
        ))}
        {extraTotal > 0 && (
          <>
            <span className="w-2" aria-hidden="true" />
            {Array.from({ length: extraTotal }, (_, i) => (
              <span
                key={`e${i}`}
                className={cn(
                  "h-2.5 w-5 rounded-full transition-colors",
                  i < extraDone ? "bg-blue-500 dark:bg-blue-400" : "border border-blue-200 dark:border-blue-800/60",
                )}
              />
            ))}
          </>
        )}
      </div>
    </section>
  );
};
