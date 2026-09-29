import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Clock3, UserRound } from "lucide-react";
import { Contact, Goal, Task } from "@/src/types";
import {
  createTask, subscribeToContacts, subscribeToGoals, subscribeToTasks, updateGoal,
} from "@/src/lib/api";
import { Dialog, DialogContent, DialogTitle } from "@/src/components/ui/dialog";
import { Button } from "@/src/components/ui/button";
import { cn } from "@/src/lib/utils";

/**
 * "E agora?" — a pergunta que ocupa o único buraco por onde um objetivo se
 * perde.
 *
 * Um objetivo vivo desaparece sempre no mesmo sítio: entre fechar um passo e
 * decidir o seguinte. Nesse intervalo ele não está em lado nenhum — não tem
 * tarefa no plano, não está à espera de ninguém, e não há nada no ecrã a
 * lembrar que existe. Semanas depois reaparece por fora, geralmente pela pior
 * via.
 *
 * Esta janela ocupa esse intervalo. Aparece no instante em que ele se abre, de
 * qualquer ecrã da app, e fecha-se com uma de três respostas — todas elas a
 * porem o objetivo num sítio onde volta a ser visto.
 *
 * COMO SABE QUE O INTERVALO SE ABRIU: não por um evento de "tarefa concluída",
 * que só existiria nos ecrãs que fecham tarefas, mas por comparação de
 * instantâneos. Um objetivo ABERTO, com passos, e sem nenhum passo por dar está
 * nesse intervalo; quando esse conjunto ganha um membro com a app a correr,
 * alguma coisa acabou de ser fechada. Funciona venha o fecho da lista, do
 * modal, do plano do dia ou de outro dispositivo.
 *
 * O primeiro instantâneo nunca pergunta nada — senão abrir a app com trabalho
 * antigo nesse estado dava uma fila de janelas à chegada, que é o oposto do
 * que isto serve.
 */

type Answer = null | "passo" | "espera";

export const GoalPrompt: React.FC = () => {
  // `null` = ainda não respondeu; distinguir de "respondeu vazio" é o que
  // impede a linha de base de ser calculada com dados a meio.
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);

  const [queue, setQueue] = useState<string[]>([]);
  const [answer, setAnswer] = useState<Answer>(null);
  const [title, setTitle] = useState("");
  const busy = useRef(false);

  /** Instantâneo anterior. `null` até haver um, e é isso que cala a primeira volta. */
  const previous = useRef<Set<string> | null>(null);
  /** Quem já disse "agora não" nesta sessão não volta a ser perguntado. */
  const dismissed = useRef<Set<string>>(new Set());

  useEffect(() => {
    const unsubs = [
      subscribeToGoals(setGoals),
      subscribeToTasks(null, setTasks),
      subscribeToContacts(setContacts),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  useEffect(() => {
    if (goals == null || tasks == null) return;

    const comPassos = new Set<string>();
    const comPassoAberto = new Set<string>();
    for (const t of tasks) {
      if (t.goalId == null || t.parentId != null) continue;
      comPassos.add(t.goalId);
      if (t.status !== "done") comPassoAberto.add(t.goalId);
    }

    const semProximoPasso = new Set(
      goals
        .filter((m) => m.status === "aberto" && comPassos.has(m.id) && !comPassoAberto.has(m.id))
        .map((m) => m.id),
    );

    const antes = previous.current;
    previous.current = semProximoPasso;
    if (antes == null) return;

    const novos = [...semProximoPasso].filter((id) => !antes.has(id) && !dismissed.current.has(id));
    if (novos.length > 0) setQueue((q) => [...q, ...novos.filter((id) => !q.includes(id))]);
  }, [goals, tasks]);

  const current = useMemo(
    () => (queue.length > 0 ? goals?.find((m) => m.id === queue[0]) : undefined),
    [queue, goals],
  );

  // Um objetivo que saiu do estado por outra via (apagado, reaberto noutro
  // dispositivo) não deve continuar em fila à espera de resposta.
  useEffect(() => {
    if (queue.length > 0 && goals != null && !current) setQueue((q) => q.slice(1));
  }, [queue, goals, current]);

  const close = () => {
    setQueue((q) => q.slice(1));
    setAnswer(null);
    setTitle("");
  };

  const adiar = () => {
    if (current) dismissed.current.add(current.id);
    close();
  };

  const guardarPasso = async () => {
    const value = title.trim();
    if (!value || !current || busy.current) return;
    busy.current = true;
    try {
      await createTask({ title: value, listId: "inbox", order: Date.now(), goalId: current.id });
      close();
    } catch (err) {
      console.error(err);
    } finally {
      busy.current = false;
    }
  };

  const ficarAEspera = async (contactId: string | null) => {
    if (!current) return;
    try {
      await updateGoal(current.id, { status: "espera", waitingOnId: contactId });
    } catch (err) {
      console.error(err);
    }
    close();
  };

  const resolver = async () => {
    if (!current) return;
    try {
      await updateGoal(current.id, { status: "conseguido" });
    } catch (err) {
      console.error(err);
    }
    close();
  };

  if (!current) return null;

  return (
    // Fechar pelo fundo ou pelo Escape vale como "agora não": uma janela que
    // não deixa sair é uma janela que se aprende a odiar, e o objetivo continua
    // visível na vista dos Objetivos de qualquer maneira.
    <Dialog open onOpenChange={(open) => { if (!open) adiar(); }}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogTitle className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          E agora?
        </DialogTitle>
        <p className="-mt-1 break-words text-sm text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-700 dark:text-slate-200">{current.name}</span>
          {" "}ficou sem próximo passo.
        </p>

        {answer === null && (
          <div className="mt-2 flex flex-col gap-2">
            <Choice icon={<ArrowRight size={15} />} onClick={() => setAnswer("passo")}>
              O próximo passo é meu
            </Choice>
            <Choice icon={<Clock3 size={15} />} onClick={() => setAnswer("espera")}>
              Fiquei à espera de alguém
            </Choice>
            <Choice icon={<Check size={15} />} onClick={resolver}>
              Está conseguido
            </Choice>
          </div>
        )}

        {answer === "passo" && (
          <form
            onSubmit={(e) => { e.preventDefault(); guardarPasso(); }}
            className="mt-2 flex flex-col gap-3"
          >
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Uma coisa concreta, que se possa fazer de uma assentada"
              aria-label="Próximo passo"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-slate-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800/60 dark:placeholder:text-slate-500 dark:focus:bg-slate-800"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setAnswer(null)}>Voltar</Button>
              <Button type="submit" size="sm" disabled={!title.trim()}>Guardar na Entrada</Button>
            </div>
          </form>
        )}

        {answer === "espera" && (
          <div className="mt-2 flex flex-col gap-2">
            <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <Choice icon={<UserRound size={15} />} onClick={() => ficarAEspera(null)} flat>
                <span className="text-slate-500 dark:text-slate-400">Alguém — sem nome</span>
              </Choice>
              {contacts.map((c) => (
                <Choice key={c.id} icon={<UserRound size={15} />} onClick={() => ficarAEspera(c.id)} flat>
                  <span className="truncate">{c.name}</span>
                </Choice>
              ))}
            </div>
            <div className="flex justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={() => setAnswer(null)}>Voltar</Button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={adiar}
          className="mt-1 self-start text-xs font-medium text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
        >
          Agora não
        </button>
      </DialogContent>
    </Dialog>
  );
};

const Choice: React.FC<{
  icon: React.ReactNode;
  onClick: () => void;
  flat?: boolean;
  children: React.ReactNode;
}> = ({ icon, onClick, flat, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      "flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition-colors dark:text-slate-200",
      flat
        ? "hover:bg-slate-50 dark:hover:bg-slate-800"
        : "rounded-lg border border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800",
    )}
  >
    <span className="shrink-0 text-slate-400 dark:text-slate-500">{icon}</span>
    <span className="min-w-0 flex-1">{children}</span>
  </button>
);
