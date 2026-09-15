import { useEffect, useRef, useState } from "react";
import { Task } from "@/src/types";

/**
 * Segura uma tarefa recém-concluída onde ela estava, durante o tempo da
 * animação.
 *
 * Concluir tira a tarefa da lista no mesmo fotograma: vai para a gaveta das
 * concluídas, ou desaparece de vista se a gaveta estiver fechada. Isso apagava
 * a celebração antes de ela existir — o círculo desmontava-se com o cartão e as
 * keyframes nunca chegavam a arrancar. Medido: zero eventos `animationstart` ao
 * concluir uma tarefa na Entrada.
 *
 * O atraso é só de apresentação. A escrita parte no instante do clique como
 * antes, e os dados nunca passam por aqui — o que este hook adia é o momento em
 * que a vista deixa de mostrar a linha, para haver onde tocar a animação e para
 * se ver a tarefa a ser riscada antes de sair.
 *
 * POR QUE É QUE ISTO SE CALCULA DURANTE O RENDER, e não num efeito: um efeito
 * corre depois da fotografia já estar tirada. A primeira versão fazia-o assim e
 * o resultado era pior do que não fazer nada — a tarefa era dada como concluída
 * num render, mudava de sítio e desmontava-se, e só no render seguinte é que
 * chegava a esta rede e voltava para trás, a montar-se outra vez. O componente
 * montava e desmontava três vezes por clique e a animação continuava a nunca
 * tocar, agora com trabalho a mais. Derivar o estado durante o render é o
 * padrão que o React documenta para isto: o `setState` aqui em baixo faz o
 * componente correr outra vez antes de haver commit, por isso o DOM nunca chega
 * a ver a tarefa fora do sítio.
 */

/** Um pouco mais do que a animação mais longa em index.css (520ms). */
export const COMPLETION_GRACE_MS = 620;

interface Snapshot {
  /** Para comparar em O(n) sem depender da identidade do array, que muda a cada poll. */
  key: string;
  statuses: Map<string, string | undefined>;
}

const snapshotOf = (tasks: Task[]): Snapshot => ({
  key: tasks.map((t) => `${t.id}:${t.status}`).join("|"),
  statuses: new Map(tasks.map((t) => [t.id, t.status])),
});

/**
 * Devolve o conjunto de ids a tratar como se ainda estivessem por concluir.
 * Quem filtra por estado deve lê-lo dos dois lados:
 *
 *   const pending = all.filter(t => t.status !== "done" || held.has(t.id));
 *   const done    = all.filter(t => t.status === "done" && !held.has(t.id));
 */
export function useCompletionGrace(tasks: Task[]): Set<string> {
  const [previous, setPrevious] = useState<Snapshot>(() => snapshotOf(tasks));
  const [held, setHeld] = useState<Set<string>>(() => new Set());
  const timers = useRef(new Map<string, number>());

  const current = snapshotOf(tasks);
  if (current.key !== previous.key) {
    setPrevious(current);
    // `previous.statuses.has(id)` exclui as tarefas que aparecem já concluídas
    // — vindas do primeiro carregamento ou de outro dispositivo — que não
    // acabaram de o ser aqui.
    const fresh = [...current.statuses]
      .filter(([id, status]) => status === "done" && previous.statuses.get(id) === "pending")
      .map(([id]) => id);
    if (fresh.length > 0) setHeld((prev) => new Set([...prev, ...fresh]));
  }

  // Os temporizadores são efeito secundário e ficam de fora do render. Cada id
  // só arranca o seu uma vez.
  useEffect(() => {
    for (const id of held) {
      if (timers.current.has(id)) continue;
      timers.current.set(
        id,
        window.setTimeout(() => {
          timers.current.delete(id);
          setHeld((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }, COMPLETION_GRACE_MS),
      );
    }
  }, [held]);

  useEffect(() => {
    const running = timers.current;
    return () => {
      for (const t of running.values()) window.clearTimeout(t);
      running.clear();
    };
  }, []);

  return held;
}
