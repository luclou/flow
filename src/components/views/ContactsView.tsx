import React, { useState, useEffect, useMemo } from "react";
import { Plus, Trash, UserCircle, Mail, Edit2, ListChecks } from "lucide-react";
import { Contact, List } from "@/src/types";
import { createContact, subscribeToContacts, deleteContact, updateContact, subscribeToTasks, subscribeToSubtasks, subscribeToLists } from "@/src/lib/api";
import { Task } from "@/src/types";
import { Button } from "../ui/button";
import { useEncryption } from "@/src/lib/encryption-provider";
import { decryptTasksForDisplay } from "@/src/lib/task-crypto";
import { groupByParent } from "@/src/components/SubtaskHint";
import { AssigneeReport } from "@/src/components/AssigneeReport";

export const ContactsView = () => {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");

  const [rawTasks, setRawTasks] = useState<Task[]>([]);
  const [rawSubtasks, setRawSubtasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  /** O contacto cuja listagem está aberta. */
  const [reportFor, setReportFor] = useState<Contact | null>(null);
  const { getKey } = useEncryption();

  useEffect(() => {
    const unsubs = [
      subscribeToContacts(setContacts),
      subscribeToTasks(null, setRawTasks),
      subscribeToSubtasks(null, setRawSubtasks),
      subscribeToLists(setLists),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  // A contagem dispensava a decifra, mas a listagem não: sem isto os títulos
  // dos espaços cifrados sairiam como criptograma no texto para copiar.
  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(rawTasks, lists, getKey).then((r) => { if (!cancelled) setTasks(r); });
    return () => { cancelled = true; };
  }, [rawTasks, lists, getKey]);

  const [subtasks, setSubtasks] = useState<Task[]>([]);
  useEffect(() => {
    let cancelled = false;
    decryptTasksForDisplay(rawSubtasks, lists, getKey).then((r) => { if (!cancelled) setSubtasks(r); });
    return () => { cancelled = true; };
  }, [rawSubtasks, lists, getKey]);

  const subtasksByParent = useMemo(() => groupByParent(subtasks), [subtasks]);

  const assigned = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of tasks) {
      if (task.status === "done" || !task.assigneeId) continue;
      counts.set(task.assigneeId, (counts.get(task.assigneeId) ?? 0) + 1);
    }
    return counts;
  }, [tasks]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await createContact({
      name: newName.trim(),
      email: newEmail.trim(),
    });
    setNewName("");
    setNewEmail("");
    setIsAdding(false);
  };

  const startEdit = (contact: Contact) => {
    setEditingId(contact.id);
    setEditName(contact.name);
    setEditEmail(contact.email || "");
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editName.trim()) return;
    await updateContact(editingId, {
      name: editName.trim(),
      email: editEmail.trim() || undefined,
    });
    setEditingId(null);
  };

  return (
    <div className="max-w-4xl mx-auto py-6 md:py-10 px-4 md:px-6 lg:px-8">
      <div className="flex items-center justify-end mb-6">
        <Button onClick={() => setIsAdding(true)} size="sm" className="gap-2">
          <Plus size={16} /> Novo Contacto
        </Button>
      </div>

      {isAdding && (
        <form onSubmit={handleAdd} className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mb-8 flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="ui-eyebrow mb-2 block">Nome</label>
              <input
                autoFocus
                className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm text-slate-900 outline-none focus:border-slate-400 transition-colors dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-50 dark:focus:border-slate-500"
                placeholder="Nome do contacto"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <div>
              <label className="ui-eyebrow mb-2 block">Email</label>
              <input
                className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm text-slate-900 outline-none focus:border-slate-400 transition-colors dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-50 dark:focus:border-slate-500"
                placeholder="Email do contacto"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-2">
            <Button type="button" variant="ghost" onClick={() => setIsAdding(false)}>Cancelar</Button>
            <Button type="submit" disabled={!newName.trim()}>Guardar</Button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {contacts.map((contact) => (
          editingId === contact.id ? (
            <form key={contact.id} onSubmit={saveEdit} className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-3">
              <input
                autoFocus
                className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-sm text-slate-900 outline-none focus:border-slate-400 font-semibold dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-50 dark:focus:border-slate-500"
                placeholder="Nome do contacto"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
              <input
                className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-sm text-slate-900 outline-none focus:border-slate-400 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-50 dark:focus:border-slate-500"
                placeholder="Email do contacto"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
              />
              <div className="flex justify-end gap-2 mt-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditingId(null)} className="h-7 text-xs px-2">Cancelar</Button>
                <Button type="submit" size="sm" disabled={!editName.trim()} className="h-7 text-xs px-3">Guardar</Button>
              </div>
            </form>
          ) : (
            <div key={contact.id} className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-start gap-4 group hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
              <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-500/20 flex items-center justify-center text-blue-700 dark:text-blue-400 font-bold flex-shrink-0">
                {contact.name.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-sm truncate text-slate-900 dark:text-slate-50">{contact.name}</h3>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  {assigned.get(contact.id) ?? 0} {(assigned.get(contact.id) ?? 0) === 1 ? "tarefa aberta" : "tarefas abertas"}
                </p>
                {contact.email && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate flex items-center gap-1">
                    <Mail size={10} /> {contact.email}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                {/* A listagem fica junto do editar e do eliminar, e não
                    escondida num menu: é a acção que se faz mais vezes num
                    contacto, muito mais do que lhe mudar o nome. */}
                <button
                  onClick={() => setReportFor(contact)}
                  title={`Listar as tarefas de ${contact.name}`}
                  aria-label={`Listar as tarefas de ${contact.name}`}
                  className="text-slate-300 hover:text-slate-700 dark:text-slate-600 dark:hover:text-slate-200"
                >
                  <ListChecks size={14} />
                </button>
                <button
                  onClick={() => startEdit(contact)}
                  className="text-slate-300 hover:text-blue-500 dark:text-slate-600 dark:hover:text-blue-400"
                >
                  <Edit2 size={14} />
                </button>
                <button
                  onClick={() => deleteContact(contact.id)}
                  className="text-slate-300 hover:text-red-500 dark:text-slate-600 dark:hover:text-red-400"
                >
                  <Trash size={14} />
                </button>
              </div>
            </div>
          )
        ))}
      </div>
      <AssigneeReport
        contact={reportFor}
        tasks={tasks}
        subtasksByParent={subtasksByParent}
        lists={lists}
        onClose={() => setReportFor(null)}
      />

      {contacts.length === 0 && !isAdding && (
        <div className="text-center py-16 border border-dashed border-slate-200 rounded-xl bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/40">
          <UserCircle size={32} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
          <p className="text-sm text-slate-500 dark:text-slate-400">Ainda não tem contactos no diretório.</p>
        </div>
      )}
    </div>
  );
}
