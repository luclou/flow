import { differenceInCalendarDays } from "date-fns";
import { Goal, GoalHorizon, GoalStatus, Task } from "@/src/types";
import { formatDue } from "@/src/lib/dates";
import { effectivePlanning, todayStart } from "@/src/lib/planning";

/**
 * Objetivos: o vocabulário, as contas, e de quem é a bola.
 *
 * O QUE ISTO DELIBERADAMENTE NÃO TEM: percentagem de conclusão. Um objetivo não
 * está 40% conseguido por estarem fechadas 4 das 10 tarefas — as que faltam
 * podem ser as difíceis, e as que se fizeram podem ter sido as erradas. Um
 * número falsamente preciso desencoraja a única pergunta que interessa.
 *
 * E não tem "parado há N semanas" para o que está COMIGO. Uma lista do que não
 * andou por minha causa não produz acção: produz fuga da aplicação inteira.
 *
 * MAS TEM TEMPO NO QUE ESTÁ COM OUTROS, e a distinção é o desenho todo. Estar à
 * espera de uma resposta há três semanas não é uma falha de carácter — é um
 * facto sobre outra pessoa, e é exactamente a informação que falta para agir. O
 * silêncio de quem nos deve uma resposta é a maneira mais comum de um objetivo
 * delegado desaparecer da cabeça e rebentar um mês depois.
 */

export const HORIZON_LABEL: Record<GoalHorizon, string> = {
  mes: "este mês",
  trimestre: "este trimestre",
  ano: "este ano",
  "um-dia": "um dia",
};

/** Do mais perto ao mais longe — é a ordem em que se escolhe e em que se lê. */
export const HORIZONS: GoalHorizon[] = ["mes", "trimestre", "ano", "um-dia"];

export const STATUS_LABEL: Record<GoalStatus, string> = {
  aberto: "a andar",
  espera: "à espera",
  conseguido: "conseguido",
  // Não "abandonado": é a mesma informação sem a palavra que envergonha, e
  // deixa a porta aberta para voltar.
  arquivado: "já não é para agora",
};

/** Um objetivo fechado — conseguido ou arquivado — sai da frente. */
export const isClosed = (goal: Goal): boolean =>
  goal.status === "conseguido" || goal.status === "arquivado";

/**
 * Onde um objetivo está, de verdade. É uma leitura e não um campo: três destas
 * quatro situações derivam das tarefas que apontam para ele, e um campo a
 * dizer o mesmo acabaria a discordar delas.
 *
 *   por-clarificar     chegou, ainda não há passo nenhum — nem feito nem por
 *                      fazer. O primeiro passo é descobrir o que isto é.
 *   sem-proximo-passo  já andou, e neste momento não há nada a seguir. É a
 *                      situação mais perigosa de todas (ver GoalPrompt).
 *   comigo             há um passo aberto e é meu.
 *   espera             a bola está com outra pessoa. Único que é declarado à
 *                      mão, porque a app não tem como saber que um email saiu.
 */
export type GoalSituation = "por-clarificar" | "sem-proximo-passo" | "comigo" | "espera";

export const situationOf = (goal: Goal, tasks: Task[]): GoalSituation => {
  if (goal.status === "espera") return "espera";
  const { done, open } = tallyOf(goal.id, tasks);
  if (done + open === 0) return "por-clarificar";
  return open > 0 ? "comigo" : "sem-proximo-passo";
};

export const SITUATION_LABEL: Record<GoalSituation, string> = {
  "por-clarificar": "por clarificar",
  "sem-proximo-passo": "sem próximo passo",
  comigo: "comigo",
  espera: "à espera de resposta",
};

/**
 * Por que ordem os passos de um objetivo se lêem — e portanto qual deles é "o
 * próximo".
 *
 * O QUE ISTO SUBSTITUIU, E PORQUÊ: a primeira versão era `prioridade, depois
 * order`. Não servia. Quase nenhuma tarefa leva prioridade, por isso o
 * desempate decidia quase sempre — e `order` é reescrito cada vez que se
 * arrasta a tarefa na lista onde ela vive (`(vizinhoDeCima + vizinhoDeBaixo)/2`
 * no ListView). O próximo passo de um objetivo mudava conforme se tinha
 * arrumado o Principal, uma decisão sobre outra coisa completamente diferente,
 * e não havia nada no ecrã a explicá-lo.
 *
 * Os quatro critérios daqui querem todos dizer a mesma coisa — "qual vem
 * primeiro no tempo" — e nenhum deles muda por causa de arrumação:
 *
 *   1. o que foi planeado para HOJE. Se de manhã se decidiu que era aquele, é
 *      aquele; o sinal já existia e estava a ser ignorado.
 *   2. o que tem data, a mais próxima primeiro. Uma tarefa com data é mais "a
 *      seguir" do que uma sem.
 *   3. prioridade.
 *   4. a mais antiga, por `createdAt` — que quer sempre dizer o mesmo, ao
 *      contrário do `order`, que quer dizer "onde a arrastei".
 */
export const stepOrder = (a: Task, b: Task, day: number = todayStart()): number => {
  const hojeA = effectivePlanning(a).plannedFor === day ? 0 : 1;
  const hojeB = effectivePlanning(b).plannedFor === day ? 0 : 1;
  if (hojeA !== hojeB) return hojeA - hojeB;

  if (a.dueDate != null && b.dueDate != null && a.dueDate !== b.dueDate) return a.dueDate - b.dueDate;
  if (a.dueDate != null && b.dueDate == null) return -1;
  if (a.dueDate == null && b.dueDate != null) return 1;

  const pa = a.priority ?? 4;
  const pb = b.priority ?? 4;
  if (pa !== pb) return pa - pb;

  return a.createdAt - b.createdAt;
};

/**
 * A ordem em que os passos de um objetivo se lêem.
 *
 * DUAS ORDENS, E QUAL MANDA: enquanto ninguém tiver arrastado nada neste
 * objetivo, manda a automática do `stepOrder`. Ao primeiro arrasto todos os
 * passos abertos recebem um `goalOrder` de uma vez (ver `reorderSteps`), e a
 * partir daí manda a arrumação à mão — porque foi uma decisão, e a app não tem
 * nada que a desfazer no refresh seguinte.
 *
 * Tarefas criadas depois disso nascem sem `goalOrder` e vão para o fim, onde
 * se ordenam entre si pela regra automática. Uma tarefa nova nunca salta para
 * a frente de uma ordem que alguém montou à mão.
 */
const isManual = (passos: Task[]): boolean => passos.some((t) => t.goalOrder != null);

export const sortSteps = (passos: Task[], day: number = todayStart()): Task[] => {
  const manual = isManual(passos);
  return [...passos].sort((a, b) => {
    if (manual) {
      const ga = a.goalOrder ?? Number.POSITIVE_INFINITY;
      const gb = b.goalOrder ?? Number.POSITIVE_INFINITY;
      if (ga !== gb) return ga - gb;
    }
    return stepOrder(a, b, day);
  });
};

/** Todos os passos por dar de um objetivo, na ordem em que se lêem. */
export const openStepsOf = (goalId: string, tasks: Task[], day: number = todayStart()): Task[] =>
  sortSteps(tasks.filter((t) => t.goalId === goalId && t.status !== "done" && t.parentId == null), day);

/** Os passos já dados — as provas. Do mais recente para o mais antigo. */
export const doneStepsOf = (goalId: string, tasks: Task[]): Task[] =>
  tasks
    .filter((t) => t.goalId === goalId && t.status === "done" && t.parentId == null)
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));

/**
 * Os `goalOrder` a gravar depois de mover um passo da posição `from` para a
 * posição `to` dentro da lista já ordenada.
 *
 * Reescreve TODOS os passos abertos e não só o que se mexeu. Gravar apenas um
 * deixava os outros a nulo e a ordem manual a valer para um único elemento —
 * que é o mesmo que não valer. Índices inteiros e seguidos, porque a lista é
 * de meia dúzia de itens e não vale a pena o esquema de floats do ListView.
 */
export const reorderSteps = (passos: Task[], from: number, to: number): { id: string; goalOrder: number }[] => {
  const next = [...passos];
  const [movido] = next.splice(from, 1);
  if (!movido) return [];
  next.splice(to, 0, movido);
  return next.map((t, i) => ({ id: t.id, goalOrder: i }));
};

/**
 * O próximo passo de um objetivo: o primeiro da lista.
 *
 * É a peça central da funcionalidade, e não um extra. A app nunca pede o plano
 * todo — um objetivo é muitas vezes uma coisa cujos passos vão aparecendo —,
 * só a próxima coisa concreta. Um objetivo sem uma acção ao lado é uma
 * declaração de intenções, e essas não movem ninguém.
 *
 * CHEGOU A HAVER um campo `nextStepId` para fixar um passo à mão. Foi deitado
 * fora: arrastar o passo para o topo diz exactamente a mesma coisa, e ter dois
 * gestos para a mesma intenção é ensinar duas maneiras de fazer o mesmo.
 */
export const nextStepOf = (goal: Goal, tasks: Task[], day: number = todayStart()): Task | undefined =>
  openStepsOf(goal.id, tasks, day)[0];

export interface GoalTally {
  /** Passos fechados que apontam para este objetivo — as provas. */
  done: number;
  open: number;
}

export const tallyOf = (goalId: string, tasks: Task[]): GoalTally => {
  let done = 0;
  let open = 0;
  for (const t of tasks) {
    if (t.goalId !== goalId || t.parentId != null) continue;
    if (t.status === "done") done++;
    else open++;
  }
  return { done, open };
};

/**
 * A frase do topo: quantos estão comigo, quantos esperam por alguém, quantos
 * ainda não sei o que são.
 *
 * É uma frase e não um painel de propósito. Responde ao que se pergunta às
 * nove da manhã — "o que é que está parado por minha causa?" — e nada mais.
 */
export const countSituations = (goals: Goal[], tasks: Task[]): Record<GoalSituation, number> => {
  const n: Record<GoalSituation, number> = {
    "por-clarificar": 0, "sem-proximo-passo": 0, comigo: 0, espera: 0,
  };
  for (const m of goals) if (!isClosed(m)) n[situationOf(m, tasks)]++;
  return n;
};

export type DeadlineTone = "calm" | "near" | "past";

/**
 * Como um PRAZO se lê hoje. Só para `dueDate` — o `horizon` nunca passa por
 * aqui, porque um horizonte não tem atraso nenhum.
 *
 * O tom nunca é vermelho e a cor nunca vai sozinha: vem sempre a palavra ao
 * lado, como no resto da app. Um prazo que passou informa, não repreende — a
 * data foi de outra pessoa, e estar atrasado é diferente de ter falhado.
 */
export const describeDeadline = (dueDate: number): { text: string; tone: DeadlineTone } => {
  const dias = differenceInCalendarDays(dueDate, Date.now());
  if (dias < 0) {
    return {
      text: dias === -1 ? "o prazo era ontem" : `o prazo passou há ${-dias} dias`,
      tone: "past",
    };
  }
  if (dias === 0) return { text: "o prazo é hoje", tone: "near" };
  if (dias === 1) return { text: "o prazo é amanhã", tone: "near" };
  if (dias <= 7) return { text: `prazo daqui a ${dias} dias`, tone: "near" };
  return { text: `prazo ${formatDue(dueDate)}`, tone: "calm" };
};

/**
 * Há quanto tempo se espera. Em dias e semanas inteiras, e nunca em horas: o
 * que interessa é a ordem de grandeza — "há três semanas" faz agir, "há 19
 * dias e 4 horas" é precisão a mais para a decisão que se vai tomar.
 */
export const describeWaiting = (since: number): string => {
  const dias = differenceInCalendarDays(Date.now(), since);
  if (dias <= 0) return "desde hoje";
  if (dias === 1) return "desde ontem";
  if (dias < 14) return `há ${dias} dias`;
  return `há ${Math.floor(dias / 7)} semanas`;
};

/**
 * A ordem dentro de cada grupo: quem tem prazo primeiro, do mais perto ao mais
 * longe, e o resto pela ordem de criação. Um prazo imposto ganha à preferência
 * de arrumação — é a única coisa na lista que não é negociável.
 */
export const byDeadlineThenOrder = (a: Goal, b: Goal): number => {
  if (a.dueDate != null && b.dueDate != null) return a.dueDate - b.dueDate;
  if (a.dueDate != null) return -1;
  if (b.dueDate != null) return 1;
  return a.order - b.order;
};

/** Os fechados lêem-se do mais recente para o mais antigo: o que se fechou
 *  ontem ainda interessa, e o de há um ano é história. */
export const byClosedAt = (a: Goal, b: Goal): number => (b.closedAt ?? 0) - (a.closedAt ?? 0);
