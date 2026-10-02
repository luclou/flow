import React, { useEffect, useMemo, useState } from "react";
import { CornerDownRight, Search } from "lucide-react";
import { List, Task } from "@/src/types";
import { subscribeToTasks } from "@/src/lib/api";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay } from "@/src/lib/task-crypto";
import { moveInto } from "@/src/lib/move-into";
import { Popover, PopoverContent, PopoverTrigger } from "@/src/components/ui/popover";
import { showUndo } from "@/src/components/UndoToast";

/**
 * "Dentro de": pôr esta tarefa dentro de outra, como passo dela.
 *
 * Para as tarefas que nascem soltas mas que são, afinal, um passo de algo que
 * já existe. Pesquisa-se a mãe pelo título, em todos os espaços, como no
 * "Ligar a outra tarefa". A tarefa sai da lista onde estava e um aviso com
 * "Desfazer" diz para onde foi.
 *
 * Fica de fora o que não pode ser mãe: a própria tarefa, as concluídas, e as
 * de espaços cifrados trancados — sem a chave não há como reescrever o título
 * para o espaço de destino (ver move-into.ts).
 */
export const MoveIntoField: React.FC<{
  task: Task;
  lists: List[];
  /** Subtarefas desta tarefa: com elas não pode entrar noutra. */
  subtaskCount: number;
  /** Para quem mostra a tarefa a fechar, já que ela deixou de estar ali. */
  onMoved?: () => void;
  renderRow: (props: { children: React.ReactNode; disabled?: boolean }) => React.ReactElement;
}> = ({ task, lists, subtaskCount, onMoved, renderRow }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [raw, setRaw] = useState<Task[]>([]);
  const [candidates, setCandidates] = useState<Task[]>([]);
  const [busy, setBusy] = useState(false);
  const { getKey } = useEncryption();

  // Só enquanto a pesquisa está aberta: são todas as tarefas, e o servidor é
  // um Raspberry Pi.
  useEffect(() => (open ? subscribeToTasks(null, setRaw) : undefined), [open]);
  useEffect(() => {
    let cancelled = false;
    const locked = new Set(lists.filter((l) => l.encrypted && !getKey(l.id)).map((l) => l.id));
    const usable = raw.filter((t) => t.id !== task.id && t.status !== "done" && !locked.has(t.listId));
    decryptTasksForDisplay(usable, lists, getKey).then((r) => { if (!cancelled) setCandidates(r); });
    return () => { cancelled = true; };
  }, [raw, lists, getKey, task.id]);

  const spaceName = (listId: string) =>
    listId === "inbox" ? "Entrada" : lists.find((l) => l.id === listId)?.name ?? "";

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    return candidates
      .filter((t) => (q ? fold(t.title).includes(fold(q)) : true))
      .sort((a, b) => (a.listId === task.listId ? 0 : 1) - (b.listId === task.listId ? 0 : 1) || b.updatedAt - a.updatedAt)
      .slice(0, 8);
  }, [candidates, query, task.listId]);

  const choose = async (parent: Task) => {
    if (busy) return;
    setBusy(true);
    try {
      const undo = await moveInto(task, parent, getKey);
      setOpen(false);
      showUndo({ message: `«${task.title}» passou para dentro de «${parent.title}»`, undo });
      onMoved?.();
    } catch (err) {
      console.error("Falhou mover para dentro", err);
      window.alert("Não foi possível pôr a tarefa dentro da outra. Tenta outra vez.");
    } finally {
      setBusy(false);
    }
  };

  // Só um nível de passos: a regra está no servidor e explica-se aqui.
  if (subtaskCount > 0) {
    return renderRow({
      disabled: true,
      children: <span className="text-xs text-slate-400 dark:text-slate-500">tem subtarefas</span>,
    });
  }

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQuery(""); }}>
      <PopoverTrigger asChild>
        {renderRow({
          children: (
            <>
              <CornerDownRight size={15} aria-hidden className="text-slate-400 dark:text-slate-500" />
              <span className="sr-only">Mover para dentro de outra tarefa</span>
            </>
          ),
        })}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
          <Search size={14} className="shrink-0 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && results[0]) { e.preventDefault(); void choose(results[0]); } }}
            aria-label="Procurar a tarefa-mãe"
            placeholder="Mover para dentro de…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
          />
        </div>
        <ul className="max-h-72 overflow-y-auto py-1">
          {results.length === 0 && (
            <li className="px-3 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
              {raw.length === 0 ? "A carregar…" : "Nenhuma tarefa com esse nome."}
            </li>
          )}
          {results.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void choose(t)}
                className="flex w-full flex-col items-start px-3 py-1.5 text-left hover:bg-slate-50 disabled:opacity-50 dark:hover:bg-slate-800"
              >
                <span className="w-full truncate text-sm text-slate-800 dark:text-slate-200">{t.title}</span>
                <span className="text-2xs text-slate-400 dark:text-slate-500">{spaceName(t.listId)}</span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
};
