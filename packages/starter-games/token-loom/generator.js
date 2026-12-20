/**
 * Next-Word Loom — Pure Procedural Generator & Constructive Verifier
 * Zero DOM dependencies: runs identically in XploreOS browser iframes and Node tests.
 *
 * Teaches real LLM fundamentals:
 *  - Core: Word tokens, softmax probability bars, Temperature ("Surprise Slider")
 *  - Medium: Sub-word morphology bricks (prefix + root + suffix) & context-shift homographs
 *  - Extended Hard: Target-scene steering (anchor tokens + Temperature + Repeat Shield)
 */

import { hashString, createRng } from '../_sdk/procedural-director.js';

export function tokenIdFor(piece) {
  const clean = String(piece ?? '').trim().toLowerCase();
  const h = hashString(`tok:${clean}`);
  return 12 + (h % 979);
}

/**
 * Real numerically-stable softmax over candidate logits with temperature and
 * optional Repeat Shield penalty for tokens already present in `recentWords`.
 */
export function computeSoftmax(candidates, temperature = 0.65, opts = {}) {
  const temp = Math.max(0.08, Math.min(1.6, Number(temperature) || 0.65));
  const repeatShield = Boolean(opts.repeatShield);
  const recentSet = new Set(
    (opts.recentWords || []).map((w) => String(w || '').trim().toLowerCase())
  );

  const scaled = candidates.map((c) => {
    const word = String(c.text ?? '').trim().toLowerCase();
    let logit = Number(c.logit ?? 1);
    if (repeatShield && (recentSet.has(word) || c.isLoopWord)) {
      logit -= 3.2;
    }
    return logit / temp;
  });

  const maxLogit = Math.max(...scaled);
  const exps = scaled.map((s) => Math.exp(Math.max(-40, s - maxLogit)));
  const sum = exps.reduce((acc, v) => acc + v, 0) || 1;

  const probs = exps.map((e) => e / sum);
  const maxProb = Math.max(...probs);

  return candidates.map((c, idx) => {
    const prob = probs[idx];
    let band = 'mid';
    if (c.role === 'wildcard' || prob < 0.14) band = 'wild';
    else if (prob >= Math.max(0.36, maxProb - 0.04)) band = 'high';
    return {
      ...c,
      tokenId: c.tokenId ?? tokenIdFor(c.text),
      prob,
      pct: Math.round(prob * 1000) / 10,
      band,
    };
  });
}

export function makeTokenBrick(text, kind = 'word', extra = {}) {
  return {
    text,
    kind,
    tokenId: tokenIdFor(text),
    ...extra,
  };
}

// ============================================================================
// CORE DOMAIN ENGINE (10 Domains x 6 Subjects x 8 Adjectives x 4 Frames = 1,920+ x 3 goals)
// ============================================================================

const CORE_ADJECTIVES = [
  'brave', 'shiny', 'curious', 'sleepy', 'tiny', 'clever', 'bouncy', 'golden',
];

const WILDCARD_TWISTS = [
  { text: 'marshmallow', prop: 'marshmallow', funny: 'a squishy campfire marshmallow' },
  { text: 'kazoo', prop: 'kazoo', funny: 'a buzzing neon kazoo' },
  { text: 'pancake', prop: 'pancake', funny: 'a syrup-dripping pancake' },
  { text: 'umbrella', prop: 'umbrella', funny: 'a polka-dot umbrella' },
  { text: 'bubblegum', prop: 'bubble', funny: 'a giant pink bubblegum' },
  { text: 'pickle', prop: 'pickle', funny: 'a crunchy dill pickle' },
  { text: 'trombone', prop: 'horn', funny: 'a shiny brass trombone' },
  { text: 'slipper', prop: 'boot', funny: 'a fuzzy bunny slipper' },
  { text: 'waffle', prop: 'waffle', funny: 'a crispy buttered waffle' },
  { text: 'teacup', prop: 'cup', funny: 'a tiny porcelain teacup' },
];

const CORE_DOMAINS = [
  {
    id: 'space',
    label: 'Starlight Orbit',
    palette: ['#0f172a', '#1e3a5f', '#38bdf8'],
    subjects: ['astronaut', 'rover', 'robot', 'starship', 'cadet', 'space pup'],
    frames: [
      {
        stem: (adj, subj) => ['The', adj, subj, 'floated', 'past', 'a', 'glowing'],
        likely: ['planet', 'comet', 'moon'],
        second: ['satellite', 'nebula', 'meteor'],
        mild: ['beacon', 'capsule', 'asteroid'],
      },
      {
        stem: (adj, subj) => ['Before', 'liftoff', 'the', adj, subj, 'strapped', 'on', 'a'],
        likely: ['helmet', 'jetpack', 'spacesuit'],
        second: ['visor', 'harness', 'compass'],
        mild: ['antenna', 'flashlight', 'badge'],
      },
      {
        stem: (adj, subj) => ['Inside', 'the', 'crater', 'the', adj, subj, 'collected', 'a'],
        likely: ['moonrock', 'crystal', 'sample'],
        second: ['pebble', 'sensor', 'fossil'],
        mild: ['gem', 'core', 'mineral'],
      },
      {
        stem: (adj, subj) => ['From', 'orbit', 'the', adj, subj, 'aimed', 'the'],
        likely: ['telescope', 'thruster', 'scanner'],
        second: ['camera', 'radar', 'solar-wing'],
        mild: ['mirror', 'spotlight', 'dial'],
      },
    ],
  },
  {
    id: 'ocean',
    label: 'Coral Reef',
    palette: ['#082f49', '#0369a1', '#22d3ee'],
    subjects: ['dolphin', 'diver', 'otter', 'turtle', 'submarine', 'octopus'],
    frames: [
      {
        stem: (adj, subj) => ['Under', 'the', 'waves', 'the', adj, subj, 'swam', 'beside', 'a'],
        likely: ['whale', 'starfish', 'reef'],
        second: ['seahorse', 'jellyfish', 'crab'],
        mild: ['shell', 'kelp-bed', 'anchor'],
      },
      {
        stem: (adj, subj) => ['Near', 'the', 'tidepool', 'the', adj, subj, 'discovered', 'a'],
        likely: ['seashell', 'pearl', 'clam'],
        second: ['sand-dollar', 'coral', 'pebble'],
        mild: ['bottle', 'compass', 'lantern'],
      },
      {
        stem: (adj, subj) => ['Before', 'diving', 'the', adj, subj, 'checked', 'the'],
        likely: ['snorkel', 'goggles', 'flippers'],
        second: ['sonar', 'periscope', 'hatch'],
        mild: ['map', 'rope', 'whistle'],
      },
      {
        stem: (adj, subj) => ['Through', 'silver', 'bubbles', 'the', adj, subj, 'chased', 'a'],
        likely: ['minnow', 'squid', 'ray'],
        second: ['sardine', 'turtle', 'shrimp'],
        mild: ['bubble', 'leaf', 'ribbon'],
      },
    ],
  },
  {
    id: 'forest',
    label: 'Pinewood Trail',
    palette: ['#14532d', '#166534', '#4ade80'],
    subjects: ['fox', 'owl', 'badger', 'ranger', 'squirrel', 'hedgehog'],
    frames: [
      {
        stem: (adj, subj) => ['Along', 'the', 'mossy', 'trail', 'the', adj, subj, 'hid', 'an'],
        likely: ['acorn', 'apple', 'oak-nut'],
        second: ['emerald', 'antler', 'owl-feather'],
        mild: ['envelope', 'amber-stone', 'ice-cube'],
      },
      {
        stem: (adj, subj) => ['Under', 'the', 'tall', 'pine', 'the', adj, subj, 'built', 'a'],
        likely: ['burrow', 'nest', 'cabin'],
        second: ['shelter', 'campfire', 'fort'],
        mild: ['bridge', 'hammock', 'ladder'],
      },
      {
        stem: (adj, subj) => ['At', 'sunrise', 'the', adj, subj, 'sniffed', 'a', 'fresh'],
        likely: ['berry', 'pinecone', 'mushroom'],
        second: ['fern', 'clover', 'flower'],
        mild: ['pebble', 'twig', 'feather'],
      },
      {
        stem: (adj, subj) => ['Across', 'the', 'creek', 'the', adj, subj, 'leaped', 'onto', 'a'],
        likely: ['boulder', 'log', 'stump'],
        second: ['rock', 'branch', 'bank'],
        mild: ['raft', 'dock', 'crate'],
      },
    ],
  },
  {
    id: 'kitchen',
    label: 'Sunny Bakery',
    palette: ['#78350f', '#b45309', '#fbbf24'],
    subjects: ['baker', 'chef', 'kitten', 'pastry-bot', 'grandma', 'panda'],
    frames: [
      {
        stem: (adj, subj) => ['In', 'the', 'warm', 'oven', 'the', adj, subj, 'baked', 'a'],
        likely: ['muffin', 'pie', 'cookie'],
        second: ['pretzel', 'cupcake', 'loaf'],
        mild: ['biscuit', 'scone', 'tart'],
      },
      {
        stem: (adj, subj) => ['Inside', 'the', 'mixing', 'bowl', 'the', adj, subj, 'stirred', 'the'],
        likely: ['batter', 'frosting', 'dough'],
        second: ['cocoa', 'butter', 'honey'],
        mild: ['sprinkles', 'cinnamon', 'oatmeal'],
      },
      {
        stem: (adj, subj) => ['On', 'the', 'wooden', 'counter', 'the', adj, subj, 'grabbed', 'a'],
        likely: ['whisk', 'spatula', 'spoon'],
        second: ['rolling-pin', 'apron', 'ladle'],
        mild: ['timer', 'kettle', 'plate'],
      },
      {
        stem: (adj, subj) => ['Beside', 'the', 'jam', 'jar', 'the', adj, subj, 'sliced', 'a'],
        likely: ['strawberry', 'peach', 'banana'],
        second: ['lemon', 'melon', 'pear'],
        mild: ['carrot', 'bagel', 'roll'],
      },
    ],
  },
  {
    id: 'dino',
    label: 'Fossil Valley',
    palette: ['#3f2e21', '#7c2d12', '#f97316'],
    subjects: ['triceratops', 'stegosaurus', 'explorer', 'raptor', 'paleontologist', 'bronto'],
    frames: [
      {
        stem: (adj, subj) => ['Near', 'the', 'volcano', 'the', adj, subj, 'munched', 'a', 'giant'],
        likely: ['fern', 'leaf', 'branch'],
        second: ['palm', 'bush', 'moss'],
        mild: ['melon', 'root', 'reed'],
      },
      {
        stem: (adj, subj) => ['In', 'the', 'canyon', 'dust', 'the', adj, subj, 'uncovered', 'a'],
        likely: ['fossil', 'footprint', 'bone'],
        second: ['tooth', 'egg', 'shell'],
        mild: ['crystal', 'map', 'hammer'],
      },
      {
        stem: (adj, subj) => ['Before', 'the', 'rumble', 'the', adj, subj, 'ran', 'past', 'a'],
        likely: ['gorge', 'swamp', 'cliff'],
        second: ['geyser', 'boulder', 'river'],
        mild: ['cave', 'ridge', 'bridge'],
      },
      {
        stem: (adj, subj) => ['With', 'a', 'brush', 'the', adj, subj, 'dusted', 'off', 'a'],
        likely: ['skull', 'claw', 'rib'],
        second: ['scale', 'horn', 'plate'],
        mild: ['badge', 'rock', 'locket'],
      },
    ],
  },
  {
    id: 'arctic',
    label: 'Aurora Glacier',
    palette: ['#1e3a8a', '#0284c7', '#bae6fd'],
    subjects: ['penguin', 'polar-bear', 'husky', 'narwhal', 'seal', 'snow-owl'],
    frames: [
      {
        stem: (adj, subj) => ['Across', 'the', 'glacier', 'the', adj, subj, 'slid', 'past', 'an'],
        likely: ['iceberg', 'igloo', 'icicle'],
        second: ['aurora', 'ice-arch', 'inlet'],
        mild: ['anchor', 'oar', 'apron'],
      },
      {
        stem: (adj, subj) => ['In', 'the', 'snowdrift', 'the', adj, subj, 'pulled', 'a'],
        likely: ['sled', 'toboggan', 'pack'],
        second: ['blanket', 'scarf', 'lantern'],
        mild: ['bucket', 'drum', 'kite'],
      },
      {
        stem: (adj, subj) => ['Under', 'northern', 'lights', 'the', adj, subj, 'spotted', 'a'],
        likely: ['snowflake', 'walrus', 'whale'],
        second: ['comet', 'reindeer', 'fox'],
        mild: ['cabin', 'beacon', 'compass'],
      },
      {
        stem: (adj, subj) => ['Before', 'the', 'blizzard', 'the', adj, subj, 'wore', 'a', 'warm'],
        likely: ['parka', 'mitten', 'scarf'],
        second: ['beanie', 'boot', 'coat'],
        mild: ['cloak', 'vest', 'cap'],
      },
    ],
  },
  {
    id: 'garden',
    label: 'Meadow Greenhouse',
    palette: ['#14532d', '#15803d', '#a3e635'],
    subjects: ['bumblebee', 'ladybug', 'gardener', 'butterfly', 'robin', 'rabbit'],
    frames: [
      {
        stem: (adj, subj) => ['Among', 'the', 'petals', 'the', adj, subj, 'sipped', 'sweet'],
        likely: ['nectar', 'dew', 'pollen'],
        second: ['honey', 'rain', 'syrup'],
        mild: ['sap', 'juice', 'tea'],
      },
      {
        stem: (adj, subj) => ['In', 'the', 'soil', 'the', adj, subj, 'planted', 'a'],
        likely: ['seed', 'tulip', 'sunflower'],
        second: ['sprout', 'daisy', 'pumpkin'],
        mild: ['carrot', 'clover', 'pebble'],
      },
      {
        stem: (adj, subj) => ['Beside', 'the', 'fence', 'the', adj, subj, 'filled', 'a'],
        likely: ['watering-can', 'basket', 'pot'],
        second: ['bucket', 'wheelbarrow', 'jar'],
        mild: ['crate', 'bowl', 'box'],
      },
      {
        stem: (adj, subj) => ['On', 'a', 'green', 'leaf', 'the', adj, subj, 'watched', 'a'],
        likely: ['caterpillar', 'snail', 'beetle'],
        second: ['dragonfly', 'ant', 'frog'],
        mild: ['raindrop', 'spider', 'worm'],
      },
    ],
  },
  {
    id: 'workshop',
    label: 'Maker Bench',
    palette: ['#1f2937', '#374151', '#fb923c'],
    subjects: ['inventor', 'clockbot', 'tinkerer', 'mechanic', 'gizmo', 'craft-cat'],
    frames: [
      {
        stem: (adj, subj) => ['At', 'the', 'workbench', 'the', adj, subj, 'tightened', 'a'],
        likely: ['bolt', 'gear', 'screw'],
        second: ['spring', 'clamp', 'lever'],
        mild: ['hinge', 'wheel', 'knob'],
      },
      {
        stem: (adj, subj) => ['Inside', 'the', 'circuit', 'the', adj, subj, 'wired', 'a'],
        likely: ['battery', 'switch', 'motor'],
        second: ['sensor', 'lightbulb', 'buzzer'],
        mild: ['magnet', 'dial', 'antenna'],
      },
      {
        stem: (adj, subj) => ['From', 'the', 'toolbox', 'the', adj, subj, 'picked', 'a'],
        likely: ['wrench', 'hammer', 'ruler'],
        second: ['plier', 'level', 'saw'],
        mild: ['pencil', 'tape', 'brush'],
      },
      {
        stem: (adj, subj) => ['On', 'the', 'blueprint', 'the', adj, subj, 'sketched', 'a'],
        likely: ['windmill', 'glider', 'bridge'],
        second: ['pulley', 'rocket', 'cart'],
        mild: ['tower', 'drum', 'clock'],
      },
    ],
  },
  {
    id: 'desert',
    label: 'Red-Rock Dunes',
    palette: ['#7c2d12', '#c2410c', '#fdba74'],
    subjects: ['camel', 'gecko', 'meerkat', 'nomad', 'hawk', 'sand-fox'],
    frames: [
      {
        stem: (adj, subj) => ['Across', 'golden', 'dunes', 'the', adj, subj, 'found', 'a'],
        likely: ['oasis', 'cactus', 'canteen'],
        second: ['palm', 'spring', 'trail'],
        mild: ['lantern', 'tent', 'compass'],
      },
      {
        stem: (adj, subj) => ['Under', 'the', 'hot', 'sun', 'the', adj, subj, 'rested', 'in', 'the'],
        likely: ['shade', 'canyon', 'tent'],
        second: ['cave', 'burrow', 'arch'],
        mild: ['wagon', 'grove', 'breeze'],
      },
      {
        stem: (adj, subj) => ['By', 'starlight', 'the', adj, subj, 'followed', 'a'],
        likely: ['constellation', 'compass', 'trail'],
        second: ['dune', 'lantern', 'map'],
        mild: ['shadow', 'breeze', 'drum'],
      },
      {
        stem: (adj, subj) => ['In', 'the', 'red', 'sand', 'the', adj, subj, 'spotted', 'a'],
        likely: ['lizard', 'beetle', 'tortoise'],
        second: ['geode', 'arrowhead', 'track'],
        mild: ['coin', 'pebble', 'scarf'],
      },
    ],
  },
  {
    id: 'music',
    label: 'Harmony Hall',
    palette: ['#312e81', '#4f46e5', '#c084fc'],
    subjects: ['pianist', 'drummer', 'songbird', 'conductor', 'cricket', 'fox-band'],
    frames: [
      {
        stem: (adj, subj) => ['On', 'the', 'bright', 'stage', 'the', adj, subj, 'played', 'a'],
        likely: ['melody', 'violin', 'trumpet'],
        second: ['flute', 'guitar', 'chord'],
        mild: ['bell', 'rhythm', 'harp'],
      },
      {
        stem: (adj, subj) => ['Before', 'the', 'concert', 'the', adj, subj, 'tuned', 'the'],
        likely: ['piano', 'cello', 'guitar'],
        second: ['banjo', 'ukulele', 'harp'],
        mild: ['drum', 'chime', 'horn'],
      },
      {
        stem: (adj, subj) => ['To', 'keep', 'the', 'beat', 'the', adj, subj, 'tapped', 'a'],
        likely: ['drum', 'tambourine', 'cymbal'],
        second: ['maraca', 'triangle', 'bell'],
        mild: ['baton', 'pedal', 'block'],
      },
      {
        stem: (adj, subj) => ['From', 'the', 'sheet', 'music', 'the', adj, subj, 'hummed', 'a'],
        likely: ['chorus', 'tune', 'lullaby'],
        second: ['jingle', 'ballad', 'duet'],
        mild: ['whisper', 'echo', 'march'],
      },
    ],
  },
];

// ============================================================================
// MEDIUM TIER: 12 LIVE CONTEXT-SHIFT HOMOGRAPHS + 40 MORPHOLOGY WORD FAMILIES
// ============================================================================

const HOMOGRAPHS = [
  {
    word: 'bats',
    meanings: {
      A: {
        label: 'Flying Cave Bats',
        scene: 'cave-bats',
        anchors: ['cave', 'moonlit', 'twilight', 'echolocation'],
        nextLikely: ['fluttered', 'swooped', 'hung'],
        nextSecond: ['squeaked', 'glided', 'roosted'],
      },
      B: {
        label: 'Wooden Baseball Bats',
        scene: 'baseball-bats',
        anchors: ['baseball', 'dugout', 'stadium', 'batter'],
        nextLikely: ['cracked', 'swung', 'lined-up'],
        nextSecond: ['smacked', 'tapped', 'rested'],
      },
    },
    frames: [
      (subj, anchor) => [subj, 'entered', 'the', anchor, 'area', 'where', 'the', 'bats'],
      (subj, anchor) => ['Near', 'the', anchor, 'sign', subj, 'watched', 'the', 'bats'],
      (subj, anchor) => ['Inside', 'the', anchor, 'spot', subj, 'saw', 'how', 'bats'],
      (subj, anchor) => ['After', 'finding', 'the', anchor, 'zone', subj, 'heard', 'bats'],
    ],
  },
  {
    word: 'bark',
    meanings: {
      A: {
        label: 'Rough Tree Bark',
        scene: 'tree-bark',
        anchors: ['forest', 'redwood', 'pinecone', 'sapling'],
        nextLikely: ['peeled', 'cracked', 'sheltered'],
        nextSecond: ['grew', 'protected', 'curved'],
      },
      B: {
        label: 'Playful Puppy Bark',
        scene: 'dog-bark',
        anchors: ['puppy', 'kennel', 'leash', 'hound'],
        nextLikely: ['echoed', 'greeted', 'startled'],
        nextSecond: ['rang', 'cheered', 'boomed'],
      },
    },
    frames: [
      (subj, anchor) => ['By', 'the', anchor, subj, 'noticed', 'the', 'loud', 'bark'],
      (subj, anchor) => ['Near', 'the', anchor, subj, 'studied', 'how', 'the', 'bark'],
      (subj, anchor) => ['Beside', 'our', anchor, subj, 'checked', 'the', 'bark'],
      (subj, anchor) => ['Close', 'to', 'the', anchor, subj, 'sensed', 'that', 'bark'],
    ],
  },
  {
    word: 'spring',
    meanings: {
      A: {
        label: 'Blooming Spring Season',
        scene: 'season-spring',
        anchors: ['blossom', 'meadow', 'daffodil', 'robin'],
        nextLikely: ['bloomed', 'warmed', 'arrived'],
        nextSecond: ['melted', 'awakened', 'sprouted'],
      },
      B: {
        label: 'Bouncy Metal Coil Spring',
        scene: 'coil-spring',
        anchors: ['clockwork', 'trampoline', 'gearbox', 'mattress'],
        nextLikely: ['boinged', 'coiled', 'bounced'],
        nextSecond: ['snapped', 'stretched', 'recoiled'],
      },
    },
    frames: [
      (subj, anchor) => ['With', 'the', anchor, 'ready', subj, 'watched', 'the', 'spring'],
      (subj, anchor) => ['Near', 'the', anchor, subj, 'saw', 'the', 'bright', 'spring'],
      (subj, anchor) => ['Inside', 'the', anchor, 'story', subj, 'felt', 'the', 'spring'],
      (subj, anchor) => ['Around', 'the', anchor, subj, 'cheered', 'as', 'spring'],
    ],
  },
  {
    word: 'bank',
    meanings: {
      A: {
        label: 'Muddy River Bank',
        scene: 'river-bank',
        anchors: ['river', 'canoe', 'waterfall', 'beaver'],
        nextLikely: ['overflowed', 'sloped', 'glistened'],
        nextSecond: ['curved', 'splashed', 'eroded'],
      },
      B: {
        label: 'Coin Piggy Bank',
        scene: 'coin-bank',
        anchors: ['coins', 'vault', 'savings', 'teller'],
        nextLikely: ['jingled', 'opened', 'counted'],
        nextSecond: ['stored', 'locked', 'guarded'],
      },
    },
    frames: [
      (subj, anchor) => ['Right', 'by', 'the', anchor, subj, 'checked', 'the', 'bank'],
      (subj, anchor) => ['Following', 'the', anchor, 'clue', subj, 'reached', 'the', 'bank'],
      (subj, anchor) => ['Near', 'the', anchor, subj, 'saw', 'how', 'the', 'bank'],
      (subj, anchor) => ['Beside', 'the', anchor, subj, 'tested', 'the', 'bank'],
    ],
  },
  {
    word: 'crane',
    meanings: {
      A: {
        label: 'Tall Wetland Crane Bird',
        scene: 'bird-crane',
        anchors: ['marsh', 'pond', 'feathers', 'wetland'],
        nextLikely: ['waded', 'flapped', 'nested'],
        nextSecond: ['fished', 'soared', 'perched'],
      },
      B: {
        label: 'Yellow Construction Crane',
        scene: 'build-crane',
        anchors: ['girder', 'hardhat', 'skyscraper', 'steel'],
        nextLikely: ['hoisted', 'lifted', 'swiveled'],
        nextSecond: ['lowered', 'hauled', 'beamed'],
      },
    },
    frames: [
      (subj, anchor) => ['Above', 'the', anchor, subj, 'spotted', 'a', 'tall', 'crane'],
      (subj, anchor) => ['Near', 'the', anchor, subj, 'watched', 'the', 'crane'],
      (subj, anchor) => ['Right', 'by', 'the', anchor, subj, 'sketched', 'a', 'crane'],
      (subj, anchor) => ['Around', 'the', anchor, subj, 'pointed', 'as', 'the', 'crane'],
    ],
  },
  {
    word: 'pitcher',
    meanings: {
      A: {
        label: 'Baseball Mound Pitcher',
        scene: 'baseball-pitcher',
        anchors: ['infield', 'catcher', 'fastball', 'glove'],
        nextLikely: ['threw', 'wound-up', 'hurled'],
        nextSecond: ['tossed', 'aimed', 'pitched'],
      },
      B: {
        label: 'Glass Lemonade Pitcher',
        scene: 'juice-pitcher',
        anchors: ['lemonade', 'kitchen', 'picnic', 'ice-cubes'],
        nextLikely: ['poured', 'chilled', 'brimmed'],
        nextSecond: ['filled', 'dripped', 'served'],
      },
    },
    frames: [
      (subj, anchor) => ['At', 'the', anchor, subj, 'watched', 'the', 'pitcher'],
      (subj, anchor) => ['Near', 'the', anchor, subj, 'cheered', 'as', 'the', 'pitcher'],
      (subj, anchor) => ['Beside', 'the', anchor, subj, 'saw', 'the', 'pitcher'],
      (subj, anchor) => ['With', 'the', anchor, 'set', subj, 'helped', 'the', 'pitcher'],
    ],
  },
  {
    word: 'light',
    meanings: {
      A: {
        label: 'Bright Glowing Light',
        scene: 'glow-light',
        anchors: ['lantern', 'lighthouse', 'sunset', 'flashlight'],
        nextLikely: ['shone', 'glowed', 'beamed'],
        nextSecond: ['sparkled', 'flickered', 'blazed'],
      },
      B: {
        label: 'Feather-Light Weight',
        scene: 'feather-light',
        anchors: ['feather', 'balloon', 'scale', 'backpack'],
        nextLikely: ['floated', 'drifted', 'lifted'],
        nextSecond: ['bounced', 'hovered', 'soared'],
      },
    },
    frames: [
      (subj, anchor) => ['Holding', 'the', anchor, subj, 'saw', 'how', 'the', 'light'],
      (subj, anchor) => ['Testing', 'the', anchor, subj, 'noticed', 'that', 'light'],
      (subj, anchor) => ['Near', 'the', anchor, subj, 'checked', 'why', 'so', 'light'],
      (subj, anchor) => ['With', 'one', anchor, subj, 'found', 'the', 'light'],
    ],
  },
  {
    word: 'ring',
    meanings: {
      A: {
        label: 'Bell Chime Ring',
        scene: 'bell-ring',
        anchors: ['doorbell', 'schoolbell', 'chime', 'telephone'],
        nextLikely: ['chimed', 'echoed', 'jangled'],
        nextSecond: ['sounded', 'buzzed', 'pealed'],
      },
      B: {
        label: 'Golden Circle Ring',
        scene: 'gold-ring',
        anchors: ['jewel', 'Saturn', 'treasure', 'crown'],
        nextLikely: ['sparkled', 'gleamed', 'circled'],
        nextSecond: ['shimmered', 'orbited', 'glinted'],
      },
    },
    frames: [
      (subj, anchor) => ['Around', 'the', anchor, subj, 'noticed', 'the', 'ring'],
      (subj, anchor) => ['Near', 'the', anchor, subj, 'waited', 'as', 'the', 'ring'],
      (subj, anchor) => ['Beside', 'the', anchor, subj, 'admired', 'the', 'ring'],
      (subj, anchor) => ['By', 'the', anchor, subj, 'found', 'that', 'the', 'ring'],
    ],
  },
  {
    word: 'seal',
    meanings: {
      A: {
        label: 'Playful Ocean Seal',
        scene: 'ocean-seal',
        anchors: ['ocean', 'glacier', 'kelp', 'flipper'],
        nextLikely: ['splashed', 'barked', 'dived'],
        nextSecond: ['clapped', 'swam', 'balanced'],
      },
      B: {
        label: 'Wax Envelope Seal',
        scene: 'wax-seal',
        anchors: ['envelope', 'postcard', 'wax', 'stamp'],
        nextLikely: ['closed', 'stamped', 'locked'],
        nextSecond: ['secured', 'pressed', 'sealed'],
      },
    },
    frames: [
      (subj, anchor) => ['Near', 'the', anchor, subj, 'inspected', 'the', 'seal'],
      (subj, anchor) => ['Beside', 'the', anchor, subj, 'watched', 'how', 'the', 'seal'],
      (subj, anchor) => ['With', 'the', anchor, 'ready', subj, 'checked', 'the', 'seal'],
      (subj, anchor) => ['Right', 'by', 'the', anchor, subj, 'spotted', 'a', 'seal'],
    ],
  },
  {
    word: 'jam',
    meanings: {
      A: {
        label: 'Sweet Berry Jam',
        scene: 'berry-jam',
        anchors: ['toast', 'strawberry', 'jar', 'breakfast'],
        nextLikely: ['spread', 'dripped', 'sweetened'],
        nextSecond: ['oozed', 'coated', 'sparkled'],
      },
      B: {
        label: 'Traffic or Music Jam',
        scene: 'band-jam',
        anchors: ['guitars', 'stage', 'drummer', 'band'],
        nextLikely: ['grooved', 'rocked', 'echoed'],
        nextSecond: ['boomed', 'swung', 'rolled'],
      },
    },
    frames: [
      (subj, anchor) => ['Near', 'the', anchor, subj, 'loved', 'how', 'the', 'jam'],
      (subj, anchor) => ['At', 'the', anchor, subj, 'cheered', 'as', 'the', 'jam'],
      (subj, anchor) => ['Beside', 'the', anchor, subj, 'watched', 'the', 'jam'],
      (subj, anchor) => ['With', 'the', anchor, 'out', subj, 'enjoyed', 'the', 'jam'],
    ],
  },
  {
    word: 'rock',
    meanings: {
      A: {
        label: 'Canyon Granite Rock',
        scene: 'granite-rock',
        anchors: ['canyon', 'mountain', 'fossil', 'geologist'],
        nextLikely: ['tumbled', 'sparkled', 'crumbled'],
        nextSecond: ['balanced', 'layered', 'gleamed'],
      },
      B: {
        label: 'Gentle Cradle Rock',
        scene: 'chair-rock',
        anchors: ['cradle', 'hammock', 'porch-chair', 'lullaby'],
        nextLikely: ['swayed', 'creaked', 'soothed'],
        nextSecond: ['tilted', 'swung', 'calmed'],
      },
    },
    frames: [
      (subj, anchor) => ['By', 'the', anchor, subj, 'saw', 'the', 'rock'],
      (subj, anchor) => ['Near', 'the', anchor, subj, 'felt', 'how', 'it', 'rock'],
      (subj, anchor) => ['Beside', 'the', anchor, subj, 'watched', 'the', 'rock'],
      (subj, anchor) => ['Close', 'to', 'the', anchor, subj, 'studied', 'the', 'rock'],
    ],
  },
  {
    word: 'wave',
    meanings: {
      A: {
        label: 'Surging Ocean Wave',
        scene: 'ocean-wave',
        anchors: ['surfboard', 'beach', 'tide', 'seashell'],
        nextLikely: ['crashed', 'foamed', 'crested'],
        nextSecond: ['curled', 'splashed', 'rolled'],
      },
      B: {
        label: 'Friendly Hand Wave',
        scene: 'hand-wave',
        anchors: ['parade', 'neighbor', 'goodbye', 'greeting'],
        nextLikely: ['welcomed', 'beckoned', 'cheered'],
        nextSecond: ['signaled', 'greeted', 'smiled'],
      },
    },
    frames: [
      (subj, anchor) => ['At', 'the', anchor, subj, 'saw', 'a', 'big', 'wave'],
      (subj, anchor) => ['Near', 'the', anchor, subj, 'smiled', 'as', 'the', 'wave'],
      (subj, anchor) => ['From', 'the', anchor, subj, 'spotted', 'a', 'wave'],
      (subj, anchor) => ['Beside', 'the', anchor, subj, 'watched', 'the', 'wave'],
    ],
  },
];

const HOMOGRAPH_SUBJECTS = ['Mia', 'Leo', 'Tumble', 'Pebble', 'Wren', 'Sam'];

// 40 Sub-word Morphology Families (prefix + root + suffix splits)
const MORPHOLOGY_FAMILIES = [
  { prefix: 'un-', root: 'lock', suffix: '-ed', missing: 'prefix', distractors: ['re-', 'pre-', 'mis-'], clue: 'opened the stuck treasure chest', domain: 'workshop' },
  { prefix: 'un-', root: 'lock', suffix: '-ed', missing: 'suffix', distractors: ['-ing', '-ful', '-less'], clue: 'yesterday she already opened it', domain: 'workshop' },
  { prefix: '', root: 'care', suffix: '-ful', missing: 'suffix', distractors: ['-less', '-er', '-ed'], clue: 'carried the glass jar very safely', domain: 'kitchen' },
  { prefix: '', root: 'care', suffix: '-less', missing: 'suffix', distractors: ['-ful', '-ing', '-est'], clue: 'dropped paint without looking', domain: 'workshop' },
  { prefix: 're-', root: 'build', suffix: '-ing', missing: 'prefix', distractors: ['un-', 'dis-', 'mis-'], clue: 'putting the fallen tower back together again', domain: 'workshop' },
  { prefix: 're-', root: 'build', suffix: '-ing', missing: 'suffix', distractors: ['-ed', '-ful', '-ness'], clue: 'is right now working on the fort', domain: 'forest' },
  { prefix: '', root: 'play', suffix: '-er', missing: 'suffix', distractors: ['-ed', '-less', '-ly'], clue: 'the teammate who scored the goal', domain: 'music' },
  { prefix: '', root: 'play', suffix: '-ful', missing: 'suffix', distractors: ['-less', '-er', '-ed'], clue: 'a bouncy puppy full of games', domain: 'forest' },
  { prefix: 'un-', root: 'pack', suffix: '-ed', missing: 'prefix', distractors: ['re-', 'pre-', 'over-'], clue: 'took snacks out of the camp bag', domain: 'forest' },
  { prefix: 're-', root: 'pack', suffix: '-ed', missing: 'prefix', distractors: ['un-', 'mis-', 'dis-'], clue: 'folded the bag neatly a second time', domain: 'space' },
  { prefix: '', root: 'help', suffix: '-ful', missing: 'suffix', distractors: ['-less', '-est', '-ly'], clue: 'a friendly robot always ready to assist', domain: 'workshop' },
  { prefix: 're-', root: 'paint', suffix: '-ing', missing: 'prefix', distractors: ['un-', 'mis-', 'dis-'], clue: 'adding a fresh coat of color again', domain: 'garden' },
  { prefix: '', root: 'kind', suffix: '-ness', missing: 'suffix', distractors: ['-ful', '-er', '-ing'], clue: 'sharing cookies showed warm', domain: 'kitchen' },
  { prefix: '', root: 'fear', suffix: '-less', missing: 'suffix', distractors: ['-ful', '-ing', '-ed'], clue: 'the astronaut explored without any worry', domain: 'space' },
  { prefix: 'pre-', root: 'heat', suffix: '-ed', missing: 'prefix', distractors: ['un-', 'mis-', 'dis-'], clue: 'warmed the oven before baking', domain: 'kitchen' },
  { prefix: 'mis-', root: 'place', suffix: '-ed', missing: 'prefix', distractors: ['re-', 'pre-', 'un-'], clue: 'put the compass in the wrong pocket', domain: 'desert' },
  { prefix: 'dis-', root: 'agree', suffix: '-ing', missing: 'prefix', distractors: ['re-', 'pre-', 'over-'], clue: 'the two explorers had opposite ideas', domain: 'dino' },
  { prefix: 'over-', root: 'flow', suffix: '-ed', missing: 'prefix', distractors: ['un-', 'pre-', 'mis-'], clue: 'too much water spilled past the rim', domain: 'ocean' },
  { prefix: '', root: 'bright', suffix: '-est', missing: 'suffix', distractors: ['-ly', '-less', '-ing'], clue: 'the single shiniest star in the whole sky', domain: 'space' },
  { prefix: '', root: 'quick', suffix: '-ly', missing: 'suffix', distractors: ['-ness', '-ful', '-er'], clue: 'the cheetah sprinted in a fast way', domain: 'desert' },
  { prefix: 're-', root: 'cycle', suffix: '-ed', missing: 'prefix', distractors: ['un-', 'mis-', 'pre-'], clue: 'turned old paper into new notebooks', domain: 'garden' },
  { prefix: 'un-', root: 'zip', suffix: '-ed', missing: 'prefix', distractors: ['re-', 'pre-', 'mis-'], clue: 'opened up the cozy winter jacket', domain: 'arctic' },
  { prefix: '', root: 'wonder', suffix: '-ful', missing: 'suffix', distractors: ['-less', '-er', '-ly'], clue: 'a glowing aurora full of awe', domain: 'arctic' },
  { prefix: '', root: 'teach', suffix: '-er', missing: 'suffix', distractors: ['-ful', '-less', '-ly'], clue: 'the person who guides the classroom', domain: 'music' },
  { prefix: 'un-', root: 'tie', suffix: '-ing', missing: 'prefix', distractors: ['re-', 'pre-', 'over-'], clue: 'loosening the knot on the boat rope', domain: 'ocean' },
  { prefix: 're-', root: 'write', suffix: '-ing', missing: 'prefix', distractors: ['un-', 'dis-', 'mis-'], clue: 'drafting the poem a second time', domain: 'music' },
  { prefix: '', root: 'cheer', suffix: '-ful', missing: 'suffix', distractors: ['-less', '-ed', '-er'], clue: 'singing a happy sunny morning song', domain: 'garden' },
  { prefix: '', root: 'color', suffix: '-ful', missing: 'suffix', distractors: ['-less', '-er', '-ly'], clue: 'a coral reef bursting with bright hues', domain: 'ocean' },
  { prefix: 'pre-', root: 'view', suffix: '-ed', missing: 'prefix', distractors: ['un-', 'mis-', 'dis-'], clue: 'looked at the star map before the trip', domain: 'space' },
  { prefix: 'mis-', root: 'spell', suffix: '-ed', missing: 'prefix', distractors: ['re-', 'pre-', 'un-'], clue: 'typed two letters in the wrong order', domain: 'workshop' },
  { prefix: '', root: 'brave', suffix: '-ly', missing: 'suffix', distractors: ['-ful', '-er', '-ing'], clue: 'crossed the wobble bridge with courage', domain: 'dino' },
  { prefix: '', root: 'soft', suffix: '-ness', missing: 'suffix', distractors: ['-ful', '-er', '-ed'], clue: 'we felt the cozy cloud-like', domain: 'arctic' },
  { prefix: '', root: 'fast', suffix: '-er', missing: 'suffix', distractors: ['-ful', '-less', '-ness'], clue: 'the comet zoomed with more speed than before', domain: 'space' },
  { prefix: 'un-', root: 'fold', suffix: '-ed', missing: 'prefix', distractors: ['re-', 'pre-', 'mis-'], clue: 'opened the paper map wide flat', domain: 'desert' },
  { prefix: 're-', root: 'fill', suffix: '-ed', missing: 'prefix', distractors: ['un-', 'mis-', 'dis-'], clue: 'poured fresh water back into the canteen', domain: 'desert' },
  { prefix: '', root: 'hope', suffix: '-ful', missing: 'suffix', distractors: ['-less', '-er', '-ly'], clue: 'smiling while waiting for sprouts to grow', domain: 'garden' },
  { prefix: '', root: 'spot', suffix: '-less', missing: 'suffix', distractors: ['-ful', '-er', '-ly'], clue: 'cleaned the bakery counter without one crumb', domain: 'kitchen' },
  { prefix: 'un-', root: 'wrap', suffix: '-ed', missing: 'prefix', distractors: ['re-', 'pre-', 'over-'], clue: 'peeled ribbon off the birthday parcel', domain: 'kitchen' },
  { prefix: 're-', root: 'charge', suffix: '-ing', missing: 'prefix', distractors: ['un-', 'mis-', 'dis-'], clue: 'topping up the rover solar battery again', domain: 'space' },
  { prefix: '', root: 'sing', suffix: '-er', missing: 'suffix', distractors: ['-ful', '-less', '-ed'], clue: 'the bird performing on the stage', domain: 'music' },
];

const MORPH_FRAMES = [
  (subj, clue) => `${subj} ${clue}:`,
  (subj, clue) => `Watch how ${subj} ${clue}:`,
  (subj, clue) => `Story clue — ${subj} ${clue}:`,
];

// ============================================================================
// EXTENDED HARD TIER: TARGET-SCENE STEERING (Anchor Tokens + Temp + Repeat Shield)
// ============================================================================

const STEERING_PROFILES = [
  {
    id: 'calm-shield',
    label: 'Crisp & Focused',
    tempWindow: [0.3, 0.7],
    idealTemp: 0.5,
    requiresRepeatShield: true,
    loopProne: true,
    hint: 'Keep Surprise calm-to-mid (0.3–0.7) AND turn ON Repeat Shield to stop word loops!',
  },
  {
    id: 'balanced-spark',
    label: 'Balanced Spark',
    tempWindow: [0.45, 0.85],
    idealTemp: 0.65,
    requiresRepeatShield: true,
    loopProne: true,
    hint: 'Tune Surprise to the balanced zone (0.45–0.85) with Repeat Shield ON!',
  },
  {
    id: 'playful-glide',
    label: 'Creative Glide',
    tempWindow: [0.6, 1.0],
    idealTemp: 0.8,
    requiresRepeatShield: true,
    loopProne: true,
    hint: 'Dial Surprise into Creative Glide (0.6–1.0) — not wild nonsense — with Repeat Shield ON!',
  },
];

const STEERING_DOMAINS = [
  {
    id: 'space',
    label: 'Starlight Orbit',
    palette: ['#0f172a', '#1e3a5f', '#38bdf8'],
    settings: ['crater', 'station', 'nebula', 'moonbase', 'comet-tail'],
    actions: ['orbited', 'launched', 'scanned', 'glided'],
    props: ['telescope', 'rover', 'crystal', 'beacon'],
    loopWord: 'orbited',
    nonsense: ['wobbling', 'pickle', 'kazoo', 'supernova'],
  },
  {
    id: 'ocean',
    label: 'Coral Reef',
    palette: ['#082f49', '#0369a1', '#22d3ee'],
    settings: ['reef', 'lagoon', 'trench', 'tidepool', 'kelp-forest'],
    actions: ['dived', 'glided', 'splashed', 'drifted'],
    props: ['submarine', 'pearl', 'starfish', 'sonar'],
    loopWord: 'splashed',
    nonsense: ['purple', 'trombone', 'pancake', 'bubble'],
  },
  {
    id: 'forest',
    label: 'Pinewood Trail',
    palette: ['#14532d', '#166534', '#4ade80'],
    settings: ['clearing', 'redwood', 'meadow', 'creek', 'hollow'],
    actions: ['bounded', 'climbed', 'tracked', 'nested'],
    props: ['lantern', 'acorn', 'compass', 'campfire'],
    loopWord: 'ran',
    nonsense: ['soggy', 'waffle', 'umbrella', 'bongo'],
  },
  {
    id: 'kitchen',
    label: 'Sunny Bakery',
    palette: ['#78350f', '#b45309', '#fbbf24'],
    settings: ['bakery', 'pantry', 'counter', 'oven-hearth', 'café'],
    actions: ['whisked', 'baked', 'frosted', 'sizzled'],
    props: ['muffin', 'spatula', 'cinnamon', 'pretzel'],
    loopWord: 'stirred',
    nonsense: ['disco', 'slipper', 'meteor', 'snorkel'],
  },
  {
    id: 'dino',
    label: 'Fossil Valley',
    palette: ['#3f2e21', '#7c2d12', '#f97316'],
    settings: ['canyon', 'volcano', 'fern-valley', 'ridge', 'swamp'],
    actions: ['stomped', 'roared', 'unearthed', 'sprinted'],
    props: ['fossil', 'amber', 'footprint', 'fern'],
    loopWord: 'stomped',
    nonsense: ['marshmallow', 'teacup', 'snowplow', 'kazoo'],
  },
  {
    id: 'arctic',
    label: 'Aurora Glacier',
    palette: ['#1e3a8a', '#0284c7', '#bae6fd'],
    settings: ['glacier', 'igloo', 'ice-shelf', 'tundra', 'fjord'],
    actions: ['slid', 'mushed', 'shimmered', 'carved'],
    props: ['sled', 'aurora', 'iceberg', 'parka'],
    loopWord: 'slid',
    nonsense: ['cactus', 'taco', 'banjo', 'bubblegum'],
  },
  {
    id: 'workshop',
    label: 'Maker Bench',
    palette: ['#1f2937', '#374151', '#fb923c'],
    settings: ['foundry', 'bench', 'gear-tower', 'hangar', 'lab'],
    actions: ['bolted', 'wired', 'soldered', 'cranked'],
    props: ['windmill', 'gearbox', 'blueprint', 'wrench'],
    loopWord: 'clanked',
    nonsense: ['jellyfish', 'pickle', 'lollipop', 'pajama'],
  },
  {
    id: 'desert',
    label: 'Red-Rock Dunes',
    palette: ['#7c2d12', '#c2410c', '#fdba74'],
    settings: ['oasis', 'mesa', 'dune-ridge', 'canyon-arch', 'camp'],
    actions: ['trekked', 'mapped', 'guided', 'rested'],
    props: ['canteen', 'cactus', 'compass', 'lantern'],
    loopWord: 'walked',
    nonsense: ['penguin', 'waffle', 'submarine', 'kazoo'],
  },
  {
    id: 'garden',
    label: 'Meadow Greenhouse',
    palette: ['#14532d', '#15803d', '#a3e635'],
    settings: ['greenhouse', 'trellis', 'orchard', 'flowerbed', 'arbor'],
    actions: ['bloomed', 'pollinated', 'sprouted', 'watered'],
    props: ['sunflower', 'honeycomb', 'watering-can', 'tulip'],
    loopWord: 'buzzed',
    nonsense: ['asteroid', 'trombone', 'wrench', 'glacier'],
  },
  {
    id: 'music',
    label: 'Harmony Hall',
    palette: ['#312e81', '#4f46e5', '#c084fc'],
    settings: ['amphitheater', 'bandstand', 'balcony', 'studio', 'stage'],
    actions: ['strummed', 'conducted', 'harmonized', 'drummer-rolled'],
    props: ['violin', 'melody', 'trumpet', 'cymbal'],
    loopWord: 'tapped',
    nonsense: ['volcano', 'pickle', 'flipper', 'shovel'],
  },
];

/**
 * Deterministic steering simulator for Extended Hard mode.
 * Also used by `verifyRound()` to constructively prove solvability AND verify
 * that loop & nonsense failure modes behave realistically.
 */
export function simulateAutoWeave(round, chosenAnchors, temperature, repeatShield) {
  if (!round || round.mode !== 'steering') {
    return { status: 'invalid', outputTokens: [], reason: 'Not a steering round.' };
  }
  const temp = Number(temperature) || 0.6;
  const chosen = (chosenAnchors || []).filter(Boolean);
  const targetSet = new Set(round.solution.anchors);
  const matched = chosen.filter((a) => targetSet.has(a));
  const [minT, maxT] = round.tempWindow;

  // 1. Low temperature or loop-prone without Repeat Shield => Repetition Loop!
  if (!repeatShield && (temp <= 0.35 || (round.loopProne && temp <= maxT))) {
    const lw = round.loopWord || 'ran';
    return {
      status: 'loop',
      matchedCount: matched.length,
      outputTokens: ['the', round.subject, lw, lw, lw, lw],
      headline: 'Repetition Loop!',
      reason: `Without Repeat Shield, the model got stuck repeating "${lw} ${lw} ${lw}"! Turn Repeat Shield ON.`,
    };
  }

  // 2. High temperature => High-Temp Nonsense!
  if (temp > maxT + 0.001) {
    return {
      status: 'nonsense',
      matchedCount: matched.length,
      outputTokens: ['the', round.subject, ...round.nonsense],
      headline: 'High-Temp Nonsense!',
      reason: `Surprise (${temp.toFixed(2)}) is too wild! Dial Temperature below ${maxT.toFixed(2)}.`,
    };
  }

  // 3. Too low temperature => Stiff / Flat
  if (temp < minT - 0.001) {
    return {
      status: 'too-calm',
      matchedCount: matched.length,
      outputTokens: ['the', round.subject, 'sat', 'still', 'by', 'the', 'wall'],
      headline: 'Too Frozen!',
      reason: `Surprise (${temp.toFixed(2)}) is below ${minT.toFixed(2)} — raise Temperature into the sweet spot.`,
    };
  }

  // 4. Anchors check
  if (chosen.length < 3 || matched.length < 3) {
    return {
      status: 'off-target',
      matchedCount: matched.length,
      outputTokens: ['the', round.subject, 'wandered', 'near', chosen[0] || 'nowhere', 'with', chosen[1] || 'fog'],
      headline: `Off-Target Scene (${matched.length}/3 Anchors)`,
      reason: 'Snap all 3 anchor tokens that match the Target Scene Setting, Action, and Prop!',
    };
  }

  // 5. Success!
  const [setting, action, prop] = round.solution.anchors;
  return {
    status: 'success',
    matchedCount: 3,
    outputTokens: ['Near', 'the', setting, 'the', round.subject, action, 'with', 'a', prop],
    headline: 'Target Scene Woven!',
    reason: 'Perfect anchor tokens, balanced Temperature, and Repeat Shield stopped every loop!',
  };
}

/**
 * Compute live candidate distribution for Hard steering based on currently snapped anchors.
 */
export function steeringCandidatesFor(round, chosenAnchors) {
  const chosenSet = new Set(chosenAnchors || []);
  const [setting, action, prop] = round.solution.anchors;
  const matchCount = round.solution.anchors.filter((a) => chosenSet.has(a)).length;

  return [
    {
      text: prop,
      role: 'target',
      logit: 1.4 + matchCount * 1.15,
      note: 'Target Scene Prop',
    },
    {
      text: round.loopWord,
      role: 'loop',
      isLoopWord: true,
      logit: 3.3 - matchCount * 0.2,
      note: 'Loop Risk Word',
    },
    {
      text: round.decoyAnchors[0] || 'cloud',
      role: 'decoy',
      logit: 2.5 - matchCount * 0.55,
      note: 'Decoy Drift',
    },
    {
      text: round.nonsense[1] || 'pickle',
      role: 'wildcard',
      logit: 0.45,
      note: 'Wild Nonsense',
    },
  ];
}

// ============================================================================
// MAIN ROUND GENERATOR
// ============================================================================

export function generateRound({ rng: rawRng, tier = 'core', mastery = 0.3, roundNumber = 1 } = {}) {
  const rng = rawRng || createRng(`token-loom:${tier}:${roundNumber}`);

  if (tier === 'core') {
    return generateCoreRound(rng, mastery, roundNumber);
  }
  if (tier === 'medium') {
    const useHomograph = roundNumber % 2 === 1 ? rng.chance(0.55) : rng.chance(0.45);
    return useHomograph
      ? generateHomographRound(rng, mastery, roundNumber)
      : generateMorphologyRound(rng, mastery, roundNumber);
  }
  return generateSteeringRound(rng, mastery, roundNumber);
}

function generateCoreRound(rng, mastery, roundNumber) {
  const domain = rng.pick(CORE_DOMAINS);
  const subject = rng.pick(domain.subjects);
  const adj = rng.pick(CORE_ADJECTIVES);
  const frameIdx = rng.int(0, domain.frames.length - 1);
  const frame = domain.frames[frameIdx];

  const likelyWord = rng.pick(frame.likely);
  const secondWord = rng.pick(frame.second.filter((w) => w !== likelyWord));
  const mildWord = rng.pick(frame.mild.filter((w) => w !== likelyWord && w !== secondWord));
  const wildObj = rng.pick(
    WILDCARD_TWISTS.filter(
      (w) => w.text !== likelyWord && w.text !== secondWord && w.text !== mildWord
    )
  );

  // Alternate missions cleanly so kids experience Emerald likely, Amber wildcards, AND Temperature slider!
  const goals = ['pick-likely', 'pick-wildcard', 'temp-weave'];
  const goal = goals[(roundNumber + rng.int(0, 2)) % goals.length];
  const initialTemp =
    goal === 'pick-wildcard' ? 0.85 : goal === 'temp-weave' ? 1.15 : 0.45;

  const stemWords = frame.stem(adj, subject);
  const promptTokens = stemWords.map((w) => makeTokenBrick(w, 'word'));

  const candidates = [
    { text: likelyWord, role: 'likely', logit: 4.35, tokenId: tokenIdFor(likelyWord), prop: likelyWord },
    { text: secondWord, role: 'second', logit: 3.1, tokenId: tokenIdFor(secondWord), prop: secondWord },
    { text: mildWord, role: 'mild', logit: 1.85, tokenId: tokenIdFor(mildWord), prop: mildWord },
    { text: wildObj.text, role: 'wildcard', logit: 0.45, tokenId: tokenIdFor(wildObj.text), prop: wildObj.prop, funny: wildObj.funny },
  ];

  const targetWord = goal === 'pick-wildcard' ? wildObj.text : likelyWord;
  const tempGoalRange = goal === 'temp-weave' ? [0.1, 0.45] : null;

  const missionPrompt =
    goal === 'pick-likely'
      ? 'Pick the Emerald high-probability next word that fits the scene!'
      : goal === 'pick-wildcard'
        ? 'Spot the funny Amber wildcard twist at the bottom of the meter!'
        : 'Dial Surprise down to Calm (0.1–0.45) and press Auto-Weave for a steady prediction!';

  const signature = `core:${domain.id}:${adj}:${subject}:f${frameIdx}:${likelyWord}:${wildObj.text}:${goal}`;

  return {
    signature,
    tier: 'core',
    mode: 'core',
    goal,
    domainId: domain.id,
    domainLabel: domain.label,
    palette: domain.palette,
    subject,
    adjective: adj,
    promptTokens,
    candidates,
    targetWord,
    tempGoalRange,
    initialTemp,
    lockedClicks: false,
    missionPrompt,
    masteryHint: mastery > 0.6 ? 'Notice how sliding Surprise flattens or sharpens the 4 probability bars.' : 'Higher bars mean the AI thinks that token fits best.',
  };
}

function generateHomographRound(rng, mastery, roundNumber) {
  const homo = rng.pick(HOMOGRAPHS);
  const targetMeaningKey = rng.chance(0.5) ? 'A' : 'B';
  const startMeaningKey = targetMeaningKey === 'A' ? 'B' : 'A';
  const targetMeaning = homo.meanings[targetMeaningKey];
  const startMeaning = homo.meanings[startMeaningKey];

  const subj = rng.pick(HOMOGRAPH_SUBJECTS);
  const frameIdx = rng.int(0, homo.frames.length - 1);
  const startAnchor = rng.pick(startMeaning.anchors);
  const targetAnchor = rng.pick(targetMeaning.anchors);

  const targetTop = rng.pick(targetMeaning.nextLikely);
  const targetAlt = rng.pick(targetMeaning.nextSecond);
  const startTop = rng.pick(startMeaning.nextLikely);
  const wildObj = rng.pick(WILDCARD_TWISTS);

  const frameWords = homo.frames[frameIdx](subj, startAnchor);
  const anchorIndex = frameWords.indexOf(startAnchor);

  const promptTokens = frameWords.map((w, idx) =>
    makeTokenBrick(
      w,
      idx === anchorIndex ? 'context-anchor' : w === homo.word ? 'homograph' : 'word'
    )
  );

  // Two logit profiles: when context is startMeaningKey vs targetMeaningKey
  const candidatesByMeaning = {
    [startMeaningKey]: [
      { text: startTop, role: 'likely', logit: 4.4, tokenId: tokenIdFor(startTop) },
      { text: targetTop, role: 'other-meaning', logit: 1.35, tokenId: tokenIdFor(targetTop) },
      { text: targetAlt, role: 'other-alt', logit: 1.0, tokenId: tokenIdFor(targetAlt) },
      { text: wildObj.text, role: 'wildcard', logit: 0.35, tokenId: tokenIdFor(wildObj.text) },
    ],
    [targetMeaningKey]: [
      { text: targetTop, role: 'likely', logit: 4.45, tokenId: tokenIdFor(targetTop) },
      { text: targetAlt, role: 'second', logit: 3.05, tokenId: tokenIdFor(targetAlt) },
      { text: startTop, role: 'other-meaning', logit: 1.15, tokenId: tokenIdFor(startTop) },
      { text: wildObj.text, role: 'wildcard', logit: 0.35, tokenId: tokenIdFor(wildObj.text) },
    ],
  };

  const signature = `med:homo:${homo.word}:${targetMeaningKey}:${subj}:f${frameIdx}:${startAnchor}:${targetAnchor}:${targetTop}`;

  return {
    signature,
    tier: 'medium',
    mode: 'homograph',
    homographWord: homo.word,
    domainId: 'homograph',
    domainLabel: `Context Shift: "${homo.word}"`,
    palette: ['#1e1b4b', '#312e81', '#38bdf8'],
    subject: subj,
    promptTokens,
    anchorIndex,
    startMeaningKey,
    targetMeaningKey,
    meanings: {
      [startMeaningKey]: {
        key: startMeaningKey,
        label: startMeaning.label,
        scene: startMeaning.scene,
        anchor: startAnchor,
      },
      [targetMeaningKey]: {
        key: targetMeaningKey,
        label: targetMeaning.label,
        scene: targetMeaning.scene,
        anchor: targetAnchor,
      },
    },
    candidatesByMeaning,
    targetWord: targetTop,
    initialTemp: 0.55,
    lockedClicks: false,
    missionPrompt: `Click the glowing context brick ("${startAnchor}") to switch to "${targetAnchor}" (${targetMeaning.label}), then weave the new Emerald next word!`,
    masteryHint: 'One word earlier in a sentence can completely flip the AI probability bars!',
  };
}

function generateMorphologyRound(rng, mastery, roundNumber) {
  const fam = rng.pick(MORPHOLOGY_FAMILIES);
  const subj = rng.pick(HOMOGRAPH_SUBJECTS);
  const frameIdx = rng.int(0, MORPH_FRAMES.length - 1);
  const introLine = MORPH_FRAMES[frameIdx](subj, fam.clue);
  const domain = CORE_DOMAINS.find((d) => d.id === fam.domain) || CORE_DOMAINS[0];

  const targetPiece = fam.missing === 'prefix' ? fam.prefix : fam.suffix;
  const distractors = rng.shuffle(fam.distractors).slice(0, 3);

  const candidates = [
    { text: targetPiece, role: 'likely', logit: 4.4, tokenId: tokenIdFor(targetPiece) },
    { text: distractors[0], role: 'second', logit: 2.35, tokenId: tokenIdFor(distractors[0]) },
    { text: distractors[1], role: 'mild', logit: 1.45, tokenId: tokenIdFor(distractors[1]) },
    { text: distractors[2], role: 'wildcard', logit: 0.55, tokenId: tokenIdFor(distractors[2]) },
  ];

  // Build sub-word morphology track bricks
  const morphSlots = [];
  if (fam.prefix) {
    morphSlots.push(
      fam.missing === 'prefix'
        ? { slot: 'prefix', blank: true, text: '???', kind: 'prefix' }
        : makeTokenBrick(fam.prefix, 'prefix')
    );
  }
  morphSlots.push(makeTokenBrick(fam.root, 'root'));
  if (fam.suffix) {
    morphSlots.push(
      fam.missing === 'suffix'
        ? { slot: 'suffix', blank: true, text: '???', kind: 'suffix' }
        : makeTokenBrick(fam.suffix, 'suffix')
    );
  }

  const assembledWord = `${fam.prefix.replace('-', '')}${fam.root}${fam.suffix.replace('-', '')}`;
  const promptTokens = introLine.split(/\s+/).map((w) => makeTokenBrick(w, 'word'));

  const signature = `med:morph:${fam.prefix}${fam.root}${fam.suffix}:${fam.missing}:${subj}:f${frameIdx}:${distractors[0]}`;

  return {
    signature,
    tier: 'medium',
    mode: 'morphology',
    domainId: domain.id,
    domainLabel: `Sub-Word Bricks: ${fam.root}`,
    palette: domain.palette,
    subject: subj,
    introLine,
    promptTokens,
    morphSlots,
    missingPart: fam.missing,
    assembledWord,
    targetWord: targetPiece,
    candidates,
    initialTemp: 0.5,
    lockedClicks: false,
    missionPrompt: `Snap the missing ${fam.missing} token brick onto root "${fam.root}" to match the clue!`,
    masteryHint: 'LLMs split long words into reusable prefix, root, and suffix tokens with their own IDs.',
  };
}

function generateSteeringRound(rng, mastery, roundNumber) {
  const domain = rng.pick(STEERING_DOMAINS);
  const setting = rng.pick(domain.settings);
  const action = rng.pick(domain.actions);
  const prop = rng.pick(domain.props);
  const profile = rng.pick(STEERING_PROFILES);
  const subj = rng.pick(
    (CORE_DOMAINS.find((d) => d.id === domain.id)?.subjects) || ['explorer', 'robot', 'fox']
  );

  // Pick 3 decoy anchors from OTHER domains so they clearly drift off-target
  const otherDomains = rng.shuffle(STEERING_DOMAINS.filter((d) => d.id !== domain.id)).slice(0, 3);
  const decoyAnchors = [
    rng.pick(otherDomains[0].settings),
    rng.pick(otherDomains[1].actions),
    rng.pick(otherDomains[2].props),
  ].filter((w) => w !== setting && w !== action && w !== prop);

  const solutionAnchors = [setting, action, prop];
  const anchorBank = rng.shuffle([
    ...solutionAnchors.map((w, idx) => ({
      text: w,
      category: idx === 0 ? 'Setting' : idx === 1 ? 'Action' : 'Prop',
      tokenId: tokenIdFor(w),
      onTarget: true,
    })),
    ...decoyAnchors.map((w, idx) => ({
      text: w,
      category: idx === 0 ? 'Setting' : idx === 1 ? 'Action' : 'Prop',
      tokenId: tokenIdFor(w),
      onTarget: false,
    })),
  ]);

  const signature = `hard:steer:${domain.id}:${subj}:${setting}:${action}:${prop}:${profile.id}:${decoyAnchors[0]}`;

  return {
    signature,
    tier: 'hard',
    mode: 'steering',
    domainId: domain.id,
    domainLabel: domain.label,
    palette: domain.palette,
    subject: subj,
    targetAttributes: [
      { key: 'Setting', value: setting },
      { key: 'Action', value: action },
      { key: 'Prop', value: prop },
    ],
    anchorBank,
    decoyAnchors,
    loopWord: domain.loopWord,
    nonsense: domain.nonsense,
    tempWindow: profile.tempWindow,
    profileLabel: profile.label,
    loopProne: profile.loopProne,
    requiresRepeatShield: profile.requiresRepeatShield,
    initialTemp: 1.25, // starts too wild (or loop prone) so kid must tune it!
    initialRepeatShield: false,
    lockedClicks: true,
    solution: {
      anchors: solutionAnchors,
      idealTemp: profile.idealTemp,
      repeatShield: profile.requiresRepeatShield,
    },
    missionPrompt: `Direct clicks are LOCKED! Snap 3 anchor tokens for the Target Scene, tune Surprise (${profile.tempWindow[0]}–${profile.tempWindow[1]}), enable Repeat Shield, and press Auto-Weave!`,
    masteryHint: profile.hint,
  };
}

// ============================================================================
// CONSTRUCTIVE VERIFIER (< 1ms)
// ============================================================================

export function verifyRound(round) {
  if (!round || typeof round !== 'object' || !round.signature) return false;

  if (round.mode === 'core') {
    if (!Array.isArray(round.candidates) || round.candidates.length !== 4) return false;
    const words = new Set(round.candidates.map((c) => c.text));
    if (words.size !== 4) return false;
    if (!words.has(round.targetWord)) return false;
    const dist = computeSoftmax(round.candidates, 0.4);
    const sum = dist.reduce((a, c) => a + c.prob, 0);
    if (Math.abs(sum - 1) > 0.001) return false;
    // Calm softmax must clearly favor the likely candidate
    const top = [...dist].sort((a, b) => b.prob - a.prob)[0];
    if (round.goal !== 'pick-wildcard' && top.text !== round.targetWord) return false;
    return true;
  }

  if (round.mode === 'homograph') {
    const startDist = computeSoftmax(round.candidatesByMeaning[round.startMeaningKey], 0.45);
    const targetDist = computeSoftmax(round.candidatesByMeaning[round.targetMeaningKey], 0.45);
    const topStart = [...startDist].sort((a, b) => b.prob - a.prob)[0]?.text;
    const topTarget = [...targetDist].sort((a, b) => b.prob - a.prob)[0]?.text;
    if (!topStart || !topTarget || topStart === topTarget) return false;
    if (topTarget !== round.targetWord) return false;
    if (round.anchorIndex < 0 || round.anchorIndex >= round.promptTokens.length) return false;
    return true;
  }

  if (round.mode === 'morphology') {
    if (!Array.isArray(round.morphSlots) || round.morphSlots.length < 2) return false;
    if (!round.morphSlots.some((s) => s.blank)) return false;
    const dist = computeSoftmax(round.candidates, 0.45);
    const top = [...dist].sort((a, b) => b.prob - a.prob)[0];
    if (!top || top.text !== round.targetWord) return false;
    const words = new Set(round.candidates.map((c) => c.text));
    return words.size === 4;
  }

  if (round.mode === 'steering') {
    if (!round.lockedClicks) return false;
    if (!round.solution || round.solution.anchors.length !== 3) return false;
    const bankTexts = new Set(round.anchorBank.map((a) => a.text));
    if (bankTexts.size < 6) return false;
    for (const a of round.solution.anchors) {
      if (!bankTexts.has(a)) return false;
    }
    const winRes = simulateAutoWeave(
      round,
      round.solution.anchors,
      round.solution.idealTemp,
      round.solution.repeatShield
    );
    if (winRes.status !== 'success') return false;
    const loopRes = simulateAutoWeave(round, round.solution.anchors, 0.2, false);
    if (loopRes.status !== 'loop') return false;
    const wildRes = simulateAutoWeave(round, round.solution.anchors, 1.4, true);
    if (wildRes.status !== 'nonsense') return false;
    return true;
  }

  return false;
}
