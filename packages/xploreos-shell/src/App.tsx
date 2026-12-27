import React, { Suspense } from 'react';
import './styles/tactile.css';
import './styles/themes.css';
import { BootSplashOverlay } from './components/BootSplashOverlay';
import { ProfilePicker } from './components/ProfilePicker';
import { ParentMode, preloadParentMode, rememberSession } from './components/shell-lazy';
import { ShellContext } from './context/ShellContext';
import { useShellController } from './hooks/useShellController';
import { MenuBar } from './components/MenuBar';
import { DesktopStage } from './components/DesktopStage';
import { AppWindowContent } from './components/AppWindowContent';
import { AppWindowSystem } from './components/AppWindowSystem';
import { AppWindowUtilities } from './components/AppWindowUtilities';
import { ShellOverlays } from './components/ShellOverlays';
import { DockBar } from './components/DockBar';
import { setFirstParentPin, unlockParent } from './utils/api';

export {
  preloadFinder,
  preloadEducationCenter,
  preloadWriter,
  preloadSlideStudio,
  preloadPreview,
  preloadMail,
  preloadGrokbot,
  preloadApps,
  preloadGames,
  preloadStore,
  preloadControlCenter,
  preloadSketch,
  preloadClock,
} from './components/shell-lazy';

export const App: React.FC = () => {
  const shell = useShellController();
  const {
    showBootSplash,
    setShowBootSplash,
    bootReady,
    bootReplay,
    setBootReplay,
    deviceControls,
    phase,
    setPhase,
    parentToken,
    setParentToken,
    activeChild,
    pickerProfiles,
    visualTheme,
    unreadByChild,
    mustChangePin,
    setMustChangePin,
    pinError,
    setPinError,
    enterChild,
    syncBootstrap,
    desktopRootRef,
    wallpaper,
    ageTheme,
    visualBrightnessFilter,
    handleDesktopPointerDown,
    handleDesktopPointerMove,
    handleDesktopPointerUp,
    handleDesktopContextMenu,
  } = shell;

  const bootSplashNode = showBootSplash ? (
    <BootSplashOverlay
      ready={bootReady}
      replay={bootReplay}
      muted={deviceControls.muted}
      volumePercent={deviceControls.volumePercent}
      onFinished={() => {
        setShowBootSplash(false);
        setBootReplay(false);
      }}
    />
  ) : null;

  if (phase === 'parent' && parentToken) {
    return (
      <>
        <Suspense
          fallback={
            <div
              style={{
                height: '100vh',
                display: 'grid',
                placeItems: 'center',
                background: 'var(--xplore-canvas-bg)',
                color: 'var(--xplore-text-muted)',
                fontSize: 14,
                fontWeight: 500,
              }}
            >
              Loading...
            </div>
          }
        >
          <ParentMode
            token={parentToken}
            onClose={() => {
              setParentToken(null);
              setPhase('picker');
              rememberSession('picker', null);
            }}
            onChanged={() => {
              void syncBootstrap();
            }}
          />
        </Suspense>
        {bootSplashNode}
      </>
    );
  }

  if (phase !== 'desk' || !activeChild) {
    return (
      <>
        <ProfilePicker
          profiles={pickerProfiles}
          visualTheme={visualTheme}
          unreadByChild={unreadByChild}
          mustChangePin={mustChangePin}
          pinError={pinError}
          showParentPin={phase === 'parent'}
          onPickChild={enterChild}
          onPickParent={() => {
            preloadParentMode();
            setPinError(null);
            setPhase('parent');
            rememberSession('parent', null);
          }}
          onCancelParent={() => {
            setPinError(null);
            setPhase('picker');
            rememberSession('picker', null);
          }}
          onSubmitPin={(pin) => {
            void unlockParent(pin).then((result) => {
              if (!result.ok || !result.token) {
                setMustChangePin(Boolean(result.mustChangePin));
                setPinError(result.error ?? 'Incorrect Parent PIN');
                return;
              }
              setPinError(null);
              setParentToken(result.token);
            });
          }}
          onSubmitNewPin={(pin) => {
            void setFirstParentPin(pin).then((result) => {
              if (!result.ok || !result.token) {
                setPinError(result.error ?? 'Choose a different PIN');
                return;
              }
              setMustChangePin(false);
              setPinError(null);
              setParentToken(result.token);
            });
          }}
        />
        {bootSplashNode}
      </>
    );
  }

  return (
    <ShellContext.Provider value={shell}>
      <div
        ref={desktopRootRef}
        data-testid="xploreos-desktop-root"
        data-wallpaper={wallpaper}
        data-age-theme={ageTheme}
        data-visual-theme={visualTheme}
        data-has-fullscreen={shell.fullscreenWindow ? 'true' : 'false'}
        data-reduced-transparency={shell.reducedTransparency ? 'true' : 'false'}
        className="xploreos-desktop-stage xploreos-desktop-root"
        onPointerDown={handleDesktopPointerDown}
        onPointerMove={handleDesktopPointerMove}
        onPointerUp={handleDesktopPointerUp}
        onContextMenu={handleDesktopContextMenu}
        style={{
          height: '100vh',
          width: '100vw',
          position: 'relative',
          overflow: 'clip',
          filter: visualBrightnessFilter,
          transition: 'filter 140ms ease',
        }}
      >
        <DesktopStage />
        <MenuBar />
        <AppWindowContent />
        <AppWindowSystem />
        <AppWindowUtilities />
        <ShellOverlays />
        <DockBar />
      </div>
      {bootSplashNode}
    </ShellContext.Provider>
  );
};
