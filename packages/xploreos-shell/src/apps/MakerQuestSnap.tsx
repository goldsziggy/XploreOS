import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasMcpCommand, DeskFileEntry } from '@xploreos/shared';
import { Atom, Brush, Check, FlaskConical, Globe2, Hammer, ImagePlus, Lock, Mic, NotebookPen, RotateCw, Sparkles, Stamp } from 'lucide-react';
import {
  askKidMcpCoPilot,
  postKidCanvasState,
  postKidCurriculumProgress,
  type CurriculumAppWindowProps,
} from '../utils/curriculum-api';
import { CompassCoPilotBar } from '../components/CompassCoPilotBar';
import { fetchDeskFiles, resolveLoopbackUrl, speakText, startDictation, stopAllSpeech, stopDictation } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

// ============================================================
// Maker Quest Snap — Planet Codex, Science & Plus-Plus Lab, Friday Craft Queue
// Create Your Own Planet! (240 pages) · Real Science-4-Kids Book 1 (134 sections)
// Plus-Plus Excursion · Jr. Human Body Puzzle · Sequential Friday craft projects
// Offline-first: every prompt, section, build card and stamp is generated locally.
// ============================================================

const SLUG = 'maker-quest-snap';
const APP_TITLE = 'Maker Quest Snap';
const TOTAL_PLANET_PAGES = 240;
const TOTAL_SCIENCE_SECTIONS = 134;

type TabId = 'planet' | 'science' | 'craft';
type ScienceSub = 'rs4k' | 'plus' | 'body';

// ------------------------------------------------------------
// Deterministic RNG
// ------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ------------------------------------------------------------
// Create Your Own Planet! — 240-page prompt codex (10 categories x 24)
// ------------------------------------------------------------

interface CodexCategory {
  id: string;
  label: string;
  emoji: string;
  color: string;
  templates: string[];
  fills: string[];
  lore: string[];
}

const CODEX_CATEGORIES: CodexCategory[] = [
  {
    id: 'planet', label: 'Planet', emoji: '🪐', color: '#f59e0b',
    templates: ['Give your planet a name and draw it from space. Is it {x}?', 'How big is your planet compared to Earth? Draw it next to something {x}.', 'Does your planet have rings? Draw them {x}.', 'What color is your planet when the sun shines on it? Make it look {x}.', 'Draw your planet’s moons. Are they {x}?', 'Make a planet passport stamp that shows your planet looking {x}.'],
    fills: ['rocky and red', 'icy and blue', 'covered in jungles', 'striped like a gas giant'],
    lore: ['Planets are round because gravity pulls everything toward the middle.', 'Saturn’s rings are made of billions of chunks of ice and rock.', 'Some moons are bigger than the planet Mercury!'],
  },
  {
    id: 'sky', label: 'Sky', emoji: '🌌', color: '#6366f1',
    templates: ['What does the sky look like at {x}?', 'How many suns light your planet at {x}? Draw them.', 'Invent a constellation you can see at {x}.', 'What color are the clouds at {x}?', 'Draw a sky creature that only flies at {x}.', 'Paint the sunset, then show what changes at {x}.'],
    fills: ['sunrise', 'noon', 'twilight', 'midnight'],
    lore: ['Our sky looks blue because air scatters blue sunlight the most.', 'Sunsets look orange because the light travels through more air.', 'A constellation is a picture people imagine by connecting stars.'],
  },
  {
    id: 'land', label: 'Land', emoji: '⛰️', color: '#a16207',
    templates: ['Draw a mountain range made of {x}.', 'What lives in a valley full of {x}?', 'Map a desert where the sand is {x}.', 'Invent a cave that sparkles with {x}.', 'Build a volcano that erupts {x}.', 'Design an island shaped like {x}.'],
    fills: ['crystals', 'giant mushrooms', 'soft moss', 'striped rocks'],
    lore: ['Mountains form when giant pieces of the ground push together.', 'Caves are often carved by water over thousands of years.', 'Volcanoes bring melted rock called magma up from deep inside.'],
  },
  {
    id: 'water', label: 'Water', emoji: '🌊', color: '#0ea5e9',
    templates: ['Is the ocean on your planet {x}? Draw a wave.', 'Draw a river that flows {x}.', 'What swims in a lake that is {x}?', 'Invent a waterfall that is {x}.', 'Show where rain goes when the ground is {x}.', 'Design a boat for water that is {x}.'],
    fills: ['purple', 'warm like soup', 'frozen solid', 'full of bubbles'],
    lore: ['Most of Earth is covered by ocean water.', 'Rivers always flow downhill toward lakes or the sea.', 'Water can be a solid, a liquid, or a gas.'],
  },
  {
    id: 'flora', label: 'Flora', emoji: '🌿', color: '#16a34a',
    templates: ['Invent a plant that grows {x}.', 'Draw a flower that opens only {x}.', 'Design a tree whose leaves are {x}.', 'What fruit grows {x}? Is it safe to eat?', 'Draw a seed that travels {x}.', 'Make a garden of plants that glow {x}.'],
    fills: ['upside down', 'in the dark', 'shaped like stars', 'on floating rocks'],
    lore: ['Plants make their own food from sunlight, air and water.', 'Some seeds fly on the wind like tiny helicopters.', 'Leaves are green because of something called chlorophyll.'],
  },
  {
    id: 'fauna', label: 'Fauna', emoji: '🦎', color: '#dc2626',
    templates: ['Invent a creature that lives in the {x}. What does it eat?', 'Draw a baby animal from the {x}.', 'How does an animal in the {x} stay safe?', 'Design a pet you could find in the {x}.', 'What sound does a creature in the {x} make?', 'Draw a family of animals that sleep in the {x}.'],
    fills: ['treetops', 'deep ocean', 'ice caves', 'desert dunes'],
    lore: ['Camouflage helps animals blend in so they can hide.', 'Animals that eat only plants are called herbivores.', 'Many deep-sea animals make their own light!'],
  },
  {
    id: 'people', label: 'Folk', emoji: '🏘️', color: '#db2777',
    templates: ['Who lives on your planet? Draw their {x}.', 'What do the people of your planet use for {x}?', 'Invent a holiday all about {x}.', 'Draw the {x} in the biggest town.', 'Design a flag that shows {x}.', 'What game do kids play using {x}?'],
    fills: ['houses', 'music', 'friendship', 'the night sky'],
    lore: ['People build homes using what they find nearby, like wood, clay or ice.', 'Flags use colors and shapes to tell a story about a place.', 'Every culture has its own songs and games.'],
  },
  {
    id: 'weather', label: 'Weather', emoji: '⛅', color: '#64748b',
    templates: ['What happens on your planet when it {x}?', 'Draw a weather report for a day when it {x}.', 'Design clothes for when it {x}.', 'How do plants feel when it {x}?', 'Invent a machine that helps when it {x}.', 'Write a weather song about when it {x}.'],
    fills: ['rains candy-colored drops', 'snows sideways', 'gets super windy', 'is foggy all day'],
    lore: ['Clouds are made of tiny drops of water floating in the air.', 'Wind is air moving from one place to another.', 'Snowflakes usually have six sides.'],
  },
  {
    id: 'map', label: 'Map', emoji: '🗺️', color: '#0d9488',
    templates: ['Make a map of your planet with a {x}.', 'Draw a compass rose and mark the {x}.', 'Show a path from your home to the {x}.', 'Add a map key symbol for the {x}.', 'Where is the {x}? North, south, east or west?', 'Plan an expedition to the {x}.'],
    fills: ['hidden treasure', 'tallest mountain', 'biggest lake', 'secret forest'],
    lore: ['A map key tells you what each symbol on a map means.', 'A compass rose shows north, south, east and west.', 'Explorers use maps to plan the safest path.'],
  },
  {
    id: 'story', label: 'Story', emoji: '📜', color: '#7c3aed',
    templates: ['Tell a story about a hero who finds {x}.', 'What happens when a visitor brings {x}?', 'Write about the day your planet lost {x}.', 'Invent a legend about {x}.', 'Draw a comic about {x}.', 'Tell how your planet’s creatures celebrate {x}.'],
    fills: ['a glowing stone', 'a lost moon', 'a talking tree', 'a map in a bottle'],
    lore: ['Every good story has a beginning, a middle and an end.', 'A legend is an old story people tell again and again.', 'Heroes often solve a problem by being brave and kind.'],
  },
];

interface CodexPage {
  page: number;
  category: CodexCategory;
  categoryIdx: number;
  prompt: string;
}

function getCodexPage(rawPage: number): CodexPage {
  const page = Math.min(TOTAL_PLANET_PAGES, Math.max(1, Math.round(rawPage) || 1));
  const categoryIdx = (page - 1) % CODEX_CATEGORIES.length;
  const category = CODEX_CATEGORIES[categoryIdx];
  const round = Math.floor((page - 1) / CODEX_CATEGORIES.length); // 0..23
  const template = category.templates[round % category.templates.length];
  const fill = category.fills[Math.floor(round / category.templates.length) % category.fills.length];
  return { page, category, categoryIdx, prompt: template.replace('{x}', fill) };
}

// ------------------------------------------------------------
// Inline SVG stamp generator (planet / flora / fauna) — safe, local, deterministic
// ------------------------------------------------------------

type StampKind = 'planet' | 'flora' | 'fauna';

interface StampSpec {
  kind: StampKind;
  seed: number;
}

const NAME_PARTS = {
  planet: [['Zor', 'Nov', 'Kel', 'Ari', 'Vex', 'Lum', 'Tor', 'Ise'], ['ba', 'ra', 'ion', 'eth', 'ix', 'ora', 'un', 'a'], ['-7', ' Prime', ' Major', '', ' IV', '-B']],
  flora: [['Glow', 'Moon', 'Star', 'Puff', 'Twirl', 'Frost', 'Sun', 'Velvet'], ['cap', 'bloom', 'fern', 'vine', 'petal', 'bud', 'leaf', 'sprout']],
  fauna: [['Fuzzy', 'Zippy', 'Sleepy', 'Spotted', 'Tiny', 'Giant', 'Glowing', 'Striped'], ['Skitterbug', 'Hopper', 'Wobblefin', 'Snorkel', 'Flutterpaw', 'Rumblehorn', 'Dozer', 'Crawlet']],
};

function stampName(spec: StampSpec): string {
  const rnd = mulberry32(spec.seed ^ 0x51ed);
  const parts = NAME_PARTS[spec.kind];
  const pick = (list: string[]) => list[Math.floor(rnd() * list.length)];
  if (spec.kind === 'planet') return `Planet ${pick(parts[0])}${pick(parts[1])}${pick(parts[2])}`;
  if (spec.kind === 'flora') return `${pick(parts[0])}${pick(parts[1])}`;
  return `${pick(parts[0])} ${pick(parts[1])}`;
}

const StampSvg: React.FC<{ spec: StampSpec; size?: number }> = ({ spec, size = 120 }) => {
  const rnd = mulberry32(spec.seed);
  const hue = Math.floor(rnd() * 360);
  const hue2 = (hue + 60 + Math.floor(rnd() * 180)) % 360;
  const clipId = `mqs-clip-${spec.kind}-${spec.seed}`;
  const frame = (
    <>
      <rect x="4" y="4" width="112" height="112" rx="10" fill="#FAF7F0" stroke="#18181B" strokeOpacity="0.35" strokeWidth="2" strokeDasharray="4 3" />
      <rect x="11" y="11" width="98" height="98" rx="6" fill={`hsl(${(hue + 180) % 360} 45% 92%)`} />
    </>
  );

  if (spec.kind === 'planet') {
    const r = 26 + Math.floor(rnd() * 10);
    const bands = 2 + Math.floor(rnd() * 3);
    const hasRing = rnd() > 0.45;
    const craters = Math.floor(rnd() * 4);
    const moon = rnd() > 0.5;
    return (
      <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={stampName(spec)}>
        {frame}
        {[0, 1, 2, 3, 4].map((i) => (
          <circle key={`s${i}`} cx={18 + rnd() * 84} cy={18 + rnd() * 84} r={0.8 + rnd()} fill="#18181B" opacity="0.35" />
        ))}
        <defs>
          <clipPath id={clipId}>
            <circle cx="60" cy="60" r={r} />
          </clipPath>
        </defs>
        {hasRing ? <ellipse cx="60" cy="60" rx={r + 16} ry={(r + 16) * 0.32} fill="none" stroke={`hsl(${hue2} 60% 55%)`} strokeWidth="4" opacity="0.6" /> : null}
        <circle cx="60" cy="60" r={r} fill={`hsl(${hue} 62% 58%)`} />
        <g clipPath={`url(#${clipId})`}>
          {Array.from({ length: bands }, (_, i) => (
            <rect key={`b${i}`} x="0" y={60 - r + ((i + 0.6) * 2 * r) / (bands + 0.6)} width="120" height={4 + rnd() * 6} fill={`hsl(${hue2} 55% ${48 + i * 6}%)`} opacity="0.7" />
          ))}
          {Array.from({ length: craters }, (_, i) => (
            <circle key={`c${i}`} cx={60 - r / 2 + rnd() * r} cy={60 - r / 2 + rnd() * r} r={2 + rnd() * 4} fill="#000" opacity="0.14" />
          ))}
          <circle cx={60 + r * 0.45} cy={60 + r * 0.35} r={r} fill="#000" opacity="0.14" />
        </g>
        {hasRing ? (
          <path d={`M ${60 - r - 16} 60 A ${r + 16} ${(r + 16) * 0.32} 0 0 0 ${60 + r + 16} 60`} fill="none" stroke={`hsl(${hue2} 60% 55%)`} strokeWidth="4" />
        ) : null}
        {moon ? <circle cx={96} cy={28} r={6} fill={`hsl(${hue2} 20% 80%)`} stroke="#18181B" strokeOpacity="0.25" /> : null}
      </svg>
    );
  }

  if (spec.kind === 'flora') {
    const petals = 5 + Math.floor(rnd() * 4);
    const leaves = 1 + Math.floor(rnd() * 3);
    const tall = 30 + rnd() * 16;
    const headY = 92 - tall;
    return (
      <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={stampName(spec)}>
        {frame}
        <ellipse cx="60" cy="96" rx="26" ry="5" fill="#78350f" opacity="0.25" />
        <path d={`M60 96 C ${54 + rnd() * 12} ${80} ${54 + rnd() * 12} ${headY + 16} 60 ${headY}`} stroke="hsl(130 45% 32%)" strokeWidth="4" fill="none" strokeLinecap="round" />
        {Array.from({ length: leaves }, (_, i) => {
          const y = 88 - i * 12;
          const dir = i % 2 === 0 ? 1 : -1;
          return <ellipse key={`l${i}`} cx={60 + dir * 11} cy={y} rx="11" ry="5" transform={`rotate(${dir * -28} ${60 + dir * 11} ${y})`} fill={`hsl(${110 + Math.floor(rnd() * 40)} 50% 42%)`} />;
        })}
        {Array.from({ length: petals }, (_, i) => {
          const a = (i / petals) * Math.PI * 2;
          const px = 60 + Math.cos(a) * 11;
          const py = headY + Math.sin(a) * 11;
          return <ellipse key={`p${i}`} cx={px} cy={py} rx="9" ry="5.5" transform={`rotate(${(a * 180) / Math.PI} ${px} ${py})`} fill={`hsl(${hue} 70% 62%)`} stroke="#18181B" strokeOpacity="0.2" />;
        })}
        <circle cx="60" cy={headY} r="6.5" fill={`hsl(${hue2} 80% 55%)`} />
      </svg>
    );
  }

  const legs = 2 + 2 * Math.floor(rnd() * 3);
  const eyes = 1 + Math.floor(rnd() * 3);
  const bodyW = 26 + rnd() * 10;
  const antennae = rnd() > 0.5;
  const spots = Math.floor(rnd() * 5);
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={stampName(spec)}>
      {frame}
      {Array.from({ length: legs }, (_, i) => {
        const x = 60 - bodyW * 0.7 + (i * (bodyW * 1.4)) / Math.max(1, legs - 1);
        return <line key={`g${i}`} x1={x} y1={70} x2={x + (i % 2 ? 3 : -3)} y2={92} stroke="#18181B" strokeWidth="3.5" strokeLinecap="round" />;
      })}
      <ellipse cx="60" cy="66" rx={bodyW} ry="18" fill={`hsl(${hue} 58% 56%)`} stroke="#18181B" strokeOpacity="0.3" strokeWidth="1.5" />
      {Array.from({ length: spots }, (_, i) => (
        <circle key={`sp${i}`} cx={60 - bodyW / 2 + rnd() * bodyW} cy={60 + rnd() * 12} r={2 + rnd() * 3} fill={`hsl(${hue2} 60% 40%)`} opacity="0.7" />
      ))}
      <circle cx="60" cy="42" r="15" fill={`hsl(${hue} 58% 62%)`} stroke="#18181B" strokeOpacity="0.3" strokeWidth="1.5" />
      {antennae ? (
        <>
          <path d="M53 30 Q48 18 44 16" stroke="#18181B" strokeWidth="2" fill="none" />
          <path d="M67 30 Q72 18 76 16" stroke="#18181B" strokeWidth="2" fill="none" />
          <circle cx="44" cy="16" r="3" fill={`hsl(${hue2} 80% 55%)`} />
          <circle cx="76" cy="16" r="3" fill={`hsl(${hue2} 80% 55%)`} />
        </>
      ) : (
        <>
          <ellipse cx="49" cy="30" rx="5" ry="8" fill={`hsl(${hue} 58% 50%)`} />
          <ellipse cx="71" cy="30" rx="5" ry="8" fill={`hsl(${hue} 58% 50%)`} />
        </>
      )}
      {Array.from({ length: eyes }, (_, i) => {
        const ex = 60 + (i - (eyes - 1) / 2) * 8;
        return (
          <g key={`e${i}`}>
            <circle cx={ex} cy="40" r="4" fill="#fff" />
            <circle cx={ex + 0.8} cy="40.5" r="2" fill="#18181B" />
          </g>
        );
      })}
      <path d="M54 49 Q60 54 66 49" stroke="#18181B" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
};

// ------------------------------------------------------------
// Real Science-4-Kids Book 1 — 134 sections
// ------------------------------------------------------------

interface ScienceTopic {
  subject: string;
  topic: string;
  count: number;
  facts: string[];
  chemistry?: boolean;
}

const SCIENCE_TOPICS: ScienceTopic[] = [
  { subject: 'Chemistry', topic: 'What Is Matter?', count: 8, chemistry: true, facts: ['Everything that takes up space is matter.', 'Matter can be a solid, a liquid or a gas.', 'Air is matter too, even though you cannot see it.'] },
  { subject: 'Chemistry', topic: 'Atoms', count: 12, chemistry: true, facts: ['Atoms are the tiny building blocks of everything.', 'Atoms are too small to see, even with a magnifying glass.', 'Each kind of atom is called an element.'] },
  { subject: 'Chemistry', topic: 'Molecules', count: 12, chemistry: true, facts: ['Molecules are atoms joined together.', 'Water is two hydrogen atoms and one oxygen atom.', 'Atoms hold hands with bonds to make molecules.'] },
  { subject: 'Chemistry', topic: 'Mixing & Reactions', count: 10, chemistry: true, facts: ['A reaction makes something new from what you started with.', 'Bubbles can be a clue that a reaction is happening.', 'Some mixtures can be separated again, like sand and water.'] },
  { subject: 'Chemistry', topic: 'Acids & Bases', count: 8, chemistry: true, facts: ['Lemon juice and vinegar are acids.', 'Soap and baking soda are bases.', 'Red cabbage juice changes color for acids and bases.'] },
  { subject: 'Biology', topic: 'Living Things', count: 10, facts: ['Living things grow, eat, and make more living things.', 'Plants, animals and fungi are all alive.', 'Rocks are not alive because they do not grow or eat.'] },
  { subject: 'Biology', topic: 'Cells', count: 8, facts: ['Cells are the tiny rooms that living things are built from.', 'Your body has trillions of cells.', 'Plant cells have a stiff wall around them.'] },
  { subject: 'Biology', topic: 'Plants', count: 10, facts: ['Roots drink water from the soil.', 'Leaves catch sunlight to make food.', 'Flowers help plants make seeds.'] },
  { subject: 'Biology', topic: 'Animals', count: 8, facts: ['Animals with backbones are called vertebrates.', 'Insects have six legs.', 'Some animals sleep all winter long.'] },
  { subject: 'Physics', topic: 'Energy', count: 10, facts: ['Energy makes things move, glow or get warm.', 'Food gives your body energy.', 'The sun is Earth’s biggest source of energy.'] },
  { subject: 'Physics', topic: 'Motion & Forces', count: 8, facts: ['A force is a push or a pull.', 'Gravity pulls things down toward Earth.', 'Friction slows things down when they rub together.'] },
  { subject: 'Physics', topic: 'Magnets', count: 6, facts: ['Magnets pull on things made of iron.', 'Every magnet has a north and a south pole.', 'Opposite poles attract; the same poles push apart.'] },
  { subject: 'Geology', topic: 'Rocks & Minerals', count: 8, facts: ['Rocks are made of minerals.', 'Some rocks form from cooled lava.', 'Fossils are found in layered rocks.'] },
  { subject: 'Geology', topic: 'Earth’s Layers', count: 4, facts: ['Earth has a crust, a mantle and a core.', 'The core is the hottest part of Earth.', 'We live on the thin outer crust.'] },
  { subject: 'Astronomy', topic: 'Sun & Moon', count: 6, facts: ['The sun is a star.', 'The moon reflects light from the sun.', 'The moon’s shape seems to change during the month.'] },
  { subject: 'Astronomy', topic: 'Planets & Stars', count: 6, facts: ['Eight planets travel around our sun.', 'Stars look tiny because they are very far away.', 'Jupiter is the biggest planet.'] },
];

type AtomKind = 'H' | 'O' | 'C' | 'N';

const ATOM_STYLE: Record<AtomKind, { fill: string; ink: string; name: string }> = {
  H: { fill: '#f8fafc', ink: '#18181b', name: 'Hydrogen' },
  O: { fill: '#ef4444', ink: '#ffffff', name: 'Oxygen' },
  C: { fill: '#27272a', ink: '#ffffff', name: 'Carbon' },
  N: { fill: '#3b82f6', ink: '#ffffff', name: 'Nitrogen' },
};

interface MoleculeTarget {
  formula: string;
  name: string;
  atoms: Partial<Record<AtomKind, number>>;
}

const MOLECULES: MoleculeTarget[] = [
  { formula: 'H₂O', name: 'Water', atoms: { H: 2, O: 1 } },
  { formula: 'O₂', name: 'Oxygen gas', atoms: { O: 2 } },
  { formula: 'CO₂', name: 'Carbon dioxide', atoms: { C: 1, O: 2 } },
  { formula: 'H₂', name: 'Hydrogen gas', atoms: { H: 2 } },
  { formula: 'CH₄', name: 'Methane', atoms: { C: 1, H: 4 } },
  { formula: 'NH₃', name: 'Ammonia', atoms: { N: 1, H: 3 } },
  { formula: 'N₂', name: 'Nitrogen gas', atoms: { N: 2 } },
];

interface ScienceSection {
  number: number;
  subject: string;
  topic: string;
  part: number;
  partsInTopic: number;
  fact: string;
  molecule: MoleculeTarget | null;
  observe: string;
}

const OBSERVE_PROMPTS = [
  'Look closely and draw what you see.',
  'Tell a grown-up one new thing you learned.',
  'Find an example of this somewhere in your house.',
  'Act it out with your body!',
  'Draw a before-and-after picture.',
];

const SCIENCE_SECTIONS: ScienceSection[] = (() => {
  const out: ScienceSection[] = [];
  let n = 0;
  SCIENCE_TOPICS.forEach((t) => {
    for (let p = 1; p <= t.count; p += 1) {
      n += 1;
      out.push({
        number: n,
        subject: t.subject,
        topic: t.topic,
        part: p,
        partsInTopic: t.count,
        fact: t.facts[(p - 1) % t.facts.length],
        molecule: t.chemistry ? MOLECULES[(n - 1) % MOLECULES.length] : null,
        observe: OBSERVE_PROMPTS[(n - 1) % OBSERVE_PROMPTS.length],
      });
    }
  });
  return out;
})();

function moleculeLayout(atoms: Partial<Record<AtomKind, number>>): Array<{ kind: AtomKind; x: number; y: number }> {
  const list: AtomKind[] = [];
  (['C', 'N', 'O', 'H'] as AtomKind[]).forEach((k) => {
    for (let i = 0; i < (atoms[k] ?? 0); i += 1) list.push(k);
  });
  if (!list.length) return [];
  if (list.length === 2) return [{ kind: list[0], x: 44, y: 50 }, { kind: list[1], x: 76, y: 50 }];
  const [center, ...rest] = list;
  const spread = rest.length === 2 && center === 'O' ? [-0.6, 0.6].map((d) => Math.PI / 2 + d * 1.2) : rest.map((_, i) => (i / rest.length) * Math.PI * 2 - Math.PI / 2);
  return [{ kind: center, x: 60, y: 50 }, ...rest.map((k, i) => ({ kind: k, x: 60 + Math.cos(spread[i]) * 30, y: 50 + Math.sin(spread[i]) * 30 }))];
}

const MoleculeSvg: React.FC<{ atoms: Partial<Record<AtomKind, number>>; bonded: boolean }> = ({ atoms, bonded }) => {
  const placed = bonded
    ? moleculeLayout(atoms)
    : (['C', 'N', 'O', 'H'] as AtomKind[]).flatMap((k) => Array.from({ length: atoms[k] ?? 0 }, () => k)).map((k, i) => ({ kind: k, x: 18 + (i % 6) * 17, y: 36 + Math.floor(i / 6) * 26 }));
  return (
    <svg viewBox="0 0 120 100" className="mqs-molecule-svg" role="img" aria-label="Molecule workbench">
      {bonded && placed.length > 1
        ? placed.slice(1).map((p, i) => (
            <line key={`bond${i}`} x1={placed.length === 2 ? placed[0].x : 60} y1={placed.length === 2 ? placed[0].y : 50} x2={p.x} y2={p.y} stroke="#52525b" strokeWidth="5" strokeLinecap="round" />
          ))
        : null}
      {placed.map((p, i) => (
        <g key={`atom${i}`} className="mqs-atom-pop">
          <circle cx={p.x} cy={p.y} r={p.kind === 'H' ? 9 : 13} fill={ATOM_STYLE[p.kind].fill} stroke="#18181b" strokeOpacity="0.4" strokeWidth="1.5" />
          <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={p.kind === 'H' ? 10 : 12} fontWeight="700" fill={ATOM_STYLE[p.kind].ink}>
            {p.kind}
          </text>
        </g>
      ))}
    </svg>
  );
};

// ------------------------------------------------------------
// Plus-Plus 3D Maker challenge cards (unlimited, deterministic)
// ------------------------------------------------------------

const PLUS_OBJECTS = [
  { name: 'Rocket', emoji: '🚀', part: 'fins' },
  { name: 'Sea Turtle', emoji: '🐢', part: 'flippers' },
  { name: 'Robot Pal', emoji: '🤖', part: 'antenna' },
  { name: 'Tall Tree', emoji: '🌲', part: 'branches' },
  { name: 'Butterfly', emoji: '🦋', part: 'wings' },
  { name: 'Race Car', emoji: '🏎️', part: 'wheels' },
  { name: 'Castle Tower', emoji: '🏰', part: 'battlements' },
  { name: 'Snowflake', emoji: '❄️', part: 'six arms' },
  { name: 'Dinosaur', emoji: '🦕', part: 'long neck' },
  { name: 'Hot-Air Balloon', emoji: '🎈', part: 'basket' },
  { name: 'Lighthouse', emoji: '🗼', part: 'lamp room' },
  { name: 'Crab', emoji: '🦀', part: 'claws' },
  { name: 'Windmill', emoji: '🌬️', part: 'spinning blades' },
  { name: 'Bridge', emoji: '🌉', part: 'arches' },
  { name: 'Owl', emoji: '🦉', part: 'big eyes' },
  { name: 'Planet Rover', emoji: '🛰️', part: 'solar panels' },
];

const PLUS_COLORS = [
  { name: 'red', hex: '#ef4444' },
  { name: 'orange', hex: '#f97316' },
  { name: 'yellow', hex: '#facc15' },
  { name: 'green', hex: '#22c55e' },
  { name: 'teal', hex: '#14b8a6' },
  { name: 'blue', hex: '#3b82f6' },
  { name: 'purple', hex: '#a855f7' },
  { name: 'white', hex: '#f8fafc' },
];

const PLUS_CONSTRAINTS = [
  'It must stand up all by itself.',
  'Make both sides match (symmetry!).',
  'Include one part that can move or spin.',
  'Make it 3D — at least three layers tall.',
  'Use exactly two colors.',
  'Make it small enough to fit in your hand.',
  'Give it a secret hiding spot inside.',
  'Make it strong enough to hold a coin.',
];

interface PlusCard {
  number: number;
  object: (typeof PLUS_OBJECTS)[number];
  colors: (typeof PLUS_COLORS)[number][];
  pieces: number;
  constraint: string;
  steps: string[];
}

function getPlusCard(n: number): PlusCard {
  const number = Math.max(1, Math.round(n) || 1);
  const rnd = mulberry32(hashString(`plus-${number}`));
  const object = PLUS_OBJECTS[(number - 1) % PLUS_OBJECTS.length];
  const shuffled = [...PLUS_COLORS].sort(() => rnd() - 0.5);
  const colors = shuffled.slice(0, 2 + Math.floor(rnd() * 2));
  const tierBoost = Math.min(60, Math.floor(number / PLUS_OBJECTS.length) * 10);
  const pieces = 20 + tierBoost + Math.floor(rnd() * 25);
  const constraint = PLUS_CONSTRAINTS[Math.floor(rnd() * PLUS_CONSTRAINTS.length)];
  return {
    number,
    object,
    colors,
    pieces,
    constraint,
    steps: [
      `Snap a flat ${colors[0].name} base for your ${object.name.toLowerCase()}.`,
      `Build up the ${object.part} with ${colors[1].name} pieces.`,
      `Add ${colors[colors.length - 1].name} details, then check the challenge rule!`,
    ],
  };
}

const PlusPieceSvg: React.FC<{ card: PlusCard }> = ({ card }) => {
  const rnd = mulberry32(hashString(`plus-art-${card.number}`));
  const count = 9 + Math.floor(rnd() * 5);
  return (
    <svg viewBox="0 0 120 90" className="mqs-plus-svg" role="img" aria-label={`${card.object.name} build card`}>
      {Array.from({ length: count }, (_, i) => {
        const col = i % 4;
        const row = Math.floor(i / 4);
        const x = 18 + col * 26 + (row % 2) * 13;
        const y = 16 + row * 22;
        const c = card.colors[i % card.colors.length];
        return (
          <path
            key={i}
            transform={`translate(${x} ${y}) rotate(${(rnd() - 0.5) * 30})`}
            d="M-4 -11 H4 V-4 H11 V4 H4 V11 H-4 V4 H-11 V-4 H-4 Z"
            fill={c.hex}
            stroke="#18181b"
            strokeOpacity="0.35"
            strokeWidth="1.2"
          />
        );
      })}
    </svg>
  );
};

// ------------------------------------------------------------
// Jr. Human Body Puzzle monthly check-in
// ------------------------------------------------------------

const BODY_PARTS = [
  { id: 'brain', label: 'Brain', emoji: '🧠', job: 'thinks and sends messages' },
  { id: 'heart', label: 'Heart', emoji: '❤️', job: 'pumps blood all around' },
  { id: 'lungs', label: 'Lungs', emoji: '🫁', job: 'breathe air in and out' },
  { id: 'stomach', label: 'Stomach', emoji: '🥣', job: 'mashes up your food' },
  { id: 'bones', label: 'Skeleton', emoji: '🦴', job: 'holds you up and protects you' },
  { id: 'muscles', label: 'Muscles', emoji: '💪', job: 'pull your bones to move' },
];

// ------------------------------------------------------------
// Friday Craft Queue (sequential projects)
// ------------------------------------------------------------

const CRAFT_QUEUE = [
  { id: 'tree-house', title: 'Build & Grow Tree House', emoji: '🌳', tip: 'Show the part you built this week and one thing you would add next.' },
  { id: 'clay-cat', title: 'Clay by Number Cat', emoji: '🐱', tip: 'Which colors did you press in first? How did you make the whiskers?' },
  { id: 'garland', title: 'Woodland DIY Garland Kit', emoji: '🍂', tip: 'Which woodland piece is your favorite, and where will you hang it?' },
];

// ------------------------------------------------------------
// Storage helpers
// ------------------------------------------------------------

function storageKey(profileId: string | undefined, key: string): string {
  return `xplore:${SLUG}:${profileId || 'kid'}:${key}`;
}

function readStored<T>(profileId: string | undefined, key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(storageKey(profileId, key));
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStored(profileId: string | undefined, key: string, value: unknown): void {
  try {
    window.localStorage.setItem(storageKey(profileId, key), JSON.stringify(value));
  } catch {
    // storage unavailable — keep progress in memory
  }
}

function numberFromArgs(args: Record<string, unknown> | undefined, keys: string[]): number | null {
  if (!args) return null;
  for (const k of keys) {
    const v = args[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
  }
  return null;
}

function stringFromArgs(args: Record<string, unknown> | undefined, keys: string[]): string | null {
  if (!args) return null;
  for (const k of keys) {
    const v = args[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

// ------------------------------------------------------------
// Component
// ------------------------------------------------------------

export const MakerQuestSnap: React.FC<CurriculumAppWindowProps> = ({
  visualTheme,
  aiDisplayName = 'Compass',
  profileId,
  enrollmentId,
  mcpCommand,
  mcpLive,
  dictation,
  onCoinsUpdated,
  onCurriculumUpdated,
  onOpenApp,
  onNotify,
}) => {
  const [tab, setTab] = useState<TabId>(() => (new Date().getDay() === 5 ? 'craft' : new Date().getDay() === 4 ? 'science' : 'planet'));

  // Planet codex
  const [codexPage, setCodexPage] = useState<number>(() => readStored(profileId, 'codexPage', 34));
  const [planetName, setPlanetName] = useState<string>(() => readStored(profileId, 'planetName', 'Planet Nova'));
  const [pageNotes, setPageNotes] = useState<Record<number, string>>(() => readStored(profileId, 'pageNotes', {}));
  const [doneCodexPages, setDoneCodexPages] = useState<number[]>(() => readStored(profileId, 'doneCodexPages', []));
  const [stamps, setStamps] = useState<StampSpec[]>(() => readStored(profileId, 'stamps', []));
  const [activeStamp, setActiveStamp] = useState<StampSpec | null>(null);
  const [lore, setLore] = useState<{ topic: string; text: string } | null>(null);
  const [wheelTurns, setWheelTurns] = useState(0);

  // Science
  const [scienceSub, setScienceSub] = useState<ScienceSub>('rs4k');
  const [sectionNumber, setSectionNumber] = useState<number>(() => readStored(profileId, 'scienceSection', 1));
  const [doneSections, setDoneSections] = useState<number[]>(() => readStored(profileId, 'doneSections', []));
  const [builtAtoms, setBuiltAtoms] = useState<Partial<Record<AtomKind, number>>>({});
  const [plusNumber, setPlusNumber] = useState<number>(() => readStored(profileId, 'plusCard', 1));
  const [plusNote, setPlusNote] = useState('');
  const [bodyChecks, setBodyChecks] = useState<string[]>([]);

  // Craft queue
  const [craftIndex, setCraftIndex] = useState<number>(() => readStored(profileId, 'craftIndex', 0));
  const [craftReflection, setCraftReflection] = useState('');
  const [artFiles, setArtFiles] = useState<DeskFileEntry[]>([]);
  const [attachedArt, setAttachedArt] = useState<DeskFileEntry | null>(null);

  // Co-pilot
  const [lastCommand, setLastCommand] = useState<CanvasMcpCommand | null>(null);
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [isTalking, setIsTalking] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const appliedIds = useRef<Set<string>>(new Set());
  const canvasTimer = useRef<number>(0);

  const page = useMemo(() => getCodexPage(codexPage), [codexPage]);
  const section = SCIENCE_SECTIONS[Math.min(TOTAL_SCIENCE_SECTIONS, Math.max(1, sectionNumber)) - 1];
  const plusCard = useMemo(() => getPlusCard(plusNumber), [plusNumber]);
  const craft = CRAFT_QUEUE[Math.min(craftIndex, CRAFT_QUEUE.length - 1)];
  const craftQueueDone = craftIndex >= CRAFT_QUEUE.length;
  const notes = pageNotes[page.page] ?? '';
  const listening = isTalking || dictation?.status === 'listening';

  const moleculeMatch = section.molecule
    ? (['H', 'O', 'C', 'N'] as AtomKind[]).every((k) => (builtAtoms[k] ?? 0) === (section.molecule?.atoms[k] ?? 0))
    : false;

  // Persist on this Device
  useEffect(() => writeStored(profileId, 'codexPage', codexPage), [profileId, codexPage]);
  useEffect(() => writeStored(profileId, 'planetName', planetName), [profileId, planetName]);
  useEffect(() => writeStored(profileId, 'pageNotes', pageNotes), [profileId, pageNotes]);
  useEffect(() => writeStored(profileId, 'doneCodexPages', doneCodexPages), [profileId, doneCodexPages]);
  useEffect(() => writeStored(profileId, 'stamps', stamps.slice(-24)), [profileId, stamps]);
  useEffect(() => writeStored(profileId, 'scienceSection', sectionNumber), [profileId, sectionNumber]);
  useEffect(() => writeStored(profileId, 'doneSections', doneSections), [profileId, doneSections]);
  useEffect(() => writeStored(profileId, 'plusCard', plusNumber), [profileId, plusNumber]);
  useEffect(() => writeStored(profileId, 'craftIndex', craftIndex), [profileId, craftIndex]);

  useEffect(() => setBuiltAtoms({}), [sectionNumber]);
  useEffect(() => () => stopAllSpeech(), []);

  useEffect(() => {
    if (tab !== 'craft') return;
    let alive = true;
    void fetchDeskFiles('My Art').then(({ files }) => {
      if (alive) setArtFiles(files.filter((f) => f.extension === '.PNG').slice(0, 12));
    });
    return () => {
      alive = false;
    };
  }, [tab]);

  useEffect(() => {
    if (isTalking && dictation && (dictation.status === 'idle' || dictation.status === 'error')) setIsTalking(false);
  }, [dictation, isTalking]);

  // ---------- Canvas snapshot ----------
  const canvasState = useMemo<Record<string, unknown>>(
    () => ({
      tab,
      planet: { name: planetName, page: page.page, category: page.category.label, prompt: page.prompt, notesLength: notes.length, stamps: stamps.length },
      science: {
        sub: scienceSub,
        section: section.number,
        topic: section.topic,
        moleculeTarget: section.molecule?.formula ?? null,
        builtAtoms,
        moleculeMatch,
        plusCard: plusCard.number,
        plusObject: plusCard.object.name,
        bodyChecks,
      },
      craft: { index: craftIndex, title: craftQueueDone ? null : craft.title, hasArt: Boolean(attachedArt), reflectionLength: craftReflection.length },
    }),
    [tab, planetName, page, notes, stamps, scienceSub, section, builtAtoms, moleculeMatch, plusCard, bodyChecks, craftIndex, craftQueueDone, craft, attachedArt, craftReflection]
  );

  const unitNumber = tab === 'planet' ? page.page : tab === 'science' ? (scienceSub === 'plus' ? plusCard.number : section.number) : craftIndex + 1;
  const promptText =
    tab === 'planet' ? page.prompt : tab === 'science' ? (scienceSub === 'plus' ? `Build a ${plusCard.object.name}` : `${section.topic}: ${section.fact}`) : craftQueueDone ? 'All crafts done' : craft.title;

  useEffect(() => {
    window.clearTimeout(canvasTimer.current);
    canvasTimer.current = window.setTimeout(() => {
      void postKidCanvasState({
        appSlug: SLUG,
        appTitle: APP_TITLE,
        enrollmentId: enrollmentId ?? null,
        unitNumber,
        prompt: promptText,
        state: canvasState,
        updatedAt: new Date().toISOString(),
      });
    }, 700);
    return () => window.clearTimeout(canvasTimer.current);
  }, [canvasState, enrollmentId, unitNumber, promptText]);

  // ---------- Stamps & lore ----------
  const addStamp = useCallback((spec: StampSpec) => {
    setActiveStamp(spec);
    setStamps((prev) => (prev.some((s) => s.kind === spec.kind && s.seed === spec.seed) ? prev : [...prev, spec]));
    uiSfx.windowSnap();
  }, []);

  const localStamp = useCallback(
    (kind?: StampKind): StampSpec => {
      const k: StampKind = kind ?? (page.category.id === 'flora' ? 'flora' : page.category.id === 'fauna' ? 'fauna' : 'planet');
      return { kind: k, seed: hashString(`${planetName}|${page.page}|${k}|${stamps.length}`) };
    },
    [page, planetName, stamps.length]
  );

  const localLore = useCallback(() => {
    const list = page.category.lore;
    return { topic: page.category.label, text: list[(page.page - 1) % list.length] };
  }, [page]);

  // ---------- MCP command handling ----------
  const applyCommand = useCallback(
    (cmd: CanvasMcpCommand, speak: boolean) => {
      if (cmd.appSlug && cmd.appSlug !== SLUG) return;
      if (appliedIds.current.has(cmd.commandId)) return;
      appliedIds.current.add(cmd.commandId);
      setLastCommand(cmd);
      if (cmd.spokenHint) setHint(cmd.spokenHint);

      if (cmd.toolName === 'planet.generate_svg_stamp') {
        // Rendered from our own local generator (never inject remote SVG markup).
        const rawKind = stringFromArgs(cmd.args, ['kind', 'type']);
        const kind: StampKind = rawKind === 'flora' || rawKind === 'fauna' || rawKind === 'planet' ? rawKind : localStamp().kind;
        const seed = numberFromArgs(cmd.args, ['seed']) ?? localStamp(kind).seed;
        setTab('planet');
        addStamp({ kind, seed: Math.abs(Math.floor(seed)) });
      } else if (cmd.toolName === 'planet.query_lore') {
        const text = stringFromArgs(cmd.args, ['lore', 'text', 'answer']) ?? localLore().text;
        const topic = stringFromArgs(cmd.args, ['topic']) ?? page.category.label;
        setTab('planet');
        setLore({ topic, text });
      }

      if (speak && cmd.spokenHint) void speakText(cmd.spokenHint);
    },
    [addStamp, localLore, localStamp, page]
  );

  useEffect(() => {
    if (mcpCommand) applyCommand(mcpCommand, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mcpCommand?.commandId]);

  const localHint = useCallback((): string => {
    if (tab === 'planet') {
      if (!notes.trim()) return `Close your eyes and picture ${planetName}. What is the very first thing you see for “${page.category.label}”?`;
      return 'Great ideas! Can you add one more detail — a color, a sound, or a smell?';
    }
    if (tab === 'science') {
      if (scienceSub === 'rs4k' && section.molecule && !moleculeMatch) {
        return `Look at the formula ${section.molecule.formula}. The little number tells how many of that atom. Which atoms do you still need?`;
      }
      if (scienceSub === 'plus') return `What shape should the bottom of your ${plusCard.object.name.toLowerCase()} be so it stays steady?`;
      if (scienceSub === 'body') return 'Put your hand on your chest. Which body part can you feel working right now?';
      return 'Can you explain this section to a grown-up in one sentence?';
    }
    if (craftQueueDone) return 'You finished every craft! Which one was the trickiest?';
    if (!attachedArt && !craftReflection.trim()) return craft.tip;
    return 'Nice! Tell your Guide one thing you would do differently next time.';
  }, [tab, notes, planetName, page, scienceSub, section, moleculeMatch, plusCard, craftQueueDone, attachedArt, craftReflection, craft]);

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
      if (res.ok && res.command) applyCommand(res.command, false);
      const spoken = (res.ok && (res.spokenHint || res.command?.spokenHint)) || localHint();
      setHint(spoken);
      void speakText(spoken);
    } finally {
      setBusy(false);
    }
  }, [applyCommand, canvasState, enrollmentId, localHint]);

  const askLore = useCallback(async () => {
    setBusy(true);
    uiSfx.clickThunk();
    try {
      const res = await askKidMcpCoPilot({
        appSlug: SLUG,
        prompt: `planet.query_lore: ${page.category.label} — ${page.prompt}`,
        state: canvasState,
        enrollmentId: enrollmentId ?? undefined,
      });
      if (res.ok && res.command?.toolName === 'planet.query_lore') {
        applyCommand(res.command, false);
      } else {
        setLore(localLore());
      }
      const spoken = (res.ok && (res.spokenHint || res.command?.spokenHint)) || localLore().text;
      setHint(spoken);
      void speakText(spoken);
    } finally {
      setBusy(false);
    }
  }, [applyCommand, canvasState, enrollmentId, localLore, page]);

  // ---------- Voice (Hold to Talk) ----------
  const appendTranscript = useCallback(
    (text: string) => {
      const add = (prev: string) => (prev.trim() ? `${prev.trim()} ${text}` : text);
      if (tab === 'planet') setPageNotes((prev) => ({ ...prev, [page.page]: add(prev[page.page] ?? '') }));
      else if (tab === 'science') setPlusNote(add);
      else setCraftReflection(add);
    },
    [tab, page]
  );

  const startTalk = useCallback(async () => {
    if (isTalking) return;
    stopAllSpeech();
    setIsTalking(true);
    uiSfx.dictationStart();
    const res = await startDictation();
    if (!res.ok || res.offline) {
      setIsTalking(false);
      onNotify('Voice notes are resting on this Device — you can type instead!');
    }
  }, [isTalking, onNotify]);

  const stopTalk = useCallback(async () => {
    if (!isTalking) return;
    setIsTalking(false);
    uiSfx.dictationStop();
    const res = await stopDictation();
    const text = (res.text ?? '').trim();
    if (res.ok && text) appendTranscript(text);
    else setHint('I did not catch that — hold the button and talk a little louder.');
  }, [isTalking, appendTranscript]);

  // ---------- Progress submission ----------
  const submitProgress = useCallback(
    async (opts: { unit: number; status: 'done' | 'staged_review'; notes: string; transcript?: string; artFilename?: string; label: string }) => {
      setSubmitting(true);
      try {
        if (!enrollmentId) {
          uiSfx.windowSnap();
          onNotify(`${opts.label} saved on this Device — it will sync when your Guide connects.`);
          return true;
        }
        const res = await postKidCurriculumProgress({
          enrollmentId,
          unitsDelta: 1,
          unitNumber: opts.unit,
          status: opts.status,
          notes: opts.notes,
          transcript: opts.transcript,
          artFilename: opts.artFilename,
        });
        if (!res.ok) {
          onNotify(`${opts.label} saved on this Device — it will sync when your Guide connects.`);
          return true;
        }
        if (res.coinsAwarded) {
          uiSfx.coinMintFanfare();
          if (typeof res.balance === 'number') onCoinsUpdated?.(res.balance, res.coinsAwarded, opts.label);
          onNotify(`${opts.label}! +${res.coinsAwarded} Coins`);
        } else {
          uiSfx.windowSnap();
          onNotify(res.submissionId ? `${opts.label} sent to your Guide for review — +15 Coins after approval!` : `${opts.label}!`);
        }
        onCurriculumUpdated?.();
        return true;
      } finally {
        setSubmitting(false);
      }
    },
    [enrollmentId, onCoinsUpdated, onCurriculumUpdated, onNotify]
  );

  const finishCodexPage = useCallback(async () => {
    const ok = await submitProgress({
      unit: page.page,
      status: 'staged_review',
      notes: `${planetName} · Codex page ${page.page} (${page.category.label}): ${page.prompt}\n${notes}`,
      transcript: notes,
      label: `Codex page ${page.page}`,
    });
    if (ok) {
      setDoneCodexPages((prev) => (prev.includes(page.page) ? prev : [...prev, page.page]));
      setCodexPage((p) => Math.min(TOTAL_PLANET_PAGES, p + 1));
      setLore(null);
      setActiveStamp(null);
    }
  }, [submitProgress, page, planetName, notes]);

  const checkOffSection = useCallback(async () => {
    const ok = await submitProgress({
      unit: section.number,
      status: 'done',
      notes: `RS4K Book 1 · Section ${section.number}: ${section.topic} (part ${section.part}/${section.partsInTopic})${section.molecule ? ` · built ${section.molecule.formula}` : ''}`,
      label: `Science section ${section.number}`,
    });
    if (ok) {
      setDoneSections((prev) => (prev.includes(section.number) ? prev : [...prev, section.number]));
      setSectionNumber((n) => Math.min(TOTAL_SCIENCE_SECTIONS, n + 1));
    }
  }, [submitProgress, section]);

  const stagePlusBuild = useCallback(async () => {
    const ok = await submitProgress({
      unit: plusCard.number,
      status: 'staged_review',
      notes: `Plus-Plus card ${plusCard.number}: ${plusCard.object.name} · ${plusCard.pieces} pieces · ${plusCard.constraint}`,
      transcript: plusNote || undefined,
      label: `Plus-Plus ${plusCard.object.name}`,
    });
    if (ok) {
      setPlusNumber((n) => n + 1);
      setPlusNote('');
    }
  }, [submitProgress, plusCard, plusNote]);

  const stageBodyPuzzle = useCallback(async () => {
    const ok = await submitProgress({
      unit: 1,
      status: 'staged_review',
      notes: `Jr. Human Body Puzzle check-in: placed ${bodyChecks.map((id) => BODY_PARTS.find((b) => b.id === id)?.label).join(', ')}`,
      transcript: plusNote || undefined,
      label: 'Body Puzzle check-in',
    });
    if (ok) {
      setBodyChecks([]);
      setPlusNote('');
    }
  }, [submitProgress, bodyChecks, plusNote]);

  const stageCraft = useCallback(async () => {
    if (craftQueueDone) return;
    const ok = await submitProgress({
      unit: 1,
      status: 'staged_review',
      notes: `Friday Craft: ${craft.title}`,
      transcript: craftReflection || undefined,
      artFilename: attachedArt?.name,
      label: craft.title,
    });
    if (ok) {
      setCraftIndex((i) => i + 1);
      setCraftReflection('');
      setAttachedArt(null);
    }
  }, [submitProgress, craftQueueDone, craft, craftReflection, attachedArt]);

  // ---------- Contextual co-pilot action ----------
  const secondaryAction = useMemo<{
    label: string;
    onClick: () => void;
    disabled?: boolean;
    tone?: 'emerald' | 'amber' | 'orange' | 'neutral';
  }>(() => {
    if (tab === 'planet') {
      return {
        label: submitting ? 'Saving…' : `Finish Page ${page.page} · +15 Coins`,
        onClick: (): void => {
          void finishCodexPage();
        },
        disabled: submitting || notes.trim().length < 4,
        tone: 'orange',
      };
    }
    if (tab === 'science') {
      if (scienceSub === 'plus') {
        return {
          label: submitting ? 'Saving…' : 'I Built It! · Stage for Review',
          onClick: (): void => {
            void stagePlusBuild();
          },
          disabled: submitting,
          tone: 'orange',
        };
      }
      if (scienceSub === 'body') {
        return {
          label: submitting ? 'Saving…' : 'Stage Body Check-In',
          onClick: (): void => {
            void stageBodyPuzzle();
          },
          disabled: submitting || bodyChecks.length < 3,
          tone: 'orange',
        };
      }
      return {
        label: submitting ? 'Saving…' : `Check Off Section ${section.number}`,
        onClick: (): void => {
          void checkOffSection();
        },
        disabled: submitting || (section.molecule ? !moleculeMatch : false),
        tone: 'emerald',
      };
    }
    return {
      label: submitting ? 'Saving…' : 'Stage Craft for Parent Review · +15 Coins',
      onClick: (): void => {
        void stageCraft();
      },
      disabled: submitting || craftQueueDone || (!attachedArt && craftReflection.trim().length < 8),
      tone: 'orange',
    };
  }, [tab, submitting, page, notes, scienceSub, section, moleculeMatch, bodyChecks, craftQueueDone, attachedArt, craftReflection, finishCodexPage, stagePlusBuild, stageBodyPuzzle, checkOffSection, stageCraft]);

  // ---------- Wheel ----------
  const wheelRotation = -(page.categoryIdx * 36 + 18) - wheelTurns * 360;
  const spinWheel = () => {
    uiSfx.windowSnap();
    setWheelTurns((t) => t + 1);
    const nextOpen = Array.from({ length: TOTAL_PLANET_PAGES }, (_, i) => ((codexPage + i) % TOTAL_PLANET_PAGES) + 1).find((p) => !doneCodexPages.includes(p));
    setCodexPage(nextOpen ?? 1);
    setLore(null);
    setActiveStamp(null);
  };

  const tabTitle = tab === 'planet' ? 'Create Your Own Planet!' : tab === 'science' ? 'Science & Plus-Plus Lab' : 'Friday Craft Queue';

  return (
    <div className="mqs-root" data-visual-theme={visualTheme} data-testid="maker-quest-snap">
      <style>{CSS}</style>

      <header className="mqs-head">
        <div className="mqs-head-title">
          <strong>Maker Quest Snap</strong>
          <span>{tabTitle}</span>
        </div>
        <nav className="mqs-tabs" role="tablist" aria-label="Maker Quest sections">
          {([
            ['planet', 'Create Your Own Planet!', <Globe2 key="i" size={15} aria-hidden />],
            ['science', 'Science & Plus-Plus Lab', <FlaskConical key="i" size={15} aria-hidden />],
            ['craft', 'Friday Craft Queue', <Hammer key="i" size={15} aria-hidden />],
          ] as Array<[TabId, string, React.ReactNode]>).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`mqs-tab ${tab === id ? 'is-active' : ''}`}
              onClick={() => {
                uiSfx.clickThunk();
                setTab(id);
              }}
            >
              {icon}
              {label}
            </button>
          ))}
        </nav>
      </header>

      <div className="mqs-body">
        {/* ================= Planet Codex ================= */}
        {tab === 'planet' ? (
          <div className="mqs-planet">
            <section className="mqs-card mqs-wheel-card" aria-label="Prompt wheel">
              <div className="mqs-wheel-wrap">
                <span className="mqs-wheel-pointer" aria-hidden>▼</span>
                <div className="mqs-wheel" style={{ transform: `rotate(${wheelRotation}deg)` }}>
                  {CODEX_CATEGORIES.map((c, i) => (
                    <span key={c.id} className="mqs-wheel-label" style={{ transform: `rotate(${i * 36 + 18}deg) translateY(-64px)` }}>
                      {c.emoji}
                    </span>
                  ))}
                </div>
                <button type="button" className="mqs-wheel-hub" onClick={spinWheel} aria-label="Spin for a new prompt">
                  <RotateCw size={20} aria-hidden />
                </button>
              </div>
              <label className="mqs-field">
                <span>My planet</span>
                <input value={planetName} onChange={(e) => setPlanetName(e.target.value.slice(0, 32))} aria-label="Planet name" />
              </label>
              <div className="mqs-progress-line">
                <span>{doneCodexPages.length}/{TOTAL_PLANET_PAGES} codex pages</span>
                <span className="mqs-meter"><i style={{ width: `${(doneCodexPages.length / TOTAL_PLANET_PAGES) * 100}%` }} /></span>
              </div>
            </section>

            <section className="mqs-card mqs-prompt-card" aria-label="Codex prompt">
              <div className="mqs-prompt-head">
                <span className="mqs-cat-pill" style={{ background: page.category.color }}>{page.category.emoji} {page.category.label}</span>
                <div className="mqs-pager">
                  <button type="button" onClick={() => setCodexPage((p) => Math.max(1, p - 1))} disabled={page.page <= 1} aria-label="Previous page">‹</button>
                  <span>Page {page.page} of {TOTAL_PLANET_PAGES}</span>
                  <button type="button" onClick={() => setCodexPage((p) => Math.min(TOTAL_PLANET_PAGES, p + 1))} disabled={page.page >= TOTAL_PLANET_PAGES} aria-label="Next page">›</button>
                </div>
              </div>
              <p className="mqs-prompt-text">
                {page.prompt}
                {doneCodexPages.includes(page.page) ? <span className="mqs-done-badge"><Check size={13} aria-hidden /> Done</span> : null}
              </p>
              <textarea
                className="mqs-ivory mqs-notes"
                value={notes}
                onChange={(e) => setPageNotes((prev) => ({ ...prev, [page.page]: e.target.value }))}
                placeholder="Write or hold Right Cmd to tell your planet idea…"
                aria-label="Codex page notes"
              />
              <div className="mqs-btn-row">
                <button type="button" className="mqs-btn" onClick={() => void askLore()} disabled={busy}>
                  <Sparkles size={15} aria-hidden /> Ask for Lore
                </button>
                <button type="button" className="mqs-btn" onClick={() => addStamp(localStamp())}>
                  <Stamp size={15} aria-hidden /> Make a Stamp
                </button>
                <button
                  type="button"
                  className="mqs-btn"
                  onClick={() => onOpenApp?.('story-writer', { title: `${planetName}: ${page.category.label}`, body: `${page.prompt}\n\n${notes}` })}
                  disabled={!onOpenApp}
                >
                  <NotebookPen size={15} aria-hidden /> Open in Story Writer
                </button>
                <button type="button" className="mqs-btn" onClick={() => onOpenApp?.('tuxpaint')} disabled={!onOpenApp}>
                  <Brush size={15} aria-hidden /> Draw in Paint
                </button>
              </div>
              {lore ? (
                <div className="mqs-lore">
                  <strong>✦ {aiDisplayName}’s Lore Note · {lore.topic}</strong>
                  <p>{lore.text}</p>
                </div>
              ) : null}
            </section>

            <section className="mqs-card mqs-stamp-card" aria-label="Stamp collection">
              <h4>Planet Stamps</h4>
              {activeStamp ? (
                <div className="mqs-stamp-hero" key={`${activeStamp.kind}-${activeStamp.seed}`}>
                  <StampSvg spec={activeStamp} size={150} />
                  <span>{stampName(activeStamp)}</span>
                </div>
              ) : (
                <p className="mqs-muted">Make a stamp for your planet, a plant, or a creature!</p>
              )}
              <div className="mqs-stamp-kinds">
                {(['planet', 'flora', 'fauna'] as StampKind[]).map((k) => (
                  <button key={k} type="button" className="mqs-chip" onClick={() => addStamp(localStamp(k))}>
                    {k === 'planet' ? '🪐 Planet' : k === 'flora' ? '🌿 Flora' : '🦎 Fauna'}
                  </button>
                ))}
              </div>
              <div className="mqs-stamp-grid">
                {stamps.slice(-9).map((s) => (
                  <button key={`${s.kind}-${s.seed}`} type="button" className="mqs-stamp-thumb" onClick={() => setActiveStamp(s)} title={stampName(s)}>
                    <StampSvg spec={s} size={56} />
                  </button>
                ))}
              </div>
            </section>
          </div>
        ) : null}

        {/* ================= Science & Plus-Plus Lab ================= */}
        {tab === 'science' ? (
          <div className="mqs-science">
            <div className="mqs-seg" role="tablist" aria-label="Lab sections">
              {([
                ['rs4k', 'Real Science-4-Kids'],
                ['plus', 'Plus-Plus 3D Maker'],
                ['body', 'Body Puzzle'],
              ] as Array<[ScienceSub, string]>).map(([id, label]) => (
                <button key={id} type="button" className={scienceSub === id ? 'is-on' : ''} onClick={() => setScienceSub(id)}>
                  {label}
                </button>
              ))}
            </div>

            {scienceSub === 'rs4k' ? (
              <div className="mqs-lab-grid">
                <section className="mqs-card" aria-label="Science section">
                  <div className="mqs-prompt-head">
                    <span className="mqs-cat-pill" style={{ background: '#0d9488' }}><Atom size={14} aria-hidden /> {section.subject}</span>
                    <div className="mqs-pager">
                      <button type="button" onClick={() => setSectionNumber((n) => Math.max(1, n - 1))} disabled={section.number <= 1} aria-label="Previous section">‹</button>
                      <span>Section {section.number} of {TOTAL_SCIENCE_SECTIONS}</span>
                      <button type="button" onClick={() => setSectionNumber((n) => Math.min(TOTAL_SCIENCE_SECTIONS, n + 1))} disabled={section.number >= TOTAL_SCIENCE_SECTIONS} aria-label="Next section">›</button>
                    </div>
                  </div>
                  <h4 className="mqs-section-title">
                    {section.topic} <small>· Part {section.part} of {section.partsInTopic}</small>
                    {doneSections.includes(section.number) ? <span className="mqs-done-badge"><Check size={13} aria-hidden /> Checked</span> : null}
                  </h4>
                  <div className="mqs-ivory mqs-fact">
                    <p>{section.fact}</p>
                    <button type="button" className="mqs-btn mqs-btn-paper" onClick={() => void speakText(section.fact)}>🔊 Read to me</button>
                  </div>
                  <p className="mqs-muted">Try it: {section.observe}</p>
                  <div className="mqs-progress-line">
                    <span>{doneSections.length}/{TOTAL_SCIENCE_SECTIONS} sections checked</span>
                    <span className="mqs-meter"><i style={{ width: `${(doneSections.length / TOTAL_SCIENCE_SECTIONS) * 100}%` }} /></span>
                  </div>
                </section>

                <section className="mqs-card" aria-label="Molecule workbench">
                  {section.molecule ? (
                    <>
                      <h4>Molecule Workbench · Build {section.molecule.formula} <small>({section.molecule.name})</small></h4>
                      <div className={`mqs-bench ${moleculeMatch ? 'is-match' : ''}`}>
                        <MoleculeSvg atoms={moleculeMatch ? section.molecule.atoms : builtAtoms} bonded={moleculeMatch} />
                      </div>
                      <div className="mqs-atom-row">
                        {(['H', 'O', 'C', 'N'] as AtomKind[]).map((k) => (
                          <div key={k} className="mqs-atom-ctrl">
                            <button
                              type="button"
                              className="mqs-atom-btn"
                              style={{ background: ATOM_STYLE[k].fill, color: ATOM_STYLE[k].ink }}
                              onClick={() => {
                                uiSfx.clickThunk();
                                setBuiltAtoms((prev) => ({ ...prev, [k]: Math.min(6, (prev[k] ?? 0) + 1) }));
                              }}
                              aria-label={`Add ${ATOM_STYLE[k].name}`}
                            >
                              {k}
                            </button>
                            <span>{ATOM_STYLE[k].name} × {builtAtoms[k] ?? 0}</span>
                          </div>
                        ))}
                        <button type="button" className="mqs-btn" onClick={() => setBuiltAtoms({})}>Clear</button>
                      </div>
                      <p className={moleculeMatch ? 'mqs-ok-text' : 'mqs-muted'}>
                        {moleculeMatch ? `You built ${section.molecule.name}! The atoms bonded together.` : 'Tap atoms to add them. Match the little numbers in the formula!'}
                      </p>
                    </>
                  ) : (
                    <>
                      <h4>Look &amp; Tell</h4>
                      <p className="mqs-muted">{section.observe}</p>
                      <textarea
                        className="mqs-ivory mqs-notes"
                        value={plusNote}
                        onChange={(e) => setPlusNote(e.target.value)}
                        placeholder="What did you notice? Type or hold Right Cmd…"
                        aria-label="Science observation"
                      />
                    </>
                  )}
                </section>
              </div>
            ) : null}

            {scienceSub === 'plus' ? (
              <div className="mqs-lab-grid">
                <section className="mqs-card mqs-plus-card" aria-label="Plus-Plus build card">
                  <div className="mqs-prompt-head">
                    <span className="mqs-cat-pill" style={{ background: '#f97316' }}>Build Card #{plusCard.number}</span>
                    <div className="mqs-pager">
                      <button type="button" onClick={() => setPlusNumber((n) => Math.max(1, n - 1))} disabled={plusCard.number <= 1} aria-label="Previous card">‹</button>
                      <span>{plusCard.pieces} pieces</span>
                      <button type="button" onClick={() => setPlusNumber((n) => n + 1)} aria-label="Next card">›</button>
                    </div>
                  </div>
                  <h4 className="mqs-section-title">{plusCard.object.emoji} {plusCard.object.name}</h4>
                  <PlusPieceSvg card={plusCard} />
                  <div className="mqs-color-row">
                    {plusCard.colors.map((c) => (
                      <span key={c.name} className="mqs-color-dot" style={{ background: c.hex }} title={c.name} />
                    ))}
                  </div>
                  <p className="mqs-rule">⭐ Challenge: {plusCard.constraint}</p>
                </section>
                <section className="mqs-card" aria-label="Build steps">
                  <h4>Build Steps</h4>
                  <ol className="mqs-steps">
                    {plusCard.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                  <textarea
                    className="mqs-ivory mqs-notes"
                    value={plusNote}
                    onChange={(e) => setPlusNote(e.target.value)}
                    placeholder="Tell how you built it — type or hold Right Cmd…"
                    aria-label="Build reflection"
                  />
                </section>
              </div>
            ) : null}

            {scienceSub === 'body' ? (
              <section className="mqs-card" aria-label="Jr. Human Body Puzzle check-in">
                <h4>Jr. Human Body Puzzle · Monthly Check-In</h4>
                <p className="mqs-muted">Tap each body part after you place it in your puzzle. Say what it does!</p>
                <div className="mqs-body-grid">
                  {BODY_PARTS.map((b) => {
                    const on = bodyChecks.includes(b.id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className={`mqs-body-tile ${on ? 'is-on' : ''}`}
                        onClick={() => {
                          uiSfx.clickThunk();
                          setBodyChecks((prev) => (on ? prev.filter((x) => x !== b.id) : [...prev, b.id]));
                          if (!on) void speakText(`The ${b.label.toLowerCase()} ${b.job}.`);
                        }}
                      >
                        <span className="mqs-body-emoji" aria-hidden>{b.emoji}</span>
                        <strong>{b.label}</strong>
                        <small>{b.job}</small>
                        {on ? <Check size={16} className="mqs-body-check" aria-hidden /> : null}
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </div>
        ) : null}

        {/* ================= Friday Craft Queue ================= */}
        {tab === 'craft' ? (
          <div className="mqs-craft">
            <section className="mqs-card" aria-label="Craft queue">
              <h4>Friday Craft Queue</h4>
              <ol className="mqs-queue">
                {CRAFT_QUEUE.map((c, i) => {
                  const state = i < craftIndex ? 'done' : i === craftIndex ? 'active' : 'locked';
                  return (
                    <li key={c.id} className={`mqs-queue-item is-${state}`}>
                      <span className="mqs-queue-emoji" aria-hidden>{c.emoji}</span>
                      <div>
                        <strong>{c.title}</strong>
                        <small>{state === 'done' ? 'Staged for review ✓' : state === 'active' ? 'This Friday' : 'Up next'}</small>
                      </div>
                      {state === 'done' ? <Check size={18} aria-hidden /> : state === 'locked' ? <Lock size={16} aria-hidden /> : null}
                    </li>
                  );
                })}
              </ol>
            </section>

            <section className="mqs-card mqs-craft-main" aria-label="Craft check-in">
              {craftQueueDone ? (
                <div className="mqs-craft-done">
                  <span aria-hidden>🎉</span>
                  <h4>Every Friday craft is staged!</h4>
                  <p className="mqs-muted">Your Guide will review them. Ask your Guide to add a new project to your queue.</p>
                </div>
              ) : (
                <>
                  <h4>{craft.emoji} {craft.title}</h4>
                  <p className="mqs-muted">{craft.tip}</p>
                  <div className="mqs-art-head">
                    <span><ImagePlus size={15} aria-hidden /> Attach from My Art</span>
                    <button type="button" className="mqs-btn" onClick={() => onOpenApp?.('tuxpaint')} disabled={!onOpenApp}>
                      <Brush size={15} aria-hidden /> Draw in Paint
                    </button>
                  </div>
                  <div className="mqs-art-grid">
                    {artFiles.length === 0 ? <p className="mqs-muted">No drawings yet — draw your craft in Paint, then come back!</p> : null}
                    {artFiles.map((f) => {
                      const src = f.previewImageUrl ? resolveLoopbackUrl(f.previewImageUrl) : '';
                      const on = attachedArt?.name === f.name;
                      return (
                        <button key={f.name} type="button" className={`mqs-art-thumb ${on ? 'is-on' : ''}`} onClick={() => setAttachedArt(on ? null : f)} title={f.name}>
                          {src ? <img src={src} alt={f.name} loading="lazy" /> : <span>{f.name}</span>}
                          {on ? <Check size={16} className="mqs-art-check" aria-hidden /> : null}
                        </button>
                      );
                    })}
                  </div>
                  <label className="mqs-reflect-label">
                    <Mic size={14} aria-hidden /> Voice reflection (hold Right Cmd or type)
                  </label>
                  <textarea
                    className="mqs-ivory mqs-notes"
                    value={craftReflection}
                    onChange={(e) => setCraftReflection(e.target.value)}
                    placeholder="What did you make? What was tricky? What are you proud of?"
                    aria-label="Craft reflection"
                  />
                </>
              )}
            </section>
          </div>
        ) : null}
      </div>

      <CompassCoPilotBar
        appSlug={SLUG}
        appTitle={tabTitle}
        visualTheme={visualTheme}
        displayName={aiDisplayName}
        mcpLive={mcpLive}
        lastCommand={lastCommand}
        hintText={hint || localHint()}
        problemKey={`${tab}-${tab === 'planet' ? page.page : tab === 'science' ? `${scienceSub}-${section.number}-${plusCard.number}` : craftIndex}`}
        promptChips={['Add a cool detail', 'Science clue?']}
        nudgeLabel="✦ Nudge Me"
        talkLabel="Hold Right Cmd to Talk"
        busy={busy}
        isListening={listening}
        onNudge={(attempt) => void handleNudge(attempt)}
        onSelectPromptChip={(prompt, attempt) => void handleNudge(attempt, prompt)}
        onStartTalk={() => void startTalk()}
        onStopTalk={() => void stopTalk()}
        onReadAloud={() => void speakText(promptText)}
        secondaryAction={secondaryAction}
      />
    </div>
  );
};

export default MakerQuestSnap;

// ------------------------------------------------------------
// Scoped styles (4-theme parity via data-visual-theme; zero backdrop-filter)
// ------------------------------------------------------------

const CSS = `
.mqs-root {
  --mqs-ivory: #FAF7F0;
  --mqs-ink: #18181B;
  --mqs-radius: 12px;
  --mqs-orange: var(--xplore-accent, #ff5a1f);
  height: 100%; min-height: 0; display: flex; flex-direction: column; overflow: hidden;
  background: var(--xplore-surface-window, #121720);
  color: var(--xplore-text-primary, #f3f4f6);
  font-family: var(--xplore-font-sans, system-ui, sans-serif);
}
.mqs-root[data-visual-theme='toybox'] { --mqs-radius: 16px; }
.mqs-root[data-visual-theme='maker'] { --mqs-radius: 10px; }

.mqs-head {
  flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  padding: 10px 16px; border-bottom: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.11));
}
.mqs-head-title { display: flex; flex-direction: column; }
.mqs-head-title strong { font-size: 17px; }
.mqs-head-title span { font-size: 12.5px; color: var(--xplore-text-muted, #9ca3af); }
.mqs-tabs { display: inline-flex; gap: 4px; padding: 3px; border-radius: 999px; background: var(--xplore-surface-tile, #1d2534); border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.11)); }
.mqs-tab {
  display: inline-flex; align-items: center; gap: 6px; border: none; background: transparent; color: inherit;
  padding: 7px 13px; border-radius: 999px; font: 600 13px/1 var(--xplore-font-sans, system-ui, sans-serif); cursor: pointer; opacity: 0.8;
}
.mqs-tab:hover { opacity: 1; }
.mqs-tab.is-active { background: var(--mqs-orange); color: #fff; opacity: 1; }
.mqs-root[data-visual-theme='toybox'] .mqs-tabs { border: 2px solid #1e293b; }
.mqs-root[data-visual-theme='toybox'] .mqs-tab.is-active { color: #0f172a; }

.mqs-body { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 16px; }
.mqs-card {
  background: var(--xplore-surface-elevated, #151b26);
  border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.11));
  border-radius: var(--mqs-radius); padding: 14px; display: flex; flex-direction: column; gap: 10px; min-width: 0;
}
.mqs-root[data-visual-theme='toybox'] .mqs-card { border: 2px solid #1e293b; box-shadow: 0 4px 0 #1e293b; }
.mqs-root[data-visual-theme='maker'] .mqs-card { box-shadow: 0 4px 12px rgba(24,27,32,0.08); }
.mqs-card h4 { margin: 0; font-size: 15px; font-weight: 800; }
.mqs-card h4 small { font-weight: 500; color: var(--xplore-text-muted, #9ca3af); }
.mqs-muted { margin: 0; font-size: 13.5px; color: var(--xplore-text-muted, #9ca3af); }
.mqs-ok-text { margin: 0; font-size: 13.5px; font-weight: 700; color: var(--xplore-semantic-ok, #10b981); }

.mqs-ivory {
  background: var(--mqs-ivory); color: var(--mqs-ink); border: 1px solid rgba(24,24,27,0.16); border-radius: 10px;
}
.mqs-notes {
  width: 100%; min-height: 96px; resize: vertical; padding: 10px 12px; outline: none;
  font: 400 17px/32px var(--xplore-font-sans, system-ui, sans-serif);
  background-image: repeating-linear-gradient(to bottom, transparent 0, transparent 31px, rgba(168,152,124,0.32) 31px, rgba(168,152,124,0.32) 32px);
  background-attachment: local;
}
.mqs-notes:focus { border-color: var(--mqs-orange); }

.mqs-btn-row { display: flex; flex-wrap: wrap; gap: 6px; }
.mqs-btn {
  display: inline-flex; align-items: center; gap: 6px; min-height: 34px; padding: 6px 12px; border-radius: 10px; cursor: pointer;
  background: var(--xplore-surface-tile, #1d2534); color: inherit; border: 1px solid var(--xplore-border-strong, rgba(255,255,255,0.2));
  font: 600 13px/1 var(--xplore-font-sans, system-ui, sans-serif);
  box-shadow: 0 2px 0 rgba(0,0,0,0.18); transition: transform 90ms ease, border-color 120ms ease;
}
.mqs-btn:hover:not(:disabled) { border-color: var(--mqs-orange); transform: translateY(-1px); }
.mqs-btn:active:not(:disabled) { transform: translateY(1px); box-shadow: none; }
.mqs-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.mqs-btn-paper { background: #fff; color: var(--mqs-ink); border-color: rgba(24,24,27,0.2); }
.mqs-chip {
  padding: 5px 10px; border-radius: 999px; cursor: pointer; font: 600 12.5px/1 var(--xplore-font-sans, system-ui, sans-serif);
  background: var(--xplore-surface-tile, #1d2534); color: inherit; border: 1px solid var(--xplore-border-strong, rgba(255,255,255,0.2));
}

.mqs-planet { display: grid; grid-template-columns: 220px minmax(0, 1fr) 240px; gap: 12px; align-items: start; }
@media (max-width: 1100px) { .mqs-planet { grid-template-columns: 1fr 1fr; } .mqs-prompt-card { grid-column: 1 / -1; order: -1; } }
@media (max-width: 720px) { .mqs-planet { grid-template-columns: 1fr; } }

.mqs-wheel-wrap { position: relative; width: 180px; height: 180px; margin: 6px auto 0; }
.mqs-wheel {
  position: absolute; inset: 0; border-radius: 50%;
  background: conic-gradient(${CODEX_CATEGORIES.map((c, i) => `${c.color} ${i * 36}deg ${(i + 1) * 36}deg`).join(', ')});
  border: 4px solid var(--xplore-border-strong, rgba(255,255,255,0.2));
  box-shadow: inset 0 0 0 6px rgba(255,255,255,0.18), 0 6px 14px rgba(0,0,0,0.25);
  transition: transform 900ms cubic-bezier(.2,.8,.2,1);
}
.mqs-wheel-label { position: absolute; left: 50%; top: 50%; width: 28px; height: 28px; margin: -14px 0 0 -14px; display: flex; align-items: center; justify-content: center; font-size: 18px; }
.mqs-wheel-pointer { position: absolute; top: -12px; left: 50%; transform: translateX(-50%); z-index: 2; color: var(--mqs-orange); font-size: 18px; }
.mqs-wheel-hub {
  position: absolute; left: 50%; top: 50%; width: 52px; height: 52px; margin: -26px 0 0 -26px; z-index: 2; border-radius: 50%;
  border: 3px solid var(--xplore-border-strong, rgba(255,255,255,0.2)); background: var(--mqs-ivory); color: var(--mqs-ink);
  display: flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 3px 0 rgba(0,0,0,0.25);
}
.mqs-wheel-hub:active { transform: translateY(2px); box-shadow: none; }
.mqs-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--xplore-text-muted, #9ca3af); }
.mqs-field input {
  padding: 8px 10px; border-radius: 8px; border: 1px solid rgba(24,24,27,0.18); background: var(--mqs-ivory); color: var(--mqs-ink);
  font: 600 15px/1.2 var(--xplore-font-sans, system-ui, sans-serif); outline: none;
}
.mqs-progress-line { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--xplore-text-muted, #9ca3af); }
.mqs-meter { height: 6px; border-radius: 999px; background: var(--xplore-slider-track, rgba(255,255,255,0.14)); overflow: hidden; }
.mqs-meter i { display: block; height: 100%; background: var(--xplore-semantic-ok, #10b981); border-radius: 999px; }

.mqs-prompt-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.mqs-cat-pill { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; color: #fff; font-size: 12.5px; font-weight: 700; }
.mqs-pager { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--xplore-text-muted, #9ca3af); }
.mqs-pager button {
  width: 28px; height: 28px; border-radius: 8px; cursor: pointer; font-size: 16px;
  background: var(--xplore-surface-tile, #1d2534); color: inherit; border: 1px solid var(--xplore-border-strong, rgba(255,255,255,0.2));
}
.mqs-pager button:disabled { opacity: 0.4; cursor: not-allowed; }
.mqs-prompt-text { margin: 0; font: 600 20px/1.35 Georgia, 'Times New Roman', serif; }
.mqs-done-badge {
  display: inline-flex; align-items: center; gap: 3px; margin-left: 8px; vertical-align: middle;
  padding: 2px 8px; border-radius: 999px; font: 700 11.5px/1.4 var(--xplore-font-sans, system-ui, sans-serif);
  color: var(--xplore-semantic-ok, #10b981); border: 1px solid currentColor;
}
.mqs-lore {
  padding: 10px 12px; border-radius: 10px; border-left: 4px solid var(--mqs-orange);
  background: var(--mqs-ivory); color: var(--mqs-ink); animation: mqs-rise 260ms ease-out;
}
.mqs-lore strong { font-size: 12.5px; color: #c2410c; }
.mqs-lore p { margin: 4px 0 0; font-size: 15px; line-height: 1.45; }
@keyframes mqs-rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

.mqs-stamp-hero { display: flex; flex-direction: column; align-items: center; gap: 4px; animation: mqs-stamp 360ms cubic-bezier(.2,.9,.3,1.3); }
.mqs-stamp-hero span { font-weight: 700; font-size: 14px; }
@keyframes mqs-stamp { 0% { transform: scale(1.35) rotate(-8deg); opacity: 0; } 100% { transform: none; opacity: 1; } }
.mqs-stamp-kinds { display: flex; gap: 5px; flex-wrap: wrap; }
.mqs-stamp-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.mqs-stamp-thumb { padding: 2px; border: 1px solid transparent; border-radius: 8px; background: transparent; cursor: pointer; display: flex; justify-content: center; }
.mqs-stamp-thumb:hover { border-color: var(--mqs-orange); }

.mqs-science { display: flex; flex-direction: column; gap: 12px; }
.mqs-seg { display: inline-flex; align-self: flex-start; border-radius: 999px; overflow: hidden; border: 1px solid var(--xplore-border-strong, rgba(255,255,255,0.2)); }
.mqs-seg button { border: none; background: transparent; color: inherit; padding: 7px 14px; font: 600 13px/1 var(--xplore-font-sans, system-ui, sans-serif); cursor: pointer; }
.mqs-seg button.is-on { background: var(--mqs-orange); color: #fff; }
.mqs-lab-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; align-items: start; }
@media (max-width: 820px) { .mqs-lab-grid { grid-template-columns: 1fr; } }
.mqs-section-title { font-size: 18px !important; }
.mqs-fact { padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
.mqs-fact p { margin: 0; font: 400 18px/1.45 Georgia, 'Times New Roman', serif; }
.mqs-bench {
  border-radius: 10px; border: 2px dashed var(--xplore-border-strong, rgba(255,255,255,0.2)); background: var(--mqs-ivory);
  min-height: 150px; display: flex; align-items: center; justify-content: center; transition: border-color 160ms ease;
}
.mqs-bench.is-match { border-style: solid; border-color: var(--xplore-semantic-ok, #10b981); box-shadow: 0 0 0 3px rgba(16,185,129,0.18); }
.mqs-molecule-svg { width: 100%; max-width: 260px; height: 150px; }
.mqs-atom-pop { animation: mqs-rise 200ms ease-out; }
.mqs-atom-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.mqs-atom-ctrl { display: flex; flex-direction: column; align-items: center; gap: 3px; font-size: 11.5px; color: var(--xplore-text-muted, #9ca3af); }
.mqs-atom-btn {
  width: 42px; height: 42px; border-radius: 50%; border: 2px solid rgba(24,24,27,0.35); cursor: pointer;
  font: 800 16px/1 var(--xplore-font-sans, system-ui, sans-serif); box-shadow: 0 3px 0 rgba(0,0,0,0.25);
}
.mqs-atom-btn:active { transform: translateY(2px); box-shadow: none; }

.mqs-plus-svg { width: 100%; max-width: 300px; height: 150px; align-self: center; background: var(--mqs-ivory); border-radius: 10px; }
.mqs-color-row { display: flex; gap: 6px; }
.mqs-color-dot { width: 22px; height: 22px; border-radius: 50%; border: 2px solid rgba(24,24,27,0.3); }
.mqs-rule { margin: 0; padding: 8px 10px; border-radius: 8px; background: rgba(245,158,11,0.14); border: 1px solid rgba(245,158,11,0.5); font-weight: 700; font-size: 14px; }
.mqs-steps { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px; font-size: 15px; }

.mqs-body-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.mqs-body-tile {
  position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; padding: 10px; border-radius: 10px; cursor: pointer; text-align: left;
  background: var(--xplore-surface-tile, #1d2534); color: inherit; border: 1px solid var(--xplore-border-strong, rgba(255,255,255,0.2));
}
.mqs-body-tile small { color: var(--xplore-text-muted, #9ca3af); font-size: 12px; }
.mqs-body-tile.is-on { border-color: var(--xplore-semantic-ok, #10b981); box-shadow: 0 0 0 2px rgba(16,185,129,0.2); }
.mqs-body-emoji { font-size: 26px; }
.mqs-body-check { position: absolute; top: 8px; right: 8px; color: var(--xplore-semantic-ok, #10b981); }

.mqs-craft { display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 12px; align-items: start; }
@media (max-width: 820px) { .mqs-craft { grid-template-columns: 1fr; } }
.mqs-queue { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.mqs-queue-item {
  display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 10px;
  border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.11)); background: var(--xplore-surface-tile, #1d2534);
}
.mqs-queue-item div { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.mqs-queue-item small { font-size: 12px; color: var(--xplore-text-muted, #9ca3af); }
.mqs-queue-item.is-active { border-color: var(--mqs-orange); box-shadow: 0 0 0 2px rgba(255,90,31,0.18); }
.mqs-queue-item.is-done { color: var(--xplore-semantic-ok, #10b981); }
.mqs-queue-item.is-done strong { color: var(--xplore-text-primary, #f3f4f6); }
.mqs-queue-item.is-locked { opacity: 0.6; }
.mqs-queue-emoji { font-size: 26px; }
.mqs-art-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 700; }
.mqs-art-head span { display: inline-flex; align-items: center; gap: 6px; }
.mqs-art-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(86px, 1fr)); gap: 8px; }
.mqs-art-thumb {
  position: relative; aspect-ratio: 4 / 3; border-radius: 8px; overflow: hidden; cursor: pointer; padding: 0;
  border: 2px solid var(--xplore-border-hairline, rgba(255,255,255,0.11)); background: var(--mqs-ivory); color: var(--mqs-ink); font-size: 11px;
}
.mqs-art-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.mqs-art-thumb.is-on { border-color: var(--xplore-semantic-ok, #10b981); }
.mqs-art-check { position: absolute; top: 4px; right: 4px; color: #fff; background: #10b981; border-radius: 50%; padding: 2px; }
.mqs-reflect-label { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; }
.mqs-craft-done { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; padding: 24px 8px; }
.mqs-craft-done span { font-size: 44px; }
`;
