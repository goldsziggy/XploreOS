import { useCallback } from 'react';
import type { DeviceControlsState, ThermalTelemetry } from '@xploreos/shared';
import {
  adjustCoins,
  extendDashboardChild,
  setAdminVolume,
  setFreeExploreMode,
  setThermalProfile,
  updateGrokbotConfig,
} from '../api';
import { formatThermalLabel, type ParsedCommandAction } from '../utils/command-parser';

export interface UseGatewayCommandRunnerOptions {
  activeChildId?: string;
  pushToast: (kind: 'success' | 'error' | 'info', message: string) => void;
  refreshCurrent: () => Promise<void>;
  updateControlsState: (nextControls: DeviceControlsState) => void;
  updateThermalState: (nextThermal: ThermalTelemetry) => void;
}

export function useGatewayCommandRunner({
  activeChildId,
  pushToast,
  refreshCurrent,
  updateControlsState,
  updateThermalState,
}: UseGatewayCommandRunnerOptions) {
  return useCallback(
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
            const targetId = action.profileId ?? activeChildId;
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
    [activeChildId, pushToast, refreshCurrent, updateControlsState, updateThermalState]
  );
}
