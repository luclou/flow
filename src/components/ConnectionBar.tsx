import React, { useEffect, useRef, useState } from "react";
import { CloudOff, RefreshCw } from "lucide-react";
import { ConnectionState, retryNow, subscribeToConnection } from "@/src/lib/api";
import { cn } from "@/src/lib/utils";

/**
 * A barra que aparece quando a app deixa de chegar ao servidor.
 *
 * O Pi está numa casa, ao fim de um túnel, e isto abre-se no telemóvel: ficar
 * sem ele acontece. Até aqui acontecia em silêncio — o ecrã ficava com os dados
 * da última resposta boa, com um ar perfeitamente normal, e continuava a
 * aceitar cliques que não iam a lado nenhum.
 *
 * A mensagem diz a única coisa que muda o comportamento de quem a lê: o que
 * mudares agora não fica guardado. E a volta também não se cala, porque as
 * alterações feitas durante a queda são desfeitas pela primeira resposta que
 * chegar — quem esteve a trabalhar às escuras tem de saber que precisa de
 * confirmar.
 *
 * Âmbar e não vermelho, com a palavra sempre ao lado do ícone: é a mesma regra
 * da sobrealocação de um bloco — a cor nunca carrega a informação sozinha.
 */

/** Quanto tempo fica a confirmação de que voltou, antes de se apagar sozinha. */
const RECOVERED_MS = 8000;

export const ConnectionBar: React.FC = () => {
  const [state, setState] = useState<ConnectionState>("ok");
  const [recovered, setRecovered] = useState(false);
  const wasDown = useRef(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = subscribeToConnection((next) => {
      setState(next);
      if (next === "down") {
        wasDown.current = true;
        setRecovered(false);
        if (timer) clearTimeout(timer);
        return;
      }
      // Só se anuncia a reposição a quem viu a queda. Sem isto, o primeiro
      // "ok" de cada arranque — que subscribeToConnection entrega logo —
      // dava uma barra a dizer que voltou algo que nunca se foi.
      if (!wasDown.current) return;
      wasDown.current = false;
      setRecovered(true);
      timer = setTimeout(() => setRecovered(false), RECOVERED_MS);
    });
    return () => {
      stop();
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (state === "ok" && !recovered) return null;
  const down = state === "down";

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]"
    >
      <div
        className={cn(
          "pointer-events-auto flex w-full max-w-md items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs shadow-lg",
          "animate-in fade-in slide-in-from-top-2",
          down
            ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
            : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
        )}
      >
        <CloudOff size={14} className="shrink-0 opacity-70" />
        <p className="flex-1 leading-relaxed">
          {down
            ? "Sem ligação ao servidor. O que mudares agora não fica guardado."
            : "Ligação reposta — confirma o que mudaste enquanto esteve em baixo."}
        </p>
        {down && (
          <button
            type="button"
            onClick={retryNow}
            className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 font-medium transition-colors hover:bg-amber-100 dark:hover:bg-amber-500/20"
          >
            <RefreshCw size={12} /> Tentar agora
          </button>
        )}
      </div>
    </div>
  );
};
