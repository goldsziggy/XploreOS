import React, { Suspense } from 'react';
import {
  Folder,
  Monitor,
  Palette,
  Zap,
} from 'lucide-react';
import {
  TactileDesktopIcon,
} from '../components/TactileIcon';
import {
  DailyChecklist,
} from '../components/DailyChecklist';
import {
  DictationHud,
} from '../components/DictationHud';
import { preloadFinder, preloadGames, ControlCenter } from './shell-lazy';

import { useShell } from '../context/ShellContext';

export const DesktopStage: React.FC = () => {
  const {
    dictation,
    uninsertedTranscript,
    todayCollapsed,
    checklistRefreshNonce,
    curriculumRefreshNonce,
    visualTheme,
    guideOverride,
    macKeyboardMode,
    aiDisplayName,
    toastBanner,
    selectedDesktopIcons,
    setSelectedDesktopIcons,
    setDesktopContextMenu,
    desktopIconRefs,
    desktopMarquee,
    activeChild,
    ageTheme,
    deviceControls,
    setDeviceControls,
    showControlCenter,
    controlCenterMounted,
    controlCenterSection,
    gamepadsState,
    setGamepadsState,
    browserGamepadNames,
    controlCenterNonce,
    nightWarmth,
    readAloudEnabled,
    hardwareOsd,
    quickSettingsTriggerRef,
    dismissUninsertedTranscript,
    openOrFocus,
    handleInsertUninsertedToCompass,
    handleTodaySummaryChange,
    handleToggleTodayCollapse,
    handleOpenEducationCenter,
    handleControlCenterNotify,
    handleCloseControlCenter,
    handleToggleNightWarmth,
    handleToggleReadAloud,
    handleToggleMacKeyboardMode,
    handleCurriculumChange,
    handleLaunchAssignment,
    handleLaunchChecklistItem,
    desktopIcons,
  } = useShell();

  if (!activeChild) return null;

  return (
    <>
      {/* Desktop Rubber-Band Marquee Box */}
      {desktopMarquee && (desktopMarquee.w > 5 || desktopMarquee.h > 5) && (
        <div
          className="xploreos-marquee"
          style={{
            left: desktopMarquee.x,
            top: desktopMarquee.y,
            width: desktopMarquee.w,
            height: desktopMarquee.h,
          }}
        />
      )}
      {/* Avionics Control Center Popover (Mock 15) */}
      {controlCenterMounted && (
        <Suspense fallback={null}>
          <ControlCenter
            open={showControlCenter}
            controls={deviceControls}
            warmLightEnabled={nightWarmth}
            macKeyboardMode={macKeyboardMode}
            readAloudEnabled={readAloudEnabled}
            gamepads={gamepadsState}
            browserGamepadNames={browserGamepadNames}
            initialSection={controlCenterSection}
            openNonce={controlCenterNonce}
            triggerContainerRef={quickSettingsTriggerRef}
            onControlsChange={setDeviceControls}
            onGamepadsChange={setGamepadsState}
            onToggleWarmLight={handleToggleNightWarmth}
            onToggleMacKeyboardMode={handleToggleMacKeyboardMode}
            onToggleReadAloud={handleToggleReadAloud}
            onClose={handleCloseControlCenter}
            onNotify={handleControlCenterNotify}
          />
        </Suspense>
      )}

      {/* Hardware Hotkey OSD */}
      {hardwareOsd && (() => {
        const c = hardwareOsd.controls;
        let label = 'Sound';
        let valuePct = c.muted ? 0 : Math.min(c.volumePercent, c.maxVolumePercent);
        let fillColor = c.muted ? 'var(--xplore-semantic-stop)' : 'var(--xplore-semantic-warn)';
        if (hardwareOsd.kind === 'brightness') {
          label = 'Display';
          valuePct = c.brightnessPercent;
        } else if (hardwareOsd.kind === 'keyboard') {
          label = 'Keyboard';
          valuePct = c.keyboardBacklightPercent;
          fillColor = 'var(--xplore-accent-cyan)';
        } else if (hardwareOsd.kind === 'power') {
          label = c.acConnected ? 'MagSafe Connected' : 'On Battery';
          valuePct = c.batteryPercent ?? 100;
          fillColor = c.acConnected ? 'var(--xplore-semantic-ok)' : 'var(--xplore-semantic-warn)';
        }
        const totalPips = 16;
        const litPips = Math.round((Math.max(0, Math.min(100, valuePct)) / 100) * totalPips);
        return (
          <div
            data-testid="hardware-hotkey-osd"
            className="xploreos-hw-osd"
            role="status"
            aria-live="polite"
            style={{ color: 'var(--xplore-text-primary)' }}
          >
            <div style={{ fontSize: 13.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {hardwareOsd.kind === 'power' && <Zap size={14} color={fillColor} />}
              {label} · {valuePct}%
            </div>
            <div className="xploreos-hw-osd-pips" aria-hidden="true">
              {Array.from({ length: totalPips }, (_, i) => (
                <span
                  key={i}
                  className="xploreos-hw-osd-pip"
                  style={{ background: i < litPips ? fillColor : 'rgba(148, 163, 184, 0.28)' }}
                />
              ))}
            </div>
          </div>
        );
      })()}

      {/* Dictation Waveform HUD (Non-Focus-Stealing) */}
      <DictationHud
        dictation={dictation}
        aiDisplayName={aiDisplayName}
        uninsertedTranscript={uninsertedTranscript}
        onInsertUninsertedToCompass={handleInsertUninsertedToCompass}
        onDismissUninserted={dismissUninsertedTranscript}
      />

      {/* Theme-Aware Toast Banner */}
      {toastBanner && (
        <div
          data-testid="screen-toast-banner"
          className="xploreos-save-sheet"
          style={{
            position: 'absolute',
            top: 48,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--xplore-surface-elevated)',
            border: '1px solid var(--xplore-border-strong)',
            borderRadius: 999,
            padding: '7px 18px',
            fontWeight: 600,
            fontSize: 13,
            color: 'var(--xplore-text-primary)',
            boxShadow: visualTheme === 'toybox' ? '3px 3px 0 #1E293B' : '0 14px 32px rgba(0, 0, 0, 0.28)',
            zIndex: 95,
            maxWidth: '82vw',
            textAlign: 'center',
          }}
        >
          {toastBanner}
        </div>
      )}

      {/* Collapsible Left TODAY Drawer (Mock 14) */}
      <DailyChecklist
        theme={ageTheme}
        childName={activeChild.displayName}
        guideOverride={guideOverride}
        collapsed={todayCollapsed}
        refreshNonce={checklistRefreshNonce}
        curriculumRefreshNonce={curriculumRefreshNonce}
        onToggleCollapse={handleToggleTodayCollapse}
        onSummaryChange={handleTodaySummaryChange}
        onLaunchAssignment={handleLaunchAssignment}
        onLaunchItem={handleLaunchChecklistItem}
        onCurriculumChange={handleCurriculumChange}
        onOpenClassroom={() => openOrFocus('classroom')}
        onOpenEducationCenter={() => handleOpenEducationCenter({ refresh: true })}
      />

      {/* Right-Aligned 4 Spatial Desktop Icons (Mock 14) */}
      <aside
        onClick={(e) => e.stopPropagation()}
        onMouseOver={(e) => {
          const icon = (e.target as HTMLElement).closest<HTMLElement>('[data-desktop-icon]')?.dataset.desktopIcon;
          if (icon === 'Games') preloadGames();
          else if (icon) preloadFinder();
        }}
        onFocus={(e) => {
          const icon = (e.target as HTMLElement).dataset.desktopIcon;
          if (icon === 'Games') preloadGames();
          else if (icon) preloadFinder();
        }}
        style={{
          position: 'absolute',
          right: 16,
          top: 56,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          alignItems: 'center',
          zIndex: 10,
        }}
      >
        {desktopIcons.map((item) => (
          <TactileDesktopIcon
            key={item.label}
            label={item.label}
            kind={item.kind}
            selected={selectedDesktopIcons.includes(item.label)}
            iconRef={(el) => {
              if (el) desktopIconRefs.current.set(item.label, el);
              else desktopIconRefs.current.delete(item.label);
            }}
            onSelect={(e) => {
              if (e.metaKey || e.ctrlKey) {
                setSelectedDesktopIcons((prev) =>
                  prev.includes(item.label) ? prev.filter((x) => x !== item.label) : [...prev, item.label]
                );
              } else {
                setSelectedDesktopIcons([item.label]);
              }
            }}
            onOpen={item.action}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setSelectedDesktopIcons([item.label]);
              setDesktopContextMenu({
                x: e.clientX,
                y: e.clientY,
                items: [
                  { id: 'open', label: `Open ${item.label}`, icon: <Folder size={14} />, onSelect: item.action },
                  { id: 'personalize', label: 'Personalize...', icon: <Palette size={14} />, dividerBefore: true, onSelect: () => openOrFocus('personalize') },
                  { id: 'telemetry', label: 'About XploreOS', icon: <Monitor size={14} />, onSelect: () => openOrFocus('telemetry') },
                ],
              });
            }}
          />
        ))}
      </aside>
    </>
  );
};
