import type { AppManifest, MailContact, SystemPolicies } from '@xploreos/shared';
import { SHELL_APP_SLUG_LIST } from '@xploreos/shared';
import type { SqlDb } from './services/screen-time.js';
import { grantSlugsOnce } from './services/profiles.js';

export const BUNDLED_STARTER_GAMES: AppManifest[] = [
  {
    slug: 'grokbot-pal',
    title: 'ASK COMPASS',
    subtitle: 'Your Safe Explorer Thinking Instrument',
    runner: 'builtin',
    economyTier: 'learn',
    iconUrl: '/assets/card-grokbot-pal.jpg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
  },
  {
    slug: 'lunchbox-lab',
    title: 'LUNCHBOX LAB',
    subtitle: "Frankie's Silly Cafeteria Math",
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-lunchbox-lab.jpg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['math'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/lunchbox-lab/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'spell-o-matic',
    title: 'SPELL-O-MATIC',
    subtitle: "Professor Hoot's Wacky Word Machine",
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-spell-o-matic.jpg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['reading'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/spell-o-matic/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'clockwork-bug-bot',
    title: 'BUG BOT CLOCK',
    subtitle: "Sir Clanks-a-Lot's Time & Logic Quest",
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-bug-bot-clock.jpg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['logic', 'math'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/clockwork-bug-bot/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'pie-patrol',
    title: 'PIE PATROL',
    subtitle: 'Slapstick Custard Trampoline Arcade!',
    runner: 'webapp',
    economyTier: 'play',
    iconUrl: '/assets/card-pie-patrol.jpg',
    visible: true,
    earnCoinsPer15Min: 0,
    dailyEarnCap: 0,
    maxMilestoneCoinsPerHour: 0,
    unlockCostCoins: 20,
    sessionBlockMinutes: 15,
    subjects: [],
    gradePacks: [],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/pie-patrol/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'keyboard-meadow',
    title: 'KEYBOARD MEADOW',
    subtitle: 'Key Garden, Word Wagon, and ⌘ shortcuts',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-keyboard-meadow.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['typing'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/keyboard-meadow/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'greenhollow',
    title: 'GREENHOLLOW VALLEY',
    subtitle: 'An original valley of learning places',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-greenhollow.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['math', 'reading', 'bible', 'typing'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/greenhollow/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'supply-galley',
    title: "QUARTERMASTER'S GALLEY",
    subtitle: 'Fractions, Coins & Making Change',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-supply-galley.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['math'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/supply-galley/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'dispatch-desk',
    title: 'SIGNAL & DISPATCH DESK',
    subtitle: 'Reading Mysteries, Grammar & Map Routes',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-dispatch-desk.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['reading', 'writing'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/dispatch-desk/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'torque-contraptions',
    title: 'TORQUE & TRAIL',
    subtitle: 'Simple Machines, Circuits & Logic Gates',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-torque-contraptions.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['science', 'logic'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/torque-contraptions/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'token-loom',
    title: 'NEXT-WORD LOOM',
    subtitle: 'AI Tokens, Probabilities & Surprise Slider',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-token-loom.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['logic', 'reading'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/token-loom/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'prompt-foundry',
    title: 'PROMPT FOUNDRY',
    subtitle: 'Prompt Specificity, 5-Slot Memory & Guardrails',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-prompt-foundry.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['writing', 'logic'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/prompt-foundry/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'verification-bureau',
    title: 'VERIFICATION BUREAU',
    subtitle: 'Dataset Bias, Hallucinations & Privacy Shield',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-verification-bureau.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['science', 'logic', 'reading'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/verification-bureau/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'luk-logic-deck',
    title: 'SYMMETRY DECK 12',
    subtitle: '190 Visual Pattern & Symmetry Challenges',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-luk-logic-deck.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['logic'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/luk-logic-deck/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'wrap-ups-drill',
    title: 'FACT KEYS & BAR LAB',
    subtitle: 'String-Wrap Fact Keys & Integer Bar Workbench',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-wrap-ups-drill.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['math'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/wrap-ups-drill/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'tenfold',
    title: 'TENFOLD',
    subtitle: 'Pop-Up Math Construct Adventure & Base-10 Tactics',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-tenfold.webp',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['math', 'logic'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/tenfold/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'glyphkin',
    title: 'GLYPHKIN',
    subtitle: 'The Unbound Archipelago · 560-Monster Touch-Typing RPG',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-glyphkin.webp',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['typing', 'reading', 'logic'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/glyphkin/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'phonogram-chunk-studio',
    title: 'PHONOGRAM & CHUNK STUDIO',
    subtitle: 'Reading Tiles, Copywork & Daily Animal Poems',
    runner: 'builtin',
    economyTier: 'learn',
    iconUrl: '/assets/card-spell-o-matic.jpg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['reading', 'writing'],
    gradePacks: ['K', '1', '2'],
  },
  {
    slug: 'ancient-chronicle',
    title: 'ANCIENT CHRONICLE',
    subtitle: '44-Chapter World Timeline & Voice Narration',
    runner: 'builtin',
    economyTier: 'learn',
    iconUrl: '/assets/icon-story-writer.png',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['reading'],
    gradePacks: ['1', '2'],
  },
  {
    slug: 'scrunchmap-caller',
    title: 'SCRUNCHMAP RADIO CALLER',
    subtitle: 'Compass Bearing & Desk-Map Expeditions',
    runner: 'builtin',
    economyTier: 'learn',
    iconUrl: '/assets/card-dispatch-desk.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['science'],
    gradePacks: ['1', '2'],
  },
  {
    slug: 'maker-quest-snap',
    title: 'PLANET CODEX & MAKER LAB',
    subtitle: 'Create Your Own Planet, Science & Friday Crafts',
    runner: 'builtin',
    economyTier: 'learn',
    iconUrl: '/assets/card-torque-contraptions.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['science', 'writing'],
    gradePacks: ['K', '1', '2'],
  },
];

/** Desk apps. Hidden from Launchpad; parents still allow or turn them off per child. */
export const SHELL_BUILTIN_APPS: AppManifest[] = [
  {
    slug: 'finder',
    title: 'Xplore Finder',
    subtitle: 'Stories, art, and the desk',
    runner: 'builtin',
    economyTier: 'create',
    iconUrl: '/assets/icon-finder.png',
    visible: false,
    earnCoinsPer15Min: 0,
    dailyEarnCap: 0,
    maxMilestoneCoinsPerHour: 0,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
  },
  {
    slug: 'story-writer',
    title: 'Story Writer',
    subtitle: 'Lined paper and read-aloud',
    runner: 'builtin',
    economyTier: 'learn',
    iconUrl: '/assets/icon-story-writer.png',
    visible: false,
    earnCoinsPer15Min: 0,
    dailyEarnCap: 0,
    maxMilestoneCoinsPerHour: 0,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['writing'],
    gradePacks: ['K', '1', '2'],
  },
  {
    slug: 'paint',
    title: 'Paint',
    subtitle: 'My Art drawings',
    runner: 'builtin',
    economyTier: 'create',
    iconUrl: '/assets/icon-paint.jpg',
    visible: false,
    earnCoinsPer15Min: 0,
    dailyEarnCap: 0,
    maxMilestoneCoinsPerHour: 0,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
  },
  {
    slug: 'clubhouse-mail',
    title: 'Clubhouse Mail',
    subtitle: 'Family postcards',
    runner: 'builtin',
    economyTier: 'create',
    iconUrl: '/assets/icon-clubhouse-mail.png',
    visible: false,
    earnCoinsPer15Min: 0,
    dailyEarnCap: 0,
    maxMilestoneCoinsPerHour: 0,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
  },
];

/** Add subject tags to apps that were seeded before this field existed, and insert any new bundled game. */
export function syncBundledManifests(sqlite: SqlDb): void {
  for (const game of [...BUNDLED_STARTER_GAMES, ...SHELL_BUILTIN_APPS]) {
    const row = sqlite.prepare('SELECT manifest_json FROM apps WHERE slug = ?').get(game.slug) as
      | { manifest_json: string }
      | undefined;
    if (!row) {
      sqlite
        .prepare(
          `INSERT INTO apps
            (slug, title, runner, economy_tier, visible, earn_coins_per_15m, daily_earn_cap, unlock_cost_coins, session_block_minutes, manifest_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          game.slug,
          game.title,
          game.runner,
          game.economyTier,
          game.visible ? 1 : 0,
          game.earnCoinsPer15Min,
          game.dailyEarnCap,
          game.unlockCostCoins,
          game.sessionBlockMinutes,
          JSON.stringify(game)
        );
      continue;
    }
    let manifest: Record<string, unknown> = {};
    try {
      manifest = JSON.parse(row.manifest_json) as Record<string, unknown>;
    } catch {
      manifest = {};
    }
    let changed = false;
    if (game.subjects && JSON.stringify(manifest.subjects) !== JSON.stringify(game.subjects)) {
      manifest.subjects = game.subjects;
      changed = true;
    }
    if (game.gradePacks && JSON.stringify(manifest.gradePacks) !== JSON.stringify(game.gradePacks)) {
      manifest.gradePacks = game.gradePacks;
      changed = true;
    }
    if (game.slug === 'grokbot-pal' && manifest.title === 'SPARKY AI BUDDY' && game.title !== manifest.title) {
      manifest.title = game.title;
      sqlite.prepare('UPDATE apps SET title = ? WHERE slug = ?').run(game.title, game.slug);
      changed = true;
    }
    if (game.subtitle && manifest.subtitle !== game.subtitle) {
      manifest.subtitle = game.subtitle;
      changed = true;
    }
    if (game.iconUrl && manifest.iconUrl !== game.iconUrl) {
      manifest.iconUrl = game.iconUrl;
      changed = true;
    }
    // Upgrade legacy sideloaded Glyphkin manifests (v2.0 / /apps/glyphkin) to current bundled entry + v3.1 packaging
    if (game.slug === 'glyphkin') {
      const webapp = manifest.webapp as { entryUrl?: string; mode?: string; allowedDomains?: string[] } | undefined;
      if (webapp?.entryUrl === '/apps/glyphkin/index.html') {
        manifest.webapp = { ...webapp, mode: 'local-bundle', entryUrl: '/games/glyphkin/index.html' };
        changed = true;
      }
      const pkg = manifest.packageSpec as { platformLabel?: string; tagline?: string; frontCoverUrl?: string } | undefined;
      if (
        pkg &&
        (String(pkg.platformLabel ?? '').includes('v2.') ||
          String(pkg.tagline ?? '').includes('360') ||
          String(pkg.frontCoverUrl ?? '').startsWith('/apps/glyphkin/'))
      ) {
        delete manifest.packageSpec;
        changed = true;
      }
    }
    if (changed) {
      sqlite.prepare('UPDATE apps SET manifest_json = ? WHERE slug = ?').run(JSON.stringify(manifest), game.slug);
    }
  }
  grantSlugsOnce(sqlite, 'shell-apps-v1', [...SHELL_APP_SLUG_LIST]);
  grantSlugsOnce(sqlite, 'starter-games-v05', [
    'supply-galley',
    'dispatch-desk',
    'torque-contraptions',
    'token-loom',
    'prompt-foundry',
    'verification-bureau',
  ]);
  grantSlugsOnce(sqlite, 'curriculum-apps-v07', [
    'luk-logic-deck',
    'wrap-ups-drill',
    'phonogram-chunk-studio',
    'ancient-chronicle',
    'scrunchmap-caller',
    'maker-quest-snap',
  ]);
  grantSlugsOnce(sqlite, 'starter-games-tenfold-v1', ['tenfold']);
  grantSlugsOnce(sqlite, 'starter-games-glyphkin-v1', ['glyphkin']);
}

export const DEFAULT_MAIL_CONTACTS: MailContact[] = [
  {
    id: 'grandma',
    displayName: 'Grandma',
    emailAddress: 'grandma@family.example',
    avatarUrl: '/assets/avatar-grandma.jpg',
    alwaysReviewInbound: false,
    alwaysReviewOutbound: false,
    maxOutboundPerHour: 3,
  },
  {
    id: 'dad',
    displayName: 'Dad',
    emailAddress: 'dad@family.example',
    avatarUrl: '/assets/avatar-dad.jpg',
    alwaysReviewInbound: false,
    alwaysReviewOutbound: false,
    maxOutboundPerHour: 3,
  },
  {
    id: 'mom',
    displayName: 'Mom',
    emailAddress: 'mom@family.example',
    avatarUrl: '/assets/avatar-mom.jpg',
    alwaysReviewInbound: false,
    alwaysReviewOutbound: false,
    maxOutboundPerHour: 3,
  },
];

export const WELCOME_QUEST_POSTCARD = {
  id: 'welcome-grandma-quest-1',
  direction: 'inbound' as const,
  status: 'delivered',
  contactId: 'grandma',
  rawSenderAddress: 'grandma@family.example',
  subjectPlain: 'Welcome to Clubhouse Mail! Quest Inside',
  bodySanitizedPlain:
    'Hello my favorite explorer! I baked warm cinnamon cookies and sent you a special magic coin quest. Tap the shiny gold Claim button below, then write me a postcard about your favorite adventure!',
  attachmentsJson: '[]',
  rewardCoins: 10,
  rewardClaimed: false,
  quarantineReason: null,
  readByKid: false,
};

export const DEFAULT_SYSTEM_POLICIES: SystemPolicies = {
  bedtimeStart: '20:00',
  bedtimeEnd: '07:00',
  maxVolumePercent: 75,
  dailyScreenLimitMinutes: 90,
  freeExploreMode: false,
  bedtimeOverrideUntilMs: 0,
  dictationHotkey: 'right_cmd',
  dictationMode: 'both',
  macKeyboardMode: true,
};
