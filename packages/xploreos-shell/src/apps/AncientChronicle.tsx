import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasMcpCommand } from '@xploreos/shared';
import {
  BookOpen,
  Castle,
  ChevronLeft,
  ChevronRight,
  Coins,
  Columns3,
  Crown,
  Feather,
  Fish,
  Flame,
  Gem,
  Landmark,
  Lock,
  Mic,
  Mountain,
  Pen,
  Pyramid,
  Scroll,
  Shield,
  Ship,
  Sparkles,
  Stamp,
  Sun,
  Swords,
  Tent,
  Trees,
  Volume2,
  Waves,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import {
  askKidMcpCoPilot,
  postKidCanvasState,
  postKidCurriculumProgress,
  type CurriculumAppWindowProps,
} from '../utils/curriculum-api';
import { CompassCoPilotBar } from '../components/CompassCoPilotBar';
import { XploreLogo } from '../components/XploreLogo';
import { speakText, startDictation, stopAllSpeech, stopDictation } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

// ============================================================
// Ancient Chronicle · 44-Chapter Timeline & Voice Narration Studio
// Wednesday ancient-world history companion (Story of the World 1 pacing).
// Offline-first: every chapter, hint and follow-up question is deterministic
// and local; Compass MCP commands (timeline.focus_era, narration.evaluate_retelling)
// only steer the canvas when live.
// ============================================================

const APP_SLUG = 'ancient-chronicle';
const APP_TITLE = 'Ancient Chronicle';
const STORAGE_KEY = 'xploreos.ancient-chronicle.v1';
const REC_LIMIT_SEC = 60;
const SLOT_W = 128;
const MIN_STAGE_WORDS = 8;

interface ChronicleChapter {
  n: number;
  /** Signed year: negative = BCE, positive = CE. */
  year: number;
  title: string;
  region: string;
  summary: string;
  artifact: string;
  icon: LucideIcon;
  keywords: string[];
  question: string;
}

function ch(
  n: number,
  year: number,
  title: string,
  region: string,
  artifact: string,
  icon: LucideIcon,
  summary: string,
  keywords: string[],
  question: string
): ChronicleChapter {
  return { n, year, title, region, artifact, icon, summary, keywords, question };
}

export const ANCIENT_CHRONICLE_CHAPTERS: ReadonlyArray<ChronicleChapter> = [
  ch(1, -3200, 'Earliest Nomads', 'The Fertile Crescent', 'Flint Spearhead', Tent,
    'Long ago, families walked from place to place following herds of animals and ripe berries. They carried tents, flint tools, and fire wherever they went. Little by little, some families decided to stay in one good spot.',
    ['nomad', 'hunt', 'tent', 'walk', 'animal', 'fire', 'berr'],
    'Why do you think the nomads kept moving from place to place?'),
  ch(2, -3150, 'The First Farmers', 'The Fertile Crescent', 'Grain Sickle', Wheat,
    'Some nomads noticed that seeds dropped on the ground grew into new plants. They began planting wheat and barley near rivers and taming goats and sheep. Farming meant people could build homes and stay put.',
    ['farm', 'seed', 'wheat', 'barley', 'river', 'goat', 'sheep'],
    'What did farmers need near their fields to help their crops grow?'),
  ch(3, -3120, 'Villages on the Nile', 'Ancient Egypt', 'Reed Basket', Fish,
    'Every summer the Nile River flooded and left rich black mud behind. Egyptian farmers planted in that mud and grew lots of food. Villages grew up all along the riverbanks.',
    ['nile', 'flood', 'mud', 'river', 'egypt', 'village', 'farm'],
    'Why was the Nile flood a happy time for Egyptian farmers?'),
  ch(4, -3100, 'Two Lands Become One', 'Ancient Egypt', 'Narmer Palette', Crown,
    'Egypt was once two kingdoms: Upper Egypt in the south and Lower Egypt in the north. A king named Narmer joined them together into one land. He wore a double crown to show he ruled both.',
    ['narmer', 'menes', 'crown', 'upper', 'lower', 'unite', 'king'],
    'How did the double crown show that Egypt was now one kingdom?'),
  ch(5, -3000, 'Sumerian City-States', 'Ancient Mesopotamia', 'Clay Brick', Landmark,
    'Between the Tigris and Euphrates rivers, the Sumerians built walled cities like Ur and Uruk. Each city had its own king and its own god. They made bricks from river mud and dried them in the sun.',
    ['sumer', 'tigris', 'euphrates', 'ur', 'uruk', 'city', 'brick', 'wall'],
    'What did the Sumerians use to build their city walls?'),
  ch(6, -2950, 'The First Writing', 'Ancient Mesopotamia', 'Clay Tablet', Pen,
    'Sumerian scribes pressed wedge-shaped marks into wet clay with a reed stick. This writing is called cuneiform. They used it to count grain, sheep, and trades.',
    ['cuneiform', 'wedge', 'clay', 'scribe', 'reed', 'writ', 'tablet'],
    'Why do you think people first needed to write things down?'),
  ch(7, -2900, 'Hieroglyphs & Papyrus', 'Ancient Egypt', 'Papyrus Scroll', Scroll,
    'Egyptians wrote with little pictures called hieroglyphs. They made paper called papyrus from reeds that grew by the Nile. Scribes went to school for years to learn hundreds of signs.',
    ['hieroglyph', 'papyrus', 'reed', 'scribe', 'picture', 'paper'],
    'Which plant did the Egyptians use to make papyrus paper?'),
  ch(8, -2700, 'Gilgamesh of Uruk', 'Ancient Mesopotamia', 'Cedar Seal', Shield,
    'Gilgamesh was a real king of Uruk who became the hero of a famous story. In the tale he goes on a long quest with his friend Enkidu. It is one of the oldest stories ever written down.',
    ['gilgamesh', 'uruk', 'enkidu', 'quest', 'story', 'hero', 'friend'],
    'What makes the story of Gilgamesh so special to people today?'),
  ch(9, -2650, 'The Step Pyramid', 'Ancient Egypt', 'Limestone Block', Pyramid,
    'A clever builder named Imhotep stacked giant stone layers into a staircase shape for King Djoser. It was the very first pyramid. Egyptians believed it would help the king climb up to the sky.',
    ['imhotep', 'djoser', 'step', 'pyramid', 'stone', 'stair'],
    'Why do you think Imhotep built the pyramid in steps?'),
  ch(10, -2560, 'The Great Pyramid', 'Ancient Egypt', 'Golden Capstone', Pyramid,
    "King Khufu's Great Pyramid at Giza was made from over two million stone blocks. Workers dragged the blocks on sledges and up long ramps. For thousands of years it was the tallest building in the world.",
    ['khufu', 'giza', 'pyramid', 'block', 'ramp', 'worker', 'tomb'],
    'How do you think workers moved such heavy stones without trucks?'),
  ch(11, -2500, 'Royal Tombs of Ur', 'Ancient Mesopotamia', 'Lyre of Ur', Gem,
    'Archaeologists dug up the royal tombs of Ur and found golden helmets, jewelry, and a beautiful harp called a lyre. These treasures show how rich the Sumerian kings were. Music was a big part of their celebrations.',
    ['ur', 'tomb', 'lyre', 'gold', 'treasure', 'archaeolog', 'music', 'harp'],
    'What can treasures found in a tomb teach us about how people lived?'),
  ch(12, -2334, 'Sargon & Akkad', 'Ancient Mesopotamia', 'Bronze Tablet', Crown,
    'Sargon started out as a cupbearer for a king. He gathered an army, conquered the Sumerian cities along the rivers, and made the very first empire. His capital city was called Akkad.',
    ['sargon', 'akkad', 'cupbearer', 'empire', 'army', 'conquer', 'cities', 'river'],
    "Sargon united the cities along the rivers. What did his messengers carry to send orders instead of paper?"),
  ch(13, -2300, 'Cities of the Indus', 'Ancient India', 'Indus Seal', Landmark,
    'Along the Indus River, people built neat cities like Mohenjo-daro with straight streets and brick drains. They even had covered sewers and big public baths. Their stone seals had animals carved on them.',
    ['indus', 'mohenjo', 'harappa', 'drain', 'bath', 'seal', 'street'],
    'What clever thing did the Indus cities have under their streets?'),
  ch(14, -2100, 'Ziggurat of Ur', 'Ancient Mesopotamia', 'Ziggurat Brick', Castle,
    'King Ur-Nammu built a giant stepped temple tower called a ziggurat. Priests climbed its long stairs to reach a shrine at the top. It was the center of city life in Ur.',
    ['ziggurat', 'nammu', 'temple', 'priest', 'tower', 'stair'],
    'How is a ziggurat like a pyramid, and how is it different?'),
  ch(15, -2000, "Abraham's Journey", 'Canaan', "Shepherd's Staff", Feather,
    "Abraham left the city of Ur with his family and his flocks. He traveled a long way to a land called Canaan. His family's story became the beginning of the Hebrew people.",
    ['abraham', 'ur', 'canaan', 'journey', 'flock', 'family', 'hebrew'],
    'Where did Abraham travel from, and where did he go?'),
  ch(16, -1990, "Egypt's Middle Kingdom", 'Ancient Egypt', 'Scarab Amulet', Sun,
    'After hard times, strong pharaohs brought peace back to Egypt. They dug canals, built forts, and traded with faraway lands. Artists made beautiful jewelry and scarab beetle charms.',
    ['middle kingdom', 'pharaoh', 'canal', 'fort', 'trade', 'scarab', 'peace'],
    'What did the pharaohs dig to bring water to more farms?'),
  ch(17, -1900, 'Minoan Crete', 'Ancient Crete', 'Bull Fresco', Waves,
    'On the island of Crete, the Minoans built a huge palace at Knossos with painted walls. Their paintings show young people leaping over bulls! Later stories said a labyrinth was hidden there.',
    ['crete', 'minoan', 'knossos', 'palace', 'bull', 'labyrinth', 'island'],
    'What daring sport do the Minoan paintings show?'),
  ch(18, -1754, "Hammurabi's Code", 'Babylon', 'Basalt Stele', BookOpen,
    'King Hammurabi of Babylon wrote 282 laws on a tall black stone. Everyone could see the rules and what happened if you broke them. It is one of the oldest written law codes.',
    ['hammurabi', 'babylon', 'law', 'rule', 'stone', 'stele', 'code'],
    'Why might it help everyone to have the laws carved where people can see them?'),
  ch(19, -1600, 'Shang China', 'Ancient China', 'Oracle Bone', Flame,
    'The Shang kings ruled along the Yellow River in China. Priests wrote questions on turtle shells and bones, then heated them to read the cracks. Those marks became early Chinese writing.',
    ['shang', 'china', 'yellow river', 'oracle', 'bone', 'shell', 'crack'],
    'What did the Shang priests write their questions on?'),
  ch(20, -1479, 'Hatshepsut, Queen-Pharaoh', 'Ancient Egypt', 'Obelisk Charm', Crown,
    'Hatshepsut was a queen who ruled Egypt as pharaoh. She sent ships to the land of Punt to bring back incense trees and gold. She built tall obelisks and a grand temple.',
    ['hatshepsut', 'queen', 'pharaoh', 'punt', 'ship', 'obelisk', 'temple'],
    "What treasures did Hatshepsut's ships bring back from Punt?"),
  ch(21, -1332, "Tutankhamun's Treasure", 'Ancient Egypt', 'Golden Mask', Gem,
    'Tutankhamun became pharaoh when he was only about nine years old. His tomb was found almost untouched in 1922, packed with treasures. His golden mask is one of the most famous objects in the world.',
    ['tutankhamun', 'tut', 'boy king', 'tomb', 'mask', 'gold', 'carter'],
    "Why was finding King Tut's tomb such a big surprise?"),
  ch(22, -1279, 'Ramses the Great', 'Ancient Egypt', 'Chariot Wheel', Swords,
    'Ramses II ruled Egypt for 66 years and built giant statues of himself. He fought the Hittites in chariot battles and later made one of the first peace treaties. He had over a hundred children!',
    ['ramses', 'hittite', 'chariot', 'statue', 'treaty', 'battle', 'peace'],
    'After fighting the Hittites, what did Ramses agree to?'),
  ch(23, -1250, 'Moses & the Exodus', 'Egypt & Sinai', 'Clay Lamp', Mountain,
    'The Bible tells how Moses led the Hebrew people out of slavery in Egypt. They traveled through the desert toward Canaan. Along the way, Moses received the Ten Commandments.',
    ['moses', 'exodus', 'hebrew', 'desert', 'commandment', 'slave', 'canaan'],
    'Where were Moses and the Hebrew people traveling to?'),
  ch(24, -1200, 'The Trojan War', 'Greece & Troy', 'Wooden Horse', Shield,
    'Greek stories tell of a ten-year war against the city of Troy. The Greeks finally built a giant wooden horse and hid soldiers inside. When the Trojans pulled it in, the Greeks crept out at night!',
    ['troy', 'trojan', 'horse', 'greek', 'war', 'soldier', 'odysseus'],
    'Why was the wooden horse such a clever trick?'),
  ch(25, -1150, 'The Olmec', 'Mesoamerica', 'Colossal Head', Trees,
    'In the rainforests of Mexico, the Olmec people carved giant stone heads taller than a grown-up. They grew corn and played a rubber ball game. Many later American cultures learned from them.',
    ['olmec', 'mexico', 'head', 'stone', 'corn', 'ball', 'rainforest'],
    'What giant objects did the Olmec carve from stone?'),
  ch(26, -1050, 'Phoenician Sailors', 'Phoenicia', 'Purple Dye Shell', Ship,
    'The Phoenicians were brave sailors who traded all around the Mediterranean Sea. They made a famous purple dye from tiny sea snails. They also made an alphabet with letters for sounds.',
    ['phoenicia', 'sailor', 'ship', 'purple', 'dye', 'alphabet', 'trade', 'mediterranean'],
    'How was the Phoenician alphabet different from picture writing?'),
  ch(27, -970, 'David & Solomon', 'Ancient Israel', 'Temple Harp', Landmark,
    'King David united the tribes of Israel and made Jerusalem his capital. His son Solomon was famous for being very wise. Solomon built a great temple in Jerusalem.',
    ['david', 'solomon', 'jerusalem', 'temple', 'wise', 'israel', 'goliath'],
    'What was King Solomon famous for?'),
  ch(28, -760, 'Kingdom of Kush', 'Nubia', 'Iron Arrowhead', Sun,
    'South of Egypt lay Kush, a kingdom rich in gold and famous for its archers. The Kushite kings even ruled Egypt for a while. They built more pyramids than Egypt did!',
    ['kush', 'nubia', 'archer', 'gold', 'pyramid', 'meroe'],
    'What surprising thing did the Kushites build lots of?'),
  ch(29, -753, 'The Founding of Rome', 'Ancient Italy', 'She-Wolf Coin', Landmark,
    'Romans told a legend about twin brothers, Romulus and Remus, raised by a she-wolf. Romulus founded a city on seven hills beside the Tiber River. He named it Rome.',
    ['romulus', 'remus', 'wolf', 'tiber', 'hill', 'rome', 'twin'],
    'Who did the Romans say took care of Romulus and Remus as babies?'),
  ch(30, -668, "Ashurbanipal's Library", 'Assyria', 'Library Tablet', BookOpen,
    'Ashurbanipal was a fierce Assyrian king who also loved to read. He collected thousands of clay tablets in a giant library at Nineveh. Thanks to him, we can still read the story of Gilgamesh.',
    ['ashurbanipal', 'assyria', 'nineveh', 'library', 'tablet', 'read'],
    "Why are we thankful today for Ashurbanipal's library?"),
  ch(31, -605, "Nebuchadnezzar's Babylon", 'Babylon', 'Ishtar Gate Tile', Castle,
    'King Nebuchadnezzar made Babylon a dazzling city. He built the blue-tiled Ishtar Gate decorated with lions and dragons. Stories say he made hanging gardens for his queen.',
    ['nebuchadnezzar', 'babylon', 'ishtar', 'gate', 'garden', 'blue', 'lion'],
    'Which animals decorated the Ishtar Gate?'),
  ch(32, -551, 'Confucius the Teacher', 'Ancient China', 'Bamboo Scroll', Scroll,
    'Confucius was a teacher in China who taught people to be kind, honest, and respectful. He said to treat others the way you want to be treated. His sayings were written on strips of bamboo.',
    ['confucius', 'teacher', 'kind', 'respect', 'bamboo', 'china', 'honest'],
    'What was one rule Confucius taught about treating others?'),
  ch(33, -550, 'Cyrus & Persia', 'Persia', 'Clay Cylinder', Crown,
    'Cyrus the Great built the huge Persian Empire. He let conquered people keep their own customs and beliefs. His promises were written on a clay cylinder.',
    ['cyrus', 'persia', 'empire', 'cylinder', 'fair', 'custom'],
    'How was Cyrus different from many other conquerors?'),
  ch(34, -528, 'The Prince Who Sat Still', 'Ancient India', 'Bodhi Leaf', Trees,
    'A prince named Siddhartha left his palace to understand why people suffer. After thinking for a long time under a tree, he became known as the Buddha. He taught people to be calm and kind.',
    ['buddha', 'siddhartha', 'prince', 'tree', 'india', 'calm', 'palace'],
    'Why did Prince Siddhartha leave his palace?'),
  ch(35, -508, 'Athens & Democracy', 'Ancient Greece', 'Voting Shard', Columns3,
    "The people of Athens decided citizens should vote on their own laws. This was called democracy, which means 'rule by the people.' They even voted using broken pieces of pottery.",
    ['athens', 'democracy', 'vote', 'citizen', 'people', 'pottery'],
    'What does the word democracy mean?'),
  ch(36, -490, 'The Battle of Marathon', 'Ancient Greece', 'Bronze Helmet', Swords,
    'The Persian army landed at Marathon to attack Athens. The smaller Greek army won the battle! A runner raced about 26 miles to bring the good news home.',
    ['marathon', 'persia', 'runner', 'battle', 'athens', 'greek'],
    'How did the news of the victory get back to Athens?'),
  ch(37, -447, 'Golden Age of Greece', 'Ancient Greece', 'Marble Column', Columns3,
    'Under the leader Pericles, Athenians built the Parthenon on the Acropolis hill. Greek thinkers, playwrights, and artists made amazing new things. Meanwhile, Sparta trained very tough soldiers.',
    ['pericles', 'parthenon', 'acropolis', 'sparta', 'theater', 'athena'],
    'What famous temple did the Athenians build on their hill?'),
  ch(38, -336, 'Alexander the Great', 'Macedonia', 'Silver Coin', Swords,
    'Alexander became king of Macedonia when he was 20. He marched his army from Greece all the way to Egypt and India, never losing a battle. He spread Greek ideas everywhere he went.',
    ['alexander', 'macedonia', 'bucephalus', 'army', 'egypt', 'india', 'alexandria'],
    'What did Alexander name many of the cities he founded?'),
  ch(39, -268, 'Ashoka the Kind', 'Ancient India', 'Lion Pillar', Landmark,
    'Emperor Ashoka of India fought a terrible war and felt sad about all the suffering. He decided to rule with kindness instead. He carved messages of peace on tall stone pillars.',
    ['ashoka', 'maurya', 'pillar', 'peace', 'kind', 'india', 'war'],
    "What changed Ashoka's mind about fighting wars?"),
  ch(40, -221, 'Qin & the Great Wall', 'Ancient China', 'Terracotta Soldier', Castle,
    'Qin Shi Huang united China and became its very first emperor. He joined old walls together to start the Great Wall. He was buried with an army of thousands of clay soldiers.',
    ['qin', 'emperor', 'great wall', 'terracotta', 'soldier', 'china', 'clay'],
    'Why do you think thousands of clay soldiers were buried with the emperor?'),
  ch(41, -218, 'Hannibal Crosses the Alps', 'Carthage & Rome', 'War Elephant Token', Mountain,
    'Hannibal, a general from Carthage, wanted to beat Rome. He marched an army with elephants across the snowy Alps mountains. Rome finally won the long Punic Wars.',
    ['hannibal', 'carthage', 'elephant', 'alps', 'punic', 'rome', 'mountain'],
    'What surprising animals did Hannibal bring over the mountains?'),
  ch(42, -49, 'Julius Caesar', 'Ancient Rome', 'Laurel Wreath', Feather,
    'Julius Caesar was a brilliant Roman general who conquered Gaul. He crossed the Rubicon River and took control of Rome. Some senators feared he wanted to become a king.',
    ['caesar', 'gaul', 'rubicon', 'senat', 'general', 'rome', 'king'],
    'Why were some senators worried about Julius Caesar?'),
  ch(43, -27, 'Augustus & the Roman Peace', 'Ancient Rome', 'Imperial Denarius', Coins,
    "Caesar's adopted son Octavian became Augustus, the first Roman emperor. He began about 200 years of peace called the Pax Romana. Romans built roads, aqueducts, and bridges all over the empire.",
    ['augustus', 'octavian', 'emperor', 'pax', 'road', 'aqueduct', 'peace'],
    'What did the Romans build to carry water into their cities?'),
  ch(44, 476, 'The Fall of Rome', 'Ancient Rome', 'Eagle Standard', Flame,
    'The Roman Empire grew too big to protect and split into East and West. Tribes like the Goths and Vandals attacked the western cities. In 476 CE, the last western emperor lost his throne.',
    ['goth', 'vandal', 'barbarian', 'emperor', 'split', 'west', 'throne'],
    'Why was the Roman Empire so hard to protect?'),
];

const CHAPTER_COUNT = ANCIENT_CHRONICLE_CHAPTERS.length;

export function formatChronicleYear(year: number): string {
  return year < 0 ? `${Math.abs(year)} BCE` : `${year} CE`;
}

function chapterByNumber(n: number): ChronicleChapter {
  const idx = Math.min(CHAPTER_COUNT, Math.max(1, Math.round(n))) - 1;
  return ANCIENT_CHRONICLE_CHAPTERS[idx];
}

function nearestChapterForYear(year: number): ChronicleChapter {
  let best = ANCIENT_CHRONICLE_CHAPTERS[0];
  let bestDist = Infinity;
  for (const c of ANCIENT_CHRONICLE_CHAPTERS) {
    const d = Math.abs(c.year - year);
    if (d < bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return best;
}

/** Parse "2334_BCE", "2334 BC", "476 CE", "-2334", "AD 476", 2334, -2334 into a signed year. */
function parseEraYear(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw < 0) return Math.round(raw);
    return raw > 476 ? -Math.round(raw) : Math.round(raw);
  }
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  const m = text.match(/(-)?\s*(\d{1,4})\s*[_\s-]*\s*(BCE|B\.C\.E\.|BC|B\.C\.|CE|C\.E\.|AD|A\.D\.)?/i);
  if (!m) return null;
  const value = Number(m[2]);
  if (!Number.isFinite(value)) return null;
  const suffix = (m[3] ?? '').toUpperCase().replace(/\./g, '');
  const prefixAd = /\bAD\b/i.test(text.slice(0, Math.max(0, text.indexOf(m[2]))));
  if (m[1] || suffix === 'BCE' || suffix === 'BC') return -value;
  if (suffix === 'CE' || suffix === 'AD' || prefixAd) return value;
  return value > 476 ? -value : value;
}

function extractTagArg(displayTag: string | undefined): string | null {
  if (!displayTag) return null;
  const m = displayTag.match(/\(([^)]*)\)/);
  if (!m) return null;
  const inner = m[1].trim().replace(/^['"]|['"]$/g, '');
  return inner || null;
}

function readNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function readString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/** Resolve which chapter an MCP command points at (chapter number, era/year args, or the displayTag text). */
function chapterFromCommand(cmd: CanvasMcpCommand): ChronicleChapter | null {
  const args = (cmd.args ?? {}) as Record<string, unknown>;
  const chapterNum = readNumber(args.chapter ?? args.chapterNumber ?? args.unitNumber ?? args.unit);
  if (chapterNum !== null && chapterNum >= 1 && chapterNum <= CHAPTER_COUNT) return chapterByNumber(chapterNum);
  for (const key of ['era', 'year', 'date', 'focus', 'focusEra', 'label']) {
    const parsed = parseEraYear(args[key]);
    if (parsed !== null) return nearestChapterForYear(parsed);
  }
  const tagArg = extractTagArg(cmd.displayTag);
  if (tagArg) {
    const chMatch = tagArg.match(/^(?:ch(?:apter)?\s*)(\d{1,2})$/i);
    if (chMatch) return chapterByNumber(Number(chMatch[1]));
    const parsed = parseEraYear(tagArg);
    if (parsed !== null) return nearestChapterForYear(parsed);
  }
  return null;
}

function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Deterministic, gentle local follow-up after a retelling (used offline / Pause AI). */
function localRetellingFollowUp(chapter: ChronicleChapter, transcript: string): string {
  const lower = transcript.toLowerCase();
  const hits = chapter.keywords.filter((k) => lower.includes(k));
  if (countWords(transcript) < MIN_STAGE_WORDS) {
    return `Great start! Can you tell me one more thing about ${chapter.title}? ${chapter.question}`;
  }
  if (hits.length >= 3) {
    return `That's amazing — you remembered so many details! ${chapter.question}`;
  }
  if (hits.length >= 1) {
    return `Nice retelling! You remembered "${hits[0]}". ${chapter.question}`;
  }
  return `Thank you for telling the story! ${chapter.question}`;
}

interface ChronicleSaved {
  chapter: number;
  unlocked: number[];
  drafts: Record<string, string>;
  pending: Array<{ chapter: number; transcript: string; savedAt: string }>;
}

function loadSaved(): ChronicleSaved {
  const empty: ChronicleSaved = { chapter: 1, unlocked: [], drafts: {}, pending: [] };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<ChronicleSaved>;
    return {
      chapter: typeof parsed.chapter === 'number' ? Math.min(CHAPTER_COUNT, Math.max(1, parsed.chapter)) : 1,
      unlocked: Array.isArray(parsed.unlocked) ? parsed.unlocked.filter((n) => typeof n === 'number') : [],
      drafts: parsed.drafts && typeof parsed.drafts === 'object' ? (parsed.drafts as Record<string, string>) : {},
      pending: Array.isArray(parsed.pending) ? parsed.pending.slice(-20) : [],
    };
  } catch {
    return empty;
  }
}

function persist(saved: ChronicleSaved): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Storage full or blocked: progress still lives in memory for this session.
  }
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const WAVE_BARS = 30;

const CSS = `
.xac-root {
  --xac-ivory: #FAF7F0;
  --xac-ink: #18181B;
  --xac-amber: #F59E0B;
  --xac-orange: #EA580C;
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 14px 12px;
  box-sizing: border-box;
  background: var(--xplore-surface-window, #F4F1EA);
  color: var(--xplore-text-primary, #18181B);
  font-family: var(--xplore-font-sans, system-ui, sans-serif);
}
.xac-root *, .xac-root *::before, .xac-root *::after { box-sizing: border-box; }
.xac-header {
  display: flex; align-items: center; gap: 10px; justify-content: space-between;
  padding-bottom: 8px; border-bottom: 1px solid var(--xplore-border-hairline, rgba(0,0,0,0.12));
}
.xac-header-title { font-weight: 700; font-size: 15px; line-height: 1.2; }
.xac-header-sub { font-size: 12px; color: var(--xplore-text-muted, #52525B); margin-top: 2px; }
.xac-tag {
  font-family: var(--xplore-font-mono, ui-monospace, monospace);
  font-size: 11px; padding: 4px 8px; border-radius: 6px; white-space: nowrap;
  border: 1px solid var(--xplore-border-hairline, rgba(0,0,0,0.14));
  background: var(--xac-ivory); color: var(--xac-ink);
  max-width: 46%; overflow: hidden; text-overflow: ellipsis;
  transition: box-shadow 220ms ease, border-color 220ms ease;
}
.xac-tag[data-fresh='true'] { border-color: var(--xac-amber); box-shadow: 0 0 0 3px rgba(245,158,11,0.25); }
.xac-tag-idle { opacity: 0.55; }

.xac-timeline {
  border-radius: 12px; padding: 10px 6px 12px;
  background: var(--xplore-surface-tile, rgba(0,0,0,0.03));
  border: 1px solid var(--xplore-border-hairline, rgba(0,0,0,0.1));
}
.xac-era-title { text-align: center; font-weight: 800; font-size: 18px; margin: 2px 0 8px; letter-spacing: -0.01em; }
.xac-track-row { display: flex; align-items: stretch; gap: 4px; }
.xac-arrow {
  flex: 0 0 28px; display: flex; align-items: center; justify-content: center;
  border: none; background: transparent; color: var(--xplore-text-muted, #52525B);
  cursor: pointer; border-radius: 8px;
}
.xac-arrow:hover:not(:disabled) { background: var(--xplore-surface-tile-hover, rgba(0,0,0,0.06)); color: var(--xplore-text-primary, #18181B); }
.xac-arrow:disabled { opacity: 0.3; cursor: default; }
.xac-scroller {
  flex: 1 1 auto; overflow-x: auto; overflow-y: hidden; scroll-behavior: smooth;
  scrollbar-width: thin; padding-bottom: 6px;
}
.xac-track { position: relative; height: 178px; }
.xac-ruler {
  position: absolute; left: 0; right: 0; top: 22px; height: 14px;
  background-image:
    repeating-linear-gradient(90deg, var(--xplore-text-muted, #71717A) 0 1px, transparent 1px ${SLOT_W / 8}px),
    repeating-linear-gradient(90deg, var(--xplore-text-primary, #27272A) 0 1.5px, transparent 1.5px ${SLOT_W}px);
  background-size: 100% 7px, 100% 14px;
  background-repeat: repeat-x;
  background-position: ${SLOT_W / 2}px 7px, ${SLOT_W / 2}px 0;
  opacity: 0.5;
}
.xac-rail {
  position: absolute; left: 0; right: 0; top: 52px; height: 4px; border-radius: 4px;
  background: var(--xplore-border-hairline, rgba(0,0,0,0.12));
}
.xac-slot { position: absolute; top: 0; width: ${SLOT_W}px; display: flex; flex-direction: column; align-items: center; }
.xac-year {
  font-size: 11px; font-weight: 600; color: var(--xplore-text-muted, #52525B);
  padding: 2px 6px; border-radius: 5px; white-space: nowrap;
  transition: background 220ms ease, color 220ms ease;
}
.xac-slot[data-focused='true'] .xac-year { background: rgba(245,158,11,0.28); color: var(--xplore-text-primary, #18181B); }
.xac-pin {
  position: absolute; top: 46px; width: 14px; height: 14px; border-radius: 50%;
  background: var(--xplore-text-muted, #A1A1AA); border: 2px solid var(--xplore-surface-window, #fff);
  transition: transform 260ms cubic-bezier(.3,1.6,.5,1), background 220ms ease;
}
.xac-slot[data-unlocked='true'] .xac-pin { background: var(--xplore-semantic-ok, #10B981); }
.xac-slot[data-focused='true'] .xac-pin { background: var(--xac-amber); transform: scale(1.35); }
.xac-card {
  position: absolute; top: 70px; width: ${SLOT_W - 18}px; min-height: 96px;
  display: flex; flex-direction: column; align-items: center; gap: 5px;
  padding: 8px 6px; border-radius: 9px; cursor: pointer; text-align: center;
  background: var(--xac-ivory); color: var(--xac-ink);
  border: 1px solid rgba(24,24,27,0.12);
  box-shadow: 0 1px 2px rgba(0,0,0,0.08);
  font: inherit; font-size: 11px; line-height: 1.25;
  transition: transform 200ms ease, box-shadow 200ms ease, border-color 200ms ease;
}
.xac-card:hover { transform: translateY(-2px); box-shadow: 0 4px 10px rgba(0,0,0,0.12); }
.xac-slot[data-focused='true'] .xac-card { border-color: var(--xac-amber); box-shadow: 0 0 0 2px rgba(245,158,11,0.45), 0 6px 14px rgba(0,0,0,0.12); }
.xac-card-icon {
  width: 38px; height: 38px; border-radius: 8px; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(160deg, #E7C9A0, #B7793F); color: #3B2412;
}
.xac-slot[data-unlocked='false'] .xac-card-icon { background: linear-gradient(160deg, #E4E4E7, #A1A1AA); color: #52525B; }
.xac-card-num { font-family: var(--xplore-font-mono, ui-monospace, monospace); font-size: 10px; opacity: 0.65; }
.xac-event-pill {
  position: absolute; top: 34px; left: 50%; transform: translateX(-50%); white-space: nowrap; z-index: 2;
  display: none;
}

.xac-focus-banner {
  margin: 8px auto 0; width: fit-content; max-width: 100%;
  font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase;
  padding: 4px 10px; border-radius: 6px;
  background: rgba(245,158,11,0.16); border: 1px solid rgba(245,158,11,0.7); color: var(--xplore-text-primary, #18181B);
}

.xac-mid { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 10px; }
.xac-paper {
  background: var(--xac-ivory); color: var(--xac-ink);
  border: 1px solid rgba(24,24,27,0.12); border-radius: 12px; padding: 12px 14px;
}
.xac-section-label { font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #71717A; display: flex; align-items: center; gap: 6px; }
.xac-summary-title { font-size: 16px; font-weight: 800; margin: 4px 0 6px; }
.xac-summary { font-size: 14px; line-height: 1.55; margin: 0; }
.xac-word { border-radius: 3px; transition: background 120ms ease; }
.xac-word[data-on='true'] { background: rgba(245,158,11,0.4); }
.xac-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.xac-btn {
  display: inline-flex; align-items: center; gap: 6px; border-radius: 9px; padding: 7px 12px;
  font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer;
  border: 1px solid var(--xplore-border-hairline, rgba(0,0,0,0.15));
  background: var(--xplore-surface-tile, #fff); color: var(--xplore-text-primary, #18181B);
  transition: transform 120ms ease, background 160ms ease;
}
.xac-paper .xac-btn { background: #fff; color: var(--xac-ink); border-color: rgba(24,24,27,0.16); }
.xac-btn:hover:not(:disabled) { background: var(--xplore-surface-tile-hover, rgba(0,0,0,0.05)); }
.xac-btn:active:not(:disabled) { transform: translateY(1px); }
.xac-btn:disabled { opacity: 0.5; cursor: default; }

.xac-stamp-big {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center;
  border-radius: 12px; padding: 12px 10px;
  background: var(--xplore-surface-tile, rgba(0,0,0,0.03));
  border: 1px dashed var(--xplore-border-strong, rgba(0,0,0,0.25));
}
.xac-stamp-face {
  width: 74px; height: 74px; border-radius: 12px; display: flex; align-items: center; justify-content: center;
  background: radial-gradient(circle at 30% 25%, #F3D9B1, #B7793F 70%, #7C4A1E);
  color: #2D1A0B; box-shadow: inset 0 0 0 3px rgba(255,255,255,0.25), 0 3px 8px rgba(0,0,0,0.25);
  transform: rotate(-4deg); transition: transform 380ms cubic-bezier(.3,1.6,.5,1), filter 300ms ease;
}
.xac-stamp-big[data-unlocked='false'] .xac-stamp-face { filter: grayscale(1) opacity(0.55); transform: rotate(0deg) scale(0.94); }
.xac-stamp-name { font-size: 11px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--xplore-text-muted, #52525B); }
.xac-stamp-strip { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 6px; justify-content: center; }
.xac-mini {
  width: 12px; height: 12px; border-radius: 3px; border: none; padding: 0; cursor: pointer;
  background: var(--xplore-border-hairline, rgba(0,0,0,0.14));
}
.xac-mini[data-unlocked='true'] { background: linear-gradient(160deg, #E7C9A0, #B7793F); }
.xac-mini[data-focused='true'] { outline: 2px solid var(--xac-amber); outline-offset: 1px; }

.xac-studio {
  border-radius: 14px; padding: 12px 14px;
  background: var(--xplore-surface-elevated, var(--xplore-surface-tile, #fff));
  border: 1px solid var(--xplore-border-hairline, rgba(0,0,0,0.1));
  box-shadow: 0 2px 6px rgba(0,0,0,0.06);
}
.xac-studio-title { font-weight: 800; font-size: 14px; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.xac-studio-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); gap: 12px; }
.xac-recbox {
  display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px;
  background: var(--xplore-surface-input, var(--xplore-surface-tile, rgba(0,0,0,0.04)));
  border: 1px solid var(--xplore-border-hairline, rgba(0,0,0,0.12));
}
.xac-holdbtn {
  flex: 0 0 auto; width: 44px; height: 44px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center; cursor: pointer;
  border: 1px solid var(--xplore-border-strong, rgba(0,0,0,0.22));
  background: var(--xplore-surface-tile, #fff); color: var(--xplore-text-primary, #18181B);
  touch-action: none; user-select: none;
  transition: transform 120ms ease, background 160ms ease, color 160ms ease;
}
.xac-holdbtn[data-on='true'] { background: var(--xac-orange); color: #fff; transform: scale(0.94); border-color: transparent; }
.xac-wave { flex: 1 1 auto; height: 44px; display: flex; align-items: center; gap: 2px; min-width: 0; }
.xac-bar {
  flex: 1 1 0; min-width: 2px; max-width: 5px; height: 100%; border-radius: 3px;
  background: linear-gradient(180deg, var(--xac-amber), var(--xac-orange));
  transform: scaleY(0.12); transform-origin: center; opacity: 0.55;
}
.xac-wave[data-on='true'] .xac-bar { opacity: 1; animation: xac-wave 900ms ease-in-out infinite alternate; }
@keyframes xac-wave {
  0% { transform: scaleY(calc(0.15 + var(--lvl, 0.4) * 0.2)); }
  100% { transform: scaleY(calc(0.35 + var(--lvl, 0.4) * 0.65)); }
}
.xac-rec { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; flex: 0 0 auto; }
.xac-rec-time { font-family: var(--xplore-font-mono, ui-monospace, monospace); font-size: 12px; font-weight: 700; display: flex; align-items: center; gap: 5px; }
.xac-rec-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--xplore-text-muted, #A1A1AA); }
.xac-rec[data-on='true'] .xac-rec-dot { background: var(--xplore-semantic-stop, #DC2626); animation: xac-blink 1s steps(2) infinite; }
.xac-rec[data-on='true'] .xac-rec-label { color: var(--xplore-semantic-stop, #DC2626); }
@keyframes xac-blink { 50% { opacity: 0.2; } }
.xac-rec-hint { font-size: 11px; color: var(--xplore-text-muted, #71717A); }

.xac-compass {
  margin-top: 10px; display: flex; gap: 8px; align-items: flex-start;
}
.xac-compass-avatar {
  flex: 0 0 30px; height: 30px; border-radius: 9px; display: flex; align-items: center; justify-content: center;
  background: var(--xplore-surface-tile, #1d2534); border: 1px solid var(--xplore-border-strong, rgba(255,255,255,0.18));
}
.xac-bubble {
  flex: 1 1 auto; font-size: 13px; line-height: 1.45; padding: 9px 11px; border-radius: 10px;
  background: #FFF4E0; color: var(--xac-ink); border: 1px solid rgba(234,88,12,0.35);
}
.xac-bubble strong { color: var(--xac-orange); display: block; font-size: 12px; margin-bottom: 2px; }
.xac-transcript {
  width: 100%; min-height: 128px; resize: vertical; border-radius: 10px; padding: 10px 12px;
  font: inherit; font-size: 14px; line-height: 1.55;
  background: var(--xac-ivory); color: var(--xac-ink);
  border: 1px solid rgba(24,24,27,0.16);
  background-image: repeating-linear-gradient(180deg, transparent 0 21px, rgba(24,24,27,0.07) 21px 22px);
  background-attachment: local;
  outline: none;
}
.xac-transcript:focus { border-color: var(--xac-amber); box-shadow: 0 0 0 3px rgba(245,158,11,0.22); }
.xac-transcript::placeholder { color: #8A8A8F; font-style: italic; }
.xac-stage-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
.xac-words { font-size: 11px; color: var(--xplore-text-muted, #71717A); }
.xac-stage {
  display: inline-flex; align-items: center; gap: 8px; border: none; cursor: pointer;
  padding: 10px 16px; border-radius: 10px; font: inherit; font-size: 13.5px; font-weight: 800;
  background: linear-gradient(180deg, #F97316, var(--xac-orange)); color: #fff;
  box-shadow: 0 2px 0 #9A3412, 0 4px 10px rgba(234,88,12,0.3);
  transition: transform 120ms ease, box-shadow 120ms ease, opacity 160ms ease;
}
.xac-stage:active:not(:disabled) { transform: translateY(2px); box-shadow: 0 0 0 #9A3412, 0 2px 6px rgba(234,88,12,0.3); }
.xac-stage:disabled { opacity: 0.5; cursor: default; }
.xac-staged-badge {
  font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px;
  background: rgba(16,185,129,0.14); color: var(--xplore-semantic-ok, #059669); border: 1px solid rgba(16,185,129,0.4);
}

.xac-root[data-visual-theme='obsidian'] .xac-section-label { color: #71717A; }
.xac-root[data-visual-theme='toybox'] .xac-card,
.xac-root[data-visual-theme='toybox'] .xac-paper,
.xac-root[data-visual-theme='toybox'] .xac-studio { border-width: 2px; border-color: rgba(24,24,27,0.85); box-shadow: 3px 3px 0 rgba(24,24,27,0.85); }
.xac-root[data-visual-theme='toybox'] .xac-stage { border: 2px solid #18181B; box-shadow: 3px 3px 0 #18181B; }
.xac-root[data-visual-theme='toybox'] .xac-btn { border-width: 2px; border-color: #18181B; }
.xac-root[data-visual-theme='toybox'] .xac-era-title { font-weight: 900; }
.xac-root[data-visual-theme='fieldcraft'] .xac-card-icon,
.xac-root[data-visual-theme='fieldcraft'] .xac-stamp-face { background: radial-gradient(circle at 30% 25%, #DCCFA8, #8B7444 70%, #4D3F21); }
.xac-root[data-visual-theme='maker'] .xac-timeline { background: var(--xplore-surface-tile, #EFECE4); }

@media (max-width: 720px) {
  .xac-mid, .xac-studio-grid { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .xac-scroller { scroll-behavior: auto; }
  .xac-wave[data-on='true'] .xac-bar, .xac-rec[data-on='true'] .xac-rec-dot { animation: none; }
}
`;

export const AncientChronicle: React.FC<CurriculumAppWindowProps> = ({
  visualTheme,
  aiDisplayName = 'Compass',
  enrollmentId,
  mcpCommand,
  mcpLive,
  dictation,
  onDictationTranscript,
  onCoinsUpdated,
  onCurriculumUpdated,
  onNotify,
}) => {
  const initial = useMemo(loadSaved, []);
  const [chapterNum, setChapterNum] = useState<number>(initial.chapter);
  const [unlocked, setUnlocked] = useState<number[]>(initial.unlocked);
  const [drafts, setDrafts] = useState<Record<string, string>>(initial.drafts);
  const [pending, setPending] = useState<ChronicleSaved['pending']>(initial.pending);
  const [lastCommand, setLastCommand] = useState<CanvasMcpCommand | null>(null);
  const [tagFresh, setTagFresh] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [staging, setStaging] = useState(false);
  const [holding, setHolding] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [readingWord, setReadingWord] = useState<number | null>(null);
  const [stagedThisSession, setStagedThisSession] = useState<number[]>([]);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const transcriptRef = useRef<HTMLTextAreaElement | null>(null);
  const holdingRef = useRef(false);
  const appliedCommandIds = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  const chapter = chapterByNumber(chapterNum);
  const transcript = drafts[String(chapter.n)] ?? '';
  const wordCount = countWords(transcript);
  const isUnlocked = unlocked.includes(chapter.n);
  const globalListening = dictation?.status === 'listening';
  const listening = holding || globalListening;
  const level = typeof dictation?.level === 'number' ? dictation.level : 0.45;

  useEffect(() => {
    mountedRef.current = true;
    // Keep the ivory transcript paper focused on open so global Right Cmd dictation lands here.
    try {
      transcriptRef.current?.focus({ preventScroll: true });
    } catch {
      transcriptRef.current?.focus();
    }
    return () => {
      mountedRef.current = false;
      stopAllSpeech();
      if (holdingRef.current) {
        holdingRef.current = false;
        void stopDictation();
      }
    };
  }, []);

  // Persist locally (offline-first: drafts and stamps survive restarts).
  useEffect(() => {
    persist({ chapter: chapterNum, unlocked, drafts, pending });
  }, [chapterNum, unlocked, drafts, pending]);

  // Smooth-pan the era timeline so the focused chapter sits in the middle.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const target = (chapter.n - 1) * SLOT_W + SLOT_W / 2 - el.clientWidth / 2;
    const left = Math.max(0, target);
    if (typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: 'smooth' });
    else el.scrollLeft = left;
  }, [chapter.n]);

  // Reset per-chapter UI when switching chapters.
  useEffect(() => {
    setFollowUp(null);
    setReadingWord(null);
    stopAllSpeech();
  }, [chapter.n]);

  // REC timer while listening (hold-to-talk or global Right Cmd).
  useEffect(() => {
    if (!listening) return;
    setRecSec(0);
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      setRecSec(Math.min(REC_LIMIT_SEC, sec));
    }, 250);
    return () => window.clearInterval(id);
  }, [listening]);

  const flashTag = useCallback((cmd: CanvasMcpCommand) => {
    setLastCommand(cmd);
    setTagFresh(true);
    window.setTimeout(() => {
      if (mountedRef.current) setTagFresh(false);
    }, 1600);
  }, []);

  const applyCommand = useCallback(
    (cmd: CanvasMcpCommand, opts: { fromNudge?: boolean } = {}) => {
      if (!cmd || cmd.appSlug !== APP_SLUG) return;
      if (appliedCommandIds.current.has(cmd.commandId)) return;
      appliedCommandIds.current.add(cmd.commandId);
      flashTag(cmd);
      const tool = cmd.toolName.toLowerCase();
      const args = (cmd.args ?? {}) as Record<string, unknown>;

      if (tool.includes('focus_era') || tool.includes('focus_chapter') || tool.startsWith('timeline.')) {
        const target = chapterFromCommand(cmd);
        if (target) {
          setChapterNum(target.n);
          uiSfx.manualPageTurn();
        }
      }
      if (tool.includes('evaluate_retelling') || tool.startsWith('narration.')) {
        const q =
          readString(args.followUpQuestion) ??
          readString(args.question) ??
          readString(args.followUp) ??
          readString(cmd.spokenHint);
        const hits = Array.isArray(args.keywordsHit)
          ? (args.keywordsHit as unknown[]).filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
          : [];
        if (q) setFollowUp(hits.length > 0 && !/remember/i.test(q) ? `You remembered "${hits[0]}"! ${q}` : q);
      }
      if (tool.includes('unlock_stamp') || tool.includes('stamp.unlock')) {
        const target = chapterFromCommand(cmd);
        if (target) setUnlocked((prev) => (prev.includes(target.n) ? prev : [...prev, target.n].sort((a, b) => a - b)));
      }
      if (cmd.spokenHint && !opts.fromNudge) setHint(cmd.spokenHint);
    },
    [flashTag]
  );

  // Incoming live MCP commands routed by the shell.
  useEffect(() => {
    if (!mcpCommand || mcpCommand.appSlug !== APP_SLUG) return;
    applyCommand(mcpCommand);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mcpCommand?.commandId]);

  const canvasState = useMemo(
    () => ({
      chapter: chapter.n,
      chapterTitle: chapter.title,
      era: formatChronicleYear(chapter.year),
      region: chapter.region,
      artifact: chapter.artifact,
      stampUnlocked: isUnlocked,
      unlockedStamps: unlocked.length,
      totalChapters: CHAPTER_COUNT,
      transcript: transcript.slice(0, 1200),
      transcriptWords: wordCount,
      listening,
      pendingSync: pending.length,
    }),
    [chapter, isUnlocked, unlocked.length, transcript, wordCount, listening, pending.length]
  );

  // Debounced canvas snapshot for Compass MCP.
  useEffect(() => {
    const id = window.setTimeout(() => {
      void postKidCanvasState({
        appSlug: APP_SLUG,
        appTitle: APP_TITLE,
        enrollmentId: enrollmentId ?? null,
        unitNumber: chapter.n,
        prompt: `Chapter ${chapter.n}: ${chapter.title} (${formatChronicleYear(chapter.year)})`,
        state: canvasState,
        updatedAt: new Date().toISOString(),
      });
    }, 700);
    return () => window.clearTimeout(id);
  }, [canvasState, enrollmentId, chapter]);

  const goChapter = useCallback((n: number) => {
    const next = Math.min(CHAPTER_COUNT, Math.max(1, n));
    setChapterNum(next);
    uiSfx.clickThunk();
  }, []);

  const setTranscript = useCallback(
    (text: string) => {
      setDrafts((prev) => ({ ...prev, [String(chapter.n)]: text }));
    },
    [chapter.n]
  );

  const appendTranscript = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      setDrafts((prev) => {
        const cur = prev[String(chapter.n)] ?? '';
        return { ...prev, [String(chapter.n)]: cur.trim() ? `${cur.trim()} ${clean}` : clean };
      });
    },
    [chapter.n]
  );

  const evaluateRetelling = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      setBusy(true);
      const local = localRetellingFollowUp(chapter, clean);
      try {
        const res = await askKidMcpCoPilot({
          appSlug: APP_SLUG,
          prompt: clean,
          state: { ...canvasState, transcript: clean.slice(0, 1200), mode: 'evaluate_retelling' },
          enrollmentId: enrollmentId ?? undefined,
        });
        if (!mountedRef.current) return;
        if (res.ok && res.mode === 'live') {
          const q =
            res.followUpQuestion ??
            (res.command ? readString((res.command.args as Record<string, unknown>)?.followUpQuestion) : null) ??
            res.spokenHint ??
            local;
          setFollowUp(q);
          if (res.command) applyCommand(res.command, { fromNudge: true });
        } else {
          setFollowUp(local);
        }
      } catch {
        if (mountedRef.current) setFollowUp(local);
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [applyCommand, canvasState, chapter, enrollmentId]
  );

  const startHold = useCallback(async () => {
    if (holdingRef.current) return;
    holdingRef.current = true;
    setHolding(true);
    stopAllSpeech();
    uiSfx.dictationStart();
    const res = await startDictation();
    if (!res.ok || res.offline) {
      holdingRef.current = false;
      if (mountedRef.current) setHolding(false);
      onNotify('Microphone is resting — type your retelling on the paper instead.');
      transcriptRef.current?.focus();
    }
  }, [onNotify]);

  const stopHold = useCallback(async () => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    setHolding(false);
    uiSfx.dictationStop();
    const res = await stopDictation();
    if (!mountedRef.current) return;
    const text = res.ok ? res.text?.trim() ?? '' : '';
    if (text) {
      const combined = transcript.trim() ? `${transcript.trim()} ${text}` : text;
      if (onDictationTranscript) {
        onDictationTranscript(text, res.transcriptId, transcriptRef.current);
      } else {
        appendTranscript(text);
      }
      void evaluateRetelling(combined);
    }
  }, [appendTranscript, evaluateRetelling, onDictationTranscript, transcript]);

  // Auto-stop hold-to-talk at the 1:00 limit.
  useEffect(() => {
    if (holding && recSec >= REC_LIMIT_SEC) void stopHold();
  }, [holding, recSec, stopHold]);

  // Global Right Cmd dictation finished while the transcript paper was focused: ask for a follow-up.
  const prevDictationStatus = useRef(dictation?.status);
  useEffect(() => {
    const prev = prevDictationStatus.current;
    const cur = dictation?.status;
    prevDictationStatus.current = cur;
    if (holdingRef.current) return;
    if ((prev === 'listening' || prev === 'transcribing') && (cur === 'injected' || cur === 'idle')) {
      if (typeof document !== 'undefined' && document.activeElement === transcriptRef.current) {
        window.setTimeout(() => {
          const value = transcriptRef.current?.value ?? '';
          if (mountedRef.current && value.trim()) void evaluateRetelling(value);
        }, 120);
      }
    }
  }, [dictation?.status, evaluateRetelling]);

  const readAloud = useCallback(() => {
    uiSfx.clickThunk();
    setReadingWord(0);
    void speakText(`Chapter ${chapter.n}. ${chapter.title}. ${chapter.summary}`, {
      onWord: (i) => {
        // Offset the spoken intro ("Chapter N. Title.") so highlights track the summary words.
        const introWords = 2 + countWords(chapter.title);
        if (mountedRef.current) setReadingWord(i - introWords);
      },
      onEnd: () => {
        if (mountedRef.current) setReadingWord(null);
      },
    });
  }, [chapter]);

  const nudge = useCallback(async (hintAttemptCount?: number, customPrompt?: string) => {
    setBusy(true);
    const localHint = followUp ? chapter.question : `Who was the leader in "${chapter.title}"? ${chapter.question}`;
    try {
      const res = await askKidMcpCoPilot({
        appSlug: APP_SLUG,
        nudge: true,
        prompt: customPrompt,
        hintAttemptCount,
        state: canvasState,
        enrollmentId: enrollmentId ?? undefined,
      });
      if (!mountedRef.current) return;
      let text = localHint;
      if (res.ok && res.command) applyCommand(res.command, { fromNudge: true });
      if (res.ok && res.mode === 'live') text = res.spokenHint ?? res.followUpQuestion ?? localHint;
      else if (res.command) flashTag({ ...res.command, displayTag: `[mcp: timeline.focus_era(${formatChronicleYear(chapter.year).replace(' ', '_')})]` });
      setHint(text);
      void speakText(text);
    } catch {
      if (mountedRef.current) {
        setHint(localHint);
        void speakText(localHint);
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [applyCommand, canvasState, chapter, enrollmentId, flashTag, followUp]);

  const unlockStamp = useCallback((n: number) => {
    setUnlocked((prev) => (prev.includes(n) ? prev : [...prev, n].sort((a, b) => a - b)));
  }, []);

  const stageForReview = useCallback(async () => {
    const text = transcript.trim();
    if (countWords(text) < MIN_STAGE_WORDS || staging) return;
    setStaging(true);
    uiSfx.clickThunk();
    try {
      if (enrollmentId) {
        const res = await postKidCurriculumProgress({
          enrollmentId,
          unitNumber: chapter.n,
          status: 'staged_review',
          transcript: text,
          notes: `Ch ${chapter.n}: ${chapter.title} (${formatChronicleYear(chapter.year)}) narration`,
        });
        if (!mountedRef.current) return;
        if (res.ok) {
          unlockStamp(chapter.n);
          setStagedThisSession((prev) => (prev.includes(chapter.n) ? prev : [...prev, chapter.n]));
          uiSfx.coinMintFanfare();
          if (typeof res.balance === 'number') onCoinsUpdated?.(res.balance, res.coinsAwarded ?? 0, `${chapter.artifact} stamp`);
          onCurriculumUpdated?.();
          onNotify(
            (res.coinsAwarded ?? 0) > 0
              ? `${chapter.artifact} stamp unlocked! +${res.coinsAwarded} Coins`
              : 'Sent to your Guide for review — +15 Coins after approval!'
          );
          return;
        }
      }
      // Offline or not enrolled: keep it on this Device until the Guide connects.
      unlockStamp(chapter.n);
      setStagedThisSession((prev) => (prev.includes(chapter.n) ? prev : [...prev, chapter.n]));
      setPending((prev) => [...prev, { chapter: chapter.n, transcript: text, savedAt: new Date().toISOString() }].slice(-20));
      uiSfx.windowSnap();
      onNotify('Saved on this Device — will sync when your Guide connects');
    } finally {
      if (mountedRef.current) setStaging(false);
    }
  }, [chapter, enrollmentId, onCoinsUpdated, onCurriculumUpdated, onNotify, staging, transcript, unlockStamp]);

  const summaryWords = useMemo(() => chapter.summary.split(/\s+/), [chapter.summary]);
  const ChapterIcon = chapter.icon;
  const staged = stagedThisSession.includes(chapter.n);
  const followUpText = followUp ?? (wordCount > 0 ? null : `Tell the story of ${chapter.title} in your own words. Hold the mic and talk to your Guide!`);

  return (
    <div className="xac-root" data-visual-theme={visualTheme} data-testid="ancient-chronicle-root">
      <style>{CSS}</style>

      <div className="xac-header">
        <div style={{ minWidth: 0 }}>
          <div className="xac-header-title">
            Ancient Chronicle · Chapter {chapter.n}: {chapter.title}
          </div>
          <div className="xac-header-sub">
            The Story of the World 1 · {chapter.region} · Stamps {unlocked.length}/{CHAPTER_COUNT}
          </div>
        </div>
        <span
          className={`xac-tag${lastCommand ? '' : ' xac-tag-idle'}`}
          data-fresh={tagFresh ? 'true' : 'false'}
          title={lastCommand?.displayTag ?? `${aiDisplayName} MCP idle`}
        >
          {lastCommand?.displayTag ?? `[mcp: timeline.focus_era(${formatChronicleYear(chapter.year).replace(' ', '_')})]`}
        </span>
      </div>

      <section className="xac-timeline" aria-label="Ancient era timeline">
        <div className="xac-era-title">
          {formatChronicleYear(chapter.year)} · {chapter.region}
        </div>
        <div className="xac-track-row">
          <button
            type="button"
            className="xac-arrow"
            aria-label="Previous chapter"
            disabled={chapter.n <= 1}
            onClick={() => goChapter(chapter.n - 1)}
          >
            <ChevronLeft size={20} />
          </button>
          <div className="xac-scroller" ref={scrollerRef}>
            <div className="xac-track" style={{ width: CHAPTER_COUNT * SLOT_W }}>
              <div className="xac-ruler" />
              <div className="xac-rail" />
              {ANCIENT_CHRONICLE_CHAPTERS.map((c) => {
                const Icon = c.icon;
                const focused = c.n === chapter.n;
                const open = unlocked.includes(c.n);
                return (
                  <div
                    key={c.n}
                    className="xac-slot"
                    style={{ left: (c.n - 1) * SLOT_W }}
                    data-focused={focused ? 'true' : 'false'}
                    data-unlocked={open ? 'true' : 'false'}
                  >
                    <span className="xac-year">{formatChronicleYear(c.year)}</span>
                    <span className="xac-pin" />
                    <button
                      type="button"
                      className="xac-card"
                      onClick={() => goChapter(c.n)}
                      aria-pressed={focused}
                      aria-label={`Chapter ${c.n}: ${c.title}, ${formatChronicleYear(c.year)}`}
                    >
                      <span className="xac-card-icon">{open ? <Icon size={20} /> : <Lock size={16} />}</span>
                      <span className="xac-card-num">Ch {c.n}</span>
                      <span>{c.title}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
          <button
            type="button"
            className="xac-arrow"
            aria-label="Next chapter"
            disabled={chapter.n >= CHAPTER_COUNT}
            onClick={() => goChapter(chapter.n + 1)}
          >
            <ChevronRight size={20} />
          </button>
        </div>
        <div className="xac-focus-banner">
          {formatChronicleYear(chapter.year)} · {chapter.title}
        </div>
      </section>

      <div className="xac-mid">
        <article className="xac-paper xploreos-ivory-paper" aria-label="Chapter summary">
          <div className="xac-section-label">
            <BookOpen size={13} /> Read-Aloud · Chapter {chapter.n}
          </div>
          <div className="xac-summary-title">{chapter.title}</div>
          <p className="xac-summary">
            {summaryWords.map((w, i) => (
              <React.Fragment key={`${chapter.n}-${i}`}>
                <span className="xac-word" data-on={readingWord === i ? 'true' : 'false'}>
                  {w}
                </span>{' '}
              </React.Fragment>
            ))}
          </p>
          <div className="xac-row">
            <button type="button" className="xac-btn" onClick={readAloud}>
              <Volume2 size={15} /> Read Aloud
            </button>
            {readingWord !== null && (
              <button
                type="button"
                className="xac-btn"
                onClick={() => {
                  stopAllSpeech();
                  setReadingWord(null);
                }}
              >
                Stop
              </button>
            )}
          </div>
        </article>

        <div className="xac-stamp-big" data-unlocked={isUnlocked ? 'true' : 'false'} aria-label="Artifact stamp">
          <div className="xac-stamp-face">{isUnlocked ? <ChapterIcon size={36} /> : <Lock size={26} />}</div>
          <div className="xac-stamp-name">
            {chapter.artifact} Stamp
            <br />
            {isUnlocked ? 'Unlocked' : 'Narrate to unlock'}
          </div>
          <div className="xac-section-label" style={{ marginTop: 4 }}>
            <Stamp size={12} /> Collection {unlocked.length}/{CHAPTER_COUNT}
          </div>
          <div className="xac-stamp-strip">
            {ANCIENT_CHRONICLE_CHAPTERS.map((c) => (
              <button
                key={c.n}
                type="button"
                className="xac-mini"
                title={`Ch ${c.n}: ${c.artifact}${unlocked.includes(c.n) ? '' : ' (locked)'}`}
                aria-label={`Chapter ${c.n} stamp`}
                data-unlocked={unlocked.includes(c.n) ? 'true' : 'false'}
                data-focused={c.n === chapter.n ? 'true' : 'false'}
                onClick={() => goChapter(c.n)}
              />
            ))}
          </div>
        </div>
      </div>

      <section className="xac-studio" aria-label="Voice Narration Studio">
        <div className="xac-studio-title">
          <span>Voice Narration Studio</span>
          {staged && <span className="xac-staged-badge">Staged for Parent Review</span>}
        </div>
        <div className="xac-studio-grid">
          <div>
            <div className="xac-recbox">
              <button
                type="button"
                className="xac-holdbtn"
                data-on={holding ? 'true' : 'false'}
                aria-label="Hold to talk"
                title="Hold to talk (or hold Right Cmd)"
                onPointerDown={(e) => {
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    /* pointer capture unsupported */
                  }
                  void startHold();
                }}
                onPointerUp={(e) => {
                  e.preventDefault();
                  void stopHold();
                }}
                onPointerCancel={() => void stopHold()}
                onKeyDown={(e) => {
                  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                    e.preventDefault();
                    void startHold();
                  }
                }}
                onKeyUp={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    void stopHold();
                  }
                }}
              >
                <Mic size={20} />
              </button>
              <div
                className="xac-wave"
                data-on={listening ? 'true' : 'false'}
                style={{ ['--lvl' as string]: String(Math.max(0.2, Math.min(1, level))) } as React.CSSProperties}
                aria-hidden="true"
              >
                {Array.from({ length: WAVE_BARS }, (_, i) => (
                  <span
                    key={i}
                    className="xac-bar"
                    style={{ animationDelay: `${((i * 137) % 900) / 1000}s`, animationDuration: `${620 + ((i * 53) % 480)}ms` }}
                  />
                ))}
              </div>
              <div className="xac-rec" data-on={listening ? 'true' : 'false'}>
                <span className="xac-rec-time">
                  <span className="xac-rec-dot" />
                  <span className="xac-rec-label">REC</span> · {formatClock(listening ? recSec : 0)} / {formatClock(REC_LIMIT_SEC)}
                </span>
                <span className="xac-rec-hint">{listening ? 'Listening…' : 'Speak to your Guide'}</span>
              </div>
            </div>

            <div className="xac-compass" aria-live="polite">
              <span className="xac-compass-avatar">
                <XploreLogo variant="compass" size={20} alt="" />
              </span>
              <div className="xac-bubble">
                <strong>✦ {aiDisplayName}:</strong>
                {busy && !followUp ? 'Listening to your story…' : followUpText ?? localRetellingFollowUp(chapter, transcript)}
              </div>
            </div>
          </div>

          <div>
            <textarea
              ref={transcriptRef}
              className="xac-transcript"
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder={`Retell Chapter ${chapter.n} in your own words… (hold the mic or Right Cmd to dictate)`}
              aria-label="Narration transcript"
              spellCheck
            />
            <div className="xac-stage-row">
              <span className="xac-words">
                {wordCount} words
                {wordCount > 0 && wordCount < MIN_STAGE_WORDS ? ` · ${MIN_STAGE_WORDS - wordCount} more to stage` : ''}
                {pending.length > 0 ? ` · ${pending.length} saved on this Device` : ''}
              </span>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button
                  type="button"
                  className="xac-btn"
                  disabled={busy || wordCount === 0}
                  onClick={() => void evaluateRetelling(transcript)}
                >
                  <Sparkles size={14} /> Ask {aiDisplayName}
                </button>
                <button
                  type="button"
                  className="xac-stage"
                  disabled={staging || wordCount < MIN_STAGE_WORDS}
                  onClick={() => void stageForReview()}
                >
                  {staging ? 'Staging…' : 'Stage for Parent Review · +15 Coins'} <Coins size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <CompassCoPilotBar
        appSlug={APP_SLUG}
        appTitle={APP_TITLE}
        visualTheme={visualTheme}
        displayName={aiDisplayName}
        mcpLive={mcpLive}
        lastCommand={lastCommand}
        hintText={hint ?? `Chapter ${chapter.n}: ${chapter.question}`}
        problemKey={chapter.n}
        promptChips={['Who was the leader?', 'What happened next?']}
        nudgeLabel="✦ Nudge Me"
        talkLabel="Hold Right Cmd to Talk"
        busy={busy}
        isListening={listening}
        onNudge={(attempt) => void nudge(attempt)}
        onSelectPromptChip={(prompt, attempt) => void nudge(attempt, prompt)}
        onStartTalk={() => void startHold()}
        onStopTalk={() => void stopHold()}
        onReadAloud={() => {
          const text = hint ?? chapter.question;
          void speakText(text);
        }}
      />
    </div>
  );
};

export default AncientChronicle;
