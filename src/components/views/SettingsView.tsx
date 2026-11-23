import { useAuth } from "@/src/lib/auth-provider";
import { useTheme, Theme } from "@/src/lib/theme-provider";
import { Button } from "../ui/button";
import { CalendarFeedSettings } from "../CalendarFeedSettings";
import { ChangePasswordSettings } from "../ChangePasswordSettings";
import { LogOut, User, Palette, Sun, Moon, Monitor } from "lucide-react";

const THEME_OPTIONS: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Escuro", icon: Moon },
  { value: "system", label: "Sistema", icon: Monitor },
];

export const SettingsView = () => {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto px-4 md:px-6 lg:px-8 py-6 md:py-10 max-w-3xl mx-auto w-full">
        <p className="mb-8 text-slate-500 dark:text-slate-400">Gira as opções da sua conta e preferências da aplicação.</p>

        <div className="space-y-8">
          {/* Perfil */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 flex items-center justify-center shrink-0">
                <User size={20} />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 mb-1">Perfil de Utilizador</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">A sua conta conectada atualmente.</p>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-50 truncate">
                  {user?.email || "Sem e-mail"}
                </div>
              </div>
            </div>
          </section>

          <ChangePasswordSettings />

          {/* Aparência */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-full bg-purple-100 text-purple-600 dark:bg-purple-500/20 dark:text-purple-400 flex items-center justify-center shrink-0">
                <Palette size={20} />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 mb-1">Aparência</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Mude o tema da sua aplicação.</p>
                <div className="flex gap-4">
                  {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
                    const isActive = theme === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setTheme(value)}
                        className={`w-20 h-16 rounded-xl border-2 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          isActive
                            ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400"
                            : "border-slate-200 text-slate-500 hover:border-slate-300 dark:border-slate-700 dark:text-slate-400 dark:hover:border-slate-600"
                        }`}
                      >
                        <Icon size={16} />
                        <span className="text-xs font-medium">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <CalendarFeedSettings />

           {/* Sessão — terminar sessão não destrói nada, por isso não leva o
               tratamento visual de uma ação destrutiva. */}
           <section className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 flex items-center justify-center shrink-0">
                <LogOut size={20} />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 mb-1">Sessão</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Termine a sessão em segurança neste dispositivo.</p>
                <Button variant="outline" onClick={logout}>
                  <LogOut size={16} className="mr-2" />
                  Terminar Sessão
                </Button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
