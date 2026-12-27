import type { GamePackageSpec } from '@xploreos/shared';

export const BUILTIN_STEM_AI_PACKAGES: Record<string, GamePackageSpec> = {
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
  glyphkin: {
    mediaType: 'xplore-module',
    frontCoverUrl: '/assets/card-glyphkin.webp',
    backScreenshots: [
      '/assets/shot-glyphkin-title.webp',
      '/assets/shot-glyphkin-world.webp',
      '/assets/shot-glyphkin-battle.webp',
    ],
    releaseYear: 2026,
    genre: 'Living-Overworld Touch-Typing RPG & Roguelite',
    platformLabel: 'XploreOS Typing RPG Module · v3.1',
    cachedOffline: true,
    tagline: 'Explore 40 living maps, partner with 560 Glyphkin & battle 10 Scribe Masters purely by touch typing!',
    featureBullets: [
      '10 vibrant regions across 2 continents with 28 animated trainers, wild-grass encounters & 266 ElevenLabs VO clips',
      'Pure keyboard elemental combat with 160 moves, Flow Crits, Parry counters, Cozy Mode & Shiny Pristine bonds',
      'Virtualized 560-entry Lexidex with 55 3-stage evolution chains, Velocity/Accuracy splits & Roguelite Expeditions',
    ],
    accentColor: '#1E40AF',
    boxCode: 'XPL-TYP-30',
    controlsMap: [
      { keys: 'WASD / Arrow Keys', gamepad: 'D-Pad / Stick', action: 'Explore 40 maps (hold Shift to sprint) or Click-to-Walk' },
      { keys: 'A - Z / Symbols', gamepad: 'Keyboard', action: 'Type elemental move cards, Parries & Soul-Binding Chants' },
      { keys: 'SPACE / TAB', gamepad: 'A / LB-RB', action: 'Interact with Scribe Dojo & cycle 3v3 squad lead' },
      { keys: 'M / ESC', gamepad: 'Select / Start', action: 'Open World Map, 560-Slot Lexidex & Cozy Mode settings' },
    ],
    manualPages: [
      {
        title: 'The Living Regions of the Lexicon',
        subtitle: 'Page 1 · 560 Glyphkin Across 2 Continents',
        body: 'Welcome to Glyphkin v3.0 — The Unbound Archipelago! Across ten vibrant regions—six Mainland biomes plus four Archipelago islands—560 wild Glyphkin roam 40 playable maps. Partner with a Home-Row starter and challenge all ten Human Scribe Masters!',
        bullets: [
          'Pick an animated Boy or Girl Explorer Trainer and swap outfits at the Traveler’s Mirror.',
          'Earn +15 Learn Coins while exploring 30 pedagogical sub-routes (1A through 10C)!',
        ],
      },
      {
        title: 'Controls & Living Exploration',
        subtitle: 'Page 2 · Keyboard + Click-to-Walk',
        body: 'Explore terraced overworlds with WASD, Arrow Keys (Shift to sprint), or Click-to-Walk A* pathfinding. Press SPACE at the Scribe Dojo, NPCs, or Gym Doors, M for the World Map, and ESC for the 560-Slot Lexidex.',
        bullets: [
          'TAB cycles your active lead in 3v3 squad battles; ESC unlocks a started move card.',
          'Supports 5 keyboard layouts and Cozy Mode to pause enemy timers anytime.',
        ],
      },
      {
        title: 'Elemental Typing, Flow & Soul-Binding',
        subtitle: 'Page 3 · Battle Mastery & Pristine Bonds',
        body: 'Rest your index fingers on F and J. Type move cards cleanly for 1.5x elemental advantages and Flow Crits, type red PARRY prompts to deflect enemy attacks, and type CATCH at <=30% HP to start the 3-word Soul-Binding Chant!',
        bullets: [
          'Finish a Soul-Binding Chant with 0 typos for a 33% Shiny Pristine Bond chance!',
          'Choose Chance, Relaxed (No Timer), or Hard Catch Modes in settings.',
        ],
      },
      {
        title: '560-Entry Lexidex & Expeditions',
        subtitle: 'Page 4 · Evolutions & Dual Modes',
        body: 'Track 55 three-stage chains, 141 two-stage chains, branching Velocity/Accuracy splits, 36 Bosses & Alpha Wardens, and 31 Mythicals. Play the full 10-Act Story Campaign or launch Mainland & Archipelago Roguelite Expeditions!',
        bullets: [
          '100% offline-cached with automatic local IndexedDB multi-slot saves.',
          'Use "Get Latest Glyphkin" in Parent Gateway anytime to pull new releases.',
        ],
      },
    ],
  },
};
