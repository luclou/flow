import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/src/lib/utils";

/**
 * O círculo de concluir, partilhado pela linha da lista e pelo cartão do
 * kanban. Estava duplicado nos dois sítios como um ternário de seis ramos
 * escrito à mão, e já tinha divergido.
 *
 * Duas decisões de desenho:
 *
 * O fundo tem SEMPRE o tom da prioridade, e não só em hover. O círculo é o
 * único sítio da interface onde se age sobre a tarefa, e um alvo que só se
 * revela quando o rato já lá está não ajuda a encontrá-lo — ajuda a confirmar
 * que se chegou. O hover passa a escurecer o tom que já lá estava, que é o que
 * o torna resposta e não anúncio. Em toque, onde não há hover, o alvo deixa de
 * ser invisível de todo.
 *
 * Concluir é o único momento de recompensa da app, por isso tem animação: o
 * círculo salta, um anel abre-se a partir dele e o visto entra a rodar. As
 * keyframes vivem em index.css, com o desligar em `prefers-reduced-motion`.
 */

interface Tone {
  /** Rebordo por concluir. */
  border: string;
  /** Preenchimento depois de concluída. */
  fill: string;
  /** O tal sombreado permanente. */
  tint: string;
  hover: string;
  /** O anel que se expande ao concluir. */
  burst: string;
  /** A mesma cor como `currentColor`, para o anel em segmentos. */
  stroke: string;
}

/** As mesmas quatro cores do seletor de prioridade e de `priorityBorder()`. */
const TONES: Record<number, Tone> = {
  1: {
    border: "border-red-400",
    fill: "bg-red-400",
    tint: "bg-red-50 dark:bg-red-500/15",
    hover: "hover:bg-red-100 dark:hover:bg-red-500/30",
    burst: "bg-red-400/40",
    stroke: "text-red-400",
  },
  2: {
    border: "border-orange-400",
    fill: "bg-orange-400",
    tint: "bg-orange-50 dark:bg-orange-500/15",
    hover: "hover:bg-orange-100 dark:hover:bg-orange-500/30",
    burst: "bg-orange-400/40",
    stroke: "text-orange-400",
  },
  3: {
    border: "border-blue-400",
    fill: "bg-blue-400",
    tint: "bg-blue-50 dark:bg-blue-500/15",
    hover: "hover:bg-blue-100 dark:hover:bg-blue-500/30",
    burst: "bg-blue-400/40",
    stroke: "text-blue-400",
  },
  4: {
    border: "border-slate-300 dark:border-slate-600",
    fill: "bg-slate-300 dark:bg-slate-500",
    tint: "bg-slate-100 dark:bg-slate-800",
    hover: "hover:bg-slate-200 dark:hover:bg-slate-700",
    burst: "bg-slate-400/40",
    stroke: "text-slate-400 dark:text-slate-500",
  },
};

const CELEBRATION_MS = 560;

/**
 * O anel de uma tarefa feita de passos: um segmento por passo, cheios os que
 * já foram dados, o resto a um terço da cor.
 *
 * Partido e não contínuo porque é a forma — e não a cor nem um canto — que diz
 * "isto tem passos": um anel aos bocados distingue-se de um círculo inteiro
 * mesmo com zero passos dados, onde um arco de progresso seria só um círculo
 * mais claro. Sem passos ainda, fica pontilhado: é de passos, falta o primeiro.
 * Acima de doze passos os segmentos ficavam pontos, e passa a arco contínuo.
 */
const R_RING = 8;
const C_RING = 2 * Math.PI * R_RING;
const MAX_SEGMENTS = 12;

const StepRing: React.FC<{ steps: { done: number; total: number }; className?: string }> = ({ steps, className }) => {
  const { total } = steps;
  const done = Math.min(steps.done, total);
  const common = { cx: 10, cy: 10, r: R_RING, fill: "none", stroke: "currentColor", strokeWidth: 2 } as const;

  let track: React.SVGProps<SVGCircleElement>;
  let fill: React.SVGProps<SVGCircleElement> | null = null;
  if (total === 0) {
    track = { strokeDasharray: "0.01 3.1", strokeLinecap: "round", strokeOpacity: 0.9 };
  } else if (total > MAX_SEGMENTS) {
    track = { strokeOpacity: 0.45 };
    fill = { strokeDasharray: `${(C_RING * done) / total} ${C_RING}` };
  } else {
    // Mesmo com um passo há um corte: inteiro, lia-se como uma tarefa simples.
    const gap = 2.4;
    const seg = C_RING / total - gap;
    track = { strokeDasharray: `${seg} ${gap}`, strokeDashoffset: -gap / 2, strokeOpacity: 0.45 };
    if (done > 0) {
      const pattern = Array.from({ length: done }, () => `${seg} ${gap}`).join(" ");
      fill = { strokeDasharray: `${pattern} 0 ${C_RING}`, strokeDashoffset: -gap / 2 };
    }
  }

  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={cn("pointer-events-none absolute -inset-[2px] -rotate-90", className)}>
      <circle {...common} {...track} />
      {fill && <circle {...common} {...fill} />}
    </svg>
  );
};

export const TaskCheckbox: React.FC<{
  status?: string | null;
  priority?: number | null;
  onToggle: () => void;
  /** Esmaecido: a tarefa está à espera de um passo e é ele que o olho deve
   *  procurar. Continua clicável — só deixa de competir. */
  muted?: boolean;
  /** Para quando há dois círculos no mesmo cartão e "Concluir tarefa" não
   *  chega para os distinguir. */
  label?: string;
  /** Tarefa feita de passos: o anel parte-se num segmento por passo, e os
   *  passos dados enchem-se. Ausente numa tarefa simples. */
  steps?: { done: number; total: number };
  className?: string;
}> = ({ status, priority, onToggle, muted = false, label = "Concluir tarefa", steps, className }) => {
  const done = status === "done";
  const tone = TONES[priority ?? 4] ?? TONES[4];
  const segmented = !!steps && !done;

  const [celebrating, setCelebrating] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const previous = useRef(status);

  const celebrate = () => {
    setCelebrating(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCelebrating(false), CELEBRATION_MS);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Também a partir do estado, para a animação tocar quando a tarefa é
  // concluída noutro sítio (no modal, ou pelo teclado) e não só ao clique.
  useEffect(() => {
    const was = previous.current;
    previous.current = status;
    if (was !== "done" && status === "done") celebrate();
  }, [status]);

  return (
    <button
      type="button"
      aria-pressed={done}
      aria-label={done ? "Marcar como não concluída" : label}
      onClick={(e) => {
        // O cartão inteiro é um alvo de clique que abre a tarefa.
        e.stopPropagation();
        // No kanban a escrita só volta do servidor uns milissegundos depois, e
        // esperar por ela punha a animação a tocar destacada do clique. Aqui
        // corre já; se a escrita falhar, o cartão reverte à vista.
        if (!done) celebrate();
        onToggle();
      }}
      className={cn(
        "relative grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-2 transition-colors",
        "outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1",
        done
          // Apagado, o feito perde a cor da prioridade: já não pede atenção.
          ? cn(muted ? "bg-slate-300 dark:bg-slate-600" : tone.fill, "border-transparent")
          : segmented
            // O rebordo dá lugar ao anel desenhado; o tom de fundo fica.
            ? cn("border-transparent", muted ? "hover:bg-slate-100 dark:hover:bg-slate-800" : cn(tone.tint, tone.hover))
            : muted
              ? "border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800"
              : cn(tone.border, tone.tint, tone.hover),
        celebrating && "animate-check-pop",
        className,
      )}
    >
      {segmented && <StepRing steps={steps!} className={muted ? "text-slate-400 dark:text-slate-500" : tone.stroke} />}
      {celebrating && (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 rounded-full opacity-0 animate-check-burst",
            tone.burst,
          )}
        />
      )}
      {done && (
        <svg
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
          className={cn("h-2.5 w-2.5 text-white", celebrating && "animate-check-draw")}
        >
          <path d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" />
        </svg>
      )}
    </button>
  );
};
