import type { GatewayTileId } from '@xploreos/shared';
import { resolveVisualTheme, VISUAL_THEME_META } from '@xploreos/shared';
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

export const GATEWAY_TILE_META: Record<GatewayTileId, GatewayTileMeta> = {
  'screen-time': {
    id: 'screen-time',
    title: 'Screen Time',
    shortTitle: 'Screen',
    accent: 'purple',
    shortcut: '1',
    pivots: [
      { id: 'overrides', label: 'Overrides' },
      { id: 'limits', label: 'Limits' },
      { id: 'schedule', label: 'Schedule' },
    ],
  },
  'piggy-bank': {
    id: 'piggy-bank',
    title: 'Piggy Bank',
    shortTitle: 'Coins',
    accent: 'emerald',
    shortcut: '2',
    pivots: [
      { id: 'grant', label: 'Grant Coins' },
      { id: 'quests', label: 'Quests' },
      { id: 'ledger', label: 'Ledger' },
    ],
  },
  'today-school': {
    id: 'today-school',
    title: 'Today & School',
    shortTitle: 'School',
    accent: 'amber',
    shortcut: '3',
    pivots: [
      { id: 'store', label: 'Store' },
      { id: 'pacing', label: 'Pacing' },
      { id: 'review', label: 'Review' },
      { id: 'checklist', label: 'Checklist' },
      { id: 'typing', label: 'Typing' },
      { id: 'records', label: 'Records' },
    ],
  },
  'ask-sparky': {
    id: 'ask-sparky',
    title: 'Ask Sparky',
    shortTitle: 'Sparky',
    accent: 'blue',
    shortcut: '4',
    pivots: [
      { id: 'setup', label: 'Setup Wizard' },
      { id: 'bots', label: 'Bots & gbot' },
      { id: 'terminal', label: 'CLI Terminal' },
      { id: 'transcript', label: 'Transcript' },
      { id: 'guardrails', label: 'Guardrails' },
    ],
  },
  games: {
    id: 'games',
    title: 'Games',
    shortTitle: 'Games',
    accent: 'sky',
    shortcut: '5',
    pivots: [
      { id: 'catalog', label: 'Catalog' },
      { id: 'emu-url', label: 'EmuBrowser' },
      { id: 'zip-upload', label: '.ZIP Upload' },
    ],
  },
  'clubhouse-mail': {
    id: 'clubhouse-mail',
    title: 'Clubhouse Mail',
    shortTitle: 'Mail',
    accent: 'rose',
    shortcut: '6',
    pivots: [
      { id: 'quarantine', label: 'Quarantine' },
      { id: 'contacts', label: 'Contacts' },
    ],
  },
  'theme-keys': {
    id: 'theme-keys',
    title: 'Theme & Keys',
    shortTitle: 'Theme',
    accent: 'teal',
    shortcut: '7',
    pivots: [
      { id: 'appearance', label: 'Appearance' },
      { id: 'profile', label: 'Profiles' },
      { id: 'input', label: 'Keys & Pads' },
    ],
  },
  'mac-tailscale': {
    id: 'mac-tailscale',
    title: 'Device & Tailscale',
    shortTitle: 'Device',
    accent: 'emerald',
    shortcut: '8',
    pivots: [
      { id: 'hardware', label: 'Hardware & Fan' },
      { id: 'tailscale', label: 'Tailscale' },
      { id: 'logs', label: 'Logs & TLS' },
    ],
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

  // 1. Screen Time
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

  // 2. Piggy Bank
  const coinCount = activeChild?.balance ?? overview.balance;
  const piggySummary: LiveTileSummary = {
    id: 'piggy-bank',
    statusText: `${coinCount} coins`,
    pillTone: 'ok',
  };

  // 3. Today & School
  let schoolStatus = 'Plan ready';
  let schoolTone: TilePillTone = 'neutral';
  let schoolAttention: 'warn' | 'danger' | undefined;
  let schoolDefaultTab = 'review';
  if (homeschoolSummary && homeschoolSummary.pendingReview > 0) {
    schoolStatus = `${homeschoolSummary.pendingReview} review`;
    schoolTone = 'warn';
    schoolAttention = 'warn';
    schoolDefaultTab = 'review';
  } else if (homeschoolSummary && homeschoolSummary.total > 0) {
    schoolStatus = `${homeschoolSummary.done}/${homeschoolSummary.total} done`;
    schoolTone = homeschoolSummary.done >= homeschoolSummary.total ? 'ok' : 'neutral';
    schoolDefaultTab = 'checklist';
  } else if (homeschoolSummary) {
    schoolStatus = '0/0 done';
    schoolDefaultTab = 'checklist';
  }

  // 4. Ask Sparky
  const sparkyEnabled = overview.grokbot.config.enabled;
  const grokSession = overview.grokbotSession;
  const needsGrokSignIn = Boolean(
    grokSession
      ? grokSession.authState !== 'authenticated' &&
          (overview.grokbot.config.mode === 'live' || grokSession.appInstalled)
      : overview.grokbot.config.mode === 'live' && !overview.grokbot.config.hasCredentials
  );
  const companionName =
    overview.grokbot.activeCompanion?.displayName?.trim() ||
    activeChild?.grokbotDisplayName?.trim() ||
    overview.grokbot.config.displayName?.trim() ||
    'Sparky';
  const shortCompanion =
    companionName.length > 14 ? `${companionName.slice(0, 13)}…` : companionName;

  let sparkyStatus = `${shortCompanion} · Active`;
  let sparkyTone: TilePillTone = 'ok';
  let sparkyAttention: 'warn' | 'danger' | undefined;
  let sparkyDefaultTab = 'bots';
  if (onboardingSkipped) {
    sparkyStatus = 'Finish Setup';
    sparkyTone = 'warn';
    sparkyAttention = 'warn';
    sparkyDefaultTab = 'setup';
  } else if (!sparkyEnabled) {
    sparkyStatus = 'Paused';
    sparkyTone = 'danger';
    sparkyAttention = 'danger';
    sparkyDefaultTab = 'setup';
  } else if (needsGrokSignIn) {
    sparkyStatus = 'Sign-In Needed';
    sparkyTone = 'warn';
    sparkyAttention = 'warn';
    sparkyDefaultTab = 'setup';
  } else {
    sparkyStatus = `${shortCompanion} · Active`;
    sparkyTone = 'ok';
    sparkyDefaultTab = 'bots';
  }

  // 5. Games
  const visibleApps = overview.apps.filter((a) => a.visible).length;
  const gamesSummary: LiveTileSummary = {
    id: 'games',
    statusText: `${overview.apps.length || visibleApps} apps`,
    pillTone: 'neutral',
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
          defaultTab: 'quarantine',
        }
      : {
          id: 'clubhouse-mail',
          statusText: 'Clear',
          pillTone: 'ok',
          defaultTab: 'quarantine',
        };

  // 7. Theme & Keys
  const visualTheme = resolveVisualTheme(activeChild?.visualTheme);
  const themeLabel = VISUAL_THEME_META[visualTheme]?.label ?? 'Obsidian';
  const themeSummary: LiveTileSummary = {
    id: 'theme-keys',
    statusText: themeLabel,
    pillTone: 'neutral',
  };

  // 8. Device & Tailscale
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
    'screen-time': {
      id: 'screen-time',
      statusText: screenStatus,
      pillTone: screenTone,
      attention: screenAttention,
      defaultTab: 'overrides',
    },
    'piggy-bank': piggySummary,
    'today-school': {
      id: 'today-school',
      statusText: schoolStatus,
      pillTone: schoolTone,
      attention: schoolAttention,
      defaultTab: schoolDefaultTab,
    },
    'ask-sparky': {
      id: 'ask-sparky',
      statusText: sparkyStatus,
      pillTone: sparkyTone,
      attention: sparkyAttention,
      defaultTab: sparkyDefaultTab,
    },
    games: gamesSummary,
    'clubhouse-mail': mailSummary,
    'theme-keys': themeSummary,
    'mac-tailscale': {
      id: 'mac-tailscale',
      statusText: macStatus,
      pillTone: macTone,
      attention: macAttention,
      defaultTab: 'hardware',
    },
  };
}
