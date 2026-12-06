import { createContext, useContext } from "react";

export const AppShellContext = createContext<boolean>(false);

export function useInsideAppShell(): boolean {
  return useContext(AppShellContext);
}
