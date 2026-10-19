import { useState, useEffect } from "react";
import { useParams, Routes, Route, Navigate } from "react-router-dom";
import { AppLayout } from "./components/layout/AppLayout";
import { subscribeToLists } from "./lib/api";
import { useAuth } from "./lib/auth-provider";
import { BoardView } from "./components/views/BoardView";
import { InboxView } from "./components/views/InboxView";
import { ListView } from "./components/views/ListView";
import { PlanDayView } from "./components/views/PlanDayView";
import { CalendarView } from "./components/views/CalendarView";
import { ContactsView } from "./components/views/ContactsView";
import { LabelsView } from "./components/views/LabelsView";
import { ResponsibilityWheelView } from "./components/views/ResponsibilityWheelView";
import { AreasView } from "./components/views/AreasView";
import { BlocksView } from "./components/views/BlocksView";
import { GoalsView } from "./components/views/GoalsView";
import { SettingsView } from "./components/views/SettingsView";
import { AdminView } from "./components/views/AdminView";
import { ChangelogPage } from "./components/ChangelogPage";
import { List } from "./types";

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
