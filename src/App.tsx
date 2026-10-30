import React, { lazy, useState, useEffect } from "react";
import { useParams, Routes, Route, Navigate } from "react-router-dom";
import { AppLayout } from "./components/layout/AppLayout";
import { fetchTaskWhere, subscribeToLists } from "./lib/api";
import { OPEN_PARAM, SPOTLIGHT_PARAM } from "./lib/use-task-spotlight";
import { useAuth } from "./lib/auth-provider";
import { BoardView } from "./components/views/BoardView";
import { InboxView } from "./components/views/InboxView";
import { ListView } from "./components/views/ListView";
import { PlanDayView } from "./components/views/PlanDayView";
import { ChangelogPage } from "./components/ChangelogPage";
import { List } from "./types";

// As vistas de todos os dias (Entrada, Hoje, Planear, espaços) vêm no ficheiro
// principal; as restantes só se descarregam quando se abrem, para o arranque
// no telemóvel não pagar o calendário, a roda ou a administração.
const lazyNamed = <K extends string>(load: () => Promise<Record<K, React.ComponentType<any>>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const CalendarView = lazyNamed(() => import("./components/views/CalendarView"), "CalendarView");
const ContactsView = lazyNamed(() => import("./components/views/ContactsView"), "ContactsView");
const LabelsView = lazyNamed(() => import("./components/views/LabelsView"), "LabelsView");
const ResponsibilityWheelView = lazyNamed(() => import("./components/views/ResponsibilityWheelView"), "ResponsibilityWheelView");
const AreasView = lazyNamed(() => import("./components/views/AreasView"), "AreasView");
const BlocksView = lazyNamed(() => import("./components/views/BlocksView"), "BlocksView");
const GoalsView = lazyNamed(() => import("./components/views/GoalsView"), "GoalsView");
const SettingsView = lazyNamed(() => import("./components/views/SettingsView"), "SettingsView");
const AdminView = lazyNamed(() => import("./components/views/AdminView"), "AdminView");

export default function App() {
  const { loading } = useAuth();

  if (loading) {
    return <div className="h-screen w-screen flex items-center justify-center font-sans bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-50">A carregar...</div>;
  }

  return (
    <Routes>
      <Route path="/" element={<Navigate to="/inbox" replace />} />
      <Route path="/changelog" element={<ChangelogPage />} />
      <Route
        path="/inbox"
        element={
          <AppLayout>
            <InboxView />
          </AppLayout>
        }
      />
      <Route
        path="/today"
        element={
          <AppLayout>
            <InboxView filter="today" />
          </AppLayout>
        }
      />
      <Route
        path="/planear"
        element={
          <AppLayout>
            <PlanDayView />
          </AppLayout>
        }
      />
      <Route
        path="/calendario"
        element={
          <AppLayout>
            <CalendarView />
          </AppLayout>
        }
      />
      <Route
        path="/contacts"
        element={
          <AppLayout>
            <ContactsView />
          </AppLayout>
        }
      />
      <Route
        path="/labels"
        element={
          <AppLayout>
            <LabelsView />
          </AppLayout>
        }
      />
      <Route
        path="/roda"
        element={
          <AppLayout>
            <ResponsibilityWheelView />
          </AppLayout>
        }
      />
      <Route
        path="/areas"
        element={
          <AppLayout>
            <AreasView />
          </AppLayout>
        }
      />
      <Route
        path="/objetivos"
        element={
          <AppLayout>
            <GoalsView />
          </AppLayout>
        }
      />
      <Route
        path="/blocos"
        element={
          <AppLayout>
            <BlocksView />
          </AppLayout>
        }
      />
      <Route
        path="/settings"
        element={
          <AppLayout>
            <SettingsView />
          </AppLayout>
        }
      />
      <Route
        path="/admin"
        element={
          <AppLayout>
            <AdminView />
          </AppLayout>
        }
      />
      {/* O link de uma tarefa: estável, porque não leva o espaço no endereço. */}
      <Route
        path="/t/:taskId"
        element={
          <AppLayout>
            <TaskLinkRedirect />
          </AppLayout>
        }
      />
      <Route
        path="/list/:listId"
        element={
          <AppLayout>
            <WorkspaceRouter />
          </AppLayout>
        }
      />
      {/* Os espaços do sistema têm endereço próprio, como /inbox e /today, em
          vez de dependerem de um ID gerado. */}
      <Route
        path="/principal"
        element={
          <AppLayout>
            <WorkspaceRouter slug="principal" />
          </AppLayout>
        }
      />
      <Route
        path="/backlog"
        element={
          <AppLayout>
            <WorkspaceRouter slug="backlog" />
          </AppLayout>
        }
      />
      <Route
        path="/um-dia"
        element={
          <AppLayout>
            <WorkspaceRouter slug="um-dia" />
          </AppLayout>
        }
      />
    </Routes>
  );
}

/**
 * `/t/<id>` → o espaço onde a tarefa está agora, com ela aberta.
 *
 * O espaço pergunta-se ao servidor à chegada em vez de ir no link: uma tarefa
 * muda de espaço, e um link copiado na semana passada tem de continuar a
 * levar a ela. A partir daí é o mesmo caminho da pesquisa (`?tarefa=`), mais o
 * `abrir` que pede o modal e não só o destaque.
 */
function TaskLinkRedirect() {
  const { taskId } = useParams();
  const [target, setTarget] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!taskId) return;
    let cancelled = false;
    fetchTaskWhere(taskId).then(
      ({ id, listId, listSlug }) => {
        if (cancelled) return;
        const routed = listSlug === "principal" || listSlug === "backlog" || listSlug === "um-dia";
        const path = listId === "inbox" ? "/inbox" : routed ? `/${listSlug}` : `/list/${listId}`;
        setTarget(`${path}?${SPOTLIGHT_PARAM}=${encodeURIComponent(id)}&${OPEN_PARAM}=1`);
      },
      () => { if (!cancelled) setMissing(true); },
    );
    return () => { cancelled = true; };
  }, [taskId]);

  if (target) return <Navigate to={target} replace />;
  if (missing) {
    return (
      <div className="p-8 text-sm text-slate-500 dark:text-slate-400">
        Esta tarefa já não existe, ou pertence a outra conta.
      </div>
    );
  }
  return <div className="p-8">A carregar...</div>;
}

function WorkspaceRouter({ slug }: { slug?: string }) {
  const { listId } = useParams();
  const [list, setList] = useState<List | null>(null);

  useEffect(() => {
    // Por slug para os espaços da aplicação, por id para os projetos.
    if (!slug && !listId) return;
    const unsubscribe = subscribeToLists((lists) => {
      const found = slug ? lists.find(l => l.slug === slug) : lists.find(l => l.id === listId);
      if (found) setList(found);
    });
    return unsubscribe;
  }, [listId, slug]);

  // React instantly to the header's list/kanban toggle (see AppLayout.setViewType)
  // instead of waiting for the next poll to report the new viewType.
  useEffect(() => {
    const onViewType = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      setList(prev => (prev && detail?.id === prev.id ? { ...prev, viewType: detail.viewType } : prev));
    };
    window.addEventListener("flow:viewtype", onViewType);
    return () => window.removeEventListener("flow:viewtype", onViewType);
  }, [listId]);

  if (!list) return <div className="p-8">A carregar...</div>;

  return list.viewType === 'kanban' ? <BoardView list={list} /> : <ListView listId={list.id} title={list.name} />;
}
