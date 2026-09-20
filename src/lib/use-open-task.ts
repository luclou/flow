import { useRef } from "react";
import { Task } from "@/src/types";

/**
 * A tarefa que o modal está a mostrar — mesmo depois de ela sair da colecção de
 * onde veio.
 *
 * Mudar uma tarefa de espaço de trabalho faz exactamente isso. Cada vista só
 * pede as tarefas do espaço onde está, portanto o `tasks.find(...)` que
 * alimentava o modal deixava de a encontrar no ciclo seguinte, e o modal
 * desmontava-se sozinho a meio da edição — como se a acção tivesse corrido mal,
 * quando tinha corrido bem.
 *
 * Guarda-se a última versão vista e continua a servir-se dela enquanto o modal
 * estiver aberto. Calculado durante o render e não dentro de um efeito: um
 * efeito corre um render tarde de mais, e nesse render o modal já se tinha ido
 * embora. Foi a lição do `use-completion-grace`.
 *
 * O que fica guardado é de ANTES da mudança, por isso o TaskModal sobrepõe-lhe
 * as alterações que ele próprio fez — senão a linha "Espaço" mostrava o espaço
 * antigo de volta.
 */
export function useOpenTask(tasks: Task[], openId: string | null): Task | null {
  const lastSeen = useRef<Task | null>(null);

  if (!openId) {
    lastSeen.current = null;
    return null;
  }

  const found = tasks.find((t) => t.id === openId) ?? null;
  if (found) lastSeen.current = found;

  // Abrir uma tarefa diferente da que está guardada: nunca servir a antiga no
  // lugar da nova, nem que isso signifique esperar pelo próximo ciclo.
  if (lastSeen.current?.id !== openId) return found;

  return found ?? lastSeen.current;
}
