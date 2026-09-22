import React, { useEffect, useState } from "react";
import { Check, PartyPopper } from "lucide-react";
import { cn } from "@/src/lib/utils";

/**
 * O aviso que aparece quando se dá o passo do dia a uma tarefa.
 *
 * É o único sítio da app onde há festa, e é deliberado: a regra de "sem juízo
 * na interface" proíbe culpar quem não cumpriu o plano, não proíbe reconhecer
 * quem fez. Nunca aparece a dizer que algo correu mal — só existe no sucesso.
 *
 * Diz três coisas, por esta ordem: que ficou feito, quanto falta no bloco, e
 * que a tarefa deixou de ter data. A última é a que mais interessa não ficar
 * calada, porque é uma alteração que a app fez sozinha e que o utilizador não
 * pediu — descobri-la mais tarde, sem explicação, seria pior do que não a fazer.
 */

export interface DayStepCelebration {
  /** Muda a cada conclusão, para o aviso reiniciar em conclusões seguidas. */
  id: number;
  /** O que ficou feito — o título da subtarefa, ou o da tarefa. */
  what: string;
  blockName?: string | null;
  done: number;
  total: number;
  /** A tarefa perdeu a data de hoje por causa disto. */
  dateCleared: boolean;
}

const VISIBLE_MS = 6000;

/** Variadas para não se tornarem ruído — a mesma frase todos os dias deixa de se ler. */
const CHEERS = [
  "Feito.",
  "Esse já não volta hoje.",
  "Despachado.",
  "Mais um que sai da frente.",
  "Riscado.",
  "Passo dado.",
];

export const DayStepToast: React.FC<{
  celebration: DayStepCelebration | null;
  onDismiss: () => void;
}> = ({ celebration, onDismiss }) => {
  const [cheer, setCheer] = useState(CHEERS[0]);

  useEffect(() => {
    if (!celebration) return;
    setCheer(CHEERS[Math.floor(Math.random() * CHEERS.length)]);
    const timer = window.setTimeout(onDismiss, VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [celebration?.id]);

  if (!celebration) return null;

  const { what, blockName, done, total, dateCleared } = celebration;
  const blockCleared = total > 0 && done >= total;
  const ratio = total > 0 ? Math.min(1, done / total) : 0;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-[65] flex justify-center px-4"
    >
      <div
        className={cn(
          "pointer-events-auto w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-4 shadow-xl",
          "animate-in fade-in slide-in-from-bottom-3 dark:border-slate-700 dark:bg-slate-900",
        )}
      >
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
              blockCleared
                ? "bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400"
                : "bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400",
            )}
          >
            {blockCleared ? <PartyPopper size={16} /> : <Check size={16} strokeWidth={3} />}
          </span>

          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              {blockCleared && blockName ? `${blockName} despachado!` : cheer}
            </p>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" title={what}>
              {what}
            </p>

            {total > 0 && (
              <div className="mt-2.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <span
                    className={cn(
                      "block h-full rounded-full transition-[width] duration-500",
                      blockCleared ? "bg-amber-500 dark:bg-amber-400" : "bg-blue-500 dark:bg-blue-400",
                    )}
                    style={{ width: `${ratio * 100}%` }}
                  />
                </div>
                <span className="shrink-0 text-2xs tabular-nums text-slate-500 dark:text-slate-400">
                  {blockName ? `${blockName} · ` : ""}{done} de {total}
                </span>
              </div>
            )}

            {dateCleared && (
              <p className="mt-2 text-2xs text-slate-500 dark:text-slate-400">
                A data de hoje saiu da tarefa — o que falta dela volta a ficar por agendar.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
