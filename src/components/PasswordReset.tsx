import { useState } from "react";
import { Button } from "./ui/button";
import { readJson, SERVER_UNREACHABLE_MESSAGE } from "@/src/lib/api";

/**
 * Os dois ecrãs públicos do "esqueci-me": pedir o link, e escolher a palavra-passe
 * nova a partir dele. Vivem fora da sessão, por isso falam com o servidor por
 * fetch direto, como o login, e não por fetchApi/mutate.
 */

const MIN_PASSWORD_LENGTH = 8; // o mesmo mínimo que o servidor exige

const CARD = "bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 max-w-sm w-full mx-auto text-center";
const TITLE = "text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50 mb-2";
const TEXT = "text-slate-500 dark:text-slate-400 text-sm mb-6";
const INPUT =
  "w-full px-3 py-2 border border-slate-200 rounded-md text-sm text-slate-900 outline-none focus:border-slate-300 transition-colors dark:border-slate-700 dark:bg-slate-950 dark:text-slate-50 dark:focus:border-slate-600";
const LINK = "text-xs text-slate-500 hover:text-slate-900 transition-colors dark:text-slate-400 dark:hover:text-slate-50";

const postJson = async (url: string, body: unknown) => {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    // O TypeError do fetch diz "Failed to fetch", em inglês e sem ajudar.
    throw new Error(SERVER_UNREACHABLE_MESSAGE);
  }
  const data = await readJson(res);
  if (!res.ok) throw new Error(data?.error || "Ocorreu um erro. Tente novamente.");
  return data;
};

/** Volta ao ecrã de entrada com a app recarregada, sem restos da sessão que havia. */
const goToLogin = () => window.location.replace("/");

export const ForgotPasswordCard = ({ initialEmail, onBack }: { initialEmail: string; onBack: () => void }) => {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await postJson("/api/auth/forgot", { email });
      setSent(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={CARD}>
      <h2 className={TITLE}>Repor palavra-passe</h2>
      {sent ? (
        <>
          {/* A mesma frase exista a conta ou não — o servidor também não diz. */}
          <p className={TEXT}>
            Se existir uma conta com o email <span className="font-medium text-slate-700 dark:text-slate-300">{email.trim()}</span>,
            vai receber um link para escolher uma nova palavra-passe. É válido durante 1 hora. Se não aparecer dentro de
            alguns minutos, veja também a pasta de spam.
          </p>
          <Button type="button" variant="accent" className="w-full" onClick={onBack}>
            Voltar a iniciar sessão
          </Button>
        </>
      ) : (
        <>
          <p className={TEXT}>Indique o email da conta e enviamos um link para escolher uma nova palavra-passe.</p>
          <form onSubmit={submit} className="flex flex-col gap-3 mb-6">
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className={INPUT}
              disabled={busy}
              required
              autoFocus
            />
            {error && <p className="text-xs text-red-600 dark:text-red-400 text-left">{error}</p>}
            <Button type="submit" variant="accent" disabled={busy} className="w-full mt-2">
              {busy ? "A enviar..." : "Enviar link"}
            </Button>
          </form>
          <button type="button" onClick={onBack} className={LINK}>
            Voltar a iniciar sessão
          </button>
        </>
      )}
    </div>
  );
};

export const ResetPasswordCard = () => {
  // O token vem no fragmento (#token=…), que o browser nunca envia ao
  // servidor — ver resetLink em server.ts.
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token") || "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`A palavra-passe deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    if (password !== confirm) {
      setError("As duas palavras-passe não são iguais.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await postJson("/api/auth/reset", { token, password });
      setDone(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <div className={CARD}>
        <h2 className={TITLE}>Link incompleto</h2>
        <p className={TEXT}>
          Este endereço não traz o código para repor a palavra-passe. Abra o link do email outra vez, ou peça um novo no
          ecrã de entrada.
        </p>
        <Button type="button" variant="accent" className="w-full" onClick={goToLogin}>
          Ir para o ecrã de entrada
        </Button>
      </div>
    );
  }

  if (done) {
    return (
      <div className={CARD}>
        <h2 className={TITLE}>Palavra-passe alterada</h2>
        <p className={TEXT}>
          Já pode iniciar sessão com a palavra-passe nova. As sessões que estavam abertas noutros dispositivos foram
          terminadas.
        </p>
        <Button type="button" variant="accent" className="w-full" onClick={goToLogin}>
          Iniciar sessão
        </Button>
      </div>
    );
  }

  return (
    <div className={CARD}>
      <h2 className={TITLE}>Nova palavra-passe</h2>
      <p className={TEXT}>Escolha uma palavra-passe com pelo menos {MIN_PASSWORD_LENGTH} caracteres.</p>
      <form onSubmit={submit} className="flex flex-col gap-3 mb-6">
        <input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Nova palavra-passe"
          className={INPUT}
          disabled={busy}
          required
          autoFocus
        />
        <input
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Repetir a nova palavra-passe"
          className={INPUT}
          disabled={busy}
          required
        />
        {error && <p className="text-xs text-red-600 dark:text-red-400 text-left">{error}</p>}
        <Button type="submit" variant="accent" disabled={busy} className="w-full mt-2">
          {busy ? "A guardar..." : "Guardar palavra-passe"}
        </Button>
      </form>
      <button type="button" onClick={goToLogin} className={LINK}>
        Voltar ao ecrã de entrada
      </button>
    </div>
  );
};
