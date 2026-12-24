import React, { createContext, useContext } from 'react';
import type { ShellController } from '../hooks/useShellController';

export const ShellContext = createContext<ShellController | null>(null);

export function useShell(): ShellController {
  const ctx = useContext(ShellContext);
  if (!ctx) {
    throw new Error('useShell must be used inside ShellContext.Provider');
  }
  return ctx;
}
