import React, { useEffect, useMemo, useState } from "react";
import { Check, Link2, Plus, X } from "lucide-react";
import { List, Task, TaskLink } from "@/src/types";
import { createLink, deleteLink, subscribeToLinks, subscribeToTasks } from "@/src/lib/api";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay } from "@/src/lib/task-crypto";
import { areLinked, otherEndOf, touches } from "@/src/lib/links";
import { cn } from "@/src/lib/utils";
import { ExecutoBadge } from "@/src/components/ExecutoBadge";

/**
 * As ligações de uma tarefa, dentro do detalhe.
 *
 * O quadro é onde se FAZEM ligações com o gesto; aqui é onde se vê a lista
 * delas e se desfazem. São dois sítios para a mesma coisa de propósito: no
 * quadro a ligação é espacial e vê-se a linha, mas nem todas as vistas são o
 * quadro, e uma ligação que só se pudesse desfazer lá ficava presa sempre que
 * a tarefa fosse aberta de outro sítio.
 *
 * Subscreve por sua conta em vez de receber tudo por prop: o detalhe abre-se a
 * partir de cinco ecrãs diferentes, e obrigar cada um a carregar as ligações e
 * as tarefas irmãs só para as passar adiante era espalhar a mesma dependência
 * por todos. Com a desduplicação dos pollers, quando isto abre a partir do
 * quadro os pedidos já estão a ser feitos e não custam nada.
 */
export const TaskLinks: React.FC<{ task: Task; lists: List[] }> = ({ task, lists }) => {
  const [links, setLinks] = useState<TaskLink[]>([]);
  const [siblings, setSiblings] = useState<Task[]>([]);
  const [raw, setRaw] = useState<Task[]>([]);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const { getKey } = useEncryption();

  useEffect(() => subscribeToLinks(setLinks), []);
  useEffect(() => subscribeToTasks(task.listId, setRaw), [task.listId]);

  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(raw, lists, getKey).then((r) => { if (!cancelled) setSiblings(r); });
    return () => { cancelled = true; };
  }, [raw, lists, getKey]);

  const mine = useMemo(() => links.filter((l) => touches(l, task.id)), [links, task.id]);
  const otherSide = (id: string) => siblings.find((t) => t.id === id);

  // Candidatas: do mesmo espaço, nem ela própria nem as que já estão ligadas.
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return siblings
      .filter((t) => t.id !== task.id && !areLinked(links, task.id, t.id))
      .filter((t) => (q ? t.title.toLowerCase().includes(q) : true))
      .slice(0, 8);
  }, [siblings, links, task.id, query]);

  const add = async (other: Task) => {
    setAdding(false);
    setQuery("");
    const pending: TaskLink = {
      id: `pendente-${task.id}-${other.id}`, taskId: task.id, linkedTaskId: other.id,
      ownerId: "", createdAt: Date.now(),
    };
    setLinks((prev) => [...prev, pending]);
    createLink(task.id, other.id).catch((err) => {
      console.error(err);
      setLinks((prev) => prev.filter((l) => l.id !== pending.id));
    });
  };

  const remove = async (link: TaskLink) => {
    setLinks((prev) => prev.filter((l) => l.id !== link.id));
    deleteLink(link.id).catch((err) => {
      console.error(err);
      setLinks((prev) => [...prev, link]);
    });
  };

  return (
    <div>
      <div className="ui-eyebrow mb-2 flex items-center gap-1.5">
        <Link2 size={12} /> Ligações
        {mine.length > 0 && (
          <span className="font-mono normal-case tracking-normal">{mine.length}</span>
        )}
      </div>

      {mine.length > 0 && (
        <ul className="mb-2 space-y-1">
          {mine.map((link) => {
            const other = otherSide(otherEndOf(link, task.id));
            const done = other?.status === "done";
            return (
              <li
                key={link.id}
                className="group flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-800/40"
              >
                {/* O ícone diz o estado do outro lado: um visto quando essa
                    tarefa já está fechada. Uma ligação a algo concluído não é
                    a mesma informação que uma ligação a trabalho em curso —
                    uma diz "isto já foi tratado", a outra "isto ainda te
                    espera" — e sem o distinguir era preciso abrir para saber. */}
                {done
                  ? <Check size={11} strokeWidth={3} className="mt-1 shrink-0 text-green-600 dark:text-green-500" />
                  : <Link2 size={11} className="mt-1 shrink-0 text-blue-500 dark:text-blue-400" />}
                {/* Uma tarefa que saiu deste espaço deixa de ser encontrada
                    aqui. Dizê-lo é melhor do que mostrar uma linha em branco:
                    a ligação existe, só não está ao alcance desta vista. */}
                <span className={cn(
                  "min-w-0 flex-1 break-words text-sm",
                  !other && "text-slate-400 italic dark:text-slate-500",
                  other && !done && "text-slate-700 dark:text-slate-300",
                  // Riscado E com a palavra ao lado: a cor e o traço sozinhos
                  // não podem carregar a informação.
                  done && "text-slate-400 line-through dark:text-slate-500",
                )}>
                  {other?.title ?? "noutro espaço de trabalho"}
                </span>
                {done && (
                  <span className="ui-chip mt-0.5 shrink-0 bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    concluída
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => remove(link)}
                  aria-label="Desfazer ligação"
                  title="Desfazer ligação"
                  className="ui-hover-reveal mt-0.5 shrink-0 text-slate-300 hover:text-red-600 dark:text-slate-600 dark:hover:text-red-400"
                >
                  <X size={12} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {adding ? (
        <div className="rounded-lg border border-slate-200 p-2 dark:border-slate-700">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") { setAdding(false); setQuery(""); } }}
            placeholder="Procurar tarefa neste espaço"
            aria-label="Procurar tarefa a ligar"
            className="w-full bg-transparent px-1 py-0.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-50 dark:placeholder:text-slate-500"
          />
          <ul className="mt-1.5 max-h-44 space-y-0.5 overflow-y-auto">
            {candidates.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => add(t)}
                  className="flex w-full items-start gap-2 rounded-md px-2 py-1 text-left text-sm text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {/* Também aqui: ligar a algo já fechado é legítimo, mas tem
                      de se saber ANTES de clicar e não depois. */}
                  <span className={cn(
                    "min-w-0 flex-1 break-words",
                    t.status === "done" && "text-slate-400 line-through dark:text-slate-500",
                  )}>
                    <ExecutoBadge task={t} />
                    {t.title}
                  </span>
                  {t.status === "done" && (
                    <span className="ui-chip mt-0.5 shrink-0 bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      concluída
                    </span>
                  )}
                </button>
              </li>
            ))}
            {candidates.length === 0 && (
              <li className="px-2 py-1 text-xs text-slate-400 dark:text-slate-500">
                {query.trim() ? "Nada com esse nome." : "Não há mais tarefas neste espaço."}
              </li>
            )}
          </ul>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex items-center gap-1.5 text-xs text-slate-400 transition-colors hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
        >
          <Plus size={12} /> Ligar a outra tarefa
        </button>
      )}
    </div>
  );
};
