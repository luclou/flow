import React, { useEffect, useState } from "react";
import { Undo2, X } from "lucide-react";

/**
 * Um aviso no fundo do ecrã, com "Desfazer", para uma ação que a app fez e que
 * se pode querer voltar atrás — mover uma tarefa para dentro de outra, por
 * exemplo, que a tira da lista onde estava.
 *
 * Montado uma vez, no layout; qualquer sítio o mostra com `showUndo`.
 */
export interface UndoNotice {
  message: string;
  undo: () => Promise<unknown> | void;
}

const VISIBLE_MS = 7000;

export const showUndo = (notice: UndoNotice) =>
  window.dispatchEvent(new CustomEvent<UndoNotice>("flow:undo", { detail: notice }));

export const UndoToastHost: React.FC = () => {
  const [notice, setNotice] = useState<(UndoNotice & { key: number }) | null>(null);

  useEffect(() => {
    const on = (e: Event) => setNotice({ ...(e as CustomEvent<UndoNotice>).detail, key: Date.now() });
    window.addEventListener("flow:undo", on);
    return () => window.removeEventListener("flow:undo", on);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), VISIBLE_MS);
    return () => window.clearTimeout(t);
  }, [notice]);

  if (!notice) return null;
  return (
    // `pointer-events: auto` explícito: com um modal do Radix aberto o body
    // fica sem cliques, e o aviso — que vive fora do modal — herdava isso e
    // o "Desfazer" via-se mas não se carregava. O atributo diz ao diálogo que
    // um clique aqui não é "fora" dele (ver ui/dialog.tsx).
    <div
      role="status"
      data-undo-toast=""
      style={{ pointerEvents: "auto" }}
      className="fixed bottom-6 left-1/2 z-[110] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl bg-slate-900 py-2.5 pl-4 pr-2 text-sm text-white shadow-xl dark:bg-slate-100 dark:text-slate-900"
    >
      <span className="min-w-0 truncate">{notice.message}</span>
      <button
        type="button"
        onClick={async () => { const n = notice; setNotice(null); await n.undo(); }}
        className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium text-blue-300 hover:bg-white/10 dark:text-blue-700 dark:hover:bg-slate-900/10"
      >
        <Undo2 size={14} /> Desfazer
      </button>
      <button
        type="button"
        onClick={() => setNotice(null)}
        aria-label="Fechar aviso"
        className="shrink-0 rounded-lg p-1 text-white/60 hover:bg-white/10 hover:text-white dark:text-slate-900/50 dark:hover:bg-slate-900/10"
      >
        <X size={14} />
      </button>
    </div>
  );
};
