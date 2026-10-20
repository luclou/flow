import React, { useState, useEffect, useRef } from "react";
import { MoveIntoField } from "@/src/components/MoveIntoField";
import { useEncryption } from "@/src/lib/encryption-provider";
import { moveTaskToSpace } from "@/src/lib/move-space";
import { CheckCircle2, ExternalLink, Flag, Hash, Columns, LayoutGrid, CalendarIcon, CalendarClock, Inbox, Link2, Copy, Check, Target, Plus } from "lucide-react";
import { Task, TaskKind, Contact, List, Section, Label, Area, Goal, RESPONSIBILITY_RINGS } from "@/src/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/src/components/ui/dropdown-menu";
import { DatePicker } from "@/src/components/ui/date-picker";
import { deadlineToneClass, describeDeadline, dueState, formatDue } from "@/src/lib/dates";
import { startOfDay } from "date-fns";
import { classifyDue } from "@/src/lib/planning";
import { SubtaskList } from "@/src/components/SubtaskList";
import { TaskComments } from "@/src/components/TaskComments";
import { TaskLinks } from "@/src/components/TaskLinks";
import { cn, copyToClipboard, parseReference } from "@/src/lib/utils";
import { linksIn } from "@/src/components/LinkedText";

interface TaskDetailsProps {
  task: Task;
  contacts: Contact[];
  lists: List[];
  sections: Section[];
  labels: Label[];
  /** Wheel areas. Omitted where the caller has no reason to load them; the
   *  area and responsibility fields are then hidden rather than shown empty. */
  areas?: Area[];
  /** Os objetivos por fechar, para a tarefa poder pertencer a um. Omitido onde
   *  o chamador não os carrega; o campo fica escondido em vez de vazio. */
  goals?: Goal[];
  /** This task's subtasks, already decrypted. Omitted where the caller has not
   *  loaded them; the block is then hidden rather than shown empty. */
  subtasks?: Task[];
  /** Replaces this task's subtasks locally, for optimistic edits. */
  onSubtasksChange?: (subtasks: Task[]) => void;
  /** Encrypts a patch when the task sits in a cifrado space. */
  onEncrypt?: (patch: Partial<Task>) => Promise<Partial<Task>>;
  /** Persists a change. Callers may apply it optimistically first. */
  onPatch: (patch: Partial<Task>) => void | Promise<unknown>;
  /** Para o modal pôr cada coluna de ponta a ponta, com o painel das
   *  propriedades de fundo próprio; o painel inline da lista usa os valores
   *  por omissão. */
  className?: string;
  mainClassName?: string;
  sideClassName?: string;
  /** No topo da coluna principal: o título, no modal. */
  mainHeader?: React.ReactNode;
  /** No fim do painel das propriedades: o "Eliminar", no modal. */
  sideFooter?: React.ReactNode;
  /** A tarefa entrou noutra e deixou de estar onde estava: quem a mostra fecha. */
  onMoved?: () => void;
  /** A tarefa mudou de espaço (já gravado). Quem a mostra dentro de uma lista
   *  desse espaço perde-a de vista, e pode continuar a mostrá-la por outro
   *  meio — ver a lista. */
  onSpaceChanged?: (dest: { listId: string; sectionId: string | null }) => void;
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

/**
 * Uma propriedade da tarefa: rótulo à esquerda, valor à direita, numa linha só.
 *
 * É `forwardRef` porque quase todas são o gatilho de um menu ou do calendário,
 * e o `asChild` do Radix precisa de pôr aqui a sua ref e os seus handlers.
 *
 * O valor trunca em vez de quebrar. Um nome de área comprido a ocupar duas
 * linhas desalinhava a coluna toda e era o que fazia a lista parecer maior do
 * que é; o `title` guarda o texto inteiro para quem precisar dele.
 */
const PropRow = React.forwardRef<
  HTMLDivElement,
  { label: string; children: React.ReactNode } & React.HTMLAttributes<HTMLDivElement>
>(({ label, children, className, ...rest }, ref) => (
  <div
    ref={ref}
    {...rest}
    className={cn(
      "-mx-2 flex cursor-pointer items-center justify-between gap-3 rounded-md px-2 py-2.5 transition-colors",
      "hover:bg-slate-100/70 dark:hover:bg-slate-800",
      className,
    )}
  >
    <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{label}</span>
    <span className="flex min-w-0 items-center gap-1.5 text-sm text-slate-800 dark:text-slate-200">
      {children}
    </span>
  </div>
));
PropRow.displayName = "PropRow";

/**
 * Uma propriedade por preencher: só um "+", como no Todoist. O "Atribuir",
 * "Nenhum", "Sem área", "Adicionar data" diziam todos a mesma coisa por
 * palavras diferentes, e somadas eram metade do texto do painel. O rótulo à
 * esquerda já diz o que falta; o texto fica para os leitores de ecrã.
 */
const EmptyValue: React.FC<{ label: string }> = ({ label }) => (
  <>
    <Plus size={15} aria-hidden className="text-slate-400 dark:text-slate-500" />
    <span className="sr-only">{label}</span>
  </>
);

/**
 * Escolhe entre uma tarefa atómica e uma feita de passos.
 *
 * "Simples" fica indisponível enquanto houver subtarefas: mudar o tipo escondia
 * a zona onde elas se veem, e subtarefas escondidas não se apagam nem se
 * concluem — ficavam a contar para sempre. A explicação está no ecrã e não só
 * num `title`, porque no telemóvel não há hover.
 */
const KindToggle: React.FC<{
  kind: TaskKind;
  subtaskCount: number;
  onChange: (kind: TaskKind) => void;
}> = ({ kind, subtaskCount, onChange }) => {
  const options: { value: TaskKind; label: string }[] = [
    { value: "mono", label: "Simples" },
    { value: "multi", label: "Com subtarefas" },
  ];
  const locked = subtaskCount > 0;
  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="shrink-0 text-xs text-slate-400 dark:text-slate-500">Tipo</span>
        <div role="radiogroup" aria-label="Tipo de tarefa" className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
          {options.map((o) => {
            const selected = o.value === kind;
            const disabled = o.value === "mono" && locked;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-disabled={disabled}
                onClick={() => { if (!disabled && !selected) onChange(o.value); }}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  selected
                    ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-50"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200",
                  disabled && "cursor-not-allowed opacity-50 hover:text-slate-500 dark:hover:text-slate-400",
                )}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      </div>
      {locked && (
        <p className="mt-1 text-2xs text-slate-400 dark:text-slate-500">
          Tem {subtaskCount === 1 ? "1 subtarefa" : `${subtaskCount} subtarefas`}: apaga-{subtaskCount === 1 ? "a" : "as"} para a tornar simples.
        </p>
      )}
    </div>
  );
};

export const TaskDetails: React.FC<TaskDetailsProps> = ({ task, contacts, lists, sections, labels, areas, goals, subtasks, onSubtasksChange, onEncrypt, onPatch, className, mainClassName, sideClassName, mainHeader, sideFooter, onMoved, onSpaceChanged }) => {
  const currentArea = areas?.find((a) => a.id === task.areaId);
  const currentGoal = goals?.find((g) => g.id === task.goalId);
  const isMulti = task.kind === "multi";
  const [description, setDescription] = useState(task.description || "");
  const [reference, setReference] = useState(task.reference || "");
  const [copied, setCopied] = useState(false);
  const isEditingDescription = useRef(false);
  const isEditingReference = useRef(false);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  // A textarea acompanha o texto em vez de ter uma altura fixa. `height: auto`
  // antes de ler o scrollHeight é o que a deixa também encolher — sem isso ela
  // só cresceria, e apagar texto deixava o buraco para trás. O `max-h` do CSS
  // continua a valer e é onde ela passa a rolar.
  useEffect(() => {
    const el = descriptionRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [description]);

  // Calculado sobre o valor que está no campo AGORA, e não sobre o que está
  // gravado: colar um endereço faz o botão de abrir aparecer logo, sem esperar
  // pelo blur que grava.
  const parsedReference = parseReference(reference);
  const referenceLink = parsedReference && parsedReference.kind !== "text" ? parsedReference : null;
  const descriptionLinks = linksIn(description);

  const assignee = contacts?.find((c) => c.id === task.assigneeId);
  const requester = contacts?.find((c) => c.id === task.requesterId);
  const spaces = [INBOX_SPACE, ...(lists ?? []).filter((l) => l.id !== "inbox")];
  const { getKey } = useEncryption();
  // Só enquanto o prazo ainda está para vir: é aí que o aviso serve, para se
  // poder mudar o plano a tempo. Com o prazo já passado, qualquer dia planeado
  // é "depois do prazo", e o aviso só repetia — para sempre — o que a data a
  // âmbar já diz. Planear depois de um prazo vencido é a decisão consciente
  // que o primeiro passo do planeamento pede.
  const plannedAfterDeadline = task.status !== "done" && task.deadline != null && task.dueDate != null &&
    startOfDay(task.deadline).getTime() >= startOfDay(Date.now()).getTime() &&
    startOfDay(task.dueDate).getTime() > startOfDay(task.deadline).getTime();
  const isLocked = (l: { id: string; encrypted?: boolean }) => !!l.encrypted && !getKey(l.id);

  // Outro espaço não é só outro `listId`: as subtarefas e os comentários vão
  // atrás, e o texto é re-cifrado para o destino (ver move-space.ts). Só
  // depois se mexe no estado do ecrã — antes, a mudança ainda não aconteceu.
  const moveTo = async (listId: string, sectionId: string | null) => {
    const changesSpace = listId !== task.listId;
    if (changesSpace) {
      try {
        await moveTaskToSpace(task.id, task.listId, { listId, sectionId }, {
          from: getKey(task.listId),
          to: getKey(listId),
          toEncrypted: !!lists?.find((l) => l.id === listId)?.encrypted,
        });
      } catch (err) {
        console.error("Falhou a mudar a tarefa de espaço", err);
        return;
      }
    }
    onPatch({ listId, sectionId });
    if (changesSpace) onSpaceChanged?.({ listId, sectionId });
  };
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
    <div className={cn("flex min-w-0 flex-col gap-6 md:flex-row md:gap-8", className)}>
      <div className={cn("flex min-w-0 flex-1 flex-col", mainClassName)}>
        {mainHeader}
        {/* A referência à cabeça: é por ela que se chega ao sítio onde o
            trabalho está — o email, a nota do Obsidian, o processo — e isso
            consulta-se mais vezes do que se lê a descrição. Uma linha só, com
            o ícone a fazer de rótulo: parece texto, e só no hover e no foco
            mostra que se edita. */}
        <div className="flex items-center gap-1.5">
          <Link2 size={14} aria-hidden className="shrink-0 text-slate-400 dark:text-slate-500" />
          <input
            aria-label="Referência"
            className="-my-1 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm text-slate-700 outline-none transition-colors placeholder:text-slate-400 hover:bg-slate-50 focus:border-slate-200 focus:bg-white dark:text-slate-200 dark:placeholder:text-slate-500 dark:hover:bg-slate-800/60 dark:focus:border-slate-700 dark:focus:bg-slate-900"
            placeholder="Referência — assunto de email ou ligação"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            onFocus={() => { isEditingReference.current = true; }}
            onBlur={saveReference}
          />
          {/* Um botão ao lado, e não o campo transformado em ligação: aqui a
              referência tem de continuar a editar-se, e um campo que às vezes
              é caixa de texto e às vezes é link obriga a adivinhar qual dos
              dois está à frente. O botão só aparece quando há mesmo para onde
              ir, por isso a sua presença já é a resposta. */}
          {referenceLink && (
            <a
              href={referenceLink.href}
              {...(referenceLink.kind === "url" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              title={`Abrir ${referenceLink.display}`}
              aria-label={`Abrir ${referenceLink.display}`}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-blue-600 transition-colors hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-blue-500/10 dark:hover:text-blue-300"
            >
              <ExternalLink size={14} />
            </a>
          )}
          <button
            type="button"
            onClick={copyReference}
            disabled={!reference.trim()}
            title={copied ? "Copiado" : "Copiar referência"}
            aria-label={copied ? "Copiado" : "Copiar referência"}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 disabled:hover:bg-transparent dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-50"
          >
            {copied ? <Check size={14} className="text-green-600 dark:text-green-400" /> : <Copy size={14} />}
          </button>
        </div>

        {/* Sem `flex-1`: a textarea costumava esticar para igualar a altura da
            coluna da direita, e uma descrição vazia aparecia como um rectângulo
            de 411px a dizer nada. Parte de três linhas e cresce com o texto até
            320px, onde passa a rolar. Sem caixa nem fundo: lê-se como texto, e
            só no hover e no foco mostra que se edita. */}
        <textarea
          ref={descriptionRef}
          rows={2}
          aria-label="Descrição"
          className="mt-3 -mx-1.5 max-h-[320px] min-h-[40px] resize-none overflow-y-auto rounded-md border border-transparent bg-transparent px-1.5 py-1.5 text-sm leading-relaxed text-slate-700 outline-none transition-colors placeholder-slate-400 hover:bg-slate-50 focus:border-slate-200 focus:bg-white dark:text-slate-200 dark:placeholder-slate-500 dark:hover:bg-slate-800/60 dark:focus:border-slate-700 dark:focus:bg-slate-900"
          placeholder="Adicionar descrição…"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onFocus={() => { isEditingDescription.current = true; }}
          onBlur={saveDescription}
        />

        {/* As ligações que a descrição contém, por baixo dela. Dentro de um
            `<textarea>` não há como tornar um endereço clicável — uma caixa de
            edição não aceita marcação —, e trocá-la por texto formatado quando
            perde o foco obrigava a adivinhar se estava a ler ou a escrever.
            Assim a caixa continua a ser só uma caixa, e o caminho para fora
            fica ao lado dela. */}
        {descriptionLinks.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            {descriptionLinks.map((l) => (
              <a
                key={l.href}
                href={l.href}
                {...(l.kind === "url" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                title={`Abrir ${l.href}`}
                className="flex min-w-0 items-center gap-1 text-2xs text-blue-600 hover:underline underline-offset-2 dark:text-blue-400"
              >
                <ExternalLink size={10} className="shrink-0" />
                <span className="truncate">{l.display}</span>
              </a>
            ))}
          </div>
        )}

        {subtasks && onSubtasksChange && isMulti && (
          <div className="mt-5">
            <SubtaskList
              parent={task}
              subtasks={subtasks}
              applyLocal={onSubtasksChange}
              onEncrypt={onEncrypt}
            />
          </div>
        )}

        {/* Entre as subtarefas e os comentários: as subtarefas são o que falta
            fazer DENTRO desta tarefa, as ligações o que há FORA dela, e os
            comentários o que já se passou. */}
        <div className="mt-5">
          <TaskLinks task={task} lists={lists ?? []} />
        </div>

        {/* Por baixo: as subtarefas são o que falta fazer, os comentários são
            o que já se passou. A ordem no ecrã segue a do tempo. */}
        <div className="mt-5">
          <TaskComments task={task} encrypted={!!lists?.find((l) => l.id === task.listId)?.encrypted} />
        </div>
      </div>

      {/* Uma propriedade por linha, rótulo à esquerda e valor à direita — em
          pilha, rótulo por cima e valor por baixo, a coluna chegou a medir
          615px. Linhas finas a separar, como no Todoist, e fundo próprio no
          modal (ver `sideClassName`). */}
      <div className={cn("w-full divide-y divide-slate-200/70 md:w-72 md:shrink-0 md:border-l md:border-slate-100 md:pl-6 dark:divide-slate-800 dark:md:border-slate-800", sideClassName)}>
        {/* Só onde as subtarefas estão carregadas: sem elas não se sabe se a
            tarefa as tem, e escolher "Simples" a esconder algumas seria pior
            do que não oferecer a escolha. */}
        {subtasks && onSubtasksChange && (
          <KindToggle
            kind={isMulti ? "multi" : "mono"}
            subtaskCount={subtasks.length}
            onChange={(kind) => onPatch({ kind })}
          />
        )}
        <DropdownMenu>
            {/* Uma subtarefa vive sempre no espaço da mãe; muda-se a mãe. */}
            <DropdownMenuTrigger asChild disabled={!!task.parentId}>
              <PropRow label="Espaço" title={(list?.name ?? "") + (section ? ` / ${section.name}` : "")}>
                {task.listId === "inbox"
                  ? <Inbox size={13} className="shrink-0 text-slate-400 dark:text-slate-500" />
                  : <LayoutGrid size={13} className="shrink-0 text-slate-400 dark:text-slate-500" />}
                <span className="truncate">
                  {list?.name || "Desconhecido"}
                  {section && <span className="text-slate-400 dark:text-slate-500"> / {section.name}</span>}
                </span>
              </PropRow>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 max-h-80 overflow-y-auto">
              {spaces.map((l) => (
                <React.Fragment key={l.id}>
                  <DropdownMenuItem disabled={isLocked(l)} onClick={() => moveTo(l.id, null)}>
                    <div className="flex items-center gap-2 font-medium w-full">
                      {l.id === "inbox"
                        ? <Inbox size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                        : l.viewType === "kanban"
                          ? <Columns size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                          : <Hash size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />}
                      <span className={task.listId === l.id && !task.sectionId ? "text-blue-600 dark:text-blue-400 truncate" : "truncate"}>{l.name}</span>
                    </div>
                  </DropdownMenuItem>
                  {!isLocked(l) && sections?.filter((s) => s.listId === l.id).map((s) => (
                    <DropdownMenuItem key={s.id} onClick={() => moveTo(l.id, s.id)}>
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

        {!task.parentId && (
          <MoveIntoField
            task={task}
            lists={lists ?? []}
            subtaskCount={subtasks?.length ?? 0}
            onMoved={onMoved}
            renderRow={({ children, disabled }) => (
              <PropRow
                label="Dentro de"
                title={disabled ? "Uma tarefa com subtarefas não pode ficar dentro de outra" : "Mover para dentro de outra tarefa"}
                className={disabled ? "cursor-default hover:bg-transparent" : undefined}
              >
                {children}
              </PropRow>
            )}
          />
        )}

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
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <PropRow label="Área" title={currentArea?.name}>
                    {currentArea ? (
                      <>
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: currentArea.color }} />
                        <span className="truncate">{currentArea.name}</span>
                      </>
                    ) : (
                      <EmptyValue label="Escolher área" />
                    )}
                  </PropRow>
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

            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <PropRow
                    label="Responsabilidade"
                    title={task.responsibility != null ? RESPONSIBILITY_RINGS[task.responsibility].name : undefined}
                  >
                    {task.responsibility != null ? (
                      <>
                        <Target size={13} className="shrink-0 text-slate-400 dark:text-slate-500" />
                        <span className="truncate">{RESPONSIBILITY_RINGS[task.responsibility].name}</span>
                      </>
                    ) : (
                      <EmptyValue label="Definir responsabilidade" />
                    )}
                  </PropRow>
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
          </>
        )}

        {/* O objetivo a que esta tarefa pertence. Fica junto da área e da
            responsabilidade porque as três respondem à mesma família de
            perguntas — de que domínio é, quanto é meu, e para onde vai.
            Nunca obrigatório: a maioria das tarefas é manutenção e não
            pertence a objetivo nenhum. */}
        {goals && goals.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <PropRow label="Objetivo" title={currentGoal?.name}>
                {currentGoal ? (
                  <>
                    <Target size={13} className="shrink-0 text-blue-500 dark:text-blue-400" />
                    <span className="truncate">{currentGoal.name}</span>
                  </>
                ) : (
                  <EmptyValue label="Escolher objetivo" />
                )}
              </PropRow>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 max-h-80 overflow-y-auto">
              <DropdownMenuItem onClick={() => onPatch({ goalId: null })}>
                <div className="flex w-full items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Nenhum</span>
                  {!task.goalId && <CheckCircle2 size={14} className="text-blue-500" />}
                </div>
              </DropdownMenuItem>
              {goals.map((m) => (
                <DropdownMenuItem key={m.id} onClick={() => onPatch({ goalId: m.id })}>
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{m.name}</span>
                    {task.goalId === m.id && <CheckCircle2 size={14} className="shrink-0 text-blue-500" />}
                  </div>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <PropRow label="Prioridade">
                <Flag size={13} className={cn("shrink-0", priority.className)} />
                <span className="truncate">{priority.name}</span>
              </PropRow>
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

        {/* A data nunca é gravada sozinha: leva com ela a classificação — ver
            src/lib/planning.ts. Aqui é sempre "execution", porque escolher uma
            data no detalhe de uma tarefa é uma decisão do momento; o plano do
            dia faz-se no ecrã de planeamento, e só lá. */}
        <DatePicker value={task.dueDate} onChange={(dueDate) => onPatch(classifyDue(dueDate, "execution"))}>
            <PropRow label="Planeada">
              {task.dueDate ? (
                <>
                  <CalendarIcon
                    size={13}
                    className={cn(
                      "shrink-0 text-slate-400 dark:text-slate-500",
                      dueState(task.dueDate, task.status) === "overdue" && "text-slate-600 dark:text-slate-300",
                    )}
                  />
                  <span className={cn("truncate", dueState(task.dueDate, task.status) === "overdue" && "font-medium text-slate-800 dark:text-slate-200")}>
                    {formatDue(task.dueDate, "d MMM yyyy")}
                  </span>
                </>
              ) : (
                <EmptyValue label="Planear para um dia" />
              )}
            </PropRow>
          </DatePicker>

        {/* O prazo não mexe no plano — é só uma data, sem classificação. Por
            isso grava-se sozinho, ao contrário da data planeada acima. */}
        <DatePicker value={task.deadline ?? null} onChange={(deadline) => onPatch({ deadline })}>
            <PropRow label="Prazo" className={plannedAfterDeadline ? "items-start" : undefined}>
              {task.deadline ? (
                <span className="flex min-w-0 flex-col items-end">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <CalendarClock size={13} className={cn("shrink-0", task.status === "done" ? "text-slate-400 dark:text-slate-500" : deadlineToneClass[describeDeadline(task.deadline).tone])} />
                    <span className={cn("truncate", task.status !== "done" && deadlineToneClass[describeDeadline(task.deadline).tone])}>
                      {formatDue(task.deadline, "d MMM yyyy")}
                    </span>
                  </span>
                  {/* Planeada para depois do prazo: diz-se, sem bloquear. Pode
                      ser de propósito, mas raramente é. Na própria linha do
                      prazo, para se ler como uma nota sobre ele. */}
                  {plannedAfterDeadline && (
                    <span className="mt-0.5 text-xs text-amber-700 dark:text-amber-500">planeada para depois do prazo</span>
                  )}
                </span>
              ) : (
                <EmptyValue label="Adicionar prazo" />
              )}
            </PropRow>
          </DatePicker>

        <DropdownMenu>
            <DropdownMenuTrigger asChild>
              {/* As etiquetas são as únicas que podem ocupar mais do que uma
                  linha, porque são várias e cada uma tem de se ler inteira. */}
              <PropRow label="Etiquetas" className="items-start">
                <span className="flex min-w-0 flex-wrap justify-end gap-x-2.5 gap-y-1">
                  {task.labels && task.labels.length > 0 ? (
                    task.labels.map((labelId) => {
                      const label = labels?.find((l) => l.id === labelId);
                      if (!label) return null;
                      return (
                        <span key={label.id} className="flex shrink-0 items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: label.color }} />
                          {label.name}
                        </span>
                      );
                    })
                  ) : (
                    <EmptyValue label="Adicionar etiqueta" />
                  )}
                </span>
              </PropRow>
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
        {sideFooter}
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
  <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <PropRow label={label} title={person?.name}>
          {person ? (
            <>
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-2xs font-bold text-blue-700 dark:bg-blue-500/20 dark:text-blue-400">
                {person.name.charAt(0).toUpperCase()}
              </span>
              <span className="truncate">{person.name}</span>
            </>
          ) : (
            <EmptyValue label="Atribuir" />
          )}
        </PropRow>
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
);
