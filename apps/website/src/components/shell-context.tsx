'use client';

import { createContext, useContext } from 'react';

export interface ShellViewer {
  id: string;
  name: string;
  avatarUrl: string | null;
  supreme: boolean;
  /** Pages ouvertes au membre. */
  pages: readonly string[];
}

export interface ShellTools {
  viewer: ShellViewer;
  /** Message bref en bas de l'écran (`#toast` du site actuel). */
  toast(message: string): void;
  navigationEdit: boolean;
  setNavigationEdit(enabled: boolean): void;
}

export const ShellContext = createContext<ShellTools | null>(null);

export function useShell(): ShellTools {
  const tools = useContext(ShellContext);
  if (!tools) throw new Error('useShell must be used inside DomainShell');
  return tools;
}

/** `canOpen` côté page (affichage seulement : le serveur vérifie toujours). */
export function useCanOpen() {
  const { viewer } = useShell();
  return (page: string) => viewer.pages.includes(page);
}
