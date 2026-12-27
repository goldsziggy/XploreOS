import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DeviceControlsState,
  GrokbotSessionStatus,
  ThermalTelemetry,
} from '@xploreos/shared';
import {
  AdminAuthError,
  DEFAULT_GROKBOT_CONFIG,
  DEFAULT_POLICIES,
  fetchAdminOverview,
  fetchHomeschoolDaySummary,
  type AdminOverview,
  type HomeschoolDaySummary,
} from '../api';

export const EMPTY_OVERVIEW: AdminOverview = {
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

export interface UseGatewayOverviewOptions {
  onAuthRequired: (mode: 'pin' | 'first-run') => void;
  onAuthReady: () => void;
}

export function useGatewayOverview({
  onAuthRequired,
  onAuthReady,
}: UseGatewayOverviewOptions) {
  const [overview, setOverview] = useState<AdminOverview>(EMPTY_OVERVIEW);
  const [homeschoolSummary, setHomeschoolSummary] = useState<HomeschoolDaySummary | null>(null);
  const [pendingReviewOverride, setPendingReviewOverride] = useState<number | null>(null);
  const [connected, setConnected] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedChildId, setSelectedChildId] = useState('');
  const selectedChildIdRef = useRef('');
  const refreshInFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);

  useEffect(() => {
    selectedChildIdRef.current = selectedChildId;
  }, [selectedChildId]);

  // ALWAYS preserves selectedChildId across manual, automatic, and component-triggered refreshes
  const refreshOverview = useCallback(
    async (manual = false, profileIdOverride?: string) => {
      const targetProfileId = profileIdOverride ?? (selectedChildIdRef.current || undefined);
      const reqKey = targetProfileId ?? '__default__';
      if (!manual && refreshInFlightRef.current?.key === reqKey) {
        return refreshInFlightRef.current.promise;
      }
      if (manual) setRefreshing(true);

      const entry: { key: string; promise: Promise<void> } = {
        key: reqKey,
        promise: Promise.resolve(),
      };

      const run = (async () => {
        try {
          const data = await fetchAdminOverview(targetProfileId);
          setOverview(data);
          setConnected(true);
          setLoadError(null);
          setLastUpdated(new Date());
          onAuthReady();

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
          if (data.homeschoolSummary) {
            setHomeschoolSummary(data.homeschoolSummary);
            setPendingReviewOverride(null);
          } else if (resolvedChildId) {
            void fetchHomeschoolDaySummary(resolvedChildId)
              .then((summary) => {
                setHomeschoolSummary(summary);
                setPendingReviewOverride(null);
              })
              .catch(() => undefined);
          }
        } catch (err) {
          if (err instanceof AdminAuthError) {
            onAuthRequired(err.code === 'PIN_CHANGE_REQUIRED' ? 'first-run' : 'pin');
            setConnected(false);
            return;
          }
          setConnected(false);
          setLoadError(
            err instanceof Error ? err.message : 'Unable to reach xploreos-agent on :8443'
          );
        } finally {
          if (manual) setRefreshing(false);
          if (refreshInFlightRef.current === entry) {
            refreshInFlightRef.current = null;
          }
        }
      })();

      entry.promise = run;
      refreshInFlightRef.current = entry;
      return run;
    },
    [onAuthReady, onAuthRequired]
  );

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

  return {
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
  };
}
