import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, CalendarDays, CalendarX2, CheckCircle2, Cloud, ExternalLink, Sun, Sunrise } from "lucide-react";
import { Label, Task } from "@/src/types";
import { cn } from "@/src/lib/utils";
import { formatDue } from "@/src/lib/dates";
import { ExecutoBadge } from "@/src/components/ExecutoBadge";
import { DeadlineChip } from "@/src/components/DeadlineChip";
import { TaskLabels } from "@/src/components/TaskLabels";

export type TriageDecision =
  | { kind: "today" }
  | { kind: "later"; when: "tomorrow" | "monday" | "none" }
  | { kind: "drop" }
  | { kind: "done" };

/**
 * O primeiro passo do planeamento: o que ficou para trás, um cartão de cada
 * vez, antes de se escolher o que entra nos blocos.
 *
 * Um de cada vez de propósito. Dezassete atrasadas de uma vez são uma parede,
 * e a parede é o que faz fugir do planeamento; uma é só uma pergunta. E quatro
 * respostas e não mais: cada uma resolve o cartão, e nenhuma pede para pensar
 * em datas — "outro dia" oferece três, e não um calendário, porque um
 * calendário reabria a decisão que se estava a tentar fechar.
 */
export const TriagePile: React.FC<{
  task: Task;
  /** 1 para o primeiro cartão. */
  position: number;
  total: number;
  subtasks: Task[];
  /** Onde a tarefa vive: "Principal / Focar". */
  place: string;
  labels: Label[];
  /** Largar muda a tarefa de espaço, e num espaço cifrado trancado não há
   *  chave para isso. Nesse caso diz-se porquê, em vez de o botão falhar. */
  dropBlocked?: string;
  onDecide: (d: TriageDecision) => void;
  onOpen: () => void;
}> = ({ task, position, total, subtasks, place, labels, dropBlocked, onDecide, onOpen }) => {
  const [later, setLater] = useState(false);
  useEffect(() => setLater(false), [task.id]);

  const stepsDone = subtasks.filter((s) => s.status === "done").length;
  // Com os passos todos dados, a tarefa provavelmente já está feita e só
  // faltou dizê-lo — é a resposta proposta, à frente das outras.
  const allStepsDone = subtasks.length > 0 && stepsDone === subtasks.length;
  const description = (task.description ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";

  // Atalhos 1–4, e 1–3 dentro de "outro dia". Não com o detalhe da tarefa
  // aberto nem a escrever num campo: aí as teclas são do texto.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (later) {
        if (e.key === "1") onDecide({ kind: "later", when: "tomorrow" });
        else if (e.key === "2") onDecide({ kind: "later", when: "monday" });
        else if (e.key === "3") onDecide({ kind: "later", when: "none" });
        else if (e.key === "Escape") setLater(false);
        else return;
      } else {
        if (e.key === "1") onDecide({ kind: "today" });
        else if (e.key === "2") setLater(true);
        else if (e.key === "3") { if (!dropBlocked) onDecide({ kind: "drop" }); }
        else if (e.key === "4") onDecide({ kind: "done" });
        else return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [later, dropBlocked, onDecide]);

  const late = task.dueDate != null ? `planeada para ${formatDue(task.dueDate, "d MMM").toLowerCase()}` : null;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 py-8 md:py-12">
      <div>
        <p className="ui-eyebrow">Antes de planear</p>
        <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-50">O que ficou para trás</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Uma de cada vez. Decide só sobre esta — nada se perde.
        </p>
      </div>

      <div className="flex items-center gap-3">
        <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">{position} de {total}</span>
        <span className="h-1 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <span className="block h-full rounded-full bg-slate-400 transition-all duration-300 dark:bg-slate-500" style={{ width: `${((position - 1) / total) * 100}%` }} />
        </span>
      </div>

      {/* Deslizar: para a direita é "hoje", para a esquerda é "largar". Só os
          dois extremos — as outras respostas pedem um toque, que é o que evita
          decidir sem querer com um gesto a meio. */}
      <motion.div
        key={task.id}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.5}
        dragSnapToOrigin
        onDragEnd={(_, info) => {
          if (info.offset.x > 110) onDecide({ kind: "today" });
          else if (info.offset.x < -110 && !dropBlocked) onDecide({ kind: "drop" });
        }}
        className={cn("cursor-grab touch-pan-y rounded-xl border bg-white p-5 shadow-sm active:cursor-grabbing dark:bg-slate-900", "border-slate-200 dark:border-slate-800")}
        data-triage-card={task.id}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 break-words text-base font-medium text-slate-900 dark:text-slate-50">
            <ExecutoBadge task={task} />
            {task.title}
          </p>
          <button
            type="button"
            onClick={onOpen}
            aria-label="Abrir a tarefa"
            title="Ver a tarefa inteira"
            className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <ExternalLink size={15} />
          </button>
        </div>
        {description && <p className="mt-1 line-clamp-2 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="ui-meta text-slate-500 dark:text-slate-400">{place}</span>
          {late && <span className="ui-meta text-slate-500 dark:text-slate-400"><CalendarDays size={12} aria-hidden /> {late}</span>}
          <DeadlineChip task={task} />
          {subtasks.length > 0 && (
            <span className="ui-meta text-slate-500 dark:text-slate-400">{stepsDone}/{subtasks.length} passos</span>
          )}
          <TaskLabels ids={task.labels} labels={labels} />
        </div>
      </motion.div>

      {later ? (
        <div className="flex flex-col gap-2" role="group" aria-label="Outro dia">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Choice keyHint="1" icon={Sunrise} label="Amanhã" onClick={() => onDecide({ kind: "later", when: "tomorrow" })} />
            <Choice keyHint="2" icon={CalendarDays} label="Próxima semana" sub="segunda-feira" onClick={() => onDecide({ kind: "later", when: "monday" })} />
            <Choice keyHint="3" icon={CalendarX2} label="Sem data" onClick={() => onDecide({ kind: "later", when: "none" })} />
          </div>
          <button
            type="button"
            onClick={() => setLater(false)}
            className="flex items-center gap-1.5 self-start rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <ArrowLeft size={13} /> Voltar <kbd className="ml-1 font-mono text-2xs text-slate-400">Esc</kbd>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {allStepsDone && (
            <p className="text-xs text-slate-500 dark:text-slate-400">Os passos estão todos dados — se calhar já está feita.</p>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Choice keyHint="1" icon={Sun} label="Hoje" onClick={() => onDecide({ kind: "today" })} />
            <Choice keyHint="2" icon={CalendarDays} label="Outro dia" onClick={() => setLater(true)} />
            <Choice
              keyHint="3"
              icon={Cloud}
              label="Largar"
              sub="para Um dia/Talvez"
              disabled={!!dropBlocked}
              title={dropBlocked}
              onClick={() => onDecide({ kind: "drop" })}
            />
            <Choice keyHint="4" icon={CheckCircle2} label="Já está feita" proposed={allStepsDone} onClick={() => onDecide({ kind: "done" })} />
          </div>
          <p className="hidden text-center text-2xs text-slate-400 sm:block dark:text-slate-500">
            Teclas 1–4 · ou desliza o cartão: → hoje, ← largar
          </p>
          <p className="text-center text-2xs text-slate-400 sm:hidden dark:text-slate-500">
            Desliza o cartão: → hoje, ← largar
          </p>
        </div>
      )}
    </div>
  );
};

const Choice: React.FC<{
  keyHint: string;
  icon: React.ElementType;
  label: string;
  sub?: string;
  proposed?: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
}> = ({ keyHint, icon: Icon, label, sub, proposed, disabled, title, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title}
    className={cn(
      "relative flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-medium transition-colors",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400",
      proposed
        ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-700 dark:border-blue-500 dark:bg-blue-600"
        : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800",
      disabled && "cursor-not-allowed opacity-40 hover:bg-white dark:hover:bg-slate-900",
    )}
  >
    <kbd className={cn("absolute left-2 top-1.5 font-mono text-2xs", proposed ? "text-blue-100" : "text-slate-400 dark:text-slate-500")}>{keyHint}</kbd>
    <Icon size={18} aria-hidden />
    <span>{label}</span>
    {sub && <span className={cn("text-2xs font-normal", proposed ? "text-blue-100" : "text-slate-400 dark:text-slate-500")}>{sub}</span>}
  </button>
);
