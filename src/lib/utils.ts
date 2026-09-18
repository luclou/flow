import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Copy text, falling back to the legacy `execCommand` path.
 * `navigator.clipboard` only exists in a secure context, and the app is also
 * reached over plain http on the LAN (http://192.168.1.132:3000), where the
 * modern API is simply undefined.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission denied or blocked — try the fallback below.
  }

  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    // Off-screen, but not display:none — the selection has to be real.
    el.style.cssText = "position:fixed;top:-9999px;opacity:0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

/** A bare domain with a path/query but no scheme — `exemplo.pt`, `mail.google.com/u/0`.
 *  Deliberately strict: no whitespace anywhere, and the last label must be
 *  alphabetic, so an email subject like "contrato v2.0 final" stays text. */
const BARE_DOMAIN = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)*\.[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i;

/** Extensions that read as a filename, not a host. `.zip` and `.mov` really are
 *  TLDs, but "fatura.zip" as a task reference means a file every time — and
 *  guessing wrong here opens a browser tab at a domain the user never meant.
 *  Only consulted when there is no scheme and no path to disambiguate. */
const FILE_EXTENSION =
  /\.(pdf|zip|rar|7z|gz|tgz|tar|bz2|xz|docx?|xlsx?|pptx?|txt|csv|rtf|odt|ods|png|jpe?g|gif|webp|svg|heic|mp[34]|mov|avi|mkv|wav|eml|msg|exe|dmg|pkg|iso|json|xml|ya?ml|log|bak)$/i;

export type ParsedReference =
  | { kind: "url"; href: string; display: string }
  /** Um esquema de aplicação — obsidian://, message://, zotero://. Abre-se como
   *  uma ligação, mas na mesma janela: um `target="_blank"` para um esquema que
   *  o browser entrega ao sistema deixava para trás um separador em branco. */
  | { kind: "app"; href: string; display: string }
  | { kind: "text"; display: string };

/**
 * Esquemas que nunca viram ligação, por muito que se pareçam com uma. Os três
 * executam código a partir de um href, e o campo referência é texto livre —
 * basta colar a coisa errada. Tudo o resto passa: é uma app pessoal e o valor
 * de abrir o Obsidian, o Mail ou o Zotero com um clique é real.
 */
const DANGEROUS_SCHEMES = /^(?:javascript|data|vbscript):/i;
/** `obsidian:`, `message:`, `x-devonthink-item:` — letra, depois o que a norma permite. */
const APP_SCHEME = /^([a-z][a-z0-9+.-]*):\/\/?\S/i;

/**
 * Classify a task's `reference` so the UI knows what a click should do: open a
 * link, or copy the text. Anything that is not confidently a URL is text —
 * copying the wrong thing is recoverable, navigating somewhere unexpected is not.
 */
export function parseReference(raw: string | null | undefined): ParsedReference | null {
  const value = (raw ?? "").trim();
  if (!value) return null;

  if (DANGEROUS_SCHEMES.test(value)) return { kind: "text", display: value };

  // Esquemas de aplicação antes do resto: `obsidian://open?vault=...` não é
  // http, não é um domínio nu, e sem isto caía em texto e só dava para copiar.
  const appMatch = !/^https?:/i.test(value) && APP_SCHEME.exec(value);
  if (appMatch) {
    return { kind: "app", href: value, display: appMatch[1].toLowerCase() };
  }

  let href: string | null = null;
  if (/^https?:\/\//i.test(value)) {
    href = value;
  } else if (BARE_DOMAIN.test(value)) {
    // A path settles it — "exemplo.pt/fatura.pdf" is a link to a file, while a
    // bare "fatura.pdf" is a filename. Only the pathless form is ambiguous.
    const hasPath = /[/?#]/.test(value);
    if (hasPath || !FILE_EXTENSION.test(value)) href = `https://${value}`;
  }

  if (href) {
    try {
      const url = new URL(href);
      // Show the host rather than the full URL: a chip on a task row has no
      // room for a query string, and the host is what identifies the target.
      const display = url.hostname.replace(/^www\./, "");
      return { kind: "url", href: url.href, display };
    } catch {
      // Fall through — an unparseable "URL" is just text.
    }
  }

  return { kind: "text", display: value };
}
