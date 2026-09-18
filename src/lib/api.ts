import { List, Task, Section, Label, Contact, Area, Block, Comment } from "../types";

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

export const fetchApi = async (endpoint: string, options: RequestInit = {}) => {
  const res = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      ...getHeaders(),
      ...options.headers,
    },
  });
  const body = await readJson(res); // throws with a clear message if intercepted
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
const refreshers = new Set<() => void>();
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

// Dropping a response leaves the UI on optimistic state, so re-poll instead of
// waiting out the 5s tick. Debounced: a burst of edits refreshes once, which
// matters because each refresh fans out to every active subscription and the
// server is a Raspberry Pi.
const scheduleRefresh = () => {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    refreshers.forEach(refresh => refresh());
  }, 150);
};

// Takes a thunk, not a promise: the call must start after the epoch bump.
const mutate = async <T>(op: () => Promise<T>): Promise<T> => {
  writeEpoch++;
  try {
    return await op();
  } finally {
    writeEpoch++;
    scheduleRefresh();
  }
};

const createPoller = <T>(url: () => string, callback: (data: T) => void) => {
  const fetcher = () => {
    const issuedAt = writeEpoch;
    fetchApi(url())
      .then(data => {
        if (issuedAt !== writeEpoch) return; // predates a local write — discard
        callback(data);
      })
      .catch(console.error);
  };
  fetcher();
  const interval = setInterval(fetcher, 5000);
  refreshers.add(fetcher);
  return () => {
    clearInterval(interval);
    refreshers.delete(fetcher);
  };
};
// -----------------------------------------------------------------------------

export const createList = async (list: Partial<List>) => {
  return mutate(() => fetchApi("/api/lists", { method: "POST", body: JSON.stringify(list) }));
};

export const updateList = async (listId: string, data: Partial<List>) => {
  return mutate(() => fetchApi(`/api/lists/${listId}`, { method: "PUT", body: JSON.stringify(data) }));
};

export const deleteList = async (listId: string) => {
  return mutate(() => fetchApi(`/api/lists/${listId}`, { method: "DELETE" }));
};

/** Top-level tasks only — the number a person would recognise as "how much is
 *  in this workspace". Subtasks travel with their parent and are not counted. */
export const countListTasks = async (listId: string): Promise<number> => {
  const tasks: Task[] = await fetchApi(`/api/tasks?listId=${listId}`);
  return tasks.length;
};

/**
 * Deletes a workspace together with everything that only exists inside it.
 *
 * DELETE /api/lists/:id removes the list row and nothing else, which strands
 * its tasks and sections: no sidebar entry, no view that can reach them, yet
 * they keep answering the "all tasks" query behind search. So the contents are
 * cleared first — tasks either moved to the inbox or deleted, the caller
 * decides — and the whole thing runs inside one mutate() so the pollers
 * refresh once at the end instead of once per task.
 */
export const deleteListWithContents = async (listId: string, tasksMode: "move" | "delete") => {
  return mutate(async () => {
    const tasks: Task[] = await fetchApi(`/api/tasks?listId=${listId}`);
    // /api/tasks now returns only top-level rows, so subtasks have to be asked
    // for separately or they would be left behind in a workspace that no longer
    // exists — invisible, but still answering the "all tasks" query.
    const subtasks: Task[] = await fetchApi(`/api/tasks?listId=${listId}&only=subtasks`);

    for (const task of tasks) {
      if (tasksMode === "move") {
        await fetchApi(`/api/tasks/${task.id}`, {
          method: "PUT",
          body: JSON.stringify({ listId: "inbox", sectionId: null }),
        });
      } else {
        // DELETE cascades to this task's subtasks server-side.
        await fetchApi(`/api/tasks/${task.id}`, { method: "DELETE" });
      }
    }

    // Subtasks follow their parent to the inbox; on delete, any that outlived
    // the cascade (a parent already gone) are cleaned up here.
    for (const sub of subtasks) {
      if (tasksMode === "move") {
        await fetchApi(`/api/tasks/${sub.id}`, {
          method: "PUT",
          body: JSON.stringify({ listId: "inbox", sectionId: null }),
        });
      } else {
        await fetchApi(`/api/tasks/${sub.id}`, { method: "DELETE" }).catch(() => {});
      }
    }

    // Sections belong to the workspace and mean nothing in the inbox.
    const sections: Section[] = await fetchApi(`/api/sections?listId=${listId}`);
    for (const section of sections) {
      await fetchApi(`/api/sections/${section.id}`, { method: "DELETE" });
    }

    await fetchApi(`/api/lists/${listId}`, { method: "DELETE" });
  });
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

export const createBlock = async (block: Partial<Block>) => {
  return mutate(() => fetchApi("/api/blocks", { method: "POST", body: JSON.stringify(block) }));
};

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
