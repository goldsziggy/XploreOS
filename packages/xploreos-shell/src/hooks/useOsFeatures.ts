import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppWindowId } from '../components/shell-lazy';
import type { DesktopNotificationItem } from '../components/NotificationCenterDrawer';
import type { SavedSnapPreview } from '../components/ScreenSnapOverlay';
import type { WindowLayoutCommand, WindowTileAction } from '../utils/window-layout';
import { onStudyTimerComplete } from '../utils/study-timer';
import { speakText } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

function classifyNotification(message: string): DesktopNotificationItem['category'] {
  const lower = message.toLowerCase();
  if (lower.includes('coin') || lower.includes('bonus') || lower.includes('unlock')) return 'coins';
  if (lower.includes('worksheet') || lower.includes('story') || lower.includes('school') || lower.includes('sketch')) return 'school';
  if (lower.includes('mail') || lower.includes('postcard')) return 'mail';
  if (lower.includes('timer') || lower.includes('clock')) return 'timer';
  return 'system';
}

export interface UseOsFeaturesParams {
  openWindows: AppWindowId[];
  minimizedWindows: AppWindowId[];
  windowOrder: AppWindowId[];
  setMinimizedWindows: React.Dispatch<React.SetStateAction<AppWindowId[]>>;
  setFullscreenWindow: React.Dispatch<React.SetStateAction<AppWindowId | null>>;
  openOrFocus: (id: AppWindowId) => void;
  showToast: (msg: string, ms?: number) => void;
}

export function useOsFeatures({
  openWindows,
  minimizedWindows,
  windowOrder,
  setMinimizedWindows,
  setFullscreenWindow,
  openOrFocus,
  showToast,
}: UseOsFeaturesParams) {
  const [showWindowMenu, setShowWindowMenu] = useState(false);
  const [showMissionControl, setShowMissionControl] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [studyFocusMode, setStudyFocusMode] = useState(false);
  const studyFocusRef = useRef(studyFocusMode);
  studyFocusRef.current = studyFocusMode;

  const [notifications, setNotifications] = useState<DesktopNotificationItem[]>([]);
  const [showScreenSnap, setShowScreenSnap] = useState(false);
  const [snapPreview, setSnapPreview] = useState<SavedSnapPreview | null>(null);
  const snapToastTimerRef = useRef<number | null>(null);
  const [sketchInitialDataUrl, setSketchInitialDataUrl] = useState<string | null>(null);
  const [windowLayoutCommands, setWindowLayoutCommands] = useState<Partial<Record<AppWindowId, WindowLayoutCommand>>>({});
  const layoutNonceRef = useRef(1);

  const recordNotification = useCallback((message: string, category?: DesktopNotificationItem['category']) => {
    const trimmed = message.trim();
    if (!trimmed) return;
    setNotifications((prev) => {
      const nextItem: DesktopNotificationItem = {
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        message: trimmed,
        category: category ?? classifyNotification(trimmed),
        createdAtMs: Date.now(),
        read: false,
      };
      return [nextItem, ...prev].slice(0, 40);
    });
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const toggleNotifications = useCallback(() => {
    setShowNotifications((prev) => {
      const next = !prev;
      if (next) {
        setNotifications((items) => items.map((i) => (i.read ? i : { ...i, read: true })));
      }
      return next;
    });
  }, []);

  const unreadNotificationCount = useMemo(
    () => notifications.reduce((acc, n) => acc + (n.read ? 0 : 1), 0),
    [notifications]
  );

  const dispatchWindowLayout = useCallback(
    (id: AppWindowId, action: WindowTileAction) => {
      openOrFocus(id);
      setFullscreenWindow((prev) => (prev === id ? null : prev));
      const nonce = layoutNonceRef.current++;
      setWindowLayoutCommands((prev) => ({ ...prev, [id]: { action, nonce, dispatchedAt: Date.now() } }));
    },
    [openOrFocus, setFullscreenWindow]
  );

  const tileTopTwoWindows = useCallback(() => {
    const visibleOrdered = [...windowOrder]
      .reverse()
      .filter((id) => openWindows.includes(id) && !minimizedWindows.includes(id));
    if (visibleOrdered.length === 0) {
      showToast('Open two windows to tile side-by-side.');
      return;
    }
    if (visibleOrdered.length === 1) {
      dispatchWindowLayout(visibleOrdered[0], 'left');
      return;
    }
    const [first, second] = visibleOrdered;
    const n1 = layoutNonceRef.current++;
    const n2 = layoutNonceRef.current++;
    setFullscreenWindow(null);
    const now = Date.now();
    setWindowLayoutCommands((prev) => ({
      ...prev,
      [first]: { action: 'left', nonce: n1, dispatchedAt: now },
      [second]: { action: 'right', nonce: n2, dispatchedAt: now },
    }));
  }, [dispatchWindowLayout, minimizedWindows, openWindows, setFullscreenWindow, showToast, windowOrder]);

  const minimizeAllWindows = useCallback(() => {
    setFullscreenWindow(null);
    setMinimizedWindows([...openWindows]);
  }, [openWindows, setFullscreenWindow, setMinimizedWindows]);

  const handleSnapSaved = useCallback(
    (preview: SavedSnapPreview) => {
      setSnapPreview(preview);
      if (snapToastTimerRef.current !== null) window.clearTimeout(snapToastTimerRef.current);
      snapToastTimerRef.current = window.setTimeout(() => setSnapPreview(null), 9000);
      recordNotification(`Screenshot saved to My Art/${preview.filename}`, 'school');
    },
    [recordNotification]
  );

  const dismissSnapPreview = useCallback(() => {
    setSnapPreview(null);
    if (snapToastTimerRef.current !== null) {
      window.clearTimeout(snapToastTimerRef.current);
      snapToastTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (snapToastTimerRef.current !== null) window.clearTimeout(snapToastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showWindowMenu && !showNotifications) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('.xploreos-menubar') || target.closest('[data-testid="notification-center-drawer"]'))) {
        return;
      }
      setShowWindowMenu(false);
      setShowNotifications(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [showNotifications, showWindowMenu]);

  // Announce Study Timer completion via SFX + TTS + Notification Center
  useEffect(() => {
    return onStudyTimerComplete((label) => {
      uiSfx.coinMintFanfare();
      const msg = `${label} finished! Great focus!`;
      recordNotification(msg, 'timer');
      showToast(msg, 5000);
      void speakText(msg);
    });
  }, [recordNotification, showToast]);

  return {
    showWindowMenu,
    setShowWindowMenu,
    showMissionControl,
    setShowMissionControl,
    showNotifications,
    setShowNotifications,
    toggleNotifications,
    notifications,
    unreadNotificationCount,
    recordNotification,
    clearNotifications,
    studyFocusMode,
    setStudyFocusMode,
    studyFocusRef,
    showScreenSnap,
    setShowScreenSnap,
    snapPreview,
    handleSnapSaved,
    dismissSnapPreview,
    sketchInitialDataUrl,
    setSketchInitialDataUrl,
    windowLayoutCommands,
    dispatchWindowLayout,
    tileTopTwoWindows,
    minimizeAllWindows,
  };
}
