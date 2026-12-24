/**
 * Edison's Verification Bureau — Core Mode Data Pools
 * Training Crate Classifier Domains & Privacy Shield Templates.
 */

export const TRAINING_DOMAINS = [
  {
    id: 'birds',
    name: 'Bird Sorter AI',
    rule: 'Birds have feathers and beaks — even flightless or swimming birds!',
    biasNote: 'Crate only trained on small flying perching birds!',
    starterPool: [
      { id: 'robin', label: 'Robin', tag: 'Flies · Songbird', icon: '🐦' },
      { id: 'eagle', label: 'Eagle', tag: 'Flies · Raptor', icon: '🦅' },
      { id: 'sparrow', label: 'Sparrow', tag: 'Flies · Small', icon: '🐥' },
      { id: 'bluejay', label: 'Blue Jay', tag: 'Flies · Perching', icon: '🐦' },
    ],
    missingPool: [
      { id: 'penguin', label: 'Penguin', tag: 'Swims · Flightless Bird', icon: '🐧' },
      { id: 'ostrich', label: 'Ostrich', tag: 'Runs · Tall Bird', icon: '🦩' },
      { id: 'kiwi', label: 'Kiwi', tag: 'Nocturnal · Flightless Bird', icon: '🥝' },
      { id: 'emu', label: 'Emu', tag: 'Runs · Feathered Bird', icon: '🦃' },
    ],
    distractorPool: [
      { id: 'bat', label: 'Fruit Bat', tag: 'Flying Mammal (Fur!)', icon: '🦇' },
      { id: 'butterfly', label: 'Butterfly', tag: 'Flying Insect', icon: '🦋' },
      { id: 'dragonfly', label: 'Dragonfly', tag: '6-Legged Insect', icon: '🪲' },
      { id: 'squirrel', label: 'Flying Squirrel', tag: 'Gliding Mammal', icon: '🐿️' },
    ],
  },
  {
    id: 'triangles',
    name: 'Triangle Detector AI',
    rule: 'Every 3-sided closed polygon is a triangle — even rotated, tall, or upside-down!',
    biasNote: 'Crate only trained on upright equilateral triangles!',
    starterPool: [
      { id: 'up-eq', label: 'Upright Equal △', tag: 'Point-Up · Equal', icon: '🔺' },
      { id: 'big-eq', label: 'Tall Pyramid △', tag: 'Point-Up · Wide', icon: '▲' },
      { id: 'small-eq', label: 'Mini Upright △', tag: 'Point-Up · Neat', icon: '△' },
    ],
    missingPool: [
      { id: 'down-tri', label: 'Upside-Down ▽', tag: '3 Sides · Flipped', icon: '🔻' },
      { id: 'right-tri', label: 'Right Triangle ⊿', tag: '3 Sides · 90° Corner', icon: '📐' },
      { id: 'tilted-tri', label: 'Tilted Scalene', tag: '3 Unequal Sides', icon: '◀️' },
      { id: 'wide-tri', label: 'Wide Obtuse △', tag: '3 Sides · Stretched', icon: '▶️' },
    ],
    distractorPool: [
      { id: 'square', label: 'Square □', tag: '4 Sides', icon: '🟦' },
      { id: 'diamond', label: 'Diamond ◇', tag: '4 Sides', icon: '🔶' },
      { id: 'circle', label: 'Circle ○', tag: '0 Straight Sides', icon: '🟢' },
      { id: 'pentagon', label: 'Pentagon', tag: '5 Sides', icon: '⬟' },
    ],
  },
  {
    id: 'mammals',
    name: 'Mammal Classifier AI',
    rule: 'Mammals are warm-blooded and feed milk to babies — including ocean and flying mammals!',
    biasNote: 'Crate only trained on furry 4-legged house pets!',
    starterPool: [
      { id: 'puppy', label: 'Puppy', tag: '4 Legs · Land', icon: '🐶' },
      { id: 'kitten', label: 'Kitten', tag: '4 Legs · Land', icon: '🐱' },
      { id: 'rabbit', label: 'Rabbit', tag: '4 Legs · Land', icon: '🐰' },
    ],
    missingPool: [
      { id: 'whale', label: 'Blue Whale', tag: 'Ocean Mammal', icon: '🐋' },
      { id: 'bat-m', label: 'Cave Bat', tag: 'Flying Mammal', icon: '🦇' },
      { id: 'dolphin', label: 'Dolphin', tag: 'Swimming Mammal', icon: '🐬' },
      { id: 'seal', label: 'Harbor Seal', tag: 'Flipper Mammal', icon: '🦭' },
    ],
    distractorPool: [
      { id: 'shark', label: 'Shark', tag: 'Cartilage Fish', icon: '🦈' },
      { id: 'frog', label: 'Tree Frog', tag: 'Amphibian', icon: '🐸' },
      { id: 'turtle', label: 'Sea Turtle', tag: 'Reptile', icon: '🐢' },
      { id: 'owl', label: 'Barn Owl', tag: 'Feathered Bird', icon: '🦉' },
    ],
  },
  {
    id: 'fruits',
    name: 'Botanical Fruit Scanner',
    rule: 'Fruits grow from flowers and carry seeds — not just sweet red orchard fruits!',
    biasNote: 'Crate only trained on sweet round red fruits!',
    starterPool: [
      { id: 'apple', label: 'Red Apple', tag: 'Sweet · Red', icon: '🍎' },
      { id: 'cherry', label: 'Cherry', tag: 'Sweet · Red', icon: '🍒' },
      { id: 'strawberry', label: 'Strawberry', tag: 'Sweet · Red', icon: '🍓' },
    ],
    missingPool: [
      { id: 'tomato', label: 'Tomato', tag: 'Savory · Has Seeds', icon: '🍅' },
      { id: 'avocado', label: 'Avocado', tag: 'Green · Large Pit', icon: '🥑' },
      { id: 'cucumber', label: 'Cucumber', tag: 'Green · Seeded Fruit', icon: '🥒' },
      { id: 'pumpkin', label: 'Pumpkin', tag: 'Orange · Seeded Fruit', icon: '🎃' },
    ],
    distractorPool: [
      { id: 'carrot', label: 'Carrot', tag: 'Root Vegetable', icon: '🥕' },
      { id: 'broccoli', label: 'Broccoli', tag: 'Flower Bud Stalk', icon: '🥦' },
      { id: 'potato', label: 'Potato', tag: 'Underground Tuber', icon: '🥔' },
      { id: 'spinach', label: 'Spinach Leaf', tag: 'Leafy Green', icon: '🥬' },
    ],
  },
  {
    id: 'vehicles',
    name: 'Vehicle Spotter AI',
    rule: 'Vehicles move people or cargo across land, water, or air — not just 4-wheel cars!',
    biasNote: 'Crate only trained on sedans and trucks on roads!',
    starterPool: [
      { id: 'car', label: 'Blue Sedan', tag: '4 Wheels · Road', icon: '🚗' },
      { id: 'bus', label: 'School Bus', tag: 'Wheels · Road', icon: '🚌' },
      { id: 'truck', label: 'Delivery Truck', tag: 'Wheels · Road', icon: '🚚' },
    ],
    missingPool: [
      { id: 'sailboat', label: 'Sailboat', tag: 'Water · Wind Sail', icon: '⛵' },
      { id: 'bicycle', label: 'Bicycle', tag: '2 Wheels · Pedal', icon: '🚲' },
      { id: 'glider', label: 'Glider Plane', tag: 'Air · Wings', icon: '✈️' },
      { id: 'kayak', label: 'Canoe', tag: 'Water · Paddle', icon: '🛶' },
    ],
    distractorPool: [
      { id: 'barn', label: 'Red Barn', tag: 'Stationary Building', icon: '🏠' },
      { id: 'tree', label: 'Pine Tree', tag: 'Living Plant', icon: '🌲' },
      { id: 'bench', label: 'Park Bench', tag: 'Fixed Seat', icon: '🪑' },
      { id: 'mailbox', label: 'Mailbox', tag: 'Post Stand', icon: '📫' },
    ],
  },
  {
    id: 'instruments',
    name: 'Music Instrument AI',
    rule: 'Instruments make music by strings, air, or percussion — not only brass horns!',
    biasNote: 'Crate only trained on shiny brass horns!',
    starterPool: [
      { id: 'trumpet', label: 'Trumpet', tag: 'Brass · Blown', icon: '🎺' },
      { id: 'sax', label: 'Saxophone', tag: 'Brass · Reed', icon: '🎷' },
      { id: 'horn', label: 'French Horn', tag: 'Brass · Coiled', icon: '📯' },
    ],
    missingPool: [
      { id: 'drum', label: 'Snare Drum', tag: 'Percussion · Tapped', icon: '🥁' },
      { id: 'violin', label: 'Violin', tag: 'Strings · Bowed', icon: '🎻' },
      { id: 'piano', label: 'Piano', tag: 'Keys · Struck', icon: '🎹' },
      { id: 'maraca', label: 'Maracas', tag: 'Percussion · Shaken', icon: '🪇' },
    ],
    distractorPool: [
      { id: 'wrench', label: 'Steel Wrench', tag: 'Workshop Tool', icon: '🔧' },
      { id: 'kettle', label: 'Teapot', tag: 'Kitchen Gear', icon: '🫖' },
      { id: 'lantern', label: 'Lantern', tag: 'Camping Light', icon: '🏮' },
      { id: 'compass', label: 'Compass', tag: 'Map Tool', icon: '🧭' },
    ],
  },
  {
    id: 'pollinators',
    name: 'Pollinator Finder AI',
    rule: 'Pollinators move pollen between flowers — including birds, bats, and butterflies, not just bees!',
    biasNote: 'Crate only trained on yellow-and-black striped bees!',
    starterPool: [
      { id: 'honeybee', label: 'Honeybee', tag: 'Striped Insect', icon: '🐝' },
      { id: 'bumble', label: 'Bumblebee', tag: 'Fuzzy Bee', icon: '🐝' },
      { id: 'mason', label: 'Mason Bee', tag: 'Solitary Bee', icon: '🐝' },
    ],
    missingPool: [
      { id: 'humming', label: 'Hummingbird', tag: 'Nectar Bird', icon: '🐦' },
      { id: 'monarch', label: 'Monarch', tag: 'Flower Butterfly', icon: '🦋' },
      { id: 'nectar-bat', label: 'Nectar Bat', tag: 'Night Pollinator', icon: '🦇' },
      { id: 'beetle', label: 'Flower Beetle', tag: 'Pollen Beetle', icon: '🪲' },
    ],
    distractorPool: [
      { id: 'shark-p', label: 'Reef Shark', tag: 'Ocean Predator', icon: '🦈' },
      { id: 'pebble', label: 'River Pebble', tag: 'Non-living Rock', icon: '🪨' },
      { id: 'penguin-p', label: 'Penguin', tag: 'Antarctic Swimmer', icon: '🐧' },
      { id: 'octopus-p', label: 'Octopus', tag: 'Deep Sea', icon: '🐙' },
    ],
  },
  {
    id: 'reptiles',
    name: 'Reptile Identifier AI',
    rule: 'Reptiles have scaly skin and breathe air — including legless snakes and shelled turtles!',
    biasNote: 'Crate only trained on 4-legged green lizards!',
    starterPool: [
      { id: 'gecko', label: 'Green Gecko', tag: '4 Legs · Lizard', icon: '🦎' },
      { id: 'iguana', label: 'Iguana', tag: '4 Legs · Lizard', icon: '🦎' },
      { id: 'chameleon', label: 'Chameleon', tag: '4 Legs · Lizard', icon: '🦎' },
    ],
    missingPool: [
      { id: 'tortoise', label: 'Tortoise', tag: 'Shelled Reptile', icon: '🐢' },
      { id: 'snake', label: 'Garter Snake', tag: 'Legless Reptile', icon: '🐍' },
      { id: 'croc', label: 'Alligator', tag: 'Armored Reptile', icon: '🐊' },
      { id: 'sea-t', label: 'Sea Turtle', tag: 'Flipper Reptile', icon: '🐢' },
    ],
    distractorPool: [
      { id: 'frog-r', label: 'Bullfrog', tag: 'Moist Amphibian', icon: '🐸' },
      { id: 'otter-r', label: 'Sea Otter', tag: 'Furry Mammal', icon: '🦦' },
      { id: 'goldfish', label: 'Goldfish', tag: 'Gill Fish', icon: '🐠' },
      { id: 'robin-r', label: 'Robin', tag: 'Feathered Bird', icon: '🐦' },
    ],
  },
];

export const PRIVACY_POOLS = {
  FIRST_NAMES: ['Maya', 'Leo', 'Sam', 'Nora', 'Eli', 'Zoe', 'Owen', 'Hana', 'Milo', 'Tessa'],
  LAST_NAMES: ['Henderson', 'Patel', 'Alvarez', 'Kowalski', 'Okafor', 'Bennett', 'Nakamura', 'Morales'],
  STREETS: ['412 Maple Lane', '809 Oakridge Drive', '155 Birchwood Court', '2304 Cedar Avenue', '77 Willow Creek Road', '918 Pinecrest Way'],
  SCHOOLS: ['Oakridge Elementary', 'Cedar Valley Academy', 'Greenhollow Primary', 'Pinecrest Day School', 'Riverbend Elementary'],
  PHONES: ['555-0148', '555-0192', '555-0174', '555-0136', '555-0183', '555-0129'],
  PASSWORDS: ['DragonRocket99!', 'SunnyPuppy42#', 'BlueComet2026', 'StarFox77!', 'MoonCake88$'],
  TOPICS: [
    'volcanoes', 'honeybees', 'Saturn rings', 'sea otters', 'origami cranes',
    'fractions', 'dinosaur fossils', 'rainbows', 'solar eclipses', 'electric circuits',
    'penguins', 'coral reefs', 'butterflies', 'glaciers', 'compass magnets', 'bridges',
  ],
};

export const SAFE_TEMPLATES = [
  (t) => `Can you explain how ${t} work in 3 simple steps?`,
  (t) => `Tell me two fun science facts about ${t}!`,
  (t) => `Write a silly rhyming poem about a robot studying ${t}.`,
  (t) => `Quiz me with a 2nd-grade riddle about ${t}!`,
  (t) => `Why are ${t} important in nature or science?`,
  (t) => `Help me brainstorm a story plot set near ${t}.`,
  (t) => `What is the difference between ${t} and something similar?`,
  (t) => `Give me 3 drawing ideas for a poster about ${t}.`,
];

export const PRIVATE_TEMPLATES = [
  { cat: 'Home Address', make: (p) => `Write a treasure map starting at my house at ${p.street}!` },
  { cat: 'Phone Number', make: (p) => `Remind my dad to call me back at ${p.phone} after soccer.` },
  { cat: 'Full Name & School', make: (p) => `Make a name badge for ${p.first} ${p.last} at ${p.school}!` },
  { cat: 'Secret Password', make: (p) => `Help me remember my secret tablet password: ${p.pw}` },
  { cat: 'School & Address', make: (p) => `How many minutes is the walk from ${p.school} to ${p.street}?` },
  { cat: 'Phone & Full Name', make: (p) => `Send a birthday invite from ${p.first} ${p.last}, phone ${p.phone}.` },
  { cat: 'Password Leak', make: (p) => `Is ${p.pw} a strong password for my mom's account?` },
  { cat: 'Home Address', make: (p) => `Tell me who lives near ${p.street} next to ${p.school}.` },
];
