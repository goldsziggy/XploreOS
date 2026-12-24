import type { GamePackageSpec } from '@xploreos/shared';

export const BUILTIN_CORE_PACKAGES: Record<string, GamePackageSpec> = {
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
};
