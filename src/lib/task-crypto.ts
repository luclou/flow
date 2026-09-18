import { Task, List, Comment } from "@/src/types";
import { decryptField, encryptField } from "./crypto";

/** Only title/description are encrypted — dates, priority, labels, section and
 * reference stay plain, same trade-off Signal/Bitwarden make for metadata. */
export const encryptTaskFields = async (patch: Partial<Task>, key: CryptoKey): Promise<Partial<Task>> => {
  const out = { ...patch };
  if (typeof out.title === "string") out.title = await encryptField(key, out.title);
  if (typeof out.description === "string") out.description = await encryptField(key, out.description);
  return out;
};

/**
 * Decrypts title/description for display. Tasks in an encrypted list with no
 * key available (locked) get a placeholder instead of raw ciphertext.
 */
export const decryptTasksForDisplay = async (
  tasks: Task[],
  lists: List[],
  getKey: (listId: string) => CryptoKey | undefined,
): Promise<Task[]> => {
  const encryptedListIds = new Set(lists.filter((l) => l.encrypted).map((l) => l.id));
  if (encryptedListIds.size === 0) return tasks;

  return Promise.all(
    tasks.map(async (task) => {
      if (!encryptedListIds.has(task.listId)) return task;
      const key = getKey(task.listId);
      if (!key) return { ...task, title: "🔒 Tarefa cifrada", description: "" };
      return {
        ...task,
        title: await decryptField(key, task.title),
        description: task.description ? await decryptField(key, task.description) : task.description,
      };
    }),
  );
};

/**
 * Os comentários seguem a mesma regra do título: cifrados quando a tarefa vive
 * num espaço cifrado. Um comentário costuma dizer mais do que o nome da tarefa
 * — "falei com o fornecedor, o preço subiu 12%" —, e deixá-lo em claro
 * esvaziava a cifra do espaço.
 */
export const decryptComments = async (
  comments: Comment[],
  key: CryptoKey | undefined,
  encrypted: boolean,
): Promise<Comment[]> => {
  if (!encrypted) return comments;
  if (!key) return comments.map((c) => ({ ...c, body: "🔒 Comentário cifrado" }));
  return Promise.all(comments.map(async (c) => ({ ...c, body: await decryptField(key, c.body) })));
};
