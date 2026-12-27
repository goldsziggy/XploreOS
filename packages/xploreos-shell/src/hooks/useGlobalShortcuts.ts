import { useEffect, useRef } from 'react';
import type { ScreenTimeStatus } from '@xploreos/shared';
import type { SwitcherEntry } from '../components/CmdTabSwitcher';
import type { AppWindowId, ShellPhase } from '../components/shell-lazy';
import { installKioskGuard } from '../utils/kiosk-guard';
import { installShellGamepadNav } from '../utils/gamepad-nav';
import { returnToHomeShell } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

export interface UseGlobalShortcutsParams {
  isWebDemo: boolean;
  phase: ShellPhase;
  phaseRef: React.MutableRefObject<ShellPhase>;
  screenTime: ScreenTimeStatus | null;
  screenTimeBlockedRef: React.MutableRefObject<boolean>;
  freeExploreMode: boolean;
  showSpotlight: boolean;
  showSpotlightRef: React.MutableRefObject<boolean>;
  cmdTabOpen: boolean;
  cmdTabIndex: number;
  switcherEntries: SwitcherEntry[];
  focusedWindow: AppWindowId | null;
  focusedWindowRef: React.MutableRefObject<AppWindowId | null>;
  desktopIcons: ReadonlyArray<{ label: string; action: () => void }>;
  selectedDesktopIcons: string[];
  setBrowserGamepadNames: React.Dispatch<React.SetStateAction<string[]>>;
  setShowSpotlight: React.Dispatch<React.SetStateAction<boolean>>;
  setShowControlCenter: React.Dispatch<React.SetStateAction<boolean>>;
  setShowSystemMenu: React.Dispatch<React.SetStateAction<boolean>>;
  setShowFileMenu: React.Dispatch<React.SetStateAction<boolean>>;
  setActivePreviewMenu: React.Dispatch<React.SetStateAction<'view' | 'markup' | 'help' | null>>;
  setActiveEducationMenu: React.Dispatch<React.SetStateAction<'grade' | 'subject' | 'practice' | 'help' | null>>;
  setDesktopContextMenu: React.Dispatch<React.SetStateAction<any>>;
  setSelectedDesktopIcons: React.Dispatch<React.SetStateAction<string[]>>;
  setCmdTabOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setCmdTabIndex: React.Dispatch<React.SetStateAction<number>>;
  setSleepCurtain: React.Dispatch<React.SetStateAction<boolean>>;
  setFullscreenWindow: React.Dispatch<React.SetStateAction<AppWindowId | null>>;
  setShowWindowMenu: React.Dispatch<React.SetStateAction<boolean>>;
  setShowMissionControl: React.Dispatch<React.SetStateAction<boolean>>;
  setShowNotifications: React.Dispatch<React.SetStateAction<boolean>>;
  setShowScreenSnap: React.Dispatch<React.SetStateAction<boolean>>;
  dispatchWindowLayout: (id: AppWindowId, action: 'left' | 'right' | 'maximize' | 'center') => void;
  closeWindow: (id: AppWindowId) => void;
  minimizeWindow: (id: AppWindowId) => void;
  confirmSwitcherEntry: (entry: SwitcherEntry) => void;
  toggleWindowFullscreen: (id: AppWindowId, force?: boolean) => void;
  handleUnifiedPrint: () => Promise<void>;
  showToast: (msg: string, ms?: number) => void;
}

export function useGlobalShortcuts(p: UseGlobalShortcutsParams): void {
  const {
    isWebDemo,
    phase,
    phaseRef,
    screenTime,
    screenTimeBlockedRef,
    freeExploreMode,
    showSpotlight,
    showSpotlightRef,
    cmdTabOpen,
    cmdTabIndex,
    switcherEntries,
    focusedWindow,
    focusedWindowRef,
    desktopIcons,
    selectedDesktopIcons,
    setBrowserGamepadNames,
    setShowSpotlight,
    setShowControlCenter,
    setShowSystemMenu,
    setShowFileMenu,
    setActivePreviewMenu,
    setActiveEducationMenu,
    setDesktopContextMenu,
    setSelectedDesktopIcons,
    setCmdTabOpen,
    setCmdTabIndex,
    setSleepCurtain,
    setFullscreenWindow,
    setShowWindowMenu,
    setShowMissionControl,
    setShowNotifications,
    setShowScreenSnap,
    dispatchWindowLayout,
    closeWindow,
    minimizeWindow,
    confirmSwitcherEntry,
    toggleWindowFullscreen,
    handleUnifiedPrint,
    showToast,
  } = p;

  // Defense-in-depth kiosk lockdown (skipped in web-demo so visitors can inspect/scroll freely)
  useEffect(() => {
    if (isWebDemo) return;
    return installKioskGuard(window);
  }, [isWebDemo]);

  // Zero-idle-CPU W3C Gamepad API listener (USB & Bluetooth 8BitDo / Xbox / Switch / PS)
  useEffect(() => {
    return installShellGamepadNav({
      onChange: (pads) => setBrowserGamepadNames(pads.map((pad) => pad.label)),
      onConnectToast: (label) => {
        uiSfx.coinMintFanfare();
        showToast(`Controller connected: ${label}`, 3200);
      },
    });
  }, [setBrowserGamepadNames, showToast]);

  const shortcutsRef = useRef({
    closeWindow,
    cmdTabIndex,
    cmdTabOpen,
    confirmSwitcherEntry,
    desktopIcons,
    dispatchWindowLayout,
    focusedWindow,
    handleUnifiedPrint,
    minimizeWindow,
    selectedDesktopIcons,
    switcherEntries,
    toggleWindowFullscreen,
  });
  shortcutsRef.current = {
    closeWindow,
    cmdTabIndex,
    cmdTabOpen,
    confirmSwitcherEntry,
    desktopIcons,
    dispatchWindowLayout,
    focusedWindow,
    handleUnifiedPrint,
    minimizeWindow,
    selectedDesktopIcons,
    switcherEntries,
    toggleWindowFullscreen,
  };

  // Global Keyboard Shortcuts: Cmd+Space, Cmd/Alt+Tab, F12 Home, Desktop Arrow-Key Navigation, Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const cur = shortcutsRef.current;
      const gameFocused = document.activeElement instanceof HTMLIFrameElement;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'F12') {
        e.preventDefault();
        void returnToHomeShell();
        return;
      }

      // Unified Cmd+Tab / Alt+Tab App Switcher
      if ((e.metaKey || e.altKey) && e.key === 'Tab' && cur.switcherEntries.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        if (!cur.cmdTabOpen) {
          setCmdTabOpen(true);
          setCmdTabIndex(cur.switcherEntries.length > 1 ? 1 : 0);
        } else {
          const len = cur.switcherEntries.length;
          setCmdTabIndex((idx) => (idx + (e.shiftKey ? -1 : 1) + len) % len);
        }
        return;
      }

      if (cur.cmdTabOpen && e.key === 'Enter') {
        e.preventDefault();
        const entry = cur.switcherEntries[cur.cmdTabIndex];
        if (entry) cur.confirmSwitcherEntry(entry);
        return;
      }

      if (gameFocused && (e.key === 'Tab' || e.key.startsWith('Arrow'))) return;

      if ((e.metaKey || e.ctrlKey) && e.code === 'Space') {
        e.preventDefault();
        uiSfx.clickThunk();
        setShowSystemMenu(false);
        setShowWindowMenu(false);
        setShowControlCenter(false);
        setShowNotifications(false);
        setShowSpotlight((s) => !s);
        return;
      }

      // Mission Control (Ctrl + ArrowUp)
      if (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.key === 'ArrowUp' && phaseRef.current === 'desk') {
        e.preventDefault();
        uiSfx.windowSnap();
        setShowSpotlight(false);
        setShowWindowMenu(false);
        setShowSystemMenu(false);
        setShowControlCenter(false);
        setShowNotifications(false);
        setShowMissionControl((s) => !s);
        return;
      }

      // Xplore Snap Screenshot (Cmd/Ctrl + Shift + 4)
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && (e.key === '4' || e.code === 'Digit4') && phaseRef.current === 'desk') {
        e.preventDefault();
        uiSfx.clickThunk();
        setShowSpotlight(false);
        setShowWindowMenu(false);
        setShowMissionControl(false);
        setShowScreenSnap(true);
        return;
      }

      // Keyboard Window Tiling (Ctrl + Alt + Left / Right / Up / C)
      if (e.ctrlKey && e.altKey && !e.metaKey && !e.shiftKey && phaseRef.current === 'desk' && cur.focusedWindow) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          uiSfx.windowSnap();
          cur.dispatchWindowLayout(cur.focusedWindow, 'left');
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          uiSfx.windowSnap();
          cur.dispatchWindowLayout(cur.focusedWindow, 'right');
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          uiSfx.windowSnap();
          cur.dispatchWindowLayout(cur.focusedWindow, 'maximize');
          return;
        }
        if (e.key.toLowerCase() === 'c') {
          e.preventDefault();
          uiSfx.windowSnap();
          cur.dispatchWindowLayout(cur.focusedWindow, 'center');
          return;
        }
      }

      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'p') {
        if (phaseRef.current === 'desk') {
          e.preventDefault();
          void cur.handleUnifiedPrint();
          return;
        }
      }

      if (
        phaseRef.current === 'desk' &&
        cur.focusedWindow &&
        (e.key === 'F11' || (e.metaKey && e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f'))
      ) {
        e.preventDefault();
        uiSfx.windowSnap();
        cur.toggleWindowFullscreen(cur.focusedWindow);
        return;
      }

      if (e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey && cur.focusedWindow) {
        const lower = e.key.toLowerCase();
        if (lower === 'w') {
          e.preventDefault();
          cur.closeWindow(cur.focusedWindow);
          return;
        }
        if (lower === 'm') {
          e.preventDefault();
          cur.minimizeWindow(cur.focusedWindow);
          return;
        }
      }

      if (e.key === 'Escape') {
        setCmdTabOpen(false);
        setShowSpotlight(false);
        setShowSystemMenu(false);
        setShowWindowMenu(false);
        setShowControlCenter(false);
        setShowMissionControl(false);
        setShowNotifications(false);
        setShowScreenSnap(false);
        setDesktopContextMenu(null);
        setSleepCurtain(false);
        return;
      }

      // Desktop Icon Arrow-Key Navigation when no input is focused and desktop has selection or no active window
      if (!isTyping && !cur.focusedWindow && cur.desktopIcons.length > 0) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const selected = cur.selectedDesktopIcons[0];
          const curIdx = cur.desktopIcons.findIndex((i) => i.label === selected);
          const step = e.key === 'ArrowDown' ? 1 : -1;
          const nextIdx = curIdx < 0 ? 0 : (curIdx + step + cur.desktopIcons.length) % cur.desktopIcons.length;
          setSelectedDesktopIcons([cur.desktopIcons[nextIdx].label]);
        } else if (e.key === 'Enter' && cur.selectedDesktopIcons.length > 0) {
          const match = cur.desktopIcons.find((i) => i.label === cur.selectedDesktopIcons[0]);
          if (match) {
            e.preventDefault();
            match.action();
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const cur = shortcutsRef.current;
      if (cur.cmdTabOpen && (e.key === 'Meta' || e.key === 'Alt')) {
        const entry = cur.switcherEntries[cur.cmdTabIndex];
        if (entry) cur.confirmSwitcherEntry(entry);
        else setCmdTabOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    phaseRef,
    setCmdTabIndex,
    setCmdTabOpen,
    setDesktopContextMenu,
    setSelectedDesktopIcons,
    setShowControlCenter,
    setShowMissionControl,
    setShowNotifications,
    setShowScreenSnap,
    setShowSpotlight,
    setShowSystemMenu,
    setShowWindowMenu,
    setSleepCurtain,
  ]);

  useEffect(() => {
    const blocked = Boolean(screenTime?.timeUp || screenTime?.bedtimeActive) && !freeExploreMode;
    if (phase !== 'desk' || blocked) {
      setFullscreenWindow(null);
    }
  }, [phase, screenTime?.timeUp, screenTime?.bedtimeActive, freeExploreMode]);
}
