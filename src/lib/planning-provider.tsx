import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { PlanningMode, todayStart } from "./planning";

interface PlanningContextValue {
  mode: PlanningMode;
  isPlanning: boolean;
  setMode: (mode: PlanningMode) => void;
  toggle: () => void;
}

const PlanningContext = createContext<PlanningContextValue | null>(null);

const KEY = "flow-planning-mode";

/**
 * O modo é global à app, não por espaço de trabalho: é um estado da pessoa
 * ("estou a planear agora"), e a vista "Hoje" junta tarefas de todos os
 * espaços, pelo que marcar uma data a partir de lá não teria espaço associado.
 *
 * Sobrevive a recargas, mas só até ao fim do dia: guardar o dia junto com o
 * modo faz com que uma sessão de planeamento esquecida ligada à noite não
 * classifique como planeado tudo o que se acrescentar na manhã seguinte.
 */
export const PlanningProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeState] = useState<PlanningMode>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return "execution";
      const saved = JSON.parse(raw) as { mode: PlanningMode; day: number };
      return saved.day === todayStart() && saved.mode === "planning" ? "planning" : "execution";
    } catch {
      return "execution";
    }
  });

  const setMode = useCallback((next: PlanningMode) => {
    setModeState(next);
    try {
      localStorage.setItem(KEY, JSON.stringify({ mode: next, day: todayStart() }));
    } catch {
      /* private mode — o modo continua a valer nesta sessão */
    }
  }, []);

  // Uma app aberta durante a noite acordaria no dia seguinte ainda em
  // Planeamento. Verifica-se de minuto a minuto por ser barato e evitar
  // classificar mal o primeiro acrescento da manhã.
  useEffect(() => {
    if (mode !== "planning") return;
    const day = todayStart();
    const timer = window.setInterval(() => {
      if (todayStart() !== day) setMode("execution");
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [mode, setMode]);

  const toggle = useCallback(
    () => setMode(mode === "planning" ? "execution" : "planning"),
    [mode, setMode],
  );

  return (
    <PlanningContext.Provider value={{ mode, isPlanning: mode === "planning", setMode, toggle }}>
      {children}
    </PlanningContext.Provider>
  );
};

export const usePlanning = (): PlanningContextValue => {
  const ctx = useContext(PlanningContext);
  if (!ctx) throw new Error("usePlanning tem de ser usado dentro de PlanningProvider");
  return ctx;
};
