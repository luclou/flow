import React, { useEffect, useRef, useState } from "react";
import { Inbox, Plus } from "lucide-react";
import { createTask } from "@/src/lib/api";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/src/components/ui/dialog";

/**
 * Captura rápida: em qualquer sítio da app, `N` abre uma caixa para escrever
 * uma tarefa e mais nada.
 *
 * Vai sempre para a Entrada. É de propósito — o valor disto é não interromper
 * o que se estava a fazer, e perguntar o espaço, a data ou a prioridade era
 * transformar dez segundos numa ida ao formulário. Arruma-se depois, que é
 * precisamente para isso que a Entrada existe.
 *
 * `N` sozinho e não uma combinação: as que sobram depois do que o browser já
 * reserva são todas de três dedos. O preço é ter de saber quando NÃO disparar,
 * e é o que as guardas abaixo fazem.
 */

/** Está a escrever-se algures? Então `N` é a letra, não o atalho. */
const isTyping = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.isContentEditable
  );
};

export const QuickAddTask: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const busy = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n") return;
      // Com um modificador é outro atalho qualquer — do browser ou do sistema.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTyping(e.target)) return;
      // Já há um diálogo aberto: seria abrir uma janela por cima de outra, e a
      // tecla pertence a quem está à frente.
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const submit = async () => {
    const value = title.trim();
    // Guarda em ref: `setTitle("")` só se vê no render seguinte, e dois Enter
    // seguidos entravam aqui duas vezes com o mesmo texto.
    if (!value || busy.current) return;
    busy.current = true;
    setTitle("");
    try {
      await createTask({ title: value, listId: "inbox", order: Date.now() });
      setAdded((prev) => [value, ...prev]);
      inputRef.current?.focus();
    } catch (err) {
      console.error(err);
      setTitle(value); // o texto volta em vez de se perder
    } finally {
      busy.current = false;
    }
  };

  const close = () => {
    setOpen(false);
    setTitle("");
    setAdded([]);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Nova tarefa</DialogTitle>
        </DialogHeader>

        <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <input
            ref={inputRef}
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="O que é preciso fazer?"
            aria-label="Nova tarefa"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-slate-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-50 dark:placeholder:text-slate-500 dark:focus:border-slate-500 dark:focus:bg-slate-800"
          />
        </form>

        <p className="flex items-center gap-1.5 text-2xs text-slate-400 dark:text-slate-500">
          <Inbox size={11} className="shrink-0" />
          Vai para a Entrada. Enter guarda e deixa escrever outra; Esc fecha.
        </p>

        {/* O que já se escreveu nesta sessão, para se ver que ficou gravado —
            a caixa esvazia-se e sem isto não haveria sinal nenhum de sucesso. */}
        {added.length > 0 && (
          <ul className="space-y-1 border-t border-slate-100 pt-3 dark:border-slate-800">
            {added.map((t, i) => (
              <li key={i} className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Plus size={11} className="mt-0.5 shrink-0 text-green-600 dark:text-green-500" />
                <span className="break-words">{t}</span>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
};
