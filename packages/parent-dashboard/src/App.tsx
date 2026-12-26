import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type ActiveWorksheetProgressEvent,
  type DeviceControlsState,
  type DeviceTlsInfo,
  type GatewayTileId,
  type WorksheetAdminDetail,
} from '@xploreos/shared';
import './styles/auth-keypad.css';
import './styles/gateway.css';
import './styles/today-school-v09.css';
import {
  DEFAULT_DEVICE_CONTROLS,
  DEFAULT_GROKBOT_SESSION,
  fetchAuthStatus,
  getDashboardToken,
  logoutDashboard,
  normalizeGrokbotSession,
  normalizeThermalTelemetry,
  startGrokbotAuth,
} from './api';
import { BottomTabBar } from './components/BottomTabBar';
import { CommandPill } from './components/CommandPill';
import { GatewayAuthGate } from './components/GatewayAuthGate';
import { GatewayHub } from './components/GatewayHub';
import { GatewayToastStack, type ToastMessage } from './components/GatewayToastStack';
import { loadGrokbotOnboardingSkipped } from './components/compass-wizard/wizard-logic';
import { TileWorkspace } from './components/TileWorkspace';
import { TopGatewayBar } from './components/TopGatewayBar';
import { useTransport } from './context/TransportContext';

const GrokbotAuthModal = React.lazy(() =>
  import('./components/GrokbotAuthModal').then((m) => ({ default: m.GrokbotAuthModal }))
);
const QuickOverridesSheet = React.lazy(() =>
  import('./components/QuickOverridesSheet').then((m) => ({ default: m.QuickOverridesSheet }))
);
const WorksheetBlueprintPreview = React.lazy(() =>
  import('./components/WorksheetBlueprintPreview').then((m) => ({
    default: m.WorksheetBlueprintPreview,
  }))
);
import { useColorScheme } from './hooks/useColorScheme';
import { useGatewayCommandRunner } from './hooks/useGatewayCommandRunner';
import { useGatewayNavigation } from './hooks/useGatewayNavigation';
import { useGatewayOverview } from './hooks/useGatewayOverview';
import { type CommandContext } from './utils/command-parser';
import { computeLiveTileSummaries } from './utils/gateway-tiles';
import { DEFAULT_TILE_TABS } from './utils/hash-route';

export default function App() {
  const transport = useTransport();
  const { appearance, resolvedTheme, setAppearance } = useColorScheme();

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastSeqRef = useRef(1);
  const [authMode, setAuthMode] = useState<'loading' | 'pin' | 'first-run' | 'ready'>('loading');
  const [signInTls, setSignInTls] = useState<DeviceTlsInfo | undefined>();

  const [quickOverridesOpen, setQuickOverridesOpen] = useState(false);
  const [grokbotAuthModalOpen, setGrokbotAuthModalOpen] = useState(false);
  const [commandBlueprint, setCommandBlueprint] = useState<{
    detail: WorksheetAdminDetail;
    childName: string;
  } | null>(null);
  const [liveWorksheetProgress, setLiveWorksheetProgress] = useState<
    Record<string, ActiveWorksheetProgressEvent>
  >({});
  const [fastTrackWorksheet, setFastTrackWorksheet] = useState<WorksheetAdminDetail | null>(null);
  const [activityRefreshNonce, setActivityRefreshNonce] = useState(0);
  const [grokbotOnboardingSkipped, setGrokbotOnboardingSkipped] = useState<boolean>(() =>
    loadGrokbotOnboardingSkipped()
  );
  const commandInputRef = useRef<HTMLInputElement>(null);

  const handleAuthReady = useCallback(() => setAuthMode('ready'), []);
  const handleAuthRequired = useCallback((mode: 'pin' | 'first-run') => setAuthMode(mode), []);

  const pushToast = useCallback((kind: 'success' | 'error' | 'info', message: string) => {
    const id = toastSeqRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const {
    overview,
    childrenList,
    activeChild,
    selectedChildId,
    effectiveHomeschoolSummary,
    connected,
    setConnected,
    refreshing,
    lastUpdated,
    setLastUpdated,
    loadError,
    setPendingReviewOverride,
    refreshOverview,
    refreshCurrent,
    handleSelectChild,
    updateControlsState,
    updateThermalState,
    updateGrokbotSessionState,
  } = useGatewayOverview({
    onAuthReady: handleAuthReady,
    onAuthRequired: handleAuthRequired,
  });

  const {
    route,
    pinnedTiles,
    navigateTo,
    handleTogglePin,
    handleOpenActivityLog,
    handlePrintRecords,
  } = useGatewayNavigation({
    ready: authMode === 'ready',
    modalOpen: grokbotAuthModalOpen || quickOverridesOpen,
    commandInputRef,
    pushToast,
  });

  // Boot auth check
  useEffect(() => {
    void fetchAuthStatus()
      .then((status) => {
        setSignInTls(status.tls);
        if (status.mustChangePin) {
          setAuthMode('first-run');
          return;
        }
        void refreshOverview(true);
      })
      .catch(() => setAuthMode('pin'));
  }, [refreshOverview]);

  // Calm 45s heartbeat fallback while real-time push arrives over /ws/admin
  useEffect(() => {
    if (authMode !== 'ready') return;
    const timer = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshOverview(false);
      }
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [authMode, refreshOverview]);

  // Event-driven WebSocket push (/ws/admin) for live controls, thermal, Grokbot session & telemetry
  useEffect(() => {
    if (authMode !== 'ready' || typeof window === 'undefined') return;

    let disposed = false;
    let refreshDebounceTimer: number | null = null;
    let worksheetActivityTimer: number | null = null;

    const scheduleOverviewRefresh = () => {
      if (disposed) return;
      if (refreshDebounceTimer !== null) window.clearTimeout(refreshDebounceTimer);
      refreshDebounceTimer = window.setTimeout(() => {
        refreshDebounceTimer = null;
        if (!disposed) void refreshOverview(false);
      }, 500);
    };

    const scheduleWorksheetActivityRefresh = () => {
      if (disposed || worksheetActivityTimer !== null) return;
      worksheetActivityTimer = window.setTimeout(() => {
        worksheetActivityTimer = null;
        if (!disposed) {
          setActivityRefreshNonce((n) => n + 1);
        }
      }, 1_500);
    };

    const unsubscribe = transport.subscribe(
      'admin',
      (event) => {
        if (disposed || !event || typeof event !== 'object') return;
        const parsed = event as unknown as Record<string, unknown>;
        const type = typeof parsed.type === 'string' ? parsed.type : '';
        if (
          type === 'DEVICE_CONTROLS_UPDATED' &&
          parsed.controls &&
          typeof parsed.controls === 'object'
        ) {
          updateControlsState(parsed.controls as DeviceControlsState);
          setLastUpdated(new Date());
          return;
        }
        if (type === 'THERMAL_UPDATED' && parsed.thermal && typeof parsed.thermal === 'object') {
          const nextThermal = normalizeThermalTelemetry(parsed.thermal);
          if (nextThermal) {
            updateThermalState(nextThermal);
            setLastUpdated(new Date());
            return;
          }
        }
        if (
          type === 'GROKBOT_SESSION_UPDATED' &&
          parsed.session &&
          typeof parsed.session === 'object'
        ) {
          const nextSession = normalizeGrokbotSession(parsed.session);
          if (nextSession) {
            updateGrokbotSessionState(nextSession);
            setLastUpdated(new Date());
            return;
          }
        }
        if (type === 'WORKSHEET_PROGRESS' && parsed.progress && typeof parsed.progress === 'object') {
          const p = parsed.progress as ActiveWorksheetProgressEvent;
          if (p.worksheetId) {
            setLiveWorksheetProgress((prev) => ({ ...prev, [p.worksheetId]: p }));
          }
          scheduleWorksheetActivityRefresh();
          return;
        }
        if (type === 'CHILD_ACTIVITY_UPDATED') {
          setActivityRefreshNonce((n) => n + 1);
          setLastUpdated(new Date());
          return;
        }
        if (type) scheduleOverviewRefresh();
      },
      { token: getDashboardToken() }
    );

    return () => {
      disposed = true;
      if (refreshDebounceTimer !== null) window.clearTimeout(refreshDebounceTimer);
      if (worksheetActivityTimer !== null) window.clearTimeout(worksheetActivityTimer);
      unsubscribe();
    };
  }, [
    authMode,
    transport,
    refreshOverview,
    setLastUpdated,
    updateControlsState,
    updateThermalState,
    updateGrokbotSessionState,
  ]);

  const tileSummaries = useMemo(
    () =>
      computeLiveTileSummaries({
        overview,
        activeChild,
        homeschoolSummary: effectiveHomeschoolSummary,
        onboardingSkipped: grokbotOnboardingSkipped,
      }),
    [overview, activeChild, effectiveHomeschoolSummary, grokbotOnboardingSkipped]
  );

  const controls = overview.deviceControls ?? {
    ...DEFAULT_DEVICE_CONTROLS,
    maxVolumePercent: overview.policies.maxVolumePercent,
  };
  const freeExploreMode = Boolean(
    overview.overrides?.freeExploreMode ?? overview.policies.freeExploreMode
  );
  const thermalProfile =
    overview.thermal?.thermalProfile ??
    overview.systemTelemetry?.thermal?.thermalProfile ??
    'balanced';

  const commandContext: CommandContext = useMemo(
    () => ({
      activeChildId: activeChild?.id ?? selectedChildId,
      activeChildName: activeChild?.displayName ?? 'Explorer',
      children: childrenList,
      balance: activeChild?.balance ?? overview.balance,
      freeExploreMode,
      thermalProfile,
      compassEnabled: overview.grokbot.config.enabled,
      volumePercent: controls.volumePercent,
      muted: controls.muted,
      dailyExtensionMinutes: activeChild?.screenTime?.extensionMinutes ?? 0,
    }),
    [
      activeChild,
      selectedChildId,
      childrenList,
      overview.balance,
      freeExploreMode,
      thermalProfile,
      overview.grokbot.config.enabled,
      controls.volumePercent,
      controls.muted,
    ]
  );

  const handleApplyCommandAction = useGatewayCommandRunner({
    activeChildId: activeChild?.id,
    pushToast,
    refreshCurrent,
    updateControlsState,
    updateThermalState,
  });

  const handleCommandNavigate = useCallback(
    (tileId: GatewayTileId, tab?: string, openGrokbotAuth?: boolean) => {
      navigateTo(tileId, tab ?? tileSummaries[tileId].defaultTab ?? DEFAULT_TILE_TABS[tileId]);
      if (openGrokbotAuth) {
        void startGrokbotAuth('remote_stream')
          .then((res) => {
            updateGrokbotSessionState(res.session);
            setGrokbotAuthModalOpen(true);
          })
          .catch((err: unknown) =>
            pushToast(
              'error',
              err instanceof Error ? err.message : 'Unable to start Grokbot sign-in stream'
            )
          );
      }
    },
    [navigateTo, pushToast, tileSummaries, updateGrokbotSessionState]
  );

  const handleSignOut = useCallback(() => {
    void logoutDashboard().finally(() => {
      setConnected(false);
      setAuthMode('pin');
    });
  }, [setConnected]);

  if (authMode === 'loading' || authMode === 'pin' || authMode === 'first-run') {
    return (
      <GatewayAuthGate
        authMode={authMode}
        resolvedTheme={resolvedTheme}
        tls={signInTls}
        onAuthModeChange={setAuthMode}
        onAuthenticated={() => refreshOverview(true)}
      />
    );
  }

  const adminPort = overview.deviceStatus.adminPort ?? 8443;
  const overridesAlert = Boolean(
    freeExploreMode || overview.frozenSession?.frozen || activeChild?.screenTime?.timeUp
  );

  return (
    <div className="gw-shell">
      <TopGatewayBar
        overview={overview}
        connected={connected}
        refreshing={refreshing}
        activeChild={activeChild}
        childrenList={childrenList}
        tls={overview.tls ?? signInTls}
        appearance={appearance}
        resolvedTheme={resolvedTheme}
        onSelectAppearance={setAppearance}
        onSelectChild={handleSelectChild}
        onGoHome={() => navigateTo(null)}
        onRefresh={() => refreshOverview(true)}
        onPrintRecords={handlePrintRecords}
        onSignOut={handleSignOut}
        onToast={pushToast}
      />

      <main className="gw-main">
        {route.tileId === null ? (
          <GatewayHub
            summaries={tileSummaries}
            pinnedTiles={pinnedTiles}
            loadError={loadError}
            adminPort={adminPort}
            activeChild={activeChild}
            selectedChildId={selectedChildId}
            connected={connected}
            activityRefreshNonce={activityRefreshNonce}
            onOpenActivityLog={handleOpenActivityLog}
            onOpenTile={(id, defaultTab) =>
              navigateTo(id, defaultTab ?? DEFAULT_TILE_TABS[id])
            }
            onTogglePin={handleTogglePin}
            onToast={pushToast}
          />
        ) : (
          <TileWorkspace
            tileId={route.tileId}
            activeTab={route.tab ?? DEFAULT_TILE_TABS[route.tileId]}
            summary={tileSummaries[route.tileId]}
            pinned={pinnedTiles.includes(route.tileId)}
            overview={overview}
            activeChild={activeChild}
            selectedChildId={selectedChildId}
            childrenList={childrenList}
            homeschoolSummary={effectiveHomeschoolSummary}
            liveWorksheetProgress={liveWorksheetProgress}
            fastTrackWorksheet={fastTrackWorksheet}
            onboardingSkipped={grokbotOnboardingSkipped}
            connected={connected}
            activityRefreshNonce={activityRefreshNonce}
            lastUpdated={lastUpdated}
            tls={overview.tls ?? signInTls}
            appearance={appearance}
            resolvedTheme={resolvedTheme}
            onSelectAppearance={setAppearance}
            onBack={() => navigateTo(null)}
            onSelectTab={(tabId) => navigateTo(route.tileId, tabId)}
            onNavigateTo={navigateTo}
            onOnboardingSkipChanged={setGrokbotOnboardingSkipped}
            onConsumeFastTrackDraft={() => setFastTrackWorksheet(null)}
            onPendingReviewCountChange={setPendingReviewOverride}
            onTogglePin={handleTogglePin}
            onSelectChild={handleSelectChild}
            onControlsUpdated={updateControlsState}
            onThermalUpdated={updateThermalState}
            onGrokbotSessionUpdated={updateGrokbotSessionState}
            onOpenGrokbotAuthModal={() => setGrokbotAuthModalOpen(true)}
            onRefresh={refreshCurrent}
            onToast={pushToast}
          />
        )}
      </main>

      <CommandPill
        inputRef={commandInputRef}
        context={commandContext}
        connected={connected}
        onApplyAction={handleApplyCommandAction}
        onNavigate={handleCommandNavigate}
        onOpenWorksheetBlueprint={(detail, childName) =>
          setCommandBlueprint({
            detail,
            childName: childName ?? activeChild?.displayName ?? 'Explorer',
          })
        }
        onFastTrackWorksheet={(detail) => {
          setFastTrackWorksheet(detail);
          navigateTo('today-school', 'worksheet_lab');
        }}
      />

      {commandBlueprint && (
        <div
          className="ws-blueprint-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Compass PDF Blueprint Preview"
          data-testid="command-worksheet-blueprint-modal"
        >
          <div className="ws-blueprint-modal-sheet">
            <Suspense fallback={null}>
              <WorksheetBlueprintPreview
                detail={commandBlueprint.detail}
                childName={commandBlueprint.childName}
                backLabel="Close Preview"
                connected={connected}
                onBack={() => setCommandBlueprint(null)}
                onAssigned={() => void refreshCurrent()}
                onToast={pushToast}
              />
            </Suspense>
          </div>
        </div>
      )}

      <BottomTabBar
        activeTileId={route.tileId}
        pinnedTiles={pinnedTiles}
        overridesAlert={overridesAlert}
        onGoHome={() => navigateTo(null)}
        onOpenTile={(id) => navigateTo(id, tileSummaries[id].defaultTab ?? DEFAULT_TILE_TABS[id])}
        onOpenQuickOverrides={() => setQuickOverridesOpen(true)}
      />

      {quickOverridesOpen && (
        <Suspense fallback={null}>
          <QuickOverridesSheet
            open={quickOverridesOpen}
            connected={connected}
            profileId={selectedChildId}
            childName={activeChild?.displayName}
            freeExploreMode={freeExploreMode}
            frozenAppTitle={overview.frozenSession?.frozen ? overview.frozenSession.appTitle : null}
            timeUp={activeChild?.screenTime?.timeUp}
            onClose={() => setQuickOverridesOpen(false)}
            onRefresh={refreshCurrent}
            onToast={pushToast}
          />
        </Suspense>
      )}

      {grokbotAuthModalOpen && (
        <Suspense fallback={null}>
          <GrokbotAuthModal
            open={grokbotAuthModalOpen}
            session={overview.grokbotSession ?? DEFAULT_GROKBOT_SESSION}
            onSessionUpdated={updateGrokbotSessionState}
            onClose={() => setGrokbotAuthModalOpen(false)}
            onRefresh={refreshCurrent}
            onToast={pushToast}
          />
        </Suspense>
      )}

      <GatewayToastStack toasts={toasts} />
    </div>
  );
}
