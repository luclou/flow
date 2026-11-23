import React, { useState, useEffect } from "react";
import { useAuth } from "@/src/lib/auth-provider";
import { subscribeToAllowedUsers, addAllowedUser, removeAllowedUser, createAdminResetLink, AdminResetLink } from "@/src/lib/api";
import { Users, ShieldAlert, Plus, Trash2, Mail, KeyRound, Copy, Check } from "lucide-react";
import { Button } from "../ui/button";

export const AdminView = () => {
  const { isAdmin } = useAuth();
  const [allowedUsers, setAllowedUsers] = useState<any[]>([]);
  const [newEmail, setNewEmail] = useState("");
  // luclou@gmail.com is hardcoded as the master admin *and* seeded into
  // allowed_users, so it used to render twice — once as the permanent row and
  // once as an ordinary one, with a count that ignored the first.
  const MASTER_ADMIN = "luclou@gmail.com";
  const invitedUsers = allowedUsers.filter(u => (u.email || "").toLowerCase() !== MASTER_ADMIN);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isAdmin) {
      const unsub = subscribeToAllowedUsers(setAllowedUsers);
      return () => unsub();
    }
  }, [isAdmin]);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail || !newEmail.includes("@")) return;
    setLoading(true);
    try {
      await addAllowedUser(newEmail);
      setNewEmail("");
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  // O link para repor a palavra-passe de alguém (ver /api/admin/users/:id/reset-link).
  const [resetBusyId, setResetBusyId] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<AdminResetLink | null>(null);
  const [resetError, setResetError] = useState("");
  const [copied, setCopied] = useState(false);

  const handleResetLink = async (id: string, email: string) => {
    setResetBusyId(id);
    setResetResult(null);
    setResetError("");
    setCopied(false);
    try {
      setResetResult(await createAdminResetLink(id));
    } catch (e: any) {
      setResetError(`${email}: ${e.message}`);
    } finally {
      setResetBusyId(null);
    }
  };

  const copyResetLink = async () => {
    if (!resetResult) return;
    await navigator.clipboard.writeText(resetResult.link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRemoveUser = async (id: string) => {
    if (confirm("Tem a certeza que deseja remover este utilizador? O acesso à plataforma será revogado.")) {
      try {
        await removeAllowedUser(id);
      } catch (e) {
        console.error(e);
      }
    }
  };

  if (!isAdmin) {
    return (
      <div className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900 items-center justify-center p-8">
        <ShieldAlert size={48} className="text-slate-300 dark:text-slate-600 mb-4" />
        <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">Acesso Restrito</h2>
        <p className="text-slate-500 dark:text-slate-400 mt-2 text-center max-w-md">Não tem permissões de administrador para visualizar esta página.</p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto px-4 md:px-6 lg:px-8 py-6 md:py-10 max-w-5xl mx-auto w-full">
        <p className="mb-8 text-slate-500 dark:text-slate-400">Gira os utilizadores autorizados a aceder à plataforma.</p>

        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden mb-8">
          <div className="p-6 border-b border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 mb-4 flex items-center gap-2">
              <Plus size={16} className="text-slate-500 dark:text-slate-400" />
              Convidar Utilizador
            </h3>
            <form onSubmit={handleAddUser} className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 relative">
                <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
                  <Mail className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                </div>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="email@exemplo.com"
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/5 focus:border-slate-300 transition-all dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-50 dark:focus:ring-slate-50/5 dark:focus:border-slate-600"
                  disabled={loading}
                  required
                />
              </div>
              <Button type="submit" disabled={loading || !newEmail} className="shrink-0">
                {loading ? "A adicionar..." : "Adicionar Acesso"}
              </Button>
            </form>
          </div>
        </section>

        {(resetResult || resetError) && (
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 mb-8">
            {resetResult ? (
              <>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 mb-1 flex items-center gap-2">
                  <KeyRound size={16} className="text-slate-500 dark:text-slate-400" />
                  Link para repor a palavra-passe
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  Para {resetResult.email}.{" "}
                  {resetResult.emailed ? "Também seguiu por email." : "Copie-o e envie-o a esta pessoa."} Serve uma vez e é
                  válido durante 24 horas; até ser usado, a palavra-passe atual continua a funcionar.
                </p>
                <div className="flex gap-2">
                  <input
                    readOnly
                    aria-label="Link para repor a palavra-passe"
                    value={resetResult.link}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600 outline-none focus:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  />
                  <Button variant="outline" onClick={copyResetLink} className="shrink-0">
                    {copied ? <Check size={16} className="mr-2" /> : <Copy size={16} className="mr-2" />}
                    {copied ? "Copiado" : "Copiar"}
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-xs text-red-600 dark:text-red-400">{resetError}</p>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="mt-3 text-slate-600 dark:text-slate-300"
              onClick={() => { setResetResult(null); setResetError(""); }}
            >
              Fechar
            </Button>
          </section>
        )}

        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <Users size={18} className="text-slate-500 dark:text-slate-400" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">Utilizadores Autorizados ({invitedUsers.length + 1})</h3>
            </div>
          </div>
          <div className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600 dark:text-slate-400">
                <thead className="bg-slate-50 ui-eyebrow dark:bg-slate-800/60">
                  <tr>
                    <th className="px-6 py-3 font-medium">Email</th>
                    <th className="px-6 py-3 font-medium">Data de Adição</th>
                    <th className="px-6 py-3 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Master Admin Always Permitted */}
                  <tr className="bg-white border-b hover:bg-slate-50/50 transition-colors dark:bg-slate-900 dark:border-slate-800 dark:hover:bg-slate-800/50">
                    <td className="px-6 py-4 font-medium text-slate-900 whitespace-nowrap dark:text-slate-50">
                      {MASTER_ADMIN} <span className="ml-2 inline-flex items-center rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-500/10 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-400/10">Administrador</span>
                    </td>
                    <td className="px-6 py-4">-</td>
                    <td className="px-6 py-4 text-right">
                      <span className="text-xs text-slate-400 dark:text-slate-500">Permanente</span>
                    </td>
                  </tr>

                  {invitedUsers.map((u) => (
                    <tr key={u.id} className="bg-white border-b hover:bg-slate-50/50 transition-colors dark:bg-slate-900 dark:border-slate-800 dark:hover:bg-slate-800/50">
                      <td className="px-6 py-4 font-medium text-slate-900 whitespace-nowrap dark:text-slate-50">{u.email}</td>
                      <td className="px-6 py-4">{u.addedAt ? new Date(u.addedAt).toLocaleDateString('pt-PT') : "-"}</td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-50"
                          onClick={() => handleResetLink(u.id, u.email)}
                          disabled={resetBusyId === u.id}
                          title="Gerar link para repor a palavra-passe"
                          aria-label={`Gerar link para repor a palavra-passe de ${u.email}`}
                        >
                          <KeyRound size={16} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-red-500 hover:text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-500/10"
                          onClick={() => handleRemoveUser(u.id)}
                          title="Remover acesso"
                        >
                          <Trash2 size={16} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {allowedUsers.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-6 py-8 text-center text-slate-500 dark:text-slate-400">
                        Nenhum utilizador extra adicionado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
