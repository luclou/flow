import { Task } from "@/src/types";
import { updateTask } from "@/src/lib/api";
import { encryptTaskFields } from "@/src/lib/task-crypto";
import { moveCommentsToSpace } from "@/src/lib/move-space";

/**
 * Pôr uma tarefa dentro de outra, como subtarefa.
 *
 * A tarefa passa para o espaço e a secção da mãe — uma subtarefa vive sempre
 * no espaço da mãe, para mover ou apagar o espaço a levar consigo. Isso tem
 * uma consequência que não se vê: o título e a descrição são cifrados com a
 * chave do espaço, e mudar de espaço sem os reescrever deixava-os ilegíveis
 * (cifrados com a chave de onde vieram, ou em claro num espaço cifrado). Por
 * isso seguem sempre reescritos para o espaço de destino.
 *
 * `task` vem decifrada (é a que está no ecrã). Devolve como desfazer.
 */
export const moveInto = async (
  task: Task,
  parent: Task,
  getKey: (listId: string) => CryptoKey | undefined,
): Promise<() => Promise<unknown>> => {
  const sealFor = async (listId: string) => {
    const key = getKey(listId);
    const plain = { title: task.title, description: task.description ?? "" };
    return key ? encryptTaskFields(plain, key) : plain;
  };

  // Os comentários também são cifrados com a chave do espaço. Uma chave que
  // existe quer dizer espaço cifrado e aberto; a pesquisa de onde isto se
  // chama não oferece espaços bloqueados.
  const between = (from: string, to: string) =>
    moveCommentsToSpace(task.id, { from: getKey(from), to: getKey(to), toEncrypted: !!getKey(to) });

  const before = { listId: task.listId, sectionId: task.sectionId, order: task.order };
  if (task.listId !== parent.listId) await between(task.listId, parent.listId);
  await updateTask(task.id, {
    ...(await sealFor(parent.listId)),
    parentId: parent.id,
    movedIn: true,
    listId: parent.listId,
    sectionId: parent.sectionId,
    // Para o fim dos passos da mãe: a ordem dos passos é por `order`.
    order: Date.now(),
  });

  // Desfazer tudo: a tarefa volta ao sítio e, se a mãe era simples, volta a
  // sê-lo — o servidor mantém-na "com subtarefas" se entretanto ganhou outras.
  const parentWasSimple = (parent.kind ?? "mono") === "mono";
  return async () => {
    if (task.listId !== parent.listId) await between(parent.listId, before.listId);
    await updateTask(task.id, { ...(await sealFor(before.listId)), parentId: null, movedIn: false, ...before });
    if (parentWasSimple) await updateTask(parent.id, { kind: "mono" });
  };
};

/**
 * O contrário: uma subtarefa que veio de fora volta a ser uma tarefa
 * independente. Vai sempre para a Entrada — não se guarda de onde veio, e a
 * Entrada é onde se arruma o que está por arrumar. As propriedades que trazia
 * (data, responsável, etiquetas…) nunca saíram dela e voltam a ver-se.
 *
 * A Entrada não é cifrada, por isso o título e a descrição seguem em claro.
 * `sub` vem decifrada. Devolve como desfazer (pô-la de volta dentro da mãe).
 */
export const detachToInbox = async (
  sub: Task,
  parent: Task,
  getKey: (listId: string) => CryptoKey | undefined,
): Promise<() => Promise<unknown>> => {
  await moveCommentsToSpace(sub.id, { from: getKey(sub.listId), toEncrypted: false });
  await updateTask(sub.id, {
    title: sub.title,
    description: sub.description ?? "",
    parentId: null,
    movedIn: false,
    listId: "inbox",
    sectionId: null,
    order: Date.now(),
  });
  return async () => { await moveInto({ ...sub, listId: "inbox" }, parent, getKey); };
};
