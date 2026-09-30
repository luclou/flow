import { useState } from "react";
import { Comment, List, TaskLink } from "@/src/types";
import { fetchApi, fetchListSnapshot } from "@/src/lib/api";
import { buildMarkdown, downloadMarkdown, exportFilename } from "@/src/lib/markdown-export";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptComments, decryptTasksForDisplay } from "@/src/lib/task-crypto";

/**
 * Descarregar um espaço em Markdown, a partir de qualquer sítio.
 *
 * Vive num hook e não dentro do botão porque a acção tem dois pontos de
 * entrada — o botão do cabeçalho, para o espaço aberto, e o menu de cada
 * espaço na barra lateral, que exporta sem ser preciso abri-lo. Duas cópias
 * disto era ter duas regras de cifra para manter em dia.
 *
 * Os dados são pedidos no momento do clique, e não mantidos por uma
 * subscrição: uma acção ocasional não justifica um poll de 5s a correr o dia
 * todo, e num Pi 2 esse custo nota-se.
 */
export type ExportState = "idle" | "working" | "done";

export const useMarkdownExport = (list: List): { state: ExportState; run: () => Promise<void> } => {
  const [state, setState] = useState<ExportState>("idle");
  const { getKey, isUnlocked } = useEncryption();

  const run = async () => {
    if (state === "working") return;
    // Um espaço trancado exportaria na mesma, mas com os títulos por decifrar.
    // Mais vale avisar do que entregar um ficheiro cheio de "🔒 Tarefa cifrada"
    // a quem não estava à espera disso.
    if (list.encrypted && !isUnlocked(list.id)) {
      window.alert(`"${list.name}" está trancado. Destranca-o primeiro, ou o ficheiro sai com as tarefas por decifrar.`);
      return;
    }
    setState("working");
    try {
      // As três do espaço em paralelo com as três globais: é uma ida ao
      // servidor só, do ponto de vista de quem espera.
      const [snapshot, areas, contacts, labels, goals, blocks, allLinks, allComments] = await Promise.all([
        fetchListSnapshot(list.id),
        fetchApi("/api/areas"),
        fetchApi("/api/contacts"),
        fetchApi("/api/labels"),
        fetchApi("/api/goals"),
        fetchApi("/api/blocks"),
        fetchApi("/api/links"),
        fetchApi("/api/comments"),
      ]);

      const [tasks, subtasks] = await Promise.all([
        decryptTasksForDisplay(snapshot.tasks, [list], getKey),
        decryptTasksForDisplay(snapshot.subtasks, [list], getKey),
      ]);

      // Ligações e comentários vêm de todos os espaços; ficam só os que tocam
      // nas tarefas deste. Os comentários decifram-se com a chave do espaço.
      const ids = new Set([...tasks, ...subtasks].map((t) => t.id));
      const links = (allLinks as TaskLink[]).filter((l) => ids.has(l.taskId) && ids.has(l.linkedTaskId));
      const comments = await decryptComments(
        (allComments as Comment[]).filter((c) => ids.has(c.taskId)),
        getKey(list.id),
        !!list.encrypted,
      );

      const now = Date.now();
      downloadMarkdown(
        exportFilename(list.name, now),
        buildMarkdown({ list, sections: snapshot.sections, tasks, subtasks, areas, contacts, labels, goals, blocks, links, comments, now }),
      );
      setState("done");
      window.setTimeout(() => setState("idle"), 2000);
    } catch (err) {
      console.error("Falhou a exportação", err);
      window.alert("Não foi possível exportar. Tenta outra vez daqui a pouco.");
      setState("idle");
    }
  };

  return { state, run };
};
