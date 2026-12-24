import React, { createContext, useContext } from 'react';
import type { ParentModeController } from './useParentModeController';

export const ParentModeContext = createContext<ParentModeController | null>(null);

export function useParentMode(): ParentModeController {
  const ctx = useContext(ParentModeContext);
  if (!ctx) {
    throw new Error('useParentMode must be used inside ParentModeContext.Provider');
  }
  return ctx;
}
