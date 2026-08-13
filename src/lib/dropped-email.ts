/**
 * Reading an email out of a drop.
 *
 * A saved .eml file is the best case: postal-mime parses it in full. But
 * dragging a message straight out of Outlook on Windows never produces one —
 * Outlook offers the message as a Windows "virtual file" plus text/html and
 * text/plain, and the browser exposes no .eml in dataTransfer.files. This
 * module reads whatever did arrive so the drop still becomes a task.
 */

export interface DropPayload {
  files: File[];
  /** Entries for virtual (promised) files, which never appear in `files`. */
  entries: FileSystemEntry[];
  text: string;
  html: string;
  types: string[];
}

/**
 * Capture everything the drop carries, synchronously.
 *
 * This MUST run before the handler awaits anything: the browser neuters the
 * DataTransfer as soon as the event handler yields, after which getData()
 * returns "" and items is empty. Files already extracted stay readable.
 */
export const readDropPayload = (dt: DataTransfer): DropPayload => {
  const entries: FileSystemEntry[] = [];
  try {
    for (const item of Array.from(dt.items || [])) {
      if (item.kind !== "file") continue;
      const entry = item.webkitGetAsEntry?.();
      if (entry) entries.push(entry);
    }
  } catch {
    // webkitGetAsEntry is best-effort; the text formats below still apply.
  }

  return {
    files: Array.from(dt.files || []),
    entries,
    text: dt.getData("text/plain") || "",
    html: dt.getData("text/html") || "",
    types: Array.from(dt.types || []),
  };
};

/** FileSystemFileEntry.file() is callback-based; make it awaitable. */
export const entryToFile = (entry: FileSystemEntry): Promise<File | null> =>
  new Promise((resolve) => {
    if (!entry.isFile) return resolve(null);
    (entry as FileSystemFileEntry).file(
      (file) => resolve(file),
      () => resolve(null),
    );
  });

export const htmlToText = (html: string): string => {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.body?.textContent?.replace(/ /g, " ") ?? "";
};

export interface ParsedEmailText {
  title: string;
  description: string;
  fromName?: string;
  fromAddress?: string;
}

// Outlook prefixes a dragged or copied message with a header block, localised
// to the client's language. These are the two that matter here.
const SUBJECT_LABELS = ["subject", "assunto"];
const FROM_LABELS = ["from", "de"];
const HEADER_LABELS = [...SUBJECT_LABELS, ...FROM_LABELS, "sent", "enviada", "enviado", "to", "para", "cc", "bcc"];

const labelOf = (line: string): { label: string; value: string } | null => {
  const m = /^\s*([A-Za-zÀ-ÿ-]+)\s*:\s*(.*)$/.exec(line);
  return m ? { label: m[1].toLowerCase(), value: m[2].trim() } : null;
};

/** "Maria Silva <maria@exemplo.pt>" or a bare address. */
const parseSender = (value: string) => {
  const angled = /^(.*?)\s*<([^>]+)>\s*$/.exec(value);
  if (angled) {
    return { fromName: angled[1].replace(/^["']|["']$/g, "").trim() || undefined, fromAddress: angled[2].trim() };
  }
  const bare = /[^\s<>()[\],;:]+@[^\s<>()[\],;:]+\.[A-Za-z]{2,}/.exec(value);
  return bare
    ? { fromName: value.replace(bare[0], "").trim() || undefined, fromAddress: bare[0] }
    : { fromName: value || undefined, fromAddress: undefined };
};

/**
 * Turn the text of a dragged message into a task. Uses the header block when
 * Outlook includes one; otherwise the first line becomes the title.
 */
export const parseEmailText = (raw: string): ParsedEmailText | null => {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const nonEmpty = lines.filter((l) => l.trim());
  if (nonEmpty.length === 0) return null;

  let title = "";
  let sender: { fromName?: string; fromAddress?: string } = {};
  let bodyStart = 0;

  // The block only counts if it sits at the top: scanning further would pick up
  // "De:" from a quoted reply further down.
  for (let i = 0; i < Math.min(lines.length, 12); i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const parsed = labelOf(line);
    if (!parsed || !HEADER_LABELS.includes(parsed.label)) break;

    if (SUBJECT_LABELS.includes(parsed.label)) title = parsed.value;
    if (FROM_LABELS.includes(parsed.label) && parsed.value) sender = parseSender(parsed.value);
    bodyStart = i + 1;
  }

  const body = lines
    .slice(bodyStart)
    .map((l) => l.trim())
    .filter(Boolean);

  if (!title) {
    // No header block: the first line is the closest thing to a subject.
    title = body.shift() ?? nonEmpty[0];
  }

  title = title.trim().slice(0, 200);
  if (!title) return null;

  return {
    title,
    description: body.slice(0, 10).join("\n"),
    ...sender,
  };
};

/** Outlook names a saved message after its subject, so the filename is a title. */
export const titleFromFilename = (name: string) =>
  name.replace(/\.(eml|msg)$/i, "").replace(/_/g, " ").trim();
