import {
  GATEWAY_SEGMENT_CONFIG,
  resolveVisualTheme,
  VISUAL_THEME_META,
  type GatewayTileId,
} from '@xploreos/shared';
import type { AdminOverview, DashboardChild, HomeschoolDaySummary } from '../api';

export type TileAccent = 'purple' | 'emerald' | 'amber' | 'blue' | 'sky' | 'rose' | 'teal';
export type TilePillTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'accent';

export interface PivotTabSpec {
  id: string;
  label: string;
}

export interface GatewayTileMeta {
  id: GatewayTileId;
  title: string;
  shortTitle: string;
  accent: TileAccent;
  shortcut: string;
  pivots: readonly PivotTabSpec[];
}

const ASK_COMPASS_META: GatewayTileMeta = {
  id: 'ask-compass',
  title: 'Ask Compass',
  shortTitle: 'Compass',
  accent: 'blue',
  shortcut: '2',
  pivots: GATEWAY_SEGMENT_CONFIG.ask_compass.segments,
};

export function formatShortSkillPackVersion(version?: string | null): string {
  const cleaned = (version ?? '').trim().replace(/^v/i, '');
  if (!cleaned) return 'v1.0';
  const match = cleaned.match(/^(\d+)\.(\d+)/);
  if (match) return `v${match[1]}.${match[2]}`;
  return `v${cleaned}`;
}

export const GATEWAY_TILE_META: Record<GatewayTileId, GatewayTileMeta> = {
  'today-school': {
    id: 'today-school',
    title: 'Education & Today',
    shortTitle: 'Education',
    accent: 'amber',
    shortcut: '1',
    pivots: GATEWAY_SEGMENT_CONFIG.today_school.segments,
  },
  'ask-compass': ASK_COMPASS_META,
  'ask-sparky': ASK_COMPASS_META,
  games: {
    id: 'games',
    title: 'Games & Apps',
    shortTitle: 'Games',
    accent: 'sky',
    shortcut: '3',
    pivots: GATEWAY_SEGMENT_CONFIG.games_apps.segments,
  },
  'screen-time': {
    id: 'screen-time',
    title: 'Screen Time',
    shortTitle: 'Screen',
    accent: 'purple',
    shortcut: '4',
    pivots: GATEWAY_SEGMENT_CONFIG.screen_time.segments,
  },
  'piggy-bank': {
    id: 'piggy-bank',
    title: 'Piggy Bank',
    shortTitle: 'Coins',
    accent: 'emerald',
    shortcut: '5',
    pivots: GATEWAY_SEGMENT_CONFIG.piggy_bank.segments,
  },
  'clubhouse-mail': {
    id: 'clubhouse-mail',
    title: 'Clubhouse Mail',
    shortTitle: 'Mail',
    accent: 'rose',
    shortcut: '6',
    pivots: GATEWAY_SEGMENT_CONFIG.clubhouse_mail.segments,
  },
  'theme-keys': {
    id: 'theme-keys',
    title: 'Theme & Keys',
    shortTitle: 'Theme',
    accent: 'teal',
    shortcut: '7',
    pivots: GATEWAY_SEGMENT_CONFIG.theme_keys.segments,
  },
  'mac-tailscale': {
    id: 'mac-tailscale',
    title: 'Mac & Tailscale',
    shortTitle: 'Mac',
    accent: 'emerald',
    shortcut: '8',
    pivots: GATEWAY_SEGMENT_CONFIG.mac_tailscale.segments,
  },
};

export interface LiveTileSummary {
  id: GatewayTileId;
  statusText: string;
  pillTone: TilePillTone;
  attention?: 'warn' | 'danger';
  defaultTab?: string;
}

export function computeLiveTileSummaries(params: {
  overview: AdminOverview;
  activeChild?: DashboardChild;
  homeschoolSummary?: HomeschoolDaySummary | null;
  onboardingSkipped?: boolean;
}): Record<GatewayTileId, LiveTileSummary> {
  const { overview, activeChild, homeschoolSummary, onboardingSkipped } = params;
  const freeExplore = Boolean(
    overview.overrides?.freeExploreMode ?? overview.policies.freeExploreMode
  );
  const st = activeChild?.screenTime;

  // 1. Today & School
  let schoolStatus = 'Plan ready';
  let schoolTone: TilePillTone = 'neutral';
  let schoolAttention: 'warn' | 'danger' | undefined;
  const schoolDefaultTab = GATEWAY_SEGMENT_CONFIG.today_school.defaultSegment;
  if (homeschoolSummary && homeschoolSummary.pendingReview > 0) {
    schoolStatus = `${homeschoolSummary.pendingReview} review`;
    schoolTone = 'warn';
    schoolAttention = 'warn';
  } else if (homeschoolSummary && homeschoolSummary.total > 0) {
    schoolStatus = `${homeschoolSummary.done}/${homeschoolSummary.total} done`;
    schoolTone = homeschoolSummary.done >= homeschoolSummary.total ? 'ok' : 'neutral';
  } else if (homeschoolSummary) {
    schoolStatus = '0/0 done';
  }

  // 2. Ask Compass
  const compassEnabled = overview.grokbot.config.enabled;
  const grokSession = overview.grokbotSession;
  const needsGrokSignIn = Boolean(
    grokSession
      ? grokSession.authState !== 'authenticated' &&
          (overview.grokbot.config.mode === 'live' || grokSession.appInstalled)
      : overview.grokbot.config.mode === 'live' && !overview.grokbot.config.hasCredentials
  );
  const rawAlias =
    overview.aiConfig?.displayAlias?.trim() ||
    overview.grokbot.activeCompanion?.displayName?.trim() ||
    activeChild?.grokbotDisplayName?.trim() ||
    overview.grokbot.config.displayName?.trim() ||
    'Compass';
  const companionName = /^sparky$/i.test(rawAlias) ? 'Compass' : rawAlias;
  const shortAlias =
    companionName.length > 12 ? `${companionName.slice(0, 11)}…` : companionName;
  const shortPackVer = formatShortSkillPackVersion(overview.aiConfig?.activeSkillPackVersion);

  let compassStatus = `Active · ${shortAlias} ${shortPackVer}`;
  let compassTone: TilePillTone = 'ok';
  let compassAttention: 'warn' | 'danger' | undefined;
  const compassDefaultTab = GATEWAY_SEGMENT_CONFIG.ask_compass.defaultSegment;
  if (onboardingSkipped) {
    compassStatus = 'Finish Setup';
    compassTone = 'warn';
    compassAttention = 'warn';
  } else if (!compassEnabled) {
    compassStatus = 'Paused';
    compassTone = 'danger';
    compassAttention = 'danger';
  } else if (needsGrokSignIn) {
    compassStatus = 'Sign-In Needed';
    compassTone = 'warn';
    compassAttention = 'warn';
  } else {
    compassStatus = `Active · ${shortAlias} ${shortPackVer}`;
    compassTone = 'ok';
  }

  // 3. Games & Apps
  const visibleApps = overview.apps.filter((a) => a.visible).length;
  const gamesSummary: LiveTileSummary = {
    id: 'games',
    statusText: `${overview.apps.length || visibleApps} apps`,
    pillTone: 'neutral',
    defaultTab: GATEWAY_SEGMENT_CONFIG.games_apps.defaultSegment,
  };

  // 4. Screen Time
  let screenStatus = `${overview.policies.dailyScreenLimitMinutes}m cap`;
  let screenTone: TilePillTone = 'neutral';
  let screenAttention: 'warn' | 'danger' | undefined;
  if (overview.frozenSession?.frozen) {
    screenStatus = 'Paused · Resume';
    screenTone = 'warn';
    screenAttention = 'warn';
  } else if (freeExplore) {
    screenStatus = 'Free Explore';
    screenTone = 'ok';
  } else if (st?.bedtimeActive) {
    screenStatus = 'Bedtime Lock';
    screenTone = 'warn';
    screenAttention = 'warn';
  } else if (st?.timeUp) {
    screenStatus = 'Time Up';
    screenTone = 'warn';
    screenAttention = 'warn';
  } else if (st) {
    screenStatus = `${st.remainingMinutes}m left`;
    screenTone = st.remainingMinutes <= 15 ? 'warn' : 'neutral';
  }

  // 5. Piggy Bank
  const coinCount = activeChild?.balance ?? overview.balance;
  const piggySummary: LiveTileSummary = {
    id: 'piggy-bank',
    statusText: `${coinCount} coins`,
    pillTone: 'ok',
    defaultTab: GATEWAY_SEGMENT_CONFIG.piggy_bank.defaultSegment,
  };

  // 6. Clubhouse Mail
  const heldCount = overview.quarantine.length;
  const mailSummary: LiveTileSummary =
    heldCount > 0
      ? {
          id: 'clubhouse-mail',
          statusText: `${heldCount} held`,
          pillTone: 'danger',
          attention: 'danger',
          defaultTab: GATEWAY_SEGMENT_CONFIG.clubhouse_mail.defaultSegment,
        }
      : {
          id: 'clubhouse-mail',
          statusText: 'Clear',
          pillTone: 'ok',
          defaultTab: GATEWAY_SEGMENT_CONFIG.clubhouse_mail.defaultSegment,
        };

  // 7. Theme & Keys
  const visualTheme = resolveVisualTheme(activeChild?.visualTheme);
  const themeLabel = VISUAL_THEME_META[visualTheme]?.label ?? 'XploreOS Logo Glass';
  const themeSummary: LiveTileSummary = {
    id: 'theme-keys',
    statusText: themeLabel,
    pillTone: 'neutral',
    defaultTab: GATEWAY_SEGMENT_CONFIG.theme_keys.defaultSegment,
  };

  // 8. Mac & Tailscale
  const thermal = overview.thermal ?? overview.systemTelemetry?.thermal;
  const cpuTemp = thermal?.cpuTempC ?? overview.systemTelemetry?.cpuTempC ?? null;
  const primaryFan =
    thermal?.fanRpms && thermal.fanRpms.length > 0
      ? Math.max(...thermal.fanRpms)
      : overview.systemTelemetry?.fanRpm ?? null;
  const batteryPct =
    overview.systemTelemetry?.batteryPercent ?? overview.deviceControls?.batteryPercent ?? null;
  const netLabel = overview.tailscale?.connected ? 'TS' : 'LAN';

  let macStatus = `${netLabel} · Online`;
  let macTone: TilePillTone = 'ok';
  let macAttention: 'warn' | 'danger' | undefined;
  if (cpuTemp !== null && primaryFan !== null) {
    macStatus = `${Math.round(cpuTemp)}°C · ${primaryFan} RPM`;
    if (cpuTemp >= 85) {
      macTone = 'danger';
      macAttention = 'danger';
    } else if (cpuTemp >= 75) {
      macTone = 'warn';
      macAttention = 'warn';
    }
  } else if (cpuTemp !== null) {
    macStatus = `${Math.round(cpuTemp)}°C · ${netLabel}`;
    if (cpuTemp >= 85) {
      macTone = 'danger';
      macAttention = 'danger';
    }
  } else if (batteryPct !== null) {
    macStatus = `${batteryPct}% · ${netLabel}`;
    if (batteryPct <= 15 && !overview.deviceControls?.acConnected) {
      macTone = 'warn';
      macAttention = 'warn';
    }
  }

  return {
    'today-school': {
      id: 'today-school',
      statusText: schoolStatus,
      pillTone: schoolTone,
      attention: schoolAttention,
      defaultTab: schoolDefaultTab,
    },
    'ask-compass': {
      id: 'ask-compass',
      statusText: compassStatus,
      pillTone: compassTone,
      attention: compassAttention,
      defaultTab: compassDefaultTab,
    },
    'ask-sparky': {
      id: 'ask-compass',
      statusText: compassStatus,
      pillTone: compassTone,
      attention: compassAttention,
      defaultTab: compassDefaultTab,
    },
    games: gamesSummary,
    'screen-time': {
      id: 'screen-time',
      statusText: screenStatus,
      pillTone: screenTone,
      attention: screenAttention,
      defaultTab: GATEWAY_SEGMENT_CONFIG.screen_time.defaultSegment,
    },
    'piggy-bank': piggySummary,
    'clubhouse-mail': mailSummary,
    'theme-keys': themeSummary,
    'mac-tailscale': {
      id: 'mac-tailscale',
      statusText: macStatus,
      pillTone: macTone,
      attention: macAttention,
      defaultTab: GATEWAY_SEGMENT_CONFIG.mac_tailscale.defaultSegment,
    },
  };
}
