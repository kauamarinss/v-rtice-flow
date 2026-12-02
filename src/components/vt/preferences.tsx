import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

const RT_KEY = "vertice_reduce_transparency";
const SB_KEY = "vertice_sidebar_collapsed";

interface Prefs {
  reduceTransparency: boolean;
  setReduceTransparency: (v: boolean) => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
}
const Ctx = createContext<Prefs | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [reduceTransparency, setRT] = useState(false);
  const [sidebarCollapsed, setSB] = useState(false);

  useEffect(() => {
    setRT(localStorage.getItem(RT_KEY) === "1");
    setSB(localStorage.getItem(SB_KEY) === "1");
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("vt-reduce-transparency", reduceTransparency);
  }, [reduceTransparency]);

  const setReduceTransparency = useCallback((v: boolean) => {
    setRT(v);
    localStorage.setItem(RT_KEY, v ? "1" : "0");
  }, []);
  const toggleSidebar = useCallback(() => {
    setSB((prev) => {
      localStorage.setItem(SB_KEY, prev ? "0" : "1");
      return !prev;
    });
  }, []);

  return (
    <Ctx.Provider value={{ reduceTransparency, setReduceTransparency, sidebarCollapsed, toggleSidebar }}>
      {children}
    </Ctx.Provider>
  );
}

export function EnsurePreferencesProvider({ children }: { children: ReactNode }) {
  const existing = useContext(Ctx);
  if (existing) return <>{children}</>;
  return <PreferencesProvider>{children}</PreferencesProvider>;
}

export function usePreferences() {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePreferences fora do PreferencesProvider");
  return v;
}
