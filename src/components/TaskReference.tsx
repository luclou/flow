import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Copy, ExternalLink } from "lucide-react";
import { cn, copyToClipboard, parseReference } from "@/src/lib/utils";

/**
 * The task's `reference` as a discreet inline affordance for the list row and
 * the kanban card. It is deliberately quiet — `ui-hover-reveal` keeps it out of
 * the way until the row is hovered (always visible on touch, which has no hover).
 *
 * A URL opens in a new tab; anything else copies to the clipboard, since an
 * email subject is only useful pasted into a search box.
 */
export function TaskReference({
  reference,
  className,
  revealOnHover = true,
}: {
  reference: string | null | undefined;
  className?: string;
  /** No plano do dia a referência está sempre à vista: ali ela é o caminho
   *  para o sítio onde o trabalho acontece, não um extra a espreitar. */
  revealOnHover?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const parsed = parseReference(reference);
  if (!parsed) return null;

  const base = cn(
    revealOnHover && "ui-hover-reveal",
    "max-w-[9rem] flex items-center gap-1 text-2xs rounded outline-none cursor-pointer",
    "focus-visible:ring-2 focus-visible:ring-blue-400",
    className,
  );

  /**
   * As duas naturezas vestem-se de maneira diferente, porque fazem coisas
   * diferentes: uma leva-te a outro sítio, a outra copia texto para a área de
   * transferência. Vestidas as duas de cinzento — como estiveram — não havia
   * como saber qual era qual sem clicar, e um link não parecia sequer clicável.
   *
   * Azul e sublinhado no hover para o que é ligação, que é a convenção que toda
   * a gente já sabe ler; cinzento discreto para o que copia, que é a maioria
   * (dos 44 valores reais, 30 são assuntos de email). O cursor de mão vem nos
   * dois: ambos respondem ao clique.
   */
  const linkTone = "text-blue-600 hover:text-blue-700 hover:underline underline-offset-2 dark:text-blue-400 dark:hover:text-blue-300";
  const copyTone = "text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300";

  // Both branches stop propagation: the whole row/card is a click target that
  // expands the task, and that must not fire when the reference is clicked.
  // Um esquema de aplicação abre na mesma janela: o browser entrega-o ao
  // sistema e um target="_blank" deixava para trás um separador em branco.
  if (parsed.kind === "app") {
    return (
      <a
        href={parsed.href}
        onClick={(e) => e.stopPropagation()}
        title={`Abrir em ${parsed.display}`}
        className={cn(base, linkTone)}
      >
        <ArrowUpRight size={11} className="shrink-0" />
        <span className="truncate">{parsed.display}</span>
      </a>
    );
  }

  if (parsed.kind === "url") {
    return (
      <a
        href={parsed.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        title={`Abrir ${parsed.href}`}
        className={cn(base, linkTone)}
      >
        <ExternalLink size={11} className="shrink-0" />
        <span className="truncate">{parsed.display}</span>
      </a>
    );
  }

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyToClipboard(parsed.display);
    if (!ok) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? "Copiado" : `Copiar "${parsed.display}"`}
      aria-label={copied ? "Referência copiada" : `Copiar referência: ${parsed.display}`}
      className={cn(base, copyTone)}
    >
      {copied ? (
        <Check size={11} className="shrink-0 text-green-600 dark:text-green-400" />
      ) : (
        <Copy size={11} className="shrink-0" />
      )}
      <span className="truncate">{parsed.display}</span>
    </button>
  );
}
