import React, { useEffect, useRef, useState } from "react";
import { format, isToday, isYesterday } from "date-fns";
import { pt } from "date-fns/locale";
import { MessageSquare, Trash2 } from "lucide-react";
import { Comment, Task } from "@/src/types";
import { createComment, deleteComment, subscribeToComments, updateComment } from "@/src/lib/api";
import { useEncryption } from "@/src/lib/encryption-provider";
import { encryptField } from "@/src/lib/crypto";
import { decryptComments } from "@/src/lib/task-crypto";
import { cn } from "@/src/lib/utils";
import { LinkedText } from "@/src/components/LinkedText";

/**
 * Os comentários de uma tarefa.
 *
 * Separados da descrição de propósito: a descrição diz o que a tarefa É, os
 * comentários dizem o que se PASSOU — "falei com o fornecedor, o preço subiu".
 * Misturar as duas coisas num campo só faz perder as duas, porque a descrição
 * deixa de se poder ler de uma assentada e o histórico fica sem datas.
 *
 * O corpo é cifrado quando a tarefa vive num espaço cifrado, com a mesma chave
 * do título. Um comentário costuma dizer mais do que o nome da tarefa, e
 * deixá-lo em claro esvaziava a cifra do espaço.
 */

/** "hoje às 14:32" / "ontem às 09:10" / "12 set às 16:45" */
const when = (ms: number): string => {
  if (isToday(ms)) return `hoje às ${format(ms, "HH:mm")}`;
  if (isYesterday(ms)) return `ontem às ${format(ms, "HH:mm")}`;
  return format(ms, "d MMM 'às' HH:mm", { locale: pt });
};

export const TaskComments: React.FC<{ task: Task; encrypted?: boolean }> = ({ task, encrypted = false }) => {
  const [raw, setRaw] = useState<Comment[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const { getKey } = useEncryption();
  const key = encrypted ? getKey(task.listId) : undefined;
  const boxRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => subscribeToComments(task.id, setRaw), [task.id]);

  useEffect(() => {
    let cancelled = false;
    decryptComments(raw, key, encrypted).then((r) => { if (!cancelled) setComments(r); });
    return () => { cancelled = true; };
  }, [raw, key, encrypted]);

  /** Cifra à saída, como em qualquer outra escrita de um espaço cifrado. */
  const seal = async (text: string) => (key ? encryptField(key, text) : text);

  const add = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      await createComment(task.id, await seal(text));
      setDraft("");
      boxRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    const text = editDraft.trim();
    if (!editingId || !text) { setEditingId(null); return; }
    const id = editingId;
    setEditingId(null);
    await updateComment(id, await seal(text));
  };

  return (
    <div>
      <div className="ui-eyebrow mb-2 flex items-center gap-1.5">
        <MessageSquare size={12} /> Comentários
        {comments.length > 0 && (
          <span className="font-mono normal-case tracking-normal">{comments.length}</span>
        )}
      </div>

      {comments.length > 0 && (
        <ul className="mb-2 space-y-2">
          {comments.map((c) => (
            <li key={c.id} className="group rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/40">
              {editingId === c.id ? (
                <textarea
                  autoFocus
                  rows={3}
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  onBlur={saveEdit}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setEditingId(null);
                    // Enter grava, Shift+Enter faz parágrafo: um comentário é
                    // quase sempre uma linha, e obrigar a ir ao rato para a
                    // gravar tornava o registo rápido em trabalho.
                    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); }
                  }}
                  className="w-full resize-y rounded-md border border-slate-200 bg-white p-2 text-sm outline-none focus:border-slate-400 dark:border-slate-600 dark:bg-slate-900 dark:focus:border-slate-500"
                />
              ) : (
                <>
                  {/* Aqui o corpo é mostrado e não editado — a edição abre-se
                      no botão ao lado —, por isso as ligações podem ficar
                      clicáveis no próprio texto, sem disputar com nada. */}
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-slate-200">
                    <LinkedText text={c.body} />
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-2xs text-slate-400 dark:text-slate-500">
                      {when(c.createdAt)}
                      {c.updatedAt > c.createdAt + 1000 && " · editado"}
                    </span>
                    <button
                      type="button"
                      onClick={() => { setEditingId(c.id); setEditDraft(c.body); }}
                      className="ui-hover-reveal ml-auto text-2xs text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => { if (window.confirm("Eliminar este comentário?")) deleteComment(c.id); }}
                      aria-label="Eliminar comentário"
                      className="ui-hover-reveal text-slate-300 hover:text-red-600 dark:text-slate-600 dark:hover:text-red-400"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <textarea
        ref={boxRef}
        rows={2}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); add(); }
        }}
        placeholder="O que se passou? Enter para guardar."
        className="w-full resize-y rounded-xl border border-slate-100 bg-slate-50 p-3 text-sm text-slate-900 outline-none transition-colors placeholder-slate-400 focus:border-slate-300 focus:bg-white dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-50 dark:placeholder-slate-500 dark:focus:border-slate-600 dark:focus:bg-slate-800"
      />
      {draft.trim() && (
        <div className="mt-1.5 flex justify-end">
          <button
            type="button"
            onClick={add}
            disabled={busy}
            className={cn(
              "rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800",
              "disabled:opacity-60 dark:bg-slate-50 dark:text-slate-900 dark:hover:bg-slate-200",
            )}
          >
            Comentar
          </button>
        </div>
      )}
    </div>
  );
};
