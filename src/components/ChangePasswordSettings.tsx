import { useState } from "react";
import { Check, KeyRound } from "lucide-react";
import { Button } from "./ui/button";
import { useAuth } from "@/src/lib/auth-provider";
import { changePassword } from "@/src/lib/api";

const MIN_PASSWORD_LENGTH = 8; // o mesmo mínimo que o servidor exige

const INPUT =
  "w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-50 dark:focus:border-slate-600";

/**
 * Mudar a palavra-passe sabendo a atual. As sessões nos outros dispositivos
 * terminam; esta continua, com o token novo que o servidor devolve.
 */
export const ChangePasswordSettings = () => {
  const { user } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDone(false);
    if (next.length < MIN_PASSWORD_LENGTH) {
      setError(`A nova palavra-passe deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    if (next !== confirm) {
      setError("As duas palavras-passe novas não são iguais.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
      <div className="flex items-start gap-4">
        <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400 flex items-center justify-center shrink-0">
          <KeyRound size={20} />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 mb-1">Palavra-passe</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Ao mudar a palavra-passe, as sessões abertas noutros dispositivos terminam. Neste, continua tudo como está.
          </p>
          <form onSubmit={submit} className="flex flex-col gap-3 max-w-sm">
            {/* Para o gestor de palavras-passe saber de que conta é a mudança. */}
            <input type="email" autoComplete="username" value={user?.email ?? ""} readOnly hidden />
            <input
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              placeholder="Palavra-passe atual"
              aria-label="Palavra-passe atual"
              className={INPUT}
              disabled={busy}
              required
            />
            <input
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              placeholder="Nova palavra-passe"
              aria-label="Nova palavra-passe"
              className={INPUT}
              disabled={busy}
              required
            />
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Repetir a nova palavra-passe"
              aria-label="Repetir a nova palavra-passe"
              className={INPUT}
              disabled={busy}
              required
            />
            <div>
              <Button type="submit" variant="outline" disabled={busy || !current || !next || !confirm}>
                {busy ? "A guardar..." : "Mudar palavra-passe"}
              </Button>
            </div>
          </form>
          {error && <p className="mt-3 text-xs text-red-600 dark:text-red-400">{error}</p>}
          {done && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
              <Check size={14} />
              Palavra-passe alterada. As sessões nos outros dispositivos foram terminadas.
            </p>
          )}
        </div>
      </div>
    </section>
  );
};
