import React from "react";
import { parseReference } from "@/src/lib/utils";

/**
 * Texto corrido com as ligações que contém tornadas clicáveis.
 *
 * Para os sítios onde o texto é MOSTRADO e não editado — o corpo de um
 * comentário, por exemplo. Num `<textarea>` isto não se pode fazer, porque uma
 * caixa de edição não aceita marcação lá dentro; aí a saída é listar as
 * ligações ao lado (ver a descrição em TaskDetails).
 *
 * Cada candidato passa pelo `parseReference`, e não por um teste próprio, para
 * a regra de segurança viver num sítio só: `javascript:`, `data:` e `vbscript:`
 * ficam texto, aqui como em qualquer outro campo.
 */

/** http(s) e esquemas de aplicação. Pára nos delimitadores que fecham um url. */
const URL_IN_TEXT = /[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`\]}]+/gi;

/** Pontuação final não faz parte do endereço: "vê em exemplo.pt." acaba no `t`. */
const trimTrailing = (s: string): string => s.replace(/[.,;:!?)]+$/, "");

export const LinkedText: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let key = 0;

  for (const match of text.matchAll(URL_IN_TEXT)) {
    const raw = trimTrailing(match[0]);
    const parsed = parseReference(raw);
    // `text` aqui quer dizer "não é uma ligação de confiança" — segue como
    // texto simples, sem href nenhum.
    if (!parsed || parsed.kind === "text") continue;

    const at = match.index ?? 0;
    if (at > cursor) parts.push(text.slice(cursor, at));
    parts.push(
      <a
        key={key++}
        href={parsed.href}
        // Um esquema de aplicação abre na mesma janela: o browser entrega-o ao
        // sistema e um _blank deixava para trás um separador em branco.
        {...(parsed.kind === "url" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        onClick={(e) => e.stopPropagation()}
        className="text-blue-600 underline underline-offset-2 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
      >
        {raw}
      </a>,
    );
    cursor = at + raw.length;
  }

  if (cursor < text.length) parts.push(text.slice(cursor));
  return <span className={className}>{parts}</span>;
};

/** As ligações presentes num texto, sem repetições e pela ordem em que surgem. */
export const linksIn = (text: string): { href: string; display: string; kind: "url" | "app" }[] => {
  const seen = new Set<string>();
  const out: { href: string; display: string; kind: "url" | "app" }[] = [];
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const parsed = parseReference(trimTrailing(match[0]));
    if (!parsed || parsed.kind === "text" || seen.has(parsed.href)) continue;
    seen.add(parsed.href);
    out.push({ href: parsed.href, display: parsed.display, kind: parsed.kind });
  }
  return out;
};
