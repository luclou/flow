import { Task, Comment } from "@/src/types";
import { fetchApi, mutate } from "@/src/lib/api";
import { decryptFieldStrict, encryptField, isEncryptedPayload } from "@/src/lib/crypto";

/**
 * Mudar tarefas de espaço, com tudo o que só existe dentro delas.
 *
 * Mudar o `listId` não chega, por duas razões que não se vêem:
 *
 * - **As subtarefas** são linhas próprias, e o ecrã vai buscá-las pelo espaço
 *   da mãe. Uma subtarefa deixada para trás deixava de aparecer na tarefa —
 *   chegaram a ficar quatro assim em produção.
 * - **A cifra.** Título, descrição e comentários são cifrados com a chave do
 *   espaço onde vivem. Mudar de espaço sem os reescrever deixava-os cifrados
 *   com a chave de onde vieram — ilegíveis, e para sempre se esse espaço for
 *   apagado — ou em claro dentro de um espaço cifrado.
 *
 * Por isso tudo é lido do servidor tal como está guardado, decifrado com a
 * chave de origem e cifrado com a de destino. As contas fazem-se TODAS antes
 * da primeira escrita: um espaço bloqueado a meio deixava metade movida.
 */

export interface SpaceKeys {
  /** A chave do espaço de onde as tarefas saem, se for cifrado e estiver aberto. */
  from?: CryptoKey;
  /** A chave do espaço para onde vão. */
  to?: CryptoKey;
  /** O destino é cifrado — sem a chave, não se pode escrever lá nada. */
  toEncrypted: boolean;
}

export class LockedSpaceError extends Error {}

const reseal = async (text: string, keys: SpaceKeys): Promise<string> => {
  if (!text) return text;
  let plain = text;
  if (isEncryptedPayload(text)) {
    if (!keys.from) throw new LockedSpaceError("Desbloqueie o espaço de origem primeiro.");
    plain = await decryptFieldStrict(keys.from, text);
  }
  if (!keys.toEncrypted) return plain;
  if (!keys.to) throw new LockedSpaceError("Desbloqueie o espaço de destino primeiro.");
  return encryptField(keys.to, plain);
};

/** Reescreve os comentários destas tarefas para o espaço de destino. Não
 *  escreve nada: devolve as escritas, para quem chama as fazer depois de
 *  todas as contas feitas. */
const resealComments = async (taskIds: Set<string>, keys: SpaceKeys) => {
  const all: Comment[] = await fetchApi("/api/comments");
  const writes = await Promise.all(
    all.filter((c) => taskIds.has(c.taskId)).map(async (c) => ({ id: c.id, before: c.body, body: await reseal(c.body, keys) })),
  );
  return writes.filter((w) => w.body !== w.before);
};

const putComment = (id: string, body: string) =>
  // `reseal`: o texto é o mesmo, só mudou a cifra — não fica marcado "editado".
  fetchApi(`/api/comments/${id}`, { method: "PUT", body: JSON.stringify({ body, reseal: true }) });

/**
 * Leva tarefas (linhas cruas, como vêm do servidor) e as suas subtarefas para
 * outro espaço. Não chama `mutate`: corre dentro do de quem chama.
 */
const relocate = async (
  tasks: Task[],
  subtasks: Task[],
  dest: { listId: string; sectionId: string | null },
  keys: SpaceKeys,
) => {
  const rows = [...tasks, ...subtasks];
  const taskWrites = await Promise.all(
    rows.map(async (t) => ({
      id: t.id,
      body: {
        title: await reseal(t.title, keys),
        description: await reseal(t.description ?? "", keys),
        listId: dest.listId,
        sectionId: dest.sectionId,
      },
    })),
  );
  const commentWrites = await resealComments(new Set(rows.map((t) => t.id)), keys);

  for (const w of taskWrites) {
    await fetchApi(`/api/tasks/${w.id}`, { method: "PUT", body: JSON.stringify(w.body) });
  }
  for (const w of commentWrites) await putComment(w.id, w.body);
};

/** Muda uma tarefa de espaço (e de secção), com as subtarefas e os comentários. */
export const moveTaskToSpace = (
  taskId: string,
  fromListId: string,
  dest: { listId: string; sectionId: string | null },
  keys: SpaceKeys,
) =>
  mutate(async () => {
    const [top, subs]: [Task[], Task[]] = await Promise.all([
      fetchApi(`/api/tasks?listId=${fromListId}`),
      fetchApi(`/api/tasks?listId=${fromListId}&only=subtasks`),
    ]);
    const task = top.find((t) => t.id === taskId);
    if (!task) throw new Error("Tarefa não encontrada no espaço de origem.");
    await relocate([task], subs.filter((s) => s.parentId === taskId), dest, keys);
  });

/** Só os comentários — para quem já reescreve o título e a descrição à sua
 *  maneira (pôr dentro de outra tarefa, soltar para a Entrada). */
export const moveCommentsToSpace = async (taskId: string, keys: SpaceKeys) => {
  const writes = await resealComments(new Set([taskId]), keys);
  for (const w of writes) await putComment(w.id, w.body);
};

/**
 * Apaga um espaço. Com `move`, as tarefas vão primeiro para a Entrada — que não
 * é cifrada, por isso seguem decifradas; sem a chave de um espaço cifrado não
 * há como, e falha antes de mexer em nada. O resto (secções, e as tarefas no
 * modo `delete`) é o servidor que apaga, num só pedido.
 */
export const deleteSpaceWithContents = (
  listId: string,
  tasksMode: "move" | "delete",
  fromKey: CryptoKey | undefined,
) =>
  mutate(async () => {
    if (tasksMode === "move") {
      const [top, subs]: [Task[], Task[]] = await Promise.all([
        fetchApi(`/api/tasks?listId=${listId}`),
        fetchApi(`/api/tasks?listId=${listId}&only=subtasks`),
      ]);
      await relocate(top, subs, { listId: "inbox", sectionId: null }, { from: fromKey, toEncrypted: false });
    }
    await fetchApi(`/api/lists/${listId}`, { method: "DELETE" });
  });
