export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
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
   * Resto de quando Principal, Backlog e Um dia/Talvez faziam parte da
   * aplicação. São projetos como os outros; isto só serve para os endereços
   * antigos (/principal, /backlog, /um-dia) irem dar a eles. Não distingue
   * nada mais, e os projetos novos nascem sem ele.
   */
  slug?: string | null;
}

export interface Section {
  id: string;
  name: string;
  /** Free text under the section's name: what the column is for, a limit, a
   *  convention. Shown in both views, edited from the board's section menu. */
  description?: string | null;
  /** Coluna de espera: o que lá está aguarda outra pessoa. Vem do SQLite como
   *  0/1 (ou nulo, antes de alguém mexer) — ler sempre por verdade. */
  waiting?: boolean | number | null;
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

/**
 * Uma tarefa `mono` é atómica: faz-se e fica completa, sem subtarefas. Uma
 * `multi` é feita de passos, e o próximo por dar é o que se destaca nas listas.
 *
 * É uma escolha da pessoa e não uma dedução do que a tarefa tem: uma `multi`
 * acabada de declarar ainda não tem subtarefas, e é justamente aí que o ecrã
 * tem de oferecer o sítio para as pôr. O que se garante é o inverso — uma
 * tarefa com subtarefas nunca é `mono` (ver o servidor).
 */
export type TaskKind = "mono" | "multi";

export interface Task {
  id: string;
  title: string;
  description: string;
  status: "pending" | "doing" | "done";
  priority: number; // 1 to 4 (1 is highest)
  listId: string;
  sectionId: string | null; // null means inbox or unsectioned
  ownerId: string;
  /**
   * A data PLANEADA: o dia em que conto fazer a tarefa. É dela que vivem o
   * plano do dia, o Hoje e as "atrasadas". O nome do campo é de antes de
   * haver prazo, e ficou para não reescrever a base de dados.
   */
  dueDate: number | null;
  /**
   * O prazo: até quando TEM de estar feita — quase sempre uma data de fora.
   * Não planeia nada; informa. Passado lê-se "o prazo passou", nunca a
   * vermelho (ver `describeDeadline`).
   */
  deadline?: number | null;
  /** Âncora do dia: a meia-noite do dia em que esta é a tarefa que tem MESMO
   *  de acontecer. Uma por dia — o servidor tira-a à anterior. */
  anchorFor?: number | null;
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
  /** O objetivo a que esta tarefa pertence, se pertencer a algum. A maioria não
   *  pertence — é manutenção, e está bem assim. Obrigar a preencher produzia
   *  campos a mentir. */
  goalId?: string | null;
  /**
   * A posição desta tarefa DENTRO do objetivo, quando o utilizador as arrumou
   * à mão.
   *
   * Tem de ser um campo próprio e não o `order`: esse é reescrito sempre que a
   * tarefa é arrastada na lista onde vive, e é isso que fazia o próximo passo
   * de um objetivo mudar por se ter arrumado o Principal.
   *
   * Nulo enquanto ninguém arrastou nada nesse objetivo — e aí quem decide é a
   * ordem automática (`stepOrder`). Ao primeiro arrasto todos os passos desse
   * objetivo ganham um valor de uma vez, e a ordem passa a ser dele. Tarefas
   * criadas depois nascem nulas e vão para o fim.
   */
  goalOrder?: number | null;
  /** Atómica ou feita de passos — ver `TaskKind`. Ausente só em respostas de um
   *  servidor anterior a esta coluna; lê-se como `mono`. */
  kind?: TaskKind;
  /** Era uma tarefa independente e foi posta dentro de outra: pode voltar a
   *  sê-lo (vai para a Entrada). Vem do SQLite como 1 ou nulo. */
  movedIn?: boolean | number | null;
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
 * Um objetivo: o que se pretende atingir, e o contexto de uma série de tarefas.
 *
 * O nome faz trabalho. "Assunto" — que esta entidade chegou a chamar-se — aceita
 * qualquer coisa; "objetivo" obriga a completar a frase "quero chegar a…". Uma
 * boa parte do valor disto é a clareza que o próprio nome força no momento de
 * criar.
 *
 * NÃO é um projeto e NÃO é uma tarefa grande. Um projeto é um plano, que se
 * define porque já se sabe o que lá vai dentro. Um objetivo pode ser uma coisa
 * cujos passos vão aparecendo conforme o tema se desenrola — por isso a app
 * nunca pede o plano todo, só o passo seguinte, e a lista completa só aparece
 * a quem a for abrir.
 *
 * Também não contém tarefas — elas apontam para ele, como já apontam para uma
 * área. Uma segunda árvore por cima das subtarefas confundiria as duas.
 *
 * DOIS EIXOS DE TEMPO, porque há duas naturezas diferentes:
 *   `horizon`  — grosseiro, para o que se escolhe. Uma data que passa fica
 *                registada como falha; um trimestre que roda é só voltar a
 *                decidir.
 *   `dueDate`  — uma data a sério, para o que chega de fora. Um prazo imposto
 *                por outros é um facto, não uma aspiração: escondê-lo não
 *                protege de nada, só tira o aviso. Passar não é falhar consigo
 *                próprio, é estar atrasado — que é outra coisa.
 * Qualquer um deles é opcional, e podem coexistir.
 *
 * DE QUEM É A BOLA: o estado `espera` quer dizer "deleguei / perguntei / estou
 * à espera de alguém", e é onde vive metade do trabalho de um objetivo que
 * chegou de fora. Separá-lo de `aberto` é o que permite ter oito objetivos
 * vivos e só três a pesarem no dia.
 *
 * `arquivado` mostra-se como "já não é para agora": a mesma informação sem a
 * palavra que envergonha, e a porta fica aberta.
 */
export type GoalHorizon = "mes" | "trimestre" | "ano" | "um-dia";
export type GoalStatus = "aberto" | "espera" | "conseguido" | "arquivado";

export interface Goal {
  id: string;
  name: string;
  /** Porque é que isto importa: o que muda quando estiver conseguido, ou — num
   *  pedido de fora — ao que vem. Fica sempre à vista. */
  why?: string | null;
  areaId?: string | null;
  horizon?: GoalHorizon | null;
  dueDate?: number | null;
  /** Quem pediu, quando foi pedido por alguém. Um contacto do Diretório. */
  requesterId?: string | null;
  /** O assunto do email, o número do processo — de onde isto veio. */
  reference?: string | null;
  status: GoalStatus;
  /** Em quem está a bola enquanto o estado for `espera`. Nulo quer dizer
   *  "alguém", sem nome — não obriga a escolher um contacto para poder dizer
   *  a verdade. */
  waitingOnId?: string | null;
  /** Desde quando se espera. Decidido no servidor, como o `closedAt`. */
  waitingSince?: number | null;
  /** Ponto de situação: onde isto vai, em texto livre. Existe pelo custo de
   *  voltar — pegar num objetivo duas semanas depois sem ter de reconstruir
   *  onde se ia. */
  note?: string | null;
  noteAt?: number | null;
  ownerId: string;
  order: number;
  createdAt: number;
  /** Quando passou a conseguido ou arquivado. Decidido no servidor. */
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
  /** A secção que este bloco recebe: no planeamento, acrescentar uma tarefa
   *  dessa secção põe-na logo aqui. Vários blocos podem receber a mesma: o
   *  primeiro que não estiver cheio, pela ordem dos blocos. */
  sectionId?: string | null;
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

