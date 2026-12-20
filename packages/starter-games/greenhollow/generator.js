/**
 * Greenhollow Valley — Pure Procedural Daily Quest Beacon Generator across ALL 12 Games (v0.5)
 * Zero DOM / browser globals: directly importable by Node.js tests and browser UI.
 */

import { createRng } from '../_sdk/procedural-director.js';

export const ALL_12_GAMES = [
  {
    id: 'lunchbox',
    slug: 'lunchbox-lab',
    label: 'Lunchbox Lab',
    subject: 'Math',
    emoji: '🐶',
    economyTier: 'learn',
    x: 92,
    y: 92,
    landmarkImg: null,
    missions: {
      core: ['Serve 3 sunny snack stacks', 'Count Frankie’s lunch order', 'Build 3 balanced cafeteria plates'],
      medium: ['Crack 3 missing-addend orders', 'Balance two wobbly sandwich stacks', 'Stack 3 triple-decker combos'],
      hard: ['Solve 3 regrouping mental orders', 'Master inequality platter orders', 'Complete a VIP 2-digit lunch rush'],
    },
  },
  {
    id: 'spell',
    slug: 'spell-o-matic',
    label: 'Spell-O-Matic',
    subject: 'Reading',
    emoji: '🦉',
    economyTier: 'learn',
    x: 256,
    y: 92,
    landmarkImg: null,
    missions: {
      core: ['Invent 5 short-vowel CVC words', 'Keep Hoot’s gears spinning clean', 'Build 5 snappy 3-letter words'],
      medium: ['Transform 5 Magic-E pairs', 'Snap in digraphs & blends', 'Run 5 silent-E blueprints'],
      hard: ['Master vowel teams & R-vowels', 'Craft 5 compound & affix words', 'Complete a Grand Contraption batch'],
    },
  },
  {
    id: 'clockwork',
    slug: 'clockwork-bug-bot',
    label: 'Bug Bot Clock',
    subject: 'Logic & Math',
    emoji: '🪲',
    economyTier: 'learn',
    x: 420,
    y: 92,
    landmarkImg: null,
    missions: {
      core: ['Set the half-hour bell & march', 'Guide Sir Clanks past mud puddles', 'Capture 2 Golden Acorns'],
      medium: ['Set 5-minute clocks & unlock 🔑🚪', 'Cross a rotating clockwork bridge', 'Navigate 2 six-by-six mazes'],
      hard: ['Solve elapsed-time tower puzzles', 'Program compact REPEAT N loops', 'Conquer 2 seven-by-seven quests'],
    },
  },
  {
    id: 'galley',
    slug: 'supply-galley',
    label: "Quartermaster's Galley",
    subject: 'Math',
    emoji: '⚖️',
    economyTier: 'learn',
    x: 584,
    y: 92,
    landmarkImg: null,
    missions: {
      core: ['Portion halves & quarters cleanly', 'Count shiny coins for supplies', 'Balance 3 galley cargo crates'],
      medium: ['Make exact change at the counter', 'Compare fraction strips on deck', 'Fill 3 quartermaster manifests'],
      hard: ['Combine multi-coin change orders', 'Solve equivalent fraction trades', 'Clear an ocean voyage inventory'],
    },
  },
  {
    id: 'dispatch',
    slug: 'dispatch-desk',
    label: 'Dispatch Tower',
    subject: 'Reading & Maps',
    emoji: '📡',
    economyTier: 'learn',
    x: 748,
    y: 92,
    landmarkImg: 'landmark-tower.png',
    missions: {
      core: ['Decode 3 valley clue telegrams', 'Plot a crisp coordinate trail', 'Sort starter grammar dispatches'],
      medium: ['Route multi-stop valley signals', 'Spot punctuation clues in reports', 'Solve 3 mystery map briefings'],
      hard: ['Decode complex signal chains', 'Audit full grammar & map grids', 'Clear a stormy night dispatch shift'],
    },
  },
  {
    id: 'mill',
    slug: 'greenhollow',
    action: 'mill',
    label: 'Millstone Math',
    subject: 'Math (Valley)',
    emoji: '🌾',
    economyTier: 'learn',
    x: 92,
    y: 282,
    landmarkImg: 'landmark-mill.png',
    missions: {
      core: ['Scoop 8 Grain Sacks at the Mill', 'Make 10 with the ten-frame', 'Finish a full Millstone round'],
      medium: ['Solve 8 snappy Millstone sums', 'Clear a streak at Millstone Math', 'Fill the grain hopper to 100%'],
      hard: ['Zero-mistake Millstone sprint', 'Double-check 8 fast grain bags', 'Earn 3 stars at Millstone Math'],
    },
  },
  {
    id: 'foundry',
    slug: 'prompt-foundry',
    label: 'Prompt Foundry',
    subject: 'Writing & Logic',
    emoji: '🛠️',
    economyTier: 'learn',
    x: 256,
    y: 282,
    landmarkImg: 'landmark-cottage.png',
    missions: {
      core: ['Pack a clear 5-slot prompt tray', 'Build 3 friendly helper blueprints', 'Add safety guardrails to a brief'],
      medium: ['Upgrade vague prompts with details', 'Order steps cleanly in the foundry', 'Mint 3 crisp blueprint cards'],
      hard: ['Debug tricky edge-case prompts', 'Lock down full guardrail checks', 'Ship 3 pro foundry specifications'],
    },
  },
  {
    id: 'torque',
    slug: 'torque-contraptions',
    label: 'Torque Creek Lab',
    subject: 'Science & Logic',
    emoji: '⚙️',
    economyTier: 'learn',
    x: 420,
    y: 282,
    landmarkImg: 'landmark-lab.png',
    missions: {
      core: ['Balance levers & simple gears', 'Light up a friendly creek circuit', 'Open 3 mystery airlock gates'],
      medium: ['Tune pulleys & gear ratios', 'Wire parallel circuit switches', 'Solve 3 workshop logic locks'],
      hard: ['Chain multi-stage torque rigs', 'Debug dual-gate logic airlocks', 'Complete a master creek trial'],
    },
  },
  {
    id: 'loom',
    slug: 'token-loom',
    label: 'Next-Word Loom',
    subject: 'Reading & AI Logic',
    emoji: '🧵',
    economyTier: 'learn',
    x: 584,
    y: 282,
    landmarkImg: 'landmark-nook.png',
    missions: {
      core: ['Weave the best next story word', 'Explore high-probability tokens', 'Spin 3 smooth loom sentences'],
      medium: ['Balance the Surprise Slider cleanly', 'Compare top-3 next-word odds', 'Complete 3 pattern-weaving runs'],
      hard: ['Predict context-rich multi-clause tokens', 'Calibrate temperature for fact vs fiction', 'Master 3 advanced loom weaves'],
    },
  },
  {
    id: 'bureau',
    slug: 'verification-bureau',
    label: 'Verification Bureau',
    subject: 'Science & Safety',
    emoji: '🔎',
    economyTier: 'learn',
    x: 748,
    y: 282,
    landmarkImg: null,
    missions: {
      core: ['Spot a silly AI hallucination', 'Activate the Privacy Shield cleanly', 'Inspect 3 Edison lab clues'],
      medium: ['Catch dataset bias in Edison’s lab', 'Fact-check 3 tricky field claims', 'Shield private family info fast'],
      hard: ['Audit multi-source evidence dossiers', 'Flag subtle bias & fake citations', 'Clear an Inspector General case'],
    },
  },
  {
    id: 'barn',
    slug: 'keyboard-meadow',
    label: 'Keyboard Barn',
    subject: 'Typing & Shortcut Dojo',
    emoji: '⌨️',
    economyTier: 'learn',
    x: 256,
    y: 468,
    landmarkImg: 'landmark-barn.png',
    missions: {
      core: ['Bloom a full Key Garden row', 'Load 5 short words on Word Wagon', 'Try 3 Shortcut Key Dojo chords'],
      medium: ['Type 4 adaptive meadow phrases', 'Practice your Focus Keys in Garden', 'Earn 6 belts in Shortcut Key Dojo'],
      hard: ['Type full punctuated sentences', 'Master all 9 Shortcut Key Dojo chords', 'Zero-error Word Wagon express'],
    },
  },
  {
    id: 'pie',
    slug: 'pie-patrol',
    label: 'Pie Patrol Pavilion',
    subject: 'Play Arcade',
    emoji: '🥧',
    economyTier: 'play',
    x: 584,
    y: 468,
    landmarkImg: null,
    missions: {
      core: ['Bounce 5 custard pies to the basket', 'Clear 2 breezy custard waves', 'Set a fresh scoreboard entry'],
      medium: ['Ride the crosswind & snag 2× pies', 'Survive 3 gusty juggler waves', 'Land a 4× bounce combo streak'],
      hard: ['Dodge decoy anvils & split pies', 'Conquer 3 turbo custard waves', 'Climb to #1 on your leaderboard'],
    },
  },
];

// Additional built-in Greenhollow Valley landmarks (part of `greenhollow` hub)
export const EXTRA_VALLEY_LANDMARKS = [
  {
    id: 'verse',
    slug: 'greenhollow',
    action: 'verse',
    label: 'Lantern Hill',
    subject: 'Bible & Memory',
    emoji: '🏮',
    economyTier: 'learn',
    x: 92,
    y: 468,
    landmarkImg: 'landmark-verse.png',
  },
  {
    id: 'tree',
    slug: 'greenhollow',
    action: 'tree',
    label: 'Sound Treehouse',
    subject: 'Reading (Valley)',
    emoji: '🌳',
    economyTier: 'learn',
    x: 420,
    y: 468,
    landmarkImg: 'landmark-tree.png',
  },
  {
    id: 'wagon',
    slug: 'greenhollow',
    action: 'wagon',
    label: 'Sticker Wagon',
    subject: 'Rewards',
    emoji: '🌟',
    economyTier: 'learn',
    x: 748,
    y: 468,
    landmarkImg: 'landmark-wagon.png',
  },
];

export const ALL_VALLEY_PLACES = [...ALL_12_GAMES, ...EXTRA_VALLEY_LANDMARKS];

const QUEST_THEMES = [
  { id: 'lantern-harvest', title: 'Lantern Harvest Trail', weather: 'Crisp Golden Breeze' },
  { id: 'compass-ridge', title: 'Compass Ridge Rally', weather: 'Clear Mountain Skies' },
  { id: 'clockwork-creek', title: 'Clockwork Creek Expedition', weather: 'Sparkling Dew Morning' },
  { id: 'starlight-foundry', title: 'Starlight Foundry Quest', weather: 'Bright Twilight Glow' },
  { id: 'meadow-festival', title: 'Meadow Banner Festival', weather: 'Warm Sunny Gusts' },
  { id: 'acorn-express', title: 'Golden Acorn Express', weather: 'Bluebird Afternoon' },
  { id: 'canyon-signal', title: 'Signal Ridge Dispatch', weather: 'Fresh Pine Air' },
  { id: 'timber-circuit', title: 'Timber Circuit Jamboree', weather: 'Partly Cloudy Cheer' },
];

const VALID_12_SLUGS = new Set(ALL_12_GAMES.map((g) => g.slug));

function resolveRng(rng, roundNumber) {
  if (rng && typeof rng.int === 'function' && typeof rng.pick === 'function') return rng;
  return createRng(`greenhollow-fallback:${roundNumber ?? 1}:${Date.now()}`);
}

export function generateRound(opts = {}) {
  const tier = opts.tier === 'medium' || opts.tier === 'hard' ? opts.tier : 'core';
  const mastery = Number.isFinite(opts.mastery) ? Math.max(0, Math.min(1, opts.mastery)) : 0.25;
  const rng = resolveRng(opts.rng, opts.roundNumber);

  const theme = rng.pick(QUEST_THEMES);
  const beaconCount = tier === 'core' ? 3 : tier === 'medium' ? 4 : 5;

  // Prefer learn games for core quests while still drawing from ALL 12 games across sessions
  const shuffled = rng.shuffle(ALL_12_GAMES);
  const picked = shuffled.slice(0, beaconCount);

  const baseReward = tier === 'core' ? 10 : tier === 'medium' ? 15 : 20;
  const beacons = picked.map((station, idx) => {
    const missionPool = station.missions[tier] || station.missions.core;
    const mIdx = rng.int(0, missionPool.length - 1);
    return {
      stationId: station.id,
      slug: station.slug,
      action: station.action || 'launch',
      label: station.label,
      subject: station.subject,
      emoji: station.emoji,
      missionCode: `m${mIdx}`,
      missionGoal: missionPool[mIdx],
      recommendedTier: tier,
      coinReward: baseReward + (idx === beaconCount - 1 ? 5 : 0),
    };
  });

  const bonusMultiplier = mastery >= 0.7 ? 2 : 1;
  const sigBeacons = beacons.map((b) => `${b.slug}.${b.missionCode}`).join('|');
  const signature = `${tier}:${theme.id}:${sigBeacons}`;

  return {
    tier,
    signature,
    questTheme: theme.title,
    weather: theme.weather,
    beacons,
    bonusMultiplier,
    totalStationCount: ALL_12_GAMES.length,
  };
}

export function verifyRound(round) {
  if (!round || typeof round !== 'object') return false;
  if (typeof round.signature !== 'string' || round.signature.length < 10) return false;
  if (typeof round.questTheme !== 'string' || !round.questTheme) return false;
  if (round.totalStationCount !== 12 || VALID_12_SLUGS.size !== 12) return false;
  if (!Array.isArray(round.beacons)) return false;

  const expectedLen = round.tier === 'core' ? 3 : round.tier === 'medium' ? 4 : round.tier === 'hard' ? 5 : -1;
  if (round.beacons.length !== expectedLen) return false;

  const seenSlugs = new Set();
  for (const b of round.beacons) {
    if (!b || !VALID_12_SLUGS.has(b.slug)) return false;
    if (seenSlugs.has(b.slug)) return false;
    seenSlugs.add(b.slug);
    if (typeof b.missionGoal !== 'string' || b.missionGoal.length < 6) return false;
    if (!Number.isInteger(b.coinReward) || b.coinReward < 5) return false;
  }

  return true;
}
