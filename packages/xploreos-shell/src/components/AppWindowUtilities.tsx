import React, { Suspense } from 'react';
import { MacWindow } from './MacWindow';
import { XploreClock, XploreSketch, WindowLazyFallback } from './shell-lazy';
import { useShell } from '../context/ShellContext';
import { useWindowActions } from '../hooks/useWindowActions';

const UTILITY_WINDOW_IDS = ['sketch', 'clock'] as const;

export const AppWindowUtilities: React.FC = () => {
  const {
    activeChild,
    openWindows,
    minimizedWindows,
    focusedWindow,
    fullscreenWindow,
    showSpotlight,
    visualTheme,
    zIndexFor,
    sketchSpawn,
    clockSpawn,
    safeLeftMin,
    safeRightGutter,
    windowLayoutCommands,
    sketchInitialDataUrl,
    focusWindow,
    closeWindow,
    minimizeWindow,
    toggleWindowFullscreen,
    handleUnifiedPrint,
    handleWindowSnapOrMaximize,
    openFinderAt,
    handleFilesMutated,
    handleStoryNotify,
  } = useShell();

  const actions = useWindowActions(UTILITY_WINDOW_IDS, {
    focusWindow,
    closeWindow,
    minimizeWindow,
    toggleWindowFullscreen,
    handleUnifiedPrint,
  });

  if (!activeChild) return null;

  return (
    <>
      {openWindows.includes('sketch') && (
        <MacWindow
          windowId="sketch"
          title="Xplore Sketch — Paint Studio"
          focused={focusedWindow === 'sketch'}
          minimized={minimizedWindows.includes('sketch')}
          zIndex={zIndexFor('sketch')}
          left={sketchSpawn.left}
          top={sketchSpawn.top}
          width={sketchSpawn.width}
          height={sketchSpawn.height}
          minWidth={520}
          minHeight={400}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.sketch ?? null}
          noPadding
          onFocus={actions.sketch.onFocus}
          onClose={actions.sketch.onClose}
          onMinimize={actions.sketch.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'sketch'}
          onToggleFullscreen={actions.sketch.onToggleFullscreen}
          onPrint={actions.sketch.onPrint}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <XploreSketch
              visualTheme={visualTheme}
              focused={focusedWindow === 'sketch' && !showSpotlight}
              initialImageDataUrl={sketchInitialDataUrl}
              onOpenFinder={openFinderAt}
              onSaved={() => handleFilesMutated()}
              onNotify={handleStoryNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {openWindows.includes('clock') && (
        <MacWindow
          windowId="clock"
          title="Xplore Clock — Study Timer"
          focused={focusedWindow === 'clock'}
          minimized={minimizedWindows.includes('clock')}
          zIndex={zIndexFor('clock')}
          left={clockSpawn.left}
          top={clockSpawn.top}
          width={clockSpawn.width}
          height={clockSpawn.height}
          minWidth={360}
          minHeight={420}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.clock ?? null}
          noPadding
          onFocus={actions.clock.onFocus}
          onClose={actions.clock.onClose}
          onMinimize={actions.clock.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'clock'}
          onToggleFullscreen={actions.clock.onToggleFullscreen}
          onPrint={actions.clock.onPrint}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <XploreClock visualTheme={visualTheme} />
          </Suspense>
        </MacWindow>
      )}
    </>
  );
};
