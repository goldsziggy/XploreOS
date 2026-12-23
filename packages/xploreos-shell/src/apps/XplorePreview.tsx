import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type {
  AgeTheme,
  CanvasMcpCommand,
  DeskFileEntry,
  DictationState,
  VisualTheme,
  WorksheetDocument,
  WorksheetFieldSpec,
} from '@xploreos/shared';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eraser,
  FileText,
  FolderOpen,
  Hand,
  Mic,
  PanelLeft,
  Pencil,
  Printer,
  Save,
  Sparkles,
  TextCursorInput,
  Trash2,
  Undo2,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CompassCoPilotBar } from '../components/CompassCoPilotBar';
import {
  AGENT_HTTP,
  agentFetch,
  fetchKidPrinterStatus,
  printKidWorksheet,
  speakText,
  startDictation,
  stopAllSpeech,
  stopDictation,
  submitWorksheet,
  type WorksheetPracticeResult,
} from '../utils/api';
import { askKidMcpCoPilot, postKidCanvasState } from '../utils/curriculum-api';
import { uiSfx } from '../utils/sound-fx';
import '../styles/xplore-preview.css';

// CRITICAL AIR-GAP RULE: strictly local loopback worker, ZERO CDN URLs!
pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';

const APP_SLUG = 'xplore-preview';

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
  onActiveWorksheetChange?: (info: {
    id: string | null;
    title: string | null;
    filled: number;
    total: number;
  }) => void;
  onOpenFinder?: (folder?: 'School' | 'My Stories') => void;
  onOpenEducationCenter?: (opts?: { focusPractice?: boolean; refresh?: boolean }) => void;
  onWorksheetUpdated?: () => void;
  onCoinsUpdated?: (newBalance: number, delta: number, note?: string) => void;
  onClose?: () => void;
  onNotify: (msg: string) => void;
}

type InteractionMode = 'fill' | 'pencil' | 'hand';
type ZoomSetting = 'fit' | number;
type PulseTone = 'amber' | 'cyan' | 'emerald';

interface ScaffoldCardData {
  kind: 'ten_frame' | 'number_line' | 'tip';
  title: string;
  caption: string;
  firstCount?: number;
  secondCount?: number;
  start?: number;
  hops?: Array<{ delta: number; label: string }>;
}

type UndoEntry =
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

/**
 * Detects whether a child's dictated phrase is asking Compass for help
 * rather than dictating an answer into a worksheet box.
 */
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

/**
 * Robust spoken-number-word parser for Moonshine STT voice-to-box entry.
 * Examples:
 * - "thirteen" -> "13"
 * - "eighty three" / "eighty-three" -> "83"
 * - "one hundred twenty five" / "one hundred and twenty-five" -> "125"
 * - "seven" -> "7"
 * - "the answer is 42" -> "42"
 */
export function parseSpokenNumber(raw: string): string | null {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^(the\s+)?(answer\s+is|it'?s|it\s+is|equals|box\s+\d+\s+is|number)\s+/i, '')
    .replace(/[.,!?]+$/g, '')
    .trim();

  if (!cleaned) return null;

  // Direct numeric match (e.g. "13", "-5", "42.5", "answer is 83")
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

  // Single-word homophone check ("too" -> 2, "for" -> 4, "ate" -> 8)
  if (rest.length === 1 && rest[0] in STANDALONE_HOMOPHONES) {
    return String(negative ? -STANDALONE_HOMOPHONES[rest[0]] : STANDALONE_HOMOPHONES[rest[0]]);
  }

  // Digit-by-digit sequence like "one three" -> "13" or "eight three" -> "83"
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
      // Ignore harmless filler words only if we already matched or have more numeric words ahead
      if (!matchedAny && !rest.slice(i + 1).some((w) => w in SMALL_NUMBERS || w in TENS_NUMBERS || w === 'hundred')) {
        return null;
      }
    }
  }

  if (!matchedAny) return null;
  const value = total + current;
  return String(negative ? -value : value);
}

// ============================================================
// Helper: Extract AcroForm widgets from an arbitrary PDF
// ============================================================

async function extractPdfAcroFormFields(pdfDoc: PDFDocumentProxy): Promise<WorksheetFieldSpec[]> {
  const extracted: WorksheetFieldSpec[] = [];
  let globalIdx = 1;

  for (let p = 0; p < pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p + 1);
    const vp = page.getViewport({ scale: 1 });
    const annotations = (await page.getAnnotations()) as Array<Record<string, unknown>>;

    // Group radio/choice buttons by fieldName
    const radioGroups = new Map<
      string,
      Array<{ value: string; label: string; rectPct: { x: number; y: number; w: number; h: number } }>
    >();
    const pageFields: WorksheetFieldSpec[] = [];

    for (const annot of annotations) {
      if (annot.subtype !== 'Widget') continue;
      const rect = annot.rect as number[] | undefined;
      if (!Array.isArray(rect) || rect.length < 4) continue;

      const [vx1, vy1] = vp.convertToViewportPoint(rect[0], rect[1]) as [number, number];
      const [vx2, vy2] = vp.convertToViewportPoint(rect[2], rect[3]) as [number, number];
      const x = Math.max(0, Math.min(1, Math.min(vx1, vx2) / vp.width));
      const y = Math.max(0, Math.min(1, Math.min(vy1, vy2) / vp.height));
      const w = Math.max(0.015, Math.min(1 - x, Math.abs(vx2 - vx1) / vp.width));
      const h = Math.max(0.015, Math.min(1 - y, Math.abs(vy2 - vy1) / vp.height));

      const fieldType = String(annot.fieldType ?? 'Tx');
      const fieldName = String(annot.fieldName ?? annot.id ?? `field_${p}_${globalIdx}`);
      const altText = String(annot.alternativeText ?? fieldName);

      if (fieldType === 'Btn') {
        const isRadio = Boolean(annot.radioButton);
        if (isRadio) {
          const val = String(annot.buttonValue ?? `opt_${(radioGroups.get(fieldName)?.length ?? 0) + 1}`);
          const list = radioGroups.get(fieldName) ?? [];
          list.push({ value: val, label: altText || val, rectPct: { x, y, w, h } });
          radioGroups.set(fieldName, list);
          continue;
        }
        pageFields.push({
          id: fieldName,
          index: globalIdx++,
          page: p,
          kind: 'choice_bubble',
          rectPct: { x, y, w, h },
          promptSummary: altText,
          choiceOptions: [{ value: 'checked', label: altText, rectPct: { x, y, w, h } }],
          tabOrder: 0,
        });
        continue;
      }

      const isMulti = Boolean(annot.multiLine);
      const kind: WorksheetFieldSpec['kind'] = isMulti
        ? 'multiline_notes'
        : w < 0.048 && h < 0.048
          ? 'carry_box'
          : w < 0.14
            ? 'number_box'
            : 'text_line';

      pageFields.push({
        id: fieldName,
        index: globalIdx++,
        page: p,
        kind,
        rectPct: { x, y, w, h },
        promptSummary: altText,
        maxLength: typeof annot.maxLen === 'number' && annot.maxLen > 0 ? annot.maxLen : undefined,
        tabOrder: 0,
      });
    }

    radioGroups.forEach((options, groupName) => {
      const xs = options.map((o) => o.rectPct.x);
      const ys = options.map((o) => o.rectPct.y);
      const x2s = options.map((o) => o.rectPct.x + o.rectPct.w);
      const y2s = options.map((o) => o.rectPct.y + o.rectPct.h);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      pageFields.push({
        id: groupName,
        index: globalIdx++,
        page: p,
        kind: 'choice_bubble',
        rectPct: {
          x: minX,
          y: minY,
          w: Math.max(0.04, Math.max(...x2s) - minX),
          h: Math.max(0.03, Math.max(...y2s) - minY),
        },
        promptSummary: groupName,
        choiceOptions: options,
        tabOrder: 0,
      });
    });

    // Sort top-to-bottom (row bands of 3% height), then left-to-right
    pageFields.sort((a, b) => {
      const rowDiff = Math.round(a.rectPct.y / 0.03) - Math.round(b.rectPct.y / 0.03);
      if (rowDiff !== 0) return rowDiff;
      return a.rectPct.x - b.rectPct.x;
    });

    extracted.push(...pageFields);
  }

  return extracted.map((f, idx) => ({ ...f, index: idx + 1, tabOrder: idx }));
}

function buildScaffoldFromPrompt(promptSummary: string, rawArgs?: Record<string, unknown>): ScaffoldCardData {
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

function buildLocalPreviewHint(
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

// ============================================================
// Thumbnail Item Subcomponent
// ============================================================

const PageThumbnail: React.FC<{
  pdfDoc: PDFDocumentProxy;
  pageIndex: number;
  active: boolean;
  filledCount: number;
  totalCount: number;
  onSelect: () => void;
}> = React.memo(({ pdfDoc, pageIndex, active, filledCount, totalCount, onSelect }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let task: RenderTask | null = null;
    void (async () => {
      try {
        const page = await pdfDoc.getPage(pageIndex + 1);
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const baseVp = page.getViewport({ scale: 1 });
        const scale = 100 / Math.max(1, baseVp.width);
        const vp = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(vp.width * dpr);
        canvas.height = Math.floor(vp.height * dpr);
        canvas.style.width = `${Math.round(vp.width)}px`;
        canvas.style.height = `${Math.round(vp.height)}px`;
        task = page.render({
          canvas,
          viewport: vp,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          background: '#FAF7F0',
        });
        await task.promise;
      } catch {
        // Ignore cancelled thumbnail renders
      }
    })();
    return () => {
      cancelled = true;
      try {
        task?.cancel();
      } catch {
        // ignore
      }
    };
  }, [pdfDoc, pageIndex]);

  const allDone = totalCount > 0 && filledCount >= totalCount;

  return (
    <button
      type="button"
      data-testid={`preview-thumb-page-${pageIndex + 1}`}
      className={`xpv-thumb-item ${active ? 'is-active' : ''}`}
      onClick={() => {
        uiSfx.clickThunk();
        onSelect();
      }}
    >
      <div className="xpv-thumb-frame">
        <canvas ref={canvasRef} />
      </div>
      <div className="xpv-thumb-meta">
        <span>Page {pageIndex + 1}</span>
        {totalCount > 0 && (
          <span className={`xpv-thumb-pip ${allDone ? 'is-done' : ''}`}>
            {filledCount}/{totalCount} filled
          </span>
        )}
      </div>
    </button>
  );
});
PageThumbnail.displayName = 'PageThumbnail';

// ============================================================
// Main Component: XplorePreview
// ============================================================

export const XplorePreview: React.FC<XplorePreviewProps> = React.memo(
  ({
    theme,
    visualTheme,
    aiDisplayName = 'Compass',
    target,
    focused,
    refreshNonce = 0,
    menuCommand = null,
    dictation,
    dictationEvent = null,
    mcpCommand = null,
    mcpLive = false,
    onTitleChange,
    onActiveWorksheetChange,
    onOpenFinder,
    onOpenEducationCenter,
    onWorksheetUpdated,
    onCoinsUpdated,
    onClose,
    onNotify,
  }) => {
    const [worksheet, setWorksheet] = useState<WorksheetDocument | null>(null);
    const [availableWorksheets, setAvailableWorksheets] = useState<WorksheetDocument[]>([]);
    const [docFilename, setDocFilename] = useState<string>('');
    const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
    const [loading, setLoading] = useState<boolean>(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    const [currentPage, setCurrentPage] = useState<number>(0);
    const [pageCount, setPageCount] = useState<number>(1);
    const [showThumbnails, setShowThumbnails] = useState<boolean>(true);
    const [zoomSetting, setZoomSetting] = useState<ZoomSetting>('fit');
    const [stageWidth, setStageWidth] = useState<number>(680);
    const [pageDims, setPageDims] = useState<{ width: number; height: number }>({ width: 612, height: 792 });

    const [mode, setMode] = useState<InteractionMode>('fill');
    const [scratchTool, setScratchTool] = useState<'pencil' | 'eraser'>('pencil');
    const [isPanning, setIsPanning] = useState<boolean>(false);

    // Form fields (either from worksheet.fields or extracted AcroForm widgets)
    const [extractedFields, setExtractedFields] = useState<WorksheetFieldSpec[]>([]);
    const [values, setValues] = useState<Record<string, string>>({});
    const [scratchByPage, setScratchByPage] = useState<Record<string, string>>({});
    const [focusedFieldId, setFocusedFieldId] = useState<string | null>(null);
    const [pulsingField, setPulsingField] = useState<{ fieldId: string; tone: PulseTone; nonce: number } | null>(null);
    const [scaffoldCard, setScaffoldCard] = useState<ScaffoldCardData | null>(null);

    const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
    const [saving, setSaving] = useState<boolean>(false);
    const [printing, setPrinting] = useState<boolean>(false);
    const [submitting, setSubmitting] = useState<boolean>(false);
    const [submittedBadge, setSubmittedBadge] = useState<boolean>(false);
    const [practiceScorecard, setPracticeScorecard] = useState<WorksheetPracticeResult | null>(null);
    const [toastMsg, setToastMsg] = useState<string | null>(null);

    // Compass Co-Pilot & Voice state
    const [lastCommand, setLastCommand] = useState<CanvasMcpCommand | null>(null);
    const [hintText, setHintText] = useState<string>('');
    const [copilotBusy, setCopilotBusy] = useState<boolean>(false);
    const [localTalking, setLocalTalking] = useState<boolean>(false);
    const [readingAloud, setReadingAloud] = useState<boolean>(false);

    // Refs
    const stageRef = useRef<HTMLDivElement | null>(null);
    const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const loadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null);
    const renderTaskRef = useRef<RenderTask | null>(null);
    const fieldElRefs = useRef<Map<string, HTMLElement>>(new Map());
    const autosaveTimerRef = useRef<number | null>(null);
    const progressTimerRef = useRef<number | null>(null);
    const toastTimerRef = useRef<number | null>(null);
    const openedAtRef = useRef<number>(Date.now());
    const dirtyRef = useRef<boolean>(false);
    const valuesRef = useRef<Record<string, string>>(values);
    valuesRef.current = values;
    const scratchRef = useRef<Record<string, string>>(scratchByPage);
    scratchRef.current = scratchByPage;
    const worksheetRef = useRef<WorksheetDocument | null>(worksheet);
    worksheetRef.current = worksheet;
    const focusedFieldIdRef = useRef<string | null>(focusedFieldId);
    focusedFieldIdRef.current = focusedFieldId;
    const appliedCommandIdsRef = useRef<Set<string>>(new Set());
    const lastMenuNonceRef = useRef<number>(0);
    const lastDictationNonceRef = useRef<number>(0);
    const drawStateRef = useRef<{
      active: boolean;
      pointerId: number;
      prevSnapshot: string | null;
      lastX: number;
      lastY: number;
    } | null>(null);
    const panStateRef = useRef<{
      pointerId: number;
      startX: number;
      startY: number;
      scrollLeft: number;
      scrollTop: number;
    } | null>(null);

    const allFields: WorksheetFieldSpec[] = useMemo(() => {
      const list = worksheet?.fields && worksheet.fields.length > 0 ? worksheet.fields : extractedFields;
      return [...list].sort((a, b) => a.page - b.page || a.tabOrder - b.tabOrder || a.index - b.index);
    }, [worksheet?.fields, extractedFields]);
    const allFieldsRef = useRef<WorksheetFieldSpec[]>(allFields);
    allFieldsRef.current = allFields;

    const pageFields = useMemo(
      () => allFields.filter((f) => f.page === currentPage),
      [allFields, currentPage]
    );

    const focusedField = useMemo(
      () => allFields.find((f) => f.id === focusedFieldId) ?? null,
      [allFields, focusedFieldId]
    );

    const filledCount = useMemo(
      () => allFields.filter((f) => (values[f.id] ?? '').trim().length > 0).length,
      [allFields, values]
    );

    const wordBank = useMemo(
      () => (worksheet?.wordBank ?? []).map((w) => w.trim()).filter(Boolean),
      [worksheet?.wordBank]
    );

    const usedWordCounts = useMemo(() => {
      const counts = new Map<string, number>();
      for (const field of allFields) {
        const val = (values[field.id] ?? '').trim().toLowerCase();
        if (!val) continue;
        counts.set(val, (counts.get(val) ?? 0) + 1);
      }
      return counts;
    }, [allFields, values]);

    const isListening = localTalking || (focused && dictation?.status === 'listening');

    const showLocalToast = useCallback((msg: string, ms = 2400) => {
      setToastMsg(msg);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToastMsg(null), ms);
    }, []);

    // Cleanup timers & speech on unmount
    useEffect(() => {
      return () => {
        stopAllSpeech();
        if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
        if (progressTimerRef.current !== null) window.clearTimeout(progressTimerRef.current);
        if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
        try {
          renderTaskRef.current?.cancel();
        } catch {
          // ignore
        }
        if (loadingTaskRef.current) {
          void loadingTaskRef.current.destroy();
          loadingTaskRef.current = null;
        }
      };
    }, []);

    // Cancel any queued progress telemetry when switching worksheets
    useEffect(() => {
      return () => {
        if (progressTimerRef.current !== null) {
          window.clearTimeout(progressTimerRef.current);
          progressTimerRef.current = null;
        }
      };
    }, [worksheet?.id]);

    // Stop local talk flag when shell dictation settles
    useEffect(() => {
      if (localTalking && dictation && (dictation.status === 'idle' || dictation.status === 'injected' || dictation.status === 'error')) {
        setLocalTalking(false);
      }
    }, [dictation, localTalking]);

    // Update MacWindow title (Mock 38: append `(Kid Practice)` when origin === 'kid_practice')
    useEffect(() => {
      const base =
        docFilename ||
        (worksheet?.deskRelativePath ? worksheet.deskRelativePath.split('/').pop() : '') ||
        worksheet?.title ||
        '';
      const suffix =
        worksheet?.origin === 'kid_practice'
          ? ' (Kid Practice)'
          : worksheet?.origin === 'subject_shelf'
            ? ' (Practice Shelf)'
            : '';
      onTitleChange?.(base ? `${base} — XplorePreview${suffix}` : `XplorePreview${suffix}`);
    }, [docFilename, worksheet?.deskRelativePath, worksheet?.origin, worksheet?.title, onTitleChange]);

    // Report active worksheet metadata & filled progress for live heartbeat & unified print
    useEffect(() => {
      onActiveWorksheetChange?.({
        id: worksheet?.id ?? null,
        title: worksheet?.title ?? (docFilename || null),
        filled: filledCount,
        total: allFields.length,
      });
    }, [worksheet?.id, worksheet?.title, docFilename, filledCount, allFields.length, onActiveWorksheetChange]);

    useEffect(() => {
      return () => {
        onActiveWorksheetChange?.({ id: null, title: null, filled: 0, total: 0 });
      };
    }, [onActiveWorksheetChange]);

    // Measure stage width for Fit zoom
    useEffect(() => {
      const el = stageRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.floor(entry.contentRect.width);
          if (w > 120) setStageWidth(w);
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    // Register with optional shell window.XploreOS?.mcp?.registerApp bridge if present
    useEffect(() => {
      const win = window as unknown as {
        XploreOS?: {
          mcp?: {
            registerApp?: (cfg: {
              appSlug: string;
              getState: () => Record<string, unknown>;
            }) => (() => void) | void;
          };
        };
      };
      const unregister = win.XploreOS?.mcp?.registerApp?.({
        appSlug: APP_SLUG,
        getState: () => ({
          worksheetId: worksheetRef.current?.id ?? null,
          focusedFieldId,
          filledCount,
          totalCount: allFields.length,
        }),
      });
      return () => {
        if (typeof unregister === 'function') unregister();
      };
    }, [allFields.length, filledCount, focusedFieldId]);

    // ---------------- Document Loader ----------------
    const loadPdfBytes = useCallback(async (bytes: Uint8Array, linkedWorksheet: WorksheetDocument | null, filename: string) => {
      if (progressTimerRef.current !== null) {
        window.clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }
      if (loadingTaskRef.current) {
        void loadingTaskRef.current.destroy();
        loadingTaskRef.current = null;
      }
      setPdfDoc(null);
      const loadingTask = pdfjsLib.getDocument({
        data: bytes,
      });
      loadingTaskRef.current = loadingTask;
      const loadedDoc = await loadingTask.promise;
      setPdfDoc(loadedDoc);
      setPageCount(loadedDoc.numPages);
      setCurrentPage(0);
      setDocFilename(filename);
      setWorksheet(linkedWorksheet);
      setValues(linkedWorksheet?.savedValues ? { ...linkedWorksheet.savedValues } : {});
      setScratchByPage(linkedWorksheet?.scratchworkDataUrls ? { ...linkedWorksheet.scratchworkDataUrls } : {});
      setSubmittedBadge(linkedWorksheet?.status === 'submitted' || linkedWorksheet?.status === 'approved');
      setPracticeScorecard(null);
      setUndoStack([]);
      setPulsingField(null);
      setScaffoldCard(null);
      setFocusedFieldId(null);
      openedAtRef.current = Date.now();
      dirtyRef.current = false;

      if (!linkedWorksheet || linkedWorksheet.fields.length === 0) {
        const acro = await extractPdfAcroFormFields(loadedDoc);
        setExtractedFields(acro);
      } else {
        setExtractedFields([]);
      }
    }, []);

    const loadTargetDocument = useCallback(
      async (req: XplorePreviewTarget | null) => {
        setLoading(true);
        setLoadError(null);
        try {
          let resolvedWorksheet: WorksheetDocument | null = null;
          let pdfBytes: Uint8Array | null = null;
          let filename = req?.title || '';

          if (req?.worksheetId) {
            const wsRes = await agentFetch(`${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(req.worksheetId)}`);
            if (wsRes.ok) {
              const json = (await wsRes.json()) as { worksheet?: WorksheetDocument };
              resolvedWorksheet = json.worksheet ?? null;
            }
            if (resolvedWorksheet) {
              filename = resolvedWorksheet.deskRelativePath.split('/').pop() || `${resolvedWorksheet.title}.pdf`;
              const pdfRes = await agentFetch(
                `${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(resolvedWorksheet.id)}/pdf`
              );
              if (pdfRes.ok) {
                pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
              }
            }
          } else if (req?.fileEntry || req?.deskPath) {
            const entry = req.fileEntry;
            const relPath =
              req.deskPath ||
              (entry ? `${entry.folder}/${entry.subpath ? `${entry.subpath}/` : ''}${entry.name}` : '');
            filename = entry?.name || relPath.split('/').pop() || 'Document.pdf';

            if (relPath) {
              try {
                const lookupRes = await agentFetch(
                  `${AGENT_HTTP}/api/kid/worksheets/by-path?path=${encodeURIComponent(relPath)}`
                );
                if (lookupRes.ok) {
                  const json = (await lookupRes.json()) as { worksheet?: WorksheetDocument | null };
                  resolvedWorksheet = json.worksheet ?? null;
                }
              } catch {
                // Arbitrary PDF without worksheet metadata
              }
            }

            if (resolvedWorksheet) {
              const pdfRes = await agentFetch(
                `${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(resolvedWorksheet.id)}/pdf`
              );
              if (pdfRes.ok) {
                pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
              }
            }

            if (!pdfBytes && entry) {
              const params = new URLSearchParams({
                folder: entry.folder,
                name: entry.name,
                subpath: entry.subpath ?? '',
              });
              const binRes = await agentFetch(`${AGENT_HTTP}/api/kid/files/binary?${params.toString()}`);
              if (binRes.ok) {
                pdfBytes = new Uint8Array(await binRes.arrayBuffer());
              }
            }
          } else {
            // No explicit target -> load kid's assigned worksheets list
            const listRes = await agentFetch(`${AGENT_HTTP}/api/kid/worksheets`);
            if (listRes.ok) {
              const json = (await listRes.json()) as { worksheets?: WorksheetDocument[] };
              const list = Array.isArray(json.worksheets) ? json.worksheets : [];
              setAvailableWorksheets(list);
              const firstActive =
                list.find((w) => w.status === 'in_progress' || w.status === 'assigned') ?? list[0] ?? null;
              if (firstActive) {
                resolvedWorksheet = firstActive;
                filename = firstActive.deskRelativePath.split('/').pop() || `${firstActive.title}.pdf`;
                const pdfRes = await agentFetch(
                  `${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(firstActive.id)}/pdf`
                );
                if (pdfRes.ok) {
                  pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
                }
              } else {
                setLoading(false);
                return;
              }
            }
          }

          if (!pdfBytes) {
            setLoadError(
              filename
                ? `Could not load "${filename}" from this XploreOS device yet.`
                : 'No worksheet PDF is open yet. Pick a PDF from School or Finder!'
            );
            setLoading(false);
            return;
          }

          await loadPdfBytes(pdfBytes, resolvedWorksheet, filename);
        } catch (err) {
          setLoadError(err instanceof Error ? err.message : 'Could not open this PDF document.');
        } finally {
          setLoading(false);
        }
      },
      [loadPdfBytes]
    );

    useEffect(() => {
      void loadTargetDocument(target);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [target?.nonce, target?.worksheetId, target?.deskPath, target?.fileEntry?.name, refreshNonce]);

    // ---------------- Render Current PDF Page at HiDPI ----------------
    const [basePageSize, setBasePageSize] = useState<{ width: number; height: number }>({ width: 612, height: 792 });

    const effectiveScale = useMemo(() => {
      if (zoomSetting === 'fit') {
        const avail = Math.max(320, stageWidth - 48);
        return Math.max(0.55, Math.min(1.65, avail / Math.max(1, basePageSize.width)));
      }
      return zoomSetting;
    }, [zoomSetting, stageWidth, basePageSize.width]);

    useEffect(() => {
      if (!pdfDoc) return;
      let cancelled = false;
      void (async () => {
        try {
          const page = await pdfDoc.getPage(currentPage + 1);
          if (cancelled) return;
          const baseVp = page.getViewport({ scale: 1 });
          if (Math.abs(baseVp.width - basePageSize.width) > 1 || Math.abs(baseVp.height - basePageSize.height) > 1) {
            setBasePageSize({ width: baseVp.width, height: baseVp.height });
          }

          const vp = page.getViewport({ scale: effectiveScale });
          const cssW = Math.round(vp.width);
          const cssH = Math.round(vp.height);
          setPageDims({ width: cssW, height: cssH });

          const canvas = pdfCanvasRef.current;
          if (!canvas) return;

          if (renderTaskRef.current) {
            try {
              renderTaskRef.current.cancel();
            } catch {
              // ignore
            }
            renderTaskRef.current = null;
          }

          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = Math.floor(vp.width * dpr);
          canvas.height = Math.floor(vp.height * dpr);
          canvas.style.width = `${cssW}px`;
          canvas.style.height = `${cssH}px`;

          const task = page.render({
            canvas,
            viewport: vp,
            transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
            annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS,
            background: '#FAF7F0',
          });
          renderTaskRef.current = task;
          await task.promise;
        } catch {
          // Cancelled render task on rapid zoom/page switch
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [pdfDoc, currentPage, effectiveScale, basePageSize.width, basePageSize.height]);

    // ---------------- Restore Scratchwork Canvas on Page Change ----------------
    useEffect(() => {
      const canvas = scratchCanvasRef.current;
      if (!canvas) return;
      const targetW = Math.max(800, Math.round(basePageSize.width * 2));
      const targetH = Math.max(800, Math.round(basePageSize.height * 2));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const savedUrl = scratchRef.current[String(currentPage)];
      if (!savedUrl) return;
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = savedUrl;
    }, [currentPage, basePageSize.width, basePageSize.height, worksheet?.id]);

    // ---------------- Live Box X/Y Progress Telemetry ----------------
    const emitWorksheetProgress = useCallback(
      (overrideValues?: Record<string, string>, overrideActiveFieldId?: string | null) => {
        const ws = worksheetRef.current;
        if (!ws) return;
        const fields = allFieldsRef.current;
        const vals = overrideValues ?? valuesRef.current;
        const filledFieldCount = fields.filter((f) => (vals[f.id] ?? '').trim().length > 0).length;
        const totalFieldCount = fields.length;
        const activeId =
          overrideActiveFieldId !== undefined ? overrideActiveFieldId : focusedFieldIdRef.current;
        const activeField = activeId ? fields.find((f) => f.id === activeId) : null;
        const payload: {
          filledFieldCount: number;
          totalFieldCount: number;
          activeFieldIndex?: number;
        } = {
          filledFieldCount,
          totalFieldCount,
          ...(activeField ? { activeFieldIndex: activeField.index } : {}),
        };
        try {
          void agentFetch(`${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(ws.id)}/progress`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }).catch(() => {
            // Best-effort live telemetry: never disrupt offline or save flows
          });
        } catch {
          // Best-effort live telemetry: silently swallow synchronous errors
        }
      },
      []
    );

    const scheduleProgressEmit = useCallback(
      (overrideValues?: Record<string, string>, overrideActiveFieldId?: string | null) => {
        if (!worksheetRef.current) return;
        if (progressTimerRef.current !== null) {
          window.clearTimeout(progressTimerRef.current);
        }
        progressTimerRef.current = window.setTimeout(() => {
          progressTimerRef.current = null;
          emitWorksheetProgress(overrideValues, overrideActiveFieldId);
        }, 350);
      },
      [emitWorksheetProgress]
    );

    // ---------------- Save & Submit Persistence ----------------
    const persistSave = useCallback(
      async (opts?: { silent?: boolean }) => {
        const ws = worksheetRef.current;
        if (!ws) {
          if (!opts?.silent) {
            uiSfx.clickThunk();
            showLocalToast('Saved locally in session');
          }
          return true;
        }
        if (progressTimerRef.current !== null) {
          window.clearTimeout(progressTimerRef.current);
          progressTimerRef.current = null;
        }
        emitWorksheetProgress();
        setSaving(true);
        try {
          const res = await agentFetch(`${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(ws.id)}/save`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              savedValues: valuesRef.current,
              scratchworkDataUrls: scratchRef.current,
            }),
          });
          if (res.ok) {
            const json = (await res.json()) as { worksheet?: WorksheetDocument };
            if (json.worksheet) setWorksheet(json.worksheet);
            dirtyRef.current = false;
            if (!opts?.silent) {
              uiSfx.clickThunk();
              showLocalToast('Saved worksheet');
            }
            return true;
          }
        } catch {
          // Offline graceful message
        } finally {
          setSaving(false);
        }
        if (!opts?.silent) {
          showLocalToast('Saved on device — syncs when online');
        }
        return false;
      },
      [emitWorksheetProgress, showLocalToast]
    );

    const scheduleAutosave = useCallback(() => {
      dirtyRef.current = true;
      if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = window.setTimeout(() => {
        autosaveTimerRef.current = null;
        void persistSave({ silent: true });
      }, 1500);
    }, [persistSave]);

    const handleTurnIn = useCallback(async () => {
      const ws = worksheetRef.current;
      if (!ws || submitting) {
        if (!ws) onNotify('Open an assigned worksheet from Today, Education Center, or School to turn it in.');
        return;
      }
      const isPracticeOrigin = ws.origin === 'kid_practice' || ws.origin === 'subject_shelf';
      setSubmitting(true);
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (progressTimerRef.current !== null) {
        window.clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }
      const elapsedSeconds = Math.max(1, Math.round((Date.now() - openedAtRef.current) / 1000));
      try {
        const json = await submitWorksheet(ws.id, {
          savedValues: valuesRef.current,
          scratchworkDataUrls: scratchRef.current,
          elapsedSeconds,
        });
        if (json.ok) {
          if (json.worksheet) setWorksheet(json.worksheet);
          setSubmittedBadge(true);
          dirtyRef.current = false;

          if (ws.origin === 'kid_practice' || json.practiceResult) {
            const totalCount =
              json.practiceResult?.totalCount ?? Math.max(1, allFieldsRef.current.length);
            const filledNow = allFieldsRef.current.filter(
              (f) => (valuesRef.current[f.id] ?? '').trim().length > 0
            ).length;
            const correctCount = json.practiceResult?.correctCount ?? filledNow;
            const scorePct =
              json.practiceResult?.scorePct ??
              Math.round((correctCount / Math.max(1, totalCount)) * 100);
            const bonusCoinsGranted =
              json.practiceResult?.bonusCoinsGranted ??
              (ws.rewardCoins > 0 ? ws.rewardCoins : 0);
            const balance = json.practiceResult?.balance ?? json.balance;
            const practiceQuota = json.practiceResult?.practiceQuota ?? {
              dateKey: new Date().toISOString().slice(0, 10),
              bonusEarnedCount: bonusCoinsGranted > 0 ? 1 : 2,
              dailyBonusMaxCount: 2,
              bonusCoinsPerSheet: 5,
              remainingBonusSheets: bonusCoinsGranted > 0 ? 1 : 0,
            };

            setPracticeScorecard({
              correctCount,
              totalCount,
              scorePct,
              bonusCoinsGranted,
              balance,
              practiceQuota,
            });

            if (bonusCoinsGranted > 0) {
              uiSfx.coinMintFanfare();
              showLocalToast(`Practice complete! +${bonusCoinsGranted} Bonus Coins`, 3400);
              if (typeof balance === 'number') {
                onCoinsUpdated?.(balance, bonusCoinsGranted, `${ws.title} Practice`);
              }
            } else {
              uiSfx.windowSnap();
              showLocalToast(`Practice complete! ${correctCount}/${totalCount} Correct`, 3200);
            }
            onWorksheetUpdated?.();
            return;
          }

          if (isPracticeOrigin) {
            uiSfx.windowSnap();
            showLocalToast('Practice sheet finished! Nice work!', 3000);
            onNotify(`Finished ${ws.title}!`);
            onWorksheetUpdated?.();
            return;
          }

          uiSfx.coinMintFanfare();
          const reward = json.rewardCoins ?? ws.rewardCoins ?? 15;
          showLocalToast(`Turned in! +${reward} Coins on review`, 3400);
          onNotify(`Turned in ${ws.title} — staged for parent review (+${reward} Coins)!`);
          if (typeof json.balance === 'number') {
            onCoinsUpdated?.(json.balance, reward, ws.title);
          }
          onWorksheetUpdated?.();
          return;
        }
      } catch {
        // Offline fallback
      } finally {
        setSubmitting(false);
      }
      uiSfx.lockedRattle();
      onNotify('Could not finish right now — your answers are saved safely!');
    }, [onCoinsUpdated, onNotify, onWorksheetUpdated, showLocalToast, submitting]);

    // ---------------- Field Value Mutations & Undo ----------------
    const updateFieldValue = useCallback(
      (fieldId: string, nextVal: string, recordUndo = true) => {
        const oldVal = valuesRef.current[fieldId] ?? '';
        const nextValues = oldVal === nextVal ? valuesRef.current : { ...valuesRef.current, [fieldId]: nextVal };
        setValues((prev) => {
          const prevVal = prev[fieldId] ?? '';
          if (prevVal === nextVal) return prev;
          if (recordUndo) {
            setUndoStack((u) => [...u.slice(-39), { kind: 'field', fieldId, prevValue: prevVal }]);
          }
          return { ...prev, [fieldId]: nextVal };
        });
        if (pulsingField?.fieldId === fieldId) {
          setPulsingField(null);
        }
        scheduleAutosave();
        scheduleProgressEmit(nextValues, fieldId);
      },
      [pulsingField?.fieldId, scheduleAutosave, scheduleProgressEmit]
    );

    const handleUndo = useCallback(() => {
      uiSfx.clickThunk();
      setUndoStack((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        if (last.kind === 'field') {
          const nextValues = { ...valuesRef.current, [last.fieldId]: last.prevValue };
          setValues((curr) => ({ ...curr, [last.fieldId]: last.prevValue }));
          scheduleAutosave();
          scheduleProgressEmit(nextValues, last.fieldId);
        } else {
          setScratchByPage((curr) => {
            const next = { ...curr };
            if (last.prevDataUrl) next[String(last.page)] = last.prevDataUrl;
            else delete next[String(last.page)];
            return next;
          });
          if (last.page === currentPage && scratchCanvasRef.current) {
            const canvas = scratchCanvasRef.current;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              if (last.prevDataUrl) {
                const img = new Image();
                img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                img.src = last.prevDataUrl;
              }
            }
          }
          scheduleAutosave();
        }
        return prev.slice(0, -1);
      });
    }, [currentPage, scheduleAutosave, scheduleProgressEmit]);

    // ---------------- Scratchwork Pencil / Eraser Drawing ----------------
    const getScratchPoint = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
      const canvas = scratchCanvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
        y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
      };
    };

    const handleScratchDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (mode !== 'pencil' || e.button !== 0) return;
      const canvas = scratchCanvasRef.current;
      if (!canvas) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const pt = getScratchPoint(e);
      const prevSnapshot = scratchRef.current[String(currentPage)] ?? null;
      drawStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        prevSnapshot,
        lastX: pt.x,
        lastY: pt.y,
      };
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (scratchTool === 'eraser') {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.lineWidth = 28;
        } else {
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = '#4B5563';
          ctx.lineWidth = 3.4;
        }
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
        ctx.stroke();
        ctx.restore();
      }
    };

    const handleScratchMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const st = drawStateRef.current;
      if (!st || !st.active || st.pointerId !== e.pointerId) return;
      const canvas = scratchCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      const pt = getScratchPoint(e);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (scratchTool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.lineWidth = 28;
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = '#4B5563';
        ctx.lineWidth = 3.4;
      }
      ctx.beginPath();
      ctx.moveTo(st.lastX, st.lastY);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.restore();
      st.lastX = pt.x;
      st.lastY = pt.y;
    };

    const finishScratchStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const st = drawStateRef.current;
      if (!st || !st.active || st.pointerId !== e.pointerId) return;
      drawStateRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const canvas = scratchCanvasRef.current;
      if (!canvas) return;
      const nextUrl = canvas.toDataURL('image/png');
      setUndoStack((u) => [...u.slice(-39), { kind: 'scratch', page: currentPage, prevDataUrl: st.prevSnapshot }]);
      setScratchByPage((prev) => ({ ...prev, [String(currentPage)]: nextUrl }));
      scheduleAutosave();
    };

    const handleClearScratch = useCallback(() => {
      const canvas = scratchCanvasRef.current;
      if (!canvas) return;
      uiSfx.clickThunk();
      const prevUrl = scratchRef.current[String(currentPage)] ?? null;
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      setUndoStack((u) => [...u.slice(-39), { kind: 'scratch', page: currentPage, prevDataUrl: prevUrl }]);
      setScratchByPage((prev) => {
        const next = { ...prev };
        delete next[String(currentPage)];
        return next;
      });
      scheduleAutosave();
      showLocalToast('Cleared scratchwork on this page');
    }, [currentPage, scheduleAutosave, showLocalToast]);

    // ---------------- Hand Pan Mode ----------------
    const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (mode !== 'hand' || e.button !== 0 || !stageRef.current) return;
      setIsPanning(true);
      panStateRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: stageRef.current.scrollLeft,
        scrollTop: stageRef.current.scrollTop,
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const p = panStateRef.current;
      if (!p || p.pointerId !== e.pointerId || !stageRef.current) return;
      stageRef.current.scrollLeft = p.scrollLeft - (e.clientX - p.startX);
      stageRef.current.scrollTop = p.scrollTop - (e.clientY - p.startY);
    };

    const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!panStateRef.current || panStateRef.current.pointerId !== e.pointerId) return;
      panStateRef.current = null;
      setIsPanning(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    };

    // ---------------- Read Aloud ----------------
    const handleReadAloud = useCallback(() => {
      uiSfx.clickThunk();
      if (readingAloud) {
        stopAllSpeech();
        setReadingAloud(false);
        return;
      }
      const speech =
        focusedField?.promptSummary?.trim() ||
        (worksheet ? `${worksheet.title}. Look at problem 1 and take your time.` : docFilename || 'PDF Document');
      setReadingAloud(true);
      void speakText(speech, { onEnd: () => setReadingAloud(false) });
    }, [docFilename, focusedField?.promptSummary, readingAloud, worksheet]);

    // ---------------- Compass MCP Live Canvas State ----------------
    const canvasStateSnapshot = useMemo(
      () => ({
        worksheetId: worksheet?.id ?? null,
        title: worksheet?.title ?? docFilename,
        subject: worksheet?.subject ?? 'math',
        skillTag: worksheet?.skillTag ?? '',
        currentPage,
        pageCount,
        focusedFieldId: focusedField?.id ?? null,
        fieldIndex: focusedField?.index ?? null,
        promptSummary: focusedField?.promptSummary ?? null,
        currentValue: focusedField ? values[focusedField.id] ?? '' : null,
        filledCount,
        totalCount: allFields.length,
        emptyFieldIndices: allFields.filter((f) => !(values[f.id] ?? '').trim()).map((f) => f.index),
      }),
      [worksheet, docFilename, currentPage, pageCount, focusedField, values, filledCount, allFields]
    );

    useEffect(() => {
      if (!pdfDoc && !worksheet) return;
      const timer = window.setTimeout(() => {
        void postKidCanvasState({
          appSlug: APP_SLUG,
          appTitle: worksheet?.title || docFilename || 'XplorePreview',
          prompt: focusedField?.promptSummary || worksheet?.title || '',
          state: canvasStateSnapshot,
          updatedAt: new Date().toISOString(),
        });
      }, 500);
      return () => window.clearTimeout(timer);
    }, [canvasStateSnapshot, docFilename, focusedField?.promptSummary, pdfDoc, worksheet]);

    // ---------------- MCP Command Application (`pdf.pulse_field` / `pdf.show_scaffold`) ----------------
    const focusAndScrollField = useCallback(
      (field: WorksheetFieldSpec) => {
        if (field.page !== currentPage) {
          setCurrentPage(field.page);
        }
        window.setTimeout(() => {
          const el = fieldElRefs.current.get(field.id);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
            if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLButtonElement) {
              el.focus();
            }
          }
        }, field.page !== currentPage ? 160 : 20);
      },
      [currentPage]
    );

    const handleWordBankChipClick = useCallback(
      (word: string) => {
        const textFields = allFields.filter((f) => f.kind === 'text_line');
        const targetField =
          (focusedField && focusedField.kind === 'text_line' ? focusedField : null) ??
          pageFields.find((f) => f.kind === 'text_line' && !(valuesRef.current[f.id] ?? '').trim()) ??
          textFields.find((f) => !(valuesRef.current[f.id] ?? '').trim()) ??
          focusedField ??
          textFields[0] ??
          allFields[0] ??
          null;

        uiSfx.clickThunk();
        if (!targetField) return;

        if (mode !== 'fill') setMode('fill');
        const clipped = targetField.maxLength ? word.slice(0, targetField.maxLength) : word;
        updateFieldValue(targetField.id, clipped);

        const nextEmpty =
          textFields.find(
            (f) => f.id !== targetField.id && !(valuesRef.current[f.id] ?? '').trim()
          ) ?? null;

        if (nextEmpty) {
          setFocusedFieldId(nextEmpty.id);
          focusAndScrollField(nextEmpty);
        } else {
          setFocusedFieldId(targetField.id);
          focusAndScrollField(targetField);
        }
      },
      [allFields, focusAndScrollField, focusedField, mode, pageFields, updateFieldValue]
    );

    const applyMcpCommand = useCallback(
      (cmd: CanvasMcpCommand, speak: boolean) => {
        if (cmd.appSlug && cmd.appSlug !== APP_SLUG) return;
        if (appliedCommandIdsRef.current.has(cmd.commandId)) return;
        appliedCommandIdsRef.current.add(cmd.commandId);
        setLastCommand(cmd);
        if (cmd.spokenHint) setHintText(cmd.spokenHint);

        const args = (cmd.args ?? {}) as Record<string, unknown>;
        const targetId = typeof args.fieldId === 'string' ? args.fieldId : undefined;
        const targetIndex =
          typeof args.fieldIndex === 'number'
            ? args.fieldIndex
            : typeof args.box === 'number'
              ? args.box
              : undefined;

        const matchedField =
          (targetId ? allFields.find((f) => f.id === targetId) : null) ??
          (targetIndex ? allFields.find((f) => f.index === targetIndex) : null) ??
          focusedField ??
          allFields.find((f) => !(valuesRef.current[f.id] ?? '').trim()) ??
          allFields[0] ??
          null;

        if (cmd.toolName === 'pdf.pulse_field' && matchedField) {
          const rawColor = String(args.color ?? 'amber').toLowerCase();
          const tone: PulseTone =
            rawColor === 'cyan' ? 'cyan' : rawColor === 'emerald' || rawColor === 'green' ? 'emerald' : 'amber';
          setPulsingField({ fieldId: matchedField.id, tone, nonce: Date.now() });
          focusAndScrollField(matchedField);
          uiSfx.windowSnap();
        } else if (cmd.toolName === 'pdf.show_scaffold') {
          const prompt = matchedField?.promptSummary || worksheetRef.current?.title || '';
          setScaffoldCard(buildScaffoldFromPrompt(prompt, args));
          if (matchedField) {
            setPulsingField({ fieldId: matchedField.id, tone: 'amber', nonce: Date.now() });
          }
          uiSfx.windowSnap();
        }

        if (speak && cmd.spokenHint) {
          void speakText(cmd.spokenHint);
        }
      },
      [allFields, focusAndScrollField, focusedField]
    );

    useEffect(() => {
      if (mcpCommand) applyMcpCommand(mcpCommand, true);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mcpCommand?.commandId]);

    const handleNudge = useCallback(
      async (attemptCount = 1, customPrompt?: string) => {
        setCopilotBusy(true);
        const targetField =
          focusedField ?? allFields.find((f) => !(valuesRef.current[f.id] ?? '').trim()) ?? allFields[0] ?? null;

        try {
          if (customPrompt?.toLowerCase().includes('ten-frame') || customPrompt?.toLowerCase().includes('number line')) {
            const prompt = targetField?.promptSummary || worksheetRef.current?.title || '';
            setScaffoldCard(
              buildScaffoldFromPrompt(prompt, {
                scaffoldType: customPrompt.toLowerCase().includes('number line') ? 'number_line' : 'ten_frame',
              })
            );
          }

          const res = await askKidMcpCoPilot({
            appSlug: APP_SLUG,
            nudge: true,
            prompt: customPrompt,
            hintAttemptCount: attemptCount,
            state: canvasStateSnapshot,
          });

          if (res.ok && res.command && res.command.toolName !== 'canvas.get_state') {
            applyMcpCommand(res.command, false);
            const spoken = res.spokenHint || res.command.spokenHint || '';
            if (spoken) {
              setHintText(spoken);
              void speakText(spoken);
            }
            return;
          }

          const local = buildLocalPreviewHint(targetField, attemptCount);
          applyMcpCommand(local.command, false);
          setHintText(local.spokenHint);
          void speakText(local.spokenHint);
        } finally {
          setCopilotBusy(false);
        }
      },
      [allFields, applyMcpCommand, canvasStateSnapshot, focusedField]
    );

    // ---------------- Voice-to-Field Transcript Routing ----------------
    const handleDictatedText = useCallback(
      (rawText: string) => {
        const clean = rawText.trim();
        if (!clean) return;

        // Help question -> route directly to Compass Co-Pilot instead of overwriting a field!
        if (isHelpQuestion(clean)) {
          showLocalToast(`Asked ${aiDisplayName}: "${clean}"`);
          void handleNudge(1, clean);
          return;
        }

        const active =
          focusedField ??
          (allFields.length === 1 ? allFields[0] : null);

        if (!active) {
          void handleNudge(1, clean);
          return;
        }

        if (active.kind === 'number_box' || active.kind === 'carry_box') {
          const parsed = parseSpokenNumber(clean);
          if (parsed !== null) {
            const clipped = active.maxLength ? parsed.slice(0, active.maxLength) : parsed;
            updateFieldValue(active.id, clipped);
            uiSfx.windowSnap();
            showLocalToast(`Box #${active.index} ← ${clipped}`, 1800);
          } else {
            // Couldn't parse as a number -> ask Compass for help cleanly!
            void handleNudge(1, clean);
          }
          return;
        }

        if (active.kind === 'choice_bubble' && active.choiceOptions?.length) {
          const lower = clean.toLowerCase();
          const parsedNum = parseSpokenNumber(clean);
          const match = active.choiceOptions.find(
            (opt) =>
              opt.value.toLowerCase() === lower ||
              opt.label.toLowerCase().includes(lower) ||
              (parsedNum && (opt.value === parsedNum || opt.label.includes(parsedNum)))
          );
          if (match) {
            updateFieldValue(active.id, match.value);
            uiSfx.windowSnap();
            showLocalToast(`Selected ${match.label}`, 1800);
          } else {
            void handleNudge(1, clean);
          }
          return;
        }

        // text_line / multiline_notes: insert clean dictated text
        const prev = valuesRef.current[active.id] ?? '';
        const nextVal = prev ? `${prev.trimEnd()} ${clean}` : clean;
        const clipped = active.maxLength ? nextVal.slice(0, active.maxLength) : nextVal;
        updateFieldValue(active.id, clipped);
        uiSfx.clickThunk();
      },
      [aiDisplayName, allFields, focusedField, handleNudge, showLocalToast, updateFieldValue]
    );

    // Handle incoming Right Cmd dictation events dispatched from App.tsx
    useEffect(() => {
      if (!dictationEvent || dictationEvent.nonce === lastDictationNonceRef.current) return;
      lastDictationNonceRef.current = dictationEvent.nonce;
      handleDictatedText(dictationEvent.text);
    }, [dictationEvent, handleDictatedText]);

    const handleStartTalk = useCallback(async () => {
      if (localTalking) return;
      stopAllSpeech();
      setLocalTalking(true);
      uiSfx.dictationStart();
      const res = await startDictation();
      if (!res.ok || res.offline) {
        setLocalTalking(false);
        onNotify('Hold Right ⌘ to dictate answers or ask Compass.');
      }
    }, [localTalking, onNotify]);

    const handleStopTalk = useCallback(async () => {
      if (!localTalking) return;
      setLocalTalking(false);
      uiSfx.dictationStop();
      const res = await stopDictation();
      if (res.ok && res.text?.trim()) {
        handleDictatedText(res.text.trim());
      }
    }, [handleDictatedText, localTalking]);

    // ---------------- Zoom Helpers ----------------
    const stepZoom = useCallback(
      (delta: number) => {
        uiSfx.clickThunk();
        const cur = zoomSetting === 'fit' ? effectiveScale : zoomSetting;
        const next = Math.max(0.5, Math.min(2.0, Math.round((cur + delta) * 20) / 20));
        setZoomSetting(next);
      },
      [effectiveScale, zoomSetting]
    );

    const handlePrintWorksheet = useCallback(async () => {
      uiSfx.clickThunk();
      const ws = worksheetRef.current;
      if (ws) {
        setPrinting(true);
        try {
          if (dirtyRef.current) {
            await persistSave({ silent: true });
          }
          const status = await fetchKidPrinterStatus();
          if (status.ready) {
            const res = await printKidWorksheet(ws.id);
            if (res.ok) {
              const printerName = res.printer || status.defaultPrinter || 'printer';
              const msg = `Sent to ${printerName}!`;
              showLocalToast(msg, 3000);
              onNotify(msg);
              return;
            }
          }
        } finally {
          setPrinting(false);
        }
      }

      // Clean fallback to browser print when offline or no CUPS printer is configured
      document.querySelectorAll('.xploreos-window[data-print-focus="true"]').forEach((el) => {
        el.removeAttribute('data-print-focus');
      });
      document
        .querySelector('.xploreos-window[data-window-id="xplore-preview"]')
        ?.setAttribute('data-print-focus', 'true');
      window.print();
    }, [onNotify, persistSave, showLocalToast]);

    // ---------------- Menu Bar Command Bridge ----------------
    useEffect(() => {
      if (!menuCommand || menuCommand.nonce === lastMenuNonceRef.current) return;
      lastMenuNonceRef.current = menuCommand.nonce;
      switch (menuCommand.action) {
        case 'save':
          void persistSave();
          break;
        case 'print':
          void handlePrintWorksheet();
          break;
        case 'turn-in':
          void handleTurnIn();
          break;
        case 'close':
          onClose?.();
          break;
        case 'undo':
          handleUndo();
          break;
        case 'zoom-in':
          stepZoom(0.15);
          break;
        case 'zoom-out':
          stepZoom(-0.15);
          break;
        case 'zoom-fit':
          setZoomSetting('fit');
          break;
        case 'zoom-100':
          setZoomSetting(1);
          break;
        case 'toggle-thumbnails':
          setShowThumbnails((v) => !v);
          break;
        case 'mode-fill':
          setMode('fill');
          break;
        case 'mode-pencil':
          setMode('pencil');
          break;
        case 'mode-hand':
          setMode('hand');
          break;
        case 'clear-scratch':
          handleClearScratch();
          break;
        case 'read-aloud':
          handleReadAloud();
          break;
        case 'nudge':
          void handleNudge(1);
          break;
      }
    }, [
      handleClearScratch,
      handleNudge,
      handlePrintWorksheet,
      handleReadAloud,
      handleTurnIn,
      handleUndo,
      menuCommand,
      onClose,
      persistSave,
      stepZoom,
    ]);

    // ---------------- Global Window Keyboard Shortcuts (⌘S, ⌘Z, ⌘+/-) ----------------
    useEffect(() => {
      if (!focused) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if ((e.metaKey || e.ctrlKey) && !e.altKey) {
          const key = e.key.toLowerCase();
          if (key === 's') {
            e.preventDefault();
            void persistSave();
            return;
          }
          if (key === 'z' && !e.shiftKey) {
            const targetEl = e.target as HTMLElement | null;
            // Let our unified undo stack handle both field edits and pencil strokes cleanly
            if (!targetEl || targetEl.closest('[data-testid="xplore-preview"]')) {
              e.preventDefault();
              handleUndo();
              return;
            }
          }
          if (key === '=' || key === '+') {
            e.preventDefault();
            stepZoom(0.15);
            return;
          }
          if (key === '-') {
            e.preventDefault();
            stepZoom(-0.15);
            return;
          }
          if (key === '0') {
            e.preventDefault();
            setZoomSetting('fit');
            return;
          }
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [focused, handleUndo, persistSave, stepZoom]);

    // ---------------- Field Navigation (Tab / Shift+Tab / Enter / Arrows) ----------------
    const moveFieldFocus = useCallback(
      (currentField: WorksheetFieldSpec, dir: 'next' | 'prev' | 'up' | 'down' | 'left' | 'right') => {
        if (allFields.length === 0) return;

        if (dir === 'next' || dir === 'prev') {
          const curIdx = allFields.findIndex((f) => f.id === currentField.id);
          if (curIdx < 0) return;
          const nextIdx = (curIdx + (dir === 'next' ? 1 : -1) + allFields.length) % allFields.length;
          focusAndScrollField(allFields[nextIdx]);
          return;
        }

        // Spatial arrow navigation within current page (great for carry_box <-> number_box!)
        const cx = currentField.rectPct.x + currentField.rectPct.w / 2;
        const cy = currentField.rectPct.y + currentField.rectPct.h / 2;
        let best: WorksheetFieldSpec | null = null;
        let bestScore = Infinity;

        for (const candidate of pageFields) {
          if (candidate.id === currentField.id) continue;
          const tx = candidate.rectPct.x + candidate.rectPct.w / 2;
          const ty = candidate.rectPct.y + candidate.rectPct.h / 2;
          const dx = tx - cx;
          const dy = ty - cy;

          if (dir === 'up' && dy >= -0.01) continue;
          if (dir === 'down' && dy <= 0.01) continue;
          if (dir === 'left' && dx >= -0.01) continue;
          if (dir === 'right' && dx <= 0.01) continue;

          const primary = dir === 'up' || dir === 'down' ? Math.abs(dy) : Math.abs(dx);
          const perp = dir === 'up' || dir === 'down' ? Math.abs(dx) : Math.abs(dy);
          const score = primary + perp * 2.4;
          if (score < bestScore) {
            bestScore = score;
            best = candidate;
          }
        }

        if (best) {
          focusAndScrollField(best);
        }
      },
      [allFields, focusAndScrollField, pageFields]
    );

    const handleFieldKeyDown = (e: React.KeyboardEvent, field: WorksheetFieldSpec) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        moveFieldFocus(field, e.shiftKey ? 'prev' : 'next');
        return;
      }
      if (e.key === 'Enter' && field.kind !== 'multiline_notes') {
        e.preventDefault();
        moveFieldFocus(field, 'next');
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveFieldFocus(field, 'up');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveFieldFocus(field, 'down');
      } else if ((field.kind === 'number_box' || field.kind === 'carry_box') && e.key === 'ArrowLeft') {
        const input = e.currentTarget as HTMLInputElement;
        if ((input.selectionStart ?? 0) === 0) {
          e.preventDefault();
          moveFieldFocus(field, 'left');
        }
      } else if ((field.kind === 'number_box' || field.kind === 'carry_box') && e.key === 'ArrowRight') {
        const input = e.currentTarget as HTMLInputElement;
        if ((input.selectionEnd ?? 0) === input.value.length) {
          e.preventDefault();
          moveFieldFocus(field, 'right');
        }
      }
    };

    // Font sizing scaled smoothly to rendered box height & age tier
    const ageFontBoost = theme === 'little' ? 1.12 : theme === 'adventurers' ? 0.96 : 1.0;

    const zoomDisplayPct = Math.round(effectiveScale * 100);
    const rewardCoins = worksheet?.rewardCoins ?? 15;
    const isKidPractice = worksheet?.origin === 'kid_practice';
    const isSubjectShelf = worksheet?.origin === 'subject_shelf';
    const isMathWorksheet = (worksheet?.subject ?? 'math').toLowerCase() === 'math';

    return (
      <div
        className="xpv-root"
        data-testid="xplore-preview"
        data-visual-theme={visualTheme}
        data-age-theme={theme}
      >
        {/* ---------------- macOS Preview-Style Top Toolbar ---------------- */}
        <header className="xpv-toolbar" role="toolbar" aria-label="XplorePreview Toolbar">
          <div className="xpv-toolbar-group">
            <button
              type="button"
              data-testid="preview-toggle-thumbs"
              className={`xpv-btn ${showThumbnails ? 'is-active' : ''}`}
              title="Toggle Thumbnails Sidebar"
              onClick={() => {
                uiSfx.clickThunk();
                setShowThumbnails((v) => !v);
              }}
            >
              <PanelLeft size={15} />
              <span>Thumbnails</span>
            </button>

            <div className="xpv-divider" />

            <button
              type="button"
              data-testid="preview-prev-page"
              className="xpv-btn is-icon"
              aria-label="Previous Page"
              disabled={currentPage <= 0}
              onClick={() => {
                uiSfx.clickThunk();
                setCurrentPage((p) => Math.max(0, p - 1));
              }}
            >
              <ChevronLeft size={15} />
            </button>
            <span className="xpv-page-badge" data-testid="preview-page-indicator">
              <span className="xpv-page-num">{currentPage + 1}</span>
              <span>of {pageCount}</span>
            </span>
            <button
              type="button"
              data-testid="preview-next-page"
              className="xpv-btn is-icon"
              aria-label="Next Page"
              disabled={currentPage >= pageCount - 1}
              onClick={() => {
                uiSfx.clickThunk();
                setCurrentPage((p) => Math.min(pageCount - 1, p + 1));
              }}
            >
              <ChevronRight size={15} />
            </button>

            <div className="xpv-divider" />

            <button
              type="button"
              data-testid="preview-zoom-out"
              className="xpv-btn is-icon"
              aria-label="Zoom Out"
              onClick={() => stepZoom(-0.15)}
            >
              <ZoomOut size={14} />
            </button>
            <select
              aria-label="Zoom Level"
              data-testid="preview-zoom-select"
              className="xpv-zoom-select"
              value={zoomSetting === 'fit' ? 'fit' : String(zoomSetting)}
              onChange={(e) => {
                uiSfx.clickThunk();
                const v = e.target.value;
                setZoomSetting(v === 'fit' ? 'fit' : Number(v));
              }}
            >
              <option value="fit">Fit ({zoomDisplayPct}%)</option>
              <option value="0.75">75%</option>
              <option value="1">100%</option>
              <option value="1.25">125%</option>
              <option value="1.5">150%</option>
            </select>
            <button
              type="button"
              data-testid="preview-zoom-in"
              className="xpv-btn is-icon"
              aria-label="Zoom In"
              onClick={() => stepZoom(0.15)}
            >
              <ZoomIn size={14} />
            </button>
          </div>

          <div className="xpv-divider" />

          {/* Center Interaction Mode Pills */}
          <div className="xpv-toolbar-group" role="group" aria-label="Annotation Mode">
            <button
              type="button"
              data-testid="preview-mode-fill"
              className={`xpv-btn ${mode === 'fill' ? 'is-active' : ''}`}
              onClick={() => {
                uiSfx.clickThunk();
                setMode('fill');
              }}
            >
              <TextCursorInput size={14} />
              <span>Tab Fill</span>
            </button>
            <button
              type="button"
              data-testid="preview-mode-pencil"
              className={`xpv-btn ${mode === 'pencil' ? 'is-active' : ''}`}
              onClick={() => {
                uiSfx.clickThunk();
                setMode('pencil');
              }}
            >
              <Pencil size={14} />
              <span>Scratch Pencil</span>
            </button>
            <button
              type="button"
              data-testid="preview-mode-hand"
              className={`xpv-btn is-icon ${mode === 'hand' ? 'is-active' : ''}`}
              title="Hand / Pan Mode"
              aria-label="Hand Mode"
              onClick={() => {
                uiSfx.clickThunk();
                setMode('hand');
              }}
            >
              <Hand size={14} />
            </button>
            <button
              type="button"
              data-testid="preview-read-aloud"
              className={`xpv-btn ${readingAloud ? 'is-active' : ''}`}
              onClick={handleReadAloud}
            >
              <Volume2 size={14} />
              <span>Read Aloud</span>
            </button>
          </div>

          <div className="xpv-toolbar-spacer" />

          {/* Right Save + Turn In Actions */}
          <div className="xpv-toolbar-group">
            <button
              type="button"
              data-testid="preview-save-btn"
              className="xpv-btn"
              disabled={saving}
              onClick={() => void persistSave()}
              title="Save Worksheet (⌘S)"
            >
              <Save size={14} />
              <span className="xpv-keycap">⌘S</span>
              <span>{saving ? 'Saving…' : 'Save'}</span>
            </button>

            <button
              type="button"
              data-testid="preview-print-btn"
              className="xpv-btn"
              disabled={printing}
              onClick={() => void handlePrintWorksheet()}
              title="Print Worksheet (⌘P)"
            >
              <Printer size={14} />
              <span>{printing ? 'Printing…' : 'Print'}</span>
            </button>

            {isKidPractice && (
              <span className="xpv-origin-pill" data-testid="preview-kid-practice-badge">
                Kid Practice
              </span>
            )}
            {isSubjectShelf && (
              <span className="xpv-origin-pill" data-testid="preview-practice-shelf-badge">
                Practice Shelf
              </span>
            )}

            {worksheet && (
              <button
                type="button"
                data-testid="preview-turn-in-btn"
                className={`xpv-btn ${submittedBadge ? 'is-submitted' : isKidPractice ? 'is-practice-finish' : 'is-turnin'}`}
                disabled={submitting}
                onClick={() => void handleTurnIn()}
              >
                <CheckCircle2 size={15} />
                <span>
                  {isKidPractice
                    ? submitting
                      ? 'Finishing…'
                      : submittedBadge
                        ? 'Practice Done ✓'
                        : rewardCoins > 0
                          ? `Finish Practice · +${rewardCoins} Bonus Coins`
                          : 'Finish Practice · Just for Fun'
                    : isSubjectShelf
                      ? submitting
                        ? 'Finishing…'
                        : submittedBadge
                          ? 'Practice Done ✓'
                          : rewardCoins > 0
                            ? `Finish Practice · +${rewardCoins} Coins`
                            : 'Finish Practice'
                      : submitting
                        ? 'Turning In…'
                        : submittedBadge
                          ? 'Turned In ✓'
                          : `Turn In · +${rewardCoins} Coins`}
                </span>
              </button>
            )}
          </div>
        </header>

        {/* Compact Scratch Pencil Tool Strip (when Scratch Pencil mode is active) */}
        {mode === 'pencil' && (
          <div className="xpv-scratch-strip" data-testid="preview-scratch-strip">
            <span style={{ fontWeight: 700, opacity: 0.85 }}>Margin Scratchwork:</span>
            <button
              type="button"
              data-testid="preview-tool-graphite"
              className={`xpv-btn ${scratchTool === 'pencil' ? 'is-active' : ''}`}
              style={{ minHeight: 26, padding: '2px 9px', fontSize: 12 }}
              onClick={() => {
                uiSfx.clickThunk();
                setScratchTool('pencil');
              }}
            >
              <Pencil size={12} /> Graphite
            </button>
            <button
              type="button"
              data-testid="preview-tool-eraser"
              className={`xpv-btn ${scratchTool === 'eraser' ? 'is-active' : ''}`}
              style={{ minHeight: 26, padding: '2px 9px', fontSize: 12 }}
              onClick={() => {
                uiSfx.clickThunk();
                setScratchTool('eraser');
              }}
            >
              <Eraser size={12} /> Eraser
            </button>
            <button
              type="button"
              data-testid="preview-tool-undo"
              className="xpv-btn"
              disabled={undoStack.length === 0}
              style={{ minHeight: 26, padding: '2px 9px', fontSize: 12 }}
              onClick={handleUndo}
            >
              <Undo2 size={12} /> Undo
            </button>
            <button
              type="button"
              data-testid="preview-tool-clear"
              className="xpv-btn"
              style={{ minHeight: 26, padding: '2px 9px', fontSize: 12 }}
              onClick={handleClearScratch}
            >
              <Trash2 size={12} /> Clear Page
            </button>
            <span style={{ marginLeft: 'auto', opacity: 0.72 }}>
              Sketch ten-frame dots or regrouping marks right on the paper!
            </span>
          </div>
        )}

        {/* Tactile Word Bank Helper Strip (directly above PDF page viewport when worksheet has wordBank) */}
        {wordBank.length > 0 && (
          <div
            className="xpv-wordbank-strip"
            data-testid="xpreview-word-bank"
            role="region"
            aria-label="Word Bank Helper"
          >
            <span className="xpv-wordbank-label">
              <BookOpen size={14} />
              <span>Word Bank</span>
            </span>
            <div className="xpv-wordbank-chips">
              {wordBank.map((word) => {
                const usedCount = usedWordCounts.get(word.toLowerCase()) ?? 0;
                const isUsed = usedCount > 0;
                return (
                  <button
                    key={word}
                    type="button"
                    data-testid={`xpreview-word-chip-${word.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                    data-used={isUsed ? 'true' : 'false'}
                    className={`xpv-wordbank-chip ${isUsed ? 'is-used' : ''}`}
                    title={`Tap to fill "${word}" into the active blank (reusable)`}
                    onMouseDown={(ev) => ev.preventDefault()}
                    onClick={() => handleWordBankChipClick(word)}
                  >
                    <span>{word}</span>
                    {isUsed && (
                      <span className="xpv-wordbank-check" aria-label="Used on sheet">
                        <Check size={12} strokeWidth={2.75} />
                        {usedCount > 1 && <span className="xpv-wordbank-count">×{usedCount}</span>}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <span className="xpv-wordbank-hint">
              Tap a word, type, or hold Right ⌘ to speak
            </span>
          </div>
        )}

        {/* ---------------- Main Workspace: Left Thumbnails + Scrollable Paper Stage ---------------- */}
        <div className="xpv-body">
          {toastMsg && (
            <div className="xpv-toast" role="status" data-testid="preview-toast">
              <Sparkles size={14} />
              <span>{toastMsg}</span>
            </div>
          )}

          {/* Celebratory Kid Practice Instant Scorecard Modal */}
          {practiceScorecard && (
            <div
              className="xpv-scorecard-backdrop"
              data-testid="preview-practice-scorecard"
              role="dialog"
              aria-modal="true"
              aria-label="Practice Complete Scorecard"
            >
              <div className="xpv-scorecard-modal">
                <button
                  type="button"
                  className="xpv-scorecard-close"
                  aria-label="Close scorecard"
                  onClick={() => {
                    uiSfx.clickThunk();
                    setPracticeScorecard(null);
                  }}
                >
                  <X size={15} />
                </button>

                <div className="xpv-scorecard-badge">
                  <Sparkles size={22} />
                </div>

                <h3 className="xpv-scorecard-heading" data-testid="preview-scorecard-score">
                  {practiceScorecard.correctCount}/{practiceScorecard.totalCount} Correct!
                </h3>
                <div className="xpv-scorecard-pct">{practiceScorecard.scorePct}% Score</div>

                <div
                  className={`xpv-scorecard-reward ${practiceScorecard.bonusCoinsGranted > 0 ? 'has-coins' : ''}`}
                  data-testid="preview-scorecard-coins"
                >
                  {practiceScorecard.bonusCoinsGranted > 0
                    ? `+${practiceScorecard.bonusCoinsGranted} Bonus Coins added to Piggy Bank!`
                    : `Great practice! (${practiceScorecard.practiceQuota.dailyBonusMaxCount}/${practiceScorecard.practiceQuota.dailyBonusMaxCount} daily bonus already earned today)`}
                </div>

                <div className="xpv-scorecard-actions">
                  <button
                    type="button"
                    data-testid="preview-scorecard-make-another"
                    className="xpv-btn is-practice-finish"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setPracticeScorecard(null);
                      onOpenEducationCenter?.({ focusPractice: true, refresh: true });
                    }}
                  >
                    <Sparkles size={14} />
                    <span>Make Another Practice</span>
                  </button>
                  <button
                    type="button"
                    data-testid="preview-scorecard-back-edu"
                    className="xpv-btn"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setPracticeScorecard(null);
                      onOpenEducationCenter?.({ focusPractice: false, refresh: true });
                    }}
                  >
                    <span>Back to Education Center</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {showThumbnails && pdfDoc && (
            <aside className="xpv-thumb-rail" aria-label="Page Thumbnails" data-testid="preview-thumbnail-rail">
              {Array.from({ length: pageCount }, (_, pIdx) => {
                const pFields = allFields.filter((f) => f.page === pIdx);
                const pFilled = pFields.filter((f) => (values[f.id] ?? '').trim().length > 0).length;
                return (
                  <PageThumbnail
                    key={pIdx}
                    pdfDoc={pdfDoc}
                    pageIndex={pIdx}
                    active={currentPage === pIdx}
                    filledCount={pFilled}
                    totalCount={pFields.length}
                    onSelect={() => setCurrentPage(pIdx)}
                  />
                );
              })}
            </aside>
          )}

          <div
            ref={stageRef}
            className={`xpv-stage ${mode === 'hand' ? 'is-hand' : ''} ${isPanning ? 'is-panning' : ''}`}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerUp}
          >
            {loading ? (
              <div className="xpv-state-card" data-testid="preview-loading">
                <FileText size={32} />
                <div style={{ fontWeight: 700, fontSize: 15 }}>Opening PDF…</div>
                <div style={{ fontSize: 13, opacity: 0.78 }}>Preparing crisp vector pages and answer boxes.</div>
              </div>
            ) : loadError ? (
              <div className="xpv-state-card" data-testid="preview-error">
                <FileText size={32} />
                <div style={{ fontWeight: 700, fontSize: 15 }}>{loadError}</div>
                {onOpenFinder && (
                  <button
                    type="button"
                    className="xpv-btn is-active"
                    onClick={() => {
                      uiSfx.clickThunk();
                      onOpenFinder('School');
                    }}
                  >
                    <FolderOpen size={15} /> Open School Folder in Finder
                  </button>
                )}
              </div>
            ) : !pdfDoc ? (
              <div className="xpv-state-card" data-testid="preview-empty">
                <FileText size={34} />
                <div style={{ fontWeight: 700, fontSize: 16 }}>XplorePreview</div>
                <div style={{ fontSize: 13, opacity: 0.8 }}>
                  Open any assigned worksheet from Today or double-click a PDF in Finder.
                </div>
                {availableWorksheets.length > 0 && (
                  <div className="xpv-ws-list">
                    {availableWorksheets.map((ws) => (
                      <button
                        key={ws.id}
                        type="button"
                        className="xpv-ws-item"
                        onClick={() => {
                          uiSfx.clickThunk();
                          void loadTargetDocument({ worksheetId: ws.id, title: ws.title, nonce: Date.now() });
                        }}
                      >
                        <span>
                          <strong>{ws.title}</strong>
                          <div style={{ fontSize: 11.5, opacity: 0.75 }}>{ws.subject}</div>
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: '#10b981' }}>
                          +{ws.rewardCoins} Coins
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {onOpenFinder && (
                  <button
                    type="button"
                    className="xpv-btn is-active"
                    onClick={() => {
                      uiSfx.clickThunk();
                      onOpenFinder('School');
                    }}
                  >
                    <FolderOpen size={15} /> Browse School PDFs in Finder
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Daylight Ivory Paper Sheet with 3 Synchronized Layers */}
                <div
                  className="xpv-paper-sheet"
                  data-testid="preview-paper-sheet"
                  style={{ width: pageDims.width, height: pageDims.height }}
                >
                  {/* Layer 1: HiDPI PDF Page Canvas */}
                  <canvas ref={pdfCanvasRef} className="xpv-pdf-canvas" data-testid="preview-pdf-canvas" />

                  {/* Layer 2: Transparent Margin Scratchwork Canvas */}
                  <canvas
                    ref={scratchCanvasRef}
                    data-testid="preview-scratch-canvas"
                    className={`xpv-scratch-canvas ${
                      mode === 'pencil' ? (scratchTool === 'eraser' ? 'is-erasing' : 'is-drawing') : ''
                    }`}
                    onPointerDown={handleScratchDown}
                    onPointerMove={handleScratchMove}
                    onPointerUp={finishScratchStroke}
                    onPointerCancel={finishScratchStroke}
                  />

                  {/* Layer 3: Synchronized AcroForm Inputs & Accessible Choice Bubbles */}
                  <div className="xpv-fields-layer" data-testid="preview-fields-layer">
                    {pageFields.map((field) => {
                      const val = values[field.id] ?? '';
                      const isFocused = focusedFieldId === field.id;
                      const isPulsing = pulsingField?.fieldId === field.id;
                      const pulseClass = isPulsing ? `is-pulsing-${pulsingField.tone}` : '';

                      if (field.kind === 'choice_bubble') {
                        const opts =
                          field.choiceOptions && field.choiceOptions.length > 0
                            ? field.choiceOptions
                            : [{ value: 'checked', label: field.promptSummary || 'Select', rectPct: field.rectPct }];
                        return (
                          <React.Fragment key={field.id}>
                            {opts.map((opt, optIdx) => {
                              const selected = val === opt.value;
                              const cx = (opt.rectPct.x + opt.rectPct.w / 2) * 100;
                              const cy = (opt.rectPct.y + opt.rectPct.h / 2) * 100;
                              return (
                                <button
                                  key={`${field.id}-${opt.value}-${optIdx}`}
                                  ref={(el) => {
                                    if (optIdx === 0) {
                                      if (el) fieldElRefs.current.set(field.id, el);
                                      else fieldElRefs.current.delete(field.id);
                                    }
                                  }}
                                  type="button"
                                  role={opts.length > 1 ? 'radio' : 'checkbox'}
                                  aria-checked={selected}
                                  aria-label={opt.label || `Choice ${opt.value}`}
                                  data-testid={`preview-choice-${field.id}-${opt.value}`}
                                  className={`xpv-choice-btn ${selected ? 'is-selected' : ''} ${pulseClass}`}
                                  style={{ left: `${cx}%`, top: `${cy}%` }}
                                  onFocus={() => setFocusedFieldId(field.id)}
                                  onClick={() => {
                                    uiSfx.clickThunk();
                                    setFocusedFieldId(field.id);
                                    const next = opts.length === 1 && selected ? '' : opt.value;
                                    updateFieldValue(field.id, next);
                                  }}
                                  onKeyDown={(e) => handleFieldKeyDown(e, field)}
                                >
                                  <span className="xpv-choice-dot" />
                                </button>
                              );
                            })}
                          </React.Fragment>
                        );
                      }

                      const boxH = Math.max(20, field.rectPct.h * pageDims.height);
                      const computedFontPx =
                        field.kind === 'carry_box'
                          ? Math.max(11, Math.min(16, Math.round(boxH * 0.62 * ageFontBoost)))
                          : field.kind === 'number_box'
                            ? Math.max(14, Math.min(26, Math.round(boxH * 0.64 * ageFontBoost)))
                            : Math.max(13, Math.min(20, Math.round(boxH * 0.56 * ageFontBoost)));

                      const flipPillLeft = field.rectPct.x + field.rectPct.w > 0.66;

                      return (
                        <div
                          key={field.id}
                          className="xpv-field-wrap"
                          style={{
                            left: `${field.rectPct.x * 100}%`,
                            top: `${field.rectPct.y * 100}%`,
                            width: `${field.rectPct.w * 100}%`,
                            height: `${field.rectPct.h * 100}%`,
                          }}
                        >
                          {field.kind === 'multiline_notes' ? (
                            <textarea
                              ref={(el) => {
                                if (el) fieldElRefs.current.set(field.id, el);
                                else fieldElRefs.current.delete(field.id);
                              }}
                              data-testid={`preview-field-${field.id}`}
                              data-field-index={field.index}
                              aria-label={field.promptSummary || `Box ${field.index}`}
                              className={`xpv-input kind-multiline_notes ${pulseClass}`}
                              style={{ fontSize: Math.max(13, Math.min(18, Math.round(14 * ageFontBoost))) }}
                              value={val}
                              maxLength={field.maxLength}
                              onFocus={() => setFocusedFieldId(field.id)}
                              onChange={(e) => updateFieldValue(field.id, e.target.value)}
                              onKeyDown={(e) => handleFieldKeyDown(e, field)}
                            />
                          ) : (
                            <input
                              ref={(el) => {
                                if (el) fieldElRefs.current.set(field.id, el);
                                else fieldElRefs.current.delete(field.id);
                              }}
                              type="text"
                              inputMode={field.kind === 'number_box' || field.kind === 'carry_box' ? 'numeric' : 'text'}
                              data-testid={`preview-field-${field.id}`}
                              data-field-index={field.index}
                              aria-label={field.promptSummary || `Box ${field.index}`}
                              className={`xpv-input kind-${field.kind} ${pulseClass}`}
                              style={{ fontSize: computedFontPx }}
                              value={val}
                              maxLength={field.maxLength}
                              onFocus={() => setFocusedFieldId(field.id)}
                              onChange={(e) => updateFieldValue(field.id, e.target.value)}
                              onKeyDown={(e) => handleFieldKeyDown(e, field)}
                            />
                          )}

                          {/* Floating Cyan `Right Cmd · Listening` Pill next to focused field (Mock 26 Box #6) */}
                          {isFocused && isListening && (
                            <div
                              data-testid="preview-listening-pill"
                              className={`xpv-listening-pill ${flipPillLeft ? 'flip-left' : ''}`}
                              role="status"
                              aria-live="polite"
                            >
                              <Mic size={13} />
                              <span>Right Cmd · Listening</span>
                              <span className="xpv-wave-bars" aria-hidden="true">
                                <span className="xpv-wave-bar" />
                                <span className="xpv-wave-bar" />
                                <span className="xpv-wave-bar" />
                                <span className="xpv-wave-bar" />
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Inline Socratic Scaffold Card (`pdf.show_scaffold`) */}
                {scaffoldCard && (
                  <div className="xpv-scaffold-card" data-testid="preview-scaffold-card">
                    <div className="xpv-scaffold-header">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Sparkles size={14} color="#F59E0B" />
                        {scaffoldCard.title}
                      </span>
                      <button
                        type="button"
                        className="xpv-btn is-icon"
                        style={{ minHeight: 24, minWidth: 24, padding: 2 }}
                        aria-label="Close helper"
                        onClick={() => setScaffoldCard(null)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                    <div style={{ fontSize: 13, lineHeight: 1.4 }}>{scaffoldCard.caption}</div>

                    {scaffoldCard.kind === 'ten_frame' && (
                      <div className="xpv-tenframe-row">
                        {(() => {
                          const first = scaffoldCard.firstCount ?? 8;
                          const second = scaffoldCard.secondCount ?? 7;
                          const bridge = Math.min(second, Math.max(0, 10 - first));
                          const leftover = Math.max(0, second - bridge);
                          return (
                            <>
                              <div className="xpv-tenframe-grid" aria-label="First ten frame">
                                {Array.from({ length: 10 }, (_, i) => (
                                  <div key={i} className="xpv-tenframe-cell">
                                    {i < first ? (
                                      <span className="xpv-tenframe-dot first" />
                                    ) : i < first + bridge ? (
                                      <span className="xpv-tenframe-dot bridge" />
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                              <div className="xpv-tenframe-grid" aria-label="Second ten frame">
                                {Array.from({ length: 10 }, (_, i) => (
                                  <div key={i} className="xpv-tenframe-cell">
                                    {i < leftover ? <span className="xpv-tenframe-dot leftover" /> : null}
                                  </div>
                                ))}
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}

                    {scaffoldCard.kind === 'number_line' && scaffoldCard.hops && (
                      <svg
                        width="100%"
                        height="62"
                        viewBox="0 0 420 62"
                        style={{ background: '#FAF7F0', borderRadius: 8, border: '1px solid rgba(24,24,27,0.16)' }}
                        aria-label="Number line bridge helper"
                      >
                        <line x1="24" y1="44" x2="396" y2="44" stroke="#334155" strokeWidth="2" />
                        <circle cx="48" cy="44" r="4" fill="#0284C7" />
                        <text x="48" y="57" textAnchor="middle" fontSize="11" fontWeight="700" fill="#18181B">
                          {scaffoldCard.start ?? 0}
                        </text>
                        {scaffoldCard.hops.map((hop, idx) => {
                          const x0 = idx === 0 ? 48 : 220;
                          const x1 = idx === 0 ? (scaffoldCard.hops!.length > 1 ? 220 : 350) : 350;
                          const mx = (x0 + x1) / 2;
                          return (
                            <g key={idx}>
                              <path
                                d={`M ${x0} 42 Q ${mx} 8 ${x1} 42`}
                                fill="none"
                                stroke={idx === 0 ? '#0284C7' : '#F59E0B'}
                                strokeWidth="2"
                                strokeDasharray="4 3"
                              />
                              <text x={mx} y="16" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0F172A">
                                {hop.label}
                              </text>
                              <circle cx={x1} cy="44" r="4" fill="#10B981" />
                            </g>
                          );
                        })}
                        <text x="350" y="57" textAnchor="middle" fontSize="11" fontWeight="700" fill="#047857">
                          ?
                        </text>
                      </svg>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* ---------------- Docked Compass Co-Pilot Footer Bar ---------------- */}
        <footer className="xpv-footer">
          <CompassCoPilotBar
            appSlug={APP_SLUG}
            appTitle={worksheet?.title || docFilename || 'XplorePreview'}
            visualTheme={visualTheme}
            displayName={aiDisplayName}
            mcpLive={mcpLive}
            lastCommand={lastCommand}
            hintText={hintText}
            busy={copilotBusy}
            isListening={isListening}
            problemKey={focusedField?.id ?? `${worksheet?.id ?? 'doc'}-${currentPage}`}
            promptChips={isMathWorksheet ? ['Show ten-frame', 'Smaller step?'] : ['Read this problem', 'Smaller step?']}
            onNudge={(attempt) => void handleNudge(attempt ?? 1)}
            onSelectPromptChip={(chip, attempt) => {
              if (chip === 'Read this problem') {
                handleReadAloud();
                return;
              }
              void handleNudge(attempt, chip);
            }}
            onStartTalk={() => void handleStartTalk()}
            onStopTalk={() => void handleStopTalk()}
            onReadAloud={handleReadAloud}
          />
        </footer>
      </div>
    );
  }
);

XplorePreview.displayName = 'XplorePreview';
