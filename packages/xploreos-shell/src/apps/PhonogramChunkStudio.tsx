import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasMcpCommand } from '@xploreos/shared';
import { Eraser, Headphones, Keyboard, Magnet, PawPrint, Volume2 } from 'lucide-react';
import {
  askKidMcpCoPilot,
  postKidCanvasState,
  postKidCurriculumProgress,
  type CurriculumAppWindowProps,
} from '../utils/curriculum-api';
import { CompassCoPilotBar } from '../components/CompassCoPilotBar';
import { speakText, startDictation, stopAllSpeech, stopDictation } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

// ============================================================
// Phonogram & Chunk Studio (Mock 23)
// All About Reading L2 · Spelling You See B · Tiger Tiger Burning Bright
// Offline-first: every lesson, word family & poem is generated locally.
// ============================================================

const SLUG = 'phonogram-chunk-studio';
const APP_TITLE = 'Phonogram & Chunk Studio';
const TOTAL_POEMS = 365;

const CONSONANT_ROWS: string[][] = [
  ['b', 'c', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm', 'n', 'p'],
  ['r', 's', 't', 'v', 'w', 'x', 'y', 'z', 'ck', 'th', 'sh', 'ch', 'wh'],
];
const VOWEL_ROW = ['a', 'e', 'i', 'o', 'u', 'ai', 'ee', 'ea', 'oa', 'oo', 'ou', 'igh'];
const VOWEL_TILES = new Set(VOWEL_ROW);

/** Vowel teams (Amber) and consonant digraphs (Pine-Teal) used for poem chunk highlights. */
const VOWEL_CHUNKS = ['eigh', 'igh', 'ai', 'ay', 'ee', 'ea', 'oa', 'ow', 'oo', 'ou', 'oi', 'oy', 'ar', 'or', 'er', 'ir', 'ur', 'ie', 'ue', 'ew', 'au', 'aw'];
const DIGRAPH_CHUNKS = ['tch', 'sh', 'ch', 'th', 'wh', 'ck', 'ng', 'ph'];
const ALL_CHUNKS = [...VOWEL_CHUNKS, ...DIGRAPH_CHUNKS].sort((a, b) => b.length - a.length);
const VOWEL_CHUNK_SET = new Set(VOWEL_CHUNKS);

interface FamilyWord {
  word: string;
  tiles: string[];
  emoji: string;
}

interface ChunkFamily {
  chunk: string;
  kind: 'vowel' | 'digraph';
  sound: string;
  partner: string;
  words: FamilyWord[];
}

const w = (word: string, tiles: string[], emoji: string): FamilyWord => ({ word, tiles, emoji });

const FAMILIES: ChunkFamily[] = [
  {
    chunk: 'igh', kind: 'vowel', sound: 'long i, like in night', partner: 'ck',
    words: [w('night', ['n', 'igh', 't'], '🌙'), w('light', ['l', 'igh', 't'], '💡'), w('right', ['r', 'igh', 't'], '👉'), w('bright', ['b', 'r', 'igh', 't'], '☀️')],
  },
  {
    chunk: 'oa', kind: 'vowel', sound: 'long o, like in boat', partner: 'sh',
    words: [w('boat', ['b', 'oa', 't'], '⛵'), w('coat', ['c', 'oa', 't'], '🧥'), w('goat', ['g', 'oa', 't'], '🐐'), w('road', ['r', 'oa', 'd'], '🛣️')],
  },
  {
    chunk: 'ai', kind: 'vowel', sound: 'long a, like in rain', partner: 'ch',
    words: [w('rain', ['r', 'ai', 'n'], '🌧️'), w('train', ['t', 'r', 'ai', 'n'], '🚆'), w('chain', ['ch', 'ai', 'n'], '⛓️'), w('snail', ['s', 'n', 'ai', 'l'], '🐌')],
  },
  {
    chunk: 'ee', kind: 'vowel', sound: 'long e, like in tree', partner: 'sh',
    words: [w('tree', ['t', 'r', 'ee'], '🌳'), w('green', ['g', 'r', 'ee', 'n'], '🟢'), w('sheep', ['sh', 'ee', 'p'], '🐑'), w('bee', ['b', 'ee'], '🐝')],
  },
  {
    chunk: 'ea', kind: 'vowel', sound: 'long e, like in leaf', partner: 'ch',
    words: [w('leaf', ['l', 'ea', 'f'], '🍃'), w('beach', ['b', 'ea', 'ch'], '🏖️'), w('seal', ['s', 'ea', 'l'], '🦭'), w('team', ['t', 'ea', 'm'], '🤝')],
  },
  {
    chunk: 'oo', kind: 'vowel', sound: 'oo, like in moon', partner: 'th',
    words: [w('moon', ['m', 'oo', 'n'], '🌕'), w('spoon', ['s', 'p', 'oo', 'n'], '🥄'), w('boot', ['b', 'oo', 't'], '👢'), w('zoo', ['z', 'oo'], '🦓')],
  },
  {
    chunk: 'ou', kind: 'vowel', sound: 'ow, like in cloud', partner: 'th',
    words: [w('cloud', ['c', 'l', 'ou', 'd'], '☁️'), w('mouth', ['m', 'ou', 'th'], '👄'), w('shout', ['sh', 'ou', 't'], '📣'), w('house', ['h', 'ou', 's', 'e'], '🏠')],
  },
  {
    chunk: 'sh', kind: 'digraph', sound: 'sh, like a quiet finger on your lips', partner: 'ee',
    words: [w('ship', ['sh', 'i', 'p'], '🚢'), w('fish', ['f', 'i', 'sh'], '🐟'), w('shell', ['sh', 'e', 'l', 'l'], '🐚'), w('brush', ['b', 'r', 'u', 'sh'], '🪥')],
  },
  {
    chunk: 'ch', kind: 'digraph', sound: 'ch, like a choo-choo train', partner: 'ea',
    words: [w('chick', ['ch', 'i', 'ck'], '🐥'), w('lunch', ['l', 'u', 'n', 'ch'], '🍱'), w('chin', ['ch', 'i', 'n'], '🙂'), w('bench', ['b', 'e', 'n', 'ch'], '🪑')],
  },
  {
    chunk: 'th', kind: 'digraph', sound: 'th, with your tongue peeking out', partner: 'oo',
    words: [w('bath', ['b', 'a', 'th'], '🛁'), w('path', ['p', 'a', 'th'], '🥾'), w('thumb', ['th', 'u', 'm', 'b'], '👍'), w('moth', ['m', 'o', 'th'], '🦋')],
  },
  {
    chunk: 'ck', kind: 'digraph', sound: 'k, two letters at the end of a short word', partner: 'igh',
    words: [w('duck', ['d', 'u', 'ck'], '🦆'), w('sock', ['s', 'o', 'ck'], '🧦'), w('clock', ['c', 'l', 'o', 'ck'], '🕰️'), w('truck', ['t', 'r', 'u', 'ck'], '🚚')],
  },
  {
    chunk: 'wh', kind: 'digraph', sound: 'w, with a little puff of air', partner: 'ai',
    words: [w('whale', ['wh', 'a', 'l', 'e'], '🐋'), w('wheel', ['wh', 'ee', 'l'], '🛞'), w('whisk', ['wh', 'i', 's', 'k'], '🥣'), w('white', ['wh', 'i', 't', 'e'], '⚪')],
  },
];

// ------------------------------------------------------------
// Daily Poem library (Poem 1..365): 16 curated poems + deterministic generator
// ------------------------------------------------------------

interface Poem {
  number: number;
  title: string;
  subtitle: string;
  emoji: string;
  lines: string[];
}

const CURATED_POEMS: Array<Omit<Poem, 'number' | 'subtitle'> & { subtitle?: string }> = [
  {
    title: 'The Tiger', emoji: '🐅', subtitle: 'from Tiger, Tiger, Burning Bright',
    lines: ['Tiger, tiger, burning bright,', 'In the forests of the night,', 'With your stripes of black and gold,', 'A hunter brave and bold.'],
  },
  {
    title: 'The Owl', emoji: '🦉',
    lines: ['The owl sits high upon the tree,', 'Her round eyes shine so she can see.', 'She hoots a soft and sleepy tune,', 'Beneath the bright and silver moon.'],
  },
  {
    title: 'The Fox', emoji: '🦊',
    lines: ['The red fox creeps on quiet feet,', 'Past sleeping sheep and fields of wheat.', 'He flicks his tail and slips away,', 'To nap until the end of day.'],
  },
  {
    title: 'The Whale', emoji: '🐋',
    lines: ['The great blue whale goes swimming deep,', 'Where sea stars rest and fishes sleep.', 'She sings a song both long and low,', 'And waves her tail to say hello.'],
  },
  {
    title: 'The Bear', emoji: '🐻',
    lines: ['The brown bear sniffs the summer air,', 'And finds sweet berries everywhere.', 'When winter comes with ice and snow,', 'Into her cozy cave she will go.'],
  },
  {
    title: 'The Frog', emoji: '🐸',
    lines: ['A green frog sat upon a log,', 'Beside a pond all wrapped in fog.', 'He gave a croak, he gave a leap,', 'And splashed into the water deep.'],
  },
  {
    title: 'The Rabbit', emoji: '🐇',
    lines: ['The rabbit hops on fluffy feet,', 'Through clover fields so green and sweet.', 'She twitches her nose and wiggles her ears,', 'Then dashes off when a hawk appears.'],
  },
  {
    title: 'The Eagle', emoji: '🦅',
    lines: ['The eagle soars on mighty wings,', 'Above the hills and rushing springs.', 'With sharp bright eyes he looks below,', 'Where cool and gentle breezes blow.'],
  },
  {
    title: 'The Turtle', emoji: '🐢',
    lines: ['The turtle takes her time each day,', 'She never rushes on her way.', 'She carries home upon her back,', 'And munches leaves along the track.'],
  },
  {
    title: 'The Bee', emoji: '🐝',
    lines: ['The busy bee goes buzz, buzz, buzz,', 'In a stripy coat of golden fuzz.', 'From flower to flower she flies all day,', 'To make sweet honey, so they say.'],
  },
  {
    title: 'The Elephant', emoji: '🐘',
    lines: ['The elephant is big and gray,', 'She sprays cool water when she plays.', 'She swings her trunk from side to side,', 'And gives her little calf a ride.'],
  },
  {
    title: 'The Penguin', emoji: '🐧',
    lines: ['The penguin waddles on the ice,', 'He thinks the frosty air is nice.', 'He dives into the sea for fish,', 'A chilly swim is his best wish.'],
  },
  {
    title: 'The Horse', emoji: '🐎',
    lines: ['The horse runs fast across the plain,', 'With wind and sunshine in her mane.', 'And then she rests beneath a tree,', 'As happy as a horse can be.'],
  },
  {
    title: 'The Duck', emoji: '🦆',
    lines: ['The little duck goes quack, quack, quack,', 'With shiny feathers on his back.', 'He paddles round the pond so fast,', 'And waves his feet as he swims past.'],
  },
  {
    title: 'The Cat', emoji: '🐈',
    lines: ['The cat curls up in a patch of light,', 'She naps all day and plays all night.', 'She licks her paws and swishes her tail,', 'Then pounces on a sneaky snail.'],
  },
  {
    title: 'The Lion', emoji: '🦁',
    lines: ['The lion shakes his golden mane,', 'And roars across the grassy plain.', 'But when the hot sun starts to set,', 'He naps, the sleepiest king yet!'],
  },
];

const ANIMAL_COUPLETS: Array<{ name: string; emoji: string; lines: [string, string] }> = [
  { name: 'Otter', emoji: '🦦', lines: ['The otter floats upon her back,', 'And cracks a clam to have a snack.'] },
  { name: 'Squirrel', emoji: '🐿️', lines: ['The squirrel scurries up the oak,', 'And chatters at the passing folk.'] },
  { name: 'Deer', emoji: '🦌', lines: ['The deer steps softly through the wood,', 'She listens like a good deer should.'] },
  { name: 'Seal', emoji: '🦭', lines: ['The seal slides off the rocky shore,', 'And barks a happy bark once more.'] },
  { name: 'Mouse', emoji: '🐭', lines: ['The tiny mouse with whiskers fine,', 'Finds crumbs of cheese beneath the vine.'] },
  { name: 'Hen', emoji: '🐔', lines: ['The hen goes cluck and scratches round,', 'For tasty seeds upon the ground.'] },
  { name: 'Goat', emoji: '🐐', lines: ['The goat climbs high on rocky hills,', 'With sturdy hooves and bleating trills.'] },
  { name: 'Crab', emoji: '🦀', lines: ['The crab scuttles sideways on the sand,', 'And digs a hole with claw for hand.'] },
  { name: 'Snail', emoji: '🐌', lines: ['The snail glides slow along the trail,', 'And leaves a shiny silver tail.'] },
  { name: 'Robin', emoji: '🐦', lines: ['The robin sings at morning light,', 'Her chest is red, her eyes are bright.'] },
  { name: 'Dolphin', emoji: '🐬', lines: ['The dolphin leaps above the waves,', 'And clicks to friends in ocean caves.'] },
  { name: 'Panda', emoji: '🐼', lines: ['The panda munches bamboo green,', 'The sleepiest bear you have ever seen.'] },
  { name: 'Koala', emoji: '🐨', lines: ['The koala hugs a gum tree tight,', 'And dreams there safely through the night.'] },
  { name: 'Zebra', emoji: '🦓', lines: ['The zebra wears a stripy coat,', 'From hoof to ear to fuzzy throat.'] },
  { name: 'Giraffe', emoji: '🦒', lines: ['The tall giraffe can reach so high,', 'Her spotted neck stretches to the sky.'] },
  { name: 'Kangaroo', emoji: '🦘', lines: ['The kangaroo hops far and fast,', 'Her baby peeks out as they pass.'] },
  { name: 'Hedgehog', emoji: '🦔', lines: ['The hedgehog rolls into a ball,', 'With prickly spines to guard it all.'] },
  { name: 'Beaver', emoji: '🦫', lines: ['The beaver builds a dam of sticks,', 'With mud and stones and clever tricks.'] },
  { name: 'Butterfly', emoji: '🦋', lines: ['The butterfly on painted wings,', 'Visits every flower in spring.'] },
  { name: 'Octopus', emoji: '🐙', lines: ['The octopus has arms of eight,', 'To hug her friends and wave and wait.'] },
  { name: 'Wolf', emoji: '🐺', lines: ['The gray wolf howls up at the moon,', 'His pack will join him singing soon.'] },
  { name: 'Parrot', emoji: '🦜', lines: ['The parrot squawks in colors bright,', 'Red and blue and green and white.'] },
  { name: 'Camel', emoji: '🐫', lines: ['The camel walks on desert sand,', 'Across the hot and sunny land.'] },
  { name: 'Swan', emoji: '🦢', lines: ['The white swan glides across the lake,', 'And ripples follow in her wake.'] },
];

const CLOSING_COUPLETS: Array<[string, string]> = [
  ['Good night, good night, the stars are bright,', 'Sleep tight until the morning light.'],
  ['So if you see one, stop and stare,', 'And whisper softly, "Hello there!"'],
  ['It is a friend in field and tree,', 'As happy as a friend can be.'],
  ['Each creature has a job to do,', 'And so, my friend, do I and you!'],
  ['With sun above and earth below,', 'It is a lovely place to grow.'],
  ['Let us draw its picture, big and small,', 'And hang it proudly on the wall.'],
  ['The world is wide and full of wonder,', 'From quiet rain to rolling thunder.'],
  ['So clap your hands and stamp your feet,', 'For every friend you get to meet!'],
  ['And when the busy day is through,', 'It rests its head, the way you do.'],
  ['So be as kind as kind can be,', 'To every creature that you see.'],
  ['Its home is snug, its heart is light,', 'It greets the day with all its might.'],
  ['Now close your eyes and try to see,', 'Just where that animal would be.'],
];

function clampPoemNumber(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(TOTAL_POEMS, Math.max(1, Math.round(n)));
}

export function getDailyPoem(rawNumber: number): Poem {
  const number = clampPoemNumber(rawNumber);
  if (number <= CURATED_POEMS.length) {
    const p = CURATED_POEMS[number - 1];
    return { number, title: p.title, emoji: p.emoji, lines: p.lines, subtitle: p.subtitle ?? `Daily Poem ${number} of ${TOTAL_POEMS}` };
  }
  const idx = number - CURATED_POEMS.length - 1;
  const animal = ANIMAL_COUPLETS[idx % ANIMAL_COUPLETS.length];
  const closer = CLOSING_COUPLETS[(Math.floor(idx / ANIMAL_COUPLETS.length) + idx) % CLOSING_COUPLETS.length];
  return {
    number,
    title: `The ${animal.name}`,
    emoji: animal.emoji,
    subtitle: `Daily Poem ${number} of ${TOTAL_POEMS}`,
    lines: [animal.lines[0], animal.lines[1], closer[0], closer[1]],
  };
}

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------

function normalizeLine(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

function familyIndexForChunk(chunk: string): number {
  return FAMILIES.findIndex((f) => f.chunk === chunk.toLowerCase());
}

function quotedStrings(text: string): string[] {
  const out: string[] = [];
  const re = /["'`]([a-zA-Z]{1,6})["'`]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push(m[1].toLowerCase());
  return out;
}

function stringsFromArgs(args: Record<string, unknown> | undefined, keys: string[]): string[] {
  if (!args) return [];
  for (const key of keys) {
    const v = args[key];
    if (typeof v === 'string' && v.trim()) return v.split(/[\s,+]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (Array.isArray(v)) {
      const list = v.filter((x): x is string => typeof x === 'string').map((s) => s.toLowerCase());
      if (list.length) return list;
    }
  }
  return [];
}

function storageKey(profileId: string | undefined, key: string): string {
  return `xplore:${SLUG}:${profileId || 'kid'}:${key}`;
}

function readStoredNumber(profileId: string | undefined, key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(storageKey(profileId, key));
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : fallback;
  } catch {
    return fallback;
  }
}

function writeStoredNumber(profileId: string | undefined, key: string, value: number): void {
  try {
    window.localStorage.setItem(storageKey(profileId, key), String(value));
  } catch {
    // storage unavailable — progress stays in memory for this session
  }
}

type HighlightMode = 'focus' | 'all' | 'off';

interface ChunkSpan {
  text: string;
  kind: 'plain' | 'vowel' | 'digraph';
}

function splitWordIntoChunks(word: string, active: Set<string>): ChunkSpan[] {
  const out: ChunkSpan[] = [];
  const lower = word.toLowerCase();
  let i = 0;
  let plain = '';
  while (i < word.length) {
    let matched = '';
    for (const chunk of ALL_CHUNKS) {
      if (active.has(chunk) && lower.startsWith(chunk, i)) {
        matched = chunk;
        break;
      }
    }
    if (matched) {
      if (plain) {
        out.push({ text: plain, kind: 'plain' });
        plain = '';
      }
      out.push({ text: word.slice(i, i + matched.length), kind: VOWEL_CHUNK_SET.has(matched) ? 'vowel' : 'digraph' });
      i += matched.length;
    } else {
      plain += word[i];
      i += 1;
    }
  }
  if (plain) out.push({ text: plain, kind: 'plain' });
  return out;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ------------------------------------------------------------
// Component
// ------------------------------------------------------------

export const PhonogramChunkStudio: React.FC<CurriculumAppWindowProps> = ({
  visualTheme,
  aiDisplayName = 'Compass',
  profileId,
  enrollmentId,
  mcpCommand,
  mcpLive,
  dictation,
  onCoinsUpdated,
  onCurriculumUpdated,
  onNotify,
}) => {
  const today = useMemo(() => new Date(), []);
  const weekday = WEEKDAYS[today.getDay()];

  const [lesson, setLesson] = useState<number>(() => readStoredNumber(profileId, 'lesson', 18));
  const [poemNumber, setPoemNumber] = useState<number>(() => clampPoemNumber(readStoredNumber(profileId, 'poem', 1)));
  const [familyIdx, setFamilyIdx] = useState<number>(() => (readStoredNumber(profileId, 'lesson', 18) - 1) % FAMILIES.length);
  const [wordIdx, setWordIdx] = useState(0);
  const [tray, setTray] = useState<string[]>([]);
  const [builtWords, setBuiltWords] = useState<Set<string>>(() => new Set());
  const [mcpPlaced, setMcpPlaced] = useState<{ chunk: string; nonce: number } | null>(null);
  const [mcpAssisted, setMcpAssisted] = useState(false);

  const [highlightMode, setHighlightMode] = useState<HighlightMode>('focus');
  const [mcpHighlight, setMcpHighlight] = useState<{ chunks: string[]; nonce: number } | null>(null);
  const [copyMode, setCopyMode] = useState<'typing' | 'dictation'>(() => (today.getDay() === 4 ? 'dictation' : 'typing'));
  const [typed, setTyped] = useState<string[]>([]);
  const [readingLine, setReadingLine] = useState<number | null>(null);

  const [lastCommand, setLastCommand] = useState<CanvasMcpCommand | null>(null);
  const [hint, setHint] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [isTalking, setIsTalking] = useState(false);
  const [recital, setRecital] = useState<{ matched: number; total: number; text: string } | null>(null);
  const [claiming, setClaiming] = useState(false);

  const appliedCommandIds = useRef<Set<string>>(new Set());
  const copyInputs = useRef<Array<HTMLInputElement | null>>([]);
  const canvasTimer = useRef<number>(0);

  const family = FAMILIES[((familyIdx % FAMILIES.length) + FAMILIES.length) % FAMILIES.length];
  const target = family.words[wordIdx % family.words.length];
  const poem = useMemo(() => getDailyPoem(poemNumber), [poemNumber]);

  const trayWord = tray.join('');
  const trayIsWord = trayWord === target.word;
  const trayUsesChunk = tray.includes(family.chunk) || !target.tiles.includes(family.chunk);
  const copyDone = poem.lines.map((line, i) => normalizeLine(typed[i] ?? '') === normalizeLine(line));
  const copyCount = copyDone.filter(Boolean).length;
  const familyComplete = family.words.every((fw) => builtWords.has(fw.word));
  const recitalPassed = recital ? recital.matched / Math.max(1, recital.total) >= 0.6 : false;
  const canClaim = copyCount === poem.lines.length || familyComplete || recitalPassed;
  const listening = isTalking || dictation?.status === 'listening';

  // Persist lesson / poem counters on this Device
  useEffect(() => writeStoredNumber(profileId, 'lesson', lesson), [profileId, lesson]);
  useEffect(() => writeStoredNumber(profileId, 'poem', poemNumber), [profileId, poemNumber]);

  // Reset copywork whenever the poem changes
  useEffect(() => {
    setTyped(poem.lines.map(() => ''));
    setRecital(null);
  }, [poem]);

  useEffect(() => () => stopAllSpeech(), []);

  // Stop local talk state when the shell dictation pipeline settles
  useEffect(() => {
    if (isTalking && dictation && (dictation.status === 'idle' || dictation.status === 'error')) setIsTalking(false);
  }, [dictation, isTalking]);

  const activeChunkSet = useMemo<Set<string>>(() => {
    if (highlightMode === 'off') return new Set();
    if (highlightMode === 'all') return new Set(ALL_CHUNKS);
    if (mcpHighlight && mcpHighlight.chunks.length) return new Set(mcpHighlight.chunks);
    return new Set([family.chunk, family.partner]);
  }, [highlightMode, mcpHighlight, family]);

  // ---------- Canvas state snapshot for Compass (debounced) ----------
  const canvasState = useMemo(
    () => ({
      lesson,
      chunk: family.chunk,
      chunkSound: family.sound,
      targetWord: target.word,
      targetTiles: target.tiles,
      trayTiles: tray,
      trayIsWord,
      wordsBuilt: family.words.filter((fw) => builtWords.has(fw.word)).map((fw) => fw.word),
      poemNumber: poem.number,
      poemTitle: poem.title,
      copyMode,
      copyLinesDone: copyCount,
      copyLinesTotal: poem.lines.length,
      recitalMatched: recital?.matched ?? null,
      recitalTotal: recital?.total ?? null,
    }),
    [lesson, family, target, tray, trayIsWord, builtWords, poem, copyMode, copyCount, recital]
  );

  useEffect(() => {
    window.clearTimeout(canvasTimer.current);
    canvasTimer.current = window.setTimeout(() => {
      void postKidCanvasState({
        appSlug: SLUG,
        appTitle: APP_TITLE,
        enrollmentId: enrollmentId ?? null,
        unitNumber: poem.number,
        prompt: `Build "${target.word}" with the ${family.chunk} team, then copy "${poem.title}".`,
        state: canvasState,
        updatedAt: new Date().toISOString(),
      });
    }, 700);
    return () => window.clearTimeout(canvasTimer.current);
  }, [canvasState, enrollmentId, poem, target, family]);

  // ---------- MCP command handling ----------
  const applyCommand = useCallback(
    (cmd: CanvasMcpCommand, speak: boolean) => {
      if (cmd.appSlug && cmd.appSlug !== SLUG) return;
      if (appliedCommandIds.current.has(cmd.commandId)) return;
      appliedCommandIds.current.add(cmd.commandId);
      setLastCommand(cmd);
      if (cmd.spokenHint) setHint(cmd.spokenHint);

      if (cmd.toolName === 'phonogram.place_tiles') {
        const fromArgs = stringsFromArgs(cmd.args, ['chunk', 'phonogram', 'tile', 'tiles', 'team']);
        const candidates = [...fromArgs, ...quotedStrings(cmd.displayTag)];
        const chunk = candidates.find((c) => familyIndexForChunk(c) >= 0) ?? family.chunk;
        const nextFamilyIdx = familyIndexForChunk(chunk);
        const nextFamily = FAMILIES[nextFamilyIdx >= 0 ? nextFamilyIdx : familyIdx];
        const wantedWord = stringsFromArgs(cmd.args, ['word', 'target'])[0];
        let nextWordIdx = nextFamily === family ? wordIdx : 0;
        if (wantedWord) {
          const found = nextFamily.words.findIndex((fw) => fw.word === wantedWord);
          if (found >= 0) nextWordIdx = found;
        }
        if (nextFamilyIdx >= 0) setFamilyIdx(nextFamilyIdx);
        setWordIdx(nextWordIdx);
        setTray([...nextFamily.words[nextWordIdx].tiles]);
        setMcpPlaced({ chunk: nextFamily.chunk, nonce: Date.now() });
        setMcpAssisted(true);
        uiSfx.windowSnap();
      } else if (cmd.toolName === 'phonogram.highlight_chunks') {
        const fromArgs = stringsFromArgs(cmd.args, ['chunks', 'chunk', 'phonograms', 'teams']);
        const chunks = (fromArgs.length ? fromArgs : quotedStrings(cmd.displayTag)).filter((c) => ALL_CHUNKS.includes(c));
        setHighlightMode('focus');
        setMcpHighlight({ chunks: chunks.length ? chunks : [family.chunk, family.partner], nonce: Date.now() });
      }

      if (speak && cmd.spokenHint) void speakText(cmd.spokenHint);
    },
    [family, familyIdx, wordIdx]
  );

  useEffect(() => {
    if (mcpCommand) applyCommand(mcpCommand, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mcpCommand?.commandId]);

  const localHint = useCallback((): string => {
    if (!tray.length) {
      return family.kind === 'vowel'
        ? `Say "${target.word}" slowly. Which team of letters makes the ${family.sound.split(',')[0]} sound?`
        : `Say "${target.word}" slowly. Do you hear the ${family.chunk} sound at the start or at the end?`;
    }
    if (!trayIsWord) {
      const firstWrong = tray.findIndex((t, i) => t !== target.tiles[i]);
      if (firstWrong >= 0) return `Tap each tile and say its sound. Does tile ${firstWrong + 1} match what you hear in "${target.word}"?`;
      return `You are close! What sound comes next in "${target.word}"?`;
    }
    if (copyCount < poem.lines.length) return `Great building! Now look at line ${copyCount + 1} of the poem. Can you find the chunk team hiding in it?`;
    return 'Wonderful work! Can you read the whole poem aloud like a storyteller?';
  }, [tray, family, target, trayIsWord, copyCount, poem]);

  const handleNudge = useCallback(async (hintAttemptCount?: number, customPrompt?: string) => {
    setBusy(true);
    uiSfx.clickThunk();
    try {
      const res = await askKidMcpCoPilot({
        appSlug: SLUG,
        nudge: true,
        prompt: customPrompt,
        hintAttemptCount,
        state: canvasState,
        enrollmentId: enrollmentId ?? undefined,
      });
      if (res.ok && res.command) {
        applyCommand(res.command, false);
        const spoken = res.spokenHint || res.command.spokenHint || localHint();
        setHint(spoken);
        void speakText(spoken);
      } else {
        const fallback = localHint();
        setHint(fallback);
        void speakText(fallback);
      }
    } finally {
      setBusy(false);
    }
  }, [applyCommand, canvasState, enrollmentId, localHint]);

  // ---------- Board interactions ----------
  const addTile = (tile: string) => {
    uiSfx.clickThunk();
    setMcpAssisted(false);
    setTray((prev) => (prev.length >= 7 ? prev : [...prev, tile]));
  };

  const removeTileAt = (idx: number) => {
    uiSfx.clickThunk();
    setTray((prev) => prev.filter((_, i) => i !== idx));
  };

  const pickWord = (idx: number) => {
    uiSfx.clickThunk();
    setWordIdx(idx);
    setTray([]);
    setMcpPlaced(null);
    setMcpAssisted(false);
    void speakText(family.words[idx].word);
  };

  useEffect(() => {
    if (!trayIsWord) return;
    if (!builtWords.has(target.word)) {
      setBuiltWords((prev) => new Set(prev).add(target.word));
      if (!mcpAssisted) {
        uiSfx.windowSnap();
        setHint(
          trayUsesChunk
            ? `Yes! ${target.tiles.join(' + ')} = ${target.word}. The ${family.chunk} team stays together!`
            : `You spelled ${target.word}! Can you build it again using the ${family.chunk} team tile?`
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trayIsWord, target.word]);

  const nextFamily = () => {
    const next = (familyIdx + 1) % FAMILIES.length;
    setFamilyIdx(next);
    setWordIdx(0);
    setTray([]);
    setMcpPlaced(null);
    setMcpHighlight(null);
  };

  // ---------- Poem interactions ----------
  const readPoemAloud = useCallback(() => {
    uiSfx.clickThunk();
    setReadingLine(0);
    void speakText(`${poem.title}. ${poem.lines.join(' ')}`, {
      sentences: [poem.title, ...poem.lines],
      onSentence: (i) => setReadingLine(i === 0 ? null : i - 1),
      onEnd: () => setReadingLine(null),
    });
  }, [poem]);

  const speakLine = (i: number) => {
    uiSfx.clickThunk();
    setReadingLine(i);
    void speakText(poem.lines[i].replace(/[,;.!]+$/, ''), { onEnd: () => setReadingLine(null) });
  };

  const updateTyped = (i: number, value: string) => {
    setTyped((prev) => {
      const next = [...prev];
      next[i] = value;
      return next;
    });
    if (normalizeLine(value) === normalizeLine(poem.lines[i])) {
      uiSfx.windowSnap();
      const nextInput = copyInputs.current[i + 1];
      if (nextInput) {
        window.setTimeout(() => {
          nextInput.focus();
          if (copyMode === 'dictation') speakLine(i + 1);
        }, 120);
      }
    }
  };

  // ---------- Hold-to-read recital ----------
  const startRecital = useCallback(async () => {
    if (isTalking) return;
    stopAllSpeech();
    setIsTalking(true);
    uiSfx.dictationStart();
    const res = await startDictation();
    if (!res.ok || res.offline) {
      setIsTalking(false);
      onNotify('Voice reading is resting on this Device — read the poem to your Guide instead!');
    }
  }, [isTalking, onNotify]);

  const stopRecital = useCallback(async () => {
    if (!isTalking) return;
    setIsTalking(false);
    uiSfx.dictationStop();
    const res = await stopDictation();
    const text = (res.text ?? '').trim();
    if (!res.ok || !text) {
      setHint('I did not catch that. Hold the button and read one line at a time.');
      return;
    }
    const poemWords = normalizeLine(poem.lines.join(' ')).split(' ').filter(Boolean);
    const heard = new Set(normalizeLine(text).split(' ').filter(Boolean));
    const matched = poemWords.filter((pw) => heard.has(pw)).length;
    setRecital({ matched, total: poemWords.length, text });
    const praise =
      matched / Math.max(1, poemWords.length) >= 0.6
        ? `Beautiful reading! I heard ${matched} of ${poemWords.length} words.`
        : `Nice try! I heard ${matched} of ${poemWords.length} words. Want to read it once more, slowly?`;
    setHint(praise);
    void speakText(praise);
  }, [isTalking, poem]);

  // ---------- Completion ----------
  const handleClaim = useCallback(async () => {
    if (!canClaim || claiming) return;
    setClaiming(true);
    const notes = [
      `Poem ${poem.number}: ${poem.title}`,
      `copywork ${copyCount}/${poem.lines.length} (${copyMode})`,
      `${family.chunk} family built ${family.words.filter((fw) => builtWords.has(fw.word)).length}/${family.words.length}`,
      recital ? `read aloud ${recital.matched}/${recital.total} words` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    try {
      if (enrollmentId) {
        const res = await postKidCurriculumProgress({
          enrollmentId,
          unitsDelta: 1,
          unitNumber: poem.number,
          status: 'done',
          notes,
          transcript: recital?.text,
        });
        if (res.ok) {
          uiSfx.coinMintFanfare();
          if (typeof res.balance === 'number') onCoinsUpdated?.(res.balance, res.coinsAwarded ?? 0, `${APP_TITLE} complete`);
          onCurriculumUpdated?.();
          onNotify(
            res.coinsAwarded
              ? `Poem complete! +${res.coinsAwarded} Coins`
              : res.submissionId
                ? 'Sent to your Guide for review — +15 Coins after approval!'
                : 'Poem complete — great reading!'
          );
        } else {
          onNotify('Saved on this Device — it will sync when your Guide connects.');
        }
      } else {
        uiSfx.windowSnap();
        onNotify('Saved on this Device — it will sync when your Guide connects.');
      }
      if (copyCount === poem.lines.length || recitalPassed) setPoemNumber((n) => clampPoemNumber(n + 1));
      if (familyComplete) {
        setLesson((l) => l + 1);
        nextFamily();
        setBuiltWords(new Set());
      }
    } finally {
      setClaiming(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canClaim, claiming, poem, copyCount, copyMode, family, builtWords, recital, enrollmentId, recitalPassed, familyComplete, onCoinsUpdated, onCurriculumUpdated, onNotify]);

  // ---------- Render helpers ----------
  const renderTile = (tile: string, key: string, onClick: () => void, extra = '') => (
    <button
      key={key}
      type="button"
      className={`xpc-tile ${VOWEL_TILES.has(tile) ? 'is-vowel' : 'is-consonant'} ${tile.length > 1 ? 'is-team' : ''} ${extra}`}
      onClick={onClick}
      onMouseEnter={() => uiSfx.hoverPop()}
      aria-label={`${tile} tile`}
    >
      {tile}
    </button>
  );

  const renderChunkWord = (word: string, chunk: string) => {
    const idx = word.indexOf(chunk);
    if (idx < 0) return word;
    return (
      <>
        {word.slice(0, idx)}
        <b className="xpc-chip-chunk">{chunk}</b>
        {word.slice(idx + chunk.length)}
      </>
    );
  };

  const highlightPulseKey = mcpHighlight?.nonce ?? 0;
  const equation = trayIsWord ? `${target.tiles.join(' + ')} = ${target.word}` : `${tray.length ? tray.join(' + ') : '?'} → ${target.word}`;

  return (
    <div className="xpc-root" data-visual-theme={visualTheme} data-testid="phonogram-chunk-studio">
      <style>{CSS}</style>

      <header className="xpc-head">
        <div className="xpc-head-title">
          <strong>Phonogram &amp; Chunk Studio</strong>
          <span>
            All About Reading Level 2 · Lesson {lesson} · {weekday}
            {copyMode === 'dictation' ? ' · Audio Dictation' : ''}
          </span>
        </div>
        <span className={`xpc-live ${mcpLive ? 'is-live' : ''}`}>{mcpLive ? `✦ ${aiDisplayName} MCP · Live` : '✦ Offline Tutor'}</span>
      </header>

      <div className="xpc-body">
        {/* ---------------- Left: Magnetic Phonogram Board ---------------- */}
        <section className="xpc-board" aria-label="Magnetic Phonogram Board">
          <h3 className="xpc-section-title">
            <Magnet size={18} aria-hidden /> Magnetic Phonogram Board
          </h3>

          <div className="xpc-rail">
            {CONSONANT_ROWS.map((row, r) => (
              <div className="xpc-tile-row" key={`c${r}`}>
                {row.map((tile) => renderTile(tile, `c-${tile}`, () => addTile(tile), tile === family.chunk ? 'is-focus' : ''))}
              </div>
            ))}
          </div>
          <div className="xpc-rail">
            <div className="xpc-tile-row">
              {VOWEL_ROW.map((tile) => renderTile(tile, `v-${tile}`, () => addTile(tile), tile === family.chunk ? 'is-focus' : ''))}
            </div>
          </div>

          <div className="xpc-target">
            <span className="xpc-target-emoji" aria-hidden>{target.emoji}</span>
            <div className="xpc-target-text">
              <span>Build the word</span>
              <strong>{target.word}</strong>
            </div>
            <button type="button" className="xpc-mini-btn" onClick={() => void speakText(target.word)} title="Hear the word">
              <Volume2 size={16} aria-hidden /> Hear it
            </button>
          </div>

          <div className="xpc-tray-wrap">
            {mcpPlaced && lastCommand?.toolName === 'phonogram.place_tiles' ? (
              <span className="xpc-mcp-callout" key={`callout-${mcpPlaced.nonce}`}>{lastCommand.displayTag}</span>
            ) : null}
            <div className={`xpc-tray ${trayIsWord ? 'is-done' : ''}`} aria-label="Word building tray">
              {tray.length === 0 ? <span className="xpc-tray-empty">Tap tiles to build “{target.word}”</span> : null}
              {tray.map((tile, i) =>
                renderTile(
                  tile,
                  `t-${i}-${tile}-${mcpPlaced?.nonce ?? 0}`,
                  () => removeTileAt(i),
                  mcpPlaced && tile === mcpPlaced.chunk ? 'is-mcp-placed' : mcpPlaced ? 'is-mcp-fade' : 'is-snapped'
                )
              )}
            </div>
            <div className="xpc-equation-row">
              <span className={`xpc-equation ${trayIsWord ? 'is-done' : ''}`}>{equation}</span>
              <button type="button" className="xpc-mini-btn" onClick={() => { setTray([]); setMcpPlaced(null); }} disabled={!tray.length}>
                <Eraser size={15} aria-hidden /> Clear
              </button>
            </div>
          </div>

          <div className="xpc-practice">
            <span className="xpc-practice-label">Practice words for -{family.chunk.toUpperCase()}:</span>
            <div className="xpc-chip-row">
              {family.words.map((fw, i) => (
                <button
                  key={fw.word}
                  type="button"
                  className={`xpc-chip ${i === wordIdx ? 'is-active' : ''} ${builtWords.has(fw.word) ? 'is-built' : ''}`}
                  onClick={() => pickWord(i)}
                >
                  {renderChunkWord(fw.word, family.chunk)}
                  {builtWords.has(fw.word) ? <span className="xpc-chip-check">✓</span> : null}
                </button>
              ))}
              <button type="button" className="xpc-chip xpc-chip-next" onClick={nextFamily} title="Try another sound team">
                Next team →
              </button>
            </div>
            <span className="xpc-sound-note">The “{family.chunk}” team says {family.sound}.</span>
          </div>
        </section>

        {/* ---------------- Right: Daily Poem & Chunk Copywork ---------------- */}
        <section className="xpc-poem-col" aria-label="Daily Poem and Chunk Copywork">
          <h3 className="xpc-section-title">
            <PawPrint size={18} aria-hidden /> Daily Poem &amp; Chunk Copywork
          </h3>

          <div className="xpc-paper xpc-poem-card">
            <div className="xpc-poem-art" aria-hidden>{poem.emoji}</div>
            <div className="xpc-poem-text">
              <div className="xpc-poem-titlebar">
                <div>
                  <h4>{poem.title}</h4>
                  <span className="xpc-poem-sub">{poem.subtitle}</span>
                </div>
                <div className="xpc-poem-nav">
                  <button type="button" className="xpc-mini-btn" onClick={() => setPoemNumber((n) => clampPoemNumber(n - 1))} disabled={poem.number <= 1} aria-label="Previous poem">‹</button>
                  <span>Poem {poem.number}/{TOTAL_POEMS}</span>
                  <button type="button" className="xpc-mini-btn" onClick={() => setPoemNumber((n) => clampPoemNumber(n + 1))} disabled={poem.number >= TOTAL_POEMS} aria-label="Next poem">›</button>
                </div>
              </div>
              <div className="xpc-poem-lines" key={`hl-${highlightPulseKey}`}>
                {poem.lines.map((line, li) => (
                  <p key={li} className={`xpc-poem-line ${readingLine === li ? 'is-reading' : ''}`}>
                    {line.split(/(\s+)/).map((token, ti) =>
                      /^\s+$/.test(token) ? (
                        token
                      ) : (
                        <span key={ti}>
                          {splitWordIntoChunks(token, activeChunkSet).map((part, pi) =>
                            part.kind === 'plain' ? (
                              <React.Fragment key={pi}>{part.text}</React.Fragment>
                            ) : (
                              <mark key={pi} className={`xpc-mark is-${part.kind} ${mcpHighlight ? 'is-pulse' : ''}`}>{part.text}</mark>
                            )
                          )}
                        </span>
                      )
                    )}
                  </p>
                ))}
              </div>
              <div className="xpc-legend">
                <span className="xpc-legend-chip is-vowel">Vowel Chunks (Amber)</span>
                <span className="xpc-legend-chip is-digraph">Digraphs (Pine-Teal)</span>
                <div className="xpc-seg" role="group" aria-label="Chunk highlights">
                  {(['focus', 'all', 'off'] as HighlightMode[]).map((m) => (
                    <button key={m} type="button" className={highlightMode === m ? 'is-on' : ''} onClick={() => { setHighlightMode(m); setMcpHighlight(null); }}>
                      {m === 'focus' ? 'Focus' : m === 'all' ? 'All' : 'Off'}
                    </button>
                  ))}
                </div>
                <button type="button" className="xpc-mini-btn" onClick={readPoemAloud} title="Read the poem aloud">
                  <Volume2 size={15} aria-hidden /> Listen
                </button>
              </div>
            </div>
          </div>

          <div className="xpc-paper xpc-copy">
            {poem.lines.map((line, i) => (
              <div key={`${poem.number}-${i}`} className={`xpc-copy-line ${copyDone[i] ? 'is-done' : ''}`}>
                {copyMode === 'typing' ? <span className="xpc-copy-ghost" aria-hidden>{line}</span> : null}
                <input
                  ref={(el) => {
                    copyInputs.current[i] = el;
                  }}
                  className="xpc-copy-input"
                  value={typed[i] ?? ''}
                  onChange={(e) => updateTyped(i, e.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                  aria-label={copyMode === 'typing' ? `Copy line ${i + 1}` : `Write line ${i + 1} from dictation`}
                  placeholder={copyMode === 'dictation' ? `Line ${i + 1}: listen, then type what you hear` : ''}
                />
                {copyMode === 'dictation' ? (
                  <button type="button" className="xpc-line-speak" onClick={() => speakLine(i)} aria-label={`Hear line ${i + 1}`}>
                    <Volume2 size={15} aria-hidden />
                  </button>
                ) : null}
                {copyDone[i] ? <span className="xpc-copy-check" aria-label="Line copied">✓</span> : null}
              </div>
            ))}
            <div className="xpc-copy-foot">
              <div className="xpc-seg" role="group" aria-label="Copywork mode">
                <button type="button" className={copyMode === 'typing' ? 'is-on' : ''} onClick={() => setCopyMode('typing')}>
                  <Keyboard size={14} aria-hidden /> Copywork: Typing
                </button>
                <button
                  type="button"
                  className={copyMode === 'dictation' ? 'is-on' : ''}
                  onClick={() => {
                    setCopyMode('dictation');
                    const first = copyDone.findIndex((d) => !d);
                    if (first >= 0) {
                      speakLine(first);
                      window.setTimeout(() => copyInputs.current[first]?.focus(), 60);
                    }
                  }}
                >
                  <Headphones size={14} aria-hidden /> Thursday Audio Dictation
                </button>
              </div>
              <span className="xpc-copy-count">{copyCount}/{poem.lines.length} lines</span>
            </div>
          </div>
        </section>
      </div>

      <CompassCoPilotBar
        appSlug={SLUG}
        appTitle={APP_TITLE}
        visualTheme={visualTheme}
        displayName={aiDisplayName}
        mcpLive={mcpLive}
        lastCommand={lastCommand}
        hintText={hint || `The '${family.chunk}' team makes ${family.sound}. Let's lock it into '${target.word}'!`}
        problemKey={`${family.chunk}-${target.word}-${poem.number}`}
        promptChips={['Sound out the chunk', 'Check my tiles']}
        nudgeLabel="✦ Nudge Me"
        talkLabel="Hold Right Cmd to Read Aloud"
        busy={busy}
        isListening={listening}
        onNudge={(attempt) => void handleNudge(attempt)}
        onSelectPromptChip={(prompt, attempt) => void handleNudge(attempt, prompt)}
        onStartTalk={() => void startRecital()}
        onStopTalk={() => void stopRecital()}
        onReadAloud={readPoemAloud}
        secondaryAction={{
          label: claiming ? 'Saving…' : 'Done: Claim +15 Coins →',
          onClick: () => void handleClaim(),
          disabled: !canClaim || claiming,
          tone: 'emerald',
        }}
      />
    </div>
  );
};

export default PhonogramChunkStudio;

// ------------------------------------------------------------
// Scoped styles (4-theme parity via data-visual-theme; zero backdrop-filter)
// ------------------------------------------------------------

const CSS = `
.xpc-root {
  --xpc-ivory: #FAF7F0;
  --xpc-ink: #18181B;
  --xpc-amber: #F59E0B;
  --xpc-amber-soft: rgba(245, 158, 11, 0.26);
  --xpc-teal: #0F766E;
  --xpc-teal-soft: rgba(15, 118, 110, 0.18);
  --xpc-consonant: #3B5B8C;
  --xpc-consonant-edge: #26406a;
  --xpc-vowel: #C2413A;
  --xpc-vowel-edge: #8f2a25;
  --xpc-rail: var(--xplore-surface-tile, #1d2534);
  --xpc-rail-edge: var(--xplore-border-strong, rgba(255,255,255,0.2));
  --xpc-radius: 12px;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--xplore-surface-window, #121720);
  color: var(--xplore-text-primary, #f3f4f6);
  font-family: var(--xplore-font-sans, system-ui, sans-serif);
  overflow: hidden;
}
.xpc-root[data-visual-theme='fieldcraft'] {
  --xpc-rail: linear-gradient(180deg, #d9b98a 0%, #c49a63 100%);
  --xpc-rail-edge: #8a6a3e;
}
.xpc-root[data-visual-theme='toybox'] { --xpc-radius: 16px; --xpc-rail: #fef9c3; --xpc-rail-edge: #1e293b; }
.xpc-root[data-visual-theme='maker'] { --xpc-radius: 10px; --xpc-rail: #e5e8ee; --xpc-rail-edge: #9aa2b1; }

.xpc-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.11));
}
.xpc-head-title { display: flex; flex-direction: column; min-width: 0; }
.xpc-head-title strong { font-size: 17px; letter-spacing: -0.01em; }
.xpc-head-title span { font-size: 12.5px; color: var(--xplore-text-muted, #9ca3af); }
.xpc-live {
  flex: none; font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 999px;
  border: 1px solid var(--xplore-border-strong, rgba(255,255,255,0.2)); color: var(--xplore-text-muted, #9ca3af);
}
.xpc-live.is-live { color: #10b981; border-color: rgba(16,185,129,0.55); background: rgba(16,185,129,0.12); }

.xpc-body {
  flex: 1; min-height: 0;
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}
@media (max-width: 860px) { .xpc-body { grid-template-columns: 1fr; overflow-y: auto; } }

.xpc-board, .xpc-poem-col {
  min-height: 0; overflow-y: auto; padding: 14px 16px;
  display: flex; flex-direction: column; gap: 12px;
}
.xpc-board { border-right: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.11)); }
.xpc-section-title {
  margin: 0; display: flex; align-items: center; gap: 8px;
  font-size: 14px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase;
}

.xpc-rail {
  background: var(--xpc-rail);
  border: 2px solid var(--xpc-rail-edge);
  border-radius: var(--xpc-radius);
  padding: 10px;
  display: flex; flex-direction: column; gap: 8px;
  box-shadow: inset 0 -3px 0 rgba(0,0,0,0.12);
}
.xpc-root[data-visual-theme='toybox'] .xpc-rail { box-shadow: 0 4px 0 #1e293b; }
.xpc-tile-row { display: flex; flex-wrap: wrap; gap: 6px; }

.xpc-tile {
  min-width: 38px; height: 42px; padding: 0 8px;
  border-radius: 8px; border: none;
  font: 700 20px/1 var(--xplore-font-sans, system-ui, sans-serif);
  color: #fff; cursor: pointer;
  transition: transform 90ms ease, box-shadow 120ms ease, filter 120ms ease;
}
.xpc-tile.is-consonant { background: linear-gradient(180deg, #4a6ea6 0%, var(--xpc-consonant) 100%); box-shadow: 0 3px 0 var(--xpc-consonant-edge); }
.xpc-tile.is-vowel { background: linear-gradient(180deg, #d9574f 0%, var(--xpc-vowel) 100%); box-shadow: 0 3px 0 var(--xpc-vowel-edge); }
.xpc-root[data-visual-theme='toybox'] .xpc-tile { border: 2px solid #1e293b; box-shadow: 0 3px 0 #1e293b; }
.xpc-tile:hover { transform: translateY(-2px); filter: brightness(1.07); }
.xpc-tile:active { transform: translateY(2px); box-shadow: none; }
.xpc-tile.is-focus { outline: 2px dashed var(--xpc-amber); outline-offset: 2px; }
.xpc-tile.is-snapped { animation: xpc-snap 180ms ease-out; }
.xpc-tile.is-mcp-placed {
  background: linear-gradient(180deg, #fbbf24 0%, #f59e0b 100%) !important;
  color: #3b2300; box-shadow: 0 0 0 3px rgba(245,158,11,0.35), 0 0 18px rgba(245,158,11,0.65) !important;
  animation: xpc-slide-in 520ms cubic-bezier(.2,.9,.25,1.2);
}
.xpc-tile.is-mcp-fade { animation: xpc-fade-in 420ms ease-out; }
@keyframes xpc-snap { from { transform: scale(0.82); } to { transform: scale(1); } }
@keyframes xpc-slide-in { 0% { transform: translateY(-46px) scale(0.9); opacity: 0; } 70% { transform: translateY(4px) scale(1.06); opacity: 1; } 100% { transform: translateY(0) scale(1); } }
@keyframes xpc-fade-in { from { opacity: 0; } to { opacity: 1; } }

.xpc-target {
  display: flex; align-items: center; gap: 12px; padding: 8px 12px;
  border-radius: var(--xpc-radius); border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.11));
  background: var(--xplore-surface-elevated, #151b26);
}
.xpc-target-emoji { font-size: 34px; line-height: 1; }
.xpc-target-text { display: flex; flex-direction: column; flex: 1; }
.xpc-target-text span { font-size: 12px; color: var(--xplore-text-muted, #9ca3af); }
.xpc-target-text strong { font-size: 24px; letter-spacing: 0.04em; }

.xpc-mini-btn {
  display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; min-height: 32px;
  border-radius: 999px; border: 1px solid var(--xplore-border-strong, rgba(255,255,255,0.2));
  background: var(--xplore-surface-tile, #1d2534); color: inherit; font: 600 13px/1 var(--xplore-font-sans, system-ui, sans-serif);
  cursor: pointer;
}
.xpc-mini-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.xpc-mini-btn:hover:not(:disabled) { border-color: var(--xplore-accent, #38bdf8); }

.xpc-tray-wrap { position: relative; display: flex; flex-direction: column; gap: 8px; padding-top: 14px; }
.xpc-mcp-callout {
  position: absolute; top: -12px; right: 10px; z-index: 2;
  font: 600 12px/1 var(--xplore-font-mono, monospace);
  padding: 6px 10px; border-radius: 8px;
  background: #fff7e6; color: #7c4a03; border: 1.5px solid var(--xpc-amber);
  box-shadow: 0 4px 12px rgba(245,158,11,0.25);
  animation: xpc-fade-in 300ms ease-out;
}
.xpc-tray {
  min-height: 66px; display: flex; align-items: center; justify-content: center; gap: 6px; flex-wrap: wrap;
  padding: 10px; border-radius: var(--xpc-radius);
  background: var(--xpc-rail); border: 2px solid var(--xpc-rail-edge);
  box-shadow: inset 0 3px 8px rgba(0,0,0,0.22);
  transition: border-color 160ms ease;
}
.xpc-tray.is-done { border-color: var(--xplore-semantic-ok, #10b981); }
.xpc-tray-empty { font-size: 14px; opacity: 0.75; }
.xpc-root[data-visual-theme='fieldcraft'] .xpc-tray-empty { color: #3d2a12; }
.xpc-equation-row { display: flex; align-items: center; justify-content: center; gap: 10px; }
.xpc-equation {
  font: 600 16px/1 var(--xplore-font-sans, system-ui, sans-serif); padding: 7px 14px; border-radius: 999px;
  background: var(--xpc-ivory); color: var(--xpc-ink); border: 1px solid rgba(24,24,27,0.18);
}
.xpc-equation.is-done { border-color: #10b981; box-shadow: 0 0 0 2px rgba(16,185,129,0.2); }

.xpc-practice { display: flex; flex-direction: column; gap: 6px; }
.xpc-practice-label { font-size: 12px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--xplore-text-muted, #9ca3af); }
.xpc-chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
.xpc-chip {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 6px 12px; border-radius: 8px; cursor: pointer;
  background: var(--xpc-ivory); color: var(--xpc-ink); border: 1.5px solid rgba(24,24,27,0.2);
  font: 600 16px/1 var(--xplore-font-sans, system-ui, sans-serif);
}
.xpc-chip.is-active { border-color: var(--xpc-amber); box-shadow: 0 0 0 2px var(--xpc-amber-soft); }
.xpc-chip.is-built { border-color: #10b981; }
.xpc-chip-chunk { color: #b45309; font-weight: 800; }
.xpc-chip-check { color: #059669; font-size: 13px; }
.xpc-chip-next { background: transparent; color: inherit; border-style: dashed; border-color: var(--xplore-border-strong, rgba(255,255,255,0.2)); }
.xpc-sound-note { font-size: 13px; color: var(--xplore-text-muted, #9ca3af); }

.xpc-paper {
  background: var(--xpc-ivory); color: var(--xpc-ink);
  border-radius: var(--xpc-radius); border: 1px solid rgba(24,24,27,0.14);
  box-shadow: 0 6px 18px rgba(0,0,0,0.14);
}
.xpc-root[data-visual-theme='toybox'] .xpc-paper { border: 2px solid #1e293b; box-shadow: 0 4px 0 #1e293b; }
.xpc-poem-card { display: flex; gap: 14px; padding: 14px; }
.xpc-poem-art {
  flex: none; width: 120px; min-height: 140px; border-radius: 10px;
  display: flex; align-items: center; justify-content: center; font-size: 72px;
  background: linear-gradient(160deg, #e8f0dc 0%, #cfe0b8 100%); border: 1px solid rgba(24,24,27,0.12);
}
.xpc-poem-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.xpc-poem-titlebar { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.xpc-poem-titlebar h4 { margin: 0; font: 600 26px/1.1 Georgia, 'Times New Roman', serif; }
.xpc-poem-sub { font-size: 12.5px; color: #57534e; }
.xpc-poem-nav { display: flex; align-items: center; gap: 4px; font-size: 12px; color: #57534e; white-space: nowrap; }
.xpc-poem-nav .xpc-mini-btn { background: #fff; color: var(--xpc-ink); border-color: rgba(24,24,27,0.2); min-height: 26px; padding: 3px 9px; }
.xpc-poem-lines { display: flex; flex-direction: column; }
.xpc-poem-line { margin: 0; font: 400 19px/1.55 Georgia, 'Times New Roman', serif; border-radius: 6px; padding: 0 4px; transition: background 160ms ease; }
.xpc-poem-line.is-reading { background: rgba(245,158,11,0.14); }
.xpc-mark { color: inherit; border-radius: 4px; padding: 0 1px; }
.xpc-mark.is-vowel { background: var(--xpc-amber-soft); box-shadow: inset 0 -2px 0 var(--xpc-amber); }
.xpc-mark.is-digraph { background: var(--xpc-teal-soft); box-shadow: inset 0 -2px 0 var(--xpc-teal); }
.xpc-mark.is-pulse { animation: xpc-pulse 900ms ease-in-out 3; }
@keyframes xpc-pulse { 0%, 100% { filter: none; } 50% { filter: saturate(2) brightness(0.95); transform: scale(1.04); } }
.xpc-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; }
.xpc-legend-chip { font-size: 11.5px; font-weight: 600; padding: 3px 8px; border-radius: 6px; border: 1px solid rgba(24,24,27,0.12); }
.xpc-legend-chip.is-vowel { background: var(--xpc-amber-soft); }
.xpc-legend-chip.is-digraph { background: var(--xpc-teal-soft); }
.xpc-paper .xpc-mini-btn { background: #fff; color: var(--xpc-ink); border-color: rgba(24,24,27,0.2); }

.xpc-seg { display: inline-flex; border: 1px solid rgba(24,24,27,0.2); border-radius: 999px; overflow: hidden; background: #fff; }
.xpc-seg button {
  display: inline-flex; align-items: center; gap: 4px; border: none; background: transparent; color: #3f3f46;
  font: 600 12px/1 var(--xplore-font-sans, system-ui, sans-serif); padding: 6px 10px; cursor: pointer;
}
.xpc-seg button.is-on { background: #18181b; color: #faf7f0; }

.xpc-copy { padding: 6px 16px 10px; }
.xpc-copy-line {
  position: relative; height: 52px; display: flex; align-items: flex-end;
  border-bottom: 1.5px solid rgba(24,24,27,0.22);
  background-image: linear-gradient(to bottom, transparent 22px, rgba(59,130,246,0.14) 22px, rgba(59,130,246,0.14) 23px, transparent 23px);
}
.xpc-copy-ghost, .xpc-copy-input {
  font: 400 26px/1 var(--xplore-font-sans, system-ui, sans-serif); letter-spacing: 0.01em;
  padding: 0 34px 8px 2px; white-space: pre;
}
.xpc-copy-ghost { position: absolute; left: 0; bottom: 0; color: rgba(24,24,27,0.24); pointer-events: none; overflow: hidden; max-width: 100%; }
.xpc-copy-input { position: relative; width: 100%; border: none; outline: none; background: transparent; color: var(--xpc-ink); caret-color: #b45309; }
.xpc-copy-input::placeholder { font-size: 15px; color: rgba(24,24,27,0.4); }
.xpc-copy-line.is-done .xpc-copy-input { color: #065f46; }
.xpc-copy-check { position: absolute; right: 6px; bottom: 10px; color: #059669; font-weight: 800; }
.xpc-line-speak {
  position: absolute; right: 30px; bottom: 8px; border: none; background: transparent; color: #57534e; cursor: pointer;
  display: inline-flex; padding: 4px;
}
.xpc-copy-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 10px; flex-wrap: wrap; }
.xpc-copy-count { font-size: 12.5px; color: #57534e; font-weight: 600; }
`;
