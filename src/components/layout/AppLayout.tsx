import React, { Suspense, useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Inbox, Sun, CalendarDays, Search, Plus, Clock, Download, Loader2, List as ListIcon, Columns, Settings2, Menu, X, Hash, BookUser, Mail, Tags, ShieldCheck, LogOut, Check, Moon, Monitor, MoreHorizontal, Pencil, Trash2, FileClock, Lock, PieChart, Shapes, Timer, Target } from "lucide-react";
import { SearchPalette } from "../SearchPalette";
import { FocusHost } from "../FocusMode";
import { UndoToastHost } from "../UndoToast";
import { APP_VERSION } from "@/src/lib/changelog";
import { readDropPayload, entryToFile, htmlToText, parseEmailText, titleFromFilename, type ParsedEmailText } from "@/src/lib/dropped-email";
import { useAuth } from "@/src/lib/auth-provider";
import { subscribeToLists, subscribeToTasks, subscribeToSubtasks, createContact, createTask, getContactByEmail, createList, updateList, countListTasks } from "@/src/lib/api";
import { deleteSpaceWithContents } from "@/src/lib/move-space";
import { List, Task } from "@/src/types";
import { Button } from "../ui/button";
import { cn } from "@/src/lib/utils";
import { Logo } from "../ui/logo";
import { PlanSummary } from "../PlanningBar";
import { ConnectionBar } from "../ConnectionBar";
import { QuickAddTask } from "../QuickAddTask";
import { GoalPrompt } from "../GoalPrompt";
import { ExportMarkdownButton } from "../ExportMarkdownButton";
import { useMarkdownExport } from "@/src/lib/use-markdown-export";
import { dayProgress, todayStart } from "@/src/lib/planning";
import { groupByParent } from "@/src/components/SubtaskHint";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "../ui/dropdown-menu";
import { useTheme, Theme } from "@/src/lib/theme-provider";
import { useEncryption } from "@/src/lib/encryption-provider";
import { setupEncryption } from "@/src/lib/crypto";

const THEME_OPTIONS: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Escuro", icon: Moon },
  { value: "system", label: "Sistema", icon: Monitor },
];

interface AppLayoutProps {
  children: React.ReactNode;
}

export const AppLayout: React.FC<AppLayoutProps> = ({ children }) => {
  const [lists, setLists] = useState<List[]>([]);
  // O resumo do dia vive no cabeçalho, que está montado em todos os ecrãs, por
  // isso custa um poller permanente. É o preço de ter o indicador sempre à
  // vista, que é o requisito; a resposta é pequena (as pendentes mais as
  // concluídas de hoje).
  const [todayTasks, setTodayTasks] = useState<Task[]>([]);
  // As subtarefas são precisas aqui pela mesma razão que no Hoje: uma tarefa
  // planeada conta com uma subtarefa feita, e sem elas este resumo diria um
  // número diferente do que a vista mostra a dois cliques de distância.
  const [todaySubtasks, setTodaySubtasks] = useState<Task[]>([]);
  const { user, isAdmin, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  // Start collapsed on phones (drawer); on md+ the sidebar is always shown via md:translate-x-0.
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isNewListDialogOpen, setIsNewListDialogOpen] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [newListType, setNewListType] = useState<"list" | "kanban">("list");
  const [newListEncrypted, setNewListEncrypted] = useState(false);
  const [newListPassphrase, setNewListPassphrase] = useState("");
  const [newListPassphraseConfirm, setNewListPassphraseConfirm] = useState("");
  const [isCreatingList, setIsCreatingList] = useState(false);
  const { registerKey, getKey } = useEncryption();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [dropMessage, setDropMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  // Dragging inside the app (selected text, a link) must not raise the drop overlay.
  const internalDrag = useRef(false);
  const [listToDelete, setListToDelete] = useState<List | null>(null);
  const [listTaskCount, setListTaskCount] = useState<number | null>(null);
  const [isDeletingList, setIsDeletingList] = useState(false);

  // The confirmation has to say how much is at stake, so count before asking.
  useEffect(() => {
    if (!listToDelete) { setListTaskCount(null); return; }
    let cancelled = false;
    countListTasks(listToDelete.id)
      .then(count => { if (!cancelled) setListTaskCount(count); })
      .catch(() => { if (!cancelled) setListTaskCount(null); });
    return () => { cancelled = true; };
  }, [listToDelete]);

  const handleRenameList = (id: string, name: string) => {
    setLists(prev => prev.map(l => (l.id === id ? { ...l, name } : l)));
    updateList(id, { name }).catch(console.error);
  };

  const deleteNeedsUnlock = !!listToDelete?.encrypted && !getKey(listToDelete.id);

  const handleDeleteList = async (tasksMode: "move" | "delete") => {
    const target = listToDelete;
    if (!target) return;
    setIsDeletingList(true);
    try {
      await deleteSpaceWithContents(target.id, tasksMode, getKey(target.id));
      setLists(prev => prev.filter(l => l.id !== target.id));
      setListToDelete(null);
      // Staying on /list/<deleted> would leave the router waiting forever.
      if (location.pathname === `/list/${target.id}`) navigate("/inbox");
      notify("ok", tasksMode === "move"
        ? `Projeto “${target.name}” eliminado. As tarefas estão na Entrada.`
        : `Projeto “${target.name}” eliminado com as suas tarefas.`);
    } catch (err) {
      console.error("Falhou a eliminar o espaço", err);
      notify("error", "Não consegui eliminar o projeto.");
    } finally {
      setIsDeletingList(false);
    }
  };

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") setSidebarOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [sidebarOpen]);

  // ⌘K / Ctrl+K opens search from anywhere, the shortcut the sidebar advertises.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setIsSearchOpen(open => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (user) {
      return subscribeToLists(setLists);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      return subscribeToTasks("today", setTodayTasks);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      return subscribeToSubtasks("today", setTodaySubtasks);
    }
  }, [user]);

  // Switch a workspace between list/kanban instantly: update the header state
  // locally and tell the WorkspaceRouter (which renders the view) right away,
  // instead of waiting up to 5s for the next poll. Then persist to the server.
  // The write barrier in api.ts keeps an in-flight poll from undoing this.
  const setViewType = (id: string, viewType: "list" | "kanban") => {
    setLists(prev => prev.map(l => (l.id === id ? { ...l, viewType } : l)));
    window.dispatchEvent(new CustomEvent("flow:viewtype", { detail: { id, viewType } }));
    updateList(id, { viewType }).catch(console.error);
  };

  // Definições e Administração ficam só no menu do avatar: estavam nos dois
  // sítios, e a barra lateral é para onde se trabalha, não para a configuração.
  // Principal, Backlog e Um dia/Talvez vêm da base de dados mas comportam-se
  // como elementos da aplicação: entram no grupo de topo, entre "Hoje" e
  // "Roda", e não no grupo dos projetos.
  // Ordem fixa, e não a de criação: um espaço adoptado pelo nome pode ter
  // sido criado antes do Principal, e saltava-lhe à frente.
  const SYSTEM_ORDER = ["principal", "backlog", "um-dia"];
  const systemLists = lists
    .filter(l => !!l.slug)
    .sort((a, b) => SYSTEM_ORDER.indexOf(a.slug!) - SYSTEM_ORDER.indexOf(b.slug!));
  const projectLists = lists.filter(l => l.id !== "inbox" && !l.slug);

  // Superfícies de trabalho diário primeiro, referência depois. Principal e
  // Backlog entram entre umas e outras, que é onde pertencem: são para
  // trabalhar, não para consultar.
  const navDaily = [
    { name: "Entrada", path: "/inbox", icon: Inbox },
    { name: "Hoje", path: "/today", icon: Sun },
    { name: "Calendário", path: "/calendario", icon: CalendarDays },
  ];
  const navReference = [
    { name: "Roda", path: "/roda", icon: PieChart },
    { name: "Diretório", path: "/contacts", icon: BookUser },
    { name: "Etiquetas", path: "/labels", icon: Tags },
    { name: "Objetivos", path: "/objetivos", icon: Target },
    { name: "Áreas", path: "/areas", icon: Shapes },
    { name: "Blocos", path: "/blocos", icon: Clock },
  ];
  const navItems = [...navDaily, ...navReference];

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (internalDrag.current) return;
    // Outlook does not announce "Files" when a message is dragged from the app —
    // it offers the message as text/html and text/plain — so keying the overlay
    // on "Files" alone left the user with no target to aim at.
    const types = e.dataTransfer.types;
    if (types.includes("Files") || types.includes("text/html") || types.includes("text/plain")) {
      setIsDraggingFile(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    // dragleave also fires when the pointer crosses into a child element, which
    // made the overlay flicker on and off across the whole app.
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDraggingFile(false);
  };

  const notify = (tone: "ok" | "error", text: string) => {
    setDropMessage({ tone, text });
    window.setTimeout(() => setDropMessage(null), 6000);
  };

  const createTaskFromEmail = async ({ title, description, fromName, fromAddress }: ParsedEmailText) => {
    let requesterId: string | null = null;
    const address = fromAddress?.trim().toLowerCase();
    if (address) {
      const name = fromName || address;
      const existing = await getContactByEmail(address);
      const contact = existing ?? await createContact({
        name,
        email: address,
        avatarUrl: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}&backgroundColor=e0e7ff&textColor=4338ca`,
      });
      requesterId = contact.id;
    }

    await createTask({
      title: title || "Sem assunto",
      description,
      requesterId,
      // Keep the subject as the reference so the original message stays findable
      // even if the task title is later rewritten.
      reference: title || undefined,
      listId: location.pathname.startsWith("/list/") ? location.pathname.split("/")[2] : "inbox",
    });
  };

  const createTaskFromEml = async (file: File) => {
    // Carregado só quando se larga um .eml: é pesado e quase nunca preciso.
    const { default: PostalMime } = await import("postal-mime");
    const mail = await new PostalMime().parse(file);
    const body = mail.text || htmlToText(mail.html || "");
    await createTaskFromEmail({
      title: mail.subject || titleFromFilename(file.name) || "Sem assunto",
      description: body.split("\n").map(l => l.trim()).filter(Boolean).slice(0, 10).join("\n"),
      fromName: mail.from?.name,
      fromAddress: mail.from?.address,
    });
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);

    // A drag that started inside the app is never an incoming email: it is the
    // wheel's tray handing a task id to a cell, or similar. handleDragOver
    // already skipped those, but this handler used to reset the flag and carry
    // on regardless, so a native internal drag still created a junk task named
    // after whatever it was carrying. It only stayed hidden because the kanban
    // drags with mouse events and never fires a native drop.
    const wasInternal = internalDrag.current;
    internalDrag.current = false;
    if (wasInternal) return;

    // Read everything up front: the browser neuters the DataTransfer the moment
    // this handler awaits, and getData() then returns "".
    const payload = readDropPayload(e.dataTransfer);

    const emls = payload.files.filter(f => /\.eml$/i.test(f.name));

    // Outlook on Windows hands the browser a promised ("virtual") file rather
    // than a real one, so it never reaches dataTransfer.files. Chromium exposes
    // those through webkitGetAsEntry.
    if (emls.length === 0 && payload.entries.length > 0) {
      for (const entry of payload.entries) {
        const file = await entryToFile(entry);
        if (file && /\.(eml|msg)$/i.test(file.name)) emls.push(file);
      }
    }

    let created = 0;
    const fail = (label: string, err: any) => {
      console.error("Falhou a importar", label, err);
      notify("error", `Não consegui importar "${label}": ${err?.message || "erro desconhecido"}`);
    };

    for (const file of emls.filter(f => /\.eml$/i.test(f.name))) {
      try {
        await createTaskFromEml(file);
        created++;
      } catch (err) { fail(file.name, err); }
    }

    // Nothing parseable arrived as a file: fall back to the message text, which
    // is what Outlook actually puts on the drop. Its header block carries the
    // subject and sender, so the task still comes out complete.
    if (created === 0) {
      const text = payload.text || htmlToText(payload.html);
      const parsed = text ? parseEmailText(text) : null;
      if (parsed) {
        try {
          await createTaskFromEmail(parsed);
          created++;
        } catch (err) { fail(parsed.title, err); }
      }
    }

    // Last resort: a saved .msg. Its format is not readable here, but Outlook
    // names the file after the subject, so the title survives.
    if (created === 0) {
      const msg = payload.files.find(f => /\.msg$/i.test(f.name)) ?? emls.find(f => /\.msg$/i.test(f.name));
      if (msg) {
        try {
          await createTaskFromEmail({ title: titleFromFilename(msg.name), description: "" });
          created++;
          notify("ok", "Tarefa criada a partir do nome do ficheiro .msg — o corpo do email não é legível neste formato.");
          return;
        } catch (err) { fail(msg.name, err); }
      }
    }

    if (created > 0) {
      notify("ok", created === 1 ? "Tarefa criada a partir do email." : `${created} tarefas criadas a partir dos emails.`);
      return;
    }

    if (payload.files.length > 0) {
      notify("error", `Não consegui ler nada de utilizável em "${payload.files[0].name}".`);
      return;
    }

    // The new Outlook for Windows (the WebView2-based redesign) doesn't put
    // readable text/html or text/plain on the drag at all — dragging out of it
    // only ever offers its own internal row marker plus Chromium's cross-process
    // placeholder, neither of which carry the message. Classic Outlook and
    // Outlook on the Web both still offer real content, so say so instead of
    // leaving "não recebi nada" to look like a Flow bug.
    if (payload.types.some(t => t === "maillistrow" || t.startsWith("chromium/x-drag-id"))) {
      notify("error", "O Outlook novo não deixa arrastar o conteúdo do email para fora dele. Tenta a partir do Outlook na Web, ou grava o email como ficheiro (.eml) e arrasta esse.");
      return;
    }

    // Listing the formats turns "não funciona" into something diagnosable.
    notify("error", `Não recebi nada que conseguisse ler${payload.types.length ? ` (o que chegou: ${payload.types.join(", ")})` : ""}.`);
  };

  // As vistas em lista põem o título no próprio conteúdo (ListView), alinhado
  // com as tarefas; aí a barra de cima cala o nome, para não o dizer duas
  // vezes. O quadro, o calendário e o resto continuam a tê-lo cá em cima.
  const routeList = location.pathname.startsWith("/list/")
    ? lists.find(l => l.id === location.pathname.split("/")[2])
    : lists.find(l => l.slug && location.pathname === `/${l.slug}`);
  const titleInContent =
    location.pathname === "/inbox" || location.pathname === "/today" || location.pathname === "/planear" ||
    (!!routeList && routeList.viewType !== "kanban");

  return (
    <div
      className="flex h-dvh w-full bg-white text-[#1a1a1a] dark:bg-slate-950 dark:text-slate-50 font-sans overflow-hidden relative"
      onDragStart={() => { internalDrag.current = true; }}
      onDragEnd={() => { internalDrag.current = false; }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDraggingFile && (
        <div className="absolute inset-x-0 inset-y-0 z-50 bg-blue-500/10 backdrop-blur-sm border-4 border-dashed border-blue-400 m-4 rounded-3xl flex items-center justify-center pointer-events-none">
          <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-xl flex flex-col items-center gap-4 animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 bg-blue-50 text-blue-500 dark:bg-blue-500/10 dark:text-blue-400 rounded-full flex items-center justify-center">
              <Mail size={32} />
            </div>
            <div className="text-center">
              <h3 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50 mb-1">Largar email aqui</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">Iremos criar uma tarefa automaticamente.</p>
            </div>
          </div>
        </div>
      )}
      {/* Backdrop (mobile only): tap to close the drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 backdrop-blur-[1px] md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } fixed inset-y-0 z-40 w-64 bg-slate-50 dark:bg-slate-900 flex flex-col justify-between pb-8 pr-6 pt-[max(2rem,env(safe-area-inset-top))] pl-[max(1.5rem,env(safe-area-inset-left))] transition-transform duration-300 md:relative md:translate-x-0`}
      >
        <div className="space-y-8">
          <div>
            <div className="flex items-center justify-between mb-8">
              <Logo className="w-8 h-8" textClassName="text-xl" />
              <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setSidebarOpen(false)}>
                <X size={18} />
              </Button>
            </div>
        
            <nav className="space-y-1">
              {navDaily.map((item) => {
                const isActive = location.pathname === item.path;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                      isActive
                        ? "bg-slate-200/70 font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-50"
                        : "text-slate-600 hover:bg-slate-200/40 dark:text-slate-400 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <item.icon size={18} className={isActive ? "text-slate-900 dark:text-slate-50" : "text-slate-400 dark:text-slate-500"} />
                    {item.name}
                  </Link>
                );
              })}
              {/* Com o menu, mas sem eliminar: mudar nome e alternar
                  lista/quadro continuam a fazer sentido num espaço fixo. */}
              {systemLists.map((list) => (
                <WorkspaceRow
                  key={list.id}
                  list={list}
                  to={`/${list.slug}`}
                  canDelete={false}
                  isActive={location.pathname === `/${list.slug}`}
                  onNavigate={() => setSidebarOpen(false)}
                  onRename={(name) => handleRenameList(list.id, name)}
                  onRequestDelete={() => {}}
                />
              ))}
              {navReference.map((item) => {
                const isActive = location.pathname === item.path;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                      isActive
                        ? "bg-slate-200/70 font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-50"
                        : "text-slate-600 hover:bg-slate-200/40 dark:text-slate-400 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <item.icon size={18} className={isActive ? "text-slate-900 dark:text-slate-50" : "text-slate-400 dark:text-slate-500"} />
                    {item.name}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div>
            <div className="ui-eyebrow mb-4 flex items-center justify-between px-2 group">
              <span>Projetos</span>
              <Button 
                variant="ghost" 
                size="icon" 
                className="h-5 w-5 opacity-0 group-hover:opacity-100"
                onClick={() => setIsNewListDialogOpen(true)}
              >
                <Plus size={14} />
              </Button>
            </div>
            <div className="space-y-1">
              {projectLists.map((list) => (
                <WorkspaceRow
                  key={list.id}
                  list={list}
                  isActive={location.pathname === `/list/${list.id}`}
                  onNavigate={() => setSidebarOpen(false)}
                  onRename={(name) => handleRenameList(list.id, name)}
                  onRequestDelete={() => setListToDelete(list)}
                />
              ))}
              {projectLists.length === 0 && (
                <p className="px-3 py-2 text-xs text-slate-400 dark:text-slate-500">Ainda não há projetos.</p>
              )}
            </div>
          </div>
        </div>
        <div className="border-t border-slate-200/70 dark:border-slate-800 pt-6 space-y-3">
          <button
            onClick={() => setIsSearchOpen(true)}
            className="flex items-center gap-2 text-xs text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300 transition-colors"
          >
            <Search size={14} />
            <span>Pesquisar</span>
            <kbd className="rounded border border-slate-200 px-1 font-sans text-2xs dark:border-slate-700">⌘K</kbd>
          </button>
          {/* Anunciado aqui, ao lado do ⌘K, porque um atalho que ninguém sabe
              que existe é o mesmo que não existir. Não é botão: a tecla é o
              ponto, e um botão a duplicá-la só faria pensar que era preciso. */}
          <p className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
            <Plus size={14} />
            <span>Nova tarefa</span>
            <kbd className="rounded border border-slate-200 px-1 font-sans text-2xs dark:border-slate-700">N</kbd>
          </p>
          {/* O temporizador é outra aplicação, servida em /2et pelo mesmo
              servidor. Abre em janela própria e não numa rota da Flow porque
              não é da Flow: não partilha estado, e uma janela pequena a um
              canto do ecrã é o que um temporizador serve para ser.

              O nome da janela ("2et") faz o browser reutilizá-la — carregar
              outra vez traz a que já está aberta para a frente, em vez de
              abrir uma segunda. */}
          <button
            onClick={() => {
              window.open("/2et/", "2et", "popup=yes,width=420,height=640");
              setSidebarOpen(false);
            }}
            className="flex items-center gap-2 text-xs text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300 transition-colors"
          >
            <Timer size={14} />
            <span>Temporizador</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Sem fio nem fundo próprio: a barra faz parte da folha. Separada
            dela, era mais uma faixa a dizer "aqui começa outra coisa" antes de
            se chegar ao trabalho. */}
        <header className="min-h-14 md:min-h-16 flex items-center justify-between gap-3 px-4 md:px-8 pt-[env(safe-area-inset-top)]">
          <div className="flex min-w-0 items-center gap-6">
            <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setSidebarOpen(true)} aria-label="Menu">
              <Menu size={18} />
            </Button>
            <div className="flex min-w-0 items-center gap-4">
              <h2 className={cn("text-lg font-semibold tracking-tight truncate", titleInContent && "sr-only")}>
                {location.pathname.startsWith('/list/')
                    ? lists.find(l => l.id === location.pathname.split('/')[2])?.name || "Quadro"
                    : lists.find(l => l.slug && location.pathname === `/${l.slug}`)?.name
                      || navItems.find(i => i.path === location.pathname)?.name
                      // O planeamento não está na barra lateral — é uma acção,
                      // não um sítio onde se fica —, por isso não vem dos
                      // navItems e cairia no "Flow" genérico.
                      || (location.pathname === "/planear" ? "Planear o dia" : null)
                      // As Definições vivem no menu da conta, não na barra.
                      || (location.pathname === "/settings" ? "Definições" : null)
                      || "Flow"
                }
              </h2>
              {/* No Hoje os números vivem no painel da própria vista, por isso
                  o cabeçalho cala-se para não os repetir. */}
              {location.pathname !== "/today" && (
                <PlanSummary progress={dayProgress(todayTasks, todayStart(), groupByParent(todaySubtasks))} className="hidden shrink-0 sm:flex" />
              )}
              {(() => {
                // Resolve por id em /list/<id> e por slug em /principal|/backlog,
                // senão os espaços do sistema ficavam sem alternador de vista.
                const currentList = location.pathname.startsWith('/list/')
                  ? lists.find(l => l.id === location.pathname.split('/')[2])
                  : lists.find(l => l.slug && location.pathname === `/${l.slug}`);
                if (!currentList) return null;
                return (
                  <div className="flex items-center gap-2">
                  <ExportMarkdownButton list={currentList} />
                  <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200/60 dark:border-slate-700/60">
                    <button
                      onClick={() => setViewType(currentList.id, "list")}
                      className={`p-1.5 rounded-md flex items-center justify-center transition-all ${currentList.viewType !== "kanban" ? "bg-white shadow-sm text-slate-800 dark:bg-slate-700 dark:text-slate-100" : "text-slate-500 hover:text-slate-700 hover:bg-slate-200/50 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-700/50"}`}
                      title="Vista de Lista"
                    >
                      <ListIcon size={14} />
                    </button>
                    <button
                      onClick={() => setViewType(currentList.id, "kanban")}
                      className={`p-1.5 rounded-md flex items-center justify-center transition-all ${currentList.viewType === "kanban" ? "bg-white shadow-sm text-slate-800 dark:bg-slate-700 dark:text-slate-100" : "text-slate-500 hover:text-slate-700 hover:bg-slate-200/50 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-700/50"}`}
                      title="Vista Kanban"
                    >
                      <Columns size={14} />
                    </button>
                  </div>
                  </div>
                );
              })()}
            </div>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setIsSearchOpen(true)} aria-label="Pesquisar">
              <Search size={18} />
            </Button>
            {/* Sem caixa: uma caixa de pesquisa vazia de 224px chamava mais a
                atenção do que o título da página. */}
            <button
              onClick={() => setIsSearchOpen(true)}
              className="hidden md:flex h-8 items-center gap-2 rounded-md px-2 text-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span>Pesquisar</span>
              <kbd className="rounded border border-slate-200 px-1 font-sans text-2xs text-slate-400 dark:border-slate-700 dark:text-slate-500">⌘K</kbd>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  aria-label="Conta"
                  className="ml-2 rounded-full transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
                >
                  {user?.photoURL ? (
                    <img src={user.photoURL} alt="" className="w-8 h-8 rounded-full border border-slate-200 object-cover shadow-sm bg-white dark:border-slate-700 dark:bg-slate-900" />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 shadow-sm flex items-center justify-center text-xs font-bold text-slate-700 uppercase dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300">
                      {user?.displayName ? user.displayName.charAt(0) : user?.email ? user.email.charAt(0) : "U"}
                    </div>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <div className="px-2 py-1.5">
                  {user?.displayName && (
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-50 truncate">{user.displayName}</div>
                  )}
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{user?.email || "Sessão iniciada"}</div>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/changelog" className="cursor-pointer">
                    <FileClock size={14} className="mr-2 text-slate-400 dark:text-slate-500" />
                    <span className="flex-1">Novidades</span>
                    <span className="ml-2 font-mono text-xs text-slate-400 dark:text-slate-500">v{APP_VERSION}</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/settings")}>
                  <Settings2 size={14} className="mr-2 text-slate-400 dark:text-slate-500" /> Definições
                </DropdownMenuItem>
                {isAdmin && (
                  <DropdownMenuItem onClick={() => navigate("/admin")}>
                    <ShieldCheck size={14} className="mr-2 text-slate-400 dark:text-slate-500" /> Administração
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Tema</DropdownMenuLabel>
                {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
                  <DropdownMenuItem key={value} onClick={() => setTheme(value)}>
                    <div className="flex w-full items-center justify-between">
                      <div className="flex items-center">
                        <Icon size={14} className="mr-2 text-slate-400 dark:text-slate-500" /> {label}
                      </div>
                      {theme === value && <Check size={14} className="text-blue-500" />}
                    </div>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={logout}
                  className="text-red-600 focus:text-red-700 focus:bg-red-50 dark:text-red-400 dark:focus:text-red-300 dark:focus:bg-red-500/10"
                >
                  <LogOut size={14} className="mr-2" /> Terminar sessão
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        {/* scrollbar-gutter stops the page jumping sideways when a task expands
            and the content outgrows the viewport. */}
        <div className={`flex-1 overflow-x-auto overflow-y-auto scroll-quiet [scrollbar-gutter:stable] relative pb-[env(safe-area-inset-bottom)] transition-colors ${
          "bg-white dark:bg-slate-950"
        }`}>
          {/* As vistas menos usadas chegam em ficheiros à parte (App.tsx);
              enquanto uma carrega, a barra lateral e o cabeçalho ficam. */}
          <Suspense fallback={null}>{children}</Suspense>
        </div>
      </main>

      <ConnectionBar />

      {dropMessage && (
        <div
          role="status"
          className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 z-[60] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 animate-in fade-in slide-in-from-bottom-2"
        >
          <div
            className={`flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${
              dropMessage.tone === "ok"
                ? "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                : "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
            }`}
          >
            <p className="flex-1 text-sm leading-relaxed">{dropMessage.text}</p>
            <button
              onClick={() => setDropMessage(null)}
              aria-label="Fechar aviso"
              className="shrink-0 opacity-60 transition-opacity hover:opacity-100"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      <SearchPalette open={isSearchOpen} onOpenChange={setIsSearchOpen} />
      <FocusHost />
      <UndoToastHost />
      <QuickAddTask />
      {/* Vive aqui, e não numa vista, porque a pergunta tem de aparecer venha
          o fecho do passo de onde vier. */}
      <GoalPrompt />

      <Dialog open={!!listToDelete} onOpenChange={(open) => !open && !isDeletingList && setListToDelete(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Eliminar projeto</DialogTitle>
          </DialogHeader>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            <span className="font-medium text-slate-900 dark:text-slate-50">{listToDelete?.name}</span>
            {listTaskCount === null && " — a contar as tarefas…"}
            {listTaskCount === 0 && " não tem tarefas. As suas secções serão eliminadas com ele."}
            {listTaskCount !== null && listTaskCount > 0 &&
              ` tem ${listTaskCount} ${listTaskCount === 1 ? "tarefa" : "tarefas"}. Escolha o que lhes acontece — as secções são eliminadas em qualquer dos casos.`}
          </p>
          {/* Para irem para a Entrada as tarefas têm de ser decifradas, e isso
              precisa da chave. Sem ela, oferecer o botão era prometer o que
              não se pode cumprir. */}
          {deleteNeedsUnlock && listTaskCount !== null && listTaskCount > 0 && (
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              É um espaço cifrado e está bloqueado. Para mover as tarefas para a Entrada, desbloqueie-o primeiro.
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setListToDelete(null)} disabled={isDeletingList}>Cancelar</Button>
            {listTaskCount !== null && listTaskCount > 0 && !deleteNeedsUnlock && (
              <Button variant="outline" onClick={() => handleDeleteList("move")} disabled={isDeletingList}>
                Mover tarefas para a Entrada
              </Button>
            )}
            <Button
              variant="destructive"
              onClick={() => handleDeleteList("delete")}
              disabled={isDeletingList || listTaskCount === null}
            >
              {isDeletingList
                ? "A eliminar…"
                : listTaskCount === 0 ? "Eliminar projeto" : "Eliminar tudo"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isNewListDialogOpen}
        onOpenChange={(open) => {
          setIsNewListDialogOpen(open);
          if (!open) {
            setNewListName("");
            setNewListEncrypted(false);
            setNewListPassphrase("");
            setNewListPassphraseConfirm("");
          }
        }}
      >
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Criar novo projeto</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="flex flex-col gap-2">
              <label htmlFor="name" className="text-sm font-medium">Nome do projeto</label>
              <input
                id="name"
                className="w-full rounded-md border border-slate-200 p-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
                placeholder="Ex:: Projeto de Marketing"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label className="text-sm font-medium">Tipo de visualização</label>
              <div className="flex gap-4">
                <button
                  type="button"
                  className={`flex items-center gap-2 p-3 border rounded-lg flex-1 transition-colors ${newListType === 'list' ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400' : 'border-slate-200 dark:border-slate-700'}`}
                  onClick={() => setNewListType('list')}
                >
                  <Hash size={16} /> Lista
                </button>
                <button
                  type="button"
                  className={`flex items-center gap-2 p-3 border rounded-lg flex-1 transition-colors ${newListType === 'kanban' ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400' : 'border-slate-200 dark:border-slate-700'}`}
                  onClick={() => setNewListType('kanban')}
                >
                  <Columns size={16} /> Kanban
                </button>
              </div>
            </div>
            <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setNewListEncrypted((v) => !v)}
                className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-50"
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${newListEncrypted ? "border-slate-900 bg-slate-900 dark:border-slate-50 dark:bg-slate-50" : "border-slate-300 dark:border-slate-600"}`}
                >
                  {newListEncrypted && <Check size={11} className="text-white dark:text-slate-900" />}
                </span>
                <Lock size={14} className="text-slate-400 dark:text-slate-500" />
                Cifrado (frase-passe)
              </button>
              {newListEncrypted && (
                <div className="ml-6 flex flex-col gap-2">
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Esta frase-passe nunca sai do teu aparelho — não é enviada nem guardada. Se a esqueceres, o conteúdo deste espaço fica permanentemente ilegível.
                  </p>
                  <input
                    type="password"
                    className="w-full rounded-md border border-slate-200 p-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
                    placeholder="Frase-passe (mín. 8 caracteres)"
                    value={newListPassphrase}
                    onChange={(e) => setNewListPassphrase(e.target.value)}
                  />
                  <input
                    type="password"
                    className="w-full rounded-md border border-slate-200 p-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:focus:border-slate-500"
                    placeholder="Confirmar frase-passe"
                    value={newListPassphraseConfirm}
                    onChange={(e) => setNewListPassphraseConfirm(e.target.value)}
                  />
                  {newListPassphrase && newListPassphrase.length < 8 && (
                    <p className="text-xs text-red-600 dark:text-red-400">Mínimo 8 caracteres.</p>
                  )}
                  {newListPassphraseConfirm && newListPassphrase !== newListPassphraseConfirm && (
                    <p className="text-xs text-red-600 dark:text-red-400">As frases-passe não coincidem.</p>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setIsNewListDialogOpen(false)}>Cancelar</Button>
            <Button
              disabled={
                !newListName.trim() ||
                isCreatingList ||
                (newListEncrypted && (newListPassphrase.length < 8 || newListPassphrase !== newListPassphraseConfirm))
              }
              onClick={async () => {
                if (!newListName.trim()) return;
                setIsCreatingList(true);
                try {
                  if (newListEncrypted) {
                    const { salt, check, key } = await setupEncryption(newListPassphrase);
                    const created = await createList({
                      name: newListName.trim(),
                      viewType: newListType,
                      encrypted: true,
                      encSalt: salt,
                      encCheck: check,
                    });
                    registerKey(created.id, key);
                  } else {
                    await createList({ name: newListName.trim(), viewType: newListType });
                  }
                  setNewListName("");
                  setNewListEncrypted(false);
                  setNewListPassphrase("");
                  setNewListPassphraseConfirm("");
                  setIsNewListDialogOpen(false);
                } finally {
                  setIsCreatingList(false);
                }
              }}
            >
              Criar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};


const WorkspaceRow = ({
  list,
  isActive,
  onNavigate,
  onRename,
  onRequestDelete,
  to,
  canDelete = true,
}: {
  list: List;
  isActive: boolean;
  onNavigate: () => void;
  onRename: (name: string) => void;
  onRequestDelete: () => void;
  /** Os espaços do sistema têm endereço próprio; os projetos usam o id. */
  to?: string;
  canDelete?: boolean;
}) => {
  const [isRenaming, setIsRenaming] = useState(false);
  const [name, setName] = useState(list.name);
  const Icon = list.viewType === "kanban" ? Columns : Hash;
  const { isUnlocked } = useEncryption();
  const exportMd = useMarkdownExport(list);

  useEffect(() => { setName(list.name); }, [list.name]);

  const save = () => {
    setIsRenaming(false);
    const next = name.trim();
    if (next && next !== list.name) onRename(next);
    else setName(list.name);
  };

  if (isRenaming) {
    return (
      <div className="flex items-center gap-3 rounded-lg px-3 py-2">
        <Icon size={16} className="shrink-0 text-slate-400 dark:text-slate-500" />
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") { setName(list.name); setIsRenaming(false); }
          }}
          aria-label="Nome do projeto"
          className="min-w-0 flex-1 border-b border-slate-300 bg-transparent text-sm text-slate-900 outline-none dark:border-slate-600 dark:text-slate-50"
        />
      </div>
    );
  }

  return (
    <div className="group relative">
      <Link
        to={to ?? `/list/${list.id}`}
        onClick={onNavigate}
        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
          isActive
            ? "bg-slate-200/70 font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-50"
            : "text-slate-600 hover:bg-slate-200/40 dark:text-slate-400 dark:hover:bg-slate-800/60"
        }`}
      >
        <Icon size={16} className={`shrink-0 ${isActive ? "text-slate-900 dark:text-slate-50" : "text-slate-400 dark:text-slate-500"}`} />
        <span className="truncate">{list.name}</span>
        {!!list.encrypted && (
          <Lock
            size={12}
            className={`ml-auto shrink-0 ${isUnlocked(list.id) ? "text-slate-400 dark:text-slate-500" : "text-amber-500 dark:text-amber-400"}`}
            aria-label={isUnlocked(list.id) ? "Espaço cifrado, desbloqueado" : "Espaço cifrado, bloqueado"}
          />
        )}
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            aria-label={`Opções de ${list.name}`}
            // Reserving room for this button truncated the workspace name even on
            // a phone, where it never appears (no hover). It now overlays the end
            // of the name only while visible.
            className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md bg-white text-slate-400 opacity-0 shadow-[-10px_0_10px_-4px_white] transition-opacity hover:bg-slate-200 hover:text-slate-600 focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 dark:bg-slate-900 dark:text-slate-500 dark:shadow-[-10px_0_10px_-4px_#0f172a] dark:hover:bg-slate-700 dark:hover:text-slate-300"
          >
            <MoreHorizontal size={14} />
          </button>
        </DropdownMenuTrigger>
        {/* w-56 e não w-48: "Exportar em Markdown" com o ícone à frente não
            cabia e partia para duas linhas. */}
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onClick={() => setIsRenaming(true)}>
            <Pencil size={14} className="mr-2 text-slate-400 dark:text-slate-500" /> Mudar nome
          </DropdownMenuItem>
          {/* Aqui exporta-se sem abrir o espaço, que é a diferença para o botão
              do cabeçalho. O menu fecha-se ao escolher e o download continua em
              segundo plano; o `Loader2` é para o caso de se reabrir o menu
              enquanto os pedidos ainda vão a caminho. */}
          <DropdownMenuItem onClick={exportMd.run} disabled={exportMd.state === "working"}>
            {exportMd.state === "working"
              ? <Loader2 size={14} className="mr-2 animate-spin text-slate-400 dark:text-slate-500" />
              : <Download size={14} className="mr-2 text-slate-400 dark:text-slate-500" />}
            Exportar em Markdown
          </DropdownMenuItem>
          {canDelete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={onRequestDelete}
                className="text-red-600 focus:bg-red-50 focus:text-red-700 dark:text-red-400 dark:focus:bg-red-500/10 dark:focus:text-red-300"
              >
                <Trash2 size={14} className="mr-2" /> Eliminar projeto
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
