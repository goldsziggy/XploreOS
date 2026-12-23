import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyPinKeyAction,
  mapKeyboardEventToPinAction,
  PIN_KEYPAD_CELLS,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  type ActiveWorksheetProgressEvent,
  type DeviceControlsState,
  type DeviceTlsInfo,
  type GatewayTileId,
  type GrokbotSessionStatus,
  type PinKeypadKey,
  type ThermalTelemetry,
  type WorksheetAdminDetail,
} from '@xploreos/shared';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import './styles/auth-keypad.css';
import './styles/gateway.css';
import './styles/today-school-v09.css';
import {
  adjustCoins,
  AdminAuthError,
  buildAuthenticatedWsUrl,
  DEFAULT_DEVICE_CONTROLS,
  DEFAULT_GROKBOT_CONFIG,
  DEFAULT_GROKBOT_SESSION,
  DEFAULT_POLICIES,
  extendDashboardChild,
  fetchAdminOverview,
  fetchAuthStatus,
  fetchHomeschoolDaySummary,
  loginDashboard,
  logoutDashboard,
  normalizeGrokbotSession,
  normalizeThermalTelemetry,
  saveFirstParentPin,
  setAdminVolume,
  setFreeExploreMode,
  setThermalProfile,
  startGrokbotAuth,
  updateGrokbotConfig,
  type AdminOverview,
  type HomeschoolDaySummary,
} from './api';
import { BottomTabBar } from './components/BottomTabBar';
import { CertTrustHelp } from './components/CertTrustHelp';
import { CommandPill } from './components/CommandPill';
import { GatewayHub } from './components/GatewayHub';
import { GrokbotAuthModal } from './components/GrokbotAuthModal';
import { loadGrokbotOnboardingSkipped } from './components/GrokbotOnboardingWizard';
import { QuickOverridesSheet } from './components/QuickOverridesSheet';
import { TileWorkspace } from './components/TileWorkspace';
import { TopGatewayBar } from './components/TopGatewayBar';
import { WorksheetBlueprintPreview } from './components/WorksheetBlueprintPreview';
import { useColorScheme } from './hooks/useColorScheme';
import {
  formatThermalLabel,
  type CommandContext,
  type ParsedCommandAction,
} from './utils/command-parser';
import { computeLiveTileSummaries, GATEWAY_TILE_META } from './utils/gateway-tiles';
import { buildGatewayHash, DEFAULT_TILE_TABS, parseGatewayHash } from './utils/hash-route';
import {
  DEFAULT_PINNED_TILES,
  GATEWAY_TILE_IDS,
  loadPinnedTiles,
  normalizeGatewayTileId,
  savePinnedTiles,
  togglePinnedTile,
} from './utils/pinned-tiles';

interface ToastMessage {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
}

const EMPTY_OVERVIEW: AdminOverview = {
  balance: 0,
  piggyBank: {
    balance: 0,
    dailyEarned: 0,
    level: 1,
    xpProgress: 0,
    frozenSession: null,
    unlockedSlugs: [],
  },
  ledger: [],
  frozenSession: null,
  apps: [],
  contacts: [],
  quarantine: [],
  policies: DEFAULT_POLICIES,
  deviceStatus: {
    online: false,
    hostname: 'xploreos.local',
    adminPort: 8443,
  },
  telemetry: {},
  grokbot: {
    config: DEFAULT_GROKBOT_CONFIG,
    messageCount: 0,
    recentMessages: [],
  },
};

export default function App() {
  const { appearance, resolvedTheme, setAppearance } = useColorScheme();

  const [overview, setOverview] = useState<AdminOverview>(EMPTY_OVERVIEW);
  const [homeschoolSummary, setHomeschoolSummary] = useState<HomeschoolDaySummary | null>(null);
  const [connected, setConnected] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastSeqRef = useRef(1);

  const [authMode, setAuthMode] = useState<'loading' | 'pin' | 'first-run' | 'ready'>('loading');
  const [pin, setPin] = useState('');
  const [pinAgain, setPinAgain] = useState('');
  const [firstRunStep, setFirstRunStep] = useState<'create' | 'confirm'>('create');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signInTls, setSignInTls] = useState<DeviceTlsInfo | undefined>();

  const [selectedChildId, setSelectedChildId] = useState('');
  const selectedChildIdRef = useRef('');

  // Hash-synced Level 1 Hub <-> Level 2 Metro Pivot Workspace route
  const [route, setRoute] = useState(() =>
    typeof window !== 'undefined' ? parseGatewayHash(window.location.hash) : { tileId: null, tab: null }
  );

  // Long-press pinnable bottom tab bar favorites (max 3)
  const [pinnedTiles, setPinnedTiles] = useState<GatewayTileId[]>(() =>
    loadPinnedTiles(undefined, DEFAULT_PINNED_TILES)
  );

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
  const [pendingReviewOverride, setPendingReviewOverride] = useState<number | null>(null);
  const [activityRefreshNonce, setActivityRefreshNonce] = useState(0);
  const [grokbotOnboardingSkipped, setGrokbotOnboardingSkipped] = useState<boolean>(() =>
    loadGrokbotOnboardingSkipped()
  );
  const commandInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    selectedChildIdRef.current = selectedChildId;
  }, [selectedChildId]);

  // Keep hash route synced with browser/mobile back-forward navigation
  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseGatewayHash(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateTo = useCallback((tileId: GatewayTileId | null, tab?: string | null) => {
    const nextHash = buildGatewayHash(tileId, tab);
    if (typeof window !== 'undefined') {
      if (nextHash) {
        if (window.location.hash !== nextHash) {
          window.location.hash = nextHash;
        }
      } else if (window.location.hash) {
        window.history.pushState(null, '', `${window.location.pathname}${window.location.search}`);
      }
    }
    setRoute(parseGatewayHash(nextHash));
  }, []);

  const pushToast = useCallback((kind: 'success' | 'error' | 'info', message: string) => {
    const id = toastSeqRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const handleTogglePin = useCallback(
    (tileId: GatewayTileId) => {
      const canonical = normalizeGatewayTileId(tileId) ?? tileId;
      const title = GATEWAY_TILE_META[canonical].title;
      setPinnedTiles((current) => {
        const res = togglePinnedTile(current, canonical);
        if (res.action === 'limit_reached') {
          pushToast('info', 'Up to 3 tiles can be pinned — unpin one first.');
          return current;
        }
        const saved = savePinnedTiles(res.next);
        pushToast(
          'info',
          res.action === 'pinned'
            ? `Pinned ${title} to bottom bar.`
            : `Unpinned ${title} from bottom bar.`
        );
        return saved;
      });
    },
    [pushToast]
  );

  // ALWAYS preserves selectedChildId across manual, automatic, and component-triggered refreshes
  const refreshOverview = useCallback(async (manual = false, profileIdOverride?: string) => {
    if (manual) setRefreshing(true);
    const targetProfileId = profileIdOverride ?? (selectedChildIdRef.current || undefined);
    try {
      const data = await fetchAdminOverview(targetProfileId);
      setOverview(data);
      setConnected(true);
      setLoadError(null);
      setLastUpdated(new Date());
      setAuthMode('ready');

      const resolvedChildId =
        profileIdOverride ||
        selectedChildIdRef.current ||
        data.activeProfileId ||
        data.children?.[0]?.id ||
        '';
      if (resolvedChildId && resolvedChildId !== selectedChildIdRef.current) {
        selectedChildIdRef.current = resolvedChildId;
        setSelectedChildId(resolvedChildId);
      }
      if (resolvedChildId) {
        void fetchHomeschoolDaySummary(resolvedChildId)
          .then((summary) => {
            setHomeschoolSummary(summary);
            setPendingReviewOverride(null);
          })
          .catch(() => undefined);
      }
    } catch (err) {
      if (err instanceof AdminAuthError) {
        setAuthMode(err.code === 'PIN_CHANGE_REQUIRED' ? 'first-run' : 'pin');
        setConnected(false);
        return;
      }
      setConnected(false);
      setLoadError(err instanceof Error ? err.message : 'Unable to reach xploreos-agent on :8443');
    } finally {
      if (manual) setRefreshing(false);
    }
  }, []);

  const refreshCurrent = useCallback(() => refreshOverview(false), [refreshOverview]);

  const handleSelectChild = useCallback(
    (id: string) => {
      selectedChildIdRef.current = id;
      setSelectedChildId(id);
      void refreshOverview(false, id);
    },
    [refreshOverview]
  );

  const updateControlsState = useCallback((nextControls: DeviceControlsState) => {
    setOverview((prev) => ({ ...prev, deviceControls: nextControls }));
  }, []);

  const updateThermalState = useCallback((nextThermal: ThermalTelemetry) => {
    setOverview((prev) => ({
      ...prev,
      thermal: nextThermal,
      systemTelemetry: prev.systemTelemetry
        ? {
            ...prev.systemTelemetry,
            cpuTempC: nextThermal.cpuTempC ?? prev.systemTelemetry.cpuTempC,
            fanRpm:
              nextThermal.fanRpms.length > 0
                ? Math.max(...nextThermal.fanRpms)
                : prev.systemTelemetry.fanRpm,
            thermal: nextThermal,
          }
        : prev.systemTelemetry,
    }));
  }, []);

  const updateGrokbotSessionState = useCallback((nextSession: GrokbotSessionStatus) => {
    setOverview((prev) => ({ ...prev, grokbotSession: nextSession }));
  }, []);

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
      void refreshOverview(false);
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [authMode, refreshOverview]);

  // Event-driven WebSocket push (/ws/admin) for live controls, thermal, Grokbot session & telemetry
  useEffect(() => {
    if (authMode !== 'ready' || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      return;
    }

    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let refreshDebounceTimer: number | null = null;
    let backoffMs = 3_000;

    const scheduleOverviewRefresh = () => {
      if (disposed) return;
      if (refreshDebounceTimer !== null) {
        window.clearTimeout(refreshDebounceTimer);
      }
      refreshDebounceTimer = window.setTimeout(() => {
        refreshDebounceTimer = null;
        if (!disposed) void refreshOverview(false);
      }, 120);
    };

    const connect = () => {
      if (disposed) return;
      try {
        socket = new WebSocket(buildAuthenticatedWsUrl('/ws/admin'));
      } catch {
        scheduleReconnect();
        return;
      }

      socket.onopen = () => {
        backoffMs = 3_000;
      };

      socket.onmessage = (event) => {
        if (disposed || typeof event.data !== 'string') return;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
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
          setActivityRefreshNonce((n) => n + 1);
          return;
        }
        if (type === 'CHILD_ACTIVITY_UPDATED') {
          setActivityRefreshNonce((n) => n + 1);
          setLastUpdated(new Date());
          return;
        }
        if (type) {
          scheduleOverviewRefresh();
        }
      };

      socket.onerror = () => {
        try {
          socket?.close();
        } catch {
          // Ignore close errors
        }
      };

      socket.onclose = (ev) => {
        socket = null;
        if (disposed) return;
        if (ev.code === 4401) {
          void refreshOverview(false);
          return;
        }
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== null) return;
      const delay = backoffMs;
      backoffMs = Math.min(15_000, backoffMs * 2);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (refreshDebounceTimer !== null) window.clearTimeout(refreshDebounceTimer);
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        try {
          socket.close();
        } catch {
          // Ignore
        }
      }
    };
  }, [
    authMode,
    refreshOverview,
    updateControlsState,
    updateThermalState,
    updateGrokbotSessionState,
  ]);

  // Global keyboard shortcuts: Cmd/Ctrl+K focuses CommandPill, 1–8 opens Hub tiles
  useEffect(() => {
    if (authMode !== 'ready') return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        commandInputRef.current?.focus();
        commandInputRef.current?.select();
        return;
      }

      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (grokbotAuthModalOpen || quickOverridesOpen) return;

      const target = ev.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditing) return;

      if (route.tileId === null && ev.key >= '1' && ev.key <= '8') {
        const idx = Number.parseInt(ev.key, 10) - 1;
        const tileId = GATEWAY_TILE_IDS[idx];
        if (tileId) {
          ev.preventDefault();
          navigateTo(tileId, DEFAULT_TILE_TABS[tileId]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authMode, grokbotAuthModalOpen, quickOverridesOpen, route.tileId, navigateTo]);

  const childrenList = overview.children ?? [];
  const activeChild =
    childrenList.find((child) => child.id === selectedChildId) ?? childrenList[0];

  const effectiveHomeschoolSummary = useMemo(
    () =>
      homeschoolSummary
        ? {
            ...homeschoolSummary,
            pendingReview:
              pendingReviewOverride !== null
                ? pendingReviewOverride
                : homeschoolSummary.pendingReview,
          }
        : pendingReviewOverride !== null
          ? { done: 0, total: 0, pendingReview: pendingReviewOverride }
          : null,
    [homeschoolSummary, pendingReviewOverride]
  );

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

  const handleApplyCommandAction = useCallback(
    async (action: ParsedCommandAction) => {
      try {
        switch (action.type) {
          case 'adjust_coins':
            await adjustCoins({
              delta: action.delta,
              note: action.note,
              announceOnScreenTts: true,
              profileId: action.profileId,
            });
            await refreshCurrent();
            pushToast(
              'success',
              `${action.delta > 0 ? '+' : ''}${action.delta} Coins applied to ${action.childName}.`
            );
            break;

          case 'set_free_explore':
            await setFreeExploreMode(action.enabled);
            await refreshCurrent();
            pushToast(
              action.enabled ? 'success' : 'info',
              action.enabled ? 'Free Explore Mode enabled.' : 'Free Explore Mode disabled.'
            );
            break;

          case 'set_thermal_profile': {
            const res = await setThermalProfile(action.profile);
            updateThermalState(res.thermal);
            await refreshCurrent();
            pushToast('success', `Fan profile set to ${formatThermalLabel(action.profile)}.`);
            break;
          }

          case 'set_compass_enabled':
            await updateGrokbotConfig({ enabled: action.enabled });
            await refreshCurrent();
            pushToast(
              action.enabled ? 'success' : 'info',
              action.enabled ? 'Ask Compass resumed.' : 'Ask Compass paused immediately.'
            );
            break;

          case 'extend_screen_time': {
            const targetId = action.profileId ?? activeChild?.id;
            if (!targetId) {
              pushToast('error', 'No child profile selected.');
              return;
            }
            await extendDashboardChild(targetId, action.kind);
            await refreshCurrent();
            pushToast('success', `Extended ${action.childName} (${action.minutesLabel}).`);
            break;
          }

          case 'set_volume': {
            const res = await setAdminVolume({
              volumePercent: action.volumePercent,
              muted: action.muted,
            });
            if (res.controls) updateControlsState(res.controls);
            else await refreshCurrent();
            pushToast(
              'success',
              action.muted
                ? 'Device audio muted.'
                : action.volumePercent !== undefined
                  ? `Device volume set to ${action.volumePercent}%.`
                  : 'Device audio unmuted.'
            );
            break;
          }
        }
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Command failed');
      }
    },
    [activeChild?.id, pushToast, refreshCurrent, updateControlsState, updateThermalState]
  );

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

  const handleOpenActivityLog = useCallback(() => {
    navigateTo('screen-time', 'live_controls');
    window.setTimeout(() => {
      document.getElementById('child-activity-log')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 180);
  }, [navigateTo]);

  const handlePrintRecords = useCallback(() => {
    navigateTo('today-school', 'catalog_compass');
    window.setTimeout(() => {
      document.body.classList.add('printing-records');
      window.print();
      document.body.classList.remove('printing-records');
    }, 350);
  }, [navigateTo]);

  const handleSignOut = useCallback(() => {
    void logoutDashboard().finally(() => {
      setConnected(false);
      setPin('');
      setPinAgain('');
      setFirstRunStep('create');
      setAuthError(null);
      setAuthMode('pin');
    });
  }, []);

  const activeAuthPin = authMode === 'first-run' && firstRunStep === 'confirm' ? pinAgain : pin;

  const setActiveAuthPin = useCallback(
    (nextValue: string) => {
      if (authMode === 'first-run' && firstRunStep === 'confirm') {
        setPinAgain(nextValue);
      } else {
        setPin(nextValue);
      }
    },
    [authMode, firstRunStep]
  );

  const submitAuthPin = useCallback(() => {
    if (authBusy || authMode === 'loading' || authMode === 'ready') return;
    if (authMode === 'first-run') {
      if (firstRunStep === 'create') {
        if (pin.length < PIN_MIN_LENGTH) return;
        if (pin === '1234') {
          setAuthError('1234 is not allowed. Choose a stronger PIN.');
          return;
        }
        setAuthError(null);
        setPinAgain('');
        setFirstRunStep('confirm');
        return;
      }
      if (pinAgain.length < PIN_MIN_LENGTH) return;
      if (pin !== pinAgain) {
        setAuthError('Those PINs do not match.');
        setPinAgain('');
        return;
      }
      setAuthBusy(true);
      setAuthError(null);
      void saveFirstParentPin(pin)
        .then(() => refreshOverview(true))
        .catch((err: unknown) =>
          setAuthError(err instanceof Error ? err.message : 'Could not save the PIN')
        )
        .finally(() => setAuthBusy(false));
      return;
    }

    if (pin.length < PIN_MIN_LENGTH) return;
    setAuthBusy(true);
    setAuthError(null);
    void loginDashboard(pin)
      .then(() => refreshOverview(true))
      .catch((err: unknown) => {
        if (err instanceof AdminAuthError && err.code === 'PIN_CHANGE_REQUIRED') {
          setPin('');
          setPinAgain('');
          setFirstRunStep('create');
          setAuthMode('first-run');
          return;
        }
        setAuthError(err instanceof Error ? err.message : 'Incorrect Parent PIN');
      })
      .finally(() => setAuthBusy(false));
  }, [authBusy, authMode, firstRunStep, pin, pinAgain, refreshOverview]);

  const handleAuthKeypadAction = useCallback(
    (action: PinKeypadKey) => {
      if (authBusy || authMode === 'loading' || authMode === 'ready') return;
      const result = applyPinKeyAction(activeAuthPin, action, {
        minLength: PIN_MIN_LENGTH,
        maxLength: PIN_MAX_LENGTH,
      });
      if (action === 'submit') {
        if (result.shouldSubmit) {
          submitAuthPin();
        }
        return;
      }
      if (result.pin !== activeAuthPin) {
        setAuthError(null);
        setActiveAuthPin(result.pin);
      }
    },
    [activeAuthPin, authBusy, authMode, setActiveAuthPin, submitAuthPin]
  );

  // Physical keyboard support (0-9, Backspace, Delete, Enter, Escape) on the Auth Gate 3x4 PIN keypad
  useEffect(() => {
    if (authMode !== 'pin' && authMode !== 'first-run') return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('.auth-cert-wrap'))
      ) {
        return;
      }

      const mapped = mapKeyboardEventToPinAction(ev.key);
      if (!mapped) return;

      if (mapped === 'submit' && target?.closest('[data-pin-allow-enter="true"]')) {
        return;
      }

      ev.preventDefault();
      ev.stopPropagation();

      if (mapped === 'cancel') {
        if (activeAuthPin.length > 0) {
          setAuthError(null);
          setActiveAuthPin('');
        } else if (authMode === 'first-run' && firstRunStep === 'confirm') {
          setAuthError(null);
          setFirstRunStep('create');
        }
        return;
      }

      handleAuthKeypadAction(mapped);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeAuthPin, authMode, firstRunStep, handleAuthKeypadAction, setActiveAuthPin]);

  // Auth Gate (Airy Daylight / Codex Obsidian adaptive — Unified 3x4 Tactile Squircle PIN Keypad)
  if (authMode === 'loading' || authMode === 'pin' || authMode === 'first-run') {
    const authDotCount = Math.max(PIN_MIN_LENGTH, Math.min(activeAuthPin.length, PIN_MAX_LENGTH));
    const canSubmitAuth = activeAuthPin.length >= PIN_MIN_LENGTH && !authBusy;
    const authSubmitAriaLabel =
      authMode === 'first-run'
        ? firstRunStep === 'create'
          ? 'Continue to confirm PIN'
          : authBusy
            ? 'Saving PIN…'
            : 'Save PIN'
        : authBusy
          ? 'Unlocking…'
          : 'Unlock';

    return (
      <div className="auth-gate">
        <form
          className="auth-card gw-auth-card panel-card"
          onSubmit={(event) => {
            event.preventDefault();
            submitAuthPin();
          }}
        >
          <div className="gw-auth-head">
            <img
              src={
                resolvedTheme === 'dark'
                  ? '/assets/branding/xploreos-lockup-dark.svg'
                  : '/assets/branding/xploreos-lockup-light.svg'
              }
              alt="XploreOS — EXPLORE · EXPERIENCE · ENJOY"
              className="gw-auth-lockup"
              data-testid="gw-auth-lockup"
            />
            <div className="auth-badge-row">
              <span className="pill-badge pill-emerald">
                <span className="status-dot dot-emerald" />
                Parent Gateway · :8443
              </span>
            </div>
            <h1 className="auth-title gw-sr-only">XploreOS Parent Gateway</h1>
            <p className="panel-subtitle">
              {authMode === 'first-run'
                ? firstRunStep === 'create'
                  ? 'Choose a new 4–8 digit Parent PIN. 1234 is not allowed.'
                  : 'Re-enter your new Parent PIN to confirm.'
                : authMode === 'loading'
                  ? 'Connecting to XploreOS control plane…'
                  : 'Tap the keypad or type the Parent PIN to unlock.'}
            </p>
          </div>

          {authMode !== 'loading' ? (
            <div className="stack-col">
              {authMode === 'first-run' ? (
                <div className="gw-first-run-steps" role="tablist" aria-label="First-run PIN setup steps">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={firstRunStep === 'create'}
                    data-pin-allow-enter="true"
                    className={`gw-first-run-step${
                      firstRunStep === 'create' ? ' is-active' : ' is-done'
                    }`}
                    disabled={authBusy}
                    onClick={() => {
                      setAuthError(null);
                      setFirstRunStep('create');
                    }}
                  >
                    1. New PIN
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={firstRunStep === 'confirm'}
                    data-pin-allow-enter="true"
                    className={`gw-first-run-step${
                      firstRunStep === 'confirm' ? ' is-active' : ''
                    }`}
                    disabled={authBusy || pin.length < PIN_MIN_LENGTH || pin === '1234'}
                    onClick={() => {
                      setAuthError(null);
                      setFirstRunStep('confirm');
                    }}
                  >
                    2. Confirm PIN
                  </button>
                </div>
              ) : null}

              <div
                className="gw-pin-dots-bar"
                role="group"
                aria-label={
                  authMode === 'first-run' && firstRunStep === 'confirm'
                    ? 'Confirm Parent PIN'
                    : 'Parent PIN'
                }
              >
                <div className="gw-pin-dots-row" aria-hidden="true">
                  {Array.from({ length: authDotCount }, (_, idx) => (
                    <span
                      key={idx}
                      className={`gw-pin-dot${idx < activeAuthPin.length ? ' is-filled' : ''}`}
                      data-filled={idx < activeAuthPin.length ? 'true' : 'false'}
                    />
                  ))}
                </div>
                <span className="gw-sr-only" aria-live="polite">
                  {activeAuthPin.length} of {PIN_MAX_LENGTH} digits entered
                </span>
                {activeAuthPin.length > 0 ? (
                  <button
                    type="button"
                    className="gw-pin-clear-btn"
                    data-testid="gw-pin-clear"
                    data-pin-allow-enter="true"
                    aria-label="Clear PIN"
                    disabled={authBusy}
                    onClick={() => handleAuthKeypadAction('clear')}
                  >
                    Clear
                  </button>
                ) : null}
              </div>

              <div
                className="gw-pin-grid"
                data-testid="gw-auth-keypad"
                role="group"
                aria-label="Parent PIN keypad"
              >
                {PIN_KEYPAD_CELLS.map((cell) => {
                  const isSubmit = cell.kind === 'submit';
                  const isAction = cell.kind === 'action';
                  const isDisabled = authBusy || (isSubmit && !canSubmitAuth);
                  const cellClass = [
                    'gw-pin-cell',
                    isAction ? 'gw-pin-cell--action' : '',
                    isSubmit ? 'gw-pin-cell--submit' : '',
                    isSubmit && canSubmitAuth ? 'is-ready' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  return (
                    <button
                      key={cell.key}
                      type={isSubmit ? 'submit' : 'button'}
                      className={cellClass}
                      data-testid={`gw-pin-key-${cell.key}`}
                      aria-label={isSubmit ? authSubmitAriaLabel : cell.ariaLabel}
                      title={isSubmit ? authSubmitAriaLabel : cell.ariaLabel}
                      disabled={isDisabled}
                      onClick={
                        isSubmit
                          ? undefined
                          : () => {
                              handleAuthKeypadAction(cell.key);
                            }
                      }
                    >
                      {isSubmit && authBusy ? '…' : cell.label}
                    </button>
                  );
                })}
              </div>

              {authError ? (
                <div className="alert-banner alert-crimson" role="alert">
                  <AlertCircle size={14} />
                  <span>{authError}</span>
                </div>
              ) : null}

              {authMode === 'first-run' && firstRunStep === 'confirm' ? (
                <div className="gw-auth-secondary-row">
                  <button
                    type="button"
                    className="gw-auth-back-btn"
                    data-pin-allow-enter="true"
                    disabled={authBusy}
                    onClick={() => {
                      setAuthError(null);
                      setPinAgain('');
                      setFirstRunStep('create');
                    }}
                  >
                    Change first PIN
                  </button>
                </div>
              ) : (
                <p className="gw-auth-kbd-hint">Keys 0–9, Backspace, Enter</p>
              )}
            </div>
          ) : null}
        </form>
        <div className="auth-cert-wrap">
          <CertTrustHelp tls={signInTls} />
        </div>
      </div>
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

      {/* Floating Thumb-Zone Codex Command & Diff Pill */}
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

      {/* CommandPill Adaptive Worksheet Blueprint Preview Modal */}
      {commandBlueprint && (
        <div
          className="ws-blueprint-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Compass PDF Blueprint Preview"
          data-testid="command-worksheet-blueprint-modal"
        >
          <div className="ws-blueprint-modal-sheet">
            <WorksheetBlueprintPreview
              detail={commandBlueprint.detail}
              childName={commandBlueprint.childName}
              backLabel="Close Preview"
              connected={connected}
              onBack={() => setCommandBlueprint(null)}
              onAssigned={() => {
                void refreshCurrent();
              }}
              onToast={pushToast}
            />
          </div>
        </div>
      )}

      {/* Pinnable Bottom Tab Bar */}
      <BottomTabBar
        activeTileId={route.tileId}
        pinnedTiles={pinnedTiles}
        overridesAlert={overridesAlert}
        onGoHome={() => navigateTo(null)}
        onOpenTile={(id) => navigateTo(id, tileSummaries[id].defaultTab ?? DEFAULT_TILE_TABS[id])}
        onOpenQuickOverrides={() => setQuickOverridesOpen(true)}
      />

      {/* 1-Thumb Emergency Quick Overrides Bottom Sheet */}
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

      {/* 3-Step Guided Grokbot App Sign-In Modal (RFB 3.8 Canvas over /ws/admin/grokbot-auth) */}
      <GrokbotAuthModal
        open={grokbotAuthModalOpen}
        session={overview.grokbotSession ?? DEFAULT_GROKBOT_SESSION}
        onSessionUpdated={updateGrokbotSessionState}
        onClose={() => setGrokbotAuthModalOpen(false)}
        onRefresh={refreshCurrent}
        onToast={pushToast}
      />

      {/* Live Toast Notifications */}
      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-item ${t.kind}`}>
              {t.kind === 'success' && <CheckCircle2 size={16} />}
              {t.kind === 'error' && <AlertCircle size={16} />}
              {t.kind === 'info' && <Info size={16} />}
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
