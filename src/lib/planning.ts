import { Task } from "@/src/types";

/**
 * Plano vs extra.
 *
 * A ideia é separar o que foi posto no dia de propósito, numa revisão, do que
 * foi acrescentado a reagir ao que apareceu. A app não julga o resultado: só
 * mostra os dois números lado a lado.
 *
 * O modelo guarda três coisas no momento em que uma tarefa recebe uma data:
 *
 *   planned    — foi escolhida no planeamento (true) ou apareceu (false)
 *   plannedFor — o DIA a que foi atribuída, à meia-noite
 *   plannedAt  — o instante, só para auditoria
 *
 * ONDE `planned` SE DECIDE: houve um primeiro desenho em que isto vinha de um
 * interruptor global Planeamento/Execução no cabeçalho. Não resultou — marcar
 * uma data dava dois resultados diferentes conforme um estado que se podia
 * esquecer ligado, e que se aplicava também no modal e na vista lista, onde
 * não havia nada no ecrã a avisar. Agora vem do SÍTIO: só o ecrã de
 * planeamento (src/components/views/PlanDayView.tsx) passa "planning"; todos
 * os outros caminhos passam "execution". O modelo aqui não mudou uma linha, e
 * os dados antigos continuam a ler-se na mesma.
 *
 * `plannedFor` guarda o dia de destino e não o dia da classificação, e é isso
 * que faz as duas exigências do desenho encaixarem ao mesmo tempo:
 *
 *   - uma tarefa planeada ontem e não concluída tem plannedFor = ontem, logo
 *     não entra no plano de hoje (aparece nas candidatas, na secção onde
 *     vive, com a etiqueta vermelha da data atrasada);
 *   - uma tarefa planeada hoje para sexta tem plannedFor = sexta, logo entra no
 *     plano de sexta quando sexta chegar — o que não aconteceria se
 *     guardássemos apenas o instante da classificação.
 *
 * A classificação é feita uma vez, quando a data é atribuída, e nunca é
 * recalculada.
 */

export type PlanningMode = "planning" | "execution";

/** Meia-noite do dia de um instante, na hora local. */
export const startOfDay = (ms: number): number => new Date(ms).setHours(0, 0, 0, 0);

export const todayStart = (): number => startOfDay(Date.now());

/**
 * Meia-noite de amanhã. Planear a véspera é o caso normal e não a excepção, e
 * a data de destino tem de ser o dia todo e não "esta hora, amanhã": uma tarefa
 * largada às 23h passaria a vencer às 23h de amanhã, o que não é o que ninguém
 * quis dizer ao arrastá-la.
 *
 * Avança pelo calendário e não somando 24 horas, que nos dias de mudança da
 * hora davam 23h ou 25h e caíam no dia errado.
 */
export const tomorrowStart = (): number => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  return d.getTime();
};

/**
 * Os campos a gravar quando uma tarefa recebe (ou perde) uma data.
 * Limpar a data limpa a classificação: sem data, não pertence a plano nenhum.
 */
export const classifyDue = (
  dueDate: number | null,
  mode: PlanningMode,
): Pick<Task, "dueDate" | "planned" | "plannedFor" | "plannedAt"> =>
  dueDate == null
    ? { dueDate: null, planned: null, plannedFor: null, plannedAt: null }
    : {
        dueDate,
        planned: mode === "planning",
        plannedFor: startOfDay(dueDate),
        plannedAt: Date.now(),
      };

/**
 * Tarefas criadas antes deste sistema existir não têm classificação. Contam
 * como planeadas, para não penalizar dados antigos, e o dia a que pertencem
 * deriva da própria data de conclusão.
 */
export const effectivePlanning = (task: Task): { planned: boolean; plannedFor: number | null } => {
  if (task.planned != null && task.plannedFor != null) {
    return { planned: !!task.planned, plannedFor: task.plannedFor };
  }
  return { planned: true, plannedFor: task.dueDate == null ? null : startOfDay(task.dueDate) };
};

export type DayBucket = "plan" | "extra" | "other";

/**
 * Onde uma tarefa cai no dia `day`. Só pertence ao dia quem tem `plannedFor`
 * exactamente igual a ele: "other" é tudo o resto — sem data, de dias
 * anteriores, ou planeado para mais tarde.
 *
 * A igualdade estrita importa. Com `plannedFor >= day` uma tarefa marcada em
 * modo Planeamento para sexta entrava no plano de hoje, e o resumo do
 * cabeçalho contava-a (dizia 1/4 onde a vista, que filtra por data antes de
 * agrupar, dizia 1/3).
 */
export const dayBucket = (task: Task, day: number = todayStart()): DayBucket => {
  const { planned, plannedFor } = effectivePlanning(task);
  if (plannedFor !== day) return "other";
  return planned ? "plan" : "extra";
};

/**
 * A subtarefa cujo fecho foi o passo DESTE dia, se houve algum.
 *
 * Fechar a subtarefa activa não fecha a tarefa-mãe — uma tarefa grande
 * continua por fazer depois de se lhe dar um passo. Mas no âmbito do plano a
 * acção necessária do dia em relação a ela ficou feita, e é isso que esta
 * função identifica.
 *
 * O instante vem do `completedAt`, e não do `updatedAt`. Chegou a vir do
 * `updatedAt` durante um dia, e não sobreviveu ao primeiro contacto: ele é
 * carimbado por QUALQUER escrita, e acrescentar uma subtarefa reordena — e
 * portanto reescreve — todas as irmãs no mesmo segundo. Uma subtarefa fechada
 * há uma semana passava a dizer que tinha sido feita hoje.
 *
 * Uma subtarefa fechada antes de a coluna existir tem `completedAt` nulo e não
 * conta para dia nenhum. É o correcto: "não sei quando" nunca é "hoje".
 */
export const stepTakenOn = (subtasks: Task[] | undefined, day: number): Task | undefined => {
  // O fim do dia avança pelo calendário e não somando 24 horas, que nos dias
  // de mudança da hora davam 23h ou 25h — a mesma razão do `tomorrowStart`.
  const end = new Date(day);
  end.setDate(end.getDate() + 1);
  const until = end.getTime();
  return subtasks
    ?.filter((s) => s.status === "done" && s.completedAt != null && s.completedAt >= day && s.completedAt < until)
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))[0];
};

/**
 * Uma tarefa do plano dá-se por cumprida quando está concluída, ou — tendo
 * subtarefas — quando o passo do dia lhe foi dado.
 *
 * A ideia é premiar o arranque: numa tarefa grande, o difícil é começar, e
 * exigir o fecho completo para o dia contar apaga esse esforço.
 *
 * O QUE MUDOU, E PORQUÊ: durante um tempo contava QUALQUER subtarefa feita,
 * sem olhar a quando. O resultado era um plano que nascia já meio cumprido —
 * uma tarefa arrastada para hoje com uma subtarefa fechada na semana passada
 * entrava a contar, sem que nada tivesse sido feito hoje. O número deixava de
 * medir o dia e passava a medir o histórico. O passo tem de ser DESTE dia.
 *
 * Vive aqui, num sítio só, para a barra do dia, os cabeçalhos das zonas e os
 * contadores dos blocos não poderem discordar entre si.
 */
export const countsForPlan = (task: Task, subtasks?: Task[], day: number = todayStart()): boolean => {
  if (task.status === "done") return true;
  return !!stepTakenOn(subtasks, day);
};

export interface DayProgress {
  planDone: number;
  planTotal: number;
  /** Dos planDone, quantos contam por uma subtarefa em vez de estarem fechados. */
  planStarted: number;
  extraDone: number;
  extraTotal: number;
}

export const dayProgress = (
  tasks: Task[],
  day: number = todayStart(),
  subtasksByParent?: Map<string, Task[]>,
): DayProgress => {
  const p: DayProgress = { planDone: 0, planTotal: 0, planStarted: 0, extraDone: 0, extraTotal: 0 };
  for (const t of tasks) {
    const bucket = dayBucket(t, day);
    const subs = subtasksByParent?.get(t.id);
    if (bucket === "plan") {
      p.planTotal++;
      if (countsForPlan(t, subs, day)) {
        p.planDone++;
        if (t.status !== "done") p.planStarted++;
      }
    } else if (bucket === "extra") {
      p.extraTotal++;
      if (t.status === "done") p.extraDone++;
    }
  }
  return p;
};

/**
 * Uma tarefa que ficou para trás e tem de ser decidida antes de se planear o
 * dia — a pilha do primeiro passo do planeamento.
 *
 * Entra quem está por fazer e tem a data PLANEADA já passada, ou o PRAZO já
 * passado sem estar planeada para hoje ou mais tarde. A segunda metade importa:
 * decidir "amanhã" sobre uma tarefa de prazo vencido não muda o prazo, e sem
 * ela a tarefa voltava à pilha no dia seguinte, decidida ou não.
 *
 * Nunca entra o que está no "Um dia/Talvez": é para lá que vai o que se larga,
 * e lá não há datas a perseguir.
 */
export const needsTriage = (task: Task, somedayListId: string | null | undefined, today: number = todayStart()): boolean => {
  if (task.status === "done" || task.parentId) return false;
  if (somedayListId && task.listId === somedayListId) return false;
  const plannedPast = task.dueDate != null && startOfDay(task.dueDate) < today;
  const plannedAhead = task.dueDate != null && startOfDay(task.dueDate) >= today;
  const deadlinePast = task.deadline != null && startOfDay(task.deadline) < today;
  return plannedPast || (deadlinePast && !plannedAhead);
};

/** A próxima segunda-feira, sempre depois de hoje — numa segunda, a seguinte. */
export const nextMondayStart = (today: number = todayStart()): number => {
  const d = new Date(today);
  d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7));
  return d.setHours(0, 0, 0, 0);
};

/**
 * A ordem das candidatas no planeamento — uma lista só, sem grupos, por esta
 * ordem de critérios:
 *
 *   1. prazo vencido ou no próprio dia;
 *   2. planeada para o dia (sem estar ainda no plano);
 *   3. prazo mais próximo;
 *   4. prioridade mais alta;
 *   5. responsabilidade mais tua (Executo › Decido com outros › Delego ›
 *      Acompanho, e por classificar no fim);
 *   6. a mais antiga.
 *
 * `day` é o dia que se está a planear: no separador "Amanhã", "hoje" é amanhã.
 * É também a ordem de onde sai a âncora proposta — a primeira desta lista.
 */
/**
 * Os dois primeiros critérios de `candidateOrder`, à parte: 0 para prazo
 * vencido ou do dia, 1 para planeada para o dia, 2 para o resto. Os 0 e 1
 * formam o primeiro grupo das candidatas — o que é para este dia.
 */
export const candidateTier = (t: Task, day: number): 0 | 1 | 2 => {
  if (t.deadline != null && startOfDay(t.deadline) <= day) return 0;
  if (t.dueDate != null && startOfDay(t.dueDate) === day) return 1;
  return 2;
};

export const candidateOrder = (day: number) => {
  const tier = (t: Task) => candidateTier(t, day);
  const nullsLast = (v: number | null | undefined) => (v == null ? Infinity : v);
  return (a: Task, b: Task): number =>
    tier(a) - tier(b) ||
    nullsLast(a.deadline) - nullsLast(b.deadline) ||
    (a.priority ?? 4) - (b.priority ?? 4) ||
    nullsLast(a.responsibility) - nullsLast(b.responsibility) ||
    a.createdAt - b.createdAt;
};
