import React, { useState, useEffect, useMemo, useRef } from "react";
import { Task, Contact, List, Section, Label, Area, Goal } from "@/src/types";
import { updateTask, deleteTask, taskLink, subscribeToLists, subscribeToAllSections, subscribeToLabels, subscribeToAreas, subscribeToGoals, subscribeToSubtasks } from "@/src/lib/api";
import { Dialog, DialogContent, DialogTitle } from "@/src/components/ui/dialog";
import { TaskDetails } from "@/src/components/TaskDetails";
import { Button } from "@/src/components/ui/button";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay, encryptTaskFields } from "@/src/lib/task-crypto";
import { TaskCheckbox } from "@/src/components/TaskCheckbox";
import { stepsOf } from "@/src/lib/task-steps";
import { cn } from "@/src/lib/utils";
import { Check, ChevronDown, ChevronUp, Focus, Link2, Trash2 } from "lucide-react";
import { copyToClipboard } from "@/src/lib/utils";
import { openFocus } from "@/src/components/FocusMode";

interface TaskModalProps {
  task: Task;
  contacts: Contact[];
  isOpen: boolean;
  onClose: () => void;
  /** A tarefa anterior e a seguinte da mesma coluna. Ausentes onde não há uma
   *  ordem que faça sentido percorrer. */
  onPrev?: () => void;
  onNext?: () => void;
}

export const TaskModal: React.FC<TaskModalProps> = ({ task, contacts, isOpen, onClose, onPrev, onNext }) => {
  const [title, setTitle] = useState(task.title);
  const [lists, setLists] = useState<List[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [allLabels, setAllLabels] = useState<Label[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [subtasks, setSubtasks] = useState<Task[]>([]);
  // As subtarefas chegam como estão guardadas — num espaço cifrado, cifradas.
  // Eram passadas assim ao ecrã, e o detalhe mostrava "enc1:…" em vez dos
  // passos. Decifram-se aqui, como no modo foco.
  const [rawSubtasks, setRawSubtasks] = useState<Task[] | null>(null);
  const isEditingTitle = useRef(false);
  const { getKey } = useEncryption();

  useEffect(() => {
    if (!rawSubtasks) return;
    let cancelled = false;
    decryptTasksForDisplay(rawSubtasks, lists, getKey).then((r) => { if (!cancelled) setSubtasks(r); });
    return () => { cancelled = true; };
  }, [rawSubtasks, lists, getKey]);

  /**
   * O que já se mudou nesta abertura do modal, por cima do que a vista passa.
   *
   * Mudar de espaço de trabalho tira a tarefa da colecção da vista, e o
   * `useOpenTask` passa a servir a última versão que viu — que é de ANTES da
   * mudança. Sem esta camada, escolher outro espaço mostrava o espaço antigo de
   * volta, como se o clique não tivesse pegado.
   *
   * Guardado em texto simples: a cifra é só o que vai para o servidor, a mesma
   * fronteira do ListView e do BoardView.
   */
  const [pending, setPending] = useState<Partial<Task>>({});
  const shown = useMemo(() => ({ ...task, ...pending }), [task, pending]);

  // Outra tarefa, outra folha limpa.
  useEffect(() => { setPending({}); }, [task.id]);

  const patch = async (p: Partial<Task>) => {
    setPending((prev) => ({ ...prev, ...p }));
    // A chave é a do espaço onde a tarefa está AGORA. Com `task.listId` — que
    // fica preso no espaço antigo depois de uma mudança — a edição seguinte era
    // cifrada com a chave do sítio de onde a tarefa saiu.
    const key = getKey(shown.listId);
    return updateTask(task.id, key ? await encryptTaskFields(p, key) : p);
  };

  useEffect(() => {
    if (!isOpen) return;
    const unsubLists = subscribeToLists(setLists);
    const unsubSections = subscribeToAllSections(setSections);
    const unsubLabels = subscribeToLabels(setAllLabels);
    const unsubAreas = subscribeToAreas(setAreas);
    // Só os que ainda não fecharam: propor um objetivo já conseguido para uma
    // tarefa nova não faz sentido nenhum.
    const unsubGoals = subscribeToGoals((all) => setGoals(all.filter((g) => g.status === "aberto" || g.status === "espera")));
    // Scoped to the task's current space, and only while the modal is open.
    const unsubSubtasks = subscribeToSubtasks(shown.listId, (all) =>
      setRawSubtasks(all.filter((s) => s.parentId === task.id)));
    return () => {
      unsubSubtasks();
      unsubLists();
      unsubSections();
      unsubLabels();
      unsubAreas();
      unsubGoals();
    };
    // `task.id` e o espaço têm de estar aqui: sem eles a subscrição das
    // subtarefas ficava presa à tarefa e ao espaço do primeiro render.
  }, [isOpen, task.id, shown.listId]);

  // Same reasoning as the description field in TaskDetails: the 5s poll must not
  // overwrite a title the user is still typing.
  useEffect(() => {
    if (isOpen && !isEditingTitle.current) setTitle(shown.title);
  }, [isOpen, shown.title]);

  const handleSaveTitle = async () => {
    isEditingTitle.current = false;
    const next = title.trim();
    if (next && next !== shown.title) {
      await patch({ title: next });
    } else if (!next) {
      setTitle(shown.title);
    }
  };

  const toggleStatus = async () => {
    const status = shown.status === "done" ? "pending" : "done";
    setPending((prev) => ({ ...prev, status }));
    await updateTask(task.id, { status });
  };

  const handleDelete = async () => {
    await deleteTask(task.id);
    onClose();
  };

  // `copyToClipboard` e não `navigator.clipboard`: na LAN a app corre em http
  // simples, onde a API moderna não existe.
  const [linkCopied, setLinkCopied] = useState(false);
  const handleCopyLink = async () => {
    if (!(await copyToClipboard(taskLink(task.id)))) return;
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 1600);
  };

  // O título quebra em várias linhas em vez de cortar: um <textarea> que cresce
  // com o texto. `height: auto` antes de medir é o que o deixa também encolher.
  // Em estado e não numa ref: o Dialog só monta o conteúdo no portal um render
  // depois, e com uma ref o efeito corria antes de o campo existir e não
  // voltava a correr.
  const [titleEl, setTitleEl] = useState<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const el = titleEl;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    // Medido também quando a largura muda: ao abrir, o diálogo ainda não tem a
    // largura final, e um título comprido ficava numa linha só, cortado.
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [title, titleEl]);

  // ↑ e ↓ passam à tarefa anterior e à seguinte da mesma coluna, para rever
  // uma coluna inteira sem fechar e abrir. Fora dos campos de texto e com
  // nenhum menu aberto — aí as setas são do campo ou do menu.
  useEffect(() => {
    if (!isOpen || (!onPrev && !onNext)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      const el = e.target as HTMLElement | null;
      if (el?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName ?? "")) return;
      if (document.querySelector('[role="menu"]')) return;
      const go = e.key === "ArrowUp" ? onPrev : onNext;
      if (!go) return;
      e.preventDefault();
      go();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onPrev, onNext]);

  const space = shown.listId === "inbox" ? "Entrada" : lists.find((l) => l.id === shown.listId)?.name;
  const section = sections.find((s) => s.id === shown.sectionId)?.name;
  const navButton =
    "flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-50";

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      {/* Duas colunas de ponta a ponta, como no Todoist: o conteúdo à
          esquerda, as propriedades num painel de fundo próprio à direita. 840px,
          a largura do Todoist: mais do que isso afastava o conteúdo das propriedades. */}
      <DialogContent className="sm:max-w-[840px] gap-0 p-0 overflow-hidden border-0 shadow-2xl rounded-2xl">
        {/* `min-w-0` porque o DialogContent é um grid, e o mínimo automático de
            um item de grid é o seu min-content, não zero. Sem isto, este div
            crescia para lá do diálogo e o overflow-hidden cortava-lhe a direita
            — era o que decapitava o "Eliminar tarefa". */}
        <div className="min-w-0 bg-white dark:bg-slate-900">
          {/* Onde a tarefa vive, e as setas para a anterior e a seguinte. O
              `pr-12` deixa o canto para o X do próprio diálogo. */}
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-2.5 pr-12 dark:border-slate-800">
            <span className="min-w-0 flex-1 truncate text-xs text-slate-500 dark:text-slate-400">
              {space}
              {section && <span className="text-slate-400 dark:text-slate-500"> / {section}</span>}
            </span>
            {shown.status !== "done" && (
              <button
                type="button"
                onClick={() => { onClose(); openFocus(shown); }}
                className="mr-1 flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
              >
                <Focus size={14} /> Uma coisa só
              </button>
            )}
            {(onPrev || onNext) && (
              <>
                <button type="button" onClick={onPrev} disabled={!onPrev} aria-label="Tarefa anterior" title="Tarefa anterior (↑)" className={navButton}>
                  <ChevronUp size={16} />
                </button>
                <button type="button" onClick={onNext} disabled={!onNext} aria-label="Tarefa seguinte" title="Tarefa seguinte (↓)" className={navButton}>
                  <ChevronDown size={16} />
                </button>
              </>
            )}
          </div>

          <TaskDetails
            task={shown}
            contacts={contacts}
            lists={lists}
            sections={sections}
            labels={allLabels}
            areas={areas}
            goals={goals}
            subtasks={subtasks}
            onSubtasksChange={setSubtasks}
            onEncrypt={async (p) => {
              const key = getKey(shown.listId);
              return key ? encryptTaskFields(p, key) : p;
            }}
            onPatch={patch}
            onMoved={onClose}
            className="md:gap-0"
            mainClassName="px-6 pb-6 pt-5 md:max-h-[78dvh] md:overflow-y-auto"
            sideClassName="bg-slate-50 px-4 py-3 md:w-72 md:max-h-[78dvh] md:overflow-y-auto md:border-l md:border-slate-100 md:pl-4 dark:bg-slate-950/40 dark:md:border-slate-800"
            mainHeader={
              <div className="mb-4 flex items-start gap-3">
                <TaskCheckbox
                  status={shown.status}
                  priority={shown.priority}
                  onToggle={toggleStatus}
                  steps={stepsOf(shown, subtasks)}
                  className="mt-[5px]"
                />
                {/* Radix needs a title for the dialog's accessible name; an
                    editable field has no text content, so it cannot serve as
                    one itself. */}
                <DialogTitle className="sr-only">Editar tarefa</DialogTitle>
                <textarea
                  ref={setTitleEl}
                  rows={1}
                  aria-label="Nome da tarefa"
                  className={cn(
                    "min-w-0 flex-1 resize-none overflow-hidden border-none bg-transparent p-0 text-xl font-semibold leading-snug tracking-tight outline-none placeholder-slate-300 dark:placeholder-slate-600",
                    shown.status === "done" ? "line-through text-slate-400 dark:text-slate-500" : "text-slate-900 dark:text-slate-50",
                  )}
                  value={title}
                  onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
                  onFocus={() => { isEditingTitle.current = true; }}
                  onBlur={handleSaveTitle}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
                    if (e.key === "Escape") {
                      setTitle(task.title);
                      isEditingTitle.current = false;
                    }
                  }}
                  placeholder="Nome da tarefa"
                />
              </div>
            }
            sideFooter={
              <div className="flex flex-col items-start pt-3">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleCopyLink}
                  className="-mx-2 h-8 px-2 text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  {linkCopied
                    ? <><Check size={14} className="mr-1.5" /> Link copiado</>
                    : <><Link2 size={14} className="mr-1.5" /> Copiar link</>}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleDelete}
                  className="-mx-2 h-8 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-500 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                >
                  <Trash2 size={14} className="mr-1.5" /> Eliminar tarefa
                </Button>
              </div>
            }
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};
