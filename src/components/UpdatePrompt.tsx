/// <reference types="vite-plugin-pwa/react" />
import { useRegisterSW } from "virtual:pwa-register/react";
import { RefreshCw, X } from "lucide-react";

// De quanto em quanto tempo uma aba aberta pergunta ao servidor se há versão
// nova. No telemóvel a app fica aberta dias; sem isto só se saberia de um
// deploy ao fechar e voltar a abrir.
const CHECK_MS = 60 * 60 * 1000;

/**
 * O service worker guarda a casca da app; quando um deploy traz uma casca nova,
 * ela fica à espera e aparece este aviso. Não se recarrega sozinho: podia
 * apanhar alguém a meio de escrever uma tarefa.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      setInterval(() => {
        if (navigator.onLine) registration.update().catch(() => {});
      }, CHECK_MS);
    },
  });

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-1/2 z-[110] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl bg-slate-900 py-2.5 pl-4 pr-2 text-sm text-white shadow-xl dark:bg-slate-100 dark:text-slate-900"
    >
      <span className="min-w-0 truncate">Há uma versão nova da Flow</span>
      <button
        type="button"
        onClick={() => updateServiceWorker(true)}
        className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium text-blue-300 hover:bg-white/10 dark:text-blue-700 dark:hover:bg-slate-900/10"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Recarregar
      </button>
      <button
        type="button"
        onClick={() => setNeedRefresh(false)}
        aria-label="Agora não"
        className="shrink-0 rounded-lg p-1 text-white/60 hover:bg-white/10 hover:text-white dark:text-slate-900/50 dark:hover:bg-slate-900/10"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
