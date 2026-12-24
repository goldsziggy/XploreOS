import React, { Suspense } from 'react';
import {
  SHELL_APP_SLUGS,
} from '@xploreos/shared';
import {
  Compass,
} from 'lucide-react';
import {
  MacWindow,
} from '../components/MacWindow';
import { EducationCenter, StoryWriter, SlideStudio, GrokbotPal, AppsLauncher, GamesLibrary, RewardStore, WindowLazyFallback } from './shell-lazy';

import { useShell } from '../context/ShellContext';

export const AppWindowContent: React.FC = () => {
  const {
    coins,
    apps,
    freeExploreMode,
    unlockedSlugs,
    openWindows,
    minimizedWindows,
    focusedWindow,
    dictation,
    setCurriculumEnrollments,
    mcpCommands,
    mcpLive,
    visualTheme,
    grokbotRefreshNonce,
    grokbotStreamUpdate,
    aiDisplayName,
    appsFilter,
    setAppsFilter,
    gameProgress,
    gamesWindowTitle,
    writerWindowTitle,
    setWriterWindowTitle,
    slidesWindowTitle,
    setSlidesWindowTitle,
    rattlingSlug,
    showSpotlight,
    writerFileAction,
    slidesFileAction,
    educationCenterRefreshNonce,
    educationCenterWindowTitle,
    setEducationCenterWindowTitle,
    educationCenterMenuCommand,
    setEducationCenterNavState,
    educationCenterDictationEvent,
    activeChild,
    ageTheme,
    gamepadsState,
    browserGamepadNames,
    filesRefreshNonce,
    storeRefreshNonce,
    externalStoryDoc,
    externalSlideDeck,
    activeWritingPrompt,
    showToast,
    deliverDictatedTranscript,
    focusWindow,
    handleWindowSnapOrMaximize,
    fullscreenWindow,
    toggleWindowFullscreen,
    minimizeWindow,
    closeWindow,
    handleOpenGamesLibrary,
    handleOpenEducationCenter,
    handleOpenEducationWorksheet,
    handleOpenEducationWorksheetById,
    handleOpenCompassPdf,
    handleSlideDeckSave,
    handleGamesViewChange,
    handleCoinsSynced,
    handleStorySave,
    handleGrokbotNotify,
    handleStoryNotify,
    handleBuddyInfoChange,
    handleUnifiedPrint,
    openFinderAt,
    handleOpenControllers,
    launchApp,
    handleOpenOfficeApp,
    openCurriculumTarget,
    handleSendToStoryWriter,
    visibleCatalogApps,
    zIndexFor,
    appsSpawn,
    gamesSpawn,
    grokbotSpawn,
    writerSpawn,
    slidesSpawn,
    educationCenterSpawn,
    storeSpawn,
    safeLeftMin,
    safeRightGutter,
    educationCenterSafeLeft,
  } = useShell();

  if (!activeChild) return null;

  return (
    <>
      {/* ============================================================
          Real Draggable / 8-Edge Resizable / Snappable Windows
         ============================================================ */}

      {/* Unified Apps Window (Mock 15) */}
      {openWindows.includes('apps') && (
        <MacWindow
          windowId="apps"
          title="Apps"
          focused={focusedWindow === 'apps'}
          minimized={minimizedWindows.includes('apps')}
          zIndex={zIndexFor('apps')}
          left={appsSpawn.left}
          top={appsSpawn.top}
          width={appsSpawn.width}
          height={appsSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('apps')}
          onClose={() => closeWindow('apps')}
          onMinimize={() => minimizeWindow('apps')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'apps'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('apps', next)}
          onPrint={() => void handleUnifiedPrint('apps')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <AppsLauncher
              apps={visibleCatalogApps}
              filter={appsFilter}
              unlockedSlugs={unlockedSlugs}
              freeExploreMode={freeExploreMode}
              rattlingSlug={rattlingSlug}
              onFilterChange={setAppsFilter}
              onLaunch={launchApp}
              onOpenOfficeApp={handleOpenOfficeApp}
              onOpenGamesLibrary={handleOpenGamesLibrary}
              onOpenEducationCenter={() => handleOpenEducationCenter({ refresh: true })}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Unified Plex-Style Games Library & 3D Open Box Inspector */}
      {openWindows.includes('games') && (
        <MacWindow
          windowId="games"
          title={gamesWindowTitle}
          focused={focusedWindow === 'games'}
          minimized={minimizedWindows.includes('games')}
          zIndex={zIndexFor('games')}
          left={gamesSpawn.left}
          top={gamesSpawn.top}
          width={gamesSpawn.width}
          height={gamesSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('games')}
          onClose={() => closeWindow('games')}
          onMinimize={() => minimizeWindow('games')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'games'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('games', next)}
          onPrint={() => void handleUnifiedPrint('games')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <GamesLibrary
              apps={visibleCatalogApps}
              visualTheme={visualTheme}
              gameProgress={gameProgress}
              unlockedSlugs={unlockedSlugs}
              freeExploreMode={freeExploreMode}
              coins={coins}
              rattlingSlug={rattlingSlug}
              dictation={dictation}
              gamepads={gamepadsState}
              browserGamepadNames={browserGamepadNames}
              focused={focusedWindow === 'games' && !showSpotlight}
              onOpenControllers={handleOpenControllers}
              onDictationTranscript={deliverDictatedTranscript}
              onLaunch={launchApp}
              onViewChange={handleGamesViewChange}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Kid Reward Store Window */}
      {openWindows.includes('store') && (
        <MacWindow
          windowId="store"
          title="Reward Store"
          focused={focusedWindow === 'store'}
          minimized={minimizedWindows.includes('store')}
          zIndex={zIndexFor('store')}
          left={storeSpawn.left}
          top={storeSpawn.top}
          width={storeSpawn.width}
          height={storeSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('store')}
          onClose={() => closeWindow('store')}
          onMinimize={() => minimizeWindow('store')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'store'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('store', next)}
          onPrint={() => void handleUnifiedPrint('store')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <RewardStore
              coins={coins}
              childName={activeChild.displayName}
              visualTheme={visualTheme}
              playApps={visibleCatalogApps.filter((a) => a.economyTier === 'play')}
              unlockedSlugs={unlockedSlugs}
              freeExploreMode={freeExploreMode}
              refreshNonce={storeRefreshNonce}
              onCoinsUpdated={handleCoinsSynced}
              onLaunchGame={(app) => void launchApp(app)}
              onOpenGamesLibrary={handleOpenGamesLibrary}
              onNotify={(msg) => showToast(msg)}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Ask Compass Window (Mock 14) */}
      {openWindows.includes('grokbot') && (
        <MacWindow
          windowId="grokbot"
          title={`Ask ${aiDisplayName}`}
          focused={focusedWindow === 'grokbot'}
          minimized={minimizedWindows.includes('grokbot')}
          zIndex={zIndexFor('grokbot')}
          left={grokbotSpawn.left}
          top={grokbotSpawn.top}
          width={grokbotSpawn.width}
          height={grokbotSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('grokbot')}
          onClose={() => closeWindow('grokbot')}
          onMinimize={() => minimizeWindow('grokbot')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'grokbot'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('grokbot', next)}
          onPrint={() => void handleUnifiedPrint('grokbot')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <GrokbotPal
              visualTheme={visualTheme}
              displayNameOverride={aiDisplayName}
              refreshNonce={grokbotRefreshNonce}
              focused={focusedWindow === 'grokbot' && !showSpotlight}
              artRefreshNonce={filesRefreshNonce}
              streamUpdate={grokbotStreamUpdate}
              dictation={dictation}
              onDictationTranscript={deliverDictatedTranscript}
              onBuddyInfoChange={handleBuddyInfoChange}
              onCoinsUpdated={handleCoinsSynced}
              onSendToStoryWriter={handleSendToStoryWriter}
              onOpenPdf={handleOpenCompassPdf}
              onNotify={handleGrokbotNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Xplore Docs Window (Upgraded Word-Style Story Writer) */}
      {openWindows.includes('writer') && (
        <MacWindow
          windowId="writer"
          title={`Xplore Docs — ${writerWindowTitle}`}
          focused={focusedWindow === 'writer'}
          minimized={minimizedWindows.includes('writer')}
          zIndex={zIndexFor('writer')}
          left={writerSpawn.left}
          top={writerSpawn.top}
          width={writerSpawn.width}
          height={writerSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('writer')}
          onClose={() => closeWindow('writer')}
          onMinimize={() => minimizeWindow('writer')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'writer'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('writer', next)}
          onPrint={() => void handleUnifiedPrint('writer')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <StoryWriter
              theme={ageTheme}
              visualTheme={visualTheme}
              aiDisplayName={aiDisplayName}
              mcpCommand={mcpCommands[SHELL_APP_SLUGS.storyWriter] ?? null}
              mcpLive={mcpLive}
              focused={focusedWindow === 'writer' && !showSpotlight}
              externalDocument={externalStoryDoc}
              fileActionCommand={writerFileAction}
              activePrompt={activeWritingPrompt}
              artRefreshNonce={filesRefreshNonce}
              dictation={dictation}
              onDictationTranscript={deliverDictatedTranscript}
              onTitleChange={setWriterWindowTitle}
              onOpenFinder={openFinderAt}
              onSave={handleStorySave}
              onNotify={handleStoryNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Slide Studio Window (Kid-First PowerPoint-Style Presentations) */}
      {openWindows.includes('slides') && (
        <MacWindow
          windowId="slides"
          title={`Slide Studio — ${slidesWindowTitle}`}
          focused={focusedWindow === 'slides'}
          minimized={minimizedWindows.includes('slides')}
          zIndex={zIndexFor('slides')}
          left={slidesSpawn.left}
          top={slidesSpawn.top}
          width={slidesSpawn.width}
          height={slidesSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('slides')}
          onClose={() => closeWindow('slides')}
          onMinimize={() => minimizeWindow('slides')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'slides'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('slides', next)}
          onPrint={() => void handleUnifiedPrint('slides')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <SlideStudio
              visualTheme={visualTheme}
              focused={focusedWindow === 'slides' && !showSpotlight}
              externalDeck={externalSlideDeck}
              fileActionCommand={slidesFileAction}
              artRefreshNonce={filesRefreshNonce}
              dictation={dictation}
              onDictationTranscript={deliverDictatedTranscript}
              onTitleChange={setSlidesWindowTitle}
              onOpenFinder={openFinderAt}
              onSave={handleSlideDeckSave}
              onNotify={handleStoryNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Kid Desktop Education Center Window (Mocks 37 & 38) */}
      {openWindows.includes('education-center') && (
        <MacWindow
          windowId="education-center"
          title={educationCenterWindowTitle}
          focused={focusedWindow === 'education-center'}
          minimized={minimizedWindows.includes('education-center')}
          zIndex={zIndexFor('education-center')}
          left={educationCenterSpawn.left}
          top={educationCenterSpawn.top}
          width={educationCenterSpawn.width}
          height={educationCenterSpawn.height}
          minWidth={620}
          minHeight={460}
          safeLeftMin={educationCenterSafeLeft}
          safeRightGutter={16}
          noPadding
          onFocus={() => focusWindow('education-center')}
          onClose={() => closeWindow('education-center')}
          onMinimize={() => minimizeWindow('education-center')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'education-center'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('education-center', next)}
          onPrint={() => void handleUnifiedPrint('education-center')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <EducationCenter
              theme={ageTheme}
              visualTheme={visualTheme}
              aiDisplayName={aiDisplayName}
              focused={focusedWindow === 'education-center' && !showSpotlight}
              refreshNonce={educationCenterRefreshNonce}
              menuCommand={educationCenterMenuCommand}
              dictation={dictation}
              dictationEvent={educationCenterDictationEvent}
              onTitleChange={setEducationCenterWindowTitle}
              onNavStateChange={setEducationCenterNavState}
              onOpenWorksheet={handleOpenEducationWorksheet}
              onOpenWorksheetById={handleOpenEducationWorksheetById}
              onLaunchApp={(target, title, enrollmentId) => {
                if (enrollmentId) {
                  setCurriculumEnrollments((prev) =>
                    prev[target] === enrollmentId ? prev : { ...prev, [target]: enrollmentId }
                  );
                }
                openCurriculumTarget(target, title);
              }}
              onNotify={handleStoryNotify}
            />
          </Suspense>
        </MacWindow>
      )}

    </>
  );
};
