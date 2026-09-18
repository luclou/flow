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
    "max-w-[9rem] flex items-center gap-1 text-2xs text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 rounded outline-none focus-visible:ring-2 focus-visible:ring-blue-400",
    className,
  );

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
        className={base}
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
        className={base}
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
      className={base}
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
