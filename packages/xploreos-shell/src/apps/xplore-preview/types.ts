import type {
  AgeTheme,
  CanvasMcpCommand,
  DeskFileEntry,
  DictationState,
  VisualTheme,
  WorksheetDocument,
  WorksheetFieldSpec,
} from '@xploreos/shared';

export const APP_SLUG = 'xplore-preview';

export interface XplorePreviewTarget {
  worksheetId?: string;
  deskPath?: string;
  fileEntry?: DeskFileEntry;
  title?: string;
  nonce: number;
}

export interface PreviewMenuCommand {
  action:
    | 'save'
    | 'print'
    | 'turn-in'
    | 'close'
    | 'undo'
    | 'zoom-in'
    | 'zoom-out'
    | 'zoom-fit'
    | 'zoom-100'
    | 'toggle-thumbnails'
    | 'mode-fill'
    | 'mode-pencil'
    | 'mode-hand'
    | 'clear-scratch'
    | 'read-aloud'
    | 'nudge';
  nonce: number;
}

export interface PreviewDictationEvent {
  text: string;
  transcriptId?: string;
  nonce: number;
}

export interface ActiveWorksheetInfo {
  id: string | null;
  title: string | null;
  filled: number;
  total: number;
}

export interface XplorePreviewProps {
  theme: AgeTheme;
  visualTheme: VisualTheme;
  aiDisplayName?: string;
  target: XplorePreviewTarget | null;
  focused: boolean;
  refreshNonce?: number;
  menuCommand?: PreviewMenuCommand | null;
  dictation?: DictationState;
  dictationEvent?: PreviewDictationEvent | null;
  mcpCommand?: CanvasMcpCommand | null;
  mcpLive?: boolean;
  onTitleChange?: (title: string) => void;
  onActiveWorksheetChange?: (info: ActiveWorksheetInfo) => void;
  onOpenFinder?: (folder?: 'School' | 'My Stories') => void;
  onOpenEducationCenter?: (opts?: { focusPractice?: boolean; refresh?: boolean }) => void;
  onWorksheetUpdated?: () => void;
  onCoinsUpdated?: (newBalance: number, delta: number, note?: string) => void;
  onClose?: () => void;
  onNotify: (msg: string) => void;
}

export type InteractionMode = 'fill' | 'pencil' | 'hand';
export type ZoomSetting = 'fit' | number;
export type PulseTone = 'amber' | 'cyan' | 'emerald';

export interface ScaffoldCardData {
  kind: 'ten_frame' | 'number_line' | 'tip';
  title: string;
  caption: string;
  firstCount?: number;
  secondCount?: number;
  start?: number;
  hops?: Array<{ delta: number; label: string }>;
}

export type UndoEntry =
  | { kind: 'field'; fieldId: string; prevValue: string }
  | { kind: 'scratch'; page: number; prevDataUrl: string | null };

// ============================================================
// Spoken Number Parser & Help Question Detector (Voice-to-Field)
// ============================================================

const SMALL_NUMBERS: Record<string, number> = {
  zero: 0,
  oh: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS_NUMBERS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const STANDALONE_HOMOPHONES: Record<string, number> = {
  to: 2,
  too: 2,
  for: 4,
  ate: 8,
  won: 1,
};

export function isHelpQuestion(raw: string): boolean {
  const clean = raw.trim().toLowerCase();
  if (!clean) return false;
  if (clean.endsWith('?')) return true;
  if (
    /^(help|how|what|why|can you|could you|will you|i don'?t know|i'?m stuck|stuck|hint|nudge|explain|show me|tell me|check)\b/.test(
      clean
    )
  ) {
    return true;
  }
  return /\b(nudge|hint|help me|stuck on)\b/.test(clean);
}

export function parseSpokenNumber(raw: string): string | null {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^(the\s+)?(answer\s+is|it'?s|it\s+is|equals|box\s+\d+\s+is|number)\s+/i, '')
    .replace(/[.,!?]+$/g, '')
    .trim();

  if (!cleaned) return null;

  const directDigits = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (directDigits && cleaned.replace(/-?\d+(?:\.\d+)?/g, '').trim().length <= 10) {
    return directDigits[0];
  }

  const tokens = cleaned
    .replace(/-/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t && t !== 'and' && t !== 'um' && t !== 'uh');

  if (tokens.length === 0) return null;

  let negative = false;
  let idx = 0;
  if (tokens[0] === 'minus' || tokens[0] === 'negative') {
    negative = true;
    idx = 1;
  }

  const rest = tokens.slice(idx);
  if (rest.length === 0) return null;

  if (rest.length === 1 && rest[0] in STANDALONE_HOMOPHONES) {
    return String(negative ? -STANDALONE_HOMOPHONES[rest[0]] : STANDALONE_HOMOPHONES[rest[0]]);
  }

  if (
    rest.length >= 2 &&
    rest.length <= 4 &&
    rest.every((t) => (t in SMALL_NUMBERS && SMALL_NUMBERS[t] <= 9) || /^\d$/.test(t))
  ) {
    const joined = rest.map((t) => (/^\d$/.test(t) ? t : String(SMALL_NUMBERS[t]))).join('');
    return negative ? `-${joined}` : joined;
  }

  let total = 0;
  let current = 0;
  let matchedAny = false;

  for (let i = 0; i < rest.length; i++) {
    const tok = rest[i];
    if (/^\d+$/.test(tok)) {
      current += Number(tok);
      matchedAny = true;
    } else if (tok === 'a' && (rest[i + 1] === 'hundred' || rest[i + 1] === 'thousand')) {
      current = 1;
      matchedAny = true;
    } else if (tok in SMALL_NUMBERS) {
      current += SMALL_NUMBERS[tok];
      matchedAny = true;
    } else if (tok in TENS_NUMBERS) {
      current += TENS_NUMBERS[tok];
      matchedAny = true;
    } else if (tok === 'hundred') {
      current = (current === 0 ? 1 : current) * 100;
      matchedAny = true;
    } else if (tok === 'thousand') {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      matchedAny = true;
    } else {
      if (!matchedAny && !rest.slice(i + 1).some((w) => w in SMALL_NUMBERS || w in TENS_NUMBERS || w === 'hundred')) {
        return null;
      }
    }
  }

  if (!matchedAny) return null;
  const value = total + current;
  return String(negative ? -value : value);
}

export function buildScaffoldFromPrompt(promptSummary: string, rawArgs?: Record<string, unknown>): ScaffoldCardData {
  const scaffoldType = String(rawArgs?.scaffoldType ?? rawArgs?.kind ?? '').toLowerCase();
  const addMatch = promptSummary.match(/(\d+)\s*\+\s*(\d+)/);

  if (scaffoldType === 'number_line' || (addMatch && Number(addMatch[1]) >= 15)) {
    const a = Number(rawArgs?.start ?? addMatch?.[1] ?? 45);
    const b = Number(rawArgs?.addend ?? addMatch?.[2] ?? 38);
    const tens = Math.floor(b / 10) * 10;
    const ones = b % 10;
    const hops: Array<{ delta: number; label: string }> = [];
    if (tens > 0) hops.push({ delta: tens, label: `+${tens}` });
    if (ones > 0) hops.push({ delta: ones, label: `+${ones}` });
    return {
      kind: 'number_line',
      title: 'Number Line Bridge',
      caption:
        typeof rawArgs?.caption === 'string' && rawArgs.caption.trim()
          ? rawArgs.caption.trim()
          : `Start at ${a}. Try jumping the tens first, then hop the ones!`,
      start: a,
      hops: hops.length > 0 ? hops : [{ delta: b, label: `+${b}` }],
    };
  }

  if (scaffoldType === 'ten_frame' || (addMatch && Number(addMatch[1]) <= 10 && Number(addMatch[2]) <= 10)) {
    const a = Math.max(0, Math.min(10, Number(rawArgs?.firstCount ?? addMatch?.[1] ?? 8)));
    const b = Math.max(0, Math.min(10, Number(rawArgs?.secondCount ?? addMatch?.[2] ?? 7)));
    const toTen = Math.max(0, 10 - a);
    return {
      kind: 'ten_frame',
      title: 'Ten-Frame Bridge Helper',
      caption:
        typeof rawArgs?.caption === 'string' && rawArgs.caption.trim()
          ? rawArgs.caption.trim()
          : `Start with ${a} dots. How many dots fill the first ten-frame (${toTen}), and how many are left for the second frame?`,
      firstCount: a,
      secondCount: b,
    };
  }

  return {
    kind: 'tip',
    title: 'Compass Step Helper',
    caption:
      typeof rawArgs?.caption === 'string' && rawArgs.caption.trim()
        ? rawArgs.caption.trim()
        : promptSummary
          ? `Break "${promptSummary}" into one tiny step at a time. You can sketch in the margin with Scratch Pencil!`
          : 'Try breaking the problem into tens and ones, or sketch dots in the margin with Scratch Pencil.',
  };
}

export function buildLocalPreviewHint(
  field: WorksheetFieldSpec | null,
  attempt: number
): { command: CanvasMcpCommand; spokenHint: string } {
  const num = field?.index ?? 1;
  const prompt = field?.promptSummary?.trim() || '';
  const addMatch = prompt.match(/(\d+)\s*\+\s*(\d+)/);

  let hint: string;
  if (addMatch) {
    const a = Number(addMatch[1]);
    const b = Number(addMatch[2]);
    if (a < 10 && a + b > 10) {
      hint =
        attempt >= 2
          ? `Look at box ${num}: ${a} needs ${10 - a} more to make 10. What is left from ${b} to add to 10?`
          : `Look at box ${num}: how many more does ${a} need to make 10 first?`;
    } else if (a >= 10 && b >= 10) {
      hint =
        attempt >= 2
          ? `Look at box ${num}: add the ones column first (${a % 10} + ${b % 10}). Do you need a 1 in the carry box?`
          : `Look at box ${num}: start in the ones place — what do the bottom and top ones digits add up to?`;
    } else {
      hint = `Look at box ${num}: start at ${Math.max(a, b)} and count on ${Math.min(a, b)} more!`;
    }
  } else if (field?.kind === 'carry_box') {
    hint = `Look at carry box ${num}: when the ones column makes 10 or more, put the extra ten right here!`;
  } else if (field?.kind === 'choice_bubble') {
    hint = `Read the word problem slowly and check which choice matches your equation.`;
  } else if (prompt) {
    hint = `Look at box ${num} (${prompt}): what is the very first small step you notice?`;
  } else {
    hint = `Look at box ${num}: say the problem out loud and try breaking it into one small step.`;
  }

  const toolName = attempt >= 2 && addMatch ? 'pdf.show_scaffold' : 'pdf.pulse_field';
  const displayTag =
    toolName === 'pdf.pulse_field' ? `[mcp: pdf.pulse_field #${num}]` : `[mcp: pdf.show_scaffold #${num}]`;

  return {
    spokenHint: hint,
    command: {
      commandId: `local-preview-${Date.now().toString(36)}`,
      appSlug: APP_SLUG,
      toolName,
      args: {
        fieldId: field?.id,
        fieldIndex: num,
        color: 'amber',
        scaffoldType: addMatch && Number(addMatch[1]) >= 15 ? 'number_line' : 'ten_frame',
      },
      spokenHint: hint,
      displayTag,
      createdAt: new Date().toISOString(),
    },
  };
}

export type PreviewDocumentLoadResult = {
  worksheet: WorksheetDocument | null;
  pdfBytes: Uint8Array | null;
  filename: string;
  availableWorksheets?: WorksheetDocument[];
};
