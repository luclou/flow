export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  ownerId: string;
  createdAt: number;
}

export interface List {
  id: string;
  name: string;
  ownerId: string;
  workspaceId: string;
  viewType: "list" | "kanban";
  createdAt: number;
  /**
   * Client-side (zero-knowledge) encryption for this workspace's task
   * title/description. Set only at creation — the server never sees the
   * passphrase, only a random salt and a verification blob it cannot invert.
   * See src/lib/crypto.ts.
   */
  encrypted?: boolean;
  encSalt?: string | null;
  encCheck?: string | null;
  /**
   * Não-nulo marca um espaço que faz parte da aplicação (Principal, Backlog):
   * aparece no grupo de topo da barra lateral, tem endereço próprio (/principal,
   * /backlog) e não pode ser eliminado. Nulo é um projeto normal.
   */
  slug?: string | null;
}

export interface Section {
  id: string;
  name: string;
  /** Free text under the section's name: what the column is for, a limit, a
   *  convention. Shown in both views, edited from the board's section menu. */
  description?: string | null;
  listId: string;
  ownerId: string;
  order: number;
}

export interface Label {
  id: string;
  name: string;
  color: string;
  ownerId: string;
}

export interface Contact {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  ownerId: string;
  createdAt: number;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: "pending" | "doing" | "done";
  priority: number; // 1 to 4 (1 is highest)
  listId: string;
  sectionId: string | null; // null means inbox or unsectioned
  ownerId: string;
  dueDate: number | null;
  order: number;
  createdAt: number;
  updatedAt: number;
  /**
   * Quando a tarefa passou a `done`. Null enquanto estiver por fazer, e
   * limpo se for reaberta.
   *
   * Existe porque o `updatedAt` não serve para a mesma pergunta: ele é
   * carimbado por QUALQUER escrita, e reordenar subtarefas reescreve a `order`
   * de todas as irmãs de uma vez. Uma subtarefa fechada há uma semana ficava
   * com `updatedAt` de hoje e o plano do dia dava-a por feita hoje.
   *
   * Nulo também nas que já estavam fechadas antes desta coluna existir — não
   * se inventa um instante que não se sabe, e "não sei quando" nunca é "hoje".
   */
  completedAt?: number | null;
  labels: string[]; // Label IDs
  parentId: string | null;
  assigneeId?: string | null;
  requesterId?: string | null;
  /** Free text: an email subject or a link back to where the task came from. */
  reference?: string | null;
  /**
   * Responsibility wheel: which slice (area) and which ring the task sits in.
   * Both null until the user classifies it by hand — there is deliberately no
   * rule that fills them in, so anything unclassified stays in the tray.
   */
  areaId?: string | null;
  responsibility?: Responsibility | null;
  /** O objetivo que esta tarefa serve, se servir algum. A maioria não serve —
   *  é manutenção, e está bem assim. Obrigar a preencher produzia campos a
   *  mentir. */
  goalId?: string | null;
  /**
   * Plano vs extra — ver src/lib/planning.ts. Definidos no momento em que a
   * tarefa recebe uma data e nunca recalculados. `planned` é true só para o que
   * foi escolhido no ecrã de planeamento; tudo o resto é extra.
   */
  planned?: boolean | null;
  /** Em que bloco da agenda a tarefa foi arrumada, no planeamento do dia. */
  blockId?: string | null;
  /** O dia a que a tarefa foi atribuída, à meia-noite. */
  plannedFor?: number | null;
  plannedAt?: number | null;
}

/** Ring index, from the centre out. 0 is where the work is most yours. */
export type Responsibility = 0 | 1 | 2 | 3;

export const RESPONSIBILITY_RINGS: { value: Responsibility; name: string }[] = [
  { value: 0, name: "Executo" },
  { value: 1, name: "Decido com outros" },
  { value: 2, name: "Delego" },
  { value: 3, name: "Acompanho" },
];

/**
 * Um objetivo: o porquê, e o horizonte para lá do dia.
 *
 * Não contém tarefas — elas apontam para ele, como já apontam para uma área.
 *
 * `horizon` é grosseiro de propósito. Uma data que passa fica registada como
 * falha; um trimestre que roda é só voltar a decidir.
 *
 * `posto-de-lado` em vez de "abandonado": é a mesma informação sem a palavra
 * que envergonha, e deixa a porta aberta.
 */
export type GoalHorizon = "mes" | "trimestre" | "ano" | "um-dia";
export type GoalStatus = "activo" | "espera" | "conseguido" | "posto-de-lado";

export interface Goal {
  id: string;
  name: string;
  /** Porque é que isto importa. Fica sempre à vista: é o que reacende o
   *  interesse que criou o objetivo, e é o interesse que move. */
  why?: string | null;
  areaId?: string | null;
  horizon: GoalHorizon;
  status: GoalStatus;
  ownerId: string;
  order: number;
  createdAt: number;
  /** Quando passou a conseguido ou posto de lado. Decidido no servidor. */
  closedAt?: number | null;
}

/**
 * Uma ligação entre duas tarefas do mesmo espaço.
 *
 * Não tem direcção: A–B é a mesma coisa que B–A. O servidor guarda o par
 * sempre ordenado (o id menor em `taskId`), por isso não se pode assumir que
 * `taskId` é "a tarefa de onde se partiu" — para saber a outra ponta a partir
 * de uma tarefa, usar `otherEndOf` em src/lib/links.ts.
 */
export interface TaskLink {
  id: string;
  taskId: string;
  linkedTaskId: string;
  ownerId: string;
  createdAt: number;
}

/**
 * Um comentário numa tarefa: o registo do que foi acontecendo enquanto ela
 * esteve aberta. A descrição diz o que a tarefa é; os comentários dizem o que
 * se passou.
 */
export interface Comment {
  id: string;
  taskId: string;
  /** Em claro no cliente; cifrado se a tarefa viver num espaço cifrado. */
  body: string;
  ownerId: string;
  createdAt: number;
  updatedAt: number;
}

/**
 * Um bloco da agenda: um pedaço de tempo do dia com um nome ("Manhã", "Tarde").
 *
 * `perTaskMinutes` é o custo que se conta por cada tarefa arrumada no bloco —
 * uma estimativa grosseira de propósito. A alternativa era estimar tarefa a
 * tarefa, que é trabalho a mais no momento do planeamento e mais errado na
 * mesma; o que interessa é saber se o bloco já vai cheio.
 */
export interface Block {
  id: string;
  name: string;
  /** Quanto tempo o bloco tem ao todo. */
  totalMinutes: number;
  /** O que se conta por cada tarefa que lá entra. */
  perTaskMinutes: number;
  /** Texto livre sobre como executar o bloco, à mão no plano do dia. */
  instructions?: string | null;
  ownerId: string;
  order: number;
  createdAt: number;
}

/** A slice of the wheel: an area of work, ordered by `order`. */
export interface Area {
  id: string;
  name: string;
  /** Hex, from the same palette as labels — the slice fill derives from it. */
  color: string;
  ownerId: string;
  order: number;
  createdAt: number;
}

