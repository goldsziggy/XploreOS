export interface SpotlightMathResult {
  expression: string;
  formatted: string;
  numericValue: number;
  kind: 'arithmetic' | 'conversion';
  spoken: string;
}

export interface SpotlightDictionaryEntry {
  word: string;
  syllables: string;
  partOfSpeech: string;
  definition: string;
  example: string;
}

export type SpotlightQuickActionId =
  | 'new-story'
  | 'new-slides'
  | 'open-sketch'
  | 'open-clock'
  | 'start-timer'
  | 'mission-control'
  | 'screenshot'
  | 'toggle-warm-light'
  | 'toggle-notifications'
  | 'tile-left'
  | 'tile-right'
  | 'ask-compass';

export interface SpotlightQuickAction {
  id: SpotlightQuickActionId;
  label: string;
  detail: string;
  badge: string;
  minutes?: number;
  prompt?: string;
}

const UNIT_FACTORS: Record<string, { group: 'length' | 'mass' | 'time'; toBase: number; label: string }> = {
  mm: { group: 'length', toBase: 0.001, label: 'mm' },
  millimeter: { group: 'length', toBase: 0.001, label: 'mm' },
  millimeters: { group: 'length', toBase: 0.001, label: 'mm' },
  cm: { group: 'length', toBase: 0.01, label: 'cm' },
  centimeter: { group: 'length', toBase: 0.01, label: 'cm' },
  centimeters: { group: 'length', toBase: 0.01, label: 'cm' },
  m: { group: 'length', toBase: 1, label: 'm' },
  meter: { group: 'length', toBase: 1, label: 'm' },
  meters: { group: 'length', toBase: 1, label: 'm' },
  km: { group: 'length', toBase: 1000, label: 'km' },
  kilometer: { group: 'length', toBase: 1000, label: 'km' },
  kilometers: { group: 'length', toBase: 1000, label: 'km' },
  in: { group: 'length', toBase: 0.0254, label: 'in' },
  inch: { group: 'length', toBase: 0.0254, label: 'in' },
  inches: { group: 'length', toBase: 0.0254, label: 'in' },
  ft: { group: 'length', toBase: 0.3048, label: 'ft' },
  foot: { group: 'length', toBase: 0.3048, label: 'ft' },
  feet: { group: 'length', toBase: 0.3048, label: 'ft' },
  yd: { group: 'length', toBase: 0.9144, label: 'yd' },
  yard: { group: 'length', toBase: 0.9144, label: 'yd' },
  yards: { group: 'length', toBase: 0.9144, label: 'yd' },
  mi: { group: 'length', toBase: 1609.344, label: 'mi' },
  mile: { group: 'length', toBase: 1609.344, label: 'mi' },
  miles: { group: 'length', toBase: 1609.344, label: 'mi' },
  g: { group: 'mass', toBase: 1, label: 'g' },
  gram: { group: 'mass', toBase: 1, label: 'g' },
  grams: { group: 'mass', toBase: 1, label: 'g' },
  kg: { group: 'mass', toBase: 1000, label: 'kg' },
  kilogram: { group: 'mass', toBase: 1000, label: 'kg' },
  kilograms: { group: 'mass', toBase: 1000, label: 'kg' },
  oz: { group: 'mass', toBase: 28.349523125, label: 'oz' },
  ounce: { group: 'mass', toBase: 28.349523125, label: 'oz' },
  ounces: { group: 'mass', toBase: 28.349523125, label: 'oz' },
  lb: { group: 'mass', toBase: 453.59237, label: 'lb' },
  lbs: { group: 'mass', toBase: 453.59237, label: 'lb' },
  pound: { group: 'mass', toBase: 453.59237, label: 'lb' },
  pounds: { group: 'mass', toBase: 453.59237, label: 'lb' },
  s: { group: 'time', toBase: 1, label: 'sec' },
  sec: { group: 'time', toBase: 1, label: 'sec' },
  second: { group: 'time', toBase: 1, label: 'sec' },
  seconds: { group: 'time', toBase: 1, label: 'sec' },
  min: { group: 'time', toBase: 60, label: 'min' },
  mins: { group: 'time', toBase: 60, label: 'min' },
  minute: { group: 'time', toBase: 60, label: 'min' },
  minutes: { group: 'time', toBase: 60, label: 'min' },
  hr: { group: 'time', toBase: 3600, label: 'hr' },
  hrs: { group: 'time', toBase: 3600, label: 'hr' },
  hour: { group: 'time', toBase: 3600, label: 'hr' },
  hours: { group: 'time', toBase: 3600, label: 'hr' },
  day: { group: 'time', toBase: 86400, label: 'days' },
  days: { group: 'time', toBase: 86400, label: 'days' },
};

function formatCleanNumber(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return Number(n.toFixed(4)).toString();
}

/** Zero-eval recursive-descent arithmetic evaluator (+, -, *, /, ^, parentheses). */
export function evaluateSafeArithmetic(raw: string): number | null {
  const normalized = raw
    .trim()
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/,/g, '');
  if (!normalized || normalized.length > 80) return null;
  if (!/[+\-*/^]/.test(normalized)) return null;
  if (!/^[0-9.+\-*/^()\s]+$/.test(normalized)) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < normalized.length && /\s/.test(normalized[pos])) pos += 1;
  };

  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (true) {
      skipWs();
      const ch = normalized[pos];
      if (ch !== '+' && ch !== '-') break;
      pos += 1;
      const right = parseTerm();
      if (right === null) return null;
      left = ch === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parsePower();
    if (left === null) return null;
    while (true) {
      skipWs();
      const ch = normalized[pos];
      if (ch !== '*' && ch !== '/') break;
      pos += 1;
      const right = parsePower();
      if (right === null) return null;
      if (ch === '/') {
        if (Math.abs(right) < 1e-12) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  };

  const parsePower = (): number | null => {
    const base = parseUnary();
    if (base === null) return null;
    skipWs();
    if (normalized[pos] === '^') {
      pos += 1;
      const exp = parsePower();
      if (exp === null || Math.abs(exp) > 100) return null;
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number | null => {
    skipWs();
    if (normalized[pos] === '+') {
      pos += 1;
      return parseUnary();
    }
    if (normalized[pos] === '-') {
      pos += 1;
      const v = parseUnary();
      return v === null ? null : -v;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number | null => {
    skipWs();
    if (normalized[pos] === '(') {
      pos += 1;
      const inner = parseExpr();
      skipWs();
      if (inner === null || normalized[pos] !== ')') return null;
      pos += 1;
      return inner;
    }
    const start = pos;
    let sawDot = false;
    while (pos < normalized.length) {
      const c = normalized[pos];
      if (c >= '0' && c <= '9') {
        pos += 1;
      } else if (c === '.' && !sawDot) {
        sawDot = true;
        pos += 1;
      } else {
        break;
      }
    }
    if (pos === start) return null;
    const num = Number(normalized.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  };

  const val = parseExpr();
  skipWs();
  if (val === null || pos !== normalized.length || !Number.isFinite(val)) return null;
  return val;
}

export function evaluateSpotlightMath(rawQuery: string): SpotlightMathResult | null {
  const q = rawQuery.trim();
  if (!q) return null;

  // Temperature conversion (e.g. "32 f to c", "100 c in f")
  const tempMatch = /^(-?\d+(?:\.\d+)?)\s*°?\s*(f|fahrenheit|c|celsius)\s+(?:to|in)\s+°?\s*(f|fahrenheit|c|celsius)$/i.exec(q);
  if (tempMatch) {
    const val = Number(tempMatch[1]);
    const fromF = tempMatch[2].toLowerCase().startsWith('f');
    const toF = tempMatch[3].toLowerCase().startsWith('f');
    if (fromF !== toF) {
      const converted = fromF ? ((val - 32) * 5) / 9 : (val * 9) / 5 + 32;
      const outUnit = toF ? '°F' : '°C';
      const inUnit = fromF ? '°F' : '°C';
      const clean = formatCleanNumber(converted);
      return {
        expression: `${val}${inUnit} → ${outUnit}`,
        formatted: `${clean} ${outUnit}`,
        numericValue: converted,
        kind: 'conversion',
        spoken: `${val} degrees ${fromF ? 'Fahrenheit' : 'Celsius'} is ${clean} degrees ${toF ? 'Fahrenheit' : 'Celsius'}`,
      };
    }
  }

  // Unit conversion (e.g. "5 ft to in", "2 kg in lb", "3 hr to min")
  const convMatch = /^(-?\d+(?:\.\d+)?)\s*([a-z]+)\s+(?:to|in)\s+([a-z]+)$/i.exec(q);
  if (convMatch) {
    const val = Number(convMatch[1]);
    const from = UNIT_FACTORS[convMatch[2].toLowerCase()];
    const to = UNIT_FACTORS[convMatch[3].toLowerCase()];
    if (from && to && from.group === to.group) {
      const converted = (val * from.toBase) / to.toBase;
      const clean = formatCleanNumber(converted);
      return {
        expression: `${val} ${from.label} → ${to.label}`,
        formatted: `${clean} ${to.label}`,
        numericValue: converted,
        kind: 'conversion',
        spoken: `${val} ${from.label} equals ${clean} ${to.label}`,
      };
    }
  }

  const arith = evaluateSafeArithmetic(q);
  if (arith !== null) {
    const clean = formatCleanNumber(arith);
    return {
      expression: q,
      formatted: clean,
      numericValue: arith,
      kind: 'arithmetic',
      spoken: `${q.replace(/\*/g, ' times ').replace(/\//g, ' divided by ')} equals ${clean}`,
    };
  }

  return null;
}

const KID_DICTIONARY: ReadonlyArray<SpotlightDictionaryEntry> = [
  { word: 'algorithm', syllables: 'al-go-rithm', partOfSpeech: 'noun', definition: 'A clear, step-by-step recipe for solving a problem.', example: 'We wrote an algorithm to guide the rover around craters.' },
  { word: 'arachnid', syllables: 'a-rach-nid', partOfSpeech: 'noun', definition: 'A small animal with eight legs and two body parts, like a spider.', example: 'A garden spider is an arachnid, not an insect.' },
  { word: 'compass', syllables: 'com-pass', partOfSpeech: 'noun', definition: 'A tool with a magnetic needle that points north to help explorers find their way.', example: 'Use your compass to check which trail heads north.' },
  { word: 'constellation', syllables: 'con-stel-la-tion', partOfSpeech: 'noun', definition: 'A group of stars in the night sky that forms an imaginary picture.', example: 'Orion is an easy winter constellation to spot.' },
  { word: 'curiosity', syllables: 'cu-ri-os-i-ty', partOfSpeech: 'noun', definition: 'A strong desire to ask questions, explore, and learn new things.', example: 'Her curiosity led to a clever science project.' },
  { word: 'ecosystem', syllables: 'e-co-sys-tem', partOfSpeech: 'noun', definition: 'A community of living things and their nonliving environment working together.', example: 'Frogs, lily pads, and pond water form a healthy ecosystem.' },
  { word: 'fraction', syllables: 'frac-tion', partOfSpeech: 'noun', definition: 'A number that names equal parts of a whole, like 1/2 or 3/4.', example: 'If you cut a pie into 4 equal slices, one slice is the fraction 1/4.' },
  { word: 'gravity', syllables: 'grav-i-ty', partOfSpeech: 'noun', definition: 'The invisible pulling force that keeps planets in orbit and feet on the ground.', example: 'Earth’s gravity pulls a tossed ball back down.' },
  { word: 'habitat', syllables: 'hab-i-tat', partOfSpeech: 'noun', definition: 'The natural home where a plant or animal lives and finds food.', example: 'A cool damp forest is a salamander’s favorite habitat.' },
  { word: 'hypothesis', syllables: 'hy-poth-e-sis', partOfSpeech: 'noun', definition: 'A smart guess you can test with an experiment.', example: 'My hypothesis is that warm water dissolves sugar faster.' },
  { word: 'metamorphosis', syllables: 'met-a-mor-pho-sis', partOfSpeech: 'noun', definition: 'A big body change some animals go through as they grow up.', example: 'A caterpillar becomes a butterfly through metamorphosis.' },
  { word: 'orbit', syllables: 'or-bit', partOfSpeech: 'noun', definition: 'The curved path a planet or moon follows around another object in space.', example: 'Earth takes one year to complete an orbit around the Sun.' },
  { word: 'perimeter', syllables: 'pe-rim-e-ter', partOfSpeech: 'noun', definition: 'The total distance around the outside edge of a flat shape.', example: 'Add all four sides of a rectangle to find its perimeter.' },
  { word: 'photosynthesis', syllables: 'pho-to-syn-the-sis', partOfSpeech: 'noun', definition: 'How green plants use sunlight, water, and air to make their own food.', example: 'Leaves perform photosynthesis on sunny afternoons.' },
  { word: 'polygon', syllables: 'pol-y-gon', partOfSpeech: 'noun', definition: 'A closed flat shape made of straight line segments, like a triangle or hexagon.', example: 'A stop sign is an eight-sided polygon called an octagon.' },
  { word: 'symmetry', syllables: 'sym-me-try', partOfSpeech: 'noun', definition: 'When two halves of a shape match like mirror reflections.', example: 'A butterfly’s wings show beautiful line symmetry.' },
  { word: 'torque', syllables: 'torque', partOfSpeech: 'noun', definition: 'A twisting force that makes a wheel, lever, or gear turn.', example: 'Pushing farther out on a wrench creates more torque.' },
  { word: 'volcano', syllables: 'vol-ca-no', partOfSpeech: 'noun', definition: 'An opening in Earth’s crust where hot magma, ash, and gases can erupt.', example: 'Shield volcanoes build wide gently sloping mountains.' },
];

export function lookupSpotlightDictionary(rawQuery: string): SpotlightDictionaryEntry | null {
  const cleaned = rawQuery
    .trim()
    .toLowerCase()
    .replace(/^(?:define|meaning of|what is|word)\s+/i, '')
    .trim();
  if (cleaned.length < 3) return null;
  const exact = KID_DICTIONARY.find((entry) => entry.word === cleaned);
  if (exact) return exact;
  if (cleaned.length >= 4) {
    return KID_DICTIONARY.find((entry) => entry.word.startsWith(cleaned)) ?? null;
  }
  return null;
}

export function matchSpotlightQuickActions(rawQuery: string, aiDisplayName = 'Compass'): SpotlightQuickAction[] {
  const q = rawQuery.trim();
  const lower = q.toLowerCase();
  const actions: SpotlightQuickAction[] = [];

  // Timer command: "timer 15", "timer 10m", "study timer 20 minutes"
  const timerMatch = /^(?:study\s+)?timer\s+(\d{1,3})\s*(?:m|min|mins|minutes)?$/i.exec(q);
  if (timerMatch) {
    const mins = Math.max(1, Math.min(120, Number(timerMatch[1])));
    actions.push({
      id: 'start-timer',
      label: `Start ${mins}-Minute Study Timer`,
      detail: 'Opens Xplore Clock and begins countdown in the Menu Bar',
      badge: `${mins}m`,
      minutes: mins,
    });
  }

  // Ask Compass inline prompt: "ask compass ..." or "compass ..."
  const askMatch = /^(?:ask\s+compass|compass)\s+(.+)$/i.exec(q);
  if (askMatch && askMatch[1].trim().length >= 2) {
    actions.push({
      id: 'ask-compass',
      label: `Ask ${aiDisplayName}: "${askMatch[1].trim()}"`,
      detail: `Open Ask ${aiDisplayName} with this question`,
      badge: 'AI Tutor',
      prompt: askMatch[1].trim(),
    });
  }

  const catalog: Array<{ keywords: string; action: SpotlightQuickAction }> = [
    {
      keywords: 'sketch paint draw canvas art brush doodle',
      action: { id: 'open-sketch', label: 'Xplore Sketch (Paint Studio)', detail: 'Draw with brushes, symmetry & stamps into My Art', badge: 'Create' },
    },
    {
      keywords: 'clock timer stopwatch world alarm countdown pomodoro',
      action: { id: 'open-clock', label: 'Xplore Clock & Study Timer', detail: 'Visual countdown timer, stopwatch & family clocks', badge: 'Utility' },
    },
    {
      keywords: 'screenshot snap capture camera photo screen',
      action: { id: 'screenshot', label: 'Take Screenshot (Xplore Snap)', detail: 'Capture a window or region straight to My Art', badge: '⌘⇧4' },
    },
    {
      keywords: 'mission control expose windows overview spaces',
      action: { id: 'mission-control', label: 'Mission Control (All Windows)', detail: 'See and switch between every open window at once', badge: 'F3 / ⌃↑' },
    },
    {
      keywords: 'new story doc write essay paper',
      action: { id: 'new-story', label: 'New Story Document', detail: 'Open a fresh document in Xplore Docs', badge: '⌘N' },
    },
    {
      keywords: 'new slides deck presentation powerpoint',
      action: { id: 'new-slides', label: 'New Slide Presentation', detail: 'Open a fresh deck in Slide Studio', badge: 'Slides' },
    },
    {
      keywords: 'tile snap left split screen',
      action: { id: 'tile-left', label: 'Tile Active Window Left', detail: 'Snap the focused window to the left half', badge: '⌃⌥←' },
    },
    {
      keywords: 'tile snap right split screen',
      action: { id: 'tile-right', label: 'Tile Active Window Right', detail: 'Snap the focused window to the right half', badge: '⌃⌥→' },
    },
    {
      keywords: 'warm light night shift cozy eyes blue light',
      action: { id: 'toggle-warm-light', label: 'Toggle Cozy Warm Light', detail: 'Turn eye-friendly evening warm tint on or off', badge: 'Display' },
    },
    {
      keywords: 'notifications bell alerts focus do not disturb dnd',
      action: { id: 'toggle-notifications', label: 'Open Notification Center', detail: 'View recent alerts & Study Focus toggle', badge: 'Bell' },
    },
  ];

  for (const item of catalog) {
    if (!lower) {
      if (item.action.id === 'open-sketch' || item.action.id === 'open-clock' || item.action.id === 'screenshot' || item.action.id === 'mission-control') {
        actions.push(item.action);
      }
    } else if (
      item.keywords.includes(lower) ||
      item.action.label.toLowerCase().includes(lower) ||
      lower.split(/\s+/).every((tok) => item.keywords.includes(tok) || item.action.label.toLowerCase().includes(tok))
    ) {
      actions.push(item.action);
    }
  }

  return actions.slice(0, 6);
}
