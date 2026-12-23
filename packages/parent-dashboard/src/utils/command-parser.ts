import type {
  CanonicalFollowUpMode,
  GatewayTileId,
  ThermalProfile,
  WorksheetLengthChoice,
  WorksheetVisualScaffoldChoice,
} from '@xploreos/shared';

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
  compassEnabled?: boolean;
  sparkyEnabled?: boolean;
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
      type: 'set_compass_enabled';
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

export type CurriculumMcpToolName =
  | 'schedule.set_break'
  | 'schedule.balance_days'
  | 'schedule.queue_projects'
  | 'store.enroll';

export interface CurriculumCommandResult {
  kind: 'curriculum';
  title: string;
  subtitle: string;
  toolName: CurriculumMcpToolName;
  args: Record<string, unknown>;
  /** Monospace preview, rendered as `+ mcp: <mcpPreview>` before the backend stages the diff. */
  mcpPreview: string;
  commandText: string;
  profileId?: string;
  childName: string;
}

export interface WorksheetFollowupCommandResult {
  kind: 'worksheet_followup';
  title: string;
  subtitle: string;
  mode: CanonicalFollowUpMode;
  parentNote: string;
  mcpPreview: string;
  commandText: string;
  profileId?: string;
  childName: string;
}

export interface WorksheetGenerateCommandResult {
  kind: 'worksheet_generate';
  title: string;
  subtitle: string;
  childId?: string;
  childName: string;
  prompt: string;
  length: WorksheetLengthChoice;
  visualModel: WorksheetVisualScaffoldChoice;
  mcpPreview: string;
  commandText: string;
}

export interface EducationCurationCommandResult {
  kind: 'education_curation';
  title: string;
  subtitle: string;
  toolName: 'education.curate';
  mcpPreview: string;
  commandText: string;
  profileId?: string;
  childName: string;
}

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
    }
  | CurriculumCommandResult
  | EducationCurationCommandResult
  | WorksheetFollowupCommandResult
  | WorksheetGenerateCommandResult;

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
    label: 'Open GrokBot Sign-In',
    subtitle: 'Ask Compass · Safety, Skills & Guided Auth',
    tileId: 'ask-compass',
    tab: 'safety_skills',
    openGrokbotAuth: true,
    keywords: ['grokbot', 'compass', 'login', 'sign in', 'signin', 'auth', 'cli', 'vnc', 'session'],
  },
  {
    id: 'screen-time-overrides',
    label: 'Screen Time & Live Controls',
    subtitle: 'Free Explore, Bedtime & Time-Up',
    tileId: 'screen-time',
    tab: 'live_controls',
    keywords: ['screen', 'time', 'override', 'free explore', 'bedtime', 'limit', 'pause', 'resume', 'lock'],
  },
  {
    id: 'piggy-bank',
    label: 'Piggy Bank & Coins',
    subtitle: 'Grant rewards, quests & ledger',
    tileId: 'piggy-bank',
    tab: 'coins_ledger',
    keywords: ['piggy', 'bank', 'coin', 'coins', 'reward', 'bonus', 'ledger', 'quest', 'postcard'],
  },
  {
    id: 'today-school',
    label: 'Education & Today',
    subtitle: 'Guided review deck, kid self-practice & active desk queue',
    tileId: 'today-school',
    tab: 'today',
    keywords: ['school', 'homeschool', 'education', 'today', 'checklist', 'review', 'queue', 'verse'],
  },
  {
    id: 'worksheets',
    label: 'Worksheet Lab · Generate & Snap',
    subtitle: 'Prompt to fillable PDF, snap paper photo & saved shelf',
    tileId: 'today-school',
    tab: 'worksheet_lab',
    keywords: ['worksheet', 'worksheets', 'lab', 'snap', 'photo', 'scan', 'fillable', 'pdf', 'acroform', 'math sheet', 'print'],
  },
  {
    id: 'curriculum-store',
    label: 'Catalog & Compass Rules',
    subtitle: 'Enabled grades, subject Compass rules, OER starter packs & 41-week store',
    tileId: 'today-school',
    tab: 'catalog_compass',
    keywords: ['catalog', 'compass rules', 'grades', 'subjects', 'oer', 'curriculum', 'store', 'kit', 'kits', 'course', 'courses', 'enroll', 'pdf', 'import', 'workbook', 'book', 'records', 'transcript', 'typing'],
  },
  {
    id: 'weekly-pacing',
    label: '41-Week Pacing & Records',
    subtitle: 'Weekly schedule, vacation breaks, task load & Friday projects',
    tileId: 'today-school',
    tab: 'catalog_compass',
    keywords: ['pacing', 'weeks', 'week', 'vacation', 'break', 'balance', 'load', 'calendar', 'curriculum', 'friday', 'project'],
  },
  {
    id: 'ask-compass',
    label: 'Ask Compass · Safety & Skills',
    subtitle: 'xploreos-compass skill pack, bots, guardrails & setup',
    tileId: 'ask-compass',
    tab: 'safety_skills',
    keywords: [
      'compass',
      'skill',
      'skills',
      'skill pack',
      'ai',
      'bot',
      'bots',
      'gbot',
      'companion',
      'copilot',
      'transcript',
      'guardrail',
      'chat',
      'prompt',
      'sparky',
    ],
  },
  {
    id: 'games',
    label: 'Games & App Library',
    subtitle: 'Installed apps, WebApp URL & .ZIP upload',
    tileId: 'games',
    tab: 'library',
    keywords: ['game', 'games', 'app', 'apps', 'catalog', 'library', 'zip', 'sideload', 'emu', 'emubrowser', 'retro'],
  },
  {
    id: 'clubhouse-mail',
    label: 'Clubhouse Mail & Hold Queue',
    subtitle: 'Held mail CDR moderation & family contacts',
    tileId: 'clubhouse-mail',
    tab: 'hold_queue',
    keywords: ['mail', 'email', 'clubhouse', 'quarantine', 'hold', 'cdr', 'contact', 'contacts', 'allowlist'],
  },
  {
    id: 'theme-keys',
    label: 'Theme, Look & Guide',
    subtitle: 'Desk theme, Light/Dark, ⌘ keys, dictation & gamepads',
    tileId: 'theme-keys',
    tab: 'look_guide',
    keywords: ['theme', 'dark', 'light', 'appearance', 'avatar', 'child', 'profile', 'key', 'keys', 'dictation', 'gamepad', 'controller'],
  },
  {
    id: 'mac-tailscale',
    label: 'Device Hardware, Fans & Tailscale',
    subtitle: 'CPU °C, fan profile, audio, Tailscale & logs',
    tileId: 'mac-tailscale',
    tab: 'hardware_fans',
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

  // 1. Open GrokBot login / sign-in
  if (
    /\b(open|start|launch|show)?\s*grok\s*-?\s*bot\b.*\b(log\s*in|sign\s*-?\s*in|auth)\b/i.test(input) ||
    /\b(log\s*in|sign\s*-?\s*in)\b.*\bgrok\s*-?\s*bot\b/i.test(input)
  ) {
    return {
      kind: 'navigate',
      title: 'Open GrokBot App Sign-In',
      subtitle: 'Jump to Ask Compass → Safety & Skills and open guided sign-in modal',
      tileId: 'ask-compass',
      tab: 'safety_skills',
      openGrokbotAuth: true,
    };
  }

  // 1b. Adaptive Fillable PDF Worksheet Follow-Up ("Make Leo a Next Challenge PDF...", "reinforcing 8+7")
  const worksheetFollowup = parseWorksheetFollowupCommand(input, context);
  if (worksheetFollowup) return worksheetFollowup;

  // 1b2. Prompt-to-Worksheet Fast-Track ("Make Leo a 10-question dinosaur bridging-ten worksheet")
  const worksheetGenerate = parseWorksheetGenerateCommand(input, context);
  if (worksheetGenerate) return worksheetGenerate;

  // 1b3. Education Center Grade/Subject Curation & Compass Rules ("Unlock Grade 2 Science for Leo and tell Compass to add diagram labels")
  const educationCuration = parseEducationCurationCommand(input, context);
  if (educationCuration) return educationCuration;

  // 1c. Curriculum Store & 41-Week Pacing (Plane B `mcp:parent_store` staged proposals)
  const curriculum = parseCurriculumCommand(input, context);
  if (curriculum) return curriculum;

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

  // 5. Pause / Resume Ask Compass (also accepts legacy "sparky" phrase gracefully)
  if (/\b(compass|sparky|ai\s*buddy|co-?pilot|grok\s*-?\s*bot)\b/i.test(input)) {
    const pauseIntent = /\b(pause|stop|disable|off|kill|freeze|mute)\b/i.test(lower);
    const resumeIntent = /\b(resume|start|enable|on|unpause|wake|active)\b/i.test(lower);
    if (pauseIntent || resumeIntent) {
      const enabled = resumeIntent && !pauseIntent;
      const currentlyEnabled = context.compassEnabled ?? context.sparkyEnabled ?? true;
      const before = currentlyEnabled ? 'Active' : 'Paused';
      const after = enabled ? 'Active' : 'Paused';
      return {
        kind: 'mutation',
        title: `${enabled ? 'Resume' : 'Pause'} Ask Compass`,
        diff: {
          field: 'Ask Compass',
          before,
          after,
          summary: `Ask Compass: ${before} → ${after}`,
        },
        action: {
          type: 'set_compass_enabled',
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

  if (/\bmute\b/i.test(input) && !/\b(compass|sparky)\b/i.test(lower)) {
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

export const FIRST_GRADE_KIT_COMMAND_ID = 'kit-first-grade-2026';

/** Extract academic week numbers mentioned after "week"/"weeks" (supports lists & ranges). */
export function extractWeekNumbers(text: string): number[] {
  const anchor = text.search(/\bweeks?\b/i);
  if (anchor < 0) return [];
  const rest = text.slice(anchor).replace(/^weeks?/i, '');
  const found = new Set<number>();
  const re = /(\d{1,2})\s*(?:-|–|—|to|through|thru)\s*(\d{1,2})|(\d{1,2})/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rest)) !== null) {
    if (m[1] && m[2]) {
      const a = Number.parseInt(m[1], 10);
      const b = Number.parseInt(m[2], 10);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      if (hi - lo <= 20) {
        for (let n = lo; n <= hi; n += 1) if (n >= 1 && n <= 60) found.add(n);
      }
    } else if (m[3]) {
      const n = Number.parseInt(m[3], 10);
      if (n >= 1 && n <= 60) found.add(n);
    }
  }
  return [...found].sort((a, b) => a - b);
}

export function parseCurriculumCommand(
  rawInput: string,
  context: CommandContext
): CurriculumCommandResult | null {
  const input = rawInput.trim();
  if (!input) return null;
  const target = matchTargetChild(input, context);
  const base = { commandText: input, profileId: target.id, childName: target.displayName };

  // a) Vacation / break weeks: "Make weeks 17 and 18 vacation break", "Week 17 off"
  const weeks = extractWeekNumbers(input);
  if (weeks.length > 0 && /\b(vacation|break|holidays?|off|no\s+school|time\s+off|school\s+week)\b/i.test(input)) {
    const undo =
      /\b(remove|cancel|undo|unbreak|un-break|resume|back\s+to\s+school|school\s+week|not\s+a\s+break)\b/i.test(input);
    const isBreakWeek = !undo;
    const list = weeks.join(', ');
    const plural = weeks.length === 1 ? '' : 's';
    return {
      kind: 'curriculum',
      title: isBreakWeek
        ? `Make Week${plural} ${list} a Vacation Break (${target.displayName})`
        : `Restore Week${plural} ${list} as School (${target.displayName})`,
      subtitle: isBreakWeek
        ? '0 tasks those weeks · remaining units reflow across the year'
        : 'Tasks return to those weeks · schedule reflows',
      toolName: 'schedule.set_break',
      args: { weeks, isBreakWeek, ...(isBreakWeek ? { breakReason: 'Vacation Break' } : {}) },
      mcpPreview: isBreakWeek
        ? `schedule.set_break(weeks=[${list}])`
        : `schedule.set_break(weeks=[${list}], isBreakWeek=false)`,
      ...base,
    };
  }

  // b) Auto-balance weekday load: "Balance daily tasks", "Even out the week"
  if (
    /\b(re)?balance\b|\beven\s*out\b|\blevel\s*out\b|\bspread\s*out\b|\bredistribute\b/i.test(input) &&
    /\b(day|days|daily|tasks?|load|week|weekly|schedule|workload|mon|fri)\b/i.test(input)
  ) {
    return {
      kind: 'curriculum',
      title: `Auto-Balance Daily Tasks (${target.displayName})`,
      subtitle: 'Even out Mon–Fri task load without changing weekly totals',
      toolName: 'schedule.balance_days',
      args: { weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'] },
      mcpPreview: 'schedule.balance_days(mon..fri)',
      ...base,
    };
  }

  // c) Enroll in the First-Grade year kit: "Enroll in First Grade Kit"
  const enrollIntent = /\b(enroll|enrol|sign\s*up|register|subscribe)\b/i.test(input);
  const kitMention = /\b(first[\s-]*grade|1st[\s-]*grade|grade\s*(?:1|one)|year\s*kit|balanced\s*kit)\b/i.test(input);
  if ((enrollIntent && kitMention) || (/\badd\b/i.test(input) && kitMention && /\bkit\b/i.test(input))) {
    return {
      kind: 'curriculum',
      title: `Enroll ${target.displayName} in 2026 First-Grade Balanced Kit`,
      subtitle: '23 courses · 8 subjects · 41 weeks (breaks: weeks 17 & 18)',
      toolName: 'store.enroll',
      args: { kitId: FIRST_GRADE_KIT_COMMAND_ID },
      mcpPreview: `store.enroll(kit="${FIRST_GRADE_KIT_COMMAND_ID}")`,
      ...base,
    };
  }

  // d) Enroll in a single course: "Enroll Maya in Math-U-See Alpha"
  const courseMatch = input.match(/\b(?:enroll|enrol)\b(?:\s+[\w'’-]+)?\s+in(?:to)?\s+(.{3,80})$/i);
  if (courseMatch) {
    const courseQuery = courseMatch[1].replace(/[.!?]+$/, '').trim();
    if (courseQuery) {
      return {
        kind: 'curriculum',
        title: `Enroll ${target.displayName} in “${courseQuery}”`,
        subtitle: 'Compass matches the catalog course and stages the weekly pace',
        toolName: 'store.enroll',
        args: { courseQuery },
        mcpPreview: `store.enroll(course="${courseQuery}")`,
        ...base,
      };
    }
  }

  // e) Friday craft project queue: "Queue Clay Cat first", "Move tree house project next"
  if (
    /\b(queue|reorder|move|put)\b/i.test(input) &&
    /\b(projects?|crafts?|clay|tree\s*house|garland)\b/i.test(input)
  ) {
    return {
      kind: 'curriculum',
      title: `Reorder Friday Craft Queue (${target.displayName})`,
      subtitle: 'Sequential maker projects advance one at a time on Fridays',
      toolName: 'schedule.queue_projects',
      args: { request: input },
      mcpPreview: 'schedule.queue_projects(slot="friday-craft")',
      ...base,
    };
  }

  return null;
}

export function parseWorksheetFollowupCommand(
  rawInput: string,
  context: CommandContext
): WorksheetFollowupCommandResult | null {
  const input = rawInput.trim();
  if (!input) return null;

  const mentionsWorksheet =
    /\b(worksheet|math\s+sheet|practice\s+sheet|vocab(?:ulary)?\s+sheet|geography\s+sheet|reading\s+sheet|fillable\s+pdf|follow-?up\s+pdf|challenge\s+pdf|math\s+pdf|pdf|sheet)\b/i.test(
      input
    );
  const easierIntent =
    /\b(easier|simpler|scaffold(?:ed|ing)?|step\s+down|dial\s+back|tone\s+down|gentler|basic\s+version)\b/i.test(
      input
    );
  const harderIntent =
    /\b(harder|next\s+challenge|level\s+up|step\s+up|more\s+challenging|tougher|advanced|stretch\s+challenge)\b/i.test(
      input
    );
  const sameIntent =
    /\b(same\s+challenge|same\s+level|more\s+like\s+this|just\s+like|like\s+this|twin|reinforc(?:e|ing)|review\s+missed|practice\s+missed|similar\s+level|missed\s+sums|more\s+practice|another\s+(?:worksheet|math\s+sheet|practice\s+sheet|sheet|pdf))\b/i.test(
      input
    );
  const standaloneReinforce = /^\s*reinforc(?:e|ing)\s+\S+/i.test(input);
  const mentionsChallengeMode = easierIntent || harderIntent || sameIntent || standaloneReinforce;

  if (!standaloneReinforce && (!mentionsWorksheet || !mentionsChallengeMode)) {
    return null;
  }
  // Avoid matching generic "open worksheets" or "import pdf" navigation/curriculum phrases
  if (/\b(open|show|go\s+to|import|enroll)\b/i.test(input) && !mentionsChallengeMode) {
    return null;
  }

  const target = matchTargetChild(input, context);

  let mode: CanonicalFollowUpMode;
  if (easierIntent && !harderIntent) {
    mode = 'easier';
  } else if (harderIntent) {
    mode = 'harder';
  } else {
    mode = 'same_challenge';
  }

  const modeLabel =
    mode === 'easier'
      ? 'Easier'
      : mode === 'same_challenge'
        ? 'More Like This'
        : 'Harder';
  const subtitle =
    mode === 'easier'
      ? 'GrokBot builds a scaffolded, confidence-building fillable worksheet + Answer Key'
      : mode === 'same_challenge'
        ? 'GrokBot builds a fresh twin practice fillable worksheet + Answer Key for preview'
        : 'GrokBot builds a level-up challenge fillable worksheet + Answer Key for preview';

  return {
    kind: 'worksheet_followup',
    title: `Generate ${modeLabel} PDF for ${target.displayName}`,
    subtitle,
    mode,
    parentNote: input,
    mcpPreview: `worksheet.generate_followup(mode="${mode}", child="${target.displayName}")`,
    commandText: input,
    profileId: target.id,
    childName: target.displayName,
  };
}

function inferWorksheetLength(input: string): WorksheetLengthChoice {
  const m = input.match(
    /\b(\d{1,2})\s*-?\s*(?:questions?|problems?|items?|sums?|exercises?|prompts?|q)\b/i
  );
  if (!m) return 10;
  const n = Number.parseInt(m[1], 10);
  if (!Number.isFinite(n)) return 10;
  if (n <= 7) return 5;
  if (n >= 13) return 15;
  return 10;
}

function inferWorksheetVisualModel(input: string): WorksheetVisualScaffoldChoice {
  if (/\b(ten[\s-]*frames?|10[\s-]*frames?|bridging[\s-]*ten|make[\s-]*ten|bridge[\s-]*ten)\b/i.test(input)) {
    return 'ten_frame';
  }
  if (/\b(number[\s-]*line|hop[\s-]*line|hops)\b/i.test(input)) {
    return 'number_line';
  }
  if (/\b(state[\s-]*map|map\s+callout|geography\s+map|capitals?|borders?|map)\b/i.test(input)) {
    return 'state_map';
  }
  if (/\b(base[\s-]*ten|base[\s-]*10|place[\s-]*value|regroup(?:ing)?|tens\s+and\s+ones)\b/i.test(input)) {
    return 'base_ten';
  }
  if (/\b(word[\s-]*bank|vocab(?:ulary)?|spelling|phonics|sight\s+words?)\b/i.test(input)) {
    return 'word_bank';
  }
  return 'auto';
}

export function formatVisualModelLabel(model: WorksheetVisualScaffoldChoice): string {
  switch (model) {
    case 'ten_frame':
      return '10-Frame';
    case 'number_line':
      return 'Number Line';
    case 'state_map':
      return 'State Map';
    case 'base_ten':
      return 'Base-10';
    case 'word_bank':
      return 'Word Bank';
    default:
      return 'Auto Visuals';
  }
}

export function parseWorksheetGenerateCommand(
  rawInput: string,
  context: CommandContext
): WorksheetGenerateCommandResult | null {
  const input = rawInput.trim();
  if (!input) return null;

  const mentionsWorksheet =
    /\b(worksheet|math\s+sheet|practice\s+sheet|vocab(?:ulary)?\s+sheet|geography\s+sheet|reading\s+sheet|spelling\s+sheet|phonics\s+sheet|fillable\s+pdf|math\s+pdf|pdf|sheet)\b/i.test(
      input
    );
  const mentionsCreateIntent =
    /\b(make|generate|create|build|write|draft|prep|prepare|design|compile|give)\b/i.test(input);
  const blockedNavigation = /\b(open|show|go\s+to|import|enroll)\b/i.test(input);

  if (!mentionsWorksheet || !mentionsCreateIntent || blockedNavigation) {
    return null;
  }

  const target = matchTargetChild(input, context);
  const length = inferWorksheetLength(input);
  const visualModel = inferWorksheetVisualModel(input);
  const visualLabel = formatVisualModelLabel(visualModel);

  return {
    kind: 'worksheet_generate',
    title: `Fast-Track ${length}-Question Worksheet for ${target.displayName}`,
    subtitle: `Compass compiles a fillable PDF + Answer Key (${visualLabel}) → Step 2 Preview`,
    childId: target.id,
    childName: target.displayName,
    prompt: input,
    length,
    visualModel,
    mcpPreview: `worksheet.generate_from_prompt(child="${target.displayName}", length=${length}, visual="${visualModel}")`,
    commandText: input,
  };
}

export function parseEducationCurationCommand(
  rawInput: string,
  context: CommandContext
): EducationCurationCommandResult | null {
  const input = rawInput.trim();
  if (!input) return null;

  // Do not hijack enroll-in-kit or pause/resume Ask Compass global toggles
  if (/\b(enroll|enrol|sign\s*up|register)\b/i.test(input)) return null;

  const mentionsGrade = /\b(?:grade\s*[k1-4]|kindergarten|1st\s*grade|2nd\s*grade|3rd\s*grade|4th\s*grade|first\s*grade|second\s*grade|third\s*grade|fourth\s*grade)\b/i.test(
    input
  );
  const mentionsSubject =
    /\b(math|reading|ela|phonics|writing|science|history|geography|maps|logic|coding)\b/i.test(
      input
    );
  const mentionsCurationVerb =
    /\b(unlock|enable|disable|turn\s+on|turn\s+off|lock|allow\s+kid\s+practice|kid\s+practice|self-?practice|stretch|primary\s+grade)\b/i.test(
      input
    );
  const mentionsCompassRuleIntent =
    /\b(tell\s+compass\s+to|ask\s+compass\s+to|compass\s+rule|compass\s+instruction|add\s+(?:simple\s+)?diagram|ten[\s-]*frames?|integer\s+bars?|no\s+borrowing|elkonin|decodable|mixed\s*=\s*sign|honors\s+stretch)\b/i.test(
      input
    );

  const isMatch =
    mentionsCompassRuleIntent ||
    (mentionsCurationVerb && (mentionsGrade || mentionsSubject)) ||
    (/\b(allow|disable|turn\s+on|turn\s+off)\b/i.test(input) && /\bpractice\b/i.test(input));

  if (!isMatch) return null;

  const target = matchTargetChild(input, context);
  const concise = input.length > 72 ? `${input.slice(0, 69)}…` : input;

  return {
    kind: 'education_curation',
    title: `Update Education & Compass Rules (${target.displayName})`,
    subtitle: 'Compass stages a reviewable diff for grades, subjects & pedagogical rules',
    toolName: 'education.curate',
    mcpPreview: `education.curate(child="${target.displayName}", prompt="${concise.replace(/"/g, "'")}")`,
    commandText: input,
    profileId: target.id,
    childName: target.displayName,
  };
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
