/**
 * Next-Word Loom — Core Domain Engine Data
 * 10 Domains x 6 Subjects x 8 Adjectives x 4 Frames + Wildcard Twists.
 */

export const CORE_ADJECTIVES = [
  'brave', 'shiny', 'curious', 'sleepy', 'tiny', 'clever', 'bouncy', 'golden',
];

export const WILDCARD_TWISTS = [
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

export const CORE_DOMAINS = [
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
