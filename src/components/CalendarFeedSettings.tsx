import { useEffect, useState } from "react";
import { CalendarDays, Check, Copy, RefreshCw } from "lucide-react";
import { Button } from "./ui/button";
import {
  CalendarFeed,
  createCalendarFeed,
  deleteCalendarFeed,
  getCalendarFeed,
  setCalendarFeedDeadlines,
} from "@/src/lib/api";

/**
 * O link para ver as tarefas planeadas noutro calendário (Outlook, Google,
 * iPhone). Só se lê: o que se muda lá fora não volta para a Flow.
 */
export const CalendarFeedSettings = () => {
  const [feed, setFeed] = useState<CalendarFeed | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  // Gerar um link novo desliga o antigo em todos os sítios onde foi colado,
  // por isso pede-se uma segunda confirmação no próprio sítio, sem janela.
  const [confirmRenew, setConfirmRenew] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getCalendarFeed().then(setFeed).catch((e) => setError(e.message));
  }, []);

  const run = async (op: () => Promise<CalendarFeed>) => {
    setBusy(true);
    setError("");
    try {
      setFeed(await op());
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!feed?.url) return;
    await navigator.clipboard.writeText(feed.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
      <div className="flex items-start gap-4">
        <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <CalendarDays size={20} />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 mb-1">Calendário noutro programa</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Vê as tarefas planeadas no Outlook, no Google Calendar ou no iPhone. Aparecem como eventos de dia inteiro, só
            para ver — mudar a data continua a ser aqui. Os espaços cifrados ficam de fora.
          </p>

          {feed === null && !error ? (
            <p className="text-sm text-slate-400 dark:text-slate-500">A carregar…</p>
          ) : !feed?.url ? (
            <Button variant="outline" disabled={busy} onClick={() => run(createCalendarFeed)}>
              <CalendarDays size={16} className="mr-2" />
              Criar link do calendário
            </Button>
          ) : (
            <div className="space-y-4">
              <div className="flex gap-2">
                <input
                  readOnly
                  aria-label="Link do calendário"
                  value={feed.url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600 outline-none focus:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                />
                <Button variant="outline" onClick={copy} className="shrink-0">
                  {copied ? <Check size={16} className="mr-2" /> : <Copy size={16} className="mr-2" />}
                  {copied ? "Copiado" : "Copiar"}
                </Button>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={feed.deadlines}
                  disabled={busy}
                  onChange={(e) => {
                    // Marca-se já, sem esperar pelo servidor: uma caixa que só
                    // muda meio segundo depois do clique parece não ter
                    // reagido. Se a escrita falhar, a resposta repõe o estado.
                    const deadlines = e.target.checked;
                    setFeed({ ...feed, deadlines });
                    run(() => setCalendarFeedDeadlines(deadlines)).catch(() => {});
                  }}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Incluir também os prazos <span className="text-slate-400 dark:text-slate-500">(como «Prazo: …»)</span>
              </label>

              <div className="rounded-lg bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <p className="font-medium text-slate-700 dark:text-slate-300">No Outlook</p>
                <p>Calendário → Adicionar calendário → <span className="whitespace-nowrap">Subscrever a partir da Web</span> → colar o link.</p>
                <p className="mt-2">
                  O Outlook decide quando volta a ler o calendário — costuma ser de poucas em poucas horas —, por isso uma
                  mudança feita aqui pode demorar a aparecer lá.
                </p>
                <p className="mt-2">
                  Quem tiver o link vê os títulos das tarefas. Se o partilhaste sem querer, gera um novo: o antigo deixa
                  de funcionar.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {confirmRenew ? (
                  <>
                    <span className="text-xs text-slate-600 dark:text-slate-300">O link atual deixa de funcionar onde estiver colado.</span>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => { setConfirmRenew(false); run(createCalendarFeed); }}>
                      Gerar novo
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmRenew(false)}>Cancelar</Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmRenew(true)} className="text-slate-600 dark:text-slate-300">
                      <RefreshCw size={14} className="mr-1.5" />
                      Gerar novo link
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(deleteCalendarFeed)} className="text-slate-600 dark:text-slate-300">
                      Desligar
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
          {error && <p className="mt-3 text-xs text-red-600 dark:text-red-400">{error}</p>}
        </div>
      </div>
    </section>
  );
};
