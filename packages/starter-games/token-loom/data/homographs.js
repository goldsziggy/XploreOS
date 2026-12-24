/**
 * Next-Word Loom — 12 Live Context-Shift Homographs (Medium Tier)
 */

export const HOMOGRAPH_SUBJECTS = ['Mia', 'Leo', 'Tumble', 'Pebble', 'Wren', 'Sam'];

export const HOMOGRAPHS = [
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
