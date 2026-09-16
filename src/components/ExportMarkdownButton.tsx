import React from "react";
import { Check, Download, Loader2 } from "lucide-react";
import { List } from "@/src/types";
import { useMarkdownExport } from "@/src/lib/use-markdown-export";
import { cn } from "@/src/lib/utils";

/**
 * Descarrega o espaço aberto em Markdown, a partir do cabeçalho. A mesma acção
 * existe no menu de cada espaço na barra lateral — ver useMarkdownExport, onde
 * vive a lógica que os dois partilham.
 */
export const ExportMarkdownButton: React.FC<{ list: List }> = ({ list }) => {
  const { state, run } = useMarkdownExport(list);

  return (
    <button
      type="button"
      onClick={run}
      disabled={state === "working"}
      title={`Exportar "${list.name}" em Markdown`}
      aria-label={`Exportar "${list.name}" em Markdown`}
      className={cn(
        "flex h-8 w-8 items-center justify-center rounded-lg border transition-colors",
        "border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60",
        "dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-50",
      )}
    >
      {state === "working" ? (
        <Loader2 size={14} className="animate-spin" />
      ) : state === "done" ? (
        <Check size={14} className="text-green-600 dark:text-green-400" />
      ) : (
        <Download size={14} />
      )}
    </button>
  );
};
