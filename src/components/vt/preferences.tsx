import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export const REDUCE_TRANSPARENCY_KEY = "vertice_reduce_transparency";
export const SIDEBAR_COLLAPSED_KEY = "vertice_sidebar_collapsed";
export const FLOW_DEV_MODE_KEY = "vertice_flow_developer_mode";

interface Prefs {
  reduceTransparency: boolean;
  setReduceTransparency: (v: boolean) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  toggleSidebar: () => void;
  flowDeveloperMode: boolean;
  setFlowDeveloperMode: (v: boolean) => void;
  toggleFlowDeveloperMode: () => void;
}
const Ctx = createContext<Prefs | null>(null);

function safeGetItem(key: string): string | null {
  try {
    return typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(key, value);
    }
  } catch {
    /* ignore storage quota / private mode errors */
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [reduceTransparency, setRT] = useState(false);
  const [sidebarCollapsed, setSB] = useState(false);
  const [flowDeveloperMode, setDevMode] = useState(false);

  useEffect(() => {
    setRT(safeGetItem(REDUCE_TRANSPARENCY_KEY) === "1");
    setSB(safeGetItem(SIDEBAR_COLLAPSED_KEY) === "1");
    setDevMode(safeGetItem(FLOW_DEV_MODE_KEY) === "1");
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("vt-reduce-transparency", reduceTransparency);
  }, [reduceTransparency]);

  const setReduceTransparency = useCallback((v: boolean) => {
    setRT(v);
    safeSetItem(REDUCE_TRANSPARENCY_KEY, v ? "1" : "0");
  }, []);

  const setSidebarCollapsed = useCallback((v: boolean) => {
    setSB(v);
    safeSetItem(SIDEBAR_COLLAPSED_KEY, v ? "1" : "0");
  }, []);

  const toggleSidebar = useCallback(() => {
    setSB((prev) => {
      safeSetItem(SIDEBAR_COLLAPSED_KEY, prev ? "0" : "1");
      return !prev;
    });
  }, []);

  const setFlowDeveloperMode = useCallback((v: boolean) => {
    setDevMode(v);
    safeSetItem(FLOW_DEV_MODE_KEY, v ? "1" : "0");
  }, []);

  const toggleFlowDeveloperMode = useCallback(() => {
    setDevMode((prev) => {
      safeSetItem(FLOW_DEV_MODE_KEY, prev ? "0" : "1");
      return !prev;
    });
  }, []);

  return (
    <Ctx.Provider
      value={{
        reduceTransparency,
        setReduceTransparency,
        sidebarCollapsed,
        setSidebarCollapsed,
        toggleSidebar,
        flowDeveloperMode,
        setFlowDeveloperMode,
        toggleFlowDeveloperMode,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function EnsurePreferencesProvider({ children }: { children: ReactNode }) {
  const existing = useContext(Ctx);
  if (existing) return <>{children}</>;
  return <PreferencesProvider>{children}</PreferencesProvider>;
}

export function useOptionalPreferences(): Prefs | null {
  return useContext(Ctx);
}

export function usePreferences() {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePreferences fora do PreferencesProvider");
  return v;
}
