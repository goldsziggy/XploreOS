/**
 * Professor Hoot's Silly Spell-O-Matic — Pure Procedural Phonics & Morphology Generator (v0.5)
 * 340+ categorized words across Core (CVC/short vowels), Medium (blends/digraphs/CVCE silent-E),
 * and Extended Hard (vowel teams, R-controlled vowels, 2-syllable compounds & affixes).
 * Zero DOM / browser globals: directly importable by Node.js tests and browser UI.
 */

import { createRng } from '../_sdk/procedural-director.js';

// Compact tuple formats:
// Core CVC: [word, emoji, hint]
const CORE_CVC_RAW = [
  // Short A (26)
  ['CAT', '🐱', 'A purring furry pet'],
  ['BAT', '🦇', 'A flying nighttime creature'],
  ['HAT', '🎩', 'You wear this on your head'],
  ['MAT', '🧶', 'Wipe your shoes on this'],
  ['RAT', '🐀', 'A whiskered little rodent'],
  ['SAT', '🪑', 'Rested down on a chair'],
  ['PAT', '👋', 'A gentle tap on the back'],
  ['VAN', '🚐', 'A big family ride with wheels'],
  ['MAN', '🧑', 'A grown-up person'],
  ['PAN', '🍳', 'Cook pancakes in this'],
  ['FAN', '🪭', 'Blows a cool breeze'],
  ['CAN', '🥫', 'A tin container of soup'],
  ['RAN', '🏃', 'Moved super fast on foot'],
  ['MAP', '🗺️', 'Shows where treasure hides'],
  ['CAP', '🧢', 'A sporty hat with a brim'],
  ['TAP', '🚰', 'Turn this for water'],
  ['NAP', '😴', 'A cozy afternoon snooze'],
  ['BAG', '🎒', 'Carry your snacks inside'],
  ['TAG', '🏷️', 'A fun chasing game'],
  ['WAG', '🐕', 'What a happy puppy tail does'],
  ['JAM', '🍓', 'Sweet berry spread on toast'],
  ['HAM', '🍖', 'Savory sandwich slice'],
  ['RAM', '🐏', 'A woolly mountain sheep'],
  ['DAD', '👨', 'A father in the family'],
  ['SAD', '😢', 'Feeling a little blue'],
  ['CAB', '🚕', 'A yellow city taxi'],
  // Short E (22)
  ['BED', '🛏️', 'A cozy place to sleep'],
  ['RED', '🔴', 'The color of a shiny apple'],
  ['FED', '🥣', 'Gave dinner to a hungry pet'],
  ['WED', '💍', 'Got married at a party'],
  ['HEN', '🐔', 'A farm bird that lays eggs'],
  ['PEN', '🖊️', 'Use this ink tool to write'],
  ['TEN', '🔟', 'The number after nine'],
  ['DEN', '🐻', 'A bear sleeps in this cave'],
  ['MEN', '👥', 'More than one grown-up man'],
  ['NET', '🥅', 'Catch butterflies or goals'],
  ['PET', '🐾', 'An animal friend at home'],
  ['JET', '✈️', 'A fast zooming airplane'],
  ['WET', '💧', 'Splashed with rainy water'],
  ['VET', '🩺', 'A doctor who helps animals'],
  ['SET', '🧩', 'A matching group of toys'],
  ['WEB', '🕸️', 'A spider spins this silk trap'],
  ['LEG', '🦵', 'Helps you jump and hop'],
  ['PEG', '📌', 'A wooden pin on the wall'],
  ['BEG', '🐶', 'Ask politely for a treat'],
  ['GEM', '💎', 'A sparkling treasure jewel'],
  ['HEM', '🧵', 'The folded bottom edge of a coat'],
  ['KEG', '🛢️', 'A small wooden barrel'],
  // Short I (24)
  ['PIG', '🐷', 'A pink oinking farm friend'],
  ['BIG', '🐘', 'Huge and giant in size'],
  ['DIG', '⛏️', 'Scoop dirt with a shovel'],
  ['WIG', '💇', 'Silly pretend hair'],
  ['FIG', '🫐', 'A sweet purple garden fruit'],
  ['PIN', '📍', 'A tiny pointy tack'],
  ['FIN', '🦈', 'Helps a fish steer underwater'],
  ['BIN', '🗑️', 'A box to tidy up toys'],
  ['WIN', '🏆', 'Take home first place'],
  ['TIN', '🥫', 'A shiny metal box'],
  ['SIT', '🪑', 'Take a seat on the bench'],
  ['HIT', '⚾', 'Swing the bat at the ball'],
  ['KIT', '🧰', 'A box of tools and supplies'],
  ['BIT', '🍪', 'Just a tiny nibble'],
  ['FIT', '👟', 'Matches the right size'],
  ['LIP', '👄', 'Part of your smiling mouth'],
  ['ZIP', '🧥', 'Close up a cozy jacket'],
  ['DIP', '🥣', 'Dunk a chip into salsa'],
  ['TIP', '⛰️', 'The very pointed top'],
  ['SIP', '🥤', 'Take a tiny drink'],
  ['SIX', '6️⃣', 'One more than five'],
  ['MIX', '🥣', 'Stir ingredients together'],
  ['FIX', '🔧', 'Repair something broken'],
  ['LID', '🫕', 'The top cover of a pot'],
  // Short O (24)
  ['DOG', '🐶', 'A loyal barking buddy'],
  ['LOG', '🪵', 'A fallen tree trunk'],
  ['FOG', '🌫️', 'A misty cloud near the ground'],
  ['JOG', '🏃', 'A slow bouncy run'],
  ['BOG', '🌿', 'A squishy muddy marsh'],
  ['HOT', '🔥', 'Warm like fresh cocoa'],
  ['POT', '🍲', 'Boil yummy soup inside'],
  ['DOT', '⚫', 'A tiny round spot'],
  ['COT', '🛏️', 'A small folding camp bed'],
  ['LOT', '🌟', 'A whole big bunch'],
  ['BOX', '📦', 'Pack toys in this cardboard cube'],
  ['FOX', '🦊', 'A clever orange forest critter'],
  ['MOP', '🧹', 'Swish soapy water on the floor'],
  ['TOP', '🪀', 'A spinning wooden toy'],
  ['HOP', '🐇', 'Jump up like a bunny'],
  ['POP', '🍿', 'The sound popcorn makes'],
  ['COP', '🚓', 'A friendly neighborhood officer'],
  ['COB', '🌽', 'The center of sweet corn'],
  ['JOB', '🛠️', 'A helpful task to do'],
  ['ROB', '🦝', 'Sneak snacks like a raccoon'],
  ['SOB', '😭', 'A big noisy cry'],
  ['POD', '🫛', 'Holds green garden peas'],
  ['ROD', '🎣', 'A pole used for fishing'],
  ['NOD', '🙂', 'Tip your head to say yes'],
  // Short U (24)
  ['BUG', '🐞', 'A tiny crawling garden critter'],
  ['MUG', '☕', 'A warm cocoa cup with a handle'],
  ['RUG', '🧶', 'A soft carpet on the floor'],
  ['HUG', '🤗', 'A warm squeeze with both arms'],
  ['JUG', '🫗', 'A big pitcher of lemonade'],
  ['TUG', '🪢', 'Give a rope a strong pull'],
  ['SUN', '☀️', 'Shines bright in the daytime sky'],
  ['BUN', '🍔', 'Soft bread around a burger'],
  ['RUN', '🏃', 'Dash across the playground'],
  ['FUN', '🎉', 'Having a super joyful time'],
  ['CUP', '🥤', 'Drink milk from this'],
  ['PUP', '🐶', 'A brand-new baby dog'],
  ['BUS', '🚌', 'Big yellow ride to school'],
  ['NUT', '🥜', 'A crunchy squirrel snack'],
  ['HUT', '🛖', 'A cozy little cabin'],
  ['CUT', '✂️', 'Snip paper with scissors'],
  ['GUM', '🫧', 'Chewy bubble treat'],
  ['HUM', '🎵', 'Sing a tune with closed lips'],
  ['SUM', '➕', 'The total when you add'],
  ['TUB', '🛁', 'Splash with bubbles at bath time'],
  ['CUB', '🐻', 'A playful baby bear'],
  ['SUB', '🚇', 'A long tasty sandwich or boat'],
  ['MUD', '🟤', 'Squishy wet garden dirt'],
  ['BUD', '🌷', 'A baby flower ready to bloom'],
];

// Medium: blends, digraphs, CVCE silent-E pairs
// Format for blends/digraphs: [word, targetChunk, category, emoji, hint]
const MEDIUM_BLENDS_DIGRAPHS_RAW = [
  // Consonant blends (45)
  ['FROG', 'FR', 'blend', '🐸', 'A bouncy green pond jumper'],
  ['FLAG', 'FL', 'blend', '🚩', 'Waves proudly in the breeze'],
  ['DRUM', 'DR', 'blend', '🥁', 'Bang a beat with sticks'],
  ['CRAB', 'CR', 'blend', '🦀', 'Walks sideways on the sandy beach'],
  ['STAR', 'ST', 'blend', '⭐', 'Twinkles high in the night sky'],
  ['STOP', 'ST', 'blend', '🛑', 'A red octagonal sign says halt'],
  ['STEP', 'ST', 'blend', '🪜', 'Climb up one stair at a time'],
  ['STEM', 'ST', 'blend', '🌱', 'Holds up a blooming flower'],
  ['SPOT', 'SP', 'blend', '🐾', 'A round freckle or polka dot'],
  ['SPIN', 'SP', 'blend', '🌀', 'Twirl round and round like a top'],
  ['SNAP', 'SN', 'blend', '🫰', 'Click your fingers to a rhythm'],
  ['SNUG', 'SN', 'blend', '🧣', 'Cozy and tucked in tight'],
  ['SLED', 'SL', 'blend', '🛷', 'Zoom down a snowy hill'],
  ['SLIP', 'SL', 'blend', '🍌', 'Slide on a sneaky banana peel'],
  ['SWIM', 'SW', 'blend', '🏊', 'Splash and kick in the pool'],
  ['SWAN', 'SW', 'blend', '🦢', 'A graceful white lake bird'],
  ['PLUM', 'PL', 'blend', '🫐', 'A juicy purple orchard fruit'],
  ['PLAN', 'PL', 'blend', '📋', 'A clever blueprint before you build'],
  ['PLUG', 'PL', 'blend', '🔌', 'Connects a lamp to the outlet'],
  ['CLAP', 'CL', 'blend', '👏', 'Cheer with both hands together'],
  ['CLIP', 'CL', 'blend', '📎', 'Holds papers together neatly'],
  ['CLUB', 'CL', 'blend', '🏕️', 'A friendly team with a clubhouse'],
  ['CLAM', 'CL', 'blend', '🐚', 'A sea creature inside two shells'],
  ['GLAD', 'GL', 'blend', '😄', 'Happy and smiling wide'],
  ['GLOW', 'GL', 'blend', '✨', 'Shine softly in the dark'],
  ['GRAB', 'GR', 'blend', '✊', 'Reach out and catch it fast'],
  ['GRIN', 'GR', 'blend', '😁', 'A huge toothy smile'],
  ['GRIP', 'GR', 'blend', '🤝', 'Hold on tight with your hand'],
  ['BRAG', 'BR', 'blend', '📣', 'Show off a big trophy'],
  ['BRIM', 'BR', 'blend', '👒', 'The shady edge around a hat'],
  ['TRIM', 'TR', 'blend', '✂️', 'Give the hedges a neat snip'],
  ['TRAP', 'TR', 'blend', '🪤', 'A clever gizmo to catch mice'],
  ['TRIP', 'TR', 'blend', '🧳', 'Pack bags for a fun journey'],
  ['TROT', 'TR', 'blend', '🐴', 'A bouncy pony pace'],
  ['DROP', 'DR', 'blend', '💧', 'A single splash of rain'],
  ['DRIP', 'DR', 'blend', '🚰', 'A leaky faucet goes plip-plop'],
  ['SKIP', 'SK', 'blend', '🏃', 'Hop and step down the sidewalk'],
  ['SKID', 'SK', 'blend', '🛞', 'Tire tracks on gravel'],
  ['SMOG', 'SM', 'blend', '🌫️', 'Foggy city air'],
  ['TWIG', 'TW', 'blend', '🌿', 'A tiny tree branch for a nest'],
  ['TWIN', 'TW', 'blend', '👯', 'Two matching siblings born together'],
  ['CRIB', 'CR', 'blend', '👶', 'A cozy bed for a baby'],
  ['CROP', 'CR', 'blend', '🌾', 'Rows of corn growing on a farm'],
  ['FLAT', 'FL', 'blend', '🥞', 'Smooth like a pancake'],
  ['FLIP', 'FL', 'blend', '🤸', 'Tumble head over heels'],
  // Digraphs sh/ch/th/wh/ck (32)
  ['SHIP', 'SH', 'digraph', '🚢', 'Sails across the blue ocean'],
  ['SHOP', 'SH', 'digraph', '🏪', 'A cozy neighborhood store'],
  ['SHED', 'SH', 'digraph', '🛖', 'Stores garden tools out back'],
  ['SHIN', 'SH', 'digraph', '🦵', 'The front of your lower leg'],
  ['SHUT', 'SH', 'digraph', '🚪', 'Close the door tightly'],
  ['FISH', 'SH', 'digraph', '🐟', 'Swims with scales and fins'],
  ['WISH', 'SH', 'digraph', '🌠', 'Make one when you see a shooting star'],
  ['DISH', 'SH', 'digraph', '🍽️', 'A plate for yummy dinner'],
  ['RUSH', 'SH', 'digraph', '💨', 'Hurry up super quick'],
  ['MASH', 'SH', 'digraph', '🥔', 'Squish warm potatoes with butter'],
  ['CHAT', 'CH', 'digraph', '💬', 'A friendly talk with pals'],
  ['CHIP', 'CH', 'digraph', '🥔', 'A crunchy potato snack'],
  ['CHIN', 'CH', 'digraph', '🙂', 'Right underneath your lower lip'],
  ['CHOP', 'CH', 'digraph', '🪓', 'Slice veggies on a board'],
  ['CHUG', 'CH', 'digraph', '🚂', 'The sound a steam train makes'],
  ['MUCH', 'CH', 'digraph', '📚', 'A big amount of something'],
  ['RICH', 'CH', 'digraph', '💰', 'Full of shiny treasure'],
  ['SUCH', 'CH', 'digraph', '🌈', 'So very wonderful'],
  ['THAT', 'TH', 'digraph', '👉', 'Pointing to something over there'],
  ['THIS', 'TH', 'digraph', '👇', 'Right here in front of you'],
  ['THEN', 'TH', 'digraph', '⏭️', 'What happens next in a story'],
  ['THEM', 'TH', 'digraph', '👫', 'That group of friends'],
  ['THIN', 'TH', 'digraph', '📄', 'Slim like a sheet of paper'],
  ['THUD', 'TH', 'digraph', '💥', 'A heavy bump sound'],
  ['MATH', 'TH', 'digraph', '🧮', 'Adding and solving number puzzles'],
  ['BATH', 'TH', 'digraph', '🛁', 'Bubble splash before bedtime'],
  ['PATH', 'TH', 'digraph', '🥾', 'A winding trail through the woods'],
  ['MOTH', 'TH', 'digraph', '🦋', 'A fuzzy nighttime flutterer'],
  ['WHEN', 'WH', 'digraph', '⏰', 'Question word about time'],
  ['WHIP', 'WH', 'digraph', '🧁', 'Fluff up creamy frosting'],
  ['WHIZ', 'WH', 'digraph', '⚡', 'Zoom past in a flash'],
  ['DUCK', 'CK', 'digraph', '🦆', 'Quacks and paddles on the pond'],
];

// CVCE Silent-E transformations (38 pairs -> 115 total Medium words!)
// Format: [baseWord, cvceWord, emoji, hint]
const MEDIUM_CVCE_RAW = [
  ['CAP', 'CAPE', '🦸', 'Magic-E turns a cap into a superhero CAPE'],
  ['KIT', 'KITE', '🪁', 'Magic-E turns a kit into a flying KITE'],
  ['HOP', 'HOPE', '🌟', 'Magic-E turns hop into a bright HOPE'],
  ['TAP', 'TAPE', '📼', 'Magic-E turns tap into sticky TAPE'],
  ['CAN', 'CANE', '🍬', 'Magic-E turns a can into a candy CANE'],
  ['MAN', 'MANE', '🦁', 'Magic-E turns man into a lion MANE'],
  ['PAN', 'PANE', '🪟', 'Magic-E turns a pan into a window PANE'],
  ['MAD', 'MADE', '🛠️', 'Magic-E turns mad into something you MADE'],
  ['RAT', 'RATE', '📊', 'Magic-E turns rat into a speed RATE'],
  ['HAT', 'HATE', '😤', 'Magic-E changes short a in hat to long a'],
  ['MAT', 'MATE', '🤝', 'Magic-E turns a mat into a ship MATE'],
  ['PLAN', 'PLANE', '✈️', 'Magic-E turns a plan into an air PLANE'],
  ['PIN', 'PINE', '🌲', 'Magic-E turns a pin into a tall PINE tree'],
  ['FIN', 'FINE', '👌', 'Magic-E turns a fin into feeling FINE'],
  ['BIT', 'BITE', '🍎', 'Magic-E turns a bit into a crunchy BITE'],
  ['HID', 'HIDE', '🙈', 'Magic-E turns hid into HIDE and seek'],
  ['RID', 'RIDE', '🚲', 'Magic-E turns rid into a bicycle RIDE'],
  ['DIM', 'DIME', '🪙', 'Magic-E turns dim into a ten-cent DIME'],
  ['RIP', 'RIPE', '🍌', 'Magic-E turns rip into a sweet RIPE banana'],
  ['TIM', 'TIME', '⏱️', 'Magic-E turns short i into clock TIME'],
  ['SLID', 'SLIDE', '🛝', 'Magic-E turns slid into a playground SLIDE'],
  ['SLIM', 'SLIME', '🧪', 'Magic-E turns slim into stretchy green SLIME'],
  ['SPIN', 'SPINE', '🦕', 'Magic-E turns spin into a dinosaur SPINE'],
  ['SHIN', 'SHINE', '☀️', 'Magic-E turns shin into golden SHINE'],
  ['STRIP', 'STRIPE', '🦓', 'Magic-E turns strip into a zebra STRIPE'],
  ['ROB', 'ROBE', '👘', 'Magic-E turns rob into a cozy wizard ROBE'],
  ['ROD', 'RODE', '🐎', 'Magic-E turns a rod into RODE a horse'],
  ['COD', 'CODE', '💻', 'Magic-E turns a cod into secret robot CODE'],
  ['NOT', 'NOTE', '🎵', 'Magic-E turns not into a musical NOTE'],
  ['MOP', 'MOPE', '😔', 'Magic-E turns a mop into a grumpy MOPE'],
  ['GLOB', 'GLOBE', '🌍', 'Magic-E turns a glob into a spinning GLOBE'],
  ['SLOP', 'SLOPE', '⛷️', 'Magic-E turns slop into a snowy ski SLOPE'],
  ['CUB', 'CUBE', '🧊', 'Magic-E turns a cub into an ice CUBE'],
  ['TUB', 'TUBE', '🧪', 'Magic-E turns a tub into a science TUBE'],
  ['CUT', 'CUTE', '🐥', 'Magic-E turns cut into an adorable CUTE chick'],
  ['HUG', 'HUGE', '🦕', 'Magic-E turns a hug into a HUGE dinosaur'],
  ['US', 'USE', '🔧', 'Magic-E turns us into how to USE a tool'],
  ['CAKE', 'CAKE', '🎂', 'A sweet birthday treat with silent-E'],
];

// Extended Hard: Vowel teams (44), R-controlled vowels (36), 2-syllable compounds & affixes (38) = 118 words!
// Format: [word, targetChunk, category, emoji, hint]
const HARD_RAW = [
  // Vowel teams: ea, oa, ai, igh, ee, ay, oo, ou (44)
  ['BOAT', 'OA', 'vowel-team', '⛵', 'Floats and sails across the lake'],
  ['COAT', 'OA', 'vowel-team', '🧥', 'Keeps you warm in chilly snow'],
  ['GOAT', 'OA', 'vowel-team', '🐐', 'A bearded farm climber'],
  ['TOAD', 'OA', 'vowel-team', '🐸', 'A bumpy garden hopper'],
  ['ROAD', 'OA', 'vowel-team', '🛣️', 'Cars drive along this paved way'],
  ['SOAP', 'OA', 'vowel-team', '🧼', 'Makes bubbly suds for clean hands'],
  ['LOAF', 'OA', 'vowel-team', '🍞', 'A freshly baked block of bread'],
  ['RAIN', 'AI', 'vowel-team', '🌧️', 'Falls from puffy gray clouds'],
  ['TRAIN', 'AI', 'vowel-team', '🚆', 'Rides fast on steel tracks'],
  ['SNAIL', 'AI', 'vowel-team', '🐌', 'Carries a spiral house on its back'],
  ['TAIL', 'AI', 'vowel-team', '🦊', 'A fluffy bush behind a fox'],
  ['SAIL', 'AI', 'vowel-team', '⛵', 'Catches wind to push a ship'],
  ['PAIL', 'AI', 'vowel-team', '🪣', 'A bucket for beach sandcastles'],
  ['MAIL', 'AI', 'vowel-team', '✉️', 'Postcards delivered to your box'],
  ['LEAF', 'EA', 'vowel-team', '🍃', 'Grows green on a sunny branch'],
  ['TEAM', 'EA', 'vowel-team', '🤝', 'Friends working together'],
  ['BEACH', 'EA', 'vowel-team', '🏖️', 'Warm sand by the ocean waves'],
  ['PEACH', 'EA', 'vowel-team', '🍑', 'A fuzzy sweet summer fruit'],
  ['SEAL', 'EA', 'vowel-team', '🦭', 'A playful whiskered ocean swimmer'],
  ['DREAM', 'EA', 'vowel-team', '💭', 'An adventure while you sleep'],
  ['STEAM', 'EA', 'vowel-team', '♨️', 'Hot mist rising from a kettle'],
  ['WHEAT', 'EA', 'vowel-team', '🌾', 'Golden grain ground into flour'],
  ['NIGHT', 'IGH', 'vowel-team', '🌙', 'When the stars and moon appear'],
  ['LIGHT', 'IGH', 'vowel-team', '💡', 'Brightens up a dark room'],
  ['RIGHT', 'IGH', 'vowel-team', '➡️', 'Opposite direction of left'],
  ['SIGHT', 'IGH', 'vowel-team', '👀', 'Something amazing to see'],
  ['BRIGHT', 'IGH', 'vowel-team', '☀️', 'Shining with dazzling glow'],
  ['FLIGHT', 'IGH', 'vowel-team', '🦅', 'Soaring high through the clouds'],
  ['KNIGHT', 'IGH', 'vowel-team', '🛡️', 'A brave hero in shiny armor'],
  ['SHEEP', 'EE', 'vowel-team', '🐑', 'Fluffy white wool on the farm'],
  ['TREE', 'EE', 'vowel-team', '🌳', 'Tall trunk with leafy branches'],
  ['SEED', 'EE', 'vowel-team', '🌱', 'Plant it to grow a sunflower'],
  ['WHEEL', 'EE', 'vowel-team', '🛞', 'Rolls smoothly under a wagon'],
  ['QUEEN', 'EE', 'vowel-team', '👑', 'Wears a sparkling royal crown'],
  ['GREEN', 'EE', 'vowel-team', '💚', 'The color of spring meadow grass'],
  ['PLAY', 'AY', 'vowel-team', '🎮', 'Have fun with games and friends'],
  ['TRAY', 'AY', 'vowel-team', '🍽️', 'Carries snacks at the cafeteria'],
  ['CLAY', 'AY', 'vowel-team', '🏺', 'Squish and sculpt into pottery'],
  ['SPRAY', 'AY', 'vowel-team', '💦', 'A mist of cool water drops'],
  ['MOON', 'OO', 'vowel-team', '🌕', 'Glows silvery in the night sky'],
  ['SPOON', 'OO', 'vowel-team', '🥄', 'Scoops cereal and soup'],
  ['BROOM', 'OO', 'vowel-team', '🧹', 'Sweeps crumbs off the kitchen floor'],
  ['CLOUD', 'OU', 'vowel-team', '☁️', 'Fluffy white puff floating in the sky'],
  ['MOUSE', 'OU', 'vowel-team', '🐭', 'Tiny squeaky cheese lover'],
  // R-controlled vowels: ar, er, ir, or, ur (36)
  ['SHARK', 'AR', 'r-controlled', '🦈', 'A swift ocean swimmer with fins'],
  ['SPARK', 'AR', 'r-controlled', '✨', 'A bright flash from a wire'],
  ['BARN', 'AR', 'r-controlled', '🏚️', 'A big red home for farm animals'],
  ['CART', 'AR', 'r-controlled', '🛒', 'Rolls groceries down the aisle'],
  ['FARM', 'AR', 'r-controlled', '🚜', 'Where crops and tractors work'],
  ['HARP', 'AR', 'r-controlled', '🎵', 'Pluck its golden musical strings'],
  ['SCARF', 'AR', 'r-controlled', '🧣', 'Wraps snugly around your neck'],
  ['MARCH', 'AR', 'r-controlled', '🥁', 'Walk in step with a parade'],
  ['FERN', 'ER', 'r-controlled', '🌿', 'A feathery green forest plant'],
  ['HERD', 'ER', 'r-controlled', '🐄', 'A whole group of grazing cows'],
  ['PERCH', 'ER', 'r-controlled', '🦜', 'A branch where a bird rests'],
  ['CLERK', 'ER', 'r-controlled', '🏪', 'Helps shoppers at the counter'],
  ['GERM', 'ER', 'r-controlled', '🦠', 'Wash your hands to rinse it away'],
  ['STERN', 'ER', 'r-controlled', '🚢', 'The back end of a sailing ship'],
  ['TERM', 'ER', 'r-controlled', '📅', 'A season of school lessons'],
  ['BIRD', 'IR', 'r-controlled', '🐦', 'Builds nests and sings in trees'],
  ['SHIRT', 'IR', 'r-controlled', '👕', 'Button or pull this over your top'],
  ['SKIRT', 'IR', 'r-controlled', '👗', 'Twirls around when you dance'],
  ['SWIRL', 'IR', 'r-controlled', '🌀', 'A spinning spiral pattern'],
  ['CHIRP', 'IR', 'r-controlled', '🐥', 'Happy morning song of a robin'],
  ['FIRST', 'IR', 'r-controlled', '🥇', 'Right at the front of the line'],
  ['DIRT', 'IR', 'r-controlled', '🪴', 'Rich garden soil for planting'],
  ['TWIRL', 'IR', 'r-controlled', '🩰', 'Spin gracefully on your toes'],
  ['CORN', 'OR', 'r-controlled', '🌽', 'Yellow kernels on a cob'],
  ['FORK', 'OR', 'r-controlled', '🍴', 'Picks up pasta and salad'],
  ['HORN', 'OR', 'r-controlled', '🎺', 'Honks a loud brassy sound'],
  ['STORM', 'OR', 'r-controlled', '⛈️', 'Thunder, lightning, and rain'],
  ['TORCH', 'OR', 'r-controlled', '🔦', 'Lights the way in a dark cave'],
  ['NORTH', 'OR', 'r-controlled', '🧭', 'The top direction on a compass'],
  ['PORCH', 'OR', 'r-controlled', '🏡', 'A cozy covered front deck'],
  ['TURTLE', 'UR', 'r-controlled', '🐢', 'Carries a sturdy shell slowly'],
  ['SURF', 'UR', 'r-controlled', '🏄', 'Ride an ocean wave on a board'],
  ['CURL', 'UR', 'r-controlled', '➰', 'A bouncy spiral lock of hair'],
  ['TURN', 'UR', 'r-controlled', '🔄', 'Steer around a corner'],
  ['BURP', 'UR', 'r-controlled', '🫧', 'A silly bubbly hiccup after soda'],
  ['NURSE', 'UR', 'r-controlled', '🩺', 'Cares for patients with kindness'],
  // 2-syllable compound & affix words (38)
  ['SUNSHINE', 'SUN', 'compound-affix', '☀️', 'Compound: SUN + SHINE = bright warm rays'],
  ['BACKPACK', 'PACK', 'compound-affix', '🎒', 'Compound: BACK + PACK = school bag'],
  ['RAINDROP', 'DROP', 'compound-affix', '💧', 'Compound: RAIN + DROP = splash from a cloud'],
  ['STARFISH', 'STAR', 'compound-affix', '⭐', 'Compound: STAR + FISH = five-armed sea pal'],
  ['CUPCAKE', 'CAKE', 'compound-affix', '🧁', 'Compound: CUP + CAKE = frosted mini treat'],
  ['SNOWMAN', 'SNOW', 'compound-affix', '⛄', 'Compound: SNOW + MAN = frosty carrot friend'],
  ['PANCAKE', 'PAN', 'compound-affix', '🥞', 'Compound: PAN + CAKE = breakfast stack'],
  ['FOOTBALL', 'FOOT', 'compound-affix', '🏈', 'Compound: FOOT + BALL = stadium game'],
  ['TREEHOUSE', 'TREE', 'compound-affix', '🌳', 'Compound: TREE + HOUSE = leafy secret fort'],
  ['LUNCHBOX', 'BOX', 'compound-affix', '🍱', 'Compound: LUNCH + BOX = carries sandwiches'],
  ['MOONBEAM', 'MOON', 'compound-affix', '🌙', 'Compound: MOON + BEAM = silver night ray'],
  ['FIREFLY', 'FIRE', 'compound-affix', '✨', 'Compound: FIRE + FLY = glowing summer bug'],
  ['POPCORN', 'POP', 'compound-affix', '🍿', 'Compound: POP + CORN = crunchy movie snack'],
  ['BLUEBIRD', 'BLUE', 'compound-affix', '🐦', 'Compound: BLUE + BIRD = sky-colored singer'],
  ['GOLDFISH', 'GOLD', 'compound-affix', '🐠', 'Compound: GOLD + FISH = shiny bowl swimmer'],
  ['HONEYBEE', 'BEE', 'compound-affix', '🐝', 'Compound: HONEY + BEE = busy flower buzzer'],
  ['RAINBOW', 'BOW', 'compound-affix', '🌈', 'Compound: RAIN + BOW = seven-color sky arch'],
  ['SEASHELL', 'SEA', 'compound-affix', '🐚', 'Compound: SEA + SHELL = ocean beach treasure'],
  ['CAMPFIRE', 'CAMP', 'compound-affix', '🔥', 'Compound: CAMP + FIRE = roasts marshmallows'],
  ['BOOKWORM', 'BOOK', 'compound-affix', '📚', 'Compound: BOOK + WORM = someone who loves reading'],
  ['UNHAPPY', 'UN', 'compound-affix', '😟', 'Prefix UN- means NOT happy'],
  ['UNLOCK', 'UN', 'compound-affix', '🔓', 'Prefix UN- means open the lock'],
  ['UNPACK', 'UN', 'compound-affix', '🧳', 'Prefix UN- means take things out of a bag'],
  ['REPLAY', 'RE', 'compound-affix', '🔁', 'Prefix RE- means play again'],
  ['REBUILD', 'RE', 'compound-affix', '🧱', 'Prefix RE- means build again'],
  ['REFILL', 'RE', 'compound-affix', '🫗', 'Prefix RE- means fill up again'],
  ['PREVIEW', 'PRE', 'compound-affix', '🎬', 'Prefix PRE- means view ahead of time'],
  ['PREHEAT', 'PRE', 'compound-affix', '🔥', 'Prefix PRE- means warm up before baking'],
  ['HELPER', 'ER', 'compound-affix', '🤝', 'Suffix -ER means someone who helps'],
  ['PAINTER', 'ER', 'compound-affix', '🎨', 'Suffix -ER means someone who paints'],
  ['BAKER', 'ER', 'compound-affix', '🥐', 'Suffix -ER means someone who bakes'],
  ['CAREFUL', 'FUL', 'compound-affix', '🧭', 'Suffix -FUL means full of care'],
  ['HOPEFUL', 'FUL', 'compound-affix', '🌟', 'Suffix -FUL means full of hope'],
  ['PLAYFUL', 'FUL', 'compound-affix', '🐶', 'Suffix -FUL means full of play'],
  ['KINDNESS', 'NESS', 'compound-affix', '💛', 'Suffix -NESS means the quality of being kind'],
  ['DARKNESS', 'NESS', 'compound-affix', '🌌', 'Suffix -NESS means being dark at night'],
  ['FEARLESS', 'LESS', 'compound-affix', '🦁', 'Suffix -LESS means without fear'],
  ['JUMPING', 'ING', 'compound-affix', '🦘', 'Suffix -ING means leaping right now'],
];

export const WORD_BANK = {
  core: CORE_CVC_RAW.map(([word, emoji, hint]) => ({
    word,
    emoji,
    hint,
    category: 'cvc',
    tier: 'core',
  })),
  medium: [
    ...MEDIUM_BLENDS_DIGRAPHS_RAW.map(([word, chunk, category, emoji, hint]) => ({
      word,
      chunk,
      category,
      emoji,
      hint,
      tier: 'medium',
    })),
    ...MEDIUM_CVCE_RAW.map(([baseWord, word, emoji, hint]) => ({
      baseWord,
      word,
      chunk: 'E',
      category: 'cvce',
      emoji,
      hint,
      tier: 'medium',
    })),
  ],
  hard: HARD_RAW.map(([word, chunk, category, emoji, hint]) => ({
    word,
    chunk,
    category,
    emoji,
    hint,
    tier: 'hard',
  })),
};

export const TOTAL_WORD_COUNT =
  WORD_BANK.core.length + WORD_BANK.medium.length + WORD_BANK.hard.length;

const VOWELS = ['A', 'E', 'I', 'O', 'U'];

const CONFUSABLE_CONSONANTS = {
  B: ['P', 'D', 'M', 'G', 'T'],
  C: ['K', 'S', 'G', 'T', 'P'],
  D: ['B', 'T', 'P', 'N', 'G'],
  F: ['V', 'P', 'S', 'H', 'M'],
  G: ['K', 'C', 'J', 'D', 'B'],
  H: ['W', 'F', 'N', 'M', 'B'],
  J: ['G', 'Y', 'Z', 'D', 'W'],
  K: ['C', 'G', 'T', 'P', 'D'],
  L: ['R', 'N', 'T', 'W', 'M'],
  M: ['N', 'W', 'B', 'H', 'P'],
  N: ['M', 'L', 'R', 'D', 'T'],
  P: ['B', 'T', 'D', 'F', 'K'],
  R: ['L', 'W', 'N', 'T', 'B'],
  S: ['Z', 'C', 'F', 'T', 'N'],
  T: ['D', 'P', 'K', 'S', 'N'],
  V: ['F', 'W', 'B', 'Z', 'M'],
  W: ['V', 'M', 'R', 'H', 'L'],
  X: ['S', 'Z', 'K', 'T', 'N'],
  Z: ['S', 'V', 'X', 'N', 'R'],
};

const BLEND_POOL = ['FR', 'FL', 'DR', 'CR', 'ST', 'SP', 'SN', 'SL', 'SW', 'PL', 'CL', 'GL', 'GR', 'BR', 'TR', 'SK', 'SM', 'TW'];
const DIGRAPH_POOL = ['SH', 'CH', 'TH', 'WH', 'CK', 'PH', 'NG'];
const VOWEL_TEAM_POOL = ['OA', 'AI', 'EA', 'IGH', 'EE', 'AY', 'OO', 'OU', 'OI', 'AW'];
const R_CTRL_POOL = ['AR', 'ER', 'IR', 'OR', 'UR'];
const PREFIX_POOL = ['UN', 'RE', 'PRE', 'DIS', 'MIS', 'NON'];
const SUFFIX_POOL = ['ER', 'FUL', 'NESS', 'LESS', 'ING', 'LY', 'EST'];
const COMPOUND_PARTS = ['SUN', 'PACK', 'DROP', 'STAR', 'CAKE', 'SNOW', 'PAN', 'FOOT', 'TREE', 'BOX', 'MOON', 'FIRE', 'POP', 'BLUE', 'GOLD', 'BEE', 'BOW', 'SEA', 'CAMP', 'BOOK', 'WIND', 'ROCK', 'LAMP', 'SHIP'];

const MISFIRES = [
  { emoji: '🌭', anim: 'sproing', template: '{fake}?! BOING! The Spell-O-Matic just launched a barking hotdog!' },
  { emoji: '🧦', anim: 'smoke', template: '{fake}?! PFFFT! Out popped a dizzy polka-dot sock!' },
  { emoji: '🦆', anim: 'splat', template: '{fake}?! QUACK! A rubber ducky squirted my brass goggles!' },
  { emoji: '🥞', anim: 'sproing', template: '{fake}?! FLIP! My contraption printed a tap-dancing pancake!' },
  { emoji: '🫧', anim: 'bubble-burst', template: '{fake}?! BLUB-POP! Giant rainbow bubbles filled the workshop!' },
  { emoji: '🎺', anim: 'confetti-pop', template: '{fake}?! HONK-TOOT! The tuba funnel blew out silly confetti!' },
  { emoji: '🥒', anim: 'splat', template: '{fake}?! SPLAT! That brewed a giggling flying pickle!' },
  { emoji: '🐙', anim: 'smoke', template: '{fake}?! WHOOPS! An octopus in pajamas borrowed my wrench!' },
];

function resolveRng(rng, roundNumber) {
  if (rng && typeof rng.int === 'function' && typeof rng.pick === 'function') return rng;
  return createRng(`spell-fallback:${roundNumber ?? 1}:${Date.now()}`);
}

function pickDistractors(rng, answer, pool, count) {
  const clean = pool.filter((item) => item.toUpperCase() !== answer.toUpperCase());
  const unique = [...new Set(clean)];
  return rng.shuffle(unique).slice(0, count);
}

function buildOptions(rng, prefix, answer, suffix, distractorTokens) {
  const chosenGags = rng.shuffle(MISFIRES);
  const items = [
    {
      token: answer,
      correct: true,
    },
    ...distractorTokens.map((tok, idx) => {
      const gag = chosenGags[idx % chosenGags.length];
      const fakeWord = `${prefix}${tok}${suffix}`;
      return {
        token: tok,
        correct: false,
        gagEmoji: gag.emoji,
        misfireAnim: gag.anim,
        gagText: gag.template.replace('{fake}', fakeWord),
      };
    }),
  ];
  return rng.shuffle(items);
}

function generateCore(rng, mastery) {
  const entry = rng.pick(WORD_BANK.core);
  // Vary slot position: vowel is primary for CVC, plus onset/coda for rich practice
  const slotRoll = rng.next();
  const slotIdx = mastery < 0.35
    ? (slotRoll < 0.55 ? 1 : 0)
    : slotRoll < 0.45
      ? 1
      : slotRoll < 0.75
        ? 0
        : 2;

  const prefix = entry.word.slice(0, slotIdx);
  const answer = entry.word[slotIdx];
  const suffix = entry.word.slice(slotIdx + 1);
  const optionCount = mastery >= 0.65 ? 3 : 2; // 3 or 4 total choices

  const pool =
    slotIdx === 1
      ? VOWELS
      : CONFUSABLE_CONSONANTS[answer] || ['B', 'M', 'S', 'T', 'P', 'R', 'N', 'D'];
  const distractors = pickDistractors(rng, answer, pool, optionCount);
  const options = buildOptions(rng, prefix, answer, suffix, distractors);

  const slotLabel = slotIdx === 1 ? 'middle vowel' : slotIdx === 0 ? 'first letter' : 'ending letter';
  return {
    tier: 'core',
    category: 'cvc',
    skillId: slotIdx === 1 ? 'reading.phonics.short-vowel' : 'reading.phonics.cvc',
    signature: `core:cvc:${entry.word}:${slotIdx}`,
    word: entry.word,
    emoji: entry.emoji,
    prefix,
    answer,
    suffix,
    baseWord: null,
    clue: `Find the ${slotLabel} in ${entry.word}: ${entry.hint}!`,
    spoken: `Spell ${entry.word.toLowerCase()}! ${entry.hint}. Pick the missing ${slotLabel}.`,
    badge: slotIdx === 1 ? 'Short Vowel' : 'CVC Word',
    options,
  };
}

function generateMedium(rng, mastery) {
  const entry = rng.pick(WORD_BANK.medium);

  if (entry.category === 'cvce') {
    const isTransformMode = entry.baseWord !== entry.word && rng.chance(0.68);
    if (isTransformMode) {
      // Magic-E transformation: CAP -> CAP[E]
      const prefix = entry.baseWord;
      const answer = 'E';
      const suffix = '';
      const distractors = pickDistractors(rng, answer, ['A', 'O', 'U', 'I', 'S', 'Y'], mastery >= 0.5 ? 3 : 2);
      const options = buildOptions(rng, prefix, answer, suffix, distractors);
      return {
        tier: 'medium',
        category: 'cvce',
        skillId: 'reading.phonics.cvce',
        signature: `medium:cvce-e:${entry.baseWord}:${entry.word}`,
        word: entry.word,
        baseWord: entry.baseWord,
        emoji: entry.emoji,
        prefix,
        answer,
        suffix,
        clue: `${entry.hint}!`,
        spoken: `Magic E time! Turn ${entry.baseWord.toLowerCase()} into ${entry.word.toLowerCase()}!`,
        badge: `Silent-E: ${entry.baseWord} → ${entry.word}`,
        options,
      };
    }
    // Long vowel inside CVCE word (e.g., C [A] PE)
    const vIdx = [...entry.word].findIndex((ch) => VOWELS.includes(ch));
    const idx = vIdx >= 0 && vIdx < entry.word.length - 1 ? vIdx : 1;
    const prefix = entry.word.slice(0, idx);
    const answer = entry.word[idx];
    const suffix = entry.word.slice(idx + 1);
    const distractors = pickDistractors(rng, answer, VOWELS, 3);
    const options = buildOptions(rng, prefix, answer, suffix, distractors);
    return {
      tier: 'medium',
      category: 'cvce',
      skillId: 'reading.phonics.cvce',
      signature: `medium:cvce-v:${entry.word}:${idx}`,
      word: entry.word,
      baseWord: entry.baseWord !== entry.word ? entry.baseWord : null,
      emoji: entry.emoji,
      prefix,
      answer,
      suffix,
      clue: `Silent-E makes the vowel say its name! ${entry.hint}.`,
      spoken: `Spell ${entry.word.toLowerCase()}! Silent E makes the vowel long. ${entry.hint}.`,
      badge: 'Silent-E Long Vowel',
      options,
    };
  }

  // Blend or digraph chunk
  const idx = entry.word.indexOf(entry.chunk);
  const safeIdx = idx >= 0 ? idx : 0;
  const prefix = entry.word.slice(0, safeIdx);
  const answer = entry.chunk;
  const suffix = entry.word.slice(safeIdx + answer.length);
  const pool = entry.category === 'digraph' ? DIGRAPH_POOL : BLEND_POOL;
  const distractors = pickDistractors(rng, answer, pool, 3);
  const options = buildOptions(rng, prefix, answer, suffix, distractors);

  return {
    tier: 'medium',
    category: entry.category,
    skillId: entry.category === 'digraph' ? 'reading.phonics.digraph' : 'reading.phonics.blend',
    signature: `medium:${entry.category}:${entry.word}:${answer}`,
    word: entry.word,
    baseWord: null,
    emoji: entry.emoji,
    prefix,
    answer,
    suffix,
    clue: `Pop in the ${entry.category === 'digraph' ? 'digraph' : 'blend'} for ${entry.word}: ${entry.hint}!`,
    spoken: `Build the word ${entry.word.toLowerCase()}! ${entry.hint}.`,
    badge: entry.category === 'digraph' ? 'Digraph Team' : 'Consonant Blend',
    options,
  };
}

function generateHard(rng) {
  const entry = rng.pick(WORD_BANK.hard);
  const idx = entry.word.indexOf(entry.chunk);
  const safeIdx = idx >= 0 ? idx : 0;
  const prefix = entry.word.slice(0, safeIdx);
  const answer = entry.chunk;
  const suffix = entry.word.slice(safeIdx + answer.length);

  let pool;
  let badge;
  let skillId;
  if (entry.category === 'vowel-team') {
    pool = VOWEL_TEAM_POOL;
    badge = 'Vowel Team';
    skillId = 'reading.phonics.vowel-team';
  } else if (entry.category === 'r-controlled') {
    pool = R_CTRL_POOL;
    badge = 'R-Controlled Vowel';
    skillId = 'reading.phonics.r-controlled';
  } else {
    skillId = 'reading.morphology.affix';
    if (safeIdx === 0 && PREFIX_POOL.includes(answer)) {
      pool = PREFIX_POOL;
      badge = 'Prefix Power';
    } else if (safeIdx > 0 && SUFFIX_POOL.includes(answer)) {
      pool = SUFFIX_POOL;
      badge = 'Suffix Power';
    } else {
      pool = COMPOUND_PARTS;
      badge = 'Compound Word';
    }
  }

  const distractors = pickDistractors(rng, answer, pool, 3);
  const options = buildOptions(rng, prefix, answer, suffix, distractors);

  return {
    tier: 'hard',
    category: entry.category,
    skillId,
    signature: `hard:${entry.category}:${entry.word}:${answer}`,
    word: entry.word,
    baseWord: null,
    emoji: entry.emoji,
    prefix,
    answer,
    suffix,
    clue: `${entry.hint}!`,
    spoken: `Invent the word ${entry.word.toLowerCase()}! ${entry.hint}.`,
    badge,
    options,
  };
}

export function generateRound(opts = {}) {
  const tier = opts.tier === 'medium' || opts.tier === 'hard' ? opts.tier : 'core';
  const mastery = Number.isFinite(opts.mastery) ? Math.max(0, Math.min(1, opts.mastery)) : 0.25;
  const rng = resolveRng(opts.rng, opts.roundNumber);

  if (tier === 'core') return generateCore(rng, mastery);
  if (tier === 'medium') return generateMedium(rng, mastery);
  return generateHard(rng, mastery);
}

export function verifyRound(round) {
  if (!round || typeof round !== 'object') return false;
  if (typeof round.signature !== 'string' || round.signature.length < 4) return false;
  if (typeof round.word !== 'string' || round.word.length < 2) return false;
  if (typeof round.prefix !== 'string' || typeof round.answer !== 'string' || typeof round.suffix !== 'string') {
    return false;
  }
  if (!round.answer) return false;
  if (`${round.prefix}${round.answer}${round.suffix}` !== round.word) return false;
  if (!Array.isArray(round.options) || round.options.length < 3 || round.options.length > 4) return false;

  const seen = new Set();
  let correctCount = 0;
  for (const opt of round.options) {
    if (!opt || typeof opt.token !== 'string' || !opt.token) return false;
    const key = opt.token.toUpperCase();
    if (seen.has(key)) return false;
    seen.add(key);
    if (opt.correct) {
      if (opt.token !== round.answer) return false;
      correctCount += 1;
    } else {
      if (opt.token.toUpperCase() === round.answer.toUpperCase()) return false;
      if (!opt.gagText || !opt.gagEmoji || !opt.misfireAnim) return false;
    }
  }
  return correctCount === 1;
}
