import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { pt } from "date-fns/locale";
import { Search, CornerDownLeft, Calendar as CalendarIcon, Hash, Columns } from "lucide-react";
import { Task, List } from "@/src/types";
import { subscribeToTasks, subscribeToLists } from "@/src/lib/api";
import { Dialog, DialogContent, DialogTitle } from "@/src/components/ui/dialog";
import { cn } from "@/src/lib/utils";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay } from "@/src/lib/task-crypto";
import { ExecutoBadge } from "@/src/components/ExecutoBadge";
import { SPOTLIGHT_PARAM } from "@/src/lib/use-task-spotlight";

interface SearchPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const MAX_RESULTS = 8;

// "Ação" should match a typed "acao": accents are easy to skip on a phone.
const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export const SearchPalette: React.FC<SearchPaletteProps> = ({ open, onOpenChange }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const { getKey } = useEncryption();

  // Only poll while the palette is open — this fetches every task, and the
  // server is a Raspberry Pi.
  useEffect(() => {
    if (!open) return;
    const unsubTasks = subscribeToTasks(null, setTasks);
    const unsubLists = subscribeToLists(setLists);
    return () => { unsubTasks(); unsubLists(); };
  }, [open]);

  // Locked-encrypted tasks get a "🔒 Tarefa cifrada" placeholder here (see
  // decryptTasksForDisplay), so they never match a query by their real title
  // and never render raw ciphertext if they did.
  const [displayTasks, setDisplayTasks] = useState<Task[]>([]);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(tasks, lists, getKey).then((result) => {
      if (!cancelled) setDisplayTasks(result);
    });
    return () => { cancelled = true; };
  }, [tasks, lists, getKey]);

  useEffect(() => {
    if (open) { setQuery(""); setActiveIndex(0); }
  }, [open]);

  const results = useMemo(() => {
    const q = fold(query.trim());
    const pool = q
      ? displayTasks.filter(t => fold(t.title).includes(q) || fold(t.description || "").includes(q))
      : [...displayTasks].sort((a, b) => b.updatedAt - a.updatedAt);
    // Pending first: a search is nearly always for something still to do.
    return [...pool]
      .sort((a, b) => Number(a.status === "done") - Number(b.status === "done"))
      .slice(0, MAX_RESULTS);
  }, [query, displayTasks]);

  useEffect(() => { setActiveIndex(0); }, [query]);

  const openTask = (task: Task) => {
    onOpenChange(false);
    // Os espaços da aplicação pelo endereço próprio, para a barra lateral
    // marcar o sítio certo; `?tarefa=` é o que faz a vista ir ter com ela.
    const slug = lists.find(l => l.id === task.listId)?.slug;
    const routed = slug === "principal" || slug === "backlog";
    const path = task.listId === "inbox" ? "/inbox" : routed ? `/${slug}` : `/list/${task.listId}`;
    navigate(`${path}?${SPOTLIGHT_PARAM}=${encodeURIComponent(task.id)}`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex(i => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex(i => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const task = results[activeIndex];
      if (task) openTask(task);
    }
  };

  // Keep the highlighted row in view when arrowing past the fold.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px] p-0 gap-0 overflow-hidden top-[15%] translate-y-0 [&>button]:hidden">
        <DialogTitle className="sr-only">Pesquisar tarefas</DialogTitle>

        <div className="flex items-center gap-3 px-4 border-b border-slate-100 dark:border-slate-800">
          <Search size={16} className="text-slate-400 dark:text-slate-500 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Pesquisar tarefas..."
            aria-label="Pesquisar tarefas"
            className="flex-1 min-w-0 h-12 bg-transparent outline-none text-sm text-slate-900 placeholder-slate-400 dark:text-slate-50 dark:placeholder-slate-500"
          />
        </div>

        <div ref={listRef} className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="text-center py-10 text-sm text-slate-500 dark:text-slate-400">
              {query.trim() ? "Nenhuma tarefa encontrada." : "Ainda não há tarefas."}
            </div>
          ) : (
            results.map((task, index) => {
              const list = lists.find(l => l.id === task.listId);
              return (
                <button
                  key={task.id}
                  type="button"
                  data-active={index === activeIndex}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => openTask(task)}
                  className={cn(
                    "w-full text-left px-3 py-2.5 rounded-lg flex items-center gap-3 transition-colors",
                    index === activeIndex ? "bg-slate-100 dark:bg-slate-800" : "hover:bg-slate-50 dark:hover:bg-slate-800/60",
                  )}
                >
                  <div className={cn(
                    "w-4 h-4 rounded-full border-2 shrink-0",
                    task.status === "done" ? "bg-slate-300 border-transparent dark:bg-slate-600" : "border-slate-300 dark:border-slate-600",
                  )} />
                  <div className="flex-1 min-w-0">
                    <div className={cn(
                      "text-sm font-medium truncate text-slate-900 dark:text-slate-50",
                      task.status === "done" && "line-through text-slate-400 dark:text-slate-500",
                    )}>
                      <ExecutoBadge task={task} />
                      {task.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-2 mt-0.5">
                      <span className="flex items-center gap-1">
                        {list?.viewType === "kanban" ? <Columns size={11} /> : <Hash size={11} />}
                        {list?.name || "Entrada"}
                      </span>
                      {task.dueDate && (
                        <span className="flex items-center gap-1">
                          <CalendarIcon size={11} /> {format(task.dueDate, "dd MMM", { locale: pt })}
                        </span>
                      )}
                    </div>
                  </div>
                  {index === activeIndex && (
                    <CornerDownLeft size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="ui-eyebrow flex items-center gap-4 px-4 py-2.5 border-t border-slate-100 dark:border-slate-800">
          <span>↑↓ navegar</span>
          <span>↵ abrir</span>
          <span>esc fechar</span>
        </div>
      </DialogContent>
    </Dialog>
  );
};
