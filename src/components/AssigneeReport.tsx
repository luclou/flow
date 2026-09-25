import React, { useMemo, useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { Contact, List, Task } from "@/src/types";
import { buildAssigneeReport, reportFilename } from "@/src/lib/assignee-report";
import { downloadMarkdown } from "@/src/lib/markdown-export";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/src/components/ui/dialog";
import { Button } from "@/src/components/ui/button";
import { copyToClipboard } from "@/src/lib/utils";

/**
 * A listagem das tarefas de uma pessoa, pronta a copiar.
 *
 * O texto é mostrado tal e qual como vai ser copiado — num `<pre>` e não numa
 * caixa de edição. Assim o que se vê é o que sai, e continua a poder
 * seleccionar-se um pedaço à mão quando só se quer parte dele.
 *
 * O botão de copiar existe porque seleccionar trinta linhas com o rato dentro
 * de uma janela com barra de deslocamento é das coisas mais irritantes que há.
 */
export const AssigneeReport: React.FC<{
  contact: Contact | null;
  /** Todas as tarefas já decifradas — a filtragem por pessoa é feita aqui. */
  tasks: Task[];
  subtasksByParent: Map<string, Task[]>;
  lists: List[];
  onClose: () => void;
}> = ({ contact, tasks, subtasksByParent, lists, onClose }) => {
  const [copied, setCopied] = useState(false);

  const text = useMemo(() => {
    if (!contact) return "";
    return buildAssigneeReport({
      contact,
      tasks: tasks.filter((t) => t.assigneeId === contact.id),
      subtasksByParent,
      lists,
    });
  }, [contact, tasks, subtasksByParent, lists]);

  const copy = async () => {
    // `copyToClipboard` e não `navigator.clipboard` directo: este último é
    // `undefined` sobre http simples, que é como a app é aberta na LAN.
    if (!(await copyToClipboard(text))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Dialog open={!!contact} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Tarefas de {contact?.name}</DialogTitle>
        </DialogHeader>

        <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
          {text}
        </pre>

        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => contact && downloadMarkdown(reportFilename(contact), text)}
            className="gap-1.5"
          >
            <Download size={14} /> Guardar
          </Button>
          <Button size="sm" onClick={copy} className="gap-1.5">
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copiado" : "Copiar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
