import React, { useState, useEffect, useMemo } from "react";
import { Plus, Tag, Trash2, Edit2, CheckCircle2, X } from "lucide-react";
import { Label } from "@/src/types";
import { subscribeToLabels, createLabel, updateLabel, deleteLabel, subscribeToTasks } from "@/src/lib/api";
import { Task } from "@/src/types";
import { Button } from "../ui/button";

const PRESET_COLORS = [
  "#ef4444", "#f97316", "#f59e0b", "#84cc16", "#22c55e",
  "#06b6d4", "#3b82f6", "#6366f1", "#8b5cf6", "#d946ef",
  "#f43f5e", "#64748b"
];

export const LabelsView = () => {
  const [labels, setLabels] = useState<Label[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [newLabelName, setNewLabelName] = useState("");
  const [newLabelColor, setNewLabelColor] = useState(PRESET_COLORS[0]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("");

  const [tasks, setTasks] = useState<Task[]>([]);

  useEffect(() => {
    const unsubLabels = subscribeToLabels(setLabels);
    // Only polled while this screen is open: knowing a label is unused is what
    // makes it safe to delete.
    const unsubTasks = subscribeToTasks(null, setTasks);
    return () => { unsubLabels(); unsubTasks(); };
  }, []);

  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of tasks)
      for (const id of task.labels ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts;
  }, [tasks]);

  const handleCreateLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabelName.trim()) return;
    await createLabel({ name: newLabelName.trim(), color: newLabelColor });
    setNewLabelName("");
    setNewLabelColor(PRESET_COLORS[0]);
    setIsAdding(false);
  };

  const handleUpdateLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editName.trim()) return;
    await updateLabel(editingId, { name: editName.trim(), color: editColor });
    setEditingId(null);
  };

  const startEdit = (label: Label) => {
    setEditingId(label.id);
    setEditName(label.name);
    setEditColor(label.color);
  };

  return (
    <div className="max-w-3xl mx-auto py-6 md:py-10 px-4 md:px-6 lg:px-8">
      <div className="flex items-center justify-end mb-6">
        <Button onClick={() => setIsAdding(true)} size="sm" className="gap-2">
          <Plus size={16} />
          Nova Etiqueta
        </Button>
      </div>

      {isAdding && (
        <form onSubmit={handleCreateLabel} className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mb-6 flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <Tag size={20} className="text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              autoFocus
              className="flex-1 text-sm bg-transparent border-none outline-none focus:ring-0 px-0 font-medium placeholder:font-normal placeholder:text-slate-400 text-slate-900 dark:text-slate-50 dark:placeholder:text-slate-500"
              placeholder="Nome da etiqueta..."
              value={newLabelName}
              onChange={(e) => setNewLabelName(e.target.value)}
            />
          </div>
          <div>
            <div className="ui-eyebrow mb-2">Cor</div>
            <div className="flex items-center gap-2 flex-wrap">
              {PRESET_COLORS.map(color => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewLabelColor(color)}
                  className="w-6 h-6 rounded-full flex items-center justify-center transition-transform hover:scale-110"
                  style={{ backgroundColor: color }}
                >
                  {newLabelColor === color && <CheckCircle2 size={12} className="text-white" />}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setIsAdding(false)} size="sm">Cancelar</Button>
            <Button type="submit" disabled={!newLabelName.trim()} size="sm">
              Criar Etiqueta
            </Button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {labels.map(label => (
          <div key={label.id} className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between group">
            {editingId === label.id ? (
              <form onSubmit={handleUpdateLabel} className="flex-1 flex flex-col gap-4">
                <div className="flex items-center gap-4">
                  <Tag size={20} className="text-slate-400 dark:text-slate-500" />
                  <input
                    type="text"
                    autoFocus
                    className="flex-1 text-sm bg-transparent border-none outline-none focus:ring-0 px-0 font-medium text-slate-900 dark:text-slate-50"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {PRESET_COLORS.map(color => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setEditColor(color)}
                        className="w-6 h-6 rounded-full flex items-center justify-center transition-transform hover:scale-110"
                        style={{ backgroundColor: color }}
                      >
                        {editColor === color && <CheckCircle2 size={12} className="text-white" />}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <Button type="button" variant="ghost" onClick={() => setEditingId(null)} size="sm">Cancelar</Button>
                  <Button type="submit" disabled={!editName.trim()} size="sm">
                    Guardar
                  </Button>
                </div>
              </form>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <div className="w-4 h-4 rounded-full" style={{ backgroundColor: label.color }} />
                  <span className="font-medium text-slate-700 dark:text-slate-300 text-sm">{label.name}</span>
                  <span className="text-xs text-slate-400 dark:text-slate-500">
                    {usage.get(label.id) ?? 0} {(usage.get(label.id) ?? 0) === 1 ? "tarefa" : "tarefas"}
                  </span>
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300" onClick={() => startEdit(label)}>
                    <Edit2 size={14} />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-red-600 dark:text-slate-500 dark:hover:text-red-400" onClick={() => deleteLabel(label.id)}>
                    <Trash2 size={14} />
                  </Button>
                </div>
              </>
            )}
          </div>
        ))}
        {labels.length === 0 && !isAdding && (
          <div className="text-center py-16 border border-dashed border-slate-200 rounded-xl bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/40">
            <Tag size={32} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Ainda não criou nenhuma etiqueta.</p>
          </div>
        )}
      </div>
    </div>
  );
};
