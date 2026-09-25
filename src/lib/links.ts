import { TaskLink } from "@/src/types";

/**
 * Ligações entre tarefas.
 *
 * O par é guardado ordenado pelo servidor (ver a tabela `links`), o que torna
 * A–B e B–A a mesma linha — mas também significa que `taskId` NÃO é "a tarefa
 * de onde se partiu". Nada nestas funções deve assumir um lado; é para isso
 * que elas existem.
 */

/** A outra ponta de uma ligação, vista a partir de uma tarefa. */
export const otherEndOf = (link: TaskLink, taskId: string): string =>
  link.taskId === taskId ? link.linkedTaskId : link.taskId;

/** Se a ligação toca nesta tarefa, de um lado ou do outro. */
export const touches = (link: TaskLink, taskId: string): boolean =>
  link.taskId === taskId || link.linkedTaskId === taskId;

/**
 * As ligações agrupadas por tarefa, com cada uma a aparecer nas DUAS pontas.
 *
 * Construído de uma vez porque o quadro pergunta isto por cada cartão a cada
 * render: percorrer a lista inteira vezes sem conta dava uma varredura por
 * cartão, e num quadro grande isso nota-se ao passar o rato.
 */
export const indexLinks = (links: TaskLink[]): Map<string, TaskLink[]> => {
  const out = new Map<string, TaskLink[]>();
  const push = (id: string, link: TaskLink) => out.set(id, [...(out.get(id) ?? []), link]);
  for (const link of links) {
    push(link.taskId, link);
    push(link.linkedTaskId, link);
  }
  return out;
};

/** Se as duas já estão ligadas, em qualquer ordem. */
export const areLinked = (links: TaskLink[], a: string, b: string): boolean =>
  links.some((l) => (l.taskId === a && l.linkedTaskId === b) || (l.taskId === b && l.linkedTaskId === a));
