import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Task } from "@/src/types";

/**
 * Chegar a uma tarefa vinda da pesquisa: rolar até ela e acendê-la.
 *
 * A pesquisa só sabia abrir o espaço, e num espaço com cinquenta tarefas
 * encontrar a que se tinha acabado de encontrar era procurá-la outra vez. O
 * pedido viaja no endereço (`?tarefa=<id>`) e não em estado, para sobreviver ao
 * carregamento do espaço — as tarefas chegam por poll e decifradas, uns
 * instantes depois de a vista montar.
 *
 * `reveal` é a parte que só a vista sabe fazer: abrir a gaveta das concluídas,
 * largar um filtro que a esconda. O destaque é um atributo e não uma classe,
 * porque o React reescreve o `className` do cartão e levava-a com ele.
 *
 * Com `&abrir=1` (o que o link `/t/<id>` acrescenta) a vista também abre o
 * modal: quem segue um link quer a tarefa, não procurá-la na lista.
 */
export const SPOTLIGHT_PARAM = "tarefa";
export const OPEN_PARAM = "abrir";
const SPOTLIGHT_MS = 2600;

export const useTaskSpotlight = (known: Task[], reveal: (task: Task, open: boolean) => void) => {
  const [params, setParams] = useSearchParams();
  const target = params.get(SPOTLIGHT_PARAM);
  const open = params.get(OPEN_PARAM) === "1";

  useEffect(() => {
    if (!target) return;
    const task = known.find((t) => t.id === target);
    if (!task) return; // ainda a carregar

    reveal(task, open);
    const finish = () =>
      setParams((p) => { p.delete(SPOTLIGHT_PARAM); p.delete(OPEN_PARAM); return p; }, { replace: true });

    let tries = 0;
    let timer: number | undefined;
    // O cartão pode só aparecer no render seguinte (gaveta a abrir, filtro a
    // sair): tenta-se durante uns dois segundos, e desiste-se em silêncio.
    const tick = () => {
      const el = document.querySelector<HTMLElement>(`[data-task-card="${CSS.escape(target)}"]`);
      if (el) {
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const go = () => el.scrollIntoView({ block: "center", inline: "center", behavior: still ? "auto" : "smooth" });
        go();
        // Outra vez quando o que a envolve acabar de abrir: a gaveta das
        // concluídas cresce animada, e o primeiro scroll deixava a linha
        // cortada no fundo do ecrã.
        window.setTimeout(() => { if (el.isConnected) go(); }, 450);
        el.setAttribute("data-spotlight", "");
        window.setTimeout(() => el.removeAttribute("data-spotlight"), SPOTLIGHT_MS);
        finish();
        return;
      }
      if (++tries < 40) timer = window.setTimeout(tick, 50);
      else finish();
    };
    tick();
    return () => window.clearTimeout(timer);
    // `reveal` muda a cada render da vista; o que conta é o alvo e as tarefas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, known]);
};
