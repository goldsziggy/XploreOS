import { useMemo } from 'react';
import type { AppWindowId } from '../components/shell-lazy';

export interface MacWindowActionHandlers {
  onFocus: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onToggleFullscreen: (next: boolean) => void;
  onPrint: () => void;
}

export function useWindowActions<T extends AppWindowId>(
  ids: readonly T[],
  deps: {
    focusWindow: (id: AppWindowId) => void;
    closeWindow: (id: AppWindowId) => void;
    minimizeWindow: (id: AppWindowId) => void;
    toggleWindowFullscreen: (id: AppWindowId, next?: boolean) => void;
    handleUnifiedPrint: (id: AppWindowId) => Promise<void> | void;
  }
): Record<T, MacWindowActionHandlers> {
  const { focusWindow, closeWindow, minimizeWindow, toggleWindowFullscreen, handleUnifiedPrint } = deps;
  return useMemo(() => {
    const map = {} as Record<T, MacWindowActionHandlers>;
    for (const id of ids) {
      map[id] = {
        onFocus: () => focusWindow(id),
        onClose: () => closeWindow(id),
        onMinimize: () => minimizeWindow(id),
        onToggleFullscreen: (next) => toggleWindowFullscreen(id, next),
        onPrint: () => {
          void handleUnifiedPrint(id);
        },
      };
    }
    return map;
  }, [closeWindow, focusWindow, handleUnifiedPrint, ids, minimizeWindow, toggleWindowFullscreen]);
}
