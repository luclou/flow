import React, { useState, useEffect, useRef } from "react";
import { Task, Contact, List, Section, Label, Area } from "@/src/types";
import { updateTask, deleteTask, subscribeToLists, subscribeToAllSections, subscribeToLabels, subscribeToAreas, subscribeToSubtasks } from "@/src/lib/api";
import { Dialog, DialogContent, DialogTitle } from "@/src/components/ui/dialog";
import { TaskDetails } from "@/src/components/TaskDetails";
import { Button } from "@/src/components/ui/button";
import { useEncryption } from "@/src/lib/encryption-provider";
import { encryptTaskFields } from "@/src/lib/task-crypto";

interface TaskModalProps {
  task: Task;
  contacts: Contact[];
  isOpen: boolean;
  onClose: () => void;
}

export const TaskModal: React.FC<TaskModalProps> = ({ task, contacts, isOpen, onClose }) => {
  const [title, setTitle] = useState(task.title);
  const [lists, setLists] = useState<List[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [allLabels, setAllLabels] = useState<Label[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [subtasks, setSubtasks] = useState<Task[]>([]);
  const isEditingTitle = useRef(false);
  const { getKey } = useEncryption();
  // Optimistic UI stays plaintext; only what's sent to updateTask is
  // encrypted, same boundary as ListView/BoardView.
  const patch = async (p: Partial<Task>) => {
    const key = getKey(task.listId);
    return updateTask(task.id, key ? await encryptTaskFields(p, key) : p);
  };

  useEffect(() => {
    if (!isOpen) return;
    const unsubLists = subscribeToLists(setLists);
    const unsubSections = subscribeToAllSections(setSections);
    const unsubLabels = subscribeToLabels(setAllLabels);
    const unsubAreas = subscribeToAreas(setAreas);
    // Scoped to the parent's space, and only while the modal is open.
    const unsubSubtasks = subscribeToSubtasks(task.listId, (all) =>
      setSubtasks(all.filter((s) => s.parentId === task.id)));
    return () => {
      unsubSubtasks();
      unsubLists();
      unsubSections();
      unsubLabels();
      unsubAreas();
    };
  }, [isOpen]);

  // Same reasoning as the description field in TaskDetails: the 5s poll must not
  // overwrite a title the user is still typing.
  useEffect(() => {
    if (isOpen && !isEditingTitle.current) setTitle(task.title);
  }, [isOpen, task.title]);

  const handleSaveTitle = async () => {
    isEditingTitle.current = false;
    const next = title.trim();
    if (next && next !== task.title) {
      await patch({ title: next });
    } else if (!next) {
      setTitle(task.title);
    }
  };

  const toggleStatus = async () => {
    await updateTask(task.id, { status: task.status === "done" ? "pending" : "done" });
  };

  const handleDelete = async () => {
    await deleteTask(task.id);
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[760px] p-0 overflow-hidden border-0 shadow-2xl rounded-2xl">
        {/* `min-w-0` porque o DialogContent é um grid, e o mínimo automático de
            um item de grid é o seu min-content, não zero. Sem isto, este div
            crescia até 645px dentro de um diálogo de 600px e o overflow-hidden
            cortava-lhe a direita — era o que decapitava o "Eliminar tarefa". */}
        <div className="min-w-0 bg-white dark:bg-slate-900">
          {/* Header area with status toggle */}
          <div className="flex items-center gap-3 px-6 py-4 pr-12 border-b border-slate-100 dark:border-slate-800">
            <button
              onClick={toggleStatus}
              aria-label={task.status === "done" ? "Marcar como pendente" : "Marcar como concluída"}
              className={`flex-shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
                task.status === "done"
                  ? (task.priority === 1 ? "bg-red-500 border-red-500 text-white" : task.priority === 2 ? "bg-orange-500 border-orange-500 text-white" : task.priority === 3 ? "bg-blue-500 border-blue-500 text-white" : "bg-slate-400 border-slate-400 text-white")
                  : (task.priority === 1 ? "border-red-400 hover:border-red-500 hover:bg-red-50 dark:hover:bg-red-500/10" : task.priority === 2 ? "border-orange-400 hover:border-orange-500 hover:bg-orange-50 dark:hover:bg-orange-500/10" : task.priority === 3 ? "border-blue-400 hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-500/10" : "border-slate-300 hover:border-slate-400 hover:bg-slate-50 dark:border-slate-600 dark:hover:border-slate-500 dark:hover:bg-slate-800")
              }`}
            >
              {task.status === "done" && (
                <svg className="w-3.5 h-3.5 text-white" fill="currentColor" viewBox="0 0 20 20"><path d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"></path></svg>
              )}
            </button>
            {/* Radix needs a title for the dialog's accessible name; an <input>
                has no text content, so it cannot serve as one itself. */}
            <DialogTitle className="sr-only">Editar tarefa</DialogTitle>
            <input
              aria-label="Nome da tarefa"
              className={`flex-1 min-w-0 text-lg font-medium border-none outline-none bg-transparent placeholder-slate-300 dark:placeholder-slate-600 transition-all ${
                task.status === "done" ? "line-through text-slate-400 dark:text-slate-500" : "text-slate-900 dark:text-slate-50"
              }`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onFocus={() => { isEditingTitle.current = true; }}
              onBlur={handleSaveTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") {
                  setTitle(task.title);
                  isEditingTitle.current = false;
                }
              }}
              placeholder="Nome da tarefa"
            />
          </div>

          <div className="px-6 py-6">
            <TaskDetails
              task={task}
              contacts={contacts}
              lists={lists}
              sections={sections}
              labels={allLabels}
              areas={areas}
              subtasks={subtasks}
              onSubtasksChange={setSubtasks}
              onEncrypt={async (p) => {
                const key = getKey(task.listId);
                return key ? encryptTaskFields(p, key) : p;
              }}
              onPatch={patch}
            />

            <div className="pt-4 mt-6 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDelete}
                className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-500 dark:hover:text-red-400 dark:hover:bg-red-500/10"
              >
                Eliminar tarefa
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
