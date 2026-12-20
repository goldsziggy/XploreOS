import type { GatewayTileId, ThermalProfile } from '@xploreos/shared';

export interface CommandChildInfo {
  id: string;
  displayName: string;
  balance?: number;
  dailyLimitMinutes?: number;
  screenTime?: {
    remainingMinutes: number;
    extensionMinutes: number;
  };
}

export interface CommandContext {
  activeChildId?: string;
  activeChildName: string;
  children: CommandChildInfo[];
  balance: number;
  freeExploreMode: boolean;
  thermalProfile: ThermalProfile;
  sparkyEnabled: boolean;
  volumePercent: number;
  muted: boolean;
  dailyExtensionMinutes: number;
}

export interface CommandDiffPreview {
  field: string;
  before: string;
  after: string;
  summary: string;
}

export type ParsedCommandAction =
  | {
      type: 'adjust_coins';
      delta: number;
      note: string;
      profileId?: string;
      childName: string;
    }
  | {
      type: 'set_free_explore';
      enabled: boolean;
    }
  | {
      type: 'set_thermal_profile';
      profile: ThermalProfile;
    }
  | {
      type: 'set_sparky_enabled';
      enabled: boolean;
    }
  | {
      type: 'extend_screen_time';
      kind: 'plus_15' | 'plus_30' | 'plus_60' | 'until_bedtime';
      minutesLabel: string;
      profileId?: string;
      childName: string;
    }
  | {
      type: 'set_volume';
      volumePercent?: number;
      muted?: boolean;
    };

export type ParsedCommandResult =
  | {
      kind: 'mutation';
      title: string;
      diff: CommandDiffPreview;
      action: ParsedCommandAction;
    }
  | {
      kind: 'navigate';
      title: string;
      subtitle: string;
      tileId: GatewayTileId;
      tab?: string;
      openGrokbotAuth?: boolean;
    };

export interface JumpSuggestion {
  id: string;
  label: string;
  subtitle: string;
  tileId: GatewayTileId;
  tab?: string;
  openGrokbotAuth?: boolean;
  keywords: string[];
}

export const JUMP_SUGGESTIONS: readonly JumpSuggestion[] = [
  {
    id: 'grokbot-login',
    label: 'Open Grokbot Sign-In',
    subtitle: 'Ask Sparky · Guided App Auth',
    tileId: 'ask-sparky',
    tab: 'grokbot-auth',
    openGrokbotAuth: true,
    keywords: ['grokbot', 'login', 'sign in', 'signin', 'auth', 'cli', 'vnc', 'session'],
  },
  {
    id: 'screen-time-overrides',
    label: 'Screen Time & Master Overrides',
    subtitle: 'Free Explore, Bedtime & Time-Up',
    tileId: 'screen-time',
    tab: 'overrides',
    keywords: ['screen', 'time', 'override', 'free explore', 'bedtime', 'limit', 'pause', 'resume', 'lock'],
  },
  {
    id: 'piggy-bank',
    label: 'Piggy Bank & Coins',
    subtitle: 'Grant rewards, quests & ledger',
    tileId: 'piggy-bank',
    tab: 'grant',
    keywords: ['piggy', 'bank', 'coin', 'coins', 'reward', 'bonus', 'ledger', 'quest', 'postcard'],
  },
  {
    id: 'today-school',
    label: 'Today & School',
    subtitle: 'Review queue, checklist, typing & records',
    tileId: 'today-school',
    tab: 'review',
    keywords: ['school', 'homeschool', 'today', 'checklist', 'review', 'typing', 'records', 'print', 'verse'],
  },
  {
    id: 'ask-sparky',
    label: 'Ask Sparky & gbot Companions',
    subtitle: 'Bot roster, per-child selection, skills, transcript & guardrails',
    tileId: 'ask-sparky',
    tab: 'bots',
    keywords: ['sparky', 'ai', 'bot', 'bots', 'gbot', 'companion', 'skills', 'transcript', 'guardrail', 'chat', 'prompt'],
  },
  {
    id: 'games',
    label: 'Games & App Catalog',
    subtitle: 'Installed apps, WebApp URL & .ZIP upload',
    tileId: 'games',
    tab: 'catalog',
    keywords: ['game', 'games', 'app', 'apps', 'catalog', 'zip', 'sideload', 'emu', 'emubrowser', 'retro'],
  },
  {
    id: 'clubhouse-mail',
    label: 'Clubhouse Mail & Quarantine',
    subtitle: 'Held mail CDR moderation & family contacts',
    tileId: 'clubhouse-mail',
    tab: 'quarantine',
    keywords: ['mail', 'email', 'clubhouse', 'quarantine', 'cdr', 'contact', 'contacts', 'allowlist'],
  },
  {
    id: 'theme-keys',
    label: 'Theme, Profiles & Keys',
    subtitle: 'Desk theme, Light/Dark, ⌘ keys, dictation & gamepads',
    tileId: 'theme-keys',
    tab: 'appearance',
    keywords: ['theme', 'dark', 'light', 'appearance', 'avatar', 'child', 'profile', 'key', 'keys', 'dictation', 'gamepad', 'controller'],
  },
  {
    id: 'mac-tailscale',
    label: 'Device Hardware, Fan & Tailscale',
    subtitle: 'CPU °C, fan profile, audio, Tailscale & logs',
    tileId: 'mac-tailscale',
    tab: 'hardware',
    keywords: ['device', 'machine', 'hardware', 'fan', 'thermal', 'temp', 'cpu', 'quiet', 'balanced', 'cool', 'tailscale', 'wifi', 'volume', 'brightness', 'logs', 'cert', 'tls'],
  },
];

const THERMAL_LABELS: Record<ThermalProfile, string> = {
  quiet: 'Quiet',
  balanced: 'Balanced',
  cool: 'Max Cool',
};

export function formatThermalLabel(profile: ThermalProfile): string {
  return THERMAL_LABELS[profile] ?? 'Balanced';
}

function matchTargetChild(
  text: string,
  context: CommandContext
): { id?: string; displayName: string; balance: number; extensionMinutes: number } {
  const lower = text.toLowerCase();
  for (const child of context.children) {
    const name = child.displayName.trim();
    if (!name) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    if (re.test(lower)) {
      return {
        id: child.id,
        displayName: child.displayName,
        balance: child.balance ?? context.balance,
        extensionMinutes: child.screenTime?.extensionMinutes ?? context.dailyExtensionMinutes,
      };
    }
  }
  return {
    id: context.activeChildId,
    displayName: context.activeChildName || 'Explorer',
    balance: context.balance,
    extensionMinutes: context.dailyExtensionMinutes,
  };
}

export function parseGatewayCommand(
  rawInput: string,
  context: CommandContext
): ParsedCommandResult | null {
  const input = rawInput.trim();
  if (!input) return null;
  const lower = input.toLowerCase();

  // 1. Open Grokbot login / sign-in
  if (
    /\b(open|start|launch|show)?\s*grok\s*-?\s*bot\b.*\b(log\s*in|sign\s*-?\s*in|auth)\b/i.test(input) ||
    /\b(log\s*in|sign\s*-?\s*in)\b.*\bgrok\s*-?\s*bot\b/i.test(input)
  ) {
    return {
      kind: 'navigate',
      title: 'Open Grokbot App Sign-In',
      subtitle: 'Jump to Ask Sparky → Grokbot Login and open guided sign-in modal',
      tileId: 'ask-sparky',
      tab: 'grokbot-auth',
      openGrokbotAuth: true,
    };
  }

  // 2. Coins: "Give <child> 15 coins", "+20 coins", "-5 coins", "deduct 10 coins"
  const coinMatch =
    input.match(/([+-]?\d+)\s*coins?\b/i) ??
    input.match(/\b(?:give|add|award|grant|bonus|deduct|remove|take)\b.*?(\d+)\s*coins?\b/i);
  if (coinMatch) {
    const rawNum = Number.parseInt(coinMatch[1], 10);
    if (Number.isFinite(rawNum) && rawNum !== 0) {
      const isNegativeIntent =
        rawNum < 0 || /\b(deduct|remove|take|subtract|spend)\b/i.test(lower);
      const delta = isNegativeIntent ? -Math.abs(rawNum) : Math.abs(rawNum);
      const target = matchTargetChild(input, context);
      const before = target.balance;
      const after = before + delta;
      return {
        kind: 'mutation',
        title: `${delta > 0 ? 'Grant' : 'Deduct'} ${Math.abs(delta)} Coins (${target.displayName})`,
        diff: {
          field: 'Coins',
          before: `${before}`,
          after: `${after}`,
          summary: `Coins: ${before} → ${after}`,
        },
        action: {
          type: 'adjust_coins',
          delta,
          note: delta > 0 ? 'Command Pill Bonus' : 'Command Pill Adjustment',
          profileId: target.id,
          childName: target.displayName,
        },
      };
    }
  }

  // 3. Free Explore Mode: "Turn on Free Explore", "Free Explore off"
  if (/\bfree\s*explore\b/i.test(input)) {
    const turnOff = /\b(off|disable|stop|end|cancel|false)\b/i.test(lower);
    const turnOn = /\b(on|enable|start|activate|true)\b/i.test(lower);
    const enabled = turnOff ? false : turnOn ? true : !context.freeExploreMode;
    const before = context.freeExploreMode ? 'ON' : 'OFF';
    const after = enabled ? 'ON' : 'OFF';
    return {
      kind: 'mutation',
      title: `${enabled ? 'Enable' : 'Disable'} Free Explore Mode`,
      diff: {
        field: 'Free Explore',
        before,
        after,
        summary: `Free Explore: ${before} → ${after}`,
      },
      action: {
        type: 'set_free_explore',
        enabled,
      },
    };
  }

  // 4. Thermal / Fan profile: "Set fan to quiet", "fan balanced", "fan max cool"
  if (/\b(fan|thermal|cooling|device\s+fan|machine\s+fan)\b/i.test(input) || /\b(max\s*cool)\b/i.test(input)) {
    let targetProfile: ThermalProfile | null = null;
    if (/\b(quiet|silent|low)\b/i.test(lower)) targetProfile = 'quiet';
    else if (/\b(balanced|normal|auto|default)\b/i.test(lower)) targetProfile = 'balanced';
    else if (/\b(max\s*cool|cool|turbo|high|full|fast)\b/i.test(lower)) targetProfile = 'cool';

    if (targetProfile) {
      const before = formatThermalLabel(context.thermalProfile);
      const after = formatThermalLabel(targetProfile);
      return {
        kind: 'mutation',
        title: `Set Device Fan Profile to ${after}`,
        diff: {
          field: 'Fan Profile',
          before,
          after,
          summary: `Fan Profile: ${before} → ${after}`,
        },
        action: {
          type: 'set_thermal_profile',
          profile: targetProfile,
        },
      };
    }
  }

  // 5. Pause / Resume Ask Sparky
  if (/\b(sparky|ai\s*buddy|grok\s*bot)\b/i.test(input)) {
    const pauseIntent = /\b(pause|stop|disable|off|kill|freeze|mute)\b/i.test(lower);
    const resumeIntent = /\b(resume|start|enable|on|unpause|wake|active)\b/i.test(lower);
    if (pauseIntent || resumeIntent) {
      const enabled = resumeIntent && !pauseIntent;
      const before = context.sparkyEnabled ? 'Active' : 'Paused';
      const after = enabled ? 'Active' : 'Paused';
      return {
        kind: 'mutation',
        title: `${enabled ? 'Resume' : 'Pause'} Ask Sparky`,
        diff: {
          field: 'Ask Sparky',
          before,
          after,
          summary: `Ask Sparky: ${before} → ${after}`,
        },
        action: {
          type: 'set_sparky_enabled',
          enabled,
        },
      };
    }
  }

  // 6. Screen time extension: "Add 15 minutes", "+30m screen time", "until bedtime"
  if (/\buntil\s+bedtime\b/i.test(input)) {
    const target = matchTargetChild(input, context);
    return {
      kind: 'mutation',
      title: `Extend Screen Time Until Bedtime (${target.displayName})`,
      diff: {
        field: 'Daily Extension',
        before: `+${target.extensionMinutes}m`,
        after: 'Until Bedtime',
        summary: `Daily Extension: +${target.extensionMinutes}m → Until Bedtime`,
      },
      action: {
        type: 'extend_screen_time',
        kind: 'until_bedtime',
        minutesLabel: 'until bedtime',
        profileId: target.id,
        childName: target.displayName,
      },
    };
  }

  const timeMatch = input.match(
    /(?:(?:\b(?:add|extend|give|grant|plus)\b\s*)|\+)(\d+)\s*(?:m|min|mins|minute|minutes)\b/i
  );
  if (timeMatch) {
    const mins = Number.parseInt(timeMatch[1], 10);
    if (Number.isFinite(mins) && mins > 0) {
      const target = matchTargetChild(input, context);
      const kind: 'plus_15' | 'plus_30' | 'plus_60' =
        mins <= 20 ? 'plus_15' : mins <= 45 ? 'plus_30' : 'plus_60';
      const appliedMins = kind === 'plus_15' ? 15 : kind === 'plus_30' ? 30 : 60;
      const before = `+${target.extensionMinutes}m`;
      const after = `+${target.extensionMinutes + appliedMins}m`;
      return {
        kind: 'mutation',
        title: `Add +${appliedMins}m Screen Time (${target.displayName})`,
        diff: {
          field: 'Daily Extension',
          before,
          after,
          summary: `Daily Extension: ${before} → ${after}`,
        },
        action: {
          type: 'extend_screen_time',
          kind,
          minutesLabel: `+${appliedMins}m`,
          profileId: target.id,
          childName: target.displayName,
        },
      };
    }
  }

  // 7. Volume / Mute: "Set volume to 50%", "Mute audio", "Unmute"
  if (/\b(unmute)\b/i.test(input)) {
    return {
      kind: 'mutation',
      title: 'Unmute Device Audio',
      diff: {
        field: 'Volume',
        before: context.muted ? 'Muted' : `${context.volumePercent}%`,
        after: `${context.volumePercent}%`,
        summary: `Volume: ${context.muted ? 'Muted' : `${context.volumePercent}%`} → ${context.volumePercent}%`,
      },
      action: {
        type: 'set_volume',
        muted: false,
      },
    };
  }

  if (/\bmute\b/i.test(input) && !/\bsparky\b/i.test(lower)) {
    const before = context.muted ? 'Muted' : `${context.volumePercent}%`;
    return {
      kind: 'mutation',
      title: 'Mute Device Audio',
      diff: {
        field: 'Volume',
        before,
        after: 'Muted',
        summary: `Volume: ${before} → Muted`,
      },
      action: {
        type: 'set_volume',
        muted: true,
      },
    };
  }

  const volMatch = input.match(/\b(?:volume|sound|audio)\b[^\d]*(\d{1,3})\s*%?/i);
  if (volMatch) {
    const targetVol = Math.max(0, Math.min(100, Number.parseInt(volMatch[1], 10)));
    const before = context.muted ? 'Muted' : `${context.volumePercent}%`;
    const after = `${targetVol}%`;
    return {
      kind: 'mutation',
      title: `Set Device Volume to ${targetVol}%`,
      diff: {
        field: 'Volume',
        before,
        after,
        summary: `Volume: ${before} → ${after}`,
      },
      action: {
        type: 'set_volume',
        volumePercent: targetVol,
        muted: targetVol === 0 ? true : false,
      },
    };
  }

  return null;
}

export function getJumpSuggestions(rawQuery: string): JumpSuggestion[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/).filter(Boolean);
  return JUMP_SUGGESTIONS.filter((item) => {
    const haystack = `${item.label} ${item.subtitle} ${item.keywords.join(' ')}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  }).slice(0, 5);
}
