import { List, Task, Section, Label, Contact, Area, Block, Comment, TaskLink, Goal } from "../types";

const API_URL = "";

// Helper to get auth headers
const getHeaders = () => {
  const token = localStorage.getItem("auth_token");
  return {
    "Content-Type": "application/json",
    ...(token ? { "Authorization": `Bearer ${token}` } : {})
  };
};

export const NETWORK_BLOCKED_MESSAGE =
  "A tua rede está a bloquear o acesso à Flow. Costuma ser um filtro de navegação (rede de empresa, escola ou Wi-Fi público). Tenta noutra rede, ou pede que flow.luclou.com seja autorizado.";

// The server answers JSON on every /api route, including unknown ones. So HTML
// here did not come from us: a corporate web filter or captive portal answered
// in its place. Parsing it as JSON throws "Unexpected token '<'", which tells
// the user nothing, so name what actually happened.
export const SERVER_UNREACHABLE_MESSAGE =
  "A Flow está temporariamente inacessível — o servidor não respondeu. Tenta novamente daqui a pouco.";

export const readJson = async (res: Response) => {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    if (/^\s*<(?:!doctype|html)/i.test(text)) {
      // 5xx with an HTML body is Cloudflare's own error page (a 502, or 530 when
      // the tunnel is down) — the request did reach the edge, so blaming the
      // user's network would send them chasing the wrong thing.
      throw new Error(res.status >= 500 ? SERVER_UNREACHABLE_MESSAGE : NETWORK_BLOCKED_MESSAGE);
    }
    throw new Error("Resposta inválida do servidor.");
  }
};

// --- Estado da ligação -------------------------------------------------------
// O Pi está numa casa, ao fim de um túnel, e isto é consultado do telemóvel:
// ficar sem ele é o modo de falha mais provável que esta app tem. Era também o
// único invisível — o poller engolia o erro, o ecrã ficava com os dados da
// última resposta boa, com um ar perfeitamente normal, e continuava a aceitar
// cliques que não chegavam a lado nenhum.
//
// O sinal é recolhido aqui dentro e não em cada chamada, porque é aqui que se
// sabe a distinção que interessa: uma RESPOSTA do servidor, ainda que seja um
// 400 ou um 404, prova que ele está de pé. Só a ausência de resposta é uma
// quebra de ligação.

export type ConnectionState = "ok" | "down";

/**
 * Quanto tempo sem uma única resposta boa antes de o admitir no ecrã. Duas
 * voltas do poll mais folga: um pedido que falha sozinho enquanto os outros
 * respondem é um erro daquele pedido, não da ligação, e não merece uma barra.
 */
const DOWN_AFTER_MS = 12_000;

let connection: ConnectionState = "ok";
let lastOkAt = Date.now();
let lastError = "";
const connectionListeners = new Set<(state: ConnectionState, message: string) => void>();

const announceConnection = () =>
  connectionListeners.forEach((listener) => listener(connection, lastError));

const noteReachable = () => {
  lastOkAt = Date.now();
  if (connection === "ok") return;
  connection = "ok";
  lastError = "";
  announceConnection();
};

const noteUnreachable = (err: unknown) => {
  lastError = err instanceof Error ? err.message : String(err);
  if (connection === "down") return;
  if (Date.now() - lastOkAt < DOWN_AFTER_MS) return;
  connection = "down";
  announceConnection();
};

/**
 * Avisa quando a app deixa de chegar ao servidor — e quando volta a chegar. O
 * estado actual é entregue já, para quem subscreve não ficar à espera de uma
 * mudança que pode nunca vir.
 */
export const subscribeToConnection = (
  listener: (state: ConnectionState, message: string) => void,
) => {
  connectionListeners.add(listener);
  listener(connection, lastError);
  return () => {
    connectionListeners.delete(listener);
  };
};

/** Pedir tudo outra vez, agora. É o "tentar de novo" da barra de ligação. */
export const retryNow = () => scheduleRefresh();

if (typeof window !== "undefined") {
  // O sistema a dizer que não há rede é definitivo, e chega antes de qualquer
  // pedido chegar a falhar: não vale a pena esperar pelos 12 segundos.
  window.addEventListener("offline", () => {
    if (connection === "down") return;
    connection = "down";
    lastError = "";
    announceConnection();
  });
  // A rede ter voltado não prova que o Pi responda, por isso não se declara
  // aqui a ligação reposta — pede-se, e é a resposta que o diz.
  window.addEventListener("online", () => retryNow());
}

// Esperas entre tentativas de um POST que não chegou ao servidor. Curtas: cobrem
// a rede do telemóvel a piscar ou o Pi a reiniciar, não uma falha longa — essa
// é com a barra de ligação.
const POST_RETRY_MS = [800, 2500];

const newIdempotencyKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Disparado quando o servidor responde 401 a meio de uma sessão: o token
 * deixou de valer (a palavra-passe mudou noutro dispositivo, ou o token
 * expirou). O AuthProvider ouve e volta ao ecrã de entrada, em vez de a app
 * ficar a mostrar dados parados.
 */
export const SESSION_ENDED_EVENT = "flow:session-ended";

// Enquanto esta aba muda a sua própria palavra-passe, o token é trocado a meio:
// um pedido que saiu com o antigo volta com 401 sem a sessão ter acabado.
let rotatingToken = false;

export const fetchApi = async (endpoint: string, options: RequestInit = {}) => {
  const sentToken = localStorage.getItem("auth_token");
  // Um POST cria coisas; repeti-lo às cegas podia criar duas. Leva uma chave
  // que se mantém em todas as tentativas, e o servidor só executa a primeira
  // (ver "Escritas idempotentes" em server.ts). PUT e DELETE já são seguros
  // de repetir, por isso não precisam.
  const isPost = (options.method ?? "GET").toUpperCase() === "POST";
  const headers: Record<string, string> = {
    ...getHeaders(),
    ...(isPost ? { "Idempotency-Key": newIdempotencyKey() } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };
  const retries = isPost ? POST_RETRY_MS : [];

  let res!: Response;
  let body: any;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(`${API_URL}${endpoint}`, { ...options, headers });
    } catch (err) {
      // fetch() só rejeita quando não houve resposta nenhuma: DNS, ligação
      // recusada, rede em baixo. Um erro do servidor não passa por aqui.
      if (attempt < retries.length && navigator.onLine !== false) {
        await new Promise((r) => setTimeout(r, retries[attempt]));
        continue;
      }
      noteUnreachable(err);
      throw new Error(SERVER_UNREACHABLE_MESSAGE);
    }

    try {
      body = await readJson(res); // throws with a clear message if intercepted
      break;
    } catch (err) {
      // HTML onde devia vir JSON: quem respondeu foi um filtro de rede ou a
      // página de erro da Cloudflare, e não nós. Também é não chegar lá — e
      // com a chave é seguro tentar outra vez.
      if (attempt < retries.length) {
        await new Promise((r) => setTimeout(r, retries[attempt]));
        continue;
      }
      noteUnreachable(err);
      throw err;
    }
  }

  noteReachable();
  // Só conta se o token com que o pedido saiu ainda for o atual: se já foi
  // trocado (mudança de palavra-passe aqui ou noutra aba deste browser), o 401
  // é do token velho e a sessão continua.
  if (res.status === 401 && !rotatingToken && localStorage.getItem("auth_token") === sentToken) {
    window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
  }
  if (!res.ok) {
    throw new Error(body?.error || "Network error");
  }
  return body;
};

// --- Write barrier -----------------------------------------------------------
// Views update local state optimistically and then PUT. The polls below run
// every 5s, so a GET that left before the PUT landed comes back carrying the
// pre-write value; writing that into state undoes the change on screen a moment
// after the click (a toggled kanban snapping back to list, a checked task
// unchecking itself, a dragged card returning to its old column).
//
// Every response is therefore tagged with the epoch it was issued under, and
// every write bumps the epoch: once before, to invalidate polls already in
// flight, and once after it settles, to invalidate polls that started while the
// server was still holding the old value. Responses from a stale epoch are
// dropped rather than applied.
let writeEpoch = 0;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

const POLL_MS = 5000;

/**
 * Um grupo de subscritores da MESMA URL.
 *
 * Antes, cada subscribeTo* montava o seu próprio intervalo, e vários
 * componentes pediam exactamente a mesma coisa ao mesmo tempo: com o modal de
 * edição aberto no Principal eram 16 pollers para 9 URLs distintas — o
 * /api/lists ia ao Pi três vezes de cinco em cinco segundos para trazer o
 * mesmo, byte a byte. Agora há um intervalo por URL e a resposta é distribuída
 * por quem a estiver a ouvir.
 */
type PollGroup = {
  key: string;
  url: () => string;
  subscribers: Set<(data: any) => void>;
  timer: ReturnType<typeof setInterval>;
  fetch: () => void;
  inFlight: boolean;
  /** A última resposta aceite, com o epoch em que o foi (ver a barreira acima). */
  cache?: { epoch: number; data: unknown };
};

const groups = new Map<string, PollGroup>();

// Dropping a response leaves the UI on optimistic state, so re-poll instead of
// waiting out the 5s tick. Debounced: a burst of edits refreshes once, which
// matters because each refresh fans out to every active subscription and the
// server is a Raspberry Pi.
const scheduleRefresh = () => {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    groups.forEach((group) => group.fetch());
  }, 150);
};

// Takes a thunk, not a promise: the call must start after the epoch bump.
export const mutate =async <T>(op: () => Promise<T>): Promise<T> => {
  writeEpoch++;
  try {
    return await op();
  } finally {
    writeEpoch++;
    scheduleRefresh();
  }
};

/**
 * A URL de um grupo é recalculada a cada ciclo — a do Hoje leva o início do dia
 * e muda à meia-noite (ver subscribeToTasks). Quando muda, a chave do grupo tem
 * de mudar com ela; senão um componente montado já depois da meia-noite abria
 * um segundo grupo para a mesma URL, que é precisamente o duplicado que isto
 * veio remover.
 */
const rekey = (group: PollGroup, next: string) => {
  // Se já existe um grupo nessa URL, este fica onde está. Fundir os dois
  // obrigava a reescrever funções de cancelamento que já estão nas mãos dos
  // subscritores, e o pior caso de não o fazer — dois pollers para a mesma URL,
  // numa sessão que atravessou a meia-noite — é o que havia antes de tudo isto.
  if (groups.has(next)) return;
  groups.delete(group.key);
  group.key = next;
  group.cache = undefined; // era a resposta da URL antiga
  groups.set(next, group);
};

const createPoller = <T>(url: () => string, callback: (data: T) => void) => {
  const listener = callback as (data: unknown) => void;
  const key = url();
  let group = groups.get(key);

  if (group) {
    group.subscribers.add(listener);
    if (group.cache && group.cache.epoch === writeEpoch) {
      // Há resposta em casa e ninguém escreveu desde que ela chegou: serve-se
      // essa. Abrir o modal deixa de disparar pedidos para ir buscar o que o
      // ecrã por baixo já tinha.
      listener(group.cache.data);
    } else if (!group.inFlight) {
      // Sem pedido a caminho, pede-se. Com um a caminho, não — a resposta que
      // vem já é entregue a toda a gente, e um segundo pedido seria o
      // duplicado que se quis evitar.
      group.fetch();
    }
  } else {
    const fresh: PollGroup = {
      key,
      url,
      subscribers: new Set([listener]),
      timer: 0 as unknown as ReturnType<typeof setInterval>,
      fetch: () => {},
      inFlight: false,
    };
    fresh.fetch = () => {
      const issuedAt = writeEpoch;
      const requested = fresh.url();
      if (requested !== fresh.key) rekey(fresh, requested);
      fresh.inFlight = true;
      fetchApi(requested)
        .then((data) => {
          if (issuedAt !== writeEpoch) return; // predates a local write — discard
          fresh.cache = { epoch: issuedAt, data };
          fresh.subscribers.forEach((fn) => fn(data));
        })
        .catch(console.error)
        .finally(() => {
          fresh.inFlight = false;
        });
    };
    groups.set(key, fresh);
    fresh.timer = setInterval(fresh.fetch, POLL_MS);
    fresh.fetch();
    group = fresh;
  }

  const joined = group;
  return () => {
    joined.subscribers.delete(listener);
    // O último a sair apaga a luz: sem isto o intervalo continuava a pedir ao
    // Pi dados que já ninguém mostra.
    if (joined.subscribers.size === 0) {
      clearInterval(joined.timer);
      groups.delete(joined.key);
    }
  };
};
// -----------------------------------------------------------------------------

export const createList = async (list: Partial<List>) => {
  return mutate(() => fetchApi("/api/lists", { method: "POST", body: JSON.stringify(list) }));
};

export const updateList = async (listId: string, data: Partial<List>) => {
  return mutate(() => fetchApi(`/api/lists/${listId}`, { method: "PUT", body: JSON.stringify(data) }));
};

/** Top-level tasks only — the number a person would recognise as "how much is
 *  in this workspace". Subtasks travel with their parent and are not counted. */
export const countListTasks = async (listId: string): Promise<number> => {
  const tasks: Task[] = await fetchApi(`/api/tasks?listId=${listId}`);
  return tasks.length;
};


export const subscribeToLists = (callback: (lists: List[]) => void) =>
  createPoller(() => "/api/lists", callback);

export const createSection = async (section: Partial<Section>) => {
  return mutate(() => fetchApi("/api/sections", { method: "POST", body: JSON.stringify(section) }));
};

export const updateSection = async (sectionId: string, data: Partial<Section>) => {
  return mutate(() => fetchApi(`/api/sections/${sectionId}`, { method: "PUT", body: JSON.stringify(data) }));
};

export const deleteSection = async (sectionId: string) => {
  return mutate(() => fetchApi(`/api/sections/${sectionId}`, { method: "DELETE" }));
};

export const subscribeToSections = (listId: string, callback: (sections: Section[]) => void) =>
  createPoller(() => `/api/sections?listId=${listId}`, callback);

export const subscribeToAllSections = (callback: (sections: Section[]) => void) =>
  createPoller(() => "/api/sections", callback);

export const createTask = async (task: Partial<Task>) => {
  return mutate(() => fetchApi("/api/tasks", { method: "POST", body: JSON.stringify(task) }));
};

export const updateTask = async (taskId: string, data: Partial<Task>) => {
  return mutate(() => fetchApi(`/api/tasks/${taskId}`, { method: "PUT", body: JSON.stringify(data) }));
};

export const deleteTask = async (taskId: string) => {
  return mutate(() => fetchApi(`/api/tasks/${taskId}`, { method: "DELETE" }));
};

export const subscribeToTasks = (listId: string | null, callback: (tasks: Task[]) => void) =>
  createPoller(() => {
    // A URL é recalculada a cada ciclo, pelo que atravessar a meia-noite passa
    // a pedir o dia novo sem precisar de remontar a subscrição.
    if (listId === "today") return `/api/tasks?listId=today&dayStart=${new Date().setHours(0, 0, 0, 0)}`;
    return listId ? `/api/tasks?listId=${listId}` : "/api/tasks";
  }, callback);

/** The subtasks of the same scope. The server splits the two halves so no view
 *  can accidentally render a subtask as a top-level card. */
export const subscribeToSubtasks = (listId: string | null, callback: (tasks: Task[]) => void) =>
  createPoller(
    () => (listId ? `/api/tasks?listId=${listId}&only=subtasks` : "/api/tasks?only=subtasks"),
    callback,
  );

/**
 * O espaço onde uma tarefa vive, para o link `/t/<id>` saber para onde ir.
 * Leitura pontual, como a de baixo: é uma pergunta só, à chegada, e não uma
 * subscrição. Uma subtarefa responde com a mãe.
 */
export const fetchTaskWhere = (taskId: string) =>
  fetchApi(`/api/tasks/${encodeURIComponent(taskId)}/where`) as Promise<{ id: string; listId: string; listSlug: string | null }>;

/** O endereço permanente de uma tarefa — não muda quando ela muda de espaço. */
export const taskLink = (taskId: string) => `${window.location.origin}/t/${encodeURIComponent(taskId)}`;

// One epoch bump and one refresh for the whole batch: a drag-reorder can touch
// many tasks, and wrapping each PUT would fan out a refresh per task.
/**
 * Leituras pontuais de um espaço, fora do ciclo de polls.
 *
 * Deliberadamente sem `createPoller`: quem as usa — a exportação para Markdown
 * — quer uma fotografia de agora e não uma subscrição, e montar um poller de 5s
 * para depois o desligar seria pedir ao Pi trabalho que ninguém vai ler. Não são
 * escritas, por isso também não passam pelo `mutate`.
 */
export const fetchListSnapshot = async (
  listId: string,
): Promise<{ tasks: Task[]; subtasks: Task[]; sections: Section[] }> => {
  const [tasks, subtasks, sections] = await Promise.all([
    fetchApi(`/api/tasks?listId=${listId}`) as Promise<Task[]>,
    fetchApi(`/api/tasks?listId=${listId}&only=subtasks`) as Promise<Task[]>,
    fetchApi(`/api/sections?listId=${listId}`) as Promise<Section[]>,
  ]);
  return { tasks, subtasks, sections };
};

export const updateTasksBatch = async (tasksToUpdate: {id: string, data: Partial<Task>}[]) => {
  return mutate(async () => {
    for (const t of tasksToUpdate) {
      await fetchApi(`/api/tasks/${t.id}`, { method: "PUT", body: JSON.stringify(t.data) });
    }
  });
};

export const createLabel = async (label: Partial<Label>) => {
  return mutate(() => fetchApi("/api/labels", { method: "POST", body: JSON.stringify(label) }));
};

export const updateLabel = async (labelId: string, data: Partial<Label>) => {
  return mutate(() => fetchApi(`/api/labels/${labelId}`, { method: "PUT", body: JSON.stringify(data) }));
};

export const deleteLabel = async (labelId: string) => {
  return mutate(() => fetchApi(`/api/labels/${labelId}`, { method: "DELETE" }));
};

export const subscribeToLabels = (callback: (labels: Label[]) => void) =>
  createPoller(() => "/api/labels", callback);

export const createArea = async (area: Partial<Area>) => {
  return mutate(() => fetchApi("/api/areas", { method: "POST", body: JSON.stringify(area) }));
};

export const updateArea = async (areaId: string, data: Partial<Area>) => {
  return mutate(() => fetchApi(`/api/areas/${areaId}`, { method: "PUT", body: JSON.stringify(data) }));
};

export const deleteArea = async (areaId: string) => {
  return mutate(() => fetchApi(`/api/areas/${areaId}`, { method: "DELETE" }));
};

export const subscribeToAreas = (callback: (areas: Area[]) => void) =>
  createPoller(() => "/api/areas", callback);

export const createComment = async (taskId: string, body: string) => {
  return mutate(() => fetchApi("/api/comments", { method: "POST", body: JSON.stringify({ taskId, body }) }));
};

export const updateComment = async (id: string, body: string) => {
  return mutate(() => fetchApi(`/api/comments/${id}`, { method: "PUT", body: JSON.stringify({ body }) }));
};

export const deleteComment = async (id: string) => {
  return mutate(() => fetchApi(`/api/comments/${id}`, { method: "DELETE" }));
};

export const subscribeToComments = (taskId: string, callback: (comments: Comment[]) => void) =>
  createPoller(() => `/api/comments?taskId=${taskId}`, callback);

export const createGoal = async (goal: Partial<Goal>) => {
  return mutate(() => fetchApi("/api/goals", { method: "POST", body: JSON.stringify(goal) }));
};

export const updateGoal = async (goalId: string, data: Partial<Goal>) => {
  return mutate(() => fetchApi(`/api/goals/${goalId}`, { method: "PUT", body: JSON.stringify(data) }));
};

export const deleteGoal = async (goalId: string) => {
  return mutate(() => fetchApi(`/api/goals/${goalId}`, { method: "DELETE" }));
};

export const subscribeToGoals = (callback: (goals: Goal[]) => void) =>
  createPoller(() => "/api/goals", callback);

export const createLink = async (taskId: string, linkedTaskId: string) => {
  return mutate(() => fetchApi("/api/links", { method: "POST", body: JSON.stringify({ taskId, linkedTaskId }) }));
};

export const deleteLink = async (id: string) => {
  return mutate(() => fetchApi(`/api/links/${id}`, { method: "DELETE" }));
};

/** Todas as ligações do utilizador. São poucas e sem texto, por isso vêm de uma
 *  vez em vez de uma subscrição por tarefa. */
export const subscribeToLinks = (callback: (links: TaskLink[]) => void) =>
  createPoller(() => "/api/links", callback);

export const createBlock = async (block: Partial<Block>) => {
  return mutate(() => fetchApi("/api/blocks", { method: "POST", body: JSON.stringify(block) }));
};

// O link do calendário para subscrever noutro programa (ver server.ts).
export type CalendarFeed = { url: string | null; deadlines: boolean };
// Lido uma vez ao abrir as Definições, e não por poller: não muda sozinho.
export const getCalendarFeed = (): Promise<CalendarFeed> => fetchApi("/api/calendar-feed");
export const createCalendarFeed = (): Promise<CalendarFeed> =>
  mutate(() => fetchApi("/api/calendar-feed", { method: "POST" }));
export const setCalendarFeedDeadlines = (deadlines: boolean): Promise<CalendarFeed> =>
  mutate(() => fetchApi("/api/calendar-feed", { method: "PUT", body: JSON.stringify({ deadlines }) }));
export const deleteCalendarFeed = (): Promise<CalendarFeed> =>
  mutate(() => fetchApi("/api/calendar-feed", { method: "DELETE" }));

export const updateBlock = async (blockId: string, data: Partial<Block>) => {
  return mutate(() => fetchApi(`/api/blocks/${blockId}`, { method: "PUT", body: JSON.stringify(data) }));
};

export const deleteBlock = async (blockId: string) => {
  return mutate(() => fetchApi(`/api/blocks/${blockId}`, { method: "DELETE" }));
};

export const subscribeToBlocks = (callback: (blocks: Block[]) => void) =>
  createPoller(() => "/api/blocks", callback);

export const createContact = async (contact: Partial<Contact>) => {
  return mutate(() => fetchApi("/api/contacts", { method: "POST", body: JSON.stringify(contact) }));
};

// The endpoint answers 404 when no contact has that address. fetchApi turns any
// non-2xx into a thrown error, so "this sender is new" used to blow up the
// caller instead of returning null — which is exactly what the .eml import
// needs to know before creating the contact.
export const getContactByEmail = async (email: string): Promise<Contact | null> => {
  const res = await fetch(`${API_URL}/api/contacts/search?email=${encodeURIComponent(email)}`, {
    headers: getHeaders(),
  });
  if (res.status === 404) return null;
  const body = await readJson(res);
  if (!res.ok) throw new Error(body?.error || "Network error");
  return body;
};

export const updateContact = async (contactId: string, data: Partial<Contact>) => {
  return mutate(() => fetchApi(`/api/contacts/${contactId}`, { method: "PUT", body: JSON.stringify(data) }));
};

export const deleteContact = async (contactId: string) => {
  return mutate(() => fetchApi(`/api/contacts/${contactId}`, { method: "DELETE" }));
};

export const subscribeToContacts = (callback: (contacts: Contact[]) => void) =>
  createPoller(() => "/api/contacts", callback);

export const subscribeToAllowedUsers = (callback: (users: any[]) => void) =>
  createPoller(() => "/api/admin/users", callback);

export const addAllowedUser = async (email: string) => {
  return mutate(() => fetchApi("/api/admin/users", { method: "POST", body: JSON.stringify({ email }) }));
};

export const removeAllowedUser = async (id: string) => {
  return mutate(() => fetchApi(`/api/admin/users/${id}`, { method: "DELETE" }));
};

/**
 * Muda a palavra-passe e termina as sessões nos outros dispositivos. Esta
 * continua: o servidor devolve um token novo, que substitui o antigo.
 */
export const changePassword = async (currentPassword: string, newPassword: string) => {
  rotatingToken = true;
  try {
    const { token } = await mutate(() =>
      fetchApi("/api/auth/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) }),
    );
    localStorage.setItem("auth_token", token);
  } finally {
    rotatingToken = false;
  }
};

export type AdminResetLink = { email: string; link: string; emailed: boolean };

export const createAdminResetLink = (allowedUserId: string): Promise<AdminResetLink> =>
  mutate(() => fetchApi(`/api/admin/users/${allowedUserId}/reset-link`, { method: "POST" }));
