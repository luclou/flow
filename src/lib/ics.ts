/**
 * O calendário das tarefas em formato iCalendar (RFC 5545), para o Outlook, o
 * Google ou o iPhone subscreverem. Corre no servidor (rota /cal/<chave>.ics).
 *
 * Tudo em eventos de DIA INTEIRO: a Flow guarda o dia em que uma tarefa está
 * planeada, não a hora, e inventar uma hora punha-a a ocupar a agenda numa
 * reunião que não existe. Pela mesma razão vão como "livre" (TRANSP), para não
 * marcarem o dia todo como ocupado a quem vê a disponibilidade.
 */

export type IcsTask = {
  id: string;
  title: string;
  dueDate: number | null;
  deadline: number | null;
  listId: string;
  listName: string | null;
  listSlug: string | null;
};

// O dia de uma data vê-se no fuso de quem usa a Flow, e não no do servidor:
// uma tarefa planeada à meia-noite de Lisboa é, em UTC, ainda o dia anterior
// durante o verão.
const TZ = process.env.FLOW_TZ || "Europe/Lisbon";
const dayParts = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

const icsDate = (ms: number) => dayParts.format(ms).replaceAll("-", "");

// O dia seguinte, para o DTEND (que é exclusivo). Conta-se no calendário e
// não somando 24h, que falharia nos dias de mudança de hora.
const nextDay = (yyyymmdd: string) => {
  const d = new Date(Date.UTC(+yyyymmdd.slice(0, 4), +yyyymmdd.slice(4, 6) - 1, +yyyymmdd.slice(6, 8) + 1));
  return d.toISOString().slice(0, 10).replaceAll("-", "");
};

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

// Vírgulas, pontos e vírgulas e quebras de linha têm significado no formato.
const escapeText = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// Linhas com mais de 75 bytes dobram-se (continuação começa por um espaço).
// Conta-se em bytes UTF-8 e corta-se só entre caracteres, senão um acento
// partido ao meio estragava o título.
const fold = (line: string) => {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    const limit = out.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n ");
};

const taskPath = (t: IcsTask) => {
  if (t.listId === "inbox") return "/inbox";
  if (t.listSlug === "principal" || t.listSlug === "backlog" || t.listSlug === "um-dia") return `/${t.listSlug}`;
  return `/list/${t.listId}`;
};

export const buildIcs = (
  tasks: IcsTask[],
  { origin, deadlines, host, now = Date.now() }: { origin: string; deadlines: boolean; host: string; now?: number },
) => {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Flow//Tarefas//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Flow",
    `X-WR-TIMEZONE:${TZ}`,
    // Um pedido para atualizar de hora a hora. O Outlook e o Google decidem
    // por si e costumam demorar mais, mas os que respeitam isto ficam frescos.
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];

  const event = (uid: string, ms: number, summary: string, t: IcsTask) => {
    const day = icsDate(ms);
    const url = `${origin}${taskPath(t)}?tarefa=${encodeURIComponent(t.id)}`;
    const where = t.listId === "inbox" ? "Entrada" : t.listName || "Flow";
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}@${host}`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${day}`,
      `DTEND;VALUE=DATE:${nextDay(day)}`,
      `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText(`${where}\nAbrir na Flow: ${url}`)}`,
      `URL:${url}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  };

  for (const t of tasks) {
    const title = t.title || "Sem título";
    if (t.dueDate != null) event(`${t.id}-planeada`, t.dueDate, title, t);
    // O prazo distingue-se pela palavra, não por cor: num calendário alheio
    // não mandamos nas cores.
    if (deadlines && t.deadline != null) event(`${t.id}-prazo`, t.deadline, `Prazo: ${title}`, t);
  }

  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
};
