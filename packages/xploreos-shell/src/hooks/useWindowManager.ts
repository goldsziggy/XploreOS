import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AgeTheme, PickerProfile } from '@xploreos/shared';
import type { AppWindowId, CurriculumWindowId } from '../components/shell-lazy';
import { useViewportMetrics } from './useViewportMetrics';

export interface WindowSpawnRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface UseWindowManagerOptions {
  ageTheme: AgeTheme;
  todayCollapsed: boolean;
  activeChildRef: React.MutableRefObject<PickerProfile | null>;
  gameFrameRef: React.MutableRefObject<HTMLIFrameElement | null>;
  setTodayCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  onBeforeOpenWindow: () => void;
}

export function useWindowManager({
  ageTheme,
  todayCollapsed,
  activeChildRef,
  gameFrameRef,
  setTodayCollapsed,
  onBeforeOpenWindow,
}: UseWindowManagerOptions) {
  const [openWindows, setOpenWindows] = useState<AppWindowId[]>(['grokbot']);
  const [minimizedWindows, setMinimizedWindows] = useState<AppWindowId[]>([]);
  const [windowOrder, setWindowOrder] = useState<AppWindowId[]>(['grokbot']);
  const [fullscreenWindow, setFullscreenWindow] = useState<AppWindowId | null>(null);

  const focusedWindow: AppWindowId | null = useMemo(() => {
    for (let i = windowOrder.length - 1; i >= 0; i--) {
      const id = windowOrder[i];
      if (openWindows.includes(id) && !minimizedWindows.includes(id)) return id;
    }
    return null;
  }, [minimizedWindows, openWindows, windowOrder]);

  const focusedWindowRef = useRef<AppWindowId | null>(focusedWindow);
  focusedWindowRef.current = focusedWindow;

  const focusWindow = useCallback((id: AppWindowId) => {
    setMinimizedWindows((prev) => prev.filter((w) => w !== id));
    setWindowOrder((prev) => [...prev.filter((w) => w !== id), id]);
  }, []);

  const openOrFocus = useCallback(
    (id: AppWindowId) => {
      onBeforeOpenWindow();
      const currentTheme = activeChildRef.current?.theme ?? 'explorers';
      if (
        currentTheme === 'little' &&
        typeof window !== 'undefined' &&
        window.innerWidth <= 1366 &&
        (id === 'writer' ||
          id === 'xplore-preview' ||
          id === 'education-center' ||
          id === 'finder' ||
          id === 'active-game' ||
          id === 'games' ||
          id === 'phonogram-chunk-studio' ||
          id === 'ancient-chronicle' ||
          id === 'maker-quest-snap')
      ) {
        setTodayCollapsed(true);
      }
      setOpenWindows((prev) => (prev.includes(id) ? prev : [...prev, id]));
      setMinimizedWindows((prev) => prev.filter((w) => w !== id));
      setWindowOrder((prev) => [...prev.filter((w) => w !== id), id]);
    },
    [activeChildRef, onBeforeOpenWindow, setTodayCollapsed]
  );

  const handleWindowSnapOrMaximize = useCallback(() => {
    const currentTheme = activeChildRef.current?.theme ?? 'explorers';
    if (currentTheme === 'little' && typeof window !== 'undefined' && window.innerWidth <= 1366) {
      setTodayCollapsed(true);
    }
  }, [activeChildRef, setTodayCollapsed]);

  const prevAgeThemeRef = useRef<AgeTheme>(ageTheme);
  useEffect(() => {
    const prevTheme = prevAgeThemeRef.current;
    prevAgeThemeRef.current = ageTheme;
    if (
      prevTheme !== 'little' &&
      ageTheme === 'little' &&
      typeof window !== 'undefined' &&
      window.innerWidth <= 1366 &&
      openWindows.some(
        (w) => w === 'writer' || w === 'xplore-preview' || w === 'finder' || w === 'active-game' || w === 'games'
      )
    ) {
      setTodayCollapsed(true);
    }
  }, [ageTheme, openWindows, setTodayCollapsed]);

  const toggleWindowFullscreen = useCallback(
    (id: AppWindowId, force?: boolean) => {
      setFullscreenWindow((prev) => {
        const next = force !== undefined ? (force ? id : prev === id ? null : prev) : prev === id ? null : id;
        return next;
      });
      if (id === 'active-game') {
        window.requestAnimationFrame(() => {
          try {
            gameFrameRef.current?.focus();
            gameFrameRef.current?.contentWindow?.focus();
          } catch {
            // Ignore focus restrictions
          }
        });
      }
    },
    [gameFrameRef]
  );

  const minimizeWindow = useCallback((id: AppWindowId) => {
    setMinimizedWindows((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setFullscreenWindow((prev) => (prev === id ? null : prev));
  }, []);

  const closeWindow = useCallback((id: AppWindowId) => {
    setOpenWindows((prev) => prev.filter((w) => w !== id));
    setMinimizedWindows((prev) => prev.filter((w) => w !== id));
    setWindowOrder((prev) => prev.filter((w) => w !== id));
    setFullscreenWindow((prev) => (prev === id ? null : prev));
  }, []);

  const zIndexFor = useCallback(
    (id: AppWindowId) => {
      const idx = windowOrder.indexOf(id);
      return idx === -1 ? 20 : 20 + idx;
    },
    [windowOrder]
  );

  const viewportMetrics = useViewportMetrics();
  const eduCenterOpen = openWindows.includes('education-center');

  const spawns = useMemo(() => {
    const vpW = viewportMetrics.width;
    const vpH = viewportMetrics.height;
    const safeLeftMin = todayCollapsed ? 16 : ageTheme === 'little' ? 296 : ageTheme === 'adventurers' ? 240 : 252;
    const safeRightGutter = ageTheme === 'little' ? 120 : 112;
    const safeAvailW = Math.max(360, vpW - safeLeftMin - safeRightGutter);
    const safeMenuH = ageTheme === 'little' ? 42 : ageTheme === 'adventurers' ? 34 : 36;
    const safeDockReserve = ageTheme === 'little' ? 98 : ageTheme === 'adventurers' ? 88 : 92;
    const safeAvailH = Math.max(260, vpH - safeMenuH - safeDockReserve - 14);
    const spawnCentered = (prefW: number, prefH: number, topOffset: number): WindowSpawnRect => {
      const w = Math.min(prefW, safeAvailW);
      const h = Math.min(prefH, safeAvailH);
      const l = Math.max(safeLeftMin, safeLeftMin + Math.floor((safeAvailW - w) / 2));
      return { left: l, top: safeMenuH + topOffset, width: w, height: h };
    };
    const appsSpawn = spawnCentered(820, 610, 10);
    const gamesSpawn = spawnCentered(960, 650, 8);
    const grokbotSpawn = spawnCentered(680, 490, 20);
    const writerSpawn: WindowSpawnRect = {
      left: safeLeftMin,
      top: safeMenuH + 10,
      width: Math.min(ageTheme === 'little' && vpW <= 1366 ? 610 : 680, safeAvailW),
      height: Math.min(540, safeAvailH),
    };
    const slidesSpawn = spawnCentered(880, 610, 10);
    const sketchSpawn = spawnCentered(900, 640, 10);
    const classroomSpawn = spawnCentered(980, 650, 10);
    const clockSpawn = spawnCentered(440, 520, 26);
    const educationCenterSafeLeft = Math.max(296, safeLeftMin);
    const educationCenterW = Math.min(960, Math.max(560, vpW - 312 - 16));
    const educationCenterSpawn: WindowSpawnRect = {
      left: Math.max(educationCenterSafeLeft, Math.min(312, vpW - educationCenterW - 16)),
      top: Math.max(54, safeMenuH + 14),
      width: educationCenterW,
      height: Math.min(660, safeAvailH),
    };
    const basePreviewSpawn = spawnCentered(960, 660, 8);
    const previewSpawn: WindowSpawnRect = eduCenterOpen
      ? {
          left: Math.max(
            safeLeftMin,
            Math.min(vpW - basePreviewSpawn.width - 16, educationCenterSpawn.left + 44)
          ),
          top: Math.max(
            safeMenuH + 8,
            Math.min(vpH - safeDockReserve - basePreviewSpawn.height - 6, educationCenterSpawn.top + 38)
          ),
          width: basePreviewSpawn.width,
          height: basePreviewSpawn.height,
        }
      : basePreviewSpawn;
    const finderW = Math.min(520, safeAvailW);
    const finderSpawn: WindowSpawnRect = {
      left: Math.max(safeLeftMin, vpW - safeRightGutter - finderW),
      top: safeMenuH + 10,
      width: finderW,
      height: Math.min(380, safeAvailH),
    };
    const mailW = Math.min(480, safeAvailW);
    const mailH = Math.min(370, safeAvailH);
    const mailSpawn: WindowSpawnRect = {
      left: Math.max(safeLeftMin, vpW - safeRightGutter - mailW),
      top: Math.min(safeMenuH + 220, Math.max(safeMenuH + 10, vpH - safeDockReserve - mailH - 8)),
      width: mailW,
      height: mailH,
    };
    const gameSpawn = spawnCentered(920, 650, 8);
    const storeSpawn = spawnCentered(860, 620, 12);
    const telemetrySpawn = spawnCentered(660, 560, 14);
    const personalizeSpawn = spawnCentered(600, 560, 28);
    const chronicleW = Math.min(820, Math.max(360, safeAvailW - (safeAvailW >= 1180 ? 420 : 0)));
    const scrunchW = Math.min(420, safeAvailW);
    const curriculumSpawns: Record<CurriculumWindowId, WindowSpawnRect> = {
      'phonogram-chunk-studio': spawnCentered(1000, 640, 8),
      'ancient-chronicle': {
        left: safeLeftMin,
        top: safeMenuH + 10,
        width: chronicleW,
        height: Math.min(600, safeAvailH),
      },
      'scrunchmap-caller': {
        left: Math.max(safeLeftMin, vpW - safeRightGutter - scrunchW),
        top: safeMenuH + 48,
        width: scrunchW,
        height: Math.min(470, safeAvailH),
      },
      'maker-quest-snap': spawnCentered(960, 640, 12),
    };
    return {
      vpW,
      vpH,
      safeLeftMin,
      safeRightGutter,
      educationCenterSafeLeft,
      appsSpawn,
      gamesSpawn,
      grokbotSpawn,
      writerSpawn,
      slidesSpawn,
      sketchSpawn,
      classroomSpawn,
      clockSpawn,
      educationCenterSpawn,
      previewSpawn,
      finderSpawn,
      mailSpawn,
      gameSpawn,
      storeSpawn,
      telemetrySpawn,
      personalizeSpawn,
      curriculumSpawns,
    };
  }, [ageTheme, eduCenterOpen, todayCollapsed, viewportMetrics.height, viewportMetrics.width]);

  return {
    openWindows,
    setOpenWindows,
    minimizedWindows,
    setMinimizedWindows,
    windowOrder,
    setWindowOrder,
    fullscreenWindow,
    setFullscreenWindow,
    focusedWindow,
    focusedWindowRef,
    focusWindow,
    openOrFocus,
    toggleWindowFullscreen,
    minimizeWindow,
    closeWindow,
    zIndexFor,
    handleWindowSnapOrMaximize,
    ...spawns,
  };
}
