import { useEffect } from 'react';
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

  // Global Keyboard Shortcuts: Cmd+Space, Cmd/Alt+Tab, F12 Home, Desktop Arrow-Key Navigation, Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
      if ((e.metaKey || e.altKey) && e.key === 'Tab' && switcherEntries.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        if (!cmdTabOpen) {
          setCmdTabOpen(true);
          setCmdTabIndex(switcherEntries.length > 1 ? 1 : 0);
        } else {
          setCmdTabIndex((idx) => (idx + (e.shiftKey ? -1 : 1) + switcherEntries.length) % switcherEntries.length);
        }
        return;
      }

      if (cmdTabOpen && e.key === 'Enter') {
        e.preventDefault();
        const entry = switcherEntries[cmdTabIndex];
        if (entry) confirmSwitcherEntry(entry);
        return;
      }

      if (gameFocused && (e.key === 'Tab' || e.key.startsWith('Arrow'))) return;

      if ((e.metaKey || e.ctrlKey) && e.code === 'Space') {
        e.preventDefault();
        uiSfx.clickThunk();
        setShowSystemMenu(false);
        setShowControlCenter(false);
        setShowSpotlight((s) => !s);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'p') {
        if (phaseRef.current === 'desk') {
          e.preventDefault();
          void handleUnifiedPrint();
          return;
        }
      }

      if (
        phaseRef.current === 'desk' &&
        focusedWindow &&
        (e.key === 'F11' || (e.metaKey && e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f'))
      ) {
        e.preventDefault();
        uiSfx.windowSnap();
        toggleWindowFullscreen(focusedWindow);
        return;
      }

      if (e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey && focusedWindow) {
        const lower = e.key.toLowerCase();
        if (lower === 'w') {
          e.preventDefault();
          closeWindow(focusedWindow);
          return;
        }
        if (lower === 'm') {
          e.preventDefault();
          minimizeWindow(focusedWindow);
          return;
        }
      }

      if (e.key === 'Escape') {
        setCmdTabOpen(false);
        setShowSpotlight(false);
        setShowSystemMenu(false);
        setShowControlCenter(false);
        setDesktopContextMenu(null);
        setSleepCurtain(false);
        return;
      }

      // Desktop Icon Arrow-Key Navigation when no input is focused and desktop has selection or no active window
      if (!isTyping && !focusedWindow && desktopIcons.length > 0) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const cur = selectedDesktopIcons[0];
          const curIdx = desktopIcons.findIndex((i) => i.label === cur);
          const step = e.key === 'ArrowDown' ? 1 : -1;
          const nextIdx = curIdx < 0 ? 0 : (curIdx + step + desktopIcons.length) % desktopIcons.length;
          setSelectedDesktopIcons([desktopIcons[nextIdx].label]);
        } else if (e.key === 'Enter' && selectedDesktopIcons.length > 0) {
          const match = desktopIcons.find((i) => i.label === selectedDesktopIcons[0]);
          if (match) {
            e.preventDefault();
            match.action();
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (cmdTabOpen && (e.key === 'Meta' || e.key === 'Alt')) {
        const entry = switcherEntries[cmdTabIndex];
        if (entry) confirmSwitcherEntry(entry);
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
    closeWindow,
    cmdTabIndex,
    cmdTabOpen,
    confirmSwitcherEntry,
    desktopIcons,
    focusedWindow,
    handleUnifiedPrint,
    minimizeWindow,
    selectedDesktopIcons,
    switcherEntries,
    toggleWindowFullscreen,
  ]);

  useEffect(() => {
    const blocked = Boolean(screenTime?.timeUp || screenTime?.bedtimeActive) && !freeExploreMode;
    if (phase !== 'desk' || blocked) {
      setFullscreenWindow(null);
    }
  }, [phase, screenTime?.timeUp, screenTime?.bedtimeActive, freeExploreMode]);
}
