import React from "react";
import { Droppable } from "@hello-pangea/dnd";
import { Check } from "lucide-react";
import { cn } from "@/src/lib/utils";

/**
 * A prancha de planeamento: aparece por baixo do título quando o modo
 * Planeamento está ligado, no Principal e no Backlog.
 *
 * As zonas são Droppables normais, com `type="task"`, o que é o que permite
 * arrastar um cartão do quadro directamente para elas — estão dentro do mesmo
 * DragDropContext das colunas. O id de cada zona começa por `plan:`, e é assim
 * que o handleDragEnd do quadro as distingue de uma coluna.
 *
 * Sobre o aspecto: papel azul com grelha, zonas a tracejado, e o alvo a
 * acender quando se passa por cima. O tratamento pára aqui e num tom leve no
 * fundo da app — pintar toda a app de azul era a ideia de partida, mas custava
 * contraste no texto e a app deixava de se reconhecer. O sinal forte fica na
 * prancha, que é onde a acção está.
 */

export interface PlanningZone {
  /** Sempre prefixado com `plan:` — ver handleDragEnd. */
  id: string;
  label: string;
  hint: string;
}

interface PlanningBoardProps {
  title: string;
  subtitle: string;
  zones: PlanningZone[];
  onFinish: () => void;
}

export const PlanningBoard: React.FC<PlanningBoardProps> = ({ title, subtitle, zones, onFinish }) => (
  <section
    aria-label="Área de planeamento"
    className={cn(
      "relative mb-6 overflow-hidden rounded-2xl border border-dashed",
      "border-blue-300 bg-blue-50/70 dark:border-blue-800/70 dark:bg-blue-950/30",
    )}
  >
    {/* A grelha do papel milimétrico. Puramente decorativa, e por baixo de tudo. */}
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 opacity-[0.35] dark:opacity-25"
      style={{
        backgroundImage:
          "linear-gradient(to right, rgb(59 130 246 / 0.25) 1px, transparent 1px), linear-gradient(to bottom, rgb(59 130 246 / 0.25) 1px, transparent 1px)",
        backgroundSize: "22px 22px",
      }}
    />

    <div className="relative px-4 py-4 md:px-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="ui-eyebrow text-blue-700 dark:text-blue-300">{title}</div>
          <p className="mt-0.5 text-xs text-blue-800/70 dark:text-blue-300/70">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onFinish}
          className="ui-chip flex shrink-0 items-center gap-1.5 border border-blue-600 bg-blue-600 text-white transition-colors hover:bg-blue-700 dark:border-blue-500 dark:bg-blue-500 dark:hover:bg-blue-400"
        >
          <Check size={11} /> Terminar planeamento
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        {zones.map((zone) => (
          <Droppable key={zone.id} droppableId={zone.id} type="task">
            {(provided, snapshot) => (
              <div
                ref={provided.innerRef}
                {...provided.droppableProps}
                className={cn(
                  "flex min-h-[72px] flex-1 basis-[150px] flex-col items-center justify-center rounded-xl border-2 border-dashed px-3 py-3 text-center transition-all duration-150",
                  snapshot.isDraggingOver
                    ? "scale-[1.02] border-blue-500 bg-blue-500/15 shadow-sm dark:border-blue-400 dark:bg-blue-400/15"
                    : "border-blue-300/80 bg-white/50 dark:border-blue-800 dark:bg-slate-900/40",
                )}
              >
                <span className="text-sm font-semibold text-blue-900 dark:text-blue-100">{zone.label}</span>
                <span className="mt-0.5 text-2xs text-blue-800/60 dark:text-blue-300/60">{zone.hint}</span>
                {/* A zona nunca guarda o cartão — ele segue para o seu destino
                    real —, por isso o placeholder não pode ocupar espaço, ou a
                    prancha saltava de altura a cada passagem do rato. */}
                <span className="hidden">{provided.placeholder}</span>
              </div>
            )}
          </Droppable>
        ))}
      </div>
    </div>
  </section>
);
