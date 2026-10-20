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
  // Uma data planeada que passou não é uma falha, é só um dia que já foi:
  // sem vermelho. Fica um pouco mais escura do que as futuras para se
  // distinguir, e é a própria data ("Ontem", "14 out") que diz que passou —
  // a cor nunca carrega a informação sozinha. O vermelho, quando havia,
  // acusava; o que pede atenção a sério é o prazo, que tem tom próprio.
  overdue: "font-medium text-slate-700 dark:text-slate-300",
  // «Hoje» continua cheio, com as cores invertidas: é a única data que salta.
  today: "rounded-md bg-blue-600 px-1.5 font-medium text-white dark:bg-blue-600 dark:text-white",
  upcoming: "text-slate-500 dark:text-slate-400",
};

export type DeadlineTone = "calm" | "near" | "past";

/**
 * Como um PRAZO se lê hoje — o de um objetivo ou o de uma tarefa. Nunca o
 * `horizon` de um objetivo, que não tem atraso nenhum, nem a data planeada de
 * uma tarefa, que é uma intenção minha e não uma data de fora.
 *
 * O tom nunca é vermelho e a cor nunca vai sozinha: vem sempre a palavra ao
 * lado, como no resto da app. Um prazo que passou informa, não repreende — a
 * data foi de outra pessoa, e estar atrasado é diferente de ter falhado.
 */
export const describeDeadline = (deadline: number): { text: string; tone: DeadlineTone } => {
  const dias = differenceInCalendarDays(deadline, Date.now());
  if (dias < 0) {
    return {
      text: dias === -1 ? "o prazo era ontem" : `o prazo passou há ${-dias} dias`,
      tone: "past",
    };
  }
  if (dias === 0) return { text: "o prazo é hoje", tone: "near" };
  if (dias === 1) return { text: "o prazo é amanhã", tone: "near" };
  if (dias <= 7) return { text: `prazo daqui a ${dias} dias`, tone: "near" };
  return { text: `prazo ${formatDue(deadline)}`, tone: "calm" };
};

/**
 * O mesmo prazo, curto, para a linha de metadados de um cartão — onde "o
 * prazo passou há 3 dias" não cabe ao lado da data e das etiquetas.
 */
export const shortDeadline = (deadline: number): { text: string; tone: DeadlineTone } => {
  const dias = differenceInCalendarDays(deadline, Date.now());
  if (dias < -1) return { text: `prazo há ${-dias} dias`, tone: "past" };
  if (dias === -1) return { text: "prazo ontem", tone: "past" };
  if (dias === 0) return { text: "prazo hoje", tone: "near" };
  if (dias === 1) return { text: "prazo amanhã", tone: "near" };
  if (dias <= 7) return { text: `prazo em ${dias} dias`, tone: "near" };
  return { text: `prazo ${format(deadline, "d MMM", { locale: pt })}`, tone: "calm" };
};

/** A cor do prazo: cinzento longe, âmbar perto ou passado. Nunca vermelho —
 *  e a palavra "prazo" vai sempre ao lado. */
export const deadlineToneClass: Record<DeadlineTone, string> = {
  calm: "text-slate-500 dark:text-slate-400",
  near: "font-medium text-amber-700 dark:text-amber-500",
  past: "font-medium text-amber-700 dark:text-amber-500",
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
