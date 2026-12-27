import React, { Suspense, useEffect, useRef } from 'react';
import { COMPASS_DEFAULT_MODULE_IDS } from '@xploreos/shared';
import { Play } from 'lucide-react';
import { MacWindow } from '../components/MacWindow';
import { XploreLogo } from '../components/XploreLogo';
import { installKioskGuard } from '../utils/kiosk-guard';
import { resolveLoopbackUrl } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import { BUILTIN_CURRICULUM_APP_SLUGS } from '../utils/curriculum-api';
import { XploreFinder, XplorePreview, ClubhouseMail, SystemTelemetryPanel, PersonalizePanel, WindowLazyFallback } from './shell-lazy';
import { useShell } from '../context/ShellContext';
import { useWindowActions } from '../hooks/useWindowActions';

const SYSTEM_WINDOW_IDS = ['xplore-preview', 'finder', 'mail', 'telemetry', 'personalize'] as const;

export const AppWindowSystem: React.FC = () => {
  const {
    capabilities,
    apps,
    setUnreadMailCount,
    openWindows,
    minimizedWindows,
    focusedWindow,
    dictation,
    telemetrySnapshot,
    setChecklistRefreshNonce,
    mcpCommands,
    mcpLive,
    visualTheme,
    wallpaper,
    guideOverride,
    setGuideOverride,
    macKeyboardMode,
    glassBlurMode,
    autoLowSpecGlass,
    handleChangeGlassBlurMode,
    setShowBootSplash,
    setBootReplay,
    setBootReady,
    aiConfig,
    aiDisplayName,
    activeGame,
    showSpotlight,
    setShowSystemMenu,
    previewTarget,
    setActivePreviewWorksheet,
    previewWindowTitle,
    setPreviewWindowTitle,
    previewMenuCommand,
    previewDictationEvent,
    previewRefreshNonce,
    setEducationCenterRefreshNonce,
    ageTheme,
    finderFolder,
    setFinderFolder,
    finderFolderNonce,
    finderPreselect,
    filesRefreshNonce,
    setFilesRefreshNonce,
    mailRefreshNonce,
    gameFrameRef,
    deliverDictatedTranscript,
    refreshDeskList,
    focusWindow,
    openOrFocus,
    handleWindowSnapOrMaximize,
    fullscreenWindow,
    toggleWindowFullscreen,
    minimizeWindow,
    closeWindow,
    handleOpenEducationCenter,
    handleCoinsSynced,
    handleFilesMutated,
    handleGrokbotNotify,
    handleStoryNotify,
    handleFinderNotify,
    handlePersonalizeNotify,
    handleSetMacKeyboardMode,
    handleChangePersonalizeTheme,
    handleChangeVisualTheme,
    handleChangeWallpaper,
    handleUnifiedPrint,
    openFinderAt,
    handleCurriculumCoins,
    handleOpenDocumentInWriter,
    handleOpenPdfInPreview,
    zIndexFor,
    activeGameEntryUrl,
    previewSpawn,
    finderSpawn,
    mailSpawn,
    gameSpawn,
    telemetrySpawn,
    personalizeSpawn,
    renderCurriculumWindow,
    activeChild,
    safeLeftMin,
    safeRightGutter,
    vpW,
    vpH,
    windowLayoutCommands,
  } = useShell();

  const sysWinActions = useWindowActions(SYSTEM_WINDOW_IDS, {
    focusWindow,
    closeWindow,
    minimizeWindow,
    toggleWindowFullscreen,
    handleUnifiedPrint,
  });

  const gameKioskDisposerRef = useRef<(() => void) | null>(null);
  const isActiveGameIframeOpen = Boolean(openWindows.includes('active-game') && activeGame && activeGameEntryUrl);

  useEffect(() => {
    if (!isActiveGameIframeOpen && gameKioskDisposerRef.current) {
      gameKioskDisposerRef.current();
      gameKioskDisposerRef.current = null;
    }
  }, [isActiveGameIframeOpen]);

  useEffect(() => {
    return () => {
      gameKioskDisposerRef.current?.();
      gameKioskDisposerRef.current = null;
    };
  }, []);

  if (!activeChild) return null;

  return (
    <>
      {/* XplorePreview Desktop PDF Reader & Fillable Worksheet Studio (Mocks 26 & 28) */}
      {openWindows.includes('xplore-preview') && (
        <MacWindow
          windowId="xplore-preview"
          title={previewWindowTitle}
          focused={focusedWindow === 'xplore-preview'}
          minimized={minimizedWindows.includes('xplore-preview')}
          zIndex={zIndexFor('xplore-preview')}
          left={previewSpawn.left}
          top={previewSpawn.top}
          width={previewSpawn.width}
          height={previewSpawn.height}
          minWidth={560}
          minHeight={420}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands['xplore-preview'] ?? null}
          noPadding
          onFocus={sysWinActions['xplore-preview'].onFocus}
          onClose={sysWinActions['xplore-preview'].onClose}
          onMinimize={sysWinActions['xplore-preview'].onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'xplore-preview'}
          onToggleFullscreen={sysWinActions['xplore-preview'].onToggleFullscreen}
          onPrint={sysWinActions['xplore-preview'].onPrint}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <XplorePreview
              theme={ageTheme}
              visualTheme={visualTheme}
              aiDisplayName={aiDisplayName}
              target={previewTarget}
              focused={focusedWindow === 'xplore-preview' && !showSpotlight}
              refreshNonce={previewRefreshNonce}
              menuCommand={previewMenuCommand}
              dictation={dictation}
              dictationEvent={previewDictationEvent}
              mcpCommand={mcpCommands['xplore-preview'] ?? null}
              mcpLive={mcpLive}
              onTitleChange={setPreviewWindowTitle}
              onActiveWorksheetChange={setActivePreviewWorksheet}
              onOpenFinder={(folder) => openFinderAt(folder ?? 'School')}
              onOpenEducationCenter={handleOpenEducationCenter}
              onWorksheetUpdated={() => {
                setChecklistRefreshNonce((n) => n + 1);
                setFilesRefreshNonce((n) => n + 1);
                setEducationCenterRefreshNonce((n) => n + 1);
                void refreshDeskList();
              }}
              onCoinsUpdated={handleCurriculumCoins}
              onClose={() => closeWindow('xplore-preview')}
              onNotify={handleStoryNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Xplore Finder Window (Mock 16) */}
      {openWindows.includes('finder') && (
        <MacWindow
          windowId="finder"
          title={`Finder — ${finderFolder}`}
          focused={focusedWindow === 'finder'}
          minimized={minimizedWindows.includes('finder')}
          zIndex={zIndexFor('finder')}
          left={finderSpawn.left}
          top={finderSpawn.top}
          width={finderSpawn.width}
          height={finderSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.finder ?? null}
          noPadding
          onFocus={sysWinActions.finder.onFocus}
          onClose={sysWinActions.finder.onClose}
          onMinimize={sysWinActions.finder.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'finder'}
          onToggleFullscreen={sysWinActions.finder.onToggleFullscreen}
          onPrint={sysWinActions.finder.onPrint}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <XploreFinder
              initialFolder={finderFolder}
              folderRequestNonce={finderFolderNonce}
              preselectFileName={finderPreselect}
              focused={focusedWindow === 'finder' && !showSpotlight}
              refreshNonce={filesRefreshNonce}
              onFolderChange={setFinderFolder}
              onOpenDocument={handleOpenDocumentInWriter}
              onOpenPdf={handleOpenPdfInPreview}
              onFilesMutated={handleFilesMutated}
              onNotify={handleFinderNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Clubhouse Mail Window (Mock 16) */}
      {openWindows.includes('mail') && (
        <MacWindow
          windowId="mail"
          title="Clubhouse Mail"
          focused={focusedWindow === 'mail'}
          minimized={minimizedWindows.includes('mail')}
          zIndex={zIndexFor('mail')}
          left={mailSpawn.left}
          top={mailSpawn.top}
          width={mailSpawn.width}
          height={mailSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.mail ?? null}
          noPadding
          onFocus={sysWinActions.mail.onFocus}
          onClose={sysWinActions.mail.onClose}
          onMinimize={sysWinActions.mail.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'mail'}
          onToggleFullscreen={sysWinActions.mail.onToggleFullscreen}
          onPrint={sysWinActions.mail.onPrint}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <ClubhouseMail
              refreshNonce={mailRefreshNonce}
              focused={focusedWindow === 'mail' && !showSpotlight}
              dictation={dictation}
              onDictationTranscript={deliverDictatedTranscript}
              onUnreadCountChange={setUnreadMailCount}
              onCoinsUpdated={handleCoinsSynced}
              onNotify={handleGrokbotNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Active Game / Learning World Window */}
      {openWindows.includes('active-game') && activeGame && (
        <MacWindow
          windowId="active-game"
          title={activeGame.title}
          focused={focusedWindow === 'active-game'}
          minimized={minimizedWindows.includes('active-game')}
          zIndex={zIndexFor('active-game')}
          left={gameSpawn.left}
          top={gameSpawn.top}
          width={gameSpawn.width}
          height={gameSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands['active-game'] ?? null}
          noPadding
          onFocus={() => {
            focusWindow('active-game');
            window.requestAnimationFrame(() => {
              try {
                gameFrameRef.current?.focus();
                gameFrameRef.current?.contentWindow?.focus();
              } catch {
                // Ignore focus restrictions
              }
            });
          }}
          onClose={() => closeWindow('active-game')}
          onMinimize={() => minimizeWindow('active-game')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'active-game'}
          hideTitlebarInFullscreen
          onToggleFullscreen={(next) => toggleWindowFullscreen('active-game', next)}
          onPrint={() => void handleUnifiedPrint('active-game')}
        >
          {activeGameEntryUrl ? (
            <iframe
              ref={gameFrameRef}
              src={activeGameEntryUrl}
              title={activeGame.title}
              allow="gamepad; autoplay; fullscreen; pointer-lock"
              allowFullScreen
              onLoad={(ev) => {
                const frameEl = ev.currentTarget;
                try {
                  gameKioskDisposerRef.current?.();
                  gameKioskDisposerRef.current = null;
                  if (!capabilities.isWebDemo) {
                    gameKioskDisposerRef.current = installKioskGuard(frameEl.contentWindow, { isGameIframe: true });
                  }
                  frameEl.focus();
                  frameEl.contentWindow?.focus();
                } catch {
                  // Ignore focus or cross-origin restrictions
                }
              }}
              style={{
                width: '100%',
                height: '100%',
                border: 'none',
                display: 'block',
                background: 'var(--xplore-surface-window)',
              }}
            />
          ) : (
            <div
              style={{
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                padding: 28,
                textAlign: 'center',
                color: 'var(--xplore-text-primary)',
              }}
            >
              <img
                src={resolveLoopbackUrl(activeGame.iconUrl || '/assets/icon-launchpad.jpg')}
                alt={activeGame.title}
                width={96}
                height={96}
                decoding="async"
                style={{ width: 96, height: 96, borderRadius: 16, objectFit: 'cover' }}
              />
              <h2 style={{ margin: 0, fontSize: 20 }}>{activeGame.title}</h2>
              <p style={{ margin: 0, maxWidth: 420, fontSize: 14, color: 'var(--xplore-text-muted)' }}>
                This native application launches directly in XploreOS Wayland on this machine.
              </p>
              <button type="button" className="xploreos-pill-btn" onClick={() => openOrFocus('apps')}>
                Back to Apps
              </button>
            </div>
          )}
        </MacWindow>
      )}

      {/* v0.7 Built-in Curriculum Windows (Mocks 23 / 24) */}
      {BUILTIN_CURRICULUM_APP_SLUGS.map((slug) => renderCurriculumWindow(slug))}

      {/* About XploreOS & System Telemetry Window (No Locks!) */}
      {openWindows.includes('telemetry') && (
        <MacWindow
          windowId="telemetry"
          title="About XploreOS · System Telemetry"
          focused={focusedWindow === 'telemetry'}
          minimized={minimizedWindows.includes('telemetry')}
          zIndex={zIndexFor('telemetry')}
          left={telemetrySpawn.left}
          top={telemetrySpawn.top}
          width={telemetrySpawn.width}
          height={telemetrySpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.telemetry ?? null}
          onFocus={sysWinActions.telemetry.onFocus}
          onClose={sysWinActions.telemetry.onClose}
          onMinimize={sysWinActions.telemetry.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'telemetry'}
          onToggleFullscreen={sysWinActions.telemetry.onToggleFullscreen}
          onPrint={sysWinActions.telemetry.onPrint}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <section className="xploreos-about-hero" data-testid="about-xploreos-card">
              <XploreLogo variant="lockup" visualTheme={visualTheme} width={220} />

              <div className="xploreos-about-meta-grid">
                <div className="xploreos-about-meta-cell">
                  <span className="xploreos-about-meta-label">OS Build</span>
                  <span className="xploreos-about-meta-val">
                    {telemetrySnapshot?.osVersion || 'XploreOS Atomic'}
                  </span>
                </div>
                <div className="xploreos-about-meta-cell">
                  <span className="xploreos-about-meta-label">Hardware</span>
                  <span className="xploreos-about-meta-val">
                    {telemetrySnapshot?.hardwareModel || 'XploreOS Workstation'}
                  </span>
                </div>
                <div className="xploreos-about-meta-cell">
                  <span className="xploreos-about-meta-label">Processor &amp; Display</span>
                  <span className="xploreos-about-meta-val">
                    {telemetrySnapshot
                      ? `${telemetrySnapshot.displayWidth} × ${telemetrySnapshot.displayHeight} @ ${telemetrySnapshot.displayScale}x${telemetrySnapshot.cpuModel ? ` · ${telemetrySnapshot.cpuModel}` : ''}`
                      : `${vpW} × ${vpH}`}
                  </span>
                </div>
                <div className="xploreos-about-meta-cell">
                  <span className="xploreos-about-meta-label">{aiDisplayName} Skill Pack</span>
                  <span
                    className="xploreos-about-meta-val"
                    data-testid="about-compass-skillpack"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <XploreLogo variant="compass" size={14} alt="" />
                    <span>
                      v{aiConfig?.activeSkillPackVersion || '1.0.0'} ·{' '}
                      {aiConfig?.enabledSkillModules?.length ?? COMPASS_DEFAULT_MODULE_IDS.length} modules
                    </span>
                  </span>
                </div>
              </div>

              <button
                type="button"
                data-testid="replay-console-intro-btn"
                className="xploreos-pill-btn xploreos-pill-green"
                style={{ padding: '7px 16px', fontSize: 13 }}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowSystemMenu(false);
                  closeWindow('telemetry');
                  setBootReady(true);
                  setBootReplay(true);
                  setShowBootSplash(true);
                }}
              >
                <Play size={13} fill="currentColor" />
                <span>Replay Console Intro</span>
              </button>
            </section>

            <Suspense fallback={<WindowLazyFallback />}>
              <SystemTelemetryPanel
                initialTelemetry={telemetrySnapshot}
                minimized={minimizedWindows.includes('telemetry')}
              />
            </Suspense>
          </div>
        </MacWindow>
      )}

      {/* Walled-Garden Personalize Window (No Locks!) */}
      {openWindows.includes('personalize') && (
        <MacWindow
          windowId="personalize"
          title="Personalize XploreOS"
          focused={focusedWindow === 'personalize'}
          minimized={minimizedWindows.includes('personalize')}
          zIndex={zIndexFor('personalize')}
          left={personalizeSpawn.left}
          top={personalizeSpawn.top}
          width={personalizeSpawn.width}
          height={personalizeSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          persistProfileId={activeChild.id}
          layoutCommand={windowLayoutCommands.personalize ?? null}
          onFocus={sysWinActions.personalize.onFocus}
          onClose={sysWinActions.personalize.onClose}
          onMinimize={sysWinActions.personalize.onMinimize}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'personalize'}
          onToggleFullscreen={sysWinActions.personalize.onToggleFullscreen}
          onPrint={sysWinActions.personalize.onPrint}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <PersonalizePanel
              visualTheme={visualTheme}
              wallpaper={wallpaper}
              guideId={guideOverride ?? 'tumble'}
              theme={ageTheme}
              macKeyboardMode={macKeyboardMode}
              glassBlurMode={glassBlurMode}
              autoLowSpecGlass={autoLowSpecGlass}
              onChangeVisualTheme={handleChangeVisualTheme}
              onChangeWallpaper={handleChangeWallpaper}
              onChangeGuide={setGuideOverride}
              onChangeTheme={handleChangePersonalizeTheme}
              onChangeMacKeyboardMode={handleSetMacKeyboardMode}
              onChangeGlassBlurMode={handleChangeGlassBlurMode}
              onNotify={handlePersonalizeNotify}
            />
          </Suspense>
        </MacWindow>
      )}
    </>
  );
};
