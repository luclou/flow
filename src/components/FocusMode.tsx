import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, PanelRight, Pause, Play, Plus, X } from "lucide-react";
import { Area, Contact, Goal, Label, List, Section, Task } from "@/src/types";
import {
  subscribeToAllSections, subscribeToAreas, subscribeToContacts, subscribeToGoals,
  subscribeToLabels, subscribeToLists, subscribeToSubtasks, updateTask,
} from "@/src/lib/api";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay, encryptTaskFields } from "@/src/lib/task-crypto";
import { TaskDetails } from "@/src/components/TaskDetails";
import { nextPendingSubtask } from "@/src/components/SubtaskList";
import { createNextStep } from "@/src/components/SubtaskHint";
import { cn } from "@/src/lib/utils";

/**
 * «Uma coisa só»: a tarefa, o passo de agora, um relógio e um botão.
 *
 * Com PHDA o difícil raramente é saber o que fazer — é não ser puxado para as
 * outras quarenta coisas que estão no ecrã ao lado. Aqui não há quadro, nem
 * barra lateral, nem outras tarefas: ocupa o ecrã inteiro e só sai com Esc ou
 * "Sair". O relógio conta para cima, e não para baixo: torna o tempo visível
 * (a cegueira temporal é metade do problema) sem pôr uma meta que, falhada,
 * vira culpa.
 *
 * Numa tarefa com passos, o botão dá o passo de agora e o seguinte entra no
 * lugar dele; sem passos por dar, pergunta "E agora?" ali mesmo. Numa tarefa
 * simples, conclui-a. No fim há um momento de celebração com o tempo que levou
 * — é o fecho, e é para se sentir.
 */

/** Abre o modo foco sobre uma tarefa, de qualquer ecrã. A tarefa vai já
 *  decifrada: quem chama está a mostrá-la. */
export const openFocus = (task: Task) =>
  window.dispatchEvent(new CustomEvent<Task>("flow:focus", { detail: task }));

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

const minutes = (ms: number) => {
  if (ms < 60000) return "menos de um minuto";
  const m = Math.round(ms / 60000);
  return m === 1 ? "1 minuto" : `${m} minutos`;
};

/** Montado uma vez, no layout: fica à escuta e desenha o modo foco quando é
 *  pedido. */
export const FocusHost: React.FC = () => {
  const [task, setTask] = useState<Task | null>(null);
  useEffect(() => {
    const on = (e: Event) => setTask((e as CustomEvent<Task>).detail);
    window.addEventListener("flow:focus", on);
    return () => window.removeEventListener("flow:focus", on);
  }, []);
  if (!task) return null;
  return <FocusMode key={task.id} task={task} onClose={() => setTask(null)} />;
};

const FocusMode: React.FC<{ task: Task; onClose: () => void }> = ({ task: initial, onClose }) => {
  const [task, setTask] = useState(initial);
  const [rawSubtasks, setRawSubtasks] = useState<Task[] | null>(null);
  const [subtasks, setSubtasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const { getKey } = useEncryption();

  // Os detalhes à mão: para trabalhar numa tarefa é preciso ver a referência,
  // a descrição, as subtarefas, mudar a data ou o responsável. Abertos por
  // omissão; quem os fechar encontra-os fechados da próxima vez.
  const [showDetails, setShowDetails] = useState(() => localStorage.getItem("flow-focus-details") !== "0");
  const toggleDetails = () => setShowDetails((v) => {
    localStorage.setItem("flow-focus-details", v ? "0" : "1");
    return !v;
  });

  /** O mesmo caminho do modal: à vista já, e só o que vai para o servidor é
   *  cifrado. A chave é a do espaço onde a tarefa está AGORA. */
  const patch = async (p: Partial<Task>) => {
    setTask((t) => ({ ...t, ...p }));
    const key = getKey(p.listId ?? task.listId);
    return updateTask(task.id, key ? await encryptTaskFields(p, key) : p);
  };

  const [finished, setFinished] = useState(false);
  const [adding, setAdding] = useState(false);
  const [stepTitle, setStepTitle] = useState("");
  const [justStepped, setJustStepped] = useState(false);

  // O relógio: acumulado + o troço que está a correr.
  const [running, setRunning] = useState(true);
  const [acc, setAcc] = useState(0);
  const [since, setSince] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const elapsed = acc + (running ? now - since : 0);

  useEffect(() => {
    if (!running || finished) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [running, finished]);

  const toggleClock = () => {
    const t = Date.now();
    if (running) { setAcc((a) => a + (t - since)); setRunning(false); }
    else { setSince(t); setNow(t); setRunning(true); }
  };

  const stopClock = () => {
    if (running) { setAcc((a) => a + (Date.now() - since)); setRunning(false); }
  };

  useEffect(() => {
    const unsubs = [
      subscribeToLists(setLists),
      subscribeToContacts(setContacts),
      subscribeToAllSections(setSections),
      subscribeToLabels(setLabels),
      subscribeToAreas(setAreas),
      subscribeToGoals((all) => setGoals(all.filter((g) => g.status === "aberto" || g.status === "espera"))),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);
  useEffect(
    () => subscribeToSubtasks(task.listId, (all) => setRawSubtasks(all.filter((s) => s.parentId === task.id))),
    [task.listId, task.id],
  );
  useEffect(() => {
    if (!rawSubtasks) return;
    let cancelled = false;
    decryptTasksForDisplay(rawSubtasks, lists, getKey).then((r) => {
      if (!cancelled) setSubtasks([...r].sort((a, b) => a.order - b.order));
    });
    return () => { cancelled = true; };
  }, [rawSubtasks, lists, getKey]);

  // Ecrã inteiro a sério: a página por baixo não rola, e o separador diz o
  // relógio e a tarefa, para se ver de relance mesmo noutra janela.
  const titleBefore = useRef(document.title);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const saved = titleBefore.current;
    return () => { document.body.style.overflow = prev; document.title = saved; };
  }, []);
  useEffect(() => {
    document.title = finished ? `✓ ${task.title}` : `${clock(elapsed)} · ${task.title}`;
  }, [elapsed, finished, task.title]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const el = e.target as HTMLElement | null;
      if (["INPUT", "TEXTAREA"].includes(el?.tagName ?? "")) return;
      // Com um menu ou calendário do painel aberto, o Esc é dele: fecha-o, e o
      // foco fica. Visto na captura, antes de o Radix o fechar — depois já não
      // haveria menu nenhum para ver, e saía-se do foco a meio de uma escolha.
      if (document.querySelector('[role="menu"], [data-radix-popper-content-wrapper]')) return;
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const isMulti = task.kind === "multi";
  const next = useMemo(() => nextPendingSubtask(subtasks), [subtasks]);
  const doneCount = subtasks.filter((s) => s.status === "done").length;
  const description = (task.description ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  const space = task.listId === "inbox" ? "Entrada" : lists.find((l) => l.id === task.listId)?.name;
  // À espera dos passos, para não mostrar "E agora?" antes de saber se há.
  const loading = isMulti && rawSubtasks === null;

  const finishTask = () => {
    stopClock();
    setTask((t) => ({ ...t, status: "done" }));
    setFinished(true);
    updateTask(task.id, { status: "done" }).catch(console.error);
  };

  const takeStep = () => {
    if (!next) return;
    setSubtasks((list) => list.map((s) => (s.id === next.id ? { ...s, status: "done" } : s)));
    setJustStepped(true);
    window.setTimeout(() => setJustStepped(false), 900);
    updateTask(next.id, { status: "done" }).catch(console.error);
  };

  const addStep = async () => {
    const value = stepTitle.trim();
    if (!value) { setAdding(false); return; }
    setStepTitle("");
    setAdding(false);
    const created = await createNextStep(task, subtasks, value, getKey(task.listId));
    setSubtasks((list) => [...list, created]);
  };

  const bigButton =
    "flex items-center gap-2.5 rounded-2xl px-10 py-4 text-lg font-semibold shadow-sm transition-transform active:scale-[0.98] outline-none focus-visible:ring-4";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Uma coisa só: ${task.title}`}
      className="fixed inset-0 z-[60] flex flex-col bg-white dark:bg-slate-950"
    >
      <header className="flex items-center gap-4 px-6 py-4">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Uma coisa só</div>
          {space && <div className="truncate text-xs text-slate-400 dark:text-slate-500">{space}</div>}
        </div>
        {!finished && (
          <button
            type="button"
            onClick={toggleDetails}
            aria-pressed={showDetails}
            className={cn(
              "hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors md:flex",
              showDetails
                ? "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-50"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-50",
            )}
          >
            <PanelRight size={15} /> Detalhes
          </button>
        )}
        {!finished && (
          <button
            type="button"
            onClick={toggleClock}
            aria-label={running ? "Pausar o relógio" : "Retomar o relógio"}
            className="flex items-center gap-2 rounded-full border border-slate-200 px-3.5 py-1.5 font-mono text-sm tabular-nums text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900"
          >
            {running ? <Pause size={14} /> : <Play size={14} />}
            <span className={cn(!running && "text-slate-400 dark:text-slate-500")}>{clock(elapsed)}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-50"
        >
          <X size={15} /> Sair <kbd className="ml-1 font-mono text-2xs text-slate-400">Esc</kbd>
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-10 md:overflow-y-auto md:pb-16">
        {finished ? (
          <div className="flex flex-col items-center text-center">
            <span className="grid h-24 w-24 animate-check-pop place-items-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
              <Check size={52} strokeWidth={3} />
            </span>
            <h2 className="mt-8 text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">Feito.</h2>
            <p className="mt-3 max-w-xl text-lg text-slate-500 dark:text-slate-400">
              «{task.title}» — em {minutes(elapsed)}.
            </p>
            <button type="button" onClick={onClose} className={cn(bigButton, "mt-10 bg-slate-900 text-white focus-visible:ring-slate-300 dark:bg-slate-50 dark:text-slate-900")}>
              Voltar
            </button>
          </div>
        ) : (
          <div className="flex w-full max-w-2xl flex-col items-center text-center">
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-slate-900 md:text-4xl dark:text-slate-50">
              {task.title}
            </h1>
            {description && (
              <p className="mt-3 max-w-xl text-base text-slate-500 dark:text-slate-400">{description}</p>
            )}

            {isMulti && !loading && next && (
              <div
                className={cn(
                  "mt-10 w-full rounded-2xl border border-slate-200 bg-slate-50 px-8 py-7 transition-colors dark:border-slate-800 dark:bg-slate-900",
                  justStepped && "border-emerald-300 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-500/10",
                )}
              >
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Agora · passo {doneCount + 1} de {subtasks.length}
                </div>
                <div key={next.id} className="mt-2 animate-plan-land text-2xl font-medium text-slate-900 dark:text-slate-50">
                  {next.title}
                </div>
              </div>
            )}

            {/* Sem passos por dar numa tarefa de passos: a mesma pergunta do
                cartão, mas aqui com o ecrã todo para ela. */}
            {isMulti && !loading && !next && (
              <div className="mt-10 w-full rounded-2xl border border-amber-200 bg-amber-50 px-8 py-7 dark:border-amber-500/30 dark:bg-amber-500/10">
                <div className="text-lg font-semibold text-amber-900 dark:text-amber-200">E agora?</div>
                <div className="mt-1 text-sm text-amber-800/80 dark:text-amber-200/70">
                  {subtasks.length === 0 ? "Ainda não há passos." : subtasks.length === 1 ? "O passo está dado." : `Os ${subtasks.length} passos estão dados.`}
                </div>
                {adding ? (
                  <input
                    autoFocus
                    value={stepTitle}
                    onChange={(e) => setStepTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") { e.preventDefault(); void addStep(); }
                      if (e.key === "Escape") { setStepTitle(""); setAdding(false); }
                    }}
                    onBlur={() => void addStep()}
                    aria-label="Próximo passo"
                    placeholder={subtasks.length === 0 ? "Qual é o primeiro passo?" : "Qual é o próximo passo?"}
                    className="mt-4 w-full rounded-xl border border-amber-300 bg-white px-4 py-3 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-amber-400 dark:border-amber-500/40 dark:bg-slate-900 dark:text-slate-50"
                  />
                ) : (
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAdding(true)}
                      className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200"
                    >
                      <Plus size={15} /> {subtasks.length === 0 ? "Primeiro passo" : "Próximo passo"}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="mt-12 flex flex-col items-center gap-3">
              {isMulti && next ? (
                <button type="button" onClick={takeStep} className={cn(bigButton, "bg-slate-900 text-white focus-visible:ring-slate-300 dark:bg-slate-50 dark:text-slate-900")}>
                  <Check size={22} strokeWidth={3} /> Passo feito
                </button>
              ) : (
                !loading && (
                  <button type="button" onClick={finishTask} className={cn(bigButton, "bg-emerald-600 text-white focus-visible:ring-emerald-300 hover:bg-emerald-700")}>
                    <Check size={22} strokeWidth={3} /> Feito!
                  </button>
                )
              )}
              {isMulti && next && (
                <button type="button" onClick={finishTask} className="text-sm text-slate-500 underline-offset-4 hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-slate-200">
                  Concluir a tarefa inteira
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Os detalhes da tarefa ao lado, e não por cima: o centro continua a ser
          o passo de agora e o botão, e o painel é para consultar e mexer sem
          sair dali. É o mesmo componente do detalhe — mesma cifra, mesmos
          campos —, só que em coluna. */}
      {showDetails && !finished && (
        <aside className="border-t border-slate-100 bg-slate-50 md:w-[440px] md:shrink-0 md:overflow-y-auto md:border-l md:border-t-0 dark:border-slate-800 dark:bg-slate-900/60">
          <TaskDetails
            task={task}
            contacts={contacts}
            lists={lists}
            sections={sections}
            labels={labels}
            areas={areas}
            goals={goals}
            subtasks={subtasks}
            onSubtasksChange={setSubtasks}
            onEncrypt={async (p) => {
              const key = getKey(task.listId);
              return key ? encryptTaskFields(p, key) : p;
            }}
            onPatch={patch}
            onMoved={onClose}
            className="md:flex-col md:gap-6"
            mainClassName="px-6 pt-6"
            sideClassName="px-6 pb-8 md:w-full md:border-l-0 md:pl-6"
          />
        </aside>
      )}
      </div>
    </div>
  );
};
