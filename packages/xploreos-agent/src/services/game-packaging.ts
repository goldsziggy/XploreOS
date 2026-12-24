import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type {
  AppManifest,
  GameControlMapping,
  GameManualPage,
  GameMediaType,
  GamePackageSpec,
  GameProgressSummary,
  GameSaveSlot,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';

const PROFILE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const SLUG_RE = /^[a-z0-9-]{1,80}$/;
const SLOT_ID_RE = /^[a-zA-Z0-9_-]{1,48}$/;

export interface PackageSynthesisHints {
  platform?: string;
  mediaType?: GameMediaType;
  frontCoverUrl?: string;
  releaseYear?: number;
  genre?: string;
  platformLabel?: string;
  tagline?: string;
  backScreenshots?: string[];
  featureBullets?: string[];
  accentColor?: string;
  boxCode?: string;
  controlsMap?: GameControlMapping[];
  manualPages?: GameManualPage[];
  cachedOffline?: boolean;
}

export const CONSOLE_META: Record<
  GameMediaType,
  {
    platformLabel: string;
    defaultYear: number;
    defaultGenre: string;
    accentColor: string;
    codePrefix: string;
    controls: GameControlMapping[];
  }
> = {
  'snes-cart': {
    platformLabel: 'Super 16-Bit Cart',
    defaultYear: 1994,
    defaultGenre: '16-Bit Arcade & Adventure',
    accentColor: '#7C3AED',
    codePrefix: 'SNS',
    controls: [
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Move character / aim' },
      { keys: 'Z / X', gamepad: 'B / A', action: 'Jump & Primary Action' },
      { keys: 'A / S', gamepad: 'Y / X', action: 'Dash / Special Tool' },
      { keys: 'Return', gamepad: 'Start', action: 'Pause & Status Menu' },
    ],
  },
  'nes-cart': {
    platformLabel: '8-Bit Classic Cart',
    defaultYear: 1989,
    defaultGenre: '8-Bit Classic',
    accentColor: '#DC2626',
    codePrefix: 'NES',
    controls: [
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Move & climb' },
      { keys: 'Z', gamepad: 'B', action: 'Run / Action' },
      { keys: 'X', gamepad: 'A', action: 'Jump / Confirm' },
      { keys: 'Return', gamepad: 'Start', action: 'Start / Pause' },
    ],
  },
  'gba-cart': {
    platformLabel: 'Pocket Advance Cart',
    defaultYear: 2003,
    defaultGenre: 'Handheld Quest',
    accentColor: '#4F46E5',
    codePrefix: 'AGB',
    controls: [
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Move & browse menus' },
      { keys: 'Z / X', gamepad: 'B / A', action: 'Cancel / Confirm & Jump' },
      { keys: 'A / S', gamepad: 'L / R', action: 'Shoulder Ability / Page Flip' },
      { keys: 'Return', gamepad: 'Start', action: 'Menu & Save' },
    ],
  },
  'n64-cart': {
    platformLabel: '64-Bit 3D Cart',
    defaultYear: 1998,
    defaultGenre: '3D Adventure',
    accentColor: '#0284C7',
    codePrefix: 'NUS',
    controls: [
      { keys: 'Arrow Keys', gamepad: 'Control Stick', action: '3D Movement' },
      { keys: 'Z / X', gamepad: 'B / A', action: 'Action / Jump' },
      { keys: 'A / S', gamepad: 'Z-Trig / R', action: 'Crouch / Camera Center' },
      { keys: 'Return', gamepad: 'Start', action: 'Pause & Map' },
    ],
  },
  'genesis-cart': {
    platformLabel: 'Mega 16-Bit Cart',
    defaultYear: 1993,
    defaultGenre: '16-Bit Action',
    accentColor: '#1D4ED8',
    codePrefix: 'MK',
    controls: [
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Run & steer' },
      { keys: 'Z / X / A', gamepad: 'A / B / C', action: 'Spin, Jump & Action' },
      { keys: 'Return', gamepad: 'Start', action: 'Pause Game' },
      { keys: 'Space', gamepad: 'Mode', action: 'Quick Restart / Boost' },
    ],
  },
  'cd-jewel': {
    platformLabel: '90s Interactive CD-ROM',
    defaultYear: 1997,
    defaultGenre: 'Classic Discovery CD-ROM',
    accentColor: '#0EA5E9',
    codePrefix: 'XCD',
    controls: [
      { keys: 'Trackpad / Click', gamepad: 'Pointer / A', action: 'Explore scenes & click objects' },
      { keys: 'Space / Return', gamepad: 'Start / A', action: 'Confirm or skip cutscene' },
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Navigate menus & mini-games' },
      { keys: 'F12', gamepad: 'Home', action: 'Return to XploreOS Desk' },
    ],
  },
  'xplore-module': {
    platformLabel: 'XploreOS Lab Module',
    defaultYear: 2026,
    defaultGenre: 'Interactive Learning Lab',
    accentColor: '#10B981',
    codePrefix: 'XPL',
    controls: [
      { keys: 'Trackpad / Click', gamepad: 'D-Pad + A', action: 'Select cards, tiles & switches' },
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Move focus or navigate grid' },
      { keys: 'Return / Space', gamepad: 'A / Start', action: 'Submit answer or run test' },
      { keys: 'Right Cmd', gamepad: 'Mic Hold', action: 'Speak answers or notes aloud' },
    ],
  },
};

export const BUILTIN_GAME_PACKAGES: Record<string, GamePackageSpec> = {
  'lunchbox-lab': {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-lunchbox-lab.jpg',
    backScreenshots: ['/assets/card-lunchbox-lab.jpg', '/assets/card-supply-galley.svg'],
    releaseYear: 2026,
    genre: 'Cafeteria Math & Mental Arithmetic',
    platformLabel: 'XploreOS Learn Module',
    cachedOffline: true,
    tagline: 'Balance towering silly sandwich orders before the lunch bell rings!',
    featureBullets: [
      'Procedural lunch trays across Core, Medium & Extended Hard tiers',
      'Missing addends, balanced stacks & 2-digit regrouping to 100',
      'Wobbly physics trays with adaptive difficulty and +15 Coin rewards',
    ],
    accentColor: '#F59E0B',
    boxCode: 'XPL-MTH-01',
    controlsMap: [
      { keys: 'Click / 1-9', gamepad: 'D-Pad + A', action: 'Pick ingredients & build total' },
      { keys: 'Return', gamepad: 'Start', action: 'Serve lunchbox order' },
      { keys: 'Space', gamepad: 'Y', action: 'Hear Frankie read the order aloud' },
      { keys: 'Backspace', gamepad: 'B', action: 'Remove last stacked ingredient' },
    ],
    manualPages: [
      {
        title: 'Welcome to the Lunchbox Lab',
        subtitle: 'Page 1 · Story Briefing',
        body: 'Chef Frankie runs the liveliest school cafeteria in Greenhollow! Every tray arrives with a brand-new math order—sometimes counting scoops, sometimes finding a missing ingredient, and sometimes balancing two towering sandwiches.',
        bullets: [
          'Every round is freshly generated so no two shifts repeat.',
          'Earn +15 Coins as you complete cafeteria streaks!',
        ],
        callout: 'Tip: Listen to Frankie read the order ticket if you want a spoken clue.',
      },
      {
        title: 'Cafeteria Controls',
        subtitle: 'Page 2 · Controls & Shortcuts',
        body: 'Click ingredients with the trackpad or type numbers directly on your keyboard. Press Return to slide the finished tray down the counter.',
        bullets: [
          'Numbers 0-9 enter target values quickly.',
          'Backspace pops the top item off your lunch stack.',
          'Use Core, Medium, or Extended Hard pills at the top anytime.',
        ],
      },
      {
        title: 'Beginner Chef Tips',
        subtitle: 'Page 3 · Strategy Notes',
        body: 'Break tricky sums into friendly tens! For example, 8 + 7 becomes 8 + 2 = 10, plus 5 more equals 15. Watch the stack tilt gauge to see whether your right tray needs more or less weight.',
        bullets: [
          'Count by 10s first on 2-digit Extended Hard trays.',
          'Missing addend? Count up from the smaller number to the goal.',
        ],
      },
      {
        title: 'Mastery Goals',
        subtitle: 'Page 4 · Earning Stars',
        body: 'Answer on the first try to build a golden streak! As your accuracy rises, Frankie smoothly tunes the numbers inside your chosen tier to keep you in the flow.',
        bullets: [
          'Core: Visual sums & subtraction up to 20.',
          'Medium: Missing addends & 3-part tray balancing.',
          'Extended Hard: 2-digit regrouping & inequality challenges.',
        ],
      },
    ],
  },
  'spell-o-matic': {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-spell-o-matic.jpg',
    backScreenshots: ['/assets/card-spell-o-matic.jpg', '/assets/card-dispatch-desk.svg'],
    releaseYear: 2026,
    genre: 'Phonics & Word Morphology',
    platformLabel: 'XploreOS Learn Module',
    cachedOffline: true,
    tagline: 'Load vowel gears and letter tiles into Professor Hoot’s contraption!',
    featureBullets: [
      '320+ categorized word families with procedural phonics distractors',
      'CVC words, blends, silent-E transformations & vowel teams',
      'Slapstick contraption misfires + clear Read-Aloud audio prompts',
    ],
    accentColor: '#8B5CF6',
    boxCode: 'XPL-RDG-02',
    controlsMap: [
      { keys: 'Click / A-Z', gamepad: 'D-Pad + A', action: 'Snap letter or blend tile into slot' },
      { keys: 'Space', gamepad: 'Y', action: 'Hear Professor Hoot pronounce the word' },
      { keys: 'Return', gamepad: 'Start', action: 'Pull lever & test spelling' },
      { keys: 'Backspace', gamepad: 'B', action: 'Pop last tile out of gear slot' },
    ],
    manualPages: [
      {
        title: 'Professor Hoot’s Word Machine',
        subtitle: 'Page 1 · Story Briefing',
        body: 'Professor Hoot built a brass Spell-O-Matic that turns spelled words into real lab inventions! Load the exact letter tiles or vowel team into the glowing gear tray, then pull the lever to watch it whirr to life.',
        bullets: [
          'Wrong tiles trigger a comical puff of bubbles and feathers!',
          'Over 320 phonics words keep every visit fresh.',
        ],
      },
      {
        title: 'Workshop Controls',
        subtitle: 'Page 2 · Controls & Audio',
        body: 'Tap any letter tile or simply type the missing sound on your keyboard. Tap the Speaker button or press Space to hear the word slowly again.',
        bullets: [
          'Type A-Z to snap matching tiles directly into place.',
          'Switch between Core, Medium & Extended Hard modes anytime.',
        ],
      },
      {
        title: 'Phonics Field Tips',
        subtitle: 'Page 3 · Sounding It Out',
        body: 'Say the word slowly out loud and stretch the middle vowel! Remember Silent-E: adding an "e" at the end of "cap" makes the vowel say its name—"cape".',
        bullets: [
          'Digraphs (sh, ch, th, wh) team up to make one smooth sound.',
          'R-controlled vowels (ar, er, ir, or, ur) change how the vowel sounds.',
        ],
      },
      {
        title: 'Mastery Goals',
        subtitle: 'Page 4 · Reading Tiers',
        body: 'Climb from crisp short-vowel CVC words all the way to two-syllable compound words and prefixes.',
        bullets: [
          'Core: CVC & short medial vowels.',
          'Medium: Digraphs, blends & Silent-E magic.',
          'Extended Hard: Vowel teams, R-controlled & compound words.',
        ],
      },
    ],
  },
  'clockwork-bug-bot': {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-bug-bot-clock.jpg',
    backScreenshots: ['/assets/card-bug-bot-clock.jpg', '/assets/card-torque-contraptions.svg'],
    releaseYear: 2026,
    genre: 'Clock Reading & Path Coding',
    platformLabel: 'XploreOS Logic Module',
    cachedOffline: true,
    tagline: 'Set brass gears to the exact time and program Sir Clanks-a-Lot across the board!',
    featureBullets: [
      'BFS solver-verified procedural obstacle grids every single round',
      'Analog/digital clock setting + elapsed-time word challenges',
      'REPEAT loop blocks, puddles, keys & rotating bridges',
    ],
    accentColor: '#14B8A6',
    boxCode: 'XPL-LOG-03',
    controlsMap: [
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Queue directional step blocks' },
      { keys: 'Space / Return', gamepad: 'Start / A', action: 'Run Sir Clanks-a-Lot program' },
      { keys: 'Backspace', gamepad: 'B', action: 'Remove last command block' },
      { keys: 'R', gamepad: 'X', action: 'Reset bug-bot to starting tile' },
    ],
    manualPages: [
      {
        title: 'Sir Clanks-a-Lot’s Quest',
        subtitle: 'Page 1 · Story Briefing',
        body: 'Sir Clanks-a-Lot is a polite brass beetle who only moves when his pocket watch is set correctly and his step cards are lined up in order. Help him dodge mud puddles and collect sparkling keys!',
        bullets: [
          'Every map is mathematically verified solvable before it appears.',
          'Combine time-telling and step-by-step robotics logic.',
        ],
      },
      {
        title: 'Clock & Program Controls',
        subtitle: 'Page 2 · Controls',
        body: 'Drag or click the minute and hour hands to match the target clock, then tap Arrow blocks (or use Arrow Keys) to queue your route and press Space to run!',
        bullets: [
          'Watch each command block highlight as Sir Clanks executes it.',
          'In Extended Hard, use REPEAT N loops for tidy code.',
        ],
      },
      {
        title: 'Clockwork Tips',
        subtitle: 'Page 3 · Reading Clocks',
        body: 'The short hand points to the hour; the long hand counts minutes by 5s around the dial (3 = :15, 6 = :30, 9 = :45). Trace your bot’s path one tile at a time before pressing Run.',
        bullets: [
          'Count hops from 12 by fives to set 5-minute intervals fast.',
          'Grab brass keys before approaching locked garden gates.',
        ],
      },
      {
        title: 'Mastery Goals',
        subtitle: 'Page 4 · Difficulty Tiers',
        body: 'Advance from simple 4-step paths to 7x7 puzzle boards with elapsed-time riddles.',
        bullets: [
          'Core: Hour & half-hour clocks + 4-step routes.',
          'Medium: 5-minute clocks + keys & mud obstacles.',
          'Extended Hard: Elapsed time math + REPEAT loop programming.',
        ],
      },
    ],
  },
  'pie-patrol': {
    mediaType: 'snes-cart',
    frontCoverUrl: '/assets/card-pie-patrol.jpg',
    backScreenshots: ['/assets/card-pie-patrol.jpg', '/assets/card-lunchbox-lab.jpg'],
    releaseYear: 1995,
    genre: '60fps Slapstick Arcade',
    platformLabel: 'Super 16-Bit Arcade Cart',
    cachedOffline: true,
    tagline: 'Bounce runaway custard pies across the carnival tent at locked 60fps!',
    featureBullets: [
      'Procedural Wave & Modifier Director—never the same pattern twice',
      'Multi-arc jugglers, wind gusts, golden multiplier pies & decoy anvils',
      '60fps physics bounce combos & per-child personal high-score board',
    ],
    accentColor: '#F97316',
    boxCode: 'SNS-PIE-95',
    controlsMap: [
      { keys: 'Left / Right Arrows', gamepad: 'D-Pad / Stick', action: 'Slide trampoline cart fast' },
      { keys: 'Space / Z', gamepad: 'B / A', action: 'Super Bounce spring boost' },
      { keys: 'A / D', gamepad: 'L / R', action: 'Alternate horizontal steering' },
      { keys: 'P / Return', gamepad: 'Start', action: 'Pause Carnival Wave' },
    ],
    manualPages: [
      {
        title: 'Carnival Custard Emergency!',
        subtitle: 'Page 1 · Arcade Briefing',
        body: 'The Greenhollow Baker’s Pie Cannon is stuck on Turbo! Slide your bouncy trampoline cart across the big top to rebound every flying custard pie safely into the giant frosting bucket.',
        bullets: [
          'Unlock with 20 earned Learn Coins (or open freely in Free Explore).',
          'Chain consecutive catches for Golden Pie combo multipliers!',
        ],
        callout: 'Watch out for heavy iron anvils in Extended Hard—let them drop safely past!',
      },
      {
        title: 'Arcade Cart Controls',
        subtitle: 'Page 2 · Speed & Precision',
        body: 'Use Left/Right Arrow keys, A/D, or glide smoothly with the trackpad. Hit Space right on impact for a snappy Super Bounce!',
        bullets: [
          'Arrow Keys or Trackpad move the trampoline cart smoothly at 60fps.',
          'Space / Z triggers a timed spring boost.',
        ],
      },
      {
        title: 'High-Score Tricks',
        subtitle: 'Page 3 · Pro Juggling',
        body: 'Watch the shadow beneath each falling pie and glance at the wind banner at the top of the tent—wind gusts curve arcs right before landing!',
        bullets: [
          'Catching on the center pad sends pies straight into the scoring basket.',
          'Golden Star Pies restore a missed heart and double your streak.',
        ],
      },
      {
        title: 'Wave Modes',
        subtitle: 'Page 4 · Arcade Tiers',
        body: 'Switch between breezy Core practice waves and high-speed Extended Hard juggler storms.',
        bullets: [
          'Core: Gentle single-arc custard drops.',
          'Medium: Multi-arc waves, wind gusts & golden multipliers.',
          'Extended Hard: Split trajectories, decoy anvils & endless leaderboard.',
        ],
      },
    ],
  },
  'keyboard-meadow': {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-keyboard-meadow.svg',
    backScreenshots: ['/assets/card-keyboard-meadow.svg', '/assets/card-greenhollow.svg'],
    releaseYear: 2026,
    genre: 'Adaptive Touch-Typing & Shortcut Dojo',
    platformLabel: 'XploreOS Skills Module',
    cachedOffline: true,
    tagline: 'Grow a sunlit meadow of home-row fluency and real keyboard shortcut mastery!',
    featureBullets: [
      'Dynamically adapts words to strengthen your weakest individual keys',
      'Interactive Shortcut Key Dojo: Cmd+Arrows, Option+Arrows, Cmd+Backspace',
      'Calm, accuracy-first pacing with zero stressful countdown timers',
    ],
    accentColor: '#22C55E',
    boxCode: 'XPL-TYP-05',
    controlsMap: [
      { keys: 'Home Row (ASDF JKL;)', gamepad: 'Keyboard Focus', action: 'Rest index fingers on F & J bumps' },
      { keys: 'Cmd + Left / Right', gamepad: 'Shortcut Dojo', action: 'Jump caret to start / end of line' },
      { keys: 'Option + Left / Right', gamepad: 'Shortcut Dojo', action: 'Hop word-by-word across sentences' },
      { keys: 'Cmd + Backspace', gamepad: 'Shortcut Dojo', action: 'Clear text to start of line' },
    ],
    manualPages: [
      {
        title: 'Welcome to Keyboard Meadow',
        subtitle: 'Page 1 · Finger Placement',
        body: 'Feel the two tiny raised ridges on the F and J keys of your keyboard! Rest your pointer fingers there so every letter in the meadow is just one short hop away.',
        bullets: [
          'Accuracy grows speed naturally—never rush!',
          'The meadow remembers which letters you want extra practice on.',
        ],
      },
      {
        title: 'Shortcut Key Dojo Commands',
        subtitle: 'Page 2 · Real Desktop Skills',
        body: 'Fast builders fly across documents without lifting their hands from the keyboard. Practice real Command editing chords inside the Dojo tab!',
        bullets: [
          'Cmd + Left / Right jumps to the start or end of a line.',
          'Option + Left / Right skips one whole word at a time.',
          'Cmd + C, Cmd + V, Cmd + Z and Cmd + S work across XploreOS.',
        ],
      },
      {
        title: 'Rhythm & Posture Tips',
        subtitle: 'Page 3 · Cozy Typing',
        body: 'Keep your wrists relaxed and tap keys lightly like rain on leaves. Look at the screen keyboard guide instead of looking down at your fingers.',
        bullets: [
          'Use either thumb for the Spacebar.',
          'Stretch your fingers after each completed word wagon.',
        ],
      },
      {
        title: 'Meadow Milestones',
        subtitle: 'Page 4 · Tiers & Stickers',
        body: 'Unlock meadow stickers as you progress from Key Garden letters to Word Wagon stories and full Shortcut Key Dojo mastery.',
        bullets: [
          'Core: Home-row letters & short CVC words.',
          'Medium: Full alphabet word wagons & punctuation.',
          'Extended Hard: Full sentences & Shortcut Key Dojo speed drills.',
        ],
      },
    ],
  },
  greenhollow: {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-greenhollow.svg',
    backScreenshots: ['/assets/card-greenhollow.svg', '/assets/card-keyboard-meadow.svg'],
    releaseYear: 2026,
    genre: 'Open Valley Curriculum Hub',
    platformLabel: 'XploreOS World Module',
    cachedOffline: true,
    tagline: 'Stroll with Tumble, Wren & friends to visit all 12 learning lodges!',
    featureBullets: [
      'Walkable illustrated valley connecting every XploreOS learning station',
      'Live daily quest beacons light up unfinished Today tasks',
      'Choose your companion guide & switch visual themes seamlessly',
    ],
    accentColor: '#10B981',
    boxCode: 'XPL-WLD-06',
    controlsMap: [
      { keys: 'Arrow Keys / WASD', gamepad: 'D-Pad / Stick', action: 'Walk your guide across the valley' },
      { keys: 'Return / Space', gamepad: 'A', action: 'Enter nearby lodge or quest beacon' },
      { keys: 'Click Destination', gamepad: 'Pointer', action: 'Walk straight to any building' },
      { keys: 'M', gamepad: 'Y', action: 'Open Valley Quest Map overview' },
    ],
    manualPages: [
      {
        title: 'Exploring Greenhollow Valley',
        subtitle: 'Page 1 · World Guide',
        body: 'Greenhollow is your peaceful hilltop village where every cottage, workshop, and lab leads straight into a hands-on adventure. Glowing beacons mark today’s quests!',
        bullets: [
          'Meet Tumble, Wren, Juniper, Bramble & Pebble along the trails.',
          'Every lodge launches freshly generated rounds.',
        ],
      },
      {
        title: 'Trail Controls',
        subtitle: 'Page 2 · Walking & Entering',
        body: 'Guide your companion using the Arrow keys or by clicking directly on any path or lodge roof. Press Return when standing by a glowing doorway.',
        bullets: [
          'Arrow Keys or WASD steer smoothly along garden paths.',
          'Tap any lodge sign to jump right into its mini-lab.',
        ],
      },
      {
        title: 'Quest Beacon Tips',
        subtitle: 'Page 3 · Daily Checklist',
        body: 'Green beacons mean a Today task is ready to earn bonus coins! Check the sky lanterns to see how many lodges you have visited today.',
        bullets: [
          'Finishing a quest inside any lodge awards coins automatically.',
          'Visit the Meadow Pavilion to review stickers and verses.',
        ],
      },
    ],
  },
  'supply-galley': {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-supply-galley.svg',
    backScreenshots: ['/assets/card-supply-galley.svg', '/assets/card-lunchbox-lab.jpg'],
    releaseYear: 2026,
    genre: 'Fractions, Coins & Making Change',
    platformLabel: 'XploreOS Grade 1-2 Module',
    cachedOffline: true,
    tagline: 'Pack snap-fit fractional crates and count exact change at the supply counter!',
    featureBullets: [
      'Tactile fractional trays (1/2, 1/3, 1/4, 1/6, 1/8) + US coin register',
      'Equivalent fraction swaps & multi-item receipts up to $1.00',
      'Solver-verified Jammed Coin Chute puzzles in Extended Hard',
    ],
    accentColor: '#0EA5E9',
    boxCode: 'XPL-G2M-07',
    controlsMap: [
      { keys: 'Click Tiles / Coins', gamepad: 'D-Pad + A', action: 'Load fraction slices & coins' },
      { keys: '1 / 5 / 0 / Q / D', gamepad: 'X / Y / B / A', action: 'Drop Penny, Nickel, Dime, Quarter, $1' },
      { keys: 'Return', gamepad: 'Start', action: 'Ring up customer receipt' },
      { keys: 'Backspace', gamepad: 'B', action: 'Return last coin to register drawer' },
    ],
    manualPages: [
      {
        title: 'Quartermaster’s Galley',
        subtitle: 'Page 1 · Supply Briefing',
        body: 'Explorers stock up at your provision counter before heading out on expedition! Fill fractional food crates on the left and count exact coins or change from the tactile register on the right.',
        bullets: [
          'Hover over any coin to preview its value with counting pips.',
          'Every receipt and coin puzzle is constructively verified solvable.',
        ],
      },
      {
        title: 'Counter Controls',
        subtitle: 'Page 2 · Tray & Register',
        body: 'Tap fraction wedges to snap them into the provision crate until the fraction gauge turns Emerald. Tap coins in the cash drawer to build the exact total or count back change.',
        bullets: [
          'Tap a placed coin or slice to put it right back.',
          'Press Return to stamp the receipt and collect coins!',
        ],
      },
      {
        title: 'Smart Quartermaster Tips',
        subtitle: 'Page 3 · Equivalent Fractions & Change',
        body: 'Two 1/4 wedges snap cleanly into the same space as one 1/2 wedge! When making change, start from the item price and count upward to the dollar paid.',
        bullets: [
          'Start with the largest unlocked coin first (25c -> 10c -> 5c -> 1c).',
          'In Jammed Chute puzzles, check the exact coin-count limit!',
        ],
      },
      {
        title: 'Rank Progression',
        subtitle: 'Page 4 · Difficulty Tiers',
        body: 'Grow from halves and quarters up to solver-verified coin constraint puzzles.',
        bullets: [
          'Core: 1/2 & 1/4 trays + exact coin totals to 50c.',
          'Medium: Equivalent fractions + receipts up to $1.00.',
          'Extended Hard: Jammed Coin Chutes & recipe doubling/halving.',
        ],
      },
    ],
  },
  'dispatch-desk': {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-dispatch-desk.svg',
    backScreenshots: ['/assets/card-dispatch-desk.svg', '/assets/card-spell-o-matic.jpg'],
    releaseYear: 2026,
    genre: 'Reading Comprehension & Map Routing',
    platformLabel: 'XploreOS Grade 1-2 Module',
    cachedOffline: true,
    tagline: 'Read field dispatches on ivory paper, patch grammar signals & plot map routes!',
    featureBullets: [
      'High-contrast Daylight Ivory dispatches with Amber Read-Aloud',
      'Noun/Verb/Adjective patches, story sequencing & A1-F6 coordinate maps',
      'Right Cmd voice evidence logs save straight to Desk/My Stories',
    ],
    accentColor: '#D97706',
    boxCode: 'XPL-G2R-08',
    controlsMap: [
      { keys: 'Click Map Cells', gamepad: 'D-Pad + A', action: 'Plot coordinate stops (A1..F6)' },
      { keys: 'Space', gamepad: 'Y', action: 'Read dispatch sheet aloud with highlights' },
      { keys: 'Right Cmd (Hold)', gamepad: 'Mic Hold', action: 'Dictate evidence log note' },
      { keys: 'Return', gamepad: 'Start', action: 'Transmit verified dispatch route' },
    ],
    manualPages: [
      {
        title: 'Signal & Dispatch Desk',
        subtitle: 'Page 1 · Station Briefing',
        body: 'Messages arrive all day from ranger lookouts across the valley! Read each field report carefully on the left ivory clipboard, patch missing grammar tags, and plot the exact rescue or delivery path on the map.',
        bullets: [
          'Read-Aloud highlights each spoken sentence in warm Amber.',
          'Export completed Extended Hard case logs right into My Stories!',
        ],
      },
      {
        title: 'Desk & Map Controls',
        subtitle: 'Page 2 · Controls',
        body: 'Click grid squares along the A1..F6 map to drop route pins in order. Use Right Cmd anytime to dictate your field note hands-free.',
        bullets: [
          'Read column letters (A-F) across and row numbers (1-6) down.',
          'Tap N/S/E/W compass clues to verify every leg of the trip.',
        ],
      },
      {
        title: 'Detective Reading Tips',
        subtitle: 'Page 3 · Finding Clues',
        body: 'Look for time words like "first", "next", and "finally" when ordering events. Nouns name people/places/things, verbs show action, and adjectives describe!',
        bullets: [
          'Check both witness cards in Extended Hard before locking your pin.',
          'Remember the map key: 1 grid step = 10 travel minutes.',
        ],
      },
      {
        title: 'Dispatch Tiers',
        subtitle: 'Page 4 · Mastery Goals',
        body: 'Build reading stamina from short decodable dispatches to multi-witness mysteries.',
        bullets: [
          'Core: 2-3 sentence clues, grammar patches & single-pin targets.',
          'Medium: 60-100 word field mysteries & multi-stop N/S/E/W routes.',
          'Extended Hard: Dual-witness puzzles, travel math & dictated logs.',
        ],
      },
    ],
  },
  'torque-contraptions': {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-torque-contraptions.svg',
    backScreenshots: ['/assets/card-torque-contraptions.svg', '/assets/card-bug-bot-clock.jpg'],
    releaseYear: 2026,
    genre: 'Physics Machines, Circuits & Logic Gates',
    platformLabel: 'XploreOS STEM Module',
    cachedOffline: true,
    tagline: 'Tune ramps, gears, electromagnets & mystery Boolean airlocks on a 60fps workbench!',
    featureBullets: [
      '60fps 2D physics workbench with Amber last-run ghost trajectories',
      'Ramps, movable fulcrums, meshing gears, conductors & circuits',
      'Zoombinis-style Mystery Logic Airlocks (AND / OR / NOT deduction)',
    ],
    accentColor: '#06B6D4',
    boxCode: 'XPL-STM-09',
    controlsMap: [
      { keys: 'Space', gamepad: 'Start / A', action: 'RUN physics contraption test' },
      { keys: 'Arrow Keys / Drag', gamepad: 'D-Pad', action: 'Adjust ramp angle, fulcrum & parts' },
      { keys: 'R', gamepad: 'B', action: 'Reset workbench & inspect Amber ghost' },
      { keys: '1 / 2 / 3', gamepad: 'L / R', action: 'Select parts or logic rule tags' },
    ],
    manualPages: [
      {
        title: 'Torque & Trail Workbench',
        subtitle: 'Page 1 · Engineering Brief',
        body: 'Welcome to the inventor’s bench! Adjust angles, gears, levers, and electric switches so your rolling capsule lands cleanly in the catcher—or test mystery cargo through secret logic airlocks.',
        bullets: [
          'After every test run, an Amber ghost line shows your previous path.',
          'Cyan wire telemetry lights up live whenever a circuit closes!',
        ],
      },
      {
        title: 'Workbench Controls',
        subtitle: 'Page 2 · Testing & Tuning',
        body: 'Drag sliders or click parts to place them on the blueprint grid, then hit Space (RUN) to watch real-time 60fps physics play out.',
        bullets: [
          'Space toggles RUN / Reset instantly.',
          'Beat the Par Parts Budget in Medium mode for an Emerald Star!',
        ],
      },
      {
        title: 'Science & Logic Tips',
        subtitle: 'Page 3 · Engineering Clues',
        body: 'Moving a lever’s fulcrum closer to the heavy crate gives you greater lifting power! Metal pieces conduct electricity; wood and rubber are insulators.',
        bullets: [
          'AND gates need BOTH traits true; OR needs at least one; NOT flips a trait.',
          'Fire two payloads that differ by just one trait to isolate a mystery rule!',
        ],
      },
      {
        title: 'Lab Tiers',
        subtitle: 'Page 4 · Mastery Goals',
        body: 'Move from simple machines to multi-stage circuits and Boolean deduction.',
        bullets: [
          'Core: Ramp angles, fulcrum levers & meshing gear ratios.',
          'Medium: Switches, conductors, electromagnets & Par Budgets.',
          'Extended Hard: Mystery Logic Airlock attribute deduction.',
        ],
      },
    ],
  },
  'token-loom': {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-token-loom.svg',
    backScreenshots: ['/assets/card-token-loom.svg', '/assets/card-prompt-foundry.svg'],
    releaseYear: 2026,
    genre: 'AI Literacy · Tokens & Temperature',
    platformLabel: 'XploreOS AI Lab Module',
    cachedOffline: true,
    tagline: 'See inside how language models predict next tokens and dial Surprise Temperature!',
    featureBullets: [
      'Snap-fit word & sub-word token bricks + live 4-bar probability meters',
      'Interactive Surprise Slider (Temperature 0.1 Calm to 1.4 Wild) + Repeat Shield',
      'Context-shift homographs & Target-Scene Steering challenges',
    ],
    accentColor: '#38BDF8',
    boxCode: 'XPL-AIL-10',
    controlsMap: [
      { keys: '1 - 4 / Click', gamepad: 'D-Pad + A', action: 'Choose next predicted token brick' },
      { keys: 'Left / Right', gamepad: 'L / R', action: 'Dial Temperature Surprise Slider' },
      { keys: 'Space', gamepad: 'Start', action: 'Auto-Weave story continuation' },
      { keys: 'R', gamepad: 'B', action: 'Toggle Repeat Shield guardrail' },
    ],
    manualPages: [
      {
        title: 'Inside the Next-Word Loom',
        subtitle: 'Page 1 · How LLMs Weave Words',
        body: 'AI language models don’t read minds—they break text into token pieces and calculate probability bars for what piece fits next! Snap token bricks onto the loom and watch the illustrated scene update live.',
        bullets: [
          'Emerald bars show likely, steady next words.',
          'Amber bars show creative surprises that can twist a story!',
        ],
      },
      {
        title: 'Loom Controls',
        subtitle: 'Page 2 · Tokens & Temperature',
        body: 'Click any probability bar (or press 1-4) to weave that token, or slide Temperature from 0.1 (very calm) up to 1.4 (wildly inventive) and hit Auto-Weave.',
        bullets: [
          'Turn on Repeat Shield so low-temperature weaving doesn’t loop forever.',
          'Swap an earlier context word in Medium to see homographs shift!',
        ],
      },
      {
        title: 'AI Explorer Tips',
        subtitle: 'Page 3 · Sub-Words & Context',
        body: 'Notice how long words snap together from smaller chunks like "un-" + "lock" + "-ed". Changing ONE word earlier ("tree" vs "dog") completely changes what "bark" means!',
        bullets: [
          'Too low temperature can get stuck repeating; too high gets silly.',
          'Sweet-spot steering usually lives around 0.5 to 0.8 Temperature.',
        ],
      },
      {
        title: 'AI Lab Tiers',
        subtitle: 'Page 4 · Mastery Goals',
        body: 'Master prediction, sub-word tokens, context shifts, and target steering.',
        bullets: [
          'Core: Next-word prediction & Surprise Slider play.',
          'Medium: Sub-word morphology bricks & live homograph shifts.',
          'Extended Hard: Anchor-token Target-Scene Steering without direct picks.',
        ],
      },
    ],
  },
  'prompt-foundry': {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-prompt-foundry.svg',
    backScreenshots: ['/assets/card-prompt-foundry.svg', '/assets/card-token-loom.svg'],
    releaseYear: 2026,
    genre: 'AI Literacy · Prompts & Context Windows',
    platformLabel: 'XploreOS AI Lab Module',
    cachedOffline: true,
    tagline: 'Guide a very literal Fabrication Bot across a 5-Slot Memory Conveyor!',
    featureBullets: [
      'Animated 5-Slot Context Window where old cards drop into Forgotten chute',
      'Pinned System Prompt slot + comical blueprint misfires when details miss',
      'Supports Right Cmd voice prompts & Static Gremlin guardrail defense',
    ],
    accentColor: '#F59E0B',
    boxCode: 'XPL-AIL-11',
    controlsMap: [
      { keys: 'Click / Type', gamepad: 'D-Pad + A', action: 'Add detail card or edit prompt' },
      { keys: 'Right Cmd (Hold)', gamepad: 'Mic Hold', action: 'Speak your prompt blueprint aloud' },
      { keys: 'P', gamepad: 'Y', action: 'Pin selected rule to System Prompt slot' },
      { keys: 'Return', gamepad: 'Start', action: 'Send order to Fabrication Bot' },
    ],
    manualPages: [
      {
        title: 'The 5-Slot Prompt Foundry',
        subtitle: 'Page 1 · Literal Bot Briefing',
        body: 'Our Fabrication Bot builds EXACTLY what you ask—and guesses wildly for anything you forget to say! Ask just for "a tent" and you might get a giant polka-dot circus tent. Add clear traits until every blueprint pill turns Emerald.',
        bullets: [
          'Watch the 5-Slot Memory Conveyor at the top of the machine!',
          'When slot 6 arrives, slot 1 tumbles into the Forgotten chute.',
        ],
      },
      {
        title: 'Foundry Controls',
        subtitle: 'Page 2 · Prompting & Voice',
        body: 'Click trait cards, type directly, or hold Right Cmd to speak your blueprint naturally. Drag or pin must-keep rules into the top Pinned Rule slot so the bot never forgets them.',
        bullets: [
          'Merge verbose cards into compact Summary Cards in Medium mode.',
          'Press Return to build and inspect any comical misfire.',
        ],
      },
      {
        title: 'Prompt Craft Tips',
        subtitle: 'Page 3 · Clarity & Guardrails',
        body: 'Great prompts specify size, color, material, item, and detail clearly in fewer words. When Static Gremlin trick cards try to sneak cake cannons into the order, write a 2-rule Pinned System Guardrail!',
        bullets: [
          'Specificity beats length—keep memory slots tidy.',
          'Check for accidental contradictions ("tiny giant hat")!',
        ],
      },
      {
        title: 'Foundry Tiers',
        subtitle: 'Page 4 · Mastery Goals',
        body: 'Progress from spotting missing traits to managing context windows and defending against trick prompts.',
        bullets: [
          'Core: Blueprint trait matching & misfire debugging.',
          'Medium: 6-8 step builds with Pinned Rules & Summary Cards.',
          'Extended Hard: Contradictions & Static Gremlin guardrail defense.',
        ],
      },
    ],
  },
  'verification-bureau': {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-verification-bureau.svg',
    backScreenshots: ['/assets/card-verification-bureau.svg', '/assets/card-dispatch-desk.svg'],
    releaseYear: 2026,
    genre: 'AI Literacy · Fact-Checking & Privacy',
    platformLabel: 'XploreOS AI Lab Module',
    cachedOffline: true,
    tagline: 'Balance training crates, spot smooth AI hallucinations & guard private info!',
    featureBullets: [
      'Chatter-Core claim printer on ivory paper + 120-fact Verified Field Guide',
      'Rebalance biased Training Crates & stamp Private Info Shield cards',
      'Audit subtle numeric mix-ups & export stamped reports to Desk/School',
    ],
    accentColor: '#10B981',
    boxCode: 'XPL-AIL-12',
    controlsMap: [
      { keys: 'Click Stamps', gamepad: 'D-Pad + A', action: 'Stamp Verified (Green) or Mix-Up (Amber)' },
      { keys: 'Tab / F', gamepad: 'Y', action: 'Open Verified Field Guide drawer' },
      { keys: '1 / 2', gamepad: 'L / R', action: 'Quick-stamp Safe vs Private Info Shield' },
      { keys: 'Return', gamepad: 'Start', action: 'File audited report to Bureau' },
    ],
    manualPages: [
      {
        title: 'Edison’s Verification Bureau',
        subtitle: 'Page 1 · Fact-Checker Briefing',
        body: 'Chatter-Core writes super-smooth sentences—even when it accidentally mixes up a fact! Your job at the Bureau is to double-check every claim against the Verified Field Guide and keep personal info safe.',
        bullets: [
          'Never trust a sentence just because it sounds confident!',
          'Stamp Private Info Shield on home addresses, phone numbers & passwords.',
        ],
      },
      {
        title: 'Bureau Controls',
        subtitle: 'Page 2 · Stamping & Checking',
        body: 'Read each printed claim on the Daylight Ivory clipboard, open the Field Guide on the right to verify numbers and species facts, then stamp Emerald (Verified) or Amber (Hallucination Mix-Up).',
        bullets: [
          'Attach the matching Field Guide source card to fix a mix-up.',
          'Extended Hard reports export straight into Desk/School!',
        ],
      },
      {
        title: 'Critical Thinking Tips',
        subtitle: 'Page 3 · Bias & Numbers',
        body: 'If a Bird Sorter only trained on robins and eagles, it might reject penguins! Adding diverse examples fixes dataset bias. Also watch closely for swapped units (feet vs miles) and opinions vs facts.',
        bullets: [
          'Facts can be verified with a reference; opinions express personal taste.',
          'Always check exact numbers against the source table.',
        ],
      },
      {
        title: 'Bureau Tiers',
        subtitle: 'Page 4 · Mastery Goals',
        body: 'Earn your Senior Fact-Checker badge across all three verification modes.',
        bullets: [
          'Core: Training Crate balance & Private Info Shield sorting.',
          'Medium: 3-sentence Hallucination Scanner with source proof.',
          'Extended Hard: Fact vs Opinion vs Numeric Hallucination auditing.',
        ],
      },
    ],
  },
  tenfold: {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-tenfold.webp',
    backScreenshots: ['/assets/shot-tenfold-battle.webp', '/assets/shot-tenfold-plaza.webp'],
    releaseYear: 2026,
    genre: 'Pop-Up Math Tactics & Construct RPG',
    platformLabel: 'XploreOS Math RPG Module',
    cachedOffline: true,
    tagline: 'Unfold a Bauhaus pop-up diorama, master Base-10 tactics & fold-capture 150 Figuras!',
    featureBullets: [
      'Spatial Number-Line Combat: snap, slice, split & fuse proportional integer blocks on the OP-TEN console',
      'Parry via Make-10 Balance Latches (with Cozy Studio Mode) and Exact-Zero Fold-Capture wild Figuras',
      'Pop-Up Storybook Campaign + 8-node Looseleaf Drafts roguelite with 3-ring Figura Folio saves',
    ],
    accentColor: '#1B4D3E',
    boxCode: 'XPL-MTH-10',
    controlsMap: [
      { keys: 'WASD / Arrow Keys', gamepad: 'D-Pad / Stick', action: 'Walk pop-up diorama & navigate menus' },
      { keys: '0 - 9', gamepad: 'Block Dial', action: 'Snap proportional integer blocks onto OP-TEN rail' },
      { keys: '+ / - / S / F', gamepad: 'L / R / X / Y', action: 'Snap, Slice, Split & Fuse-10 Ten-Rods' },
      { keys: 'Return / Tab', gamepad: 'Start / Select', action: 'Fire Strike & open 3-Ring Figura Folio' },
    ],
    manualPages: [
      {
        title: 'Spatial Number-Line Combat',
        subtitle: 'Page 1 · OP-TEN Battle Briefing',
        body: 'Measure the Cobalt Blueprint gap between your Figura and the wild construct (e.g. 7 - 2 = GAP 5). Snap proportional integer blocks onto the OP-TEN rail to match the exact gap for a Bullseye Strike (+2 Precision & +1 Ten-Charge), or overshoot slightly to knock enemies backward!',
        bullets: [
          'Every proportional block measures N × 24px right on the drafting mat.',
          'Earn +15 Learn Coins while exploring Unitville Plaza & Looseleaf Drafts!',
        ],
      },
      {
        title: 'Snap, Slice, Split & Ten-Forge',
        subtitle: 'Page 2 · Controls & Base-10 Welding',
        body: 'Press 0-9 to place blocks, + to add, - to subtract, and S followed by a digit to cleanly Split any block into two complementary parts. Whenever blocks sum to 10, they weld into a golden [10] Base-10 Rod and charge your Abacus Multiplier.',
        bullets: [
          'Press F to Fuse-10 and X for Array moves on higher grades.',
          'Press SPACE or ENTER to interact with shrines, bridges & Toymaker shops.',
        ],
      },
      {
        title: 'Balance Latch & Exact-Zero Capture',
        subtitle: 'Page 3 · Cozy Studio & Fold-Capture',
        body: 'When an enemy strikes, complete the Make-10 Balance Latch to negate and rebound damage (toggle Cozy Studio Mode anytime to pause the timer). Bring a wild Figura’s Stability to Exact 0—or match its Exact-10 tag—to fold-capture its blueprint into your 3-ring Folio!',
        bullets: [
          'Overshooting safely leaves 1 Stability (Mercy Remainder Rule) so you can line up Exact 0.',
          'Heal free anytime at the Origami Press in Unitville Plaza.',
        ],
      },
      {
        title: '3-Ring Figura Folio & Fusion',
        subtitle: 'Page 4 · Collection & Saves',
        body: 'Press TAB to open your archival graph-paper binder. Browse all 5 physical toy families (Origami, Tangram, Domino, Metrolog, Ten-Block), fuse 10 Unit-Mites into Rodtower-10 on the Magnetic Workbench, or export/import your local save.',
        bullets: [
          '100% offline-cached with automatic visual theme matching.',
          'Switch K-3 Grade Slider on the title card anytime for the right math stretch.',
        ],
      },
    ],
  },
};

export function detectMediaType(app: Partial<AppManifest>, hints?: PackageSynthesisHints): GameMediaType {
  if (hints?.mediaType) return hints.mediaType;
  if (app.packageSpec?.mediaType) return app.packageSpec.mediaType;
  if (app.slug && BUILTIN_GAME_PACKAGES[app.slug]) {
    return BUILTIN_GAME_PACKAGES[app.slug].mediaType;
  }

  const haystack = [
    hints?.platform ?? '',
    app.retro?.engine ?? '',
    app.retro?.mediaPath ?? '',
    app.webapp?.entryUrl ?? '',
    app.slug ?? '',
    app.title ?? '',
    app.subtitle ?? '',
  ]
    .join(' ')
    .toLowerCase();

  // Explicit platform or ROM extension detection
  if (/\b(snes|super\s*nintendo|super\s*famicom)\b|\.(sfc|smc)\b/.test(haystack)) return 'snes-cart';
  if (
    /\b(gba|game\s*boy\s*advance|gameboy|game\s*boy|gbc|gamegear|game\s*gear|nds|nintendo\s*ds|virtualboy|virtual\s*boy)\b|\.(gba|gb|gbc|gg|nds|vb)\b/.test(
      haystack
    )
  ) {
    return 'gba-cart';
  }
  if (/\b(n64|nintendo\s*64)\b|\.(z64|n64|v64)\b/.test(haystack)) return 'n64-cart';
  if (/\b(genesis|mega\s*drive|megadrive|sega\s*md)\b|\.(md|gen|smd)\b/.test(haystack)) return 'genesis-cart';
  if (/\b(nes|famicom|atari2600|atari\s*2600|8-?bit)\b|\.(nes|a26)\b/.test(haystack)) return 'nes-cart';
  if (
    /\b(dosbox|js-?dos|ms-?dos|dos|wine98|scummvm|cd-?rom|psx|ps1|playstation|saturn|sega\s*saturn|win95|jumpstart|putt-?putt|freddi\s*fish|pajama\s*sam|zoombinis|gizmos|magic\s*school\s*bus)\b|\.(jsdos|iso|cue|chd|cdi)\b/.test(
      haystack
    )
  ) {
    return 'cd-jewel';
  }

  if (app.runner === 'retro') return 'cd-jewel';
  return 'xplore-module';
}

function defaultBoxCode(mediaType: GameMediaType, slug: string): string {
  const prefix = CONSOLE_META[mediaType].codePrefix;
  const tag = slug
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 4)
    .toUpperCase()
    .padEnd(3, 'X');
  return `${prefix}-${tag}-01`;
}

function buildAutoManualPages(app: AppManifest, mediaType: GameMediaType, controls: GameControlMapping[], genre: string): GameManualPage[] {
  const isCd = mediaType === 'cd-jewel';
  const isModule = mediaType === 'xplore-module';
  const mediaNoun = isCd ? 'CD-ROM disc' : isModule ? 'learning module' : 'game cartridge';
  const summary =
    app.subtitle?.trim() ||
    `${app.title} is an offline-ready ${genre.toLowerCase()} experience installed in your XploreOS collection.`;

  return [
    {
      title: app.title,
      subtitle: 'Page 1 · Overview & Story',
      body: `${summary} Launch this ${mediaNoun} straight from your XploreOS Games shelf—your progress and save slots are kept privately for your profile.`,
      bullets: [
        app.economyTier === 'learn'
          ? `Earn +${app.earnCoinsPer15Min || 15} Coins while learning and exploring.`
          : app.economyTier === 'play'
            ? `Arcade & Play title (${app.unlockCostCoins || 20} Coins or Free Explore).`
            : 'Creative workspace — explore freely inside the walled garden.',
        'Runs safely offline inside XploreOS with zero external ads or links.',
      ],
    },
    {
      title: 'Keyboard & Gamepad Controls',
      subtitle: 'Page 2 · Controls Guide',
      body: 'Play using your built-in keyboard and trackpad, or plug in a USB game controller for instant console-style controls.',
      bullets: controls.map((c) => `${c.keys}${c.gamepad ? ` (${c.gamepad})` : ''} — ${c.action}`),
    },
    {
      title: 'Quick Tips & Saving',
      subtitle: 'Page 3 · Explorer Notes',
      body: 'Use Save Slots in the Open Box inspector to keep different adventures organized, and press F12 anytime if you want to hop right back to the XploreOS desktop.',
      bullets: [
        'Press F in Open Box to flip the cover and inspect screenshots.',
        'Use Read Aloud whenever you want instructions read to you.',
        'Ask a grown-up if you want to add new cartridges or CD-ROMs.',
      ],
    },
  ];
}

export function synthesizeGamePackage(app: AppManifest, hints?: PackageSynthesisHints): GamePackageSpec {
  const builtin = BUILTIN_GAME_PACKAGES[app.slug];
  const existing = app.packageSpec;
  const mediaType = detectMediaType(app, hints);
  const meta = CONSOLE_META[mediaType];

  const baseCover =
    hints?.frontCoverUrl ||
    existing?.frontCoverUrl ||
    app.iconUrl ||
    builtin?.frontCoverUrl ||
    '/assets/icon-launchpad.jpg';

  const controlsMap =
    hints?.controlsMap && hints.controlsMap.length > 0
      ? hints.controlsMap
      : existing?.controlsMap && existing.controlsMap.length > 0
        ? existing.controlsMap
        : builtin?.controlsMap ?? meta.controls;

  const genre = hints?.genre || existing?.genre || builtin?.genre || meta.defaultGenre;
  const platformLabel = hints?.platformLabel || existing?.platformLabel || builtin?.platformLabel || meta.platformLabel;
  const releaseYear = hints?.releaseYear ?? existing?.releaseYear ?? builtin?.releaseYear ?? meta.defaultYear;
  const cachedOffline =
    hints?.cachedOffline ??
    existing?.cachedOffline ??
    builtin?.cachedOffline ??
    (app.runner !== 'webapp' || app.webapp?.mode === 'local-bundle');

  const backScreenshots =
    hints?.backScreenshots && hints.backScreenshots.length > 0
      ? hints.backScreenshots
      : existing?.backScreenshots && existing.backScreenshots.length > 0
        ? existing.backScreenshots
        : builtin?.backScreenshots ?? [baseCover];

  const featureBullets =
    hints?.featureBullets && hints.featureBullets.length > 0
      ? hints.featureBullets
      : existing?.featureBullets && existing.featureBullets.length > 0
        ? existing.featureBullets
        : builtin?.featureBullets ?? [
            `${platformLabel} edition configured for 60fps Retina display`,
            `Built-in keyboard & USB gamepad controls mapped automatically`,
            cachedOffline ? '100% offline-cached inside XploreOS safe profile storage' : 'Allowlisted inside XploreOS walled garden',
          ];

  const manualPages =
    hints?.manualPages && hints.manualPages.length > 0
      ? hints.manualPages
      : existing?.manualPages && existing.manualPages.length > 0
        ? existing.manualPages
        : builtin?.manualPages ?? buildAutoManualPages(app, mediaType, controlsMap, genre);

  return {
    mediaType,
    frontCoverUrl: baseCover,
    backScreenshots,
    releaseYear,
    genre,
    platformLabel,
    cachedOffline,
    tagline: hints?.tagline || existing?.tagline || builtin?.tagline || app.subtitle || `${app.title} on XploreOS`,
    featureBullets,
    accentColor: hints?.accentColor || existing?.accentColor || builtin?.accentColor || meta.accentColor,
    boxCode: hints?.boxCode || existing?.boxCode || builtin?.boxCode || defaultBoxCode(mediaType, app.slug),
    controlsMap,
    manualPages,
  };
}

export function attachPackageSpec(app: AppManifest): AppManifest {
  return {
    ...app,
    packageSpec: synthesizeGamePackage(app),
  };
}

export function computeGameProgress(sqlite: SqlDb, profileId: string, slug: string): GameProgressSummary {
  try {
    const row = sqlite
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN correct = 1 THEN 1 ELSE 0 END) AS ok,
                MAX(at) AS lastAt
           FROM attempt_log
          WHERE profile_id = ? AND game_slug = ?`
      )
      .get(profileId, slug) as { total?: number; ok?: number; lastAt?: number | null } | undefined;

    const total = Number(row?.total ?? 0);
    const ok = Number(row?.ok ?? 0);
    const saveRow = sqlite
      .prepare(`SELECT updated_at AS updatedAt, json FROM game_save WHERE profile_id = ? AND game_slug = ? ORDER BY updated_at DESC LIMIT 1`)
      .get(profileId, slug) as { updatedAt?: number; json?: string } | undefined;

    let bestTier: 'core' | 'medium' | 'hard' | undefined;
    if (saveRow?.json) {
      try {
        const parsed = JSON.parse(saveRow.json) as { tier?: string };
        if (parsed.tier === 'core' || parsed.tier === 'medium' || parsed.tier === 'hard') {
          bestTier = parsed.tier;
        }
      } catch {
        // ignore malformed save JSON
      }
    }

    const roundsCompleted = Math.max(0, Math.floor(total / 3) || (total > 0 ? 1 : 0));
    const accuracyPercent = total > 0 ? Math.round((ok / total) * 100) : 0;
    const progressPercent = total > 0 ? Math.min(100, Math.max(8, Math.round((total / 30) * 100))) : saveRow ? 15 : 0;
    const lastMs = Math.max(Number(row?.lastAt ?? 0), Number(saveRow?.updatedAt ?? 0));

    return {
      roundsCompleted,
      accuracyPercent,
      progressPercent,
      bestTier,
      lastPlayedAt: lastMs > 0 ? new Date(lastMs).toISOString() : null,
    };
  } catch {
    return {
      roundsCompleted: 0,
      accuracyPercent: 0,
      progressPercent: 0,
      lastPlayedAt: null,
    };
  }
}

interface StoredSlotRecord {
  slotId: string;
  label: string;
  updatedAt: string;
  playMinutes: number;
  summary: string;
  thumbFile?: string | null;
  tier?: 'core' | 'medium' | 'hard';
}

export class GameSaveSlotStore {
  private readonly profilesRoot: string;

  constructor(profilesRoot?: string, fallbackDeskRoot?: string) {
    if (profilesRoot) {
      this.profilesRoot = path.resolve(profilesRoot);
    } else if (process.env.XPLOREOS_PROFILES_ROOT) {
      this.profilesRoot = path.resolve(process.env.XPLOREOS_PROFILES_ROOT);
    } else {
      const base = fallbackDeskRoot ? path.resolve(fallbackDeskRoot, '..') : process.cwd();
      this.profilesRoot = path.resolve(base, 'dev-xploreos-profiles');
    }
  }

  private assertSafeSegment(value: string, re: RegExp, label: string): string {
    if (!re.test(value) || value.includes('..') || value.includes('/') || value.includes('\\')) {
      throw new Error(`Invalid ${label}`);
    }
    return value;
  }

  getSlotsDir(profileId: string, slug: string): string {
    const pid = this.assertSafeSegment(profileId, PROFILE_ID_RE, 'profileId');
    const cleanSlug = this.assertSafeSegment(slug, SLUG_RE, 'slug');
    const resolved = path.resolve(this.profilesRoot, pid, 'saves', 'webapps', cleanSlug, 'slots');
    if (!resolved.startsWith(this.profilesRoot + path.sep)) {
      throw new Error('Save slot path escapes profiles root');
    }
    return resolved;
  }

  private async readIndex(profileId: string, slug: string): Promise<StoredSlotRecord[]> {
    const dir = this.getSlotsDir(profileId, slug);
    const indexPath = path.join(dir, 'slots.json');
    if (!existsSync(indexPath)) return [];
    try {
      const raw = await fs.readFile(indexPath, 'utf-8');
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is StoredSlotRecord =>
          Boolean(item) && typeof item === 'object' && typeof (item as StoredSlotRecord).slotId === 'string'
      );
    } catch {
      return [];
    }
  }

  private async writeIndex(profileId: string, slug: string, records: StoredSlotRecord[]): Promise<void> {
    const dir = this.getSlotsDir(profileId, slug);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'slots.json'), JSON.stringify(records, null, 2), 'utf-8');
  }

  async listSlots(profileId: string, slug: string): Promise<GameSaveSlot[]> {
    const cleanSlug = this.assertSafeSegment(slug, SLUG_RE, 'slug');
    const records = await this.readIndex(profileId, cleanSlug);
    return records
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((r) => ({
        slotId: r.slotId,
        label: r.label,
        updatedAt: r.updatedAt,
        playMinutes: r.playMinutes ?? 0,
        summary: r.summary ?? '',
        tier: r.tier,
        thumbnailUrl: r.thumbFile
          ? `/api/kid/games/${encodeURIComponent(cleanSlug)}/slots/${encodeURIComponent(r.slotId)}/thumb?v=${encodeURIComponent(r.updatedAt)}`
          : null,
      }));
  }

  async upsertSlot(
    profileId: string,
    slug: string,
    input: {
      slotId?: string;
      label?: string;
      summary?: string;
      playMinutes?: number;
      tier?: 'core' | 'medium' | 'hard';
      thumbnailBase64?: string;
    }
  ): Promise<GameSaveSlot> {
    const cleanSlug = this.assertSafeSegment(slug, SLUG_RE, 'slug');
    const records = await this.readIndex(profileId, cleanSlug);
    const slotId = input.slotId
      ? this.assertSafeSegment(input.slotId, SLOT_ID_RE, 'slotId')
      : `slot-${records.length + 1}`;
    const label = (input.label?.trim() || `Slot ${records.length + 1}`).slice(0, 48);
    const now = new Date().toISOString();
    const dir = this.getSlotsDir(profileId, cleanSlug);
    await fs.mkdir(dir, { recursive: true });

    const existing = records.find((r) => r.slotId === slotId);
    let thumbFile = existing?.thumbFile ?? null;

    if (typeof input.thumbnailBase64 === 'string' && input.thumbnailBase64.trim()) {
      const cleanB64 = input.thumbnailBase64.includes(',')
        ? input.thumbnailBase64.slice(input.thumbnailBase64.indexOf(',') + 1)
        : input.thumbnailBase64;
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length > 0 && buf.length <= 4 * 1024 * 1024) {
        const fileName = `${slotId}.webp`;
        const outPath = path.join(dir, fileName);
        try {
          await sharp(buf).resize(320, 200, { fit: 'cover' }).webp({ quality: 78 }).toFile(outPath);
          thumbFile = fileName;
        } catch {
          // If input is already valid WebP bytes, save directly
          if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
            await fs.writeFile(outPath, buf);
            thumbFile = fileName;
          }
        }
      }
    }

    const nextRecord: StoredSlotRecord = {
      slotId,
      label,
      updatedAt: now,
      playMinutes: Math.max(0, Math.round(Number(input.playMinutes ?? existing?.playMinutes ?? 0))),
      summary: (input.summary ?? existing?.summary ?? '').slice(0, 160),
      tier: input.tier ?? existing?.tier,
      thumbFile,
    };

    const nextList = records.filter((r) => r.slotId !== slotId);
    nextList.unshift(nextRecord);
    await this.writeIndex(profileId, cleanSlug, nextList.slice(0, 12));

    return {
      slotId: nextRecord.slotId,
      label: nextRecord.label,
      updatedAt: nextRecord.updatedAt,
      playMinutes: nextRecord.playMinutes,
      summary: nextRecord.summary,
      tier: nextRecord.tier,
      thumbnailUrl: nextRecord.thumbFile
        ? `/api/kid/games/${encodeURIComponent(cleanSlug)}/slots/${encodeURIComponent(slotId)}/thumb?v=${encodeURIComponent(now)}`
        : null,
    };
  }

  async deleteSlot(profileId: string, slug: string, slotId: string): Promise<boolean> {
    const cleanSlug = this.assertSafeSegment(slug, SLUG_RE, 'slug');
    const cleanSlotId = this.assertSafeSegment(slotId, SLOT_ID_RE, 'slotId');
    const records = await this.readIndex(profileId, cleanSlug);
    const target = records.find((r) => r.slotId === cleanSlotId);
    if (!target) return false;
    const nextList = records.filter((r) => r.slotId !== cleanSlotId);
    await this.writeIndex(profileId, cleanSlug, nextList);
    if (target.thumbFile) {
      const thumbPath = path.join(this.getSlotsDir(profileId, cleanSlug), target.thumbFile);
      await fs.unlink(thumbPath).catch(() => {});
    }
    return true;
  }

  async resolveThumbnailPath(profileId: string, slug: string, slotId: string): Promise<string | null> {
    const cleanSlug = this.assertSafeSegment(slug, SLUG_RE, 'slug');
    const cleanSlotId = this.assertSafeSegment(slotId, SLOT_ID_RE, 'slotId');
    const dir = this.getSlotsDir(profileId, cleanSlug);
    const candidate = path.resolve(dir, `${cleanSlotId}.webp`);
    if (!candidate.startsWith(dir + path.sep)) return null;
    if (!existsSync(candidate)) return null;
    return candidate;
  }
}
