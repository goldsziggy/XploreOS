/**
 * XploreOS Compass Visual & PDF Directive Parser + Deterministic Auto-Enrichment.
 *
 * Extracts structured ```xplore-visual``` and ```xplore-pdf``` fenced blocks from Compass
 * replies BEFORE text CDR sanitization, strips them cleanly from visible/spoken text,
 * and infers Socratic visual diagrams / PDFs when a child explicitly asks "show me",
 * "how do I add/subtract/spell...", or "make a worksheet/PDF/coloring page".
 */

export type CompassVisualKind =
  | 'ten_frame_pair'
  | 'number_line_hops'
  | 'base_ten_regroup'
  | 'integer_bars'
  | 'fraction_bars'
  | 'analog_clock'
  | 'balance_scale_equation'
  | 'elkonin_sound_boxes'
  | 'syllable_word_sum'
  | 'custom_svg';

export interface CompassVisualDirective {
  kind: CompassVisualKind;
  title?: string;
  caption?: string;
  firstCount?: number;
  secondCount?: number;
  min?: number;
  max?: number;
  step?: number;
  startAt?: number;
  hops?: Array<{ delta: number; label?: string }>;
  tensA?: number;
  onesA?: number;
  tensB?: number;
  onesB?: number;
  bars?: Array<{ numerator: number; denominator: number; label?: string }>;
  hour?: number;
  minute?: number;
  balanceLeft?: string;
  balanceRight?: string;
  elkoninWords?: Array<{ label: string; boxCount: number; filledSounds?: string[]; heartIndices?: number[] }>;
  wordSums?: Array<{ parts: string[] }>;
  svgMarkup?: string;
  style?: 'color' | 'coloring';
  autoSaveToArt?: boolean;
}

export interface CompassPdfDirective {
  kind: 'guide_pdf' | 'coloring_pdf' | 'practice_pdf';
  title: string;
  subtitle?: string;
  steps?: string[];
  prompt?: string;
  svgMarkup?: string;
  visual?: CompassVisualDirective;
  subject?: 'math' | 'reading' | 'spelling' | 'science';
  topic?: string;
  gradeBand?: '1' | '2' | '3' | '4';
  count?: 5 | 10;
  funTwist?: string;
}

const VALID_VISUAL_KINDS = new Set<string>([
  'ten_frame_pair',
  'number_line_hops',
  'base_ten_regroup',
  'integer_bars',
  'fraction_bars',
  'analog_clock',
  'balance_scale_equation',
  'elkonin_sound_boxes',
  'syllable_word_sum',
  'custom_svg',
]);

const COMPLETE_BLOCK_RE = /```(xplore-visual|xplore-pdf)\s*\r?\n([\s\S]*?)```/gi;
const PARTIAL_TRAILING_BLOCK_RE = /```(?:xplore-visual|xplore-pdf)[\s\S]*$/i;

/**
 * Removes complete AND in-progress fenced `xplore-visual` / `xplore-pdf` blocks so
 * children never see raw JSON/SVG fences while streaming or in final chat bubbles.
 */
export function stripCompassArtifactBlocks(raw: string): string {
  return String(raw ?? '')
    .replace(COMPLETE_BLOCK_RE, '')
    .replace(PARTIAL_TRAILING_BLOCK_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function tryParseJsonBlock(rawBody: string): Record<string, unknown> | null {
  const trimmed = rawBody.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(trimmed.slice(start, end + 1));
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizeVisualDirective(obj: Record<string, unknown>): CompassVisualDirective | null {
  const rawKind = String(obj.kind ?? '').trim().toLowerCase();
  if (!VALID_VISUAL_KINDS.has(rawKind)) return null;
  const kind = rawKind as CompassVisualKind;
  if (kind === 'custom_svg' && typeof obj.svgMarkup !== 'string') return null;
  return {
    ...(obj as unknown as CompassVisualDirective),
    kind,
  };
}

function normalizePdfDirective(obj: Record<string, unknown>): CompassPdfDirective | null {
  const rawKind = String(obj.kind ?? '').trim().toLowerCase();
  const kind: CompassPdfDirective['kind'] =
    rawKind === 'coloring_pdf'
      ? 'coloring_pdf'
      : rawKind === 'practice_pdf'
        ? 'practice_pdf'
        : 'guide_pdf';
  const title = String(obj.title ?? '').trim() || 'Compass Visual Guide';
  const nestedVisual =
    obj.visual && typeof obj.visual === 'object' && !Array.isArray(obj.visual)
      ? normalizeVisualDirective(obj.visual as Record<string, unknown>) ?? undefined
      : undefined;
  const steps = Array.isArray(obj.steps)
    ? obj.steps.map((s) => String(s ?? '').trim()).filter(Boolean).slice(0, 6)
    : undefined;
  const rawCount = Number(obj.count);
  const count: 5 | 10 = rawCount >= 8 ? 10 : 5;
  const rawSubject = String(obj.subject ?? '').toLowerCase();
  const subject: CompassPdfDirective['subject'] =
    rawSubject === 'reading' || rawSubject === 'spelling' || rawSubject === 'science'
      ? rawSubject
      : 'math';
  const rawGrade = String(obj.gradeBand ?? '').trim();
  const gradeBand: CompassPdfDirective['gradeBand'] =
    rawGrade === '1' || rawGrade === '2' || rawGrade === '3' || rawGrade === '4' ? rawGrade : undefined;

  return {
    kind,
    title: title.slice(0, 80),
    ...(typeof obj.subtitle === 'string' && obj.subtitle.trim() ? { subtitle: obj.subtitle.trim().slice(0, 100) } : {}),
    ...(steps && steps.length > 0 ? { steps } : {}),
    ...(typeof obj.prompt === 'string' && obj.prompt.trim() ? { prompt: obj.prompt.trim().slice(0, 140) } : {}),
    ...(typeof obj.svgMarkup === 'string' && obj.svgMarkup.trim() ? { svgMarkup: obj.svgMarkup.trim() } : {}),
    ...(nestedVisual ? { visual: nestedVisual } : {}),
    subject,
    ...(typeof obj.topic === 'string' && obj.topic.trim() ? { topic: obj.topic.trim().slice(0, 80) } : {}),
    ...(gradeBand ? { gradeBand } : {}),
    count,
    ...(typeof obj.funTwist === 'string' && obj.funTwist.trim() ? { funTwist: obj.funTwist.trim().slice(0, 48) } : {}),
  };
}

export function extractCompassDirectives(rawBotText: string): {
  cleanText: string;
  visuals: CompassVisualDirective[];
  pdfs: CompassPdfDirective[];
} {
  const visuals: CompassVisualDirective[] = [];
  const pdfs: CompassPdfDirective[] = [];
  const source = String(rawBotText ?? '');

  COMPLETE_BLOCK_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = COMPLETE_BLOCK_RE.exec(source)) !== null) {
    const blockType = match[1].toLowerCase();
    const parsed = tryParseJsonBlock(match[2]);
    if (!parsed) continue;
    if (blockType === 'xplore-visual' && visuals.length < 2) {
      const v = normalizeVisualDirective(parsed);
      if (v) visuals.push(v);
    } else if (blockType === 'xplore-pdf' && pdfs.length < 1) {
      const p = normalizePdfDirective(parsed);
      if (p) pdfs.push(p);
    }
  }

  return {
    cleanText: stripCompassArtifactBlocks(source),
    visuals,
    pdfs,
  };
}

// ============================================================================
// Spoken & Digit Math / Spelling Intent Parser (Deterministic Visual Safety Net)
// ============================================================================

const WORD_TO_NUM: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function parseNumberToken(raw: string): number | null {
  const clean = raw.trim().toLowerCase().replace(/-/g, ' ');
  if (/^\d{1,3}$/.test(clean)) return Number(clean);
  if (clean in WORD_TO_NUM) return WORD_TO_NUM[clean];
  const parts = clean.split(/\s+/);
  if (parts.length === 2 && parts[0] in WORD_TO_NUM && parts[1] in WORD_TO_NUM && WORD_TO_NUM[parts[0]] >= 20) {
    return WORD_TO_NUM[parts[0]] + WORD_TO_NUM[parts[1]];
  }
  return null;
}

const NUM_WORD_PAT =
  '(?:\\d{1,3}|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\\s-](?:one|two|three|four|five|six|seven|eight|nine))?|nineteen|eighteen|seventeen|sixteen|fifteen|fourteen|thirteen|twelve|eleven|ten|nine|eight|seven|six|five|four|three|two|one|zero)';

const ARITH_RE = new RegExp(
  `\\b(${NUM_WORD_PAT})\\s*(\\+|plus|and|-|minus|take\\s+away)\\s*(${NUM_WORD_PAT})\\b`,
  'i'
);

export interface ParsedArithmetic {
  a: number;
  b: number;
  op: '+' | '-';
}

export function parseSpokenOrDigitArithmetic(text: string): ParsedArithmetic | null {
  const m = ARITH_RE.exec(String(text ?? ''));
  if (!m) return null;
  const opRaw = m[2].toLowerCase().replace(/\s+/g, ' ');
  if (opRaw === 'and' && !/\b(add|sum|plus|together|total)\b/i.test(text)) {
    return null;
  }
  const a = parseNumberToken(m[1]);
  const b = parseNumberToken(m[3]);
  if (a === null || b === null) return null;
  const op: '+' | '-' = opRaw === '-' || opRaw === 'minus' || opRaw === 'take away' ? '-' : '+';
  return { a, b, op };
}

const KNOWN_SYLLABLES: Record<string, string[]> = {
  arachnids: ['a', 'rach', 'nids'],
  arachnid: ['a', 'rach', 'nid'],
  dinosaur: ['di', 'no', 'saur'],
  dinosaurs: ['di', 'no', 'saurs'],
  explorer: ['ex', 'plor', 'er'],
  butterfly: ['but', 'ter', 'fly'],
  volcano: ['vol', 'ca', 'no'],
  astronaut: ['as', 'tro', 'naut'],
  elephant: ['el', 'e', 'phant'],
  triceratops: ['tri', 'cer', 'a', 'tops'],
  stegosaurus: ['steg', 'o', 'sau', 'rus'],
  chlorophyll: ['chlo', 'ro', 'phyll'],
  photosynthesis: ['pho', 'to', 'syn', 'the', 'sis'],
  together: ['to', 'geth', 'er'],
  because: ['be', 'cause'],
  beautiful: ['beau', 'ti', 'ful'],
  different: ['dif', 'fer', 'ent'],
  favorite: ['fa', 'vor', 'ite'],
  calendar: ['cal', 'en', 'dar'],
  tomorrow: ['to', 'mor', 'row'],
};

/**
 * Clean kid-friendly English syllable splitter for spelling-coach visual breakdowns.
 */
export function splitWordIntoSyllables(rawWord: string): string[] {
  const clean = String(rawWord ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return [];
  if (KNOWN_SYLLABLES[clean]) return [...KNOWN_SYLLABLES[clean]];
  if (clean.length <= 3) return [clean];

  const chunks = clean.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy](?![aeiouy]))*/gi);
  if (!chunks || chunks.length <= 1) return [clean];
  // Merge a lone trailing silent-e syllable into the preceding chunk
  if (chunks.length > 1 && /^[^aeiouy]?e$/i.test(chunks[chunks.length - 1])) {
    const tail = chunks.pop()!;
    chunks[chunks.length - 1] += tail;
  }
  return chunks.slice(0, 6);
}

export function extractSpellingTargetWord(userText: string): string | null {
  const m = /\bspell(?:\s+the\s+word)?\s+["']?([a-zA-Z]{3,22})["']?/i.exec(String(userText ?? ''));
  if (!m) return null;
  const word = m[1].toLowerCase();
  if (/^(this|that|it|words?|better|correctly|properly)$/.test(word)) return null;
  return word;
}

export function buildMathVisualForProblem(arith: ParsedArithmetic): CompassVisualDirective {
  const { a, b, op } = arith;
  if (op === '+') {
    const big = Math.max(a, b);
    const small = Math.min(a, b);
    if (big <= 10 && small <= 10 && big + small > 10) {
      const toTen = 10 - big;
      return {
        kind: 'ten_frame_pair',
        title: `Make-10 Strategy: ${a} + ${b}`,
        firstCount: big,
        secondCount: small,
        caption: `Move ${toTen} dot${toTen === 1 ? '' : 's'} from ${small} to fill 10. How many are left?`,
      };
    }
    if (big <= 10 && small <= 10) {
      return {
        kind: 'integer_bars',
        title: `Part-Part-Whole Bars: ${a} + ${b}`,
        firstCount: a,
        secondCount: b,
        caption: `Line up the ${a}-bar and the ${b}-bar side by side to see the total.`,
      };
    }
    if (a < 100 && b < 100 && (a % 10) + (b % 10) >= 10) {
      return {
        kind: 'base_ten_regroup',
        title: `Base-Ten Blocks: ${a} + ${b}`,
        tensA: Math.floor(a / 10),
        onesA: a % 10,
        tensB: Math.floor(b / 10),
        onesB: b % 10,
        caption: `Group 10 ones into a new ten-rod, then count tens and ones!`,
      };
    }
    const tens = Math.floor(small / 10) * 10;
    const ones = small % 10;
    const hops: Array<{ delta: number; label: string }> = [];
    if (tens > 0) hops.push({ delta: tens, label: `+${tens}` });
    if (ones > 0) hops.push({ delta: ones, label: `+${ones}` });
    const minVal = Math.max(0, Math.floor(big / 10) * 10);
    const maxVal = Math.ceil((big + small + 5) / 10) * 10;
    return {
      kind: 'number_line_hops',
      title: `Number Line Jumps: ${a} + ${b}`,
      min: minVal,
      max: maxVal,
      step: maxVal - minVal > 60 ? 10 : 5,
      startAt: big,
      hops: hops.length > 0 ? hops : [{ delta: small, label: `+${small}` }],
      caption: `Start at ${big} and hop forward. Where does the red flag land?`,
    };
  }

  // Subtraction number line
  const start = Math.max(a, b);
  const sub = Math.min(a, b);
  const toLowerTen = start > 10 ? start % 10 : 0;
  const hops: Array<{ delta: number; label: string }> =
    toLowerTen > 0 && sub > toLowerTen
      ? [
          { delta: -toLowerTen, label: `-${toLowerTen}` },
          { delta: -(sub - toLowerTen), label: `-${sub - toLowerTen}` },
        ]
      : [{ delta: -sub, label: `-${sub}` }];
  const minVal = Math.max(0, Math.floor((start - sub) / 5) * 5);
  const maxVal = Math.ceil((start + 2) / 5) * 5;
  return {
    kind: 'number_line_hops',
    title: `Number Line Subtraction: ${start} - ${sub}`,
    min: minVal,
    max: Math.max(minVal + 10, maxVal),
    step: maxVal - minVal > 40 ? 10 : 5,
    startAt: start,
    hops,
    caption: `Start at ${start} and hop back to a friendly ten first. Where do you land?`,
  };
}

/**
 * Deterministic safety net: when a child asks "show me 9+8", "how do I spell arachnids?",
 * or "make me a practice sheet / PDF", guarantees a helpful Socratic visual or PDF
 * even if the live model omitted the fenced block or fell back offline.
 */
export function inferAutoCompassArtifacts(
  userText: string,
  existingVisuals: CompassVisualDirective[],
  existingPdfs: CompassPdfDirective[]
): { visuals: CompassVisualDirective[]; pdfs: CompassPdfDirective[] } {
  const visuals = [...existingVisuals];
  const pdfs = [...existingPdfs];
  const low = String(userText ?? '').toLowerCase();

  const arith = parseSpokenOrDigitArithmetic(userText);
  const spellWord = extractSpellingTargetWord(userText);
  const wantsPracticePdf =
    /\b(worksheet|practice\s+sheet|practice\s+pdf|math\s+sheet|quiz\s+pdf|printable\s+practice)\b/i.test(low);
  const wantsGuidePdf =
    !wantsPracticePdf && /\b(pdf|printable|poster|study\s+card|cheat\s+sheet|coloring\s+page|coloring\s+sheet)\b/i.test(low);
  const wantsVisualExplain =
    /\b(show\s+me|how\s+do\s+i|how\s+to|explain|picture|visual|diagram|draw|ten[- ]?frame|number\s+line|help\s+me\s+with)\b/i.test(
      low
    );

  if (visuals.length === 0) {
    if (arith && (wantsVisualExplain || wantsGuidePdf || /\b(add|subtract|plus|minus|\+|-)\b/i.test(low))) {
      visuals.push(buildMathVisualForProblem(arith));
    } else if (spellWord) {
      const syllables = splitWordIntoSyllables(spellWord);
      visuals.push({
        kind: 'syllable_word_sum',
        title: `Clap & Spell: ${spellWord}`,
        wordSums: [{ parts: syllables }],
        caption: `Clap ${syllables.length} beat${syllables.length === 1 ? '' : 's'} as you read each chunk out loud!`,
      });
    }
  }

  if (pdfs.length === 0) {
    if (wantsPracticePdf) {
      const subject: CompassPdfDirective['subject'] =
        /\b(read|phonics|story)\b/i.test(low)
          ? 'reading'
          : /\b(spell|word)\b/i.test(low)
            ? 'spelling'
            : /\b(science|dino|space|plant|animal)\b/i.test(low)
              ? 'science'
              : 'math';
      const topic = arith
        ? arith.op === '+' && arith.a <= 10 && arith.b <= 10
          ? 'Make-10 Addition Facts'
          : arith.op === '-'
            ? 'Number-Line Subtraction'
            : 'Two-Digit Addition & Regrouping'
        : spellWord
          ? `Syllables & Spelling (${spellWord})`
          : 'Compass Explorer Practice';
      pdfs.push({
        kind: 'practice_pdf',
        title: `${topic} Practice Sheet`,
        subject,
        topic,
        count: /\b10\b|ten\s+problems/i.test(low) ? 10 : 5,
        ...(visuals[0] ? { visual: visuals[0] } : {}),
      });
    } else if (wantsGuidePdf) {
      const guideVisual = visuals[0] ?? (arith ? buildMathVisualForProblem(arith) : undefined);
      pdfs.push({
        kind: /\bcoloring\b/i.test(low) ? 'coloring_pdf' : 'guide_pdf',
        title: guideVisual?.title ?? 'Compass Visual Guide',
        subtitle: 'Printable XploreOS Study Card',
        steps: arith && arith.op === '+' && arith.a <= 10 && arith.b <= 10
          ? [
              `Start with ${Math.max(arith.a, arith.b)} blue dots in the first ten-frame.`,
              `Move ${10 - Math.max(arith.a, arith.b)} red dot(s) over to fill a full 10.`,
              'Count the leftover red dots to find 10 + ?!',
            ]
          : ['Look closely at the visual model above.', 'Try one small step at a time and check your work!'],
        ...(guideVisual ? { visual: guideVisual } : {}),
      });
    }
  }

  return {
    visuals: visuals.slice(0, 2),
    pdfs: pdfs.slice(0, 1),
  };
}
