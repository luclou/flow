import { createContext, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Button } from "../components/ui/button";
import { readJson, NETWORK_BLOCKED_MESSAGE, SERVER_UNREACHABLE_MESSAGE, SESSION_ENDED_EVENT } from "./api";
import { LandingPage } from "../components/LandingPage";
import { ChangelogPage } from "../components/ChangelogPage";
import { ForgotPasswordCard, ResetPasswordCard } from "../components/PasswordReset";

interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  logout: () => void;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  logout: () => {},
  isAdmin: false,
});

export const useAuth = () => useContext(AuthContext);

// O último utilizador que o servidor confirmou, para se poder entrar sem rede.
const LAST_USER_KEY = "flow-last-user";
const readLastUser = (): (User & { isAdmin?: boolean }) | null => {
  try {
    return JSON.parse(localStorage.getItem(LAST_USER_KEY) || "null");
  } catch {
    return null;
  }
};

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isRegistering, setIsRegistering] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const location = useLocation();
  const [formLoading, setFormLoading] = useState(false);

  // Um 401 a meio da sessão (ver fetchApi): a palavra-passe foi mudada noutro
  // dispositivo e este token deixou de valer. Volta-se ao ecrã de entrada em
  // vez de a app ficar a mostrar dados parados.
  useEffect(() => {
    const onSessionEnded = () => {
      localStorage.removeItem("auth_token");
      localStorage.removeItem(LAST_USER_KEY);
      setUser(null);
      setIsAdmin(false);
      setAuthError(true);
      setErrorMsg("A sessão terminou. Inicie sessão de novo.");
    };
    window.addEventListener(SESSION_ENDED_EVENT, onSessionEnded);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, onSessionEnded);
  }, []);

  useEffect(() => {
    const initAuth = async () => {
      const token = localStorage.getItem("auth_token");
      if (!token) {
        setUser(null);
        setIsAdmin(false);
        setAuthError(true);
        if (!errorMsg) setErrorMsg("Faça login para continuar.");
        setLoading(false);
        return;
      }

      try {
        const res = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${token}` }
        });

        // readJson runs first: if the network intercepted us the body is HTML,
        // and that must not be mistaken for the server rejecting the token.
        const data = await readJson(res);
        if (!res.ok) {
          throw new Error(data?.error || "Invalid token");
        }

        setUser(data.user);
        setIsAdmin(data.user.isAdmin);
        setAuthError(false);
        setErrorMsg("");
        localStorage.setItem(LAST_USER_KEY, JSON.stringify(data.user));
      } catch (err: any) {
        // Only a genuine answer from our server invalidates the session. A
        // blocked or offline network says nothing about whether the token is
        // still good, so keep it and let the user retry from elsewhere.
        const interfered = err?.message === NETWORK_BLOCKED_MESSAGE || err instanceof TypeError;
        // Sem rede, a casca da app vem do service worker; mostrar-lhe o ecrã de
        // entrada desperdiçava-a. Com token e o último utilizador validado,
        // entra-se — a barra de ligação diz que não há rede, e na próxima
        // abertura com rede o token volta a ser verificado.
        const lastUser = interfered ? readLastUser() : null;
        if (lastUser) {
          setUser(lastUser);
          setIsAdmin(!!lastUser.isAdmin);
          setAuthError(false);
          return;
        }
        if (!interfered) {
          localStorage.removeItem("auth_token");
          localStorage.removeItem(LAST_USER_KEY);
        }
        setUser(null);
        setIsAdmin(false);
        setAuthError(true);
        // O TypeError do fetch diz "Failed to fetch", em inglês e sem ajudar.
        if (interfered) setErrorMsg(err instanceof TypeError ? SERVER_UNREACHABLE_MESSAGE : err.message || NETWORK_BLOCKED_MESSAGE);
        else if (!errorMsg) setErrorMsg("Acesso negado ou sessão expirada.");
      } finally {
        setLoading(false);
      }
    };
    initAuth();
  }, [errorMsg]);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    
    setFormLoading(true);
    setAuthError(false);
    setErrorMsg("");
    
    try {
      const endpoint = isRegistering ? "/api/auth/register" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      
      const data = await readJson(res);

      if (!res.ok) {
        throw new Error(data?.error || "Ocorreu um erro ao autenticar.");
      }
      
      localStorage.setItem("auth_token", data.token);
      setUser(data.user);
      setIsAdmin(data.user.isAdmin);
      setAuthError(false);
      setErrorMsg("");
      setEmail("");
      setPassword("");
    } catch (error: any) {
      console.error("Email auth failed:", error);
      setAuthError(true);
      setErrorMsg(error.message);
    } finally {
      setFormLoading(false);
    }
  };

  const handleLogout = () => {
    setLoading(true);
    localStorage.removeItem("auth_token");
    localStorage.removeItem(LAST_USER_KEY);
    setUser(null);
    setIsAdmin(false);
    setAuthError(true);
    setErrorMsg("Sessão terminada. Faça login para continuar.");
    setLoading(false);
  };

  if (loading && !formLoading) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-[#fdfdfd] dark:bg-slate-950">
        <div className="w-8 h-8 rounded-full border-2 border-slate-300 border-t-slate-900 dark:border-slate-700 dark:border-t-slate-50 animate-spin mb-4"></div>
        <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">A carregar...</p>
      </div>
    );
  }

  // Public, and linked from the landing page: no session required.
  if (!user && location.pathname === "/changelog") {
    return <ChangelogPage />;
  }

  // Onde leva o link do email. Público, e mostrado mesmo com sessão iniciada
  // neste browser: quem o abre quer mudar a palavra-passe, não entrar na app.
  if (location.pathname === "/reset-password") {
    return (
      <LandingPage>
        <ResetPasswordCard />
      </LandingPage>
    );
  }

  if (authError && !user && showForgot) {
    return (
      <LandingPage>
        <ForgotPasswordCard initialEmail={email} onBack={() => setShowForgot(false)} />
      </LandingPage>
    );
  }

  if (authError && !user) {
    return (
      <LandingPage>
        <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 max-w-sm w-full mx-auto text-center">
          <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50 mb-2">
            {isRegistering ? "Criar conta" : "Entrar na Flow"}
          </h2>
          <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">{errorMsg || "Introduza os seus dados para continuar."}</p>

          <form onSubmit={handleEmailAuth} className="flex flex-col gap-3 mb-6">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm text-slate-900 outline-none focus:border-slate-300 transition-colors dark:border-slate-700 dark:bg-slate-950 dark:text-slate-50 dark:focus:border-slate-600"
              disabled={formLoading}
              required
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Palavra-passe"
              className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm text-slate-900 outline-none focus:border-slate-300 transition-colors dark:border-slate-700 dark:bg-slate-950 dark:text-slate-50 dark:focus:border-slate-600"
              disabled={formLoading}
              required
            />
            <Button type="submit" variant="accent" disabled={formLoading} className="w-full mt-2">
              {formLoading ? "A aguardar..." : (isRegistering ? "Criar conta" : "Iniciar sessão")}
            </Button>
          </form>

          <div className="flex flex-col items-center gap-2">
            {!isRegistering && (
              <button
                type="button"
                onClick={() => setShowForgot(true)}
                className="text-xs text-slate-500 hover:text-slate-900 transition-colors dark:text-slate-400 dark:hover:text-slate-50"
              >
                Esqueci-me da palavra-passe
              </button>
            )}
            <button
              type="button"
              onClick={() => { setIsRegistering(!isRegistering); setErrorMsg(""); }}
              className="text-xs text-slate-500 hover:text-slate-900 transition-colors dark:text-slate-400 dark:hover:text-slate-50"
            >
              {isRegistering ? "Já tem conta? Inicie sessão" : "Não tem conta? Registe-se"}
            </button>
          </div>
        </div>
      </LandingPage>
    );
  }

  return (
    <AuthContext.Provider value={{ user, loading: loading || formLoading, logout: handleLogout, isAdmin }}>
      {children}
    </AuthContext.Provider>
  );
};
