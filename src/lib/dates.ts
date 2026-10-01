import { differenceInCalendarDays, format, isToday, isTomorrow, isYesterday, startOfDay } from "date-fns";
import { pt } from "date-fns/locale";

export type DueState = "overdue" | "today" | "upcoming";

/**
 * How a due date should read *right now*. A finished task is never late, so
 * callers pass the status and get "upcoming" for anything already done.
 */
export const dueState = (dueDate: number, status?: string): DueState => {
  if (status === "done") return "upcoming";
  if (isToday(dueDate)) return "today";
  return dueDate < startOfDay(Date.now()).getTime() ? "overdue" : "upcoming";
};

/** "Ontem" / "Hoje" / "Amanhã" for the dates people actually act on. */
export const formatDue = (dueDate: number, pattern = "d MMM") => {
  if (isYesterday(dueDate)) return "Ontem";
  if (isToday(dueDate)) return "Hoje";
  if (isTomorrow(dueDate)) return "Amanhã";
  // Without the locale date-fns falls back to English, which put "12 AUG"
  // next to "ONTEM" in the same row of chips.
  return format(dueDate, pattern, { locale: pt });
};

/** A cor da data, partilhada pela lista, pelo quadro, pelo planeamento e pelos
 *  Objetivos. Só cor de texto: a forma é a de `ui-meta`. */
export const dueChipClass: Record<DueState, string> = {
  overdue: "font-medium text-red-600 dark:text-red-400",
  // «Hoje» continua cheio, com as cores invertidas: é a única data que salta.
  today: "rounded-md bg-blue-600 px-1.5 font-medium text-white dark:bg-blue-600 dark:text-white",
  upcoming: "text-slate-500 dark:text-slate-400",
};

/**
 * A data de uma tarefa à espera de outra pessoa, lida como "quando fazer follow-up".
 *
 * Aí a data não é um prazo meu: é o dia em que combinei voltar a perguntar.
 * Passada, não é uma falha — é a altura de mexer, e diz-se assim, a âmbar e
 * com a idade ("há 12 dias"), que é o que decide se a mensagem é um lembrete
 * simpático ou uma insistência.
 */
export const chaseLabel = (dueDate: number): { text: string; due: boolean } => {
  const days = differenceInCalendarDays(startOfDay(Date.now()), startOfDay(dueDate));
  if (days === 0) return { text: "follow-up hoje", due: true };
  if (days === 1) return { text: "follow-up desde ontem", due: true };
  if (days > 1) return { text: `follow-up há ${days} dias`, due: true };
  if (days === -1) return { text: "follow-up amanhã", due: false };
  return { text: `follow-up a ${format(dueDate, "d MMM", { locale: pt })}`, due: false };
};
