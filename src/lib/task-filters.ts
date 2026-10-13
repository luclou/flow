import { Task } from "@/src/types";
import { dueState } from "@/src/lib/dates";
import { todayStart } from "@/src/lib/planning";

/**
 * Os filtros das listas, do Hoje e dos quadros — uma regra só para os três.
 *
 * Dentro de um grupo as escolhas SOMAM ("Casa ou Trabalho"); entre grupos
 * ESTREITAM ("de Casa e em que executo"). É a leitura que se espera de chips
 * lado a lado, e a única em que acrescentar uma área nunca esvazia o ecrã.
 *
 * Um grupo vazio não filtra. Os valores "none" representam a falta do campo
 * (sem área, por classificar, sem responsável…), porque "o que ainda não
 * arrumei" é muitas vezes exactamente o que se anda à procura.
 */

export type DueFilter = "overdue" | "today" | "week" | "none";
/** O prazo: já passou, nos próximos 7 dias (hoje incluído), ou nenhum. */
export type DeadlineFilter = "past" | "week" | "none";
export const NONE = "none";

export interface TaskFilters {
  areas: string[];
  /** Graus de responsabilidade, como texto ("0".."3"), ou `none`. */
  rings: string[];
  priorities: number[];
  due: DueFilter[];
  deadlines: DeadlineFilter[];
  assignees: string[];
  labels: string[];
  goals: string[];
  kinds: ("mono" | "multi")[];
  sections: string[];
}

export const EMPTY_FILTERS: TaskFilters = {
  areas: [], rings: [], priorities: [], due: [], deadlines: [], assignees: [], labels: [], goals: [], kinds: [], sections: [],
};

export type FilterKey = keyof TaskFilters;

export const activeCount = (f: TaskFilters): number =>
  (Object.keys(f) as FilterKey[]).reduce((n, k) => n + f[k].length, 0);

export const toggle = <K extends FilterKey>(f: TaskFilters, key: K, value: TaskFilters[K][number]): TaskFilters => {
  const list = f[key] as unknown[];
  const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  return { ...f, [key]: next };
};

const matchesDue = (t: Task, d: DueFilter): boolean => {
  if (d === "none") return t.dueDate == null;
  if (t.dueDate == null || t.status === "done") return false;
  if (d === "week") {
    const start = todayStart();
    return t.dueDate >= start && t.dueDate < start + 7 * 86_400_000;
  }
  return dueState(t.dueDate, t.status) === d;
};

const matchesDeadline = (t: Task, d: DeadlineFilter): boolean => {
  if (d === "none") return t.deadline == null;
  if (t.deadline == null || t.status === "done") return false;
  const start = todayStart();
  if (d === "past") return t.deadline < start;
  return t.deadline >= start && t.deadline < start + 7 * 86_400_000;
};

const anyOf = <T,>(chosen: T[], test: (v: T) => boolean) => chosen.length === 0 || chosen.some(test);

export const matchesFilters = (t: Task, f: TaskFilters): boolean =>
  anyOf(f.areas, (a) => (a === NONE ? !t.areaId : t.areaId === a)) &&
  anyOf(f.rings, (r) => (r === NONE ? t.responsibility == null : String(t.responsibility) === r)) &&
  anyOf(f.priorities, (p) => (t.priority ?? 4) === p) &&
  anyOf(f.due, (d) => matchesDue(t, d)) &&
  anyOf(f.deadlines, (d) => matchesDeadline(t, d)) &&
  anyOf(f.assignees, (a) => (a === NONE ? !t.assigneeId : t.assigneeId === a)) &&
  anyOf(f.labels, (l) => (l === NONE ? (t.labels ?? []).length === 0 : (t.labels ?? []).includes(l))) &&
  anyOf(f.goals, (g) => (g === NONE ? !t.goalId : t.goalId === g)) &&
  anyOf(f.kinds, (k) => (t.kind ?? "mono") === k) &&
  anyOf(f.sections, (s) => (s === NONE ? !t.sectionId : t.sectionId === s));

export const applyFilters = (tasks: Task[], f: TaskFilters): Task[] =>
  activeCount(f) === 0 ? tasks : tasks.filter((t) => matchesFilters(t, f));
