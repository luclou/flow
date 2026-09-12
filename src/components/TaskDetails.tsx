import React, { useState, useEffect, useRef } from "react";
import { AlignLeft, UserPlus, CheckCircle2, Flag, Hash, Columns, LayoutGrid, CalendarIcon, Inbox, Link2, Copy, Check, PieChart, Target } from "lucide-react";
import { Task, Contact, List, Section, Label, Area, RESPONSIBILITY_RINGS } from "@/src/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/src/components/ui/dropdown-menu";
import { DatePicker } from "@/src/components/ui/date-picker";
import { dueState, formatDue } from "@/src/lib/dates";
import { classifyDue } from "@/src/lib/planning";
import { usePlanning } from "@/src/lib/planning-provider";
import { SubtaskList } from "@/src/components/SubtaskList";
import { cn, copyToClipboard } from "@/src/lib/utils";

interface TaskDetailsProps {
  task: Task;
  contacts: Contact[];
  lists: List[];
  sections: Section[];
  labels: Label[];
  /** Wheel areas. Omitted where the caller has no reason to load them; the
   *  area and responsibility fields are then hidden rather than shown empty. */
  areas?: Area[];
  /** This task's subtasks, already decrypted. Omitted where the caller has not
   *  loaded them; the block is then hidden rather than shown empty. */
  subtasks?: Task[];
  /** Replaces this task's subtasks locally, for optimistic edits. */
  onSubtasksChange?: (subtasks: Task[]) => void;
  /** Encrypts a patch when the task sits in a cifrado space. */
  onEncrypt?: (patch: Partial<Task>) => Promise<Partial<Task>>;
  /** Persists a change. Callers may apply it optimistically first. */
  onPatch: (patch: Partial<Task>) => void | Promise<unknown>;
}

/**
 * Description + attributes for a single task. Rendered both by TaskModal (kanban
 * cards) and inline by ListView's expanded row, which previously kept two
 * near-identical copies that had drifted apart in type sizes, icon sizes and
 * spacing.
 */
/**
 * The inbox is a magic listId, not a row in `lists`, so a task sitting there
 * used to find no match and render as "Desconhecido". It is a real place to the
 * person using it, so it gets a real entry here.
 */
const INBOX_SPACE = { id: "inbox", name: "Entrada", viewType: "list" as const };

export const TaskDetails: React.FC<TaskDetailsProps> = ({ task, contacts, lists, sections, labels, areas, subtasks, onSubtasksChange, onEncrypt, onPatch }) => {
  const currentArea = areas?.find((a) => a.id === task.areaId);
  const [description, setDescription] = useState(task.description || "");
  const { mode } = usePlanning();
  const [reference, setReference] = useState(task.reference || "");
  const [copied, setCopied] = useState(false);
  const isEditingDescription = useRef(false);
  const isEditingReference = useRef(false);

  const assignee = contacts?.find((c) => c.id === task.assigneeId);
  const requester = contacts?.find((c) => c.id === task.requesterId);
  const spaces = [INBOX_SPACE, ...(lists ?? []).filter((l) => l.id !== "inbox")];
  const list = spaces.find((l) => l.id === task.listId);
  const section = sections?.find((s) => s.id === task.sectionId);

  // Show a different task's description when the panel is reused.
  useEffect(() => {
    setDescription(task.description || "");
    setReference(task.reference || "");
    setCopied(false);
  }, [task.id]);

  // Tasks are re-fetched every 5s. Adopting the server's value while the user is
  // mid-sentence used to wipe what they had just typed, so only sync when the
  // field is not being edited.
  useEffect(() => {
    if (!isEditingDescription.current) setDescription(task.description || "");
  }, [task.description]);

  useEffect(() => {
    if (!isEditingReference.current) setReference(task.reference || "");
  }, [task.reference]);

  const saveReference = () => {
    isEditingReference.current = false;
    const next = reference.trim();
    if (next !== (task.reference || "")) onPatch({ reference: next });
  };

  const copyReference = async () => {
    const value = reference.trim();
    if (!value) return;
    // Shared helper: navigator.clipboard is undefined over plain http, which is
    // how the app is reached on the LAN.
    if (!(await copyToClipboard(value))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const saveDescription = () => {
    isEditingDescription.current = false;
    const next = description.trim();
    if (next !== (task.description || "")) onPatch({ description: next });
  };

  const priorities = [
    { value: 1, name: "Urgente", className: "text-red-500 fill-red-500" },
    { value: 2, name: "Alta", className: "text-orange-500 fill-orange-500" },
    { value: 3, name: "Normal", className: "text-blue-500 fill-blue-500" },
    { value: 4, name: "Baixa", className: "text-slate-400 dark:text-slate-500" },
  ];
  const priority = priorities.find((p) => p.value === task.priority) ?? priorities[3];

  return (
    <div className="flex flex-col md:flex-row gap-6 md:gap-8">
      {/* flex-col + a growing textarea: the right column has six fields and
          used to leave ~300px of nothing under the description. */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="ui-eyebrow flex items-center gap-1.5 mb-2">
          <Link2 size={12} /> Referência
        </div>
        <div className="mb-4 flex items-center gap-1.5">
          <input
            className="min-w-0 flex-1 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-slate-300 focus:bg-white dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-50 dark:placeholder:text-slate-500 dark:focus:border-slate-600 dark:focus:bg-slate-800"
            placeholder="Assunto de email ou ligação"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            onFocus={() => { isEditingReference.current = true; }}
            onBlur={saveReference}
          />
          <button
            type="button"
            onClick={copyReference}
            disabled={!reference.trim()}
            title={copied ? "Copiado" : "Copiar referência"}
            aria-label={copied ? "Copiado" : "Copiar referência"}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 disabled:hover:bg-transparent dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-50"
          >
            {copied ? <Check size={14} className="text-green-600 dark:text-green-400" /> : <Copy size={14} />}
          </button>
        </div>

        <div className="ui-eyebrow flex items-center gap-1.5 mb-2">
          <AlignLeft size={12} /> Descrição
        </div>
        <textarea
          className="w-full flex-1 min-h-[100px] bg-slate-50 border border-slate-100 rounded-xl p-3 text-sm text-slate-900 outline-none focus:bg-white focus:border-slate-300 transition-colors resize-none placeholder-slate-400 dark:bg-slate-800/60 dark:border-slate-800 dark:text-slate-50 dark:focus:bg-slate-800 dark:focus:border-slate-600 dark:placeholder-slate-500"
          placeholder="Adicione uma descrição mais detalhada..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onFocus={() => { isEditingDescription.current = true; }}
          onBlur={saveDescription}
        />

        {subtasks && onSubtasksChange && (
          <div className="mt-4">
            <SubtaskList
              parent={task}
              subtasks={subtasks}
              applyLocal={onSubtasksChange}
              onEncrypt={onEncrypt}
            />
          </div>
        )}
      </div>

      <div className="w-full md:w-56 md:shrink-0 space-y-4">
        <div>
          <div className="ui-eyebrow mb-2">Espaço</div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <div className="flex items-center gap-2 cursor-pointer p-2 -ml-2 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                <div className="w-6 h-6 rounded-md bg-slate-100 flex items-center justify-center text-slate-500 shrink-0 dark:bg-slate-800 dark:text-slate-400">
                  {task.listId === "inbox" ? <Inbox size={12} /> : <LayoutGrid size={12} />}
                </div>
                <span
                  className="text-sm font-medium text-slate-700 dark:text-slate-300 truncate min-w-0"
                  title={(list?.name ?? "") + (section ? ` > ${section.name}` : "")}
                >
                  {list?.name || "Desconhecido"}
                  {section && <span className="text-slate-400 dark:text-slate-500"> / {section.name}</span>}
                </span>
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 max-h-80 overflow-y-auto">
              {spaces.map((l) => (
                <React.Fragment key={l.id}>
                  <DropdownMenuItem onClick={() => onPatch({ listId: l.id, sectionId: null })}>
                    <div className="flex items-center gap-2 font-medium w-full">
                      {l.id === "inbox"
                        ? <Inbox size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                        : l.viewType === "kanban"
                          ? <Columns size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                          : <Hash size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />}
                      <span className={task.listId === l.id && !task.sectionId ? "text-blue-600 dark:text-blue-400 truncate" : "truncate"}>{l.name}</span>
                    </div>
                  </DropdownMenuItem>
                  {sections?.filter((s) => s.listId === l.id).map((s) => (
                    <DropdownMenuItem key={s.id} onClick={() => onPatch({ listId: l.id, sectionId: s.id })}>
                      <div className="flex items-center gap-2 pl-6 w-full">
                        <div className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 shrink-0" />
                        <span className={task.sectionId === s.id ? "text-blue-600 dark:text-blue-400 truncate" : "text-slate-600 dark:text-slate-400 truncate"}>{s.name}</span>
                      </div>
                    </DropdownMenuItem>
                  ))}
                </React.Fragment>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <PersonField
          label="Responsável"
          person={assignee}
          contacts={contacts}
          onSelect={(id) => onPatch({ assigneeId: id })}
        />
        <PersonField
          label="Requisitante"
          person={requester}
          contacts={contacts}
          onSelect={(id) => onPatch({ requesterId: id })}
        />

        {/* Area and ring travel together on purpose: the wheel only shows a task
            once it has both, so offering one without the other would let you set
            an area and see nothing change. */}
        {areas && areas.length > 0 && (
          <>
            <div>
              <div className="ui-eyebrow mb-2">Área</div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <div className="flex items-center gap-2 cursor-pointer p-2 -ml-2 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm font-medium text-slate-700 dark:text-slate-300">
                    {currentArea ? (
                      <>
                        <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: currentArea.color }} />
                        {currentArea.name}
                      </>
                    ) : (
                      <><PieChart size={14} className="text-slate-400 dark:text-slate-500" /> Sem área</>
                    )}
                  </div>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => onPatch({ areaId: null, responsibility: null })}>
                    <div className="flex items-center justify-between w-full">
                      <span className="text-slate-500 dark:text-slate-400">Sem área</span>
                      {!task.areaId && <CheckCircle2 size={14} className="text-blue-500" />}
                    </div>
                  </DropdownMenuItem>
                  {areas.map((a) => (
                    <DropdownMenuItem key={a.id} onClick={() => onPatch({ areaId: a.id })}>
                      <div className="flex items-center justify-between w-full gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: a.color }} />
                          <span className="truncate">{a.name}</span>
                        </div>
                        {task.areaId === a.id && <CheckCircle2 size={14} className="text-blue-500 shrink-0" />}
                      </div>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div>
              <div className="ui-eyebrow mb-2">Responsabilidade</div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <div className="flex items-center gap-2 cursor-pointer p-2 -ml-2 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm font-medium text-slate-700 dark:text-slate-300">
                    <Target size={14} className="text-slate-400 dark:text-slate-500" />
                    {task.responsibility != null ? RESPONSIBILITY_RINGS[task.responsibility].name : "Por definir"}
                  </div>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => onPatch({ responsibility: null })}>
                    <div className="flex items-center justify-between w-full">
                      <span className="text-slate-500 dark:text-slate-400">Por definir</span>
                      {task.responsibility == null && <CheckCircle2 size={14} className="text-blue-500" />}
                    </div>
                  </DropdownMenuItem>
                  {RESPONSIBILITY_RINGS.map((r) => (
                    <DropdownMenuItem key={r.value} onClick={() => onPatch({ responsibility: r.value })}>
                      <div className="flex items-center justify-between w-full">
                        <span>{r.name}</span>
                        {task.responsibility === r.value && <CheckCircle2 size={14} className="text-blue-500" />}
                      </div>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </>
        )}

        <div>
          <div className="ui-eyebrow mb-2">Prioridade</div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <div className="flex items-center gap-2 cursor-pointer p-2 -ml-2 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm font-medium text-slate-700 dark:text-slate-300">
                <Flag size={14} className={priority.className} /> {priority.name}
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {priorities.map((p) => (
                <DropdownMenuItem key={p.value} onClick={() => onPatch({ priority: p.value })}>
                  <div className="flex items-center justify-between w-full">
                    <div className="flex items-center gap-2"><Flag size={14} className={p.className} /> {p.name}</div>
                    {task.priority === p.value && <CheckCircle2 size={14} className="text-blue-500" />}
                  </div>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div>
          <div className="ui-eyebrow mb-2">Data</div>
          {/* A data nunca é gravada sozinha: leva com ela a classificação do modo
              activo neste instante — ver src/lib/planning.ts. */}
          <DatePicker value={task.dueDate} onChange={(dueDate) => onPatch(classifyDue(dueDate, mode))}>
            <button
              type="button"
              className="flex items-center gap-2 p-2 -ml-2 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-left"
            >
              <CalendarIcon
                size={14}
                className={cn(
                  "text-slate-400 dark:text-slate-500",
                  task.dueDate && dueState(task.dueDate, task.status) === "overdue" && "text-red-500 dark:text-red-400",
                )}
              />
              <span className={cn(
                "text-sm font-medium",
                !task.dueDate && "text-slate-500 dark:text-slate-400",
                task.dueDate && dueState(task.dueDate, task.status) === "overdue"
                  ? "text-red-600 dark:text-red-400"
                  : task.dueDate && "text-slate-700 dark:text-slate-300",
              )}>
                {task.dueDate ? formatDue(task.dueDate, "dd MMM yyyy") : "Adicionar data"}
              </span>
            </button>
          </DatePicker>
        </div>

        <div>
          <div className="ui-eyebrow mb-2">Etiquetas</div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <div className="flex flex-wrap gap-1.5 cursor-pointer p-1 -ml-1 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[32px] items-center">
                {task.labels && task.labels.length > 0 ? (
                  task.labels.map((labelId) => {
                    const label = labels?.find((l) => l.id === labelId);
                    if (!label) return null;
                    return (
                      <span
                        key={label.id}
                        className="ui-chip flex items-center gap-1.5 shrink-0"
                        style={{ backgroundColor: `${label.color}20`, color: label.color }}
                      >
                        <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: label.color }} />
                        {label.name}
                      </span>
                    );
                  })
                ) : (
                  <span className="ui-chip border border-dashed border-slate-200 text-slate-400 dark:border-slate-700 dark:text-slate-500">Adicionar</span>
                )}
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              {labels?.length === 0 ? (
                <div className="text-center py-4 text-xs text-slate-500 dark:text-slate-400">Sem etiquetas criadas</div>
              ) : (
                labels?.map((label) => {
                  const isSelected = task.labels?.includes(label.id);
                  return (
                    <DropdownMenuItem
                      key={label.id}
                      onClick={(e) => {
                        e.preventDefault();
                        onPatch({
                          labels: isSelected
                            ? task.labels.filter((id) => id !== label.id)
                            : [...(task.labels || []), label.id],
                        });
                      }}
                    >
                      <div className="flex items-center justify-between w-full">
                        <div className="flex items-center gap-2">
                          <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: label.color }} />
                          <span className="text-sm">{label.name}</span>
                        </div>
                        {isSelected && <CheckCircle2 size={14} className="text-blue-500" />}
                      </div>
                    </DropdownMenuItem>
                  );
                })
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
};

const PersonField = ({
  label,
  person,
  contacts,
  onSelect,
}: {
  label: string;
  person?: Contact;
  contacts: Contact[];
  onSelect: (id: string | null) => void;
}) => (
  <div>
    <div className="ui-eyebrow mb-2">{label}</div>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <div className="flex items-center gap-2 cursor-pointer p-2 -ml-2 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
          {person ? (
            <>
              <div className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-500/20 flex items-center justify-center text-2xs font-bold text-blue-700 dark:text-blue-400">
                {person.name.charAt(0).toUpperCase()}
              </div>
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300 truncate">{person.name}</span>
            </>
          ) : (
            <>
              <div className="w-6 h-6 rounded-full border border-dashed border-slate-300 flex items-center justify-center bg-slate-50 text-slate-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-500">
                <UserPlus size={12} />
              </div>
              <span className="text-sm text-slate-500 dark:text-slate-400 font-medium">Atribuir</span>
            </>
          )}
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={() => onSelect(null)}>
          <span className="text-slate-500 dark:text-slate-400 italic">Não atribuído</span>
        </DropdownMenuItem>
        {contacts?.map((c) => (
          <DropdownMenuItem key={c.id} onClick={() => onSelect(c.id)}>
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-full bg-blue-100 dark:bg-blue-500/20 flex items-center justify-center text-2xs font-bold text-blue-700 dark:text-blue-400">
                {c.name.charAt(0).toUpperCase()}
              </div>
              <span>{c.name}</span>
            </div>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
);
