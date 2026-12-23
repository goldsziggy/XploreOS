/**
 * XploreOS v0.9 — Prompt-to-PDF Worksheet Generator, Smart Sparks Telemetry Engine,
 * and Iterative Blueprint Refinement Engine.
 *
 * Security & Offline Invariants:
 * - Works 100% deterministically offline or when `Pause AI` is ON (zero network required).
 * - When GrokBot (`Compass`) is healthy & unpaused, requests strict JSON `WorksheetBlueprint`
 *   and validates/normalizes via `WorksheetBlueprintSchema` with automatic deterministic fallback.
 * - Socratic hint seeds NEVER leak the literal answer.
 * - Answer keys are stored only inside the blueprint/SQLite `worksheet_answer_keys` and NEVER
 *   embedded into student PDFs.
 */
import {
  ParentWorksheetGenerateRequestSchema,
  ParentWorksheetRefineRequestSchema,
  WorksheetBlueprintSchema,
  WorksheetSmartSparkSchema,
  type AgeTheme,
  type ParentWorksheetGenerateRequest,
  type ParentWorksheetRefineRequest,
  type WorksheetAnswerKeyEntry,
  type WorksheetBlueprint,
  type WorksheetBlueprintItem,
  type WorksheetBlueprintSection,
  type WorksheetDocument,
  type WorksheetGradeBand,
  type WorksheetLengthChoice,
  type WorksheetSmartSpark,
  type WorksheetVisualDiagramSpec,
  type WorksheetVisualScaffoldChoice,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import { tryParseBlueprintJson } from './worksheet-pdf-builder.js';

// ============================================================================
// Shared Helpers & Prompt Parsers
// ============================================================================

const MOTIF_CATALOG: Array<{
  key: string;
  regex: RegExp;
  label: string;
  nounPlural: string;
  nounSingular: string;
  sceneVerb: string;
}> = [
  { key: 'dinosaur', regex: /\b(dinosaur|dinosaurs|dino|dinos|t-?rex|triceratops|fossil)\b/i, label: 'Dinosaur', nounPlural: 'dinosaurs', nounSingular: 'dinosaur', sceneVerb: 'stomped into the valley' },
  { key: 'train', regex: /\b(train|trains|locomotive|railroad|caboose|railway)\b/i, label: 'Train', nounPlural: 'train cars', nounSingular: 'train car', sceneVerb: 'rolled into the station' },
  { key: 'space', regex: /\b(space|rocket|rockets|planet|planets|astronaut|star|stars|galaxy)\b/i, label: 'Space', nounPlural: 'rockets', nounSingular: 'rocket', sceneVerb: 'blasted past the moon' },
  { key: 'ocean', regex: /\b(ocean|sea|whale|shark|dolphin|fish|submarine|coral)\b/i, label: 'Ocean', nounPlural: 'sea turtles', nounSingular: 'sea turtle', sceneVerb: 'swam near the reef' },
  { key: 'robot', regex: /\b(robot|robots|gear|gears|bot|bots|machine)\b/i, label: 'Robot', nounPlural: 'robots', nounSingular: 'robot', sceneVerb: 'rolled into the workshop' },
  { key: 'farm', regex: /\b(farm|barn|tractor|apple|apples|horse|chick|pumpkin)\b/i, label: 'Farm', nounPlural: 'apples', nounSingular: 'apple', sceneVerb: 'filled the harvest basket' },
  { key: 'pirate', regex: /\b(pirate|pirates|treasure|ship|island|gold)\b/i, label: 'Treasure', nounPlural: 'gold coins', nounSingular: 'gold coin', sceneVerb: 'landed in the chest' },
  { key: 'animal', regex: /\b(cat|cats|dog|dogs|puppy|puppies|kitten|kittens|animal|animals|zoo|bear)\b/i, label: 'Animal', nounPlural: 'puppies', nounSingular: 'puppy', sceneVerb: 'played in the meadow' },
];

interface ParsedPromptIntent {
  subject: 'math' | 'reading' | 'geography';
  gradeBand: WorksheetGradeBand;
  length: WorksheetLengthChoice;
  visualModel: WorksheetVisualScaffoldChoice;
  noSubtraction: boolean;
  wantsSubtraction: boolean;
  wantsRegrouping: boolean;
  wantsWordProblems: boolean;
  wantsMissingAddend: boolean;
  motif: (typeof MOTIF_CATALOG)[number] | null;
  explicitMathPairs: Array<{ a: number; b: number; op: '+' | '-' }>;
  targetLetters: string[];
  targetState: string | null;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeGradeBand(raw: string | undefined | null, ageTheme?: AgeTheme): WorksheetGradeBand {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === 'K' || s.startsWith('K')) return 'K';
  if (s === '1' || s.includes('1ST') || s.includes('FIRST')) return '1';
  if (s === '2' || s.includes('2ND') || s.includes('SECOND')) return '2';
  if (s === '3' || s.includes('3RD') || s.includes('THIRD')) return '3';
  if (ageTheme === 'little') return 'K';
  if (ageTheme === 'adventurers') return '3';
  return '1';
}

function detectMotif(text: string): (typeof MOTIF_CATALOG)[number] | null {
  for (const m of MOTIF_CATALOG) {
    if (m.regex.test(text)) return m;
  }
  return null;
}

function extractExplicitMathPairs(text: string): Array<{ a: number; b: number; op: '+' | '-' }> {
  const pairs: Array<{ a: number; b: number; op: '+' | '-' }> = [];
  const seen = new Set<string>();
  const re = /\b(\d{1,3})\s*([+\-\u2212])\s*(\d{1,3})\b/g;
  for (const m of text.matchAll(re)) {
    const a = Number(m[1]);
    const rawOp = m[2] === '+' ? '+' : '-';
    const b = Number(m[3]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    if (rawOp === '-' && b > a) continue;
    const key = `${a}${rawOp}${b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push({ a, b, op: rawOp });
    if (pairs.length >= 8) break;
  }
  return pairs;
}

function extractTargetLetters(text: string): string[] {
  const match =
    /\b(?:keys?|letters?)\s*[:\-]?\s*([a-z](?:\s*(?:,|and|\/)\s*[a-z])+)/i.exec(text) ??
    /\bpracticing\s+([a-z](?:\s*(?:,|and|\/)\s*[a-z])+)/i.exec(text);
  if (!match) return [];
  const letters = match[1]
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((ch) => ch.length === 1);
  return [...new Set(letters)].slice(0, 6);
}

const KNOWN_STATES = [
  'Pennsylvania',
  'Texas',
  'California',
  'Ohio',
  'New York',
  'Florida',
  'Virginia',
  'Colorado',
  'Illinois',
  'Georgia',
  'Michigan',
  'Oregon',
  'Washington',
];

function extractTargetState(text: string): string | null {
  const low = text.toLowerCase();
  for (const st of KNOWN_STATES) {
    if (low.includes(st.toLowerCase())) return st;
  }
  return null;
}

function parsePromptIntent(
  req: ParentWorksheetGenerateRequest,
  ageTheme?: AgeTheme,
  gradeBySubject?: Record<string, string>
): ParsedPromptIntent {
  const prompt = req.prompt.trim();
  const low = prompt.toLowerCase();
  const hintLow = (req.subjectHint ?? '').trim().toLowerCase();

  const noSubtraction =
    /\b(no\s+subtract\w*|without\s+subtract\w*|addition\s+only|only\s+addition|not\s+subtract\w*|no\s+minus)\b/i.test(
      low
    );
  const wantsSubtraction =
    !noSubtraction && /\b(subtract\w*|take\s+away|minus|difference)\b/i.test(low);
  const wantsRegrouping = /\b(regroup\w*|carry|carrying|two[- ]digit|2[- ]digit|base[- ]ten|vertical|column)\b/i.test(
    low
  );
  const wantsWordProblems = /\b(word\s+problem|story\s+problem|story\s+sum|riddle)\b/i.test(low);
  const wantsMissingAddend = /\b(missing\s+addend|find\s+the\s+missing)\b/i.test(low);

  // Determine subject
  let subject: 'math' | 'reading' | 'geography' = 'math';
  if (
    req.visualModel === 'state_map' ||
    hintLow.includes('geo') ||
    hintLow.includes('social') ||
    /\b(geography|state\s+map|capital|border|compass\s+rose|peninsula|map\s+callout|map\s+skills)\b/i.test(low)
  ) {
    subject = 'geography';
  } else if (
    hintLow.includes('read') ||
    hintLow.includes('writ') ||
    hintLow.includes('phon') ||
    hintLow.includes('spell') ||
    hintLow.includes('ela') ||
    hintLow.includes('language') ||
    (req.visualModel === 'word_bank' && !/\b(math|add|sum|subtract|number)\b/i.test(low)) ||
    /\b(phonics|vowel\s+team|digraph|spelling|weak\s+key|word\s+chunk|cvc|rhym|phonogram|reading\s+chunk)\b/i.test(
      low
    )
  ) {
    subject = 'reading';
  }

  // Determine grade band (explicit in prompt > gradeBySubject > ageTheme)
  let gradeFromPrompt: string | undefined;
  if (/\b(kindergarten|grade\s*k\b|k[- ]?level)\b/i.test(low)) gradeFromPrompt = 'K';
  else if (/\b(grade\s*1|1st\s+grade|first\s+grade)\b/i.test(low)) gradeFromPrompt = '1';
  else if (/\b(grade\s*2|2nd\s+grade|second\s+grade)\b/i.test(low)) gradeFromPrompt = '2';
  else if (/\b(grade\s*3|3rd\s+grade|third\s+grade)\b/i.test(low)) gradeFromPrompt = '3';

  const subjectGradeKey = subject === 'geography' ? 'reading' : subject;
  const gradeBand = normalizeGradeBand(
    gradeFromPrompt ?? gradeBySubject?.[subject] ?? gradeBySubject?.[subjectGradeKey],
    ageTheme
  );

  // Resolve visual model (explicit request > prompt cue > smart default)
  let visualModel: WorksheetVisualScaffoldChoice = req.visualModel ?? 'auto';
  if (visualModel === 'auto') {
    if (subject === 'geography') visualModel = 'state_map';
    else if (subject === 'reading') visualModel = 'word_bank';
    else if (/\b(number\s*line|hop|hops|skip\s*count|jump)\b/i.test(low)) visualModel = 'number_line';
    else if (/\b(ten[- ]?frame|make[- ]?10|bridg\w*\s+ten)\b/i.test(low)) visualModel = 'ten_frame';
    else if (wantsRegrouping || gradeBand === '2' || gradeBand === '3') visualModel = 'base_ten';
    else visualModel = 'ten_frame';
  }

  const explicitMathPairs = extractExplicitMathPairs(prompt).filter((p) =>
    noSubtraction ? p.op === '+' : true
  );

  return {
    subject,
    gradeBand,
    length: req.length ?? 10,
    visualModel,
    noSubtraction,
    wantsSubtraction,
    wantsRegrouping,
    wantsWordProblems,
    wantsMissingAddend,
    motif: detectMotif(prompt),
    explicitMathPairs,
    targetLetters: extractTargetLetters(prompt),
    targetState: extractTargetState(prompt),
  };
}

// ============================================================================
// 1. Smart Sparks Telemetry Engine (`getSmartSparksForChild`)
// ============================================================================

function readChildGradeBand(sqlite: SqlDb, childId: string): WorksheetGradeBand {
  try {
    const gradeRow = sqlite
      .prepare('SELECT grade FROM child_grade WHERE profile_id = ? AND subject = ?')
      .get(childId, 'math') as { grade?: string } | undefined;
    if (gradeRow?.grade) return normalizeGradeBand(gradeRow.grade);
  } catch {
    // Table may not exist in isolated unit test DBs
  }
  try {
    const profRow = sqlite
      .prepare('SELECT theme FROM profiles WHERE id = ?')
      .get(childId) as { theme?: string } | undefined;
    if (profRow?.theme) return normalizeGradeBand(undefined, profRow.theme as AgeTheme);
  } catch {
    // Ignore
  }
  return '1';
}

function queryWeakTypingKeys(sqlite: SqlDb, childId: string): string[] {
  try {
    const rows = sqlite
      .prepare(
        'SELECT key, attempts, errors, median_ms FROM typing_key_stats WHERE profile_id = ? AND attempts >= 4'
      )
      .all(childId) as Array<{ key: string; attempts: number; errors: number; median_ms: number }>;
    if (rows.length === 0) return [];
    const sortedMs = rows
      .map((r) => r.median_ms)
      .filter((n) => n > 0)
      .sort((a, b) => a - b);
    const medMs = sortedMs.length > 0 ? sortedMs[Math.floor(sortedMs.length / 2)] : 0;
    return rows
      .filter((r) => r.errors / r.attempts > 0.15 || (medMs > 0 && r.median_ms > medMs * 2))
      .sort((a, b) => b.errors / b.attempts - a.errors / a.attempts)
      .map((r) => String(r.key).toLowerCase().trim())
      .filter((k) => /^[a-z]$/.test(k))
      .slice(0, 4);
  } catch {
    return [];
  }
}

export function getSmartSparksForChild(sqlite: SqlDb, childId: string): WorksheetSmartSpark[] {
  const sparks: WorksheetSmartSpark[] = [];
  const seenIds = new Set<string>();
  const pushSpark = (spark: WorksheetSmartSpark) => {
    if (sparks.length >= 4 || seenIds.has(spark.id)) return;
    seenIds.add(spark.id);
    sparks.push(WorksheetSmartSparkSchema.parse(spark));
  };

  const gradeBand = readChildGradeBand(sqlite, childId);

  // (a) Recent missed items from `worksheet_attempts`
  try {
    const attemptRows = sqlite
      .prepare(
        `SELECT a.missed_prompts_json, w.subject, w.skill_tag, w.title
         FROM worksheet_attempts a
         LEFT JOIN worksheets w ON w.id = a.worksheet_id
         WHERE a.child_id = ?
         ORDER BY a.submitted_at DESC
         LIMIT 5`
      )
      .all(childId) as Array<{
      missed_prompts_json: string;
      subject: string | null;
      skill_tag: string | null;
      title: string | null;
    }>;

    const missedList: string[] = [];
    let primarySubject = 'math';
    for (const row of attemptRows) {
      const prompts = safeJsonParse<string[]>(row.missed_prompts_json, []);
      for (const p of prompts) {
        const cleaned = String(p ?? '').replace(/\s+/g, ' ').trim();
        if (cleaned && !missedList.includes(cleaned)) {
          missedList.push(cleaned);
          if (missedList.length === 1 && row.subject) {
            primarySubject = row.subject.toLowerCase();
          }
        }
        if (missedList.length >= 3) break;
      }
      if (missedList.length >= 3) break;
    }

    if (missedList.length > 0) {
      const compactMissed = missedList.map((m) => m.replace(/\s*\+\s*/g, '+').replace(/\s*-\s*/g, '-')).join(', ');
      const isMath =
        primarySubject.includes('math') || missedList.some((m) => /\d+\s*[+\-]\s*\d+/.test(m));
      const hasTwoDigit = missedList.some((m) => /\b\d{2,}\b/.test(m));
      const isGeo = primarySubject.includes('geo') || primarySubject.includes('social');
      const recommendedVisualModel: WorksheetVisualScaffoldChoice = isGeo
        ? 'state_map'
        : isMath
          ? hasTwoDigit
            ? 'base_ten'
            : 'ten_frame'
          : 'word_bank';

      pushSpark({
        id: 'spark-missed-items',
        label: isMath ? `⚡ Missed sums: ${compactMissed}` : `⚡ Review missed: ${compactMissed}`,
        category: 'missed_items',
        promptText: isMath
          ? `Create a 10-problem Make-10 bridging-ten addition practice worksheet focusing on missed sums (${compactMissed}) with visual scaffolds.`
          : `Create a targeted reinforcement worksheet reviewing missed items: ${compactMissed}.`,
        defaultLength: 10,
        recommendedVisualModel,
        subjectHint: isMath ? 'math' : isGeo ? 'geography' : 'reading',
      });
    }
  } catch {
    // Ignore if worksheet_attempts table isn't populated
  }

  // (b) Current week's active courses from `child_course_enrollments`
  try {
    const enrollRows = sqlite
      .prepare(
        `SELECT slug, title, subject, completed_units, total_units, unit_label
         FROM child_course_enrollments
         WHERE profile_id = ? AND active = 1
         ORDER BY sort_order ASC, updated_at DESC`
      )
      .all(childId) as Array<{
      slug: string;
      title: string;
      subject: string;
      completed_units: number;
      total_units: number | null;
      unit_label: string;
    }>;

    // Prioritize Math, Geography, Language Arts courses
    const prioritized = [...enrollRows].sort((a, b) => {
      const rank = (s: string) =>
        s === 'math' ? 0 : s === 'geography' ? 1 : s === 'language_arts' ? 2 : s === 'science' ? 3 : 4;
      return rank(a.subject) - rank(b.subject);
    });

    const usedSubjects = new Set<string>();
    for (const c of prioritized) {
      if (usedSubjects.has(c.subject)) continue;
      if (sparks.length >= 3) break;
      usedSubjects.add(c.subject);

      const nextUnit = Math.max(1, (c.completed_units || 0) + 1);
      const isMath = c.subject === 'math';
      const isGeo = c.subject === 'geography';
      const isLang = c.subject === 'language_arts';

      if (isMath) {
        const shortName = c.title.length > 24 ? c.title.slice(0, 24).trim() : c.title;
        pushSpark({
          id: `spark-course-${c.slug}`,
          label: `📘 ${shortName} L${nextUnit}`,
          category: 'active_curriculum',
          promptText: `Generate a 10-problem Grade ${gradeBand} math worksheet aligned with ${c.title} Lesson ${nextUnit} using clear visual place-value or ten-frame models.`,
          defaultLength: 10,
          recommendedVisualModel: nextUnit >= 15 || gradeBand !== 'K' ? 'base_ten' : 'ten_frame',
          subjectHint: 'math',
        });
      } else if (isGeo) {
        pushSpark({
          id: `spark-course-${c.slug}`,
          label: `🗺️ ${c.title.replace(/^Skill\s+/i, '')}`,
          category: 'active_curriculum',
          promptText: `Create a Grade ${gradeBand} geography state map & vocabulary worksheet aligned with ${c.title} (${c.unit_label} ${nextUnit}) with word bank and labeled state map callouts.`,
          defaultLength: 5,
          recommendedVisualModel: 'state_map',
          subjectHint: 'geography',
        });
      } else if (isLang) {
        pushSpark({
          id: `spark-course-${c.slug}`,
          label: `📖 ${c.title} L${nextUnit}`,
          category: 'active_curriculum',
          promptText: `Create a 10-item phonics and word-chunk practice sheet for ${c.title} Lesson ${nextUnit} with a word bank.`,
          defaultLength: 10,
          recommendedVisualModel: 'word_bank',
          subjectHint: 'reading',
        });
      }
    }
  } catch {
    // Ignore if curriculum tables are absent
  }

  // (c) Weak typing/spelling keys from `typing_key_stats`
  const weakKeys = queryWeakTypingKeys(sqlite, childId);
  if (weakKeys.length > 0 && sparks.length < 4) {
    const keyList = weakKeys.slice(0, 3).join(', ');
    pushSpark({
      id: 'spark-weak-keys',
      label: `⌨️ Weak spelling keys: ${keyList}`,
      category: 'weak_keys',
      promptText: `Build a 10-item phonics & word-chunk spelling worksheet practicing weak keys: ${keyList} with a helpful Word Bank.`,
      defaultLength: 10,
      recommendedVisualModel: 'word_bank',
      subjectHint: 'reading',
    });
  }

  // (d) Sensible grade-band defaults so every child (even brand-new profiles) gets 3–4 sparks
  const defaultsByGrade: Record<WorksheetGradeBand, WorksheetSmartSpark[]> = {
    K: [
      {
        id: 'spark-default-k-make10',
        label: '⚡ Make-10 Ten-Frame Sums',
        category: 'active_curriculum',
        promptText: 'Create a 5-problem Kindergarten Make-10 addition worksheet with ten-frames and friendly visual dots, no subtraction.',
        defaultLength: 5,
        recommendedVisualModel: 'ten_frame',
        subjectHint: 'math',
      },
      {
        id: 'spark-default-k-cvc',
        label: '🔤 Short-Vowel CVC Word Lab',
        category: 'weak_keys',
        promptText: 'Create a 5-item Kindergarten CVC short-vowel phonics fill-in sheet with a Word Bank.',
        defaultLength: 5,
        recommendedVisualModel: 'word_bank',
        subjectHint: 'reading',
      },
      {
        id: 'spark-default-k-numline',
        label: '🐸 Number-Line Frog Hops',
        category: 'active_curriculum',
        promptText: 'Make a 5-problem Kindergarten number-line addition hops worksheet counting forward inside 15, no subtraction.',
        defaultLength: 5,
        recommendedVisualModel: 'number_line',
        subjectHint: 'math',
      },
      {
        id: 'spark-default-k-map',
        label: '🗺️ My First State Map & Words',
        category: 'active_curriculum',
        promptText: 'Create a 5-item beginner state map and geography vocabulary worksheet with border, capital, and state.',
        defaultLength: 5,
        recommendedVisualModel: 'state_map',
        subjectHint: 'geography',
      },
    ],
    '1': [
      {
        id: 'spark-default-1-bridge10',
        label: '⚡ Make-10 Bridging Sums',
        category: 'missed_items',
        promptText: 'Create a 10-problem Grade 1 addition bridging-ten worksheet (8+7, 9+6, 7+5) with ten-frame visual models, no subtraction.',
        defaultLength: 10,
        recommendedVisualModel: 'ten_frame',
        subjectHint: 'math',
      },
      {
        id: 'spark-default-1-phonics',
        label: '🔤 Vowel Teams & Digraphs',
        category: 'weak_keys',
        promptText: 'Make a 10-item Grade 1 phonics vowel-team (ai, ea, oa, igh) and digraph fill-in sheet with a Word Bank.',
        defaultLength: 10,
        recommendedVisualModel: 'word_bank',
        subjectHint: 'reading',
      },
      {
        id: 'spark-default-1-geo',
        label: '🗺️ Geography Sharpeners Grade 1',
        category: 'active_curriculum',
        promptText: 'Create a 5-item Grade 1 Pennsylvania state map and geography vocabulary worksheet with word bank and map callouts.',
        defaultLength: 5,
        recommendedVisualModel: 'state_map',
        subjectHint: 'geography',
      },
      {
        id: 'spark-default-1-numline',
        label: '🦘 Number-Line Jump Sums',
        category: 'active_curriculum',
        promptText: 'Make a 10-problem Grade 1 number-line addition hops worksheet with visual hop arcs, no subtraction.',
        defaultLength: 10,
        recommendedVisualModel: 'number_line',
        subjectHint: 'math',
      },
    ],
    '2': [
      {
        id: 'spark-default-2-regroup',
        label: '🧱 Two-Digit Regrouping Lab',
        category: 'active_curriculum',
        promptText: 'Create a 10-problem Grade 2 vertical two-digit addition with regrouping worksheet using base-ten blocks, no subtraction.',
        defaultLength: 10,
        recommendedVisualModel: 'base_ten',
        subjectHint: 'math',
      },
      {
        id: 'spark-default-2-numline',
        label: '🦘 Two-Digit Number-Line Hops',
        category: 'missed_items',
        promptText: 'Make a 10-problem Grade 2 number-line jump strategy worksheet adding tens and ones.',
        defaultLength: 10,
        recommendedVisualModel: 'number_line',
        subjectHint: 'math',
      },
      {
        id: 'spark-default-2-phonics',
        label: '🔤 Long Vowel & Digraph Builder',
        category: 'weak_keys',
        promptText: 'Create a 10-item Grade 2 vowel-team and consonant digraph spelling sheet with a Word Bank.',
        defaultLength: 10,
        recommendedVisualModel: 'word_bank',
        subjectHint: 'reading',
      },
      {
        id: 'spark-default-2-geo',
        label: '🗺️ State Capitals & Borders Map',
        category: 'active_curriculum',
        promptText: 'Create a 5-item Grade 2 state map and geography vocabulary worksheet with compass rose and callout labels.',
        defaultLength: 5,
        recommendedVisualModel: 'state_map',
        subjectHint: 'geography',
      },
    ],
    '3': [
      {
        id: 'spark-default-3-regroup',
        label: '🧱 Multi-Digit Regrouping Mastery',
        category: 'active_curriculum',
        promptText: 'Create a 10-problem Grade 3 vertical two-digit addition with regrouping and story sums using base-ten blocks.',
        defaultLength: 10,
        recommendedVisualModel: 'base_ten',
        subjectHint: 'math',
      },
      {
        id: 'spark-default-3-numline',
        label: '🦘 Number-Line Mental Math Hops',
        category: 'missed_items',
        promptText: 'Create a 10-problem Grade 3 number-line mental math hops worksheet.',
        defaultLength: 10,
        recommendedVisualModel: 'number_line',
        subjectHint: 'math',
      },
      {
        id: 'spark-default-3-geo',
        label: '🗺️ Regional Map & Compass Rose',
        category: 'active_curriculum',
        promptText: 'Create a 5-item Grade 3 multi-state geography map and vocabulary worksheet with compass rose and borders.',
        defaultLength: 5,
        recommendedVisualModel: 'state_map',
        subjectHint: 'geography',
      },
      {
        id: 'spark-default-3-spelling',
        label: '🔤 Word-Chunk Spelling Patterns',
        category: 'weak_keys',
        promptText: 'Create a 10-item Grade 3 vowel-team and word-chunk spelling worksheet with a Word Bank.',
        defaultLength: 10,
        recommendedVisualModel: 'word_bank',
        subjectHint: 'reading',
      },
    ],
    '4': [
      {
        id: 'spark-default-4-regroup',
        label: '🧱 Multi-Digit Regrouping & Bar Models',
        category: 'active_curriculum',
        promptText: 'Create a 10-problem Grade 4 multi-digit addition and comparison bar model worksheet.',
        defaultLength: 10,
        recommendedVisualModel: 'base_ten',
        subjectHint: 'math',
      },
      {
        id: 'spark-default-4-numline',
        label: '🦘 Number-Line Fractions & Jumps',
        category: 'missed_items',
        promptText: 'Create a 10-problem Grade 4 number-line mental math hops worksheet.',
        defaultLength: 10,
        recommendedVisualModel: 'number_line',
        subjectHint: 'math',
      },
      {
        id: 'spark-default-4-geo',
        label: '🗺️ Regional Scale Map & Compass',
        category: 'active_curriculum',
        promptText: 'Create a 5-item Grade 4 multi-state geography map and vocabulary worksheet with compass rose.',
        defaultLength: 5,
        recommendedVisualModel: 'state_map',
        subjectHint: 'geography',
      },
      {
        id: 'spark-default-4-spelling',
        label: '🔤 Morphology & Word Sums',
        category: 'weak_keys',
        promptText: 'Create a 10-item Grade 4 morphological word-chunk spelling worksheet with a Word Bank.',
        defaultLength: 10,
        recommendedVisualModel: 'word_bank',
        subjectHint: 'reading',
      },
    ],
  };

  for (const fallback of defaultsByGrade[gradeBand]) {
    if (sparks.length >= 4) break;
    pushSpark(fallback);
  }

  return sparks.slice(0, 4);
}

// ============================================================================
// 2. Deterministic Procedural Blueprint Builders (Math, Phonics, Geography)
// ============================================================================

function makeMathSocraticHints(a: number, b: number, op: '+' | '-'): [string, string, string] {
  if (op === '-') {
    return [
      `Start at ${a} and count backward ${b} steps one at a time.`,
      `Think: what number added to ${b} brings you all the way back to ${a}?`,
      `Check your ones place carefully — does taking away ${b} from ${a} make sense?`,
    ];
  }
  if (a < 10 && b < 10 && a + b > 10) {
    const need = 10 - a;
    const rem = b - need;
    return [
      `Start at ${a} — how many more do you need to fill a full 10?`,
      `Split ${b} into ${need} (to make 10) and ${rem} left over!`,
      `Now combine your full 10 with the ${rem} extra ones.`,
    ];
  }
  if (a >= 10 || b >= 10) {
    const onesA = a % 10;
    const onesB = b % 10;
    if (onesA + onesB >= 10) {
      return [
        `Add the ones column first (${onesA} + ${onesB}). Does it reach 10 or more?`,
        `Trade 10 ones for 1 ten and write 1 in the amber carry box above the tens!`,
        `Now add the tens digits together plus your carried ten.`,
      ];
    }
    return [
      `Add the ones digits first (${onesA} + ${onesB}), then add the tens digits.`,
      `Keep the ones column lined up neatly under the ones.`,
      `Check both columns: does your sum look larger than ${Math.max(a, b)}?`,
    ];
  }
  return [
    `Start with the bigger number (${Math.max(a, b)}) and count up ${Math.min(a, b)} hops!`,
    `Picture ${a} dots in your first frame and add ${b} more dots.`,
    `Count each dot carefully from start to finish to verify your sum.`,
  ];
}

function buildMathArithmeticItem(params: {
  id: string;
  fieldPrefix: string;
  number: number;
  a: number;
  b: number;
  op: '+' | '-';
  vertical: boolean;
  missingAddend?: boolean;
}): WorksheetBlueprintItem {
  const { id, fieldPrefix, number, a, b, op, vertical, missingAddend } = params;
  const answer = op === '+' ? a + b : a - b;
  const onesCarry = op === '+' && (a >= 10 || b >= 10) && (a % 10) + (b % 10) >= 10;

  if (vertical) {
    const fields: WorksheetBlueprintItem['fields'] = [];
    const answerKeys: WorksheetBlueprintItem['answerKeys'] = [];
    if (onesCarry) {
      const carryId = `${fieldPrefix}_c`;
      fields.push({
        id: carryId,
        kind: 'carry_box',
        promptSummary: `Carry for ${a} + ${b}`,
        maxLength: 1,
      });
      answerKeys.push({
        fieldId: carryId,
        acceptedAnswers: ['1'],
        gradingMode: 'exact_number',
        commonMistakeTag: 'missed_regroup_carry',
        socraticHintSeeds: [
          `Look at the ones: ${a % 10} + ${b % 10}. Is that 10 or more?`,
          'When the ones make a ten, write 1 in the top amber carry box!',
          'Regrouping sends 1 new ten to the tens column.',
        ],
      });
    }
    const ansId = `${fieldPrefix}_a`;
    fields.push({
      id: ansId,
      kind: 'number_box',
      promptSummary: `${a} ${op} ${b}`,
      maxLength: 4,
    });
    answerKeys.push({
      fieldId: ansId,
      acceptedAnswers: [String(answer)],
      gradingMode: 'exact_number',
      commonMistakeTag: onesCarry ? 'regrouping_addition' : op === '-' ? 'subtraction_fact' : 'addition_fact',
      socraticHintSeeds: makeMathSocraticHints(a, b, op),
    });

    return {
      id,
      number,
      layout: 'vertical_regroup_arithmetic',
      promptText: `${a} ${op} ${b}`,
      tokens: [],
      topOperand: a,
      bottomOperand: b,
      operator: op,
      needsCarryBox: onesCarry,
      fields,
      answerKeys,
    };
  }

  if (missingAddend && op === '+') {
    const ansId = `${fieldPrefix}_a`;
    return {
      id,
      number,
      layout: 'horizontal_equation',
      promptText: `${a} + ___ = ${a + b}`,
      tokens: [],
      topOperand: a,
      bottomOperand: b,
      operator: '+',
      fields: [
        {
          id: ansId,
          kind: 'number_box',
          promptSummary: `${a} + ? = ${a + b}`,
          maxLength: 4,
        },
      ],
      answerKeys: [
        {
          fieldId: ansId,
          acceptedAnswers: [String(b)],
          gradingMode: 'exact_number',
          commonMistakeTag: 'missing_addend',
          socraticHintSeeds: [
            `Start at ${a} and count forward until you land on ${a + b}!`,
            `How many hops on the number line take you from ${a} to ${a + b}?`,
            `Test your number by adding it to ${a} — does it reach ${a + b}?`,
          ],
        },
      ],
    };
  }

  const ansId = `${fieldPrefix}_a`;
  return {
    id,
    number,
    layout: 'horizontal_equation',
    promptText: `${a} ${op} ${b} =`,
    tokens: [],
    topOperand: a,
    bottomOperand: b,
    operator: op,
    fields: [
      {
        id: ansId,
        kind: 'number_box',
        promptSummary: `${a} ${op} ${b}`,
        maxLength: 4,
      },
    ],
    answerKeys: [
      {
        fieldId: ansId,
        acceptedAnswers: [String(answer)],
        gradingMode: 'exact_number',
        commonMistakeTag: a + b > 10 && a < 10 && b < 10 ? 'bridging_ten' : 'arithmetic_fact',
        socraticHintSeeds: makeMathSocraticHints(a, b, op),
      },
    ],
  };
}

function buildMathStoryChoiceItem(params: {
  id: string;
  fieldId: string;
  number: number;
  a: number;
  b: number;
  op: '+' | '-';
  motif: (typeof MOTIF_CATALOG)[number] | null;
  childName?: string;
}): WorksheetBlueprintItem {
  const { id, fieldId, number, a, b, op, motif, childName } = params;
  const ans = op === '+' ? a + b : a - b;
  const actor = childName || 'Maya';
  const noun = motif?.nounPlural ?? 'stickers';
  const verb = motif?.sceneVerb ?? 'arrived in the clubhouse';

  const promptText =
    op === '+'
      ? `${actor} spotted ${a} ${noun}. Then ${b} more ${noun} ${verb}. How many ${noun} are there altogether?`
      : `${actor} had ${a} ${noun}. ${b} ${noun} went to explore another trail. How many ${noun} are left?`;

  const distractors = [Math.max(1, ans - 2), ans + 1, ans + 2].filter((d) => d !== ans);
  const rawOptions = [ans, distractors[0], distractors[1]];
  // Deterministic rotation by problem number so correct answer isn't always A
  const rot = number % 3;
  const rotated = [rawOptions[rot], rawOptions[(rot + 1) % 3], rawOptions[(rot + 2) % 3]];
  const letters = ['A', 'B', 'C'] as const;
  const correctIdx = rotated.indexOf(ans);
  const correctLetter = letters[correctIdx >= 0 ? correctIdx : 0];

  return {
    id,
    number,
    layout: 'word_problem_choices',
    promptText,
    tokens: [],
    topOperand: a,
    bottomOperand: b,
    operator: op,
    choices: rotated.map((val, idx) => ({
      value: letters[idx],
      label: `${val} ${noun}`,
    })),
    fields: [
      {
        id: fieldId,
        kind: 'choice_bubble',
        promptSummary: `Story problem: ${a} ${op} ${b}`,
        choiceValues: ['A', 'B', 'C'],
      },
    ],
    answerKeys: [
      {
        fieldId,
        acceptedAnswers: [correctLetter],
        gradingMode: 'choice_id',
        commonMistakeTag: 'story_word_problem',
        socraticHintSeeds: makeMathSocraticHints(a, b, op),
      },
    ],
  };
}

function buildDeterministicMathBlueprint(
  intent: ParsedPromptIntent,
  req: ParentWorksheetGenerateRequest,
  childName?: string
): WorksheetBlueprint {
  const { length, gradeBand, visualModel, noSubtraction, wantsSubtraction, wantsRegrouping, motif } = intent;

  // Candidate pools by grade & visual model
  const bridgingPool: Array<{ a: number; b: number; op: '+' | '-' }> = [
    { a: 8, b: 7, op: '+' },
    { a: 9, b: 6, op: '+' },
    { a: 7, b: 5, op: '+' },
    { a: 8, b: 5, op: '+' },
    { a: 9, b: 4, op: '+' },
    { a: 6, b: 7, op: '+' },
    { a: 8, b: 6, op: '+' },
    { a: 9, b: 7, op: '+' },
    { a: 7, b: 6, op: '+' },
    { a: 9, b: 5, op: '+' },
    { a: 6, b: 8, op: '+' },
    { a: 7, b: 8, op: '+' },
    { a: 9, b: 8, op: '+' },
    { a: 5, b: 8, op: '+' },
    { a: 6, b: 9, op: '+' },
  ];

  const kPool: Array<{ a: number; b: number; op: '+' | '-' }> = [
    { a: 5, b: 3, op: '+' },
    { a: 6, b: 4, op: '+' },
    { a: 4, b: 3, op: '+' },
    { a: 7, b: 2, op: '+' },
    { a: 5, b: 5, op: '+' },
    { a: 6, b: 2, op: '+' },
    { a: 3, b: 4, op: '+' },
    { a: 8, b: 2, op: '+' },
    { a: 4, b: 5, op: '+' },
    { a: 7, b: 3, op: '+' },
    { a: 2, b: 6, op: '+' },
    { a: 5, b: 4, op: '+' },
    { a: 3, b: 6, op: '+' },
    { a: 1, b: 8, op: '+' },
    { a: 4, b: 4, op: '+' },
  ];

  const regroupPool: Array<{ a: number; b: number; op: '+' | '-' }> = [
    { a: 27, b: 15, op: '+' },
    { a: 38, b: 14, op: '+' },
    { a: 46, b: 27, op: '+' },
    { a: 19, b: 25, op: '+' },
    { a: 34, b: 18, op: '+' },
    { a: 57, b: 26, op: '+' },
    { a: 28, b: 35, op: '+' },
    { a: 49, b: 16, op: '+' },
    { a: 63, b: 19, op: '+' },
    { a: 36, b: 28, op: '+' },
    { a: 45, b: 29, op: '+' },
    { a: 58, b: 17, op: '+' },
    { a: 29, b: 44, op: '+' },
    { a: 37, b: 36, op: '+' },
    { a: 68, b: 15, op: '+' },
  ];

  const numberLinePool: Array<{ a: number; b: number; op: '+' | '-' }> =
    gradeBand === 'K'
      ? kPool
      : gradeBand === '2' || gradeBand === '3'
        ? [
            { a: 24, b: 13, op: '+' },
            { a: 32, b: 16, op: '+' },
            { a: 41, b: 18, op: '+' },
            { a: 25, b: 23, op: '+' },
            { a: 36, b: 12, op: '+' },
            { a: 44, b: 25, op: '+' },
            { a: 53, b: 14, op: '+' },
            { a: 28, b: 21, op: '+' },
            { a: 35, b: 24, op: '+' },
            { a: 47, b: 12, op: '+' },
            { a: 61, b: 17, op: '+' },
            { a: 33, b: 26, op: '+' },
            { a: 52, b: 25, op: '+' },
            { a: 43, b: 34, op: '+' },
            { a: 26, b: 32, op: '+' },
          ]
        : [
            { a: 12, b: 6, op: '+' },
            { a: 14, b: 7, op: '+' },
            { a: 18, b: 5, op: '+' },
            { a: 15, b: 8, op: '+' },
            { a: 21, b: 6, op: '+' },
            { a: 17, b: 9, op: '+' },
            { a: 23, b: 5, op: '+' },
            { a: 19, b: 7, op: '+' },
            { a: 24, b: 8, op: '+' },
            { a: 16, b: 9, op: '+' },
            { a: 27, b: 6, op: '+' },
            { a: 22, b: 9, op: '+' },
            { a: 25, b: 7, op: '+' },
            { a: 13, b: 8, op: '+' },
            { a: 28, b: 5, op: '+' },
          ];

  const subPool: Array<{ a: number; b: number; op: '+' | '-' }> =
    gradeBand === '2' || gradeBand === '3'
      ? [
          { a: 35, b: 12, op: '-' },
          { a: 48, b: 15, op: '-' },
          { a: 29, b: 14, op: '-' },
          { a: 56, b: 23, op: '-' },
          { a: 44, b: 11, op: '-' },
          { a: 67, b: 24, op: '-' },
          { a: 39, b: 16, op: '-' },
          { a: 58, b: 25, op: '-' },
          { a: 47, b: 13, op: '-' },
          { a: 65, b: 32, op: '-' },
          { a: 54, b: 21, op: '-' },
          { a: 49, b: 18, op: '-' },
          { a: 63, b: 22, op: '-' },
          { a: 78, b: 34, op: '-' },
          { a: 59, b: 27, op: '-' },
        ]
      : [
          { a: 14, b: 6, op: '-' },
          { a: 12, b: 5, op: '-' },
          { a: 15, b: 7, op: '-' },
          { a: 11, b: 4, op: '-' },
          { a: 16, b: 8, op: '-' },
          { a: 13, b: 6, op: '-' },
          { a: 17, b: 9, op: '-' },
          { a: 10, b: 4, op: '-' },
          { a: 15, b: 8, op: '-' },
          { a: 14, b: 7, op: '-' },
          { a: 18, b: 9, op: '-' },
          { a: 12, b: 7, op: '-' },
          { a: 16, b: 7, op: '-' },
          { a: 13, b: 5, op: '-' },
          { a: 11, b: 6, op: '-' },
        ];

  let basePool =
    wantsSubtraction && !noSubtraction
      ? subPool
      : visualModel === 'base_ten' || wantsRegrouping
        ? regroupPool
        : visualModel === 'number_line'
          ? numberLinePool
          : gradeBand === 'K'
            ? kPool
            : bridgingPool;

  // Prepend any explicit math pairs extracted from the prompt (like 8+7, 9+6)
  const combined: Array<{ a: number; b: number; op: '+' | '-' }> = [];
  const seenKey = new Set<string>();
  for (const p of [...intent.explicitMathPairs, ...basePool]) {
    if (noSubtraction && p.op === '-') continue;
    const key = `${p.a}${p.op}${p.b}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    combined.push(p);
    if (combined.length >= length) break;
  }

  const useVertical = visualModel === 'base_ten' || wantsRegrouping;
  const includeStoryCount =
    motif || intent.wantsWordProblems
      ? length === 5
        ? 1
        : 2
      : 0;
  const coreCount = Math.max(1, length - includeStoryCount);

  const corePairs = combined.slice(0, coreCount);
  const storyPairs = combined.slice(coreCount, coreCount + includeStoryCount);

  const first = corePairs[0] ?? { a: 8, b: 7, op: '+' as const };
  let visualSpec: WorksheetVisualDiagramSpec;
  if (visualModel === 'number_line') {
    const startVal = Math.max(0, Math.floor(first.a / 5) * 5);
    const maxVal = Math.max(startVal + 20, first.a + first.b + 5);
    const tensHop = Math.floor(first.b / 10) * 10;
    const onesHop = first.b % 10;
    const hops =
      first.op === '-'
        ? [{ delta: -first.b, label: `-${first.b}` }]
        : tensHop > 0 && onesHop > 0
          ? [
              { delta: tensHop, label: `+${tensHop}` },
              { delta: onesHop, label: `+${onesHop}` },
            ]
          : [{ delta: first.b, label: `+${first.b}` }];
    visualSpec = {
      kind: 'number_line_hops',
      min: startVal,
      max: maxVal,
      step: maxVal - startVal > 35 ? 10 : 5,
      startAt: first.a,
      hops,
      caption: `Number-Line Strategy: Start at ${first.a}, hop ${first.op}${first.b}`,
    };
  } else if (visualModel === 'base_ten') {
    const aVal = first.a >= 10 ? first.a : 27;
    const bVal = first.b >= 10 ? first.b : 15;
    visualSpec = {
      kind: 'base_ten_regroup',
      tensA: Math.min(9, Math.floor(aVal / 10)),
      onesA: aVal % 10,
      tensB: Math.min(9, Math.floor(bVal / 10)),
      onesB: bVal % 10,
      caption: `Base-Ten Blocks: ${aVal} + ${bVal} (trade 10 ones for 1 ten)`,
    };
  } else {
    visualSpec = {
      kind: 'ten_frame_pair',
      firstCount: Math.min(10, Math.max(1, first.a)),
      secondCount: Math.min(10, Math.max(1, first.b)),
      caption: `Make-10 Ten-Frame Bridge: ${first.a} + ${first.b}`,
    };
  }

  let runningNum = 1;
  const partAItems = corePairs.map((pair, idx) =>
    buildMathArithmeticItem({
      id: `m_${idx + 1}`,
      fieldPrefix: `m${idx + 1}`,
      number: runningNum++,
      a: pair.a,
      b: pair.b,
      op: noSubtraction ? '+' : pair.op,
      vertical: useVertical,
      missingAddend: intent.wantsMissingAddend && idx >= Math.floor(corePairs.length / 2),
    })
  );

  const sections: WorksheetBlueprintSection[] = [
    {
      heading:
        visualModel === 'number_line'
          ? `Part A — ${motif ? `${motif.label} ` : ''}Number-Line Hops`
          : visualModel === 'base_ten'
            ? `Part A — ${motif ? `${motif.label} ` : ''}Column Addition & Regrouping`
            : `Part A — ${motif ? `${motif.label} ` : ''}Make-10 Fluency Sums`,
      visualModel: visualSpec,
      items: partAItems,
    },
  ];

  if (storyPairs.length > 0) {
    sections.push({
      heading: `Part B — ${motif ? `${motif.label} ` : ''}Story Sums`,
      items: storyPairs.map((pair, idx) =>
        buildMathStoryChoiceItem({
          id: `st_${idx + 1}`,
          fieldId: `s${idx + 1}`,
          number: runningNum++,
          a: pair.a,
          b: pair.b,
          op: noSubtraction ? '+' : pair.op,
          motif,
          childName,
        })
      ),
    });
  }

  const titleCore =
    visualModel === 'number_line'
      ? 'Number-Line Hops'
      : visualModel === 'base_ten'
        ? 'Two-Digit Regrouping Lab'
        : wantsSubtraction && !noSubtraction
          ? 'Subtraction Studio'
          : 'Make-10 Addition Quest';
  const title = motif ? `${motif.label} ${titleCore}` : titleCore;

  const skillTag =
    visualModel === 'number_line'
      ? 'number_line_hops'
      : visualModel === 'base_ten'
        ? 'two_digit_regrouping'
        : wantsSubtraction && !noSubtraction
          ? 'subtraction_fluency'
          : 'addition_bridging_ten';

  return {
    title,
    subtitle: `Grade ${gradeBand} · ${length} Problems${noSubtraction ? ' · Addition Only' : ''}`,
    subject: 'math',
    gradeBand,
    skillTag,
    challengeMode: 'same_challenge',
    pedagogicalRationale: `Custom ${length}-problem Grade ${gradeBand} math practice generated from parent prompt ("${req.prompt.slice(0, 120)}").`,
    instructions:
      visualModel === 'base_ten'
        ? 'Add the ones column first. If ones make 10 or more, write 1 in the amber carry box!'
        : visualModel === 'number_line'
          ? 'Use the number line to hop forward cleanly and type each answer in the box!'
          : 'Use the ten-frame bridge to make 10 first, then type each sum cleanly in the box!',
    rewardCoins: req.rewardCoins ?? (length >= 15 ? 20 : 15),
    sections,
  };
}

interface PhonicsWordEntry {
  word: string;
  chunk: string;
  stem: string;
  clue: string;
}

const PHONICS_POOL: PhonicsWordEntry[] = [
  { word: 'rain', chunk: 'ai', stem: 'r___n', clue: 'drops falling from gray clouds' },
  { word: 'train', chunk: 'ai', stem: 'tr___n', clue: 'rides along steel tracks' },
  { word: 'snail', chunk: 'ai', stem: 'sn___l', clue: 'tiny garden creature with a spiral shell' },
  { word: 'leaf', chunk: 'ea', stem: 'l___f', clue: 'green part growing on a tree branch' },
  { word: 'read', chunk: 'ea', stem: 'r___d', clue: 'what you do with a favorite storybook' },
  { word: 'boat', chunk: 'oa', stem: 'b___t', clue: 'floats across a calm lake' },
  { word: 'goat', chunk: 'oa', stem: 'g___t', clue: 'farm animal that loves to climb' },
  { word: 'night', chunk: 'igh', stem: 'n___t', clue: 'when stars shine in the dark sky' },
  { word: 'light', chunk: 'igh', stem: 'l___t', clue: 'glows bright from a lantern' },
  { word: 'ship', chunk: 'sh', stem: '___ip', clue: 'big vessel sailing across the ocean' },
  { word: 'shell', chunk: 'sh', stem: '___ell', clue: 'treasure you find on a sandy beach' },
  { word: 'tree', chunk: 'ee', stem: 'tr___', clue: 'tall plant with bark and branches' },
  { word: 'three', chunk: 'th', stem: '___ree', clue: 'the number right after two' },
  { word: 'chair', chunk: 'ch', stem: '___air', clue: 'where you sit at your desk' },
  { word: 'whale', chunk: 'wh', stem: '___ale', clue: 'giant gentle ocean swimmer' },
  { word: 'star', chunk: 'ar', stem: 'st___', clue: 'twinkles high above at bedtime' },
  { word: 'rocket', chunk: 'et', stem: 'rock___', clue: 'blasts astronauts into outer space' },
  { word: 'river', chunk: 'er', stem: 'riv___', clue: 'flowing water winding through valleys' },
  { word: 'tiger', chunk: 'er', stem: 'tig___', clue: 'striped big cat in the jungle' },
  { word: 'fern', chunk: 'er', stem: 'f___n', clue: 'feathery green forest plant' },
];

function buildDeterministicPhonicsBlueprint(
  intent: ParsedPromptIntent,
  req: ParentWorksheetGenerateRequest
): WorksheetBlueprint {
  const { length, gradeBand, motif, targetLetters } = intent;

  // Score words by how many requested weak letters they contain
  const scored = [...PHONICS_POOL].sort((a, b) => {
    if (targetLetters.length === 0) return 0;
    const score = (w: string) => targetLetters.reduce((acc, ch) => acc + (w.includes(ch) ? 1 : 0), 0);
    return score(b.word) - score(a.word);
  });

  const chosen = scored.slice(0, length);
  const wordBank = [...new Set(chosen.map((c) => c.chunk))];

  const items: WorksheetBlueprintItem[] = chosen.map((entry, idx) => {
    const fieldId = `p${idx + 1}`;
    return {
      id: `ph_${idx + 1}`,
      number: idx + 1,
      layout: 'phonics_fill_chunk',
      promptText: `${entry.stem}   (${entry.clue})`,
      tokens: [entry.chunk],
      fields: [
        {
          id: fieldId,
          kind: 'text_line',
          promptSummary: `${entry.stem} (${entry.clue})`,
          maxLength: 8,
        },
      ],
      answerKeys: [
        {
          fieldId,
          acceptedAnswers: [entry.chunk, entry.word],
          gradingMode: 'normalized_text',
          commonMistakeTag: `phonics_chunk_${entry.chunk}`,
          socraticHintSeeds: [
            `Say the clue out loud: "${entry.clue}". What sound is missing in ${entry.stem}?`,
            `Check the Word & Chunk Bank above — which 2- or 3-letter team makes that vowel or consonant sound?`,
            `Try blending the beginning letters with each bank chunk until you hear a real word!`,
          ],
        },
      ],
    };
  });

  const title =
    targetLetters.length > 0
      ? `Word-Chunk Spelling Lab (${targetLetters.join(', ').toUpperCase()})`
      : motif
        ? `${motif.label} Phonics & Word-Chunk Lab`
        : 'Vowel Teams & Digraphs Studio';

  return {
    title,
    subtitle: `Grade ${gradeBand} · ${length} Phonics & Spelling Items`,
    subject: 'reading',
    gradeBand,
    skillTag: targetLetters.length > 0 ? 'phonics_weak_keys_chunks' : 'phonics_vowel_teams_digraphs',
    challengeMode: 'same_challenge',
    wordBank,
    pedagogicalRationale: `Targeted ${length}-item phonics and word-chunk practice generated from parent prompt.`,
    instructions: 'Pick the matching sound chunk from the Word Bank and type it cleanly into each blank!',
    rewardCoins: req.rewardCoins ?? (length >= 15 ? 20 : 15),
    sections: [
      {
        heading: 'Part A — Word & Sound Chunk Builder',
        visualModel: {
          kind: 'word_bank_box',
          words: wordBank,
        },
        items,
      },
    ],
  };
}

interface GeoSentenceSeed {
  sentence: string;
  answer: string;
  summary: string;
  hints: [string, string, string];
}

const GEO_SENTENCE_POOL: GeoSentenceSeed[] = [
  {
    sentence: 'A line that separates two states or countries on a map is called a ________.',
    answer: 'border',
    summary: 'Line separating two states',
    hints: [
      'Trace the dashed line around the edge of the state on the map.',
      'Check the Word Bank — which word names the dividing line between neighbors?',
      'Read the sentence aloud with each Word Bank choice to hear which fits best!',
    ],
  },
  {
    sentence: 'The city where a state government meets (marked with a star) is the ________.',
    answer: 'capital',
    summary: 'Star-marked government city',
    hints: [
      'Find the star symbol inside the state map below.',
      'Look in the Word Bank for the special city name marked by a star.',
      'Try reading the sentence with the word for the leader city of a state.',
    ],
  },
  {
    sentence: 'Pennsylvania, Ohio, and Texas are each one ________ in the United States.',
    answer: 'state',
    summary: 'Named part of the United States',
    hints: [
      'Think about the fifty parts that make up the United States.',
      'Check the Word Bank for the word that matches Pennsylvania or Texas.',
      'Read the sentence aloud — which short Word Bank noun belongs in the blank?',
    ],
  },
  {
    sentence: 'A tool on a map showing North, South, East, and West is a ________.',
    answer: 'compass',
    summary: 'Map direction tool (N/S/E/W)',
    hints: [
      'Look at the direction rose in the corner of a map.',
      'Which word in the Word Bank tells explorers which way is North?',
      'Match the letters N, S, E, W to the direction word in the Word Bank!',
    ],
  },
  {
    sentence: 'Land that touches an ocean shoreline is called a ________.',
    answer: 'coast',
    summary: 'Land along an ocean shore',
    hints: [
      'Picture sandy beaches right where blue ocean water meets land.',
      'Look in the Word Bank for the word describing ocean edge land.',
      'Test each remaining word in the blank to hear which makes sense.',
    ],
  },
  {
    sentence: 'A large area of nearby states that share landforms or weather is a ________.',
    answer: 'region',
    summary: 'Group of neighboring states',
    hints: [
      'Think of the Northeast or Midwest — several neighboring states grouped together.',
      'Check the Word Bank for the word meaning a grouped map area.',
      'Say the sentence aloud with each choice to verify!',
    ],
  },
  {
    sentence: 'A flowing body of freshwater that winds toward a bay or sea is a ________.',
    answer: 'river',
    summary: 'Flowing freshwater stream',
    hints: [
      'Picture moving water curving through valleys across a state.',
      'Check the Word Bank for a water landform word.',
      'Compare land words vs. water words in the Word Bank!',
    ],
  },
  {
    sentence: 'A box on a map that explains what stars, dots, and dashed lines mean is a ________.',
    answer: 'legend',
    summary: 'Map key box explaining symbols',
    hints: [
      'Maps often have a little key box in the corner that explains symbols.',
      'Which Word Bank term is another name for a map key?',
      'Test the remaining Word Bank words inside the sentence!',
    ],
  },
  {
    sentence: 'A flat drawing of Earth or a state seen from straight above is a ________.',
    answer: 'map',
    summary: 'Top-down drawing of Earth',
    hints: [
      'Look at the picture below showing borders and cities from above.',
      'Check the Word Bank for the 3-letter word for this kind of drawing.',
      'Read the sentence with each bank word to hear the exact match!',
    ],
  },
  {
    sentence: 'Land almost surrounded by water on three sides is called a ________.',
    answer: 'peninsula',
    summary: 'Land with water on 3 sides',
    hints: [
      'Think of Florida jutting out into the sea with water on three sides.',
      'Look for the longest landform word in the Word Bank!',
      'Check how many sides touch water: 4 sides is an island, 3 sides is this word.',
    ],
  },
  {
    sentence: 'A piece of land completely surrounded by water on all sides is an ________.',
    answer: 'island',
    summary: 'Land surrounded by water',
    hints: [
      'Picture a small land spot in the middle of an ocean or lake.',
      'Notice the word "an" before the blank — the answer starts with a vowel sound!',
      'Check the Word Bank for a vowel-starting landform word.',
    ],
  },
  {
    sentence: 'A very high rocky landform that rises steeply above the land around it is a ________.',
    answer: 'mountain',
    summary: 'Tall steep rocky peak',
    hints: [
      'Think of snowy peaks like the Appalachians or Rockies.',
      'Look in the Word Bank for a tall land feature.',
      'Read the full sentence aloud with your choice!',
    ],
  },
];

function buildDeterministicGeographyBlueprint(
  intent: ParsedPromptIntent,
  req: ParentWorksheetGenerateRequest
): WorksheetBlueprint {
  const { length, gradeBand, targetState } = intent;
  const stateName = targetState ?? 'Pennsylvania';
  const mapItemCount = length >= 15 ? 3 : 2;
  const sentenceCount = Math.max(1, length - mapItemCount);

  const chosenSentences = GEO_SENTENCE_POOL.slice(0, sentenceCount);
  const wordBank = [...new Set(['border', 'capital', 'state', ...chosenSentences.map((s) => s.answer)])];

  let runningNum = 1;
  const sentenceItems: WorksheetBlueprintItem[] = chosenSentences.map((seed, idx) => ({
    id: `g_s${idx + 1}`,
    number: runningNum++,
    layout: 'inline_sentence_blank',
    promptText: seed.sentence,
    tokens: [],
    fields: [
      {
        id: `v${idx + 1}`,
        kind: 'text_line',
        promptSummary: seed.summary,
        maxLength: 18,
      },
    ],
    answerKeys: [
      {
        fieldId: `v${idx + 1}`,
        acceptedAnswers: [seed.answer],
        gradingMode: 'normalized_text',
        commonMistakeTag: `geo_vocab_${seed.answer}`,
        socraticHintSeeds: seed.hints,
      },
    ],
  }));

  const mapItems: WorksheetBlueprintItem[] = [
    {
      id: 'g_m1',
      number: runningNum++,
      layout: 'map_callout_label',
      promptText: 'Label the dashed state border line on the map:',
      tokens: [],
      fields: [
        {
          id: 'm1',
          kind: 'text_line',
          promptSummary: 'Map callout: dashed state border line',
          maxLength: 18,
        },
      ],
      answerKeys: [
        {
          fieldId: 'm1',
          acceptedAnswers: ['border', 'state border'],
          gradingMode: 'normalized_text',
          commonMistakeTag: 'map_callout_border',
          socraticHintSeeds: [
            'Follow the callout arrow pointing to the dashed outer line of the state.',
            'Which Word Bank term names the line dividing neighboring states?',
            'Compare the star callout vs. the dashed edge callout on the map!',
          ],
        },
      ],
    },
    {
      id: 'g_m2',
      number: runningNum++,
      layout: 'map_callout_label',
      promptText: 'Label the star-marked state capital city on the map:',
      tokens: [],
      fields: [
        {
          id: 'm2',
          kind: 'text_line',
          promptSummary: 'Map callout: star-marked capital city',
          maxLength: 18,
        },
      ],
      answerKeys: [
        {
          fieldId: 'm2',
          acceptedAnswers: ['capital', 'state capital'],
          gradingMode: 'normalized_text',
          commonMistakeTag: 'map_callout_capital',
          socraticHintSeeds: [
            'Follow the arrow pointing to the star symbol inside the state.',
            'On every map, a star marks the special government city — check the Word Bank!',
            'Read the Word Bank choices: which word matches the star symbol?',
          ],
        },
      ],
    },
  ];

  if (mapItemCount >= 3) {
    mapItems.push({
      id: 'g_m3',
      number: runningNum++,
      layout: 'map_callout_label',
      promptText: 'Label the grouped coastal region shown on the map:',
      tokens: [],
      fields: [
        {
          id: 'm3',
          kind: 'text_line',
          promptSummary: 'Map callout: region / coast label',
          maxLength: 18,
        },
      ],
      answerKeys: [
        {
          fieldId: 'm3',
          acceptedAnswers: ['region', 'coast', 'state'],
          gradingMode: 'normalized_text',
          commonMistakeTag: 'map_callout_region',
          socraticHintSeeds: [
            'Look at the shaded area showing neighboring states together.',
            'Check the Word Bank for the word describing a group of nearby states or shoreline.',
            'Match the callout arrow to your remaining map vocabulary word!',
          ],
        },
      ],
    });
  }

  return {
    title: `${stateName} Map & Geography Vocabulary`,
    subtitle: `Grade ${gradeBand} · ${length} Map & Vocabulary Items`,
    subject: 'geography',
    gradeBand,
    skillTag: 'geography_map_vocabulary',
    challengeMode: 'same_challenge',
    wordBank,
    pedagogicalRationale: `Grade ${gradeBand} vector state map and geography vocabulary worksheet generated from parent prompt.`,
    instructions: 'Use the Word Bank to complete each geography sentence, then label the arrows on the map!',
    rewardCoins: req.rewardCoins ?? (length >= 15 ? 20 : 15),
    sections: [
      {
        heading: 'Part A — Geography Word Bank & Sentences',
        visualModel: {
          kind: 'word_bank_box',
          words: wordBank,
        },
        items: sentenceItems,
      },
      {
        heading: `Part B — ${stateName} Map Callouts`,
        visualModel: {
          kind: 'state_map_callouts',
          stateName,
          regionTitle: `${stateName} Map Study`,
          showCompassRose: gradeBand !== 'K' || length >= 10,
          mapVariant: length >= 15 || gradeBand === '3' ? 'multi_state_region' : 'single_state',
          neighborLabels: ['NY', 'OH', 'NJ', 'MD'],
          caption: `Follow each arrow and type the matching map vocabulary label`,
        },
        items: mapItems,
      },
    ],
  };
}

// ============================================================================
// 3. `generateWorksheetFromPrompt` (Live GrokBot + Offline Deterministic)
// ============================================================================

export interface GenerateWorksheetFromPromptParams {
  request: ParentWorksheetGenerateRequest;
  childName?: string;
  ageTheme?: AgeTheme;
  gradeBySubject?: Record<string, string>;
  aiPaused?: boolean;
  grokbotRunner?: (prompt: string) => Promise<string | null>;
}

export interface GenerateWorksheetFromPromptResult {
  blueprint: WorksheetBlueprint;
  engine: 'grokbot' | 'blueprint';
  warnings: string[];
}

function buildGenerateFromPromptLlmPrompt(
  req: ParentWorksheetGenerateRequest,
  intent: ParsedPromptIntent,
  childName?: string
): string {
  return [
    'You are Compass, an expert K-3 homeschool curriculum designer creating a printable vector fillable worksheet blueprint as strict JSON.',
    'CRITICAL: Return ONLY a single valid JSON object matching the schema below. No markdown fences, no commentary, no greeting.',
    `PARENT PROMPT: "${req.prompt}"`,
    `EXACT PROBLEM COUNT: ${intent.length} items total across all sections.`,
    `SUBJECT: ${intent.subject} | GRADE BAND: ${intent.gradeBand} | VISUAL MODEL: ${intent.visualModel}`,
    childName ? `CHILD FIRST NAME: ${childName}` : '',
    intent.motif ? `THEME MOTIF: ${intent.motif.label}` : '',
    intent.noSubtraction ? 'STRICT CONSTRAINT: NO SUBTRACTION! Every math problem MUST use addition (+) only.' : '',
    '',
    'REQUIRED JSON SCHEMA:',
    '{',
    '  "title": "Short creative worksheet title",',
    '  "subtitle": "Short subtitle",',
    `  "subject": "${intent.subject}",`,
    `  "gradeBand": "${intent.gradeBand}",`,
    '  "skillTag": "snake_case_skill_tag",',
    '  "challengeMode": "same_challenge",',
    '  "pedagogicalRationale": "1 short sentence",',
    '  "instructions": "1 short child-friendly direction sentence",',
    '  "wordBank": ["optional", "array"],',
    `  "rewardCoins": ${req.rewardCoins ?? 15},`,
    '  "sections": [',
    '    {',
    '      "heading": "Part A — Practice",',
    '      "visualModel": { "kind": "ten_frame_pair" | "integer_bars" | "number_line_hops" | "base_ten_regroup" | "analog_clock" | "fraction_bars" | "word_bank_box" | "state_map_callouts", "caption": "Short caption", "firstCount": 8, "secondCount": 7 },',
    '      "items": [',
    '        {',
    '          "id": "s1_i1",',
    '          "number": 1,',
    '          "layout": "horizontal_equation" | "vertical_regroup_arithmetic" | "word_problem_choices" | "phonics_fill_chunk" | "inline_sentence_blank" | "map_callout_label" | "short_response_ruled",',
    '          "promptText": "8 + 7 =",',
    '          "topOperand": 8,',
    '          "bottomOperand": 7,',
    '          "operator": "+",',
    '          "needsCarryBox": false,',
    '          "fields": [{ "id": "q1", "kind": "number_box" | "carry_box" | "text_line" | "multiline_notes" | "choice_bubble", "promptSummary": "8 + 7" }],',
    '          "answerKeys": [{ "fieldId": "q1", "acceptedAnswers": ["15"], "gradingMode": "exact_number" | "normalized_text" | "choice_id" | "parent_rubric", "socraticHintSeeds": ["Hint 1", "Hint 2", "Hint 3"] }]',
    '        }',
    '      ]',
    '    }',
    '  ]',
    '}',
    'RULES: Output compact minified JSON on a single response (keep each socraticHintSeed concise, 5-10 words). Keep horizontal_equation promptText short (e.g. "8 + 7 =", max 12 chars); put themed story text in section headings, subtitle, or word_problem_choices items. Include exact problem count, mathematically verified answerKeys, and 3 Socratic hints that NEVER reveal the literal answer.',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

function blueprintContainsSubtraction(bp: WorksheetBlueprint): boolean {
  for (const sec of bp.sections) {
    for (const item of sec.items) {
      if (item.operator === '-') return true;
      if (/\d+\s*[\-\u2212]\s*\d+/.test(item.promptText)) return true;
    }
  }
  return false;
}

export async function generateWorksheetFromPrompt(
  params: GenerateWorksheetFromPromptParams
): Promise<GenerateWorksheetFromPromptResult> {
  const req = ParentWorksheetGenerateRequestSchema.parse(params.request);
  const intent = parsePromptIntent(req, params.ageTheme, params.gradeBySubject);
  const warnings: string[] = [];

  if (params.grokbotRunner && !params.aiPaused) {
    const llmPrompt = buildGenerateFromPromptLlmPrompt(req, intent, params.childName);
    try {
      const raw = await params.grokbotRunner(llmPrompt);
      if (raw) {
        const parsed = tryParseBlueprintJson(raw, {
          sourceWorksheet: {
            title: `${intent.motif ? `${intent.motif.label} ` : ''}Custom Practice`,
            subject: intent.subject,
            gradeBand: intent.gradeBand,
            skillTag: `${intent.subject}_custom`,
          },
          canonicalMode: 'same_challenge',
        });
        if (parsed.blueprint) {
          if (intent.noSubtraction && blueprintContainsSubtraction(parsed.blueprint)) {
            warnings.push('Live AI draft included subtraction despite constraint; switched to deterministic addition builder.');
          } else {
            return {
              blueprint: WorksheetBlueprintSchema.parse({
                ...parsed.blueprint,
                rewardCoins: req.rewardCoins ?? parsed.blueprint.rewardCoins,
              }),
              engine: 'grokbot',
              warnings,
            };
          }
        } else if (parsed.error) {
          warnings.push(`Live AI blueprint validation fell back locally (${parsed.error}).`);
        }
      }
    } catch (err) {
      warnings.push(
        `Live AI unavailable (${err instanceof Error ? err.message : 'error'}); compiled offline vector blueprint.`
      );
    }
  } else if (params.aiPaused) {
    warnings.push('AI is paused — compiled deterministically offline.');
  }

  let blueprint: WorksheetBlueprint;
  if (intent.subject === 'geography') {
    blueprint = buildDeterministicGeographyBlueprint(intent, req);
  } else if (intent.subject === 'reading') {
    blueprint = buildDeterministicPhonicsBlueprint(intent, req);
  } else {
    blueprint = buildDeterministicMathBlueprint(intent, req, params.childName);
  }

  return {
    blueprint: WorksheetBlueprintSchema.parse(blueprint),
    engine: 'blueprint',
    warnings,
  };
}

// ============================================================================
// 4. `refineWorksheetBlueprint` (Quick Chips + Natural-Language Tweaks + Vector Remake)
// ============================================================================

export interface RefineWorksheetBlueprintParams {
  existingBlueprint?: WorksheetBlueprint | null;
  existingWorksheet: WorksheetDocument;
  existingAnswerKey: WorksheetAnswerKeyEntry[];
  request: ParentWorksheetRefineRequest;
  childName?: string;
  ageTheme?: AgeTheme;
  aiPaused?: boolean;
  grokbotRunner?: (prompt: string) => Promise<string | null>;
}

export interface RefineWorksheetBlueprintResult {
  blueprint: WorksheetBlueprint;
  engine: 'grokbot' | 'blueprint';
  warnings: string[];
}

/**
 * Reconstructs a clean vector `WorksheetBlueprint` from a camera/photo or PDF upload's
 * extracted fields & answer keys (used by `remake_vector` or refining non-blueprint sheets).
 */
export function reconstructVectorBlueprintFromWorksheet(
  ws: WorksheetDocument,
  answerKey: WorksheetAnswerKeyEntry[]
): WorksheetBlueprint {
  const keyById = new Map<string, WorksheetAnswerKeyEntry>();
  for (const k of answerKey) keyById.set(k.fieldId, k);

  const subjectLow = (ws.subject || 'math').toLowerCase();
  const isGeo = subjectLow.includes('geo') || subjectLow.includes('social');
  const isPhonics =
    subjectLow.includes('read') ||
    subjectLow.includes('writ') ||
    subjectLow.includes('phon') ||
    subjectLow.includes('spell');

  const items: WorksheetBlueprintItem[] = [];
  const srcFields = ws.fields.filter((f) => f.kind !== 'carry_box');

  if (srcFields.length === 0) {
    // Fallback if a blank photo upload had 0 fields extracted
    const fallbackReq: ParentWorksheetGenerateRequest = {
      childId: ws.childId,
      prompt: `${ws.title} (${ws.subject})`,
      length: 5,
      visualModel: isGeo ? 'state_map' : isPhonics ? 'word_bank' : 'ten_frame',
      subjectHint: ws.subject,
      rewardCoins: ws.rewardCoins,
    };
    const intent = parsePromptIntent(fallbackReq);
    intent.gradeBand = ws.gradeBand;
    if (isGeo) return buildDeterministicGeographyBlueprint(intent, fallbackReq);
    if (isPhonics) return buildDeterministicPhonicsBlueprint(intent, fallbackReq);
    return buildDeterministicMathBlueprint(intent, fallbackReq);
  }

  let hasTwoDigit = false;
  srcFields.forEach((field, idx) => {
    const ak = keyById.get(field.id);
    const num = idx + 1;
    const summary = (field.promptSummary || `Problem #${num}`).trim();
    const mathMatch = /(\d{1,3})\s*([+\-\u2212])\s*(\d{1,3})/.exec(summary);

    if (mathMatch && !isGeo && !isPhonics) {
      const a = Number(mathMatch[1]);
      const op: '+' | '-' = mathMatch[2] === '+' ? '+' : '-';
      const b = Number(mathMatch[3]);
      if (a >= 10 || b >= 10) hasTwoDigit = true;
      items.push(
        buildMathArithmeticItem({
          id: `rv_${num}`,
          fieldPrefix: field.id.replace(/[^a-zA-Z0-9_]/g, '') || `q${num}`,
          number: num,
          a,
          b,
          op,
          vertical: a >= 10 || b >= 10,
        })
      );
      return;
    }

    if (field.kind === 'choice_bubble' && field.choiceOptions && field.choiceOptions.length > 0) {
      items.push({
        id: `rv_${num}`,
        number: num,
        layout: 'word_problem_choices',
        promptText: summary,
        tokens: [],
        choices: field.choiceOptions.map((o) => ({ value: o.value, label: o.label })),
        fields: [
          {
            id: field.id,
            kind: 'choice_bubble',
            promptSummary: summary,
            choiceValues: field.choiceOptions.map((o) => o.value),
          },
        ],
        answerKeys: [
          ak ?? {
            fieldId: field.id,
            acceptedAnswers: [field.choiceOptions[0].value],
            gradingMode: 'choice_id',
            socraticHintSeeds: [
              `Read "${summary}" carefully — what is the question asking?`,
              'Eliminate one choice that does not fit the clue.',
              'Re-read the remaining two choices and pick the closest match!',
            ],
          },
        ],
      });
      return;
    }

    const layout: WorksheetBlueprintItem['layout'] =
      field.kind === 'multiline_notes'
        ? 'short_response_ruled'
        : isGeo && summary.toLowerCase().includes('map')
          ? 'map_callout_label'
          : isPhonics
            ? 'phonics_fill_chunk'
            : summary.includes('___')
              ? 'inline_sentence_blank'
              : field.kind === 'number_box'
                ? 'horizontal_equation'
                : 'inline_sentence_blank';

    items.push({
      id: `rv_${num}`,
      number: num,
      layout,
      promptText: layout === 'inline_sentence_blank' && !summary.includes('___') ? `${summary}: ________` : summary,
      tokens: [],
      fields: [
        {
          id: field.id,
          kind: field.kind,
          promptSummary: summary,
          ...(field.maxLength ? { maxLength: field.maxLength } : {}),
        },
      ],
      answerKeys: [
        ak ?? {
          fieldId: field.id,
          acceptedAnswers: [],
          gradingMode: field.kind === 'number_box' ? 'exact_number' : 'normalized_text',
          socraticHintSeeds: [
            `Look closely at "${summary}" — what clue stands out first?`,
            'Break the question into one small step and say it aloud.',
            'Double-check your answer against the prompt instructions!',
          ],
        },
      ],
    });
  });

  const firstMath = items.find((it) => typeof it.topOperand === 'number' && typeof it.bottomOperand === 'number');
  let visualModel: WorksheetVisualDiagramSpec | undefined;
  if (isGeo) {
    visualModel = {
      kind: 'state_map_callouts',
      stateName: extractTargetState(ws.title) ?? 'Pennsylvania',
      regionTitle: `${ws.title} Vector Map`,
      showCompassRose: true,
      mapVariant: 'single_state',
    };
  } else if (isPhonics || (ws.wordBank && ws.wordBank.length > 0)) {
    visualModel = {
      kind: 'word_bank_box',
      words: ws.wordBank && ws.wordBank.length > 0 ? ws.wordBank : ['ai', 'ea', 'oa', 'igh'],
    };
  } else if (firstMath) {
    visualModel = hasTwoDigit
      ? {
          kind: 'base_ten_regroup',
          tensA: Math.min(9, Math.floor((firstMath.topOperand ?? 24) / 10)),
          onesA: (firstMath.topOperand ?? 24) % 10,
          tensB: Math.min(9, Math.floor((firstMath.bottomOperand ?? 15) / 10)),
          onesB: (firstMath.bottomOperand ?? 15) % 10,
        }
      : {
          kind: 'ten_frame_pair',
          firstCount: Math.min(10, Math.max(1, firstMath.topOperand ?? 8)),
          secondCount: Math.min(10, Math.max(1, firstMath.bottomOperand ?? 7)),
        };
  }

  const cleanTitle = ws.title.replace(/\s*\(Vector\s+Edition\)$/i, '').trim();
  return WorksheetBlueprintSchema.parse({
    title: `${cleanTitle} (Vector Edition)`,
    subtitle: `Grade ${ws.gradeBand} · Crisp Daylight Ivory Vector Sheet`,
    subject: ws.subject || 'math',
    gradeBand: ws.gradeBand,
    skillTag: ws.skillTag || 'vector_remake',
    challengeMode: 'same_challenge',
    ...(ws.wordBank && ws.wordBank.length > 0 ? { wordBank: ws.wordBank } : {}),
    pedagogicalRationale: `Rebuilt "${ws.title}" as a clean vector fillable worksheet with crisp typography and visual models.`,
    instructions: 'Complete each problem carefully and check your answers!',
    rewardCoins: ws.rewardCoins || 15,
    sections: [
      {
        heading: 'Part A — Practice Problems',
        ...(visualModel ? { visualModel } : {}),
        items,
      },
    ],
  });
}

function renumberAndDedupeBlueprint(bp: WorksheetBlueprint): WorksheetBlueprint {
  let num = 1;
  const usedFieldIds = new Set<string>();
  const sections: WorksheetBlueprintSection[] = bp.sections
    .filter((s) => s.items.length > 0)
    .map((sec, sIdx) => ({
      ...sec,
      items: sec.items.map((item, iIdx) => {
        const nextNum = num++;
        const idMap = new Map<string, string>();
        const fields = item.fields.map((f, fIdx) => {
          let fid = f.id.trim() || `q${nextNum}_${fIdx}`;
          while (usedFieldIds.has(fid)) {
            fid = `${fid}_${nextNum}`;
          }
          usedFieldIds.add(fid);
          idMap.set(f.id, fid);
          return { ...f, id: fid };
        });
        const answerKeys = item.answerKeys.map((ak) => ({
          ...ak,
          fieldId: idMap.get(ak.fieldId) ?? ak.fieldId,
        }));
        return {
          ...item,
          id: item.id || `s${sIdx + 1}_i${iIdx + 1}`,
          number: nextNum,
          fields,
          answerKeys,
        };
      }),
    }));

  return WorksheetBlueprintSchema.parse({
    ...bp,
    sections,
  });
}

function replaceItemWithFreshAddition(item: WorksheetBlueprintItem, indexSeed: number): WorksheetBlueprintItem {
  const replacementPairs: Array<[number, number]> = [
    [8, 6],
    [9, 5],
    [7, 6],
    [8, 7],
    [6, 5],
    [9, 4],
    [7, 8],
    [24, 15],
    [32, 16],
    [27, 14],
  ];
  const wasTwoDigit = (item.topOperand ?? 0) >= 10 || (item.bottomOperand ?? 0) >= 10;
  const candidates = wasTwoDigit ? replacementPairs.slice(7) : replacementPairs.slice(0, 7);
  // Pick a pair different from current operands
  const picked =
    candidates.find(([a, b]) => a !== item.topOperand || b !== item.bottomOperand) ??
    candidates[indexSeed % candidates.length];
  const [a, b] = picked;
  const vertical = item.layout === 'vertical_regroup_arithmetic';
  const basePrefix = item.fields[0]?.id?.replace(/_(a|c)$/, '') || `sw${item.number}`;
  return buildMathArithmeticItem({
    id: item.id,
    fieldPrefix: basePrefix,
    number: item.number,
    a,
    b,
    op: '+',
    vertical,
  });
}

function applyDeterministicRefinements(
  base: WorksheetBlueprint,
  req: ParentWorksheetRefineRequest,
  childName?: string
): WorksheetBlueprint {
  let bp: WorksheetBlueprint = JSON.parse(JSON.stringify(base)) as WorksheetBlueprint;
  const chip = req.quickChip;
  const tweak = (req.tweakPrompt ?? '').trim();
  const tweakLow = tweak.toLowerCase();
  const subjectLow = bp.subject.toLowerCase();
  const isMath = subjectLow.includes('math');
  const isGeo = subjectLow.includes('geo') || subjectLow.includes('social');

  // 1. Quick Chip: easier (or tweak requests easier/simpler)
  if (chip === 'easier' || /\b(easier|simpler|step\s*down|too\s+hard)\b/i.test(tweakLow)) {
    bp.challengeMode = 'easier';
    bp.subtitle = `Easier Scaffolded Edition · Grade ${bp.gradeBand}`;
    bp.pedagogicalRationale = `Stepped down difficulty and added visual scaffolds for confident practice.`;
    if (isMath) {
      let idx = 0;
      bp.sections = bp.sections.map((sec) => ({
        ...sec,
        visualModel:
          sec.visualModel ?? {
            kind: 'ten_frame_pair',
            firstCount: 6,
            secondCount: 4,
            caption: 'Friendly Make-10 Ten-Frame Scaffold',
          },
        items: sec.items.map((item) => {
          idx += 1;
          if (typeof item.topOperand === 'number' && typeof item.bottomOperand === 'number') {
            const newA = Math.max(2, Math.min(9, item.topOperand > 12 ? Math.floor(item.topOperand / 5) + 2 : Math.max(2, item.topOperand - 2)));
            const newB = Math.max(1, Math.min(7, item.bottomOperand > 10 ? Math.floor(item.bottomOperand / 4) + 1 : Math.max(1, item.bottomOperand - 1)));
            const op: '+' | '-' = item.operator === '-' && newA >= newB ? '-' : '+';
            const prefix = item.fields[0]?.id?.replace(/_(a|c)$/, '') || `ez${idx}`;
            return buildMathArithmeticItem({
              id: item.id,
              fieldPrefix: prefix,
              number: item.number,
              a: op === '-' ? Math.max(newA, newB) : newA,
              b: op === '-' ? Math.min(newA, newB) : newB,
              op,
              vertical: false,
            });
          }
          return item;
        }),
      }));
      if (bp.sections[0]?.visualModel?.kind === 'base_ten_regroup') {
        bp.sections[0].visualModel = {
          kind: 'ten_frame_pair',
          firstCount: Math.min(10, bp.sections[0].items[0]?.topOperand ?? 6),
          secondCount: Math.min(10, bp.sections[0].items[0]?.bottomOperand ?? 4),
          caption: 'Ten-Frame Scaffold: Count & Bridge to 10',
        };
      }
    } else if (isGeo) {
      bp.wordBank = (bp.wordBank ?? ['border', 'capital', 'state']).slice(0, 3);
      if (bp.sections[0]) {
        bp.sections[0].visualModel = { kind: 'word_bank_box', words: bp.wordBank };
      }
    } else {
      const bank = bp.wordBank ?? ['ai', 'ea', 'oa'];
      bp.wordBank = bank;
      if (bp.sections[0]) {
        bp.sections[0].visualModel = { kind: 'word_bank_box', words: bank };
      }
    }
  }

  // 2. Quick Chip: harder (or tweak requests harder/level up/regrouping)
  if (chip === 'harder' || /\b(harder|level\s*up|stretch|more\s+challenging|regrouping)\b/i.test(tweakLow)) {
    bp.challengeMode = 'harder';
    bp.rewardCoins = Math.max(bp.rewardCoins, 20);
    bp.subtitle = `Challenge Level-Up Edition · Grade ${bp.gradeBand}`;
    bp.pedagogicalRationale = `Stepped up difficulty with regrouping / multi-step reasoning.`;
    if (isMath) {
      let idx = 0;
      const harderPairs: Array<[number, number]> = [
        [27, 15],
        [38, 16],
        [46, 27],
        [29, 18],
        [35, 28],
        [49, 17],
        [54, 29],
        [37, 26],
        [48, 19],
        [63, 19],
        [57, 25],
        [45, 38],
        [68, 16],
        [39, 27],
        [56, 28],
      ];
      bp.sections = bp.sections.map((sec, sIdx) => ({
        ...sec,
        visualModel:
          sIdx === 0
            ? {
                kind: 'base_ten_regroup',
                tensA: 2,
                onesA: 7,
                tensB: 1,
                onesB: 5,
                caption: 'Base-Ten Regrouping: Trade 10 ones for 1 ten!',
              }
            : sec.visualModel,
        items: sec.items.map((item) => {
          idx += 1;
          if (item.layout === 'horizontal_equation' || item.layout === 'vertical_regroup_arithmetic') {
            const [a, b] = harderPairs[(idx - 1) % harderPairs.length];
            const prefix = item.fields[0]?.id?.replace(/_(a|c)$/, '') || `hd${idx}`;
            return buildMathArithmeticItem({
              id: item.id,
              fieldPrefix: prefix,
              number: item.number,
              a,
              b,
              op: '+',
              vertical: true,
            });
          }
          return item;
        }),
      }));
      // Add a story word problem if none exists yet
      const hasWordProblem = bp.sections.some((s) =>
        s.items.some((it) => it.layout === 'word_problem_choices')
      );
      if (!hasWordProblem) {
        bp.sections.push({
          heading: 'Part B — Challenge Story Problem',
          items: [
            buildMathStoryChoiceItem({
              id: 'hd_story_1',
              fieldId: 'hd_s1',
              number: 99,
              a: 28,
              b: 15,
              op: '+',
              motif: detectMotif(bp.title),
              childName,
            }),
          ],
        });
      }
    } else if (isGeo) {
      bp.wordBank = [...new Set([...(bp.wordBank ?? ['border', 'capital', 'state']), 'compass', 'coast', 'region'])];
      for (const sec of bp.sections) {
        if (sec.visualModel?.kind === 'word_bank_box') {
          sec.visualModel = { ...sec.visualModel, words: bp.wordBank };
        }
        if (sec.visualModel?.kind === 'state_map_callouts') {
          sec.visualModel = {
            ...sec.visualModel,
            mapVariant: 'multi_state_region',
            showCompassRose: true,
          };
        }
      }
    } else {
      const extraBank = [...new Set([...(bp.wordBank ?? []), 'igh', 'ough', 'ch', 'wh'])];
      bp.wordBank = extraBank;
      if (bp.sections[0]?.visualModel?.kind === 'word_bank_box') {
        bp.sections[0].visualModel.words = extraBank;
      }
    }
  }

  // 3. Quick Chip: add_visual_svg (or tweak asks for a specific visual diagram)
  const wantsNumLine = /\bnumber\s*line\b/i.test(tweakLow);
  const wantsTenFrame = /\bten[- ]?frame\b/i.test(tweakLow);
  const wantsBaseTen = /\b(base[- ]?ten|blocks?)\b/i.test(tweakLow);
  const wantsWordBank = /\bword\s*bank\b/i.test(tweakLow);
  if (chip === 'add_visual_svg' || wantsNumLine || wantsTenFrame || wantsBaseTen || wantsWordBank) {
    bp.sections = bp.sections.map((sec, sIdx) => {
      const firstMath = sec.items.find(
        (it) => typeof it.topOperand === 'number' && typeof it.bottomOperand === 'number'
      );
      if (wantsNumLine) {
        const a = firstMath?.topOperand ?? 14;
        const b = firstMath?.bottomOperand ?? 7;
        return {
          ...sec,
          visualModel: {
            kind: 'number_line_hops',
            min: Math.max(0, Math.floor(a / 5) * 5),
            max: a + b + 6,
            step: 5,
            startAt: a,
            hops: [{ delta: b, label: `+${b}` }],
            caption: `Number-Line Hops: ${a} + ${b}`,
          },
        };
      }
      if (wantsTenFrame) {
        return {
          ...sec,
          visualModel: {
            kind: 'ten_frame_pair',
            firstCount: Math.min(10, Math.max(1, firstMath?.topOperand ?? 8)),
            secondCount: Math.min(10, Math.max(1, firstMath?.bottomOperand ?? 7)),
            caption: 'Ten-Frame Visual Model',
          },
        };
      }
      if (wantsBaseTen) {
        const a = firstMath?.topOperand ?? 27;
        const b = firstMath?.bottomOperand ?? 15;
        return {
          ...sec,
          visualModel: {
            kind: 'base_ten_regroup',
            tensA: Math.min(9, Math.floor(a / 10)),
            onesA: a % 10,
            tensB: Math.min(9, Math.floor(b / 10)),
            onesB: b % 10,
            caption: `Base-Ten Visual Model: ${a} + ${b}`,
          },
        };
      }
      if (wantsWordBank) {
        return {
          ...sec,
          visualModel: {
            kind: 'word_bank_box',
            words: bp.wordBank && bp.wordBank.length > 0 ? bp.wordBank : ['ai', 'ea', 'oa', 'igh'],
          },
        };
      }
      // Generic `add_visual_svg`: ensure every section (especially section 0) has a crisp visual SVG/vector model
      if (sec.visualModel && sIdx > 0) return sec;
      if (isGeo) {
        return {
          ...sec,
          visualModel:
            sec.visualModel ?? {
              kind: 'state_map_callouts',
              stateName: extractTargetState(bp.title) ?? 'Pennsylvania',
              showCompassRose: true,
              mapVariant: 'single_state',
            },
        };
      }
      if (!isMath) {
        return {
          ...sec,
          visualModel: {
            kind: 'word_bank_box',
            words: bp.wordBank && bp.wordBank.length > 0 ? bp.wordBank : ['ai', 'ea', 'oa', 'igh'],
          },
        };
      }
      const a = firstMath?.topOperand ?? 8;
      const b = firstMath?.bottomOperand ?? 7;
      const upgraded: WorksheetVisualDiagramSpec =
        a >= 10 || b >= 10
          ? {
              kind: 'number_line_hops',
              min: Math.max(0, Math.floor(a / 10) * 10),
              max: a + b + 10,
              step: 5,
              startAt: a,
              hops: [{ delta: b, label: `+${b}` }],
              caption: `Visual Number-Line Hops: ${a} + ${b}`,
            }
          : {
              kind: 'ten_frame_pair',
              firstCount: Math.min(10, Math.max(1, a)),
              secondCount: Math.min(10, Math.max(1, b)),
              caption: `Visual Ten-Frame Bridge: ${a} + ${b}`,
            };
      return { ...sec, visualModel: upgraded };
    });
  }

  // 4. Quick Chip: remake_vector
  if (chip === 'remake_vector') {
    if (!/vector/i.test(bp.title)) {
      bp.title = `${bp.title} (Vector Edition)`;
    }
    bp.subtitle = `Crisp Daylight Ivory Vector Edition · Grade ${bp.gradeBand}`;
    if (bp.sections[0] && !bp.sections[0].visualModel) {
      bp.sections[0].visualModel = isGeo
        ? { kind: 'state_map_callouts', stateName: 'Pennsylvania', showCompassRose: true, mapVariant: 'single_state' }
        : isMath
          ? { kind: 'ten_frame_pair', firstCount: 8, secondCount: 7 }
          : { kind: 'word_bank_box', words: bp.wordBank ?? ['ai', 'ea', 'oa'] };
    }
  }

  // 5. Free-text tweak: "no subtraction" + targeted "Swap #N" / "Replace problem N"
  const noSubtraction = /\b(no\s+subtract\w*|without\s+subtract\w*|addition\s+only|not\s+subtract\w*|no\s+minus)\b/i.test(
    tweakLow
  );
  const targetedNumbers = new Set<number>();
  for (const m of tweak.matchAll(/(?:#|problem\s*#?|item\s*#?|question\s*#?|number\s*#?)\s*(\d{1,2})\b/gi)) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) targetedNumbers.add(n);
  }
  const wantsSwap = /\b(swap|replace|change|redo|fix|different)\b/i.test(tweakLow);

  if (noSubtraction || (wantsSwap && targetedNumbers.size > 0)) {
    let idx = 0;
    bp.sections = bp.sections.map((sec) => ({
      ...sec,
      items: sec.items.map((item) => {
        idx += 1;
        const isSub = item.operator === '-' || /\d+\s*[\-\u2212]\s*\d+/.test(item.promptText);
        const isTargeted = targetedNumbers.has(item.number);

        if (noSubtraction && (isSub || isTargeted)) {
          return replaceItemWithFreshAddition(item, idx);
        }
        if (wantsSwap && isTargeted) {
          if (isMath || typeof item.topOperand === 'number') {
            return replaceItemWithFreshAddition(item, idx + 3);
          }
          // Swap phonics/text item with a fresh phonics word not already present
          const existingPrompts = new Set(sec.items.map((it) => it.promptText.toLowerCase()));
          const fresh = PHONICS_POOL.find((p) => !existingPrompts.has(p.stem.toLowerCase())) ?? PHONICS_POOL[0];
          const fid = item.fields[0]?.id || `sw_${item.number}`;
          return {
            ...item,
            promptText: `${fresh.stem}   (${fresh.clue})`,
            tokens: [fresh.chunk],
            fields: [{ id: fid, kind: 'text_line', promptSummary: `${fresh.stem} (${fresh.clue})`, maxLength: 8 }],
            answerKeys: [
              {
                fieldId: fid,
                acceptedAnswers: [fresh.chunk, fresh.word],
                gradingMode: 'normalized_text',
                socraticHintSeeds: [
                  `Read the clue: "${fresh.clue}". What sound chunk completes ${fresh.stem}?`,
                  'Check the Word Bank for the matching vowel or digraph team.',
                  'Blend the letters out loud to check your word!',
                ],
              },
            ],
          };
        }
        return item;
      }),
    }));
  }

  // 6. Free-text motif swap (e.g. "change theme to trains" / "make it dinosaur themed")
  const newMotif = detectMotif(tweak);
  if (newMotif) {
    // Strip old motif prefix if present and prepend new motif
    let stripped = bp.title;
    for (const m of MOTIF_CATALOG) {
      stripped = stripped.replace(new RegExp(`^${m.label}\\s+`, 'i'), '');
    }
    bp.title = `${newMotif.label} ${stripped}`.trim();
    bp.sections = bp.sections.map((sec) => ({
      ...sec,
      items: sec.items.map((item) => {
        if (item.layout === 'word_problem_choices' && typeof item.topOperand === 'number' && typeof item.bottomOperand === 'number') {
          return buildMathStoryChoiceItem({
            id: item.id,
            fieldId: item.fields[0]?.id || `s_${item.number}`,
            number: item.number,
            a: item.topOperand,
            b: item.bottomOperand,
            op: noSubtraction ? '+' : item.operator === '-' ? '-' : '+',
            motif: newMotif,
            childName,
          });
        }
        return item;
      }),
    }));
  }

  // 7. Free-text length trim (e.g. "make it 5 problems")
  const lenMatch = /\b(5|10|15)\s*(?:problems?|questions?|items?)\b/i.exec(tweakLow);
  if (lenMatch) {
    const targetLen = Number(lenMatch[1]);
    let remaining = targetLen;
    bp.sections = bp.sections
      .map((sec) => {
        if (remaining <= 0) return { ...sec, items: [] };
        const sliced = sec.items.slice(0, remaining);
        remaining -= sliced.length;
        return { ...sec, items: sliced };
      })
      .filter((s) => s.items.length > 0);
  }

  if (tweak) {
    bp.pedagogicalRationale = `${bp.pedagogicalRationale} Refined: ${tweak.slice(0, 120)}`;
  }

  return renumberAndDedupeBlueprint(bp);
}

export async function refineWorksheetBlueprint(
  params: RefineWorksheetBlueprintParams
): Promise<RefineWorksheetBlueprintResult> {
  const req = ParentWorksheetRefineRequestSchema.parse(params.request);
  const warnings: string[] = [];

  const baseBlueprint: WorksheetBlueprint = params.existingBlueprint
    ? WorksheetBlueprintSchema.parse(params.existingBlueprint)
    : reconstructVectorBlueprintFromWorksheet(params.existingWorksheet, params.existingAnswerKey);

  // Quick-chip-only tweaks (Easier / Harder / + Visual SVG / Remake Vector) without a custom
  // free-text prompt execute deterministically in < 250ms so Step 2 feels instantaneous.
  const hasFreeTextTweak = Boolean(req.tweakPrompt && req.tweakPrompt.trim().length > 0);
  if (params.grokbotRunner && !params.aiPaused && hasFreeTextTweak) {
    const tweakLine = [
      req.quickChip ? `QUICK CHIP ACTION: ${req.quickChip}` : '',
      req.tweakPrompt ? `PARENT TWEAK REQUEST: "${req.tweakPrompt}"` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const llmPrompt = [
      'You are Compass refining an existing XploreOS WorksheetBlueprint JSON.',
      'Return ONLY a single valid JSON object matching WorksheetBlueprintSchema. No markdown fences, no commentary.',
      tweakLine,
      'CURRENT BLUEPRINT JSON:',
      JSON.stringify(baseBlueprint),
      'Ensure every item has mathematically/textually accurate answerKeys and 3 Socratic hints that NEVER spoil the answer.',
    ].join('\n');

    try {
      const raw = await params.grokbotRunner(llmPrompt);
      if (raw) {
        const parsed = tryParseBlueprintJson(raw, {
          sourceWorksheet: {
            title: baseBlueprint.title,
            subject: baseBlueprint.subject,
            gradeBand: baseBlueprint.gradeBand,
            skillTag: baseBlueprint.skillTag,
          },
          canonicalMode:
            req.quickChip === 'easier'
              ? 'easier'
              : req.quickChip === 'harder'
                ? 'harder'
                : 'same_challenge',
        });
        if (parsed.blueprint) {
          const noSub = /\b(no\s+subtract\w*|addition\s+only)\b/i.test(req.tweakPrompt ?? '');
          if (noSub && blueprintContainsSubtraction(parsed.blueprint)) {
            warnings.push('Live AI refinement left a subtraction item; applied local constraint mutation.');
          } else {
            return {
              blueprint: renumberAndDedupeBlueprint(parsed.blueprint),
              engine: 'grokbot',
              warnings,
            };
          }
        }
      }
    } catch (err) {
      warnings.push(
        `Live AI refinement unavailable (${err instanceof Error ? err.message : 'error'}); applied deterministic local refinement.`
      );
    }
  } else if (params.aiPaused) {
    warnings.push('AI is paused — applied deterministic local blueprint refinement.');
  }

  const refined = applyDeterministicRefinements(baseBlueprint, req, params.childName);
  return {
    blueprint: refined,
    engine: 'blueprint',
    warnings,
  };
}
