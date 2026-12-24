import type { GamePackageSpec } from '@xploreos/shared';

export const BUILTIN_EXPLORE_PACKAGES: Record<string, GamePackageSpec> = {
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
};
