import React, { Suspense, useMemo } from 'react';
import { SHELL_APP_SLUGS } from '@xploreos/shared';
import { MacWindow } from '../components/MacWindow';
import { EducationCenter, CompassClassroom, StoryWriter, SlideStudio, GrokbotPal, AppsLauncher, GamesLibrary, RewardStore, WindowLazyFallback } from './shell-lazy';
import { useShell } from '../context/ShellContext';
import { useWindowActions } from '../hooks/useWindowActions';

const CONTENT_WINDOW_IDS = ['apps', 'games', 'store', 'grokbot', 'writer', 'slides', 'education-center', 'classroom'] as const;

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
    classroomRefreshNonce,
    dispatchWindowLayout,
    educationCenterWindowTitle,
    setEducationCenterWindowTitle,
    educationCenterMenuCommand,
    setEducationCenterNavState,
    educationCenterDictationEvent,
    classroomDictationEvent,
    classroomLaunchTemplate,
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
    handleOpenClassroom,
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
    classroomSpawn,
    storeSpawn,
    safeLeftMin,
    safeRightGutter,
    educationCenterSafeLeft,
    windowLayoutCommands,
  } = useShell();

  const playApps = useMemo(
    () => visibleCatalogApps.filter((a) => a.economyTier === 'play'),
    [visibleCatalogApps]
  );

  // Stable per-window callbacks so React.memo(MacWindow) holds across unrelated ShellContext ticks
  const winActions = useWindowActions(CONTENT_WINDOW_IDS, {
    focusWindow,
    closeWindow,
    minimizeWindow,
    toggleWindowFullscreen,
    handleUnifiedPrint,
  });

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
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.apps ?? null}
          noPadding
          onFocus={winActions.apps.onFocus}
          onClose={winActions.apps.onClose}
          onMinimize={winActions.apps.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'apps'}
          onToggleFullscreen={winActions.apps.onToggleFullscreen}
          onPrint={winActions.apps.onPrint}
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
              onOpenClassroom={() => handleOpenClassroom()}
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
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.games ?? null}
          noPadding
          onFocus={winActions.games.onFocus}
          onClose={winActions.games.onClose}
          onMinimize={winActions.games.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'games'}
          onToggleFullscreen={winActions.games.onToggleFullscreen}
          onPrint={winActions.games.onPrint}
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
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.store ?? null}
          noPadding
          onFocus={winActions.store.onFocus}
          onClose={winActions.store.onClose}
          onMinimize={winActions.store.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'store'}
          onToggleFullscreen={winActions.store.onToggleFullscreen}
          onPrint={winActions.store.onPrint}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <RewardStore
              coins={coins}
              childName={activeChild.displayName}
              visualTheme={visualTheme}
              playApps={playApps}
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
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.grokbot ?? null}
          noPadding
          onFocus={winActions.grokbot.onFocus}
          onClose={winActions.grokbot.onClose}
          onMinimize={winActions.grokbot.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'grokbot'}
          onToggleFullscreen={winActions.grokbot.onToggleFullscreen}
          onPrint={winActions.grokbot.onPrint}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <GrokbotPal
              visualTheme={visualTheme}
              displayNameOverride={aiDisplayName}
              refreshNonce={grokbotRefreshNonce}
              focused={focusedWindow === 'grokbot' && !showSpotlight}
              artRefreshNonce={filesRefreshNonce}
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
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.writer ?? null}
          noPadding
          onFocus={winActions.writer.onFocus}
          onClose={winActions.writer.onClose}
          onMinimize={winActions.writer.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'writer'}
          onToggleFullscreen={winActions.writer.onToggleFullscreen}
          onPrint={winActions.writer.onPrint}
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
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.slides ?? null}
          noPadding
          onFocus={winActions.slides.onFocus}
          onClose={winActions.slides.onClose}
          onMinimize={winActions.slides.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'slides'}
          onToggleFullscreen={winActions.slides.onToggleFullscreen}
          onPrint={winActions.slides.onPrint}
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
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands['education-center'] ?? null}
          noPadding
          onFocus={winActions['education-center'].onFocus}
          onClose={winActions['education-center'].onClose}
          onMinimize={winActions['education-center'].onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'education-center'}
          onToggleFullscreen={winActions['education-center'].onToggleFullscreen}
          onPrint={winActions['education-center'].onPrint}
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
              onOpenClassroom={handleOpenClassroom}
              onNotify={handleStoryNotify}
            />
          </Suspense>
        </MacWindow>
      )}
      {/* Compass Classroom — Homeschool Teacher Mode Window */}
      {openWindows.includes('classroom') && (
        <MacWindow
          windowId="classroom"
          title={`${aiDisplayName} Classroom — Homeschool Teacher`}
          focused={focusedWindow === 'classroom'}
          minimized={minimizedWindows.includes('classroom')}
          zIndex={zIndexFor('classroom')}
          left={classroomSpawn.left}
          top={classroomSpawn.top}
          width={classroomSpawn.width}
          height={classroomSpawn.height}
          minWidth={560}
          minHeight={460}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.classroom ?? null}
          noPadding
          onFocus={winActions.classroom.onFocus}
          onClose={winActions.classroom.onClose}
          onMinimize={winActions.classroom.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'classroom'}
          onToggleFullscreen={winActions.classroom.onToggleFullscreen}
          onPrint={winActions.classroom.onPrint}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <CompassClassroom
              visualTheme={visualTheme}
              focused={focusedWindow === 'classroom' && !showSpotlight}
              refreshNonce={classroomRefreshNonce}
              dictation={dictation}
              dictationEvent={classroomDictationEvent}
              launchTemplate={classroomLaunchTemplate}
              onOpenWorksheet={(ws) => {
                handleOpenEducationWorksheet(ws);
                dispatchWindowLayout('classroom', 'left');
                dispatchWindowLayout('xplore-preview', 'right');
              }}
              onLaunchCompanionSplit={(target, title) => {
                openCurriculumTarget(target, title);
                dispatchWindowLayout('classroom', 'left');
                if (
                  target === 'phonogram-chunk-studio' ||
                  target === 'scrunchmap-caller' ||
                  target === 'ancient-chronicle' ||
                  target === 'maker-quest-snap'
                ) {
                  dispatchWindowLayout(target, 'right');
                }
              }}
              onNotify={handleStoryNotify}
            />
          </Suspense>
        </MacWindow>
      )}
    </>
  );
};
