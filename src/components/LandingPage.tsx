import React from "react";
import { Columns, Search, ShieldCheck, Smartphone, Lock, Clock, Focus, ListChecks, Target, PieChart, Hourglass } from "lucide-react";
import { Link } from "react-router-dom";
import { Logo } from "./ui/logo";

// Pela ordem de um dia: planear, fazer, olhar para cima, e o resto. Duas filas
// de quatro no ecrã largo — um número que não seja múltiplo de quatro deixa
// um buraco na segunda fila.
const features = [
  {
    icon: Clock,
    title: "O dia em blocos",
    body: "Escolhe de véspera o que entra de manhã e à tarde. A Flow diz quando um bloco já vai cheio — sem vermelhos nem culpa.",
  },
  {
    icon: Focus,
    title: "Uma coisa só",
    body: "Um modo de foco com a tarefa, o passo de agora e um relógio. O resto do ecrã desaparece até acabares.",
  },
  {
    icon: ListChecks,
    title: "Um passo de cada vez",
    body: "Uma tarefa grande parte-se em subtarefas, à vista no cartão uma por linha, para concluir ali mesmo. Um contador diz quanto falta.",
  },
  {
    icon: Hourglass,
    title: "À espera de alguém",
    body: "O que depende de outros vive numa coluna própria, com data de follow‑up. Não se perde e não pesa no dia.",
  },
  {
    icon: Target,
    title: "Objetivos",
    body: "Liga as tarefas ao que queres atingir e vê o próximo passo de cada objetivo, sem planear tudo à cabeça.",
  },
  {
    icon: PieChart,
    title: "Roda de responsabilidades",
    body: "Cada tarefa numa área e num grau — executo, decido, delego, acompanho. Vês de relance onde está o teu peso.",
  },
  {
    icon: Columns,
    title: "Lista ou quadro",
    body: "O mesmo espaço nas duas vistas, com filtros por área, pessoa, etiqueta ou data. Muda com um clique.",
  },
  {
    icon: Search,
    title: "Encontra e captura",
    body: "⌘K procura em todas as tarefas. Um email arrastado para a janela fica tarefa, com assunto e remetente.",
  },
];

/**
 * Public face of the app: everything a signed-out visitor sees. The sign-in card
 * is passed in as `children` so the auth logic stays in AuthProvider.
 */
export const LandingPage = ({ children }: { children: React.ReactNode }) => {
  return (
    <div className="min-h-dvh bg-[#fdfdfd] dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-50">
      {/* Soft accent behind the fold; decorative only. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[36rem] overflow-hidden"
      >
        <div className="absolute left-1/2 top-[-14rem] h-[28rem] w-[52rem] -translate-x-1/2 rounded-full bg-blue-500/10 blur-3xl dark:bg-blue-500/10" />
      </div>

      <div className="relative">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-2 lg:px-10">
          <Logo className="h-8 w-8" textClassName="text-xl" />
          <nav className="flex items-center gap-5">
            <Link
              to="/changelog"
              className="text-sm font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-50"
            >
              Novidades
            </Link>
            <a
              href="#entrar"
              className="text-sm font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-50"
            >
              Entrar
            </a>
          </nav>
        </header>

        <main className="mx-auto max-w-6xl px-6 lg:px-10">
          <section className="grid items-center gap-12 py-16 lg:grid-cols-[1.1fr_minmax(0,24rem)] lg:gap-16 lg:py-24">
            <div>
              <span className="ui-eyebrow">Gestor de tarefas privado</span>
              <h1 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-5xl">
                O trabalho de hoje,
                <br />
                <span className="text-slate-400 dark:text-slate-500">sem ruído.</span>
              </h1>
              <p className="mt-6 max-w-lg text-base leading-relaxed text-slate-600 dark:text-slate-400">
                Listas, quadros, o plano do dia e os objetivos num sítio só, feito
                para cabeças que se dispersam: uma coisa de cada vez, sem alarmes
                nem juízos. A Flow corre num servidor teu — sem anúncios, sem
                seguimento, sem mais uma conta em mãos alheias.
              </p>

              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
                {[
                  { icon: ShieldCheck, label: "Só para quem convidares" },
                  { icon: Lock, label: "Espaços cifrados no browser" },
                  { icon: Smartphone, label: "Instala no telemóvel" },
                ].map(({ icon: Icon, label }) => (
                  <li key={label} className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                    <Icon size={15} className="text-blue-600 dark:text-blue-400" />
                    {label}
                  </li>
                ))}
              </ul>
            </div>

            <div id="entrar" className="w-full scroll-mt-8 justify-self-center lg:justify-self-end">
              {children}
            </div>
          </section>

          <section className="grid gap-x-10 gap-y-12 border-t border-slate-200/70 py-16 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
            {features.map(({ icon: Icon, title, body }) => (
              <div key={title}>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
                  <Icon size={17} />
                </div>
                <h2 className="mt-4 text-base font-semibold tracking-tight">{title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500 dark:text-slate-400">{body}</p>
              </div>
            ))}
          </section>
        </main>

        <footer className="mx-auto max-w-6xl px-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] lg:px-10">
          {/* Kept from the old sign-in card: for a while this was the only
              human-readable copy on the domain, which is why web filters read it
              as uncategorised. */}
          <p className="border-t border-slate-200/70 pt-8 text-xs leading-relaxed text-slate-400 dark:border-slate-800 dark:text-slate-500">
            Flow — gestor privado de tarefas e projetos: listas, quadros kanban,
            plano do dia por blocos, modo foco, objetivos, etiquetas, contactos e
            datas de entrega. Acesso restrito a utilizadores autorizados.
          </p>
        </footer>
      </div>
    </div>
  );
};
