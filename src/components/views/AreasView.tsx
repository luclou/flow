import React, { useState, useEffect, useMemo } from "react";
import { Plus, PieChart, Trash2, Edit2, CheckCircle2 } from "lucide-react";
import { Area, Task } from "@/src/types";
import { subscribeToAreas, createArea, updateArea, deleteArea, subscribeToTasks } from "@/src/lib/api";
import { Button } from "../ui/button";

/** Same swatches as the labels picker, so the two pickers stay consistent. */
const PRESET_COLORS = [
  "#ef4444", "#f97316", "#f59e0b", "#84cc16", "#22c55e",
  "#06b6d4", "#3b82f6", "#6366f1", "#8b5cf6", "#d946ef",
  "#f43f5e", "#64748b"
];

/**
 * Areas are the slices of the responsibility wheel. Managed here rather than in
 * the wheel itself: the wheel is for classifying work, not for editing the axes
 * while you do it.
 */
export const AreasView = () => {
  const [areas, setAreas] = useState<Area[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(PRESET_COLORS[6]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("");

  useEffect(() => {
    const unsubAreas = subscribeToAreas(setAreas);
    const unsubTasks = subscribeToTasks(null, setTasks);
    return () => { unsubAreas(); unsubTasks(); };
  }, []);

  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of tasks) if (task.areaId) counts.set(task.areaId, (counts.get(task.areaId) ?? 0) + 1);
    return counts;
  }, [tasks]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await createArea({ name: newName.trim(), color: newColor });
    setNewName("");
    setNewColor(PRESET_COLORS[6]);
    setIsAdding(false);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editName.trim()) return;
    await updateArea(editingId, { name: editName.trim(), color: editColor });
    setEditingId(null);
  };

  const startEdit = (area: Area) => {
    setEditingId(area.id);
    setEditName(area.name);
    setEditColor(area.color);
  };

  const handleDelete = async (area: Area) => {
    const n = usage.get(area.id) ?? 0;
    // Deleting an area never deletes work — the server just clears areaId, and
    // the tasks reappear in the wheel's tray. Say so, so it is not a surprise.
    const msg = n === 0
      ? `Eliminar a área "${area.name}"?`
      : `Eliminar a área "${area.name}"? As ${n} tarefas que a usam voltam a ficar por classificar; nenhuma é apagada.`;
    if (!window.confirm(msg)) return;
    await deleteArea(area.id);
  };

  const colorPicker = (value: string, onPick: (c: string) => void) => (
    <div className="flex items-center gap-2 flex-wrap">
      {PRESET_COLORS.map(color => (
        <button
          key={color}
          type="button"
          onClick={() => onPick(color)}
          className="w-6 h-6 rounded-full flex items-center justify-center transition-transform hover:scale-110"
          style={{ backgroundColor: color }}
          aria-label={`Cor ${color}`}
        >
          {value === color && <CheckCircle2 size={12} className="text-white" />}
        </button>
      ))}
    </div>
  );

  return (
    <div className="max-w-3xl mx-auto py-6 md:py-10 px-4 md:px-6 lg:px-8">
      <p className="mb-6 text-sm text-slate-500 dark:text-slate-400">
        As áreas são as fatias da roda de responsabilidade. A ordem por que aparecem aqui é a
        ordem por que são desenhadas na roda.
      </p>

      <div className="flex items-center justify-end mb-6">
        <Button onClick={() => setIsAdding(true)} size="sm" className="gap-2">
          <Plus size={16} />
          Nova Área
        </Button>
      </div>

      {isAdding && (
        <form onSubmit={handleCreate} className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mb-6 flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <PieChart size={20} className="text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              autoFocus
              className="flex-1 text-sm bg-transparent border-none outline-none focus:ring-0 px-0 font-medium placeholder:font-normal placeholder:text-slate-400 text-slate-900 dark:text-slate-50 dark:placeholder:text-slate-500"
              placeholder="Nome da área..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <div>
            <div className="ui-eyebrow mb-2">Cor</div>
            {colorPicker(newColor, setNewColor)}
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setIsAdding(false)} size="sm">Cancelar</Button>
            <Button type="submit" disabled={!newName.trim()} size="sm">Criar Área</Button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {areas.map(area => (
          <div key={area.id} className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between group">
            {editingId === area.id ? (
              <form onSubmit={handleUpdate} className="flex-1 flex flex-col gap-4">
                <div className="flex items-center gap-4">
                  <PieChart size={20} className="text-slate-400 dark:text-slate-500" />
                  <input
                    type="text"
                    autoFocus
                    className="flex-1 text-sm bg-transparent border-none outline-none focus:ring-0 px-0 font-medium text-slate-900 dark:text-slate-50"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                </div>
                <div>{colorPicker(editColor, setEditColor)}</div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <Button type="button" variant="ghost" onClick={() => setEditingId(null)} size="sm">Cancelar</Button>
                  <Button type="submit" disabled={!editName.trim()} size="sm">Guardar</Button>
                </div>
              </form>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <div className="w-4 h-4 rounded-full" style={{ backgroundColor: area.color }} />
                  <span className="font-medium text-slate-700 dark:text-slate-300 text-sm">{area.name}</span>
                  <span className="text-xs text-slate-400 dark:text-slate-500">
                    {usage.get(area.id) ?? 0} {(usage.get(area.id) ?? 0) === 1 ? "tarefa" : "tarefas"}
                  </span>
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300" onClick={() => startEdit(area)}>
                    <Edit2 size={14} />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-red-600 dark:text-slate-500 dark:hover:text-red-400" onClick={() => handleDelete(area)}>
                    <Trash2 size={14} />
                  </Button>
                </div>
              </>
            )}
          </div>
        ))}
        {areas.length === 0 && !isAdding && (
          <div className="text-center py-16 border border-dashed border-slate-200 rounded-xl bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/40">
            <PieChart size={32} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Ainda não criou nenhuma área.</p>
          </div>
        )}
      </div>
    </div>
  );
};
