import React, { useMemo, useRef, useState } from "react";
import { DragDropContext, Draggable, Droppable, DropResult, useKeyboardSensor, useTouchSensor } from "@hello-pangea/dnd";
import { GripVertical, Plus, Trash2, CornerUpLeft } from "lucide-react";
import { Task } from "@/src/types";
import { createTask, deleteTask, updateTask, updateTasksBatch } from "@/src/lib/api";
import { useTolerantMouseSensor } from "@/src/lib/dnd-mouse-sensor";
import { cn } from "@/src/lib/utils";
import { useEncryption } from "@/src/lib/encryption-provider";
import { detachToInbox } from "@/src/lib/move-into";
import { showUndo } from "@/src/components/UndoToast";

/**
 * The subtasks of one task, inside its detail panel.
 *
 * A subtask is an ordinary task row with `parentId` set, sharing the parent's
 * listId — the column was already in the schema and unused. The server keeps
 * the two halves apart (see the `only` param on GET /api/tasks) so a subtask
 * can never surface as a top-level card.
 *
 * Titles are deliberately not encrypted here even inside a cifrado workspace:
 * the parent's title and description are, and mixing plaintext subtasks under
 * an encrypted parent would leak exactly the thing the workspace is hiding.
 * `onEncrypt` is therefore required from callers that have a key.
 */
interface SubtaskListProps {
  parent: Task;
  /** Already decrypted for display, and belonging to this parent. */
  subtasks: Task[];
  /** Applies a change locally so the panel does not wait for the next poll. */
  applyLocal: (subtasks: Task[]) => void;
  /** Encrypts title before it crosses the wire, when the space is cifrado. */
  onEncrypt?: (patch: Partial<Task>) => Promise<Partial<Task>>;
}

export const SubtaskList: React.FC<SubtaskListProps> = ({ parent, subtasks, applyLocal, onEncrypt }) => {
  const [newTitle, setNewTitle] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const ordered = useMemo(
    () => [...subtasks].sort((a, b) => a.order - b.order),
    [subtasks],
  );
  const doneCount = ordered.filter((s) => s.status === "done").length;

  const encrypt = async (patch: Partial<Task>) => (onEncrypt ? onEncrypt(patch) : patch);

  /**
   * Cria a subtarefa com o que estiver escrito.
   *
   * Chega-se aqui por duas vias, e elas não querem a mesma coisa: com Enter, o
   * cursor volta ao campo para se escreverem várias de enfiada; ao PERDER o
   * foco, não — devolver o cursor roubava-o ao sítio onde a pessoa acabou de
   * clicar. Daí o `refocus`.
   *
   * O texto escrito e deixado para trás era simplesmente deitado fora, o que
   * obrigava a reescrevê-lo. Agora fica.
   */
  const creating = useRef(false);
  const add = (refocus: boolean) => addMany([newTitle], refocus);

  /** Uma subtarefa por título, pela ordem dada, no fim da lista. */
  const addMany = async (raw: string[], refocus: boolean) => {
    const titles = raw.map((t) => t.trim()).filter(Boolean);
    // A guarda é uma ref e não o estado: `setNewTitle("")` só se vê no render
    // seguinte, e duas chamadas encavalitadas liam ambas o texto antigo.
    if (titles.length === 0 || creating.current) return;
    creating.current = true;
    setNewTitle("");
    if (refocus) inputRef.current?.focus();

    const last = ordered.length ? ordered[ordered.length - 1].order : Date.now();
    const made: Task[] = [];
    try {
      // Uma de cada vez e não em paralelo: a ordem das linhas é a ordem dos
      // passos, e pedidos em paralelo ao Pi chegavam baralhados.
      for (const [i, title] of titles.entries()) {
        const order = last + (i + 1) * 1000;
        const payload = await encrypt({ title });
        const created = await createTask({
          ...payload,
          parentId: parent.id,
          // Same space as the parent, so a workspace move or delete takes its
          // subtasks with it.
          listId: parent.listId,
          sectionId: parent.sectionId,
          order,
        });
        made.push({
          ...(created as Task),
          id: created.id,
          title,
          description: "",
          status: "pending",
          priority: 4,
          parentId: parent.id,
          listId: parent.listId,
          sectionId: parent.sectionId,
          order,
        } as Task);
      }
    } catch (err) {
      // Se a escrita falhou, o que ficou por criar volta ao campo em vez de se
      // perder. Separado por " · " e não por quebras de linha: o campo é de
      // uma linha só, e o browser colava as linhas umas às outras.
      console.error(err);
      setNewTitle(titles.slice(made.length).join(" · "));
    } finally {
      if (made.length) applyLocal([...ordered, ...made]);
      // No `finally`: sem isto, uma falha deixava a guarda levantada e a
      // caixa deixava de criar seja o que for, para o resto da sessão.
      creating.current = false;
    }
  };

  /**
   * Colar várias linhas cria uma subtarefa por linha — uma lista copiada de um
   * email ou de notas passa a passos de uma vez. O que já estava escrito no
   * campo junta-se à colagem no sítio do cursor, como numa colagem normal.
   * Uma só linha cola como sempre.
   */
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/\r?\n/.test(text.trim())) return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? newTitle.length;
    const end = el.selectionEnd ?? newTitle.length;
    const whole = newTitle.slice(0, start) + text + newTitle.slice(end);
    addMany(whole.split(/\r?\n/).map(stripListMarker), true);
  };

  const toggle = (sub: Task) => {
    const status = sub.status === "done" ? "pending" : "done";
    applyLocal(ordered.map((s) => (s.id === sub.id ? { ...s, status } : s)));
    updateTask(sub.id, { status }).catch(console.error);
  };

  const rename = async (sub: Task) => {
    const next = editTitle.trim();
    setEditingId(null);
    if (!next || next === sub.title) return;
    applyLocal(ordered.map((s) => (s.id === sub.id ? { ...s, title: next } : s)));
    updateTask(sub.id, await encrypt({ title: next })).catch(console.error);
  };

  const remove = (sub: Task) => {
    applyLocal(ordered.filter((s) => s.id !== sub.id));
    deleteTask(sub.id).catch(console.error);
  };

  const { getKey } = useEncryption();
  const detach = async (sub: Task) => {
    applyLocal(ordered.filter((s) => s.id !== sub.id));
    try {
      const undo = await detachToInbox(sub, parent, getKey);
      showUndo({ message: `«${sub.title}» voltou a ser independente, na Entrada`, undo });
    } catch (err) {
      console.error("Falhou tornar independente", err);
      applyLocal(ordered);
    }
  };

  const onDragEnd = (result: DropResult) => {
    const { source, destination } = result;
    if (!destination || destination.index === source.index) return;

    const next = [...ordered];
    const [moved] = next.splice(source.index, 1);
    next.splice(destination.index, 0, moved);

    // Renumber with a wide stride so later single moves can land between two
    // neighbours without another full pass.
    const renumbered = next.map((s, i) => ({ ...s, order: (i + 1) * 1000 }));
    applyLocal(renumbered);
    updateTasksBatch(renumbered.map((s) => ({ id: s.id, data: { order: s.order } }))).catch(console.error);
  };

  return (
    <div>
      <div className="ui-detail-heading gap-2">
        Subtarefas
        {ordered.length > 0 && (
          <span className="font-mono font-normal opacity-60">
            {doneCount}/{ordered.length}
          </span>
        )}
      </div>

      {ordered.length > 0 && (
        <DragDropContext
          onDragEnd={onDragEnd}
          enableDefaultSensors={false}
          sensors={[useTolerantMouseSensor, useKeyboardSensor, useTouchSensor]}
        >
          <Droppable droppableId={`subtasks-${parent.id}`} type={`subtask-${parent.id}`}>
            {(provided) => (
              <ul ref={provided.innerRef} {...provided.droppableProps} className="mb-2 space-y-0.5">
                {ordered.map((sub, index) => (
                  <Draggable key={sub.id} draggableId={sub.id} index={index}>
                    {(dp, snapshot) => (
                      <li
                        ref={dp.innerRef}
                        {...dp.draggableProps}
                        style={dp.draggableProps.style as React.CSSProperties}
                        className={cn(
                          // `items-start` e não `items-center`: o título passou
                          // a poder ocupar várias linhas, e centrado deixava a
                          // alça e o círculo a meio do parágrafo em vez de
                          // alinhados com a primeira linha.
                          "group flex items-start gap-1.5 rounded-md px-1 py-1 transition-colors",
                          snapshot.isDragging ? "bg-white shadow-sm dark:bg-slate-800" : "hover:bg-slate-50 dark:hover:bg-slate-800/60",
                        )}
                      >
                        <span
                          {...dp.dragHandleProps}
                          aria-label="Reordenar subtarefa"
                          className="mt-0.5 shrink-0 cursor-grab text-slate-300 opacity-0 transition-opacity group-hover:opacity-100 active:cursor-grabbing dark:text-slate-600"
                        >
                          <GripVertical size={13} />
                        </span>

                        <button
                          type="button"
                          onClick={() => toggle(sub)}
                          aria-label={sub.status === "done" ? "Marcar por fazer" : "Marcar concluída"}
                          className={cn(
                            // `mt-[3px]` centra o círculo na PRIMEIRA linha do
                            // título, agora que ele pode ter várias.
                            "mt-[3px] flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                            sub.status === "done"
                              ? "border-transparent bg-slate-400 dark:bg-slate-500"
                              : "border-slate-300 hover:border-slate-500 dark:border-slate-600 dark:hover:border-slate-400",
                          )}
                        >
                          {sub.status === "done" && (
                            <svg className="h-1.5 w-1.5 text-white" fill="currentColor" viewBox="0 0 20 20">
                              <path d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" />
                            </svg>
                          )}
                        </button>

                        {editingId === sub.id ? (
                          <input
                            autoFocus
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onBlur={() => rename(sub)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") rename(sub);
                              if (e.key === "Escape") setEditingId(null);
                            }}
                            className="min-w-0 flex-1 border-b border-slate-300 bg-transparent text-sm text-slate-900 outline-none dark:border-slate-600 dark:text-slate-50"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => { setEditingId(sub.id); setEditTitle(sub.title); }}
                            className={cn(
                              // Sem `truncate`: uma subtarefa é uma frase e não
                              // um rótulo — "enviar sgc para correção de
                              // cabimento" cortada a meio não diz o que é
                              // preciso fazer, e aqui dentro do detalhe há
                              // largura de sobra para a mostrar inteira.
                              "min-w-0 flex-1 break-words text-left text-sm",
                              sub.status === "done"
                                ? "text-slate-400 line-through dark:text-slate-500"
                                : "text-slate-700 dark:text-slate-300",
                            )}
                          >
                            {sub.title}
                          </button>
                        )}

                        {/* Só nos passos que eram tarefas e foram postos aqui
                            dentro: sempre à vista, porque também avisa que
                            aquele passo traz propriedades suas (data,
                            responsável…) que aqui não se veem. */}
                        {!!sub.movedIn && (
                          <button
                            type="button"
                            onClick={() => void detach(sub)}
                            title="Voltar a ser uma tarefa independente (vai para a Entrada)"
                            aria-label={`Tornar «${sub.title}» independente`}
                            className="mt-0.5 shrink-0 rounded text-slate-400 transition-colors hover:text-blue-600 dark:text-slate-500 dark:hover:text-blue-400"
                          >
                            <CornerUpLeft size={13} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => remove(sub)}
                          aria-label={`Eliminar subtarefa ${sub.title}`}
                          className="mt-0.5 shrink-0 text-slate-300 opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100 dark:text-slate-600 dark:hover:text-red-400"
                        >
                          <Trash2 size={13} />
                        </button>
                      </li>
                    )}
                  </Draggable>
                ))}
                {provided.placeholder}
              </ul>
            )}
          </Droppable>
        </DragDropContext>
      )}

      <form
        onSubmit={(e) => { e.preventDefault(); add(true); }}
        className="flex items-center gap-1.5 px-1"
      >
        <Plus size={13} className="shrink-0 text-slate-400 dark:text-slate-500" />
        <input
          ref={inputRef}
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          // Sair do campo com texto por gravar cria a subtarefa, em vez de o
          // deitar fora. Escape limpa primeiro, e por isso continua a ser a
          // maneira de desistir do que se escreveu.
          onBlur={() => add(false)}
          onPaste={onPaste}
          onKeyDown={(e) => { if (e.key === "Escape") setNewTitle(""); }}
          placeholder="Adicionar subtarefa"
          aria-label="Adicionar subtarefa"
          className="min-w-0 flex-1 bg-transparent py-1 text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-50 dark:placeholder:text-slate-500"
        />
      </form>
    </div>
  );
};

/**
 * Tira o marcador de lista do início de uma linha colada: "- ", "* ", "• ",
 * "1. ", "2) ", e as caixas "[ ]"/"[x]" do Markdown. Copiada de notas, uma
 * lista traz quase sempre um destes, e como título de passo é só ruído.
 */
const stripListMarker = (line: string) =>
  line.trim().replace(/^(?:[-*•–]\s+|\d+[.)]\s+)?(?:\[[ xX]\]\s+)?/, "");

/** The first subtask still to do — what a card shows under its title. */
export const nextPendingSubtask = (subtasks: Task[]): Task | undefined =>
  [...subtasks].sort((a, b) => a.order - b.order).find((s) => s.status !== "done");
