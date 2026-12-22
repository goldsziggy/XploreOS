import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_VISUAL_THEME,
  THEME_TOKENS,
  type AgeTheme,
  type CanvasMcpCommand,
  type DeskFileEntry,
  type DictationState,
  type VisualTheme,
} from '@xploreos/shared';
import {
  AlignCenter,
  AlignLeft,
  Bold,
  ChevronDown,
  ChevronUp,
  FilePlus2,
  FolderOpen,
  Grid3x3,
  Image as ImageIcon,
  Italic,
  List,
  Mic,
  Save,
  Send,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  fetchDeskFiles,
  resolveLoopbackUrl,
  speakText,
  startDictation,
  stopAllSpeech,
  stopDictation,
  turnInWork,
  type StorySaveResult,
} from '../utils/api';
import { askKidMcpCoPilot, postKidCanvasState } from '../utils/curriculum-api';
import { XploreLogo } from '../components/XploreLogo';
import { SaveFileDialog, type SaveableDeskFolder } from '../components/SaveFileDialog';
import { uiSfx } from '../utils/sound-fx';

const INK_SWATCHES = [
  { name: 'Ink', color: '#18181B' },
  { name: 'Slate Blue', color: '#1E3A8A' },
  { name: 'Forest', color: '#14532D' },
  { name: 'Plum', color: '#581C87' },
];

export interface ExternalStoryDoc {
  filename: string;
  folder: 'My Stories' | 'School';
  title: string;
  body: string;
  nonce: number;
}

export interface ActiveWritingPrompt {
  title: string;
  prompt: string;
  rewardCoins: number;
  nonce: number;
}

interface AttachedIllustration {
  src: string;
  name: string;
}

interface MarginSeedCardData {
  commandId: string;
  question: string;
  wordBank: string[];
  displayTag?: string;
}

const FALLBACK_WORD_BANK = ['suddenly', 'whispered', 'glowing'];

function extractMarginSeed(cmd: CanvasMcpCommand): MarginSeedCardData {
  const args = cmd.args && typeof cmd.args === 'object' ? cmd.args : {};
  const questionCandidate =
    [args.promptQuestion, args.question, args.curiosityQuestion, args.prompt, args.seed, args.note, cmd.spokenHint].find(
      (v) => typeof v === 'string' && v.trim().length > 0
    ) as string | undefined;
  const rawBank =
    args.wordBank ?? args.spellingBank ?? args.spellingWords ?? args.helperWords ?? args.words;
  let words: string[] = [];
  if (Array.isArray(rawBank)) {
    words = rawBank.map((w) => String(w).trim()).filter(Boolean);
  } else if (typeof rawBank === 'string') {
    words = rawBank
      .split(/[,;\n]+/)
      .map((w) => w.trim())
      .filter(Boolean);
  }
  const normalizedBank = (words.length > 0 ? words : FALLBACK_WORD_BANK).slice(0, 6);
  return {
    commandId: cmd.commandId,
    question: questionCandidate?.trim() || 'What surprising sight or sound happens next in your story?',
    wordBank: normalizedBank.slice(0, 3),
    displayTag: cmd.displayTag,
  };
}

function splitSentences(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const matches = cleaned.match(/[^.!?\n]+[.!?]*\s*/g);
  if (!matches) return [cleaned];
  return matches.map((s) => s.trim()).filter(Boolean);
}

export interface OfficeFileActionCommand {
  action: 'new' | 'save' | 'save-as';
  nonce: number;
}

export const StoryWriter: React.FC<{
  theme?: AgeTheme;
  visualTheme?: VisualTheme;
  aiDisplayName?: string;
  mcpCommand?: CanvasMcpCommand | null;
  mcpLive?: boolean;
  initialTitle?: string;
  initialBody?: string;
  focused?: boolean;
  externalDocument?: ExternalStoryDoc | null;
  fileActionCommand?: OfficeFileActionCommand | null;
  activePrompt?: ActiveWritingPrompt | null;
  artRefreshNonce?: number;
  dictation?: DictationState;
  onDictationTranscript?: (text: string, transcriptId?: string, preferredTarget?: HTMLElement | null) => void;
  onTitleChange?: (title: string) => void;
  onOpenFinder?: (folder: SaveableDeskFolder) => void;
  onSave: (folder: 'My Stories' | 'School', filename: string, content: string) => Promise<StorySaveResult>;
  onNotify?: (msg: string) => void;
}> = React.memo(({
  theme = 'explorers',
  visualTheme = DEFAULT_VISUAL_THEME,
  aiDisplayName = 'Compass',
  mcpCommand = null,
  mcpLive = false,
  initialTitle = 'THE SECRET TREEHOUSE',
  initialBody =
    'My dad and I are building a secret treehouse in the big oak tree at the edge of the forest. We hauled up three thick wood boards, a bucket of nails, and a rope ladder.\n\nWe made a lookout window facing the stream where birds drink.\n\nSoon we will add a flag and a secret code so only friends can come inside.',
  focused = true,
  externalDocument = null,
  fileActionCommand = null,
  activePrompt = null,
  artRefreshNonce = 0,
  dictation,
  onDictationTranscript,
  onTitleChange,
  onOpenFinder,
  onSave,
  onNotify,
}) => {
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [hasSavedFile, setHasSavedFile] = useState(false);
  const [savedFilename, setSavedFilename] = useState<string>(initialTitle);
  const [saveFolder, setSaveFolder] = useState<SaveableDeskFolder>('My Stories');
  const [showSaveSheet, setShowSaveSheet] = useState(false);
  const [saveDialogMode, setSaveDialogMode] = useState<'save' | 'save-as'>('save');
  const [sheetFilename, setSheetFilename] = useState(initialTitle);
  const [showFileMenu, setShowFileMenu] = useState(false);
  const fileMenuRef = useRef<HTMLDivElement | null>(null);
  const lastFileActionNonceRef = useRef<number>(0);

  const paperFloor = Math.max(THEME_TOKENS[theme].type.body, 18);
  const [fontSize, setFontSize] = useState<number>(paperFloor);
  const [inkColor, setInkColor] = useState<string>('#18181B');
  const [showArtDrawer, setShowArtDrawer] = useState<boolean>(false);
  const [artGallery, setArtGallery] = useState<DeskFileEntry[]>([]);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const [activeKeyFlash, setActiveKeyFlash] = useState<'save' | 'undo' | null>(null);
  const [droppedImages, setDroppedImages] = useState<AttachedIllustration[]>([]);
  const [speakingSentenceIdx, setSpeakingSentenceIdx] = useState<number | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{ kind: 'bonus' | 'saved'; text: string } | null>(null);
  const [promptDismissedNonce, setPromptDismissedNonce] = useState<number>(0);
  const [paperMode, setPaperMode] = useState<'lined' | 'clean' | 'grid'>('lined');
  const [docFont, setDocFont] = useState<'sans' | 'serif' | 'mono'>('sans');
  const [docBold, setDocBold] = useState<boolean>(false);
  const [docItalic, setDocItalic] = useState<boolean>(false);
  const [docAlign, setDocAlign] = useState<'left' | 'center'>('left');
  const [isTalking, setIsTalking] = useState<boolean>(false);
  const [marginSeed, setMarginSeed] = useState<MarginSeedCardData | null>(null);
  const [marginExpanded, setMarginExpanded] = useState<boolean>(true);
  const [seedBusy, setSeedBusy] = useState<boolean>(false);
  const seenMcpCommandIdRef = useRef<string | null>(null);
  const seedAttemptRef = useRef<number>(0);
  const talkStartedAtRef = useRef<number>(0);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const companionName = aiDisplayName.trim() || 'Compass';

  const stopWriterDictation = useCallback(async () => {
    if (!isTalking) return;
    setIsTalking(false);
    const res = await stopDictation();
    if (res.ok && res.text?.trim() && onDictationTranscript) {
      onDictationTranscript(res.text.trim(), res.transcriptId, bodyTextareaRef.current);
    }
  }, [isTalking, onDictationTranscript]);

  const startWriterDictation = useCallback(async () => {
    if (isTalking) {
      void stopWriterDictation();
      return;
    }
    talkStartedAtRef.current = Date.now();
    setIsTalking(true);
    const res = await startDictation();
    if (!res.ok || res.offline) {
      setIsTalking(false);
      onNotify?.('Local dictation unavailable — hold Right ⌘ or type.');
    }
  }, [isTalking, onNotify, stopWriterDictation]);

  useEffect(() => {
    if (isTalking && dictation && (dictation.status === 'idle' || dictation.status === 'injected' || dictation.status === 'error')) {
      setIsTalking(false);
    }
  }, [dictation, isTalking]);

  const writerListeningActive = isTalking || (focused && dictation?.status === 'listening');

  useEffect(() => {
    setFontSize(paperFloor);
  }, [paperFloor]);

  useEffect(() => {
    onTitleChange?.(title.trim() || 'Untitled Story');
  }, [title, onTitleChange]);

  useEffect(() => {
    void fetchDeskFiles('My Art').then(({ files }) => {
      setArtGallery(files.filter((f) => f.extension === '.PNG'));
    });
  }, [artRefreshNonce]);

  useEffect(() => {
    if (!externalDocument) return;
    setTitle(externalDocument.title);
    setBody(externalDocument.body);
    setSaveFolder(externalDocument.folder);
    const stem = externalDocument.filename.replace(/\.doc$/i, '');
    setSavedFilename(stem);
    setSheetFilename(stem);
    setHasSavedFile(true);
    setUndoStack([]);
    setShowSaveSheet(false);
    setShowFileMenu(false);
    setSaveFeedback({ kind: 'saved', text: `Opened ${externalDocument.filename}` });
  }, [externalDocument]);

  useEffect(() => {
    if (!showFileMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (fileMenuRef.current && !fileMenuRef.current.contains(e.target as Node)) {
        setShowFileMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowFileMenu(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showFileMenu]);

  const stopReadAloud = useCallback(() => {
    stopAllSpeech();
    setSpeakingSentenceIdx(null);
  }, []);

  useEffect(() => () => stopReadAloud(), [stopReadAloud]);

  const handleBodyChange = (nextVal: string) => {
    setUndoStack((prev) => [...prev.slice(-24), body]);
    setBody(nextVal);
  };

  const handleUndo = useCallback(() => {
    uiSfx.clickThunk();
    setActiveKeyFlash('undo');
    window.setTimeout(() => setActiveKeyFlash(null), 260);
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setBody(last);
      return prev.slice(0, -1);
    });
  }, []);

  const performSave = useCallback(
    async (folder: SaveableDeskFolder, rawName: string) => {
      const cleanName = rawName.trim() || 'MY_STORY';
      setSaveFolder(folder);
      setSavedFilename(cleanName);
      setSheetFilename(cleanName);
      if (!title.trim() || /^UNTITLED (STORY|DOCUMENT)$/i.test(title.trim())) {
        setTitle(cleanName);
      }
      setHasSavedFile(true);
      setShowSaveSheet(false);
      const heading = title.trim() && !/^UNTITLED (STORY|DOCUMENT)$/i.test(title.trim()) ? title.trim() : cleanName;
      const content = `${heading}\n\n${body}`;
      const result = await onSave(folder, cleanName, content);

      if (result.authorBonusAwarded) {
        uiSfx.coinMintFanfare();
        const msg = `Saved ${result.savedName} · +10 Coins Author Bonus`;
        setSaveFeedback({ kind: 'bonus', text: msg });
        onNotify?.(msg);
      } else {
        const msg = `Saved ${result.savedName} in ${folder}`;
        setSaveFeedback({ kind: 'saved', text: msg });
        onNotify?.(msg);
      }
    },
    [body, onNotify, onSave, title]
  );

  const openSaveDialog = useCallback(
    (mode: 'save' | 'save-as') => {
      setShowFileMenu(false);
      setSaveDialogMode(mode);
      const suggested =
        hasSavedFile && savedFilename.trim()
          ? savedFilename
          : title.trim() && !/^UNTITLED (STORY|DOCUMENT)$/i.test(title.trim())
            ? title.trim()
            : '';
      setSheetFilename(suggested);
      setShowSaveSheet(true);
    },
    [hasSavedFile, savedFilename, title]
  );

  const triggerSave = useCallback(() => {
    uiSfx.clickThunk();
    setShowFileMenu(false);
    setActiveKeyFlash('save');
    window.setTimeout(() => setActiveKeyFlash(null), 260);
    if (!hasSavedFile || !savedFilename.trim()) {
      openSaveDialog('save');
    } else {
      void performSave(saveFolder, savedFilename);
    }
  }, [hasSavedFile, openSaveDialog, performSave, saveFolder, savedFilename]);

  const handleNewDraft = useCallback(() => {
    uiSfx.clickThunk();
    setShowFileMenu(false);
    stopReadAloud();
    setTitle('UNTITLED DOCUMENT');
    setBody('');
    setDroppedImages([]);
    setUndoStack([]);
    setHasSavedFile(false);
    setSavedFilename('');
    setSheetFilename('');
    setShowSaveSheet(false);
    setSaveFeedback(null);
    window.requestAnimationFrame(() => bodyTextareaRef.current?.focus());
  }, [stopReadAloud]);

  useEffect(() => {
    if (!fileActionCommand || fileActionCommand.nonce === lastFileActionNonceRef.current) return;
    lastFileActionNonceRef.current = fileActionCommand.nonce;
    if (fileActionCommand.action === 'new') {
      handleNewDraft();
    } else if (fileActionCommand.action === 'save') {
      triggerSave();
    } else if (fileActionCommand.action === 'save-as') {
      uiSfx.clickThunk();
      openSaveDialog('save-as');
    }
  }, [fileActionCommand, handleNewDraft, openSaveDialog, triggerSave]);

  useEffect(() => {
    if (!focused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewDraft();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (e.shiftKey) {
          uiSfx.clickThunk();
          openSaveDialog('save-as');
        } else {
          triggerSave();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        onOpenFinder?.(saveFolder);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focused, handleNewDraft, handleUndo, onOpenFinder, openSaveDialog, saveFolder, triggerSave]);

  const sentences = useMemo(() => splitSentences(body), [body]);
  const wordCount = useMemo(() => body.trim().split(/\s+/).filter(Boolean).length, [body]);

  // Debounced canvas state snapshot for Compass MCP (`writer.read_draft` compatibility)
  useEffect(() => {
    const id = window.setTimeout(() => {
      void postKidCanvasState({
        appSlug: 'story-writer',
        appTitle: 'Story Writer',
        prompt: title.trim() || 'Untitled Story',
        state: {
          title: title.trim() || 'Untitled Story',
          body: body.slice(0, 4000),
          draftText: body.slice(0, 4000),
          wordCount,
          sentenceCount: sentences.length,
          folder: saveFolder,
          illustrations: droppedImages.map((img) => img.name),
        },
        updatedAt: new Date().toISOString(),
      });
    }, 700);
    return () => window.clearTimeout(id);
  }, [title, body, wordCount, sentences.length, saveFolder, droppedImages]);

  // Receive live MCP `writer.insert_margin_seed` commands from Compass
  useEffect(() => {
    if (!mcpCommand) return;
    if (mcpCommand.commandId && mcpCommand.commandId === seenMcpCommandIdRef.current) return;
    if (mcpCommand.toolName !== 'writer.insert_margin_seed') return;
    seenMcpCommandIdRef.current = mcpCommand.commandId;
    setMarginSeed(extractMarginSeed(mcpCommand));
    setMarginExpanded(true);
    uiSfx.windowSnap();
  }, [mcpCommand]);

  const handleRequestMarginSeed = useCallback(async () => {
    if (seedBusy) return;
    uiSfx.clickThunk();
    setSeedBusy(true);
    const attempt = seedAttemptRef.current + 1;
    seedAttemptRef.current = attempt;
    try {
      const res = await askKidMcpCoPilot({
        appSlug: 'story-writer',
        prompt: 'Give me a fresh story seed idea and spelling helper words',
        nudge: true,
        hintAttemptCount: attempt,
        state: {
          title: title.trim() || 'Untitled Story',
          body: body.slice(0, 4000),
          draftText: body.slice(0, 4000),
          wordCount,
        },
      });
      if (res.ok && res.command) {
        seenMcpCommandIdRef.current = res.command.commandId;
        setMarginSeed(extractMarginSeed(res.command));
        setMarginExpanded(true);
        uiSfx.windowSnap();
      } else {
        setMarginSeed({
          commandId: `local-seed-${Date.now()}`,
          question:
            res.spokenHint ||
            'What surprising sound or sight could your character notice next?',
          wordBank: FALLBACK_WORD_BANK,
          displayTag: '[mcp: writer.insert_margin_seed()]',
        });
        setMarginExpanded(true);
      }
    } finally {
      setSeedBusy(false);
    }
  }, [body, seedBusy, title, wordCount]);

  const insertWordBankChip = useCallback(
    (word: string) => {
      const clean = word.trim();
      if (!clean) return;
      uiSfx.clickThunk();
      const ta = bodyTextareaRef.current;
      setUndoStack((prev) => [...prev.slice(-24), body]);
      if (ta && typeof ta.selectionStart === 'number' && typeof ta.selectionEnd === 'number') {
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const before = body.slice(0, start);
        const after = body.slice(end);
        const leadSpace = before.length > 0 && !/[\s(\n]$/.test(before) ? ' ' : '';
        const trailSpace = after.length > 0 && !/^[\s.,!?;:)\n]/.test(after) ? ' ' : '';
        const inserted = `${leadSpace}${clean}${trailSpace}`;
        const next = `${before}${inserted}${after}`;
        setBody(next);
        const cursor = start + inserted.length;
        window.requestAnimationFrame(() => {
          ta.focus();
          ta.setSelectionRange(cursor, cursor);
        });
      } else {
        const spacer = body.length > 0 && !/\s$/.test(body) ? ' ' : '';
        setBody(`${body}${spacer}${clean} `);
        window.requestAnimationFrame(() => ta?.focus());
      }
    },
    [body]
  );

  // Single-channel Read Aloud (ZERO double/triple TTS!)
  const triggerReadAloud = () => {
    uiSfx.clickThunk();
    if (speakingSentenceIdx !== null) {
      stopReadAloud();
      return;
    }
    if (sentences.length === 0) return;
    void speakText(`${title}. ${body}`, {
      sentences,
      onSentence: (idx) => setSpeakingSentenceIdx(idx),
      onEnd: () => setSpeakingSentenceIdx(null),
    });
  };

  const insertBulletLine = useCallback(() => {
    uiSfx.clickThunk();
    const ta = bodyTextareaRef.current;
    setUndoStack((prev) => [...prev.slice(-24), body]);
    if (ta && typeof ta.selectionStart === 'number') {
      const pos = ta.selectionStart;
      const before = body.slice(0, pos);
      const after = body.slice(ta.selectionEnd ?? pos);
      const prefix = before.length === 0 || before.endsWith('\n') ? '• ' : '\n• ';
      const next = `${before}${prefix}${after}`;
      setBody(next);
      const cursor = pos + prefix.length;
      window.requestAnimationFrame(() => {
        ta.focus();
        ta.setSelectionRange(cursor, cursor);
      });
    } else {
      setBody(body.trim() ? `${body}\n• ` : '• ');
      window.requestAnimationFrame(() => ta?.focus());
    }
  }, [body]);

  const docFontFamily =
    docFont === 'serif'
      ? "Georgia, 'Times New Roman', serif"
      : docFont === 'mono'
        ? "var(--xplore-font-mono, 'JetBrains Mono', ui-monospace, monospace)"
        : 'inherit';

  const lineHeight = Math.round(fontSize * 1.72);
  const isToybox = visualTheme === 'toybox';
  const isFieldcraft = visualTheme === 'fieldcraft';
  const isMaker = visualTheme === 'maker';
  const isObsidian = visualTheme === 'obsidian';

  const toolbarStyle: React.CSSProperties = isToybox
    ? {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '8px 10px',
        background: '#FFFBEB',
        borderBottom: '2px solid #1E293B',
        color: '#0F172A',
        flexWrap: 'wrap',
      }
    : isFieldcraft
      ? {
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '8px 10px',
          background: '#1C2A24',
          borderBottom: '1px solid rgba(244, 241, 234, 0.14)',
          color: '#F4F1EA',
          flexWrap: 'wrap',
        }
      : isMaker
        ? {
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 10px',
            background: '#E5E8EE',
            borderBottom: '1px solid #C4C9D2',
            color: '#181B20',
            flexWrap: 'wrap',
          }
        : {
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 10px',
            background: 'var(--xplore-surface-titlebar)',
            borderBottom: '1px solid var(--xplore-border-hairline)',
            color: 'var(--xplore-titlebar-text)',
            flexWrap: 'wrap',
          };

  const keycapThemeStyle = (active = false): React.CSSProperties | undefined => {
    if (isToybox) {
      return {
        background: active ? '#FEF08A' : '#FFFFFF',
        color: '#0F172A',
        border: '2px solid #1E293B',
        boxShadow: '2px 2px 0 #1E293B',
        borderRadius: 10,
      };
    }
    if (isFieldcraft) {
      return {
        background: active ? 'rgba(200, 125, 32, 0.3)' : '#273930',
        color: active ? '#FEF3C7' : '#F4F1EA',
        border: `1px solid ${active ? '#C87D20' : 'rgba(244, 241, 234, 0.22)'}`,
        boxShadow: '0 1px 0 rgba(0, 0, 0, 0.45)',
      };
    }
    if (isMaker) {
      return {
        background: active ? '#FFF1EB' : '#FFFFFF',
        color: active ? '#C2410C' : '#181B20',
        border: `1px solid ${active ? '#FF5A1F' : '#C4C9D2'}`,
        boxShadow: `0 2px 0 ${active ? '#EA580C' : '#C4C9D2'}`,
        borderRadius: 8,
      };
    }
    return undefined;
  };

  const shortcutHintColor = isToybox
    ? '#475569'
    : isFieldcraft
      ? '#B7C2B9'
      : isMaker
        ? '#5B6270'
        : 'var(--xplore-text-muted)';

  const turnInBtnStyle: React.CSSProperties = isToybox
    ? {
        padding: '5px 11px',
        fontSize: 12.5,
        background: '#86EFAC',
        color: '#0F172A',
        border: '2px solid #1E293B',
        boxShadow: '2px 2px 0 #1E293B',
        borderRadius: 10,
      }
    : isFieldcraft
      ? {
          padding: '5px 11px',
          fontSize: 12.5,
          background: '#2D7A53',
          color: '#FBF9F3',
          border: '1px solid #4A9E72',
        }
      : isMaker
        ? {
            padding: '5px 11px',
            fontSize: 12.5,
            background: '#10B981',
            color: '#FFFFFF',
            border: '1px solid #047857',
            boxShadow: '0 2px 0 #047857',
          }
        : { padding: '5px 11px', fontSize: 12.5 };

  const paperStyle: React.CSSProperties = (() => {
    const base: React.CSSProperties = {
      flex: 1,
      minHeight: 0,
      overflowY: 'auto',
      padding: isToybox ? '22px 26px 28px 50px' : '22px 26px 28px',
      color: isFieldcraft ? '#1C2420' : isMaker ? '#181B20' : isToybox ? '#0F172A' : '#18181B',
      outline: isDragOver ? '3px dashed var(--xplore-semantic-ok)' : 'none',
      outlineOffset: -6,
    };

    if (paperMode === 'clean') {
      return {
        ...base,
        backgroundColor: isFieldcraft ? '#FBF9F3' : '#FFFFFF',
        backgroundImage: 'none',
      };
    }

    if (paperMode === 'grid') {
      return {
        ...base,
        backgroundColor: isFieldcraft ? '#FBF9F3' : '#FFFFFF',
        backgroundImage: 'radial-gradient(circle, rgba(24, 27, 32, 0.24) 1px, transparent 1.25px)',
        backgroundSize: '16px 16px',
        backgroundPosition: '8px 8px',
      };
    }

    if (isToybox) {
      return {
        ...base,
        backgroundColor: '#FFFDF7',
        backgroundImage: [
          'linear-gradient(to right, transparent 0px, transparent 37px, rgba(244, 63, 94, 0.44) 37px, rgba(244, 63, 94, 0.44) 39px, transparent 39px)',
          `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lineHeight - 1}px, rgba(56, 189, 248, 0.36) ${lineHeight - 1}px, rgba(56, 189, 248, 0.36) ${lineHeight}px)`,
        ].join(', '),
        backgroundPosition: '0 0, 0 22px',
      };
    }

    if (isFieldcraft) {
      return {
        ...base,
        backgroundColor: '#FBF9F3',
        backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lineHeight - 1}px, rgba(130, 122, 104, 0.24) ${lineHeight - 1}px, rgba(130, 122, 104, 0.24) ${lineHeight}px)`,
        backgroundPosition: '0 22px',
      };
    }

    if (isMaker) {
      return {
        ...base,
        backgroundColor: '#FFFFFF',
        backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lineHeight - 1}px, rgba(100, 116, 139, 0.22) ${lineHeight - 1}px, rgba(100, 116, 139, 0.22) ${lineHeight}px)`,
        backgroundPosition: '0 22px',
      };
    }

    return {
      ...base,
      backgroundColor: '#FAF7F0',
      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lineHeight - 1}px, rgba(168, 152, 124, 0.24) ${lineHeight - 1}px, rgba(168, 152, 124, 0.24) ${lineHeight}px)`,
      backgroundPosition: '0 22px',
    };
  })();

  const spokenHighlightBg = isToybox
    ? 'rgba(254, 240, 138, 0.78)'
    : isFieldcraft
      ? 'rgba(200, 125, 32, 0.22)'
      : isMaker
        ? 'rgba(255, 90, 31, 0.18)'
        : 'rgba(245, 158, 11, 0.28)';

  const spokenSpeakerColor = isFieldcraft ? '#B45309' : isMaker ? '#FF5A1F' : isToybox ? '#EA580C' : '#D97706';

  return (
    <div
      data-testid="story-writer"
      data-visual-theme={visualTheme}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        position: 'relative',
        background: 'var(--xplore-surface-window)',
        color: 'var(--xplore-text-primary)',
      }}
    >
      {/* Theme-Matched Keycap Toolbar (Mocks 16, 18, 19, 20) */}
      <div style={toolbarStyle}>
        {/* Authentic File Dropdown Menu (New / Open / Save / Save As) */}
        <div ref={fileMenuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            data-testid="writer-file-menu-btn"
            aria-haspopup="menu"
            aria-expanded={showFileMenu}
            className={`xploreos-keycap ${showFileMenu ? 'active' : ''}`}
            style={keycapThemeStyle(showFileMenu)}
            onClick={() => {
              uiSfx.clickThunk();
              setShowFileMenu((v) => !v);
            }}
          >
            <span>File</span>
            <ChevronDown size={13} />
          </button>

          {showFileMenu && (
            <div
              role="menu"
              data-testid="writer-file-menu-dropdown"
              className="xploreos-context-menu xploreos-save-sheet"
              style={{ position: 'absolute', top: 'calc(100% + 5px)', left: 0, width: 214, zIndex: 40 }}
            >
              <button
                type="button"
                role="menuitem"
                data-testid="writer-file-new"
                className="xploreos-context-item"
                onClick={handleNewDraft}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <FilePlus2 size={14} /> New Document
                </span>
                <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘N</span>
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="writer-file-open"
                className="xploreos-context-item"
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  onOpenFinder?.(saveFolder);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <FolderOpen size={14} /> Open from Finder…
                </span>
                <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘O</span>
              </button>
              <div className="xploreos-context-divider" />
              <button
                type="button"
                role="menuitem"
                data-testid="writer-file-save"
                className="xploreos-context-item"
                onClick={triggerSave}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Save size={14} /> Save
                </span>
                <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘S</span>
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="writer-file-save-as"
                className="xploreos-context-item"
                onClick={() => {
                  uiSfx.clickThunk();
                  openSaveDialog('save-as');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Save size={14} /> Save As…
                </span>
                <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⇧⌘S</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="writer-new-btn"
          className="xploreos-keycap"
          style={keycapThemeStyle(false)}
          onClick={handleNewDraft}
          title="New Document (⌘N)"
        >
          <FilePlus2 size={14} />
          <span>New</span>
        </button>

        <button
          type="button"
          data-testid="writer-save-btn"
          className={`xploreos-keycap ${activeKeyFlash === 'save' ? 'key-depressed' : ''}`}
          style={keycapThemeStyle(false)}
          onClick={triggerSave}
          title={hasSavedFile ? `Save ${savedFilename}.DOC (⌘S)` : 'Save Document… (⌘S)'}
        >
          <span style={{ color: shortcutHintColor, fontFamily: 'var(--xplore-font-mono)', fontSize: 12 }}>⌘S</span>
          <span>Save</span>
        </button>

        <button
          type="button"
          data-testid="writer-undo-btn"
          className={`xploreos-keycap ${activeKeyFlash === 'undo' ? 'key-depressed' : ''}`}
          style={keycapThemeStyle(false)}
          onClick={handleUndo}
          disabled={undoStack.length === 0}
        >
          <span style={{ color: shortcutHintColor, fontFamily: 'var(--xplore-font-mono)', fontSize: 12 }}>⌘Z</span>
          <span>Undo</span>
        </button>

        <button
          type="button"
          data-testid="writer-read-aloud-btn"
          className={`xploreos-keycap ${speakingSentenceIdx !== null ? 'active' : ''}`}
          style={keycapThemeStyle(speakingSentenceIdx !== null)}
          onClick={triggerReadAloud}
        >
          {speakingSentenceIdx !== null ? <Square size={13} /> : <Volume2 size={14} />}
          <span>{speakingSentenceIdx !== null ? 'Stop' : 'Read Aloud'}</span>
        </button>

        <button
          type="button"
          data-testid="writer-mic-btn"
          className={`xploreos-keycap ${writerListeningActive ? 'active' : ''}`}
          style={keycapThemeStyle(writerListeningActive)}
          onPointerDown={(e) => {
            e.preventDefault();
            if (isTalking) {
              void stopWriterDictation();
            } else {
              void startWriterDictation();
            }
          }}
          onPointerUp={() => {
            if (isTalking && Date.now() - talkStartedAtRef.current > 280) {
              void stopWriterDictation();
            }
          }}
          onPointerCancel={() => {
            if (isTalking) void stopWriterDictation();
          }}
          title="Hold to dictate into your story (or hold Right ⌘)"
        >
          <Mic size={14} color={writerListeningActive ? 'var(--xplore-semantic-ok)' : undefined} />
          <span>{writerListeningActive ? 'Listening...' : 'Hold to Talk'}</span>
        </button>

        <button
          type="button"
          className="xploreos-keycap"
          style={keycapThemeStyle(false)}
          onClick={() => {
            uiSfx.clickThunk();
            setFontSize((s) => {
              const steps = [paperFloor, paperFloor + 3, paperFloor + 6];
              const idx = steps.findIndex((v) => v >= s);
              return steps[(Math.max(idx, 0) + 1) % steps.length] ?? paperFloor;
            });
          }}
          title="Adjust text size"
        >
          A+
        </button>

        <button
          type="button"
          data-testid="writer-bold-btn"
          className={`xploreos-keycap ${docBold ? 'active' : ''}`}
          aria-pressed={docBold}
          style={keycapThemeStyle(docBold)}
          onClick={() => {
            uiSfx.clickThunk();
            setDocBold((v) => !v);
          }}
          title="Bold text"
        >
          <Bold size={13} />
        </button>

        <button
          type="button"
          data-testid="writer-italic-btn"
          className={`xploreos-keycap ${docItalic ? 'active' : ''}`}
          aria-pressed={docItalic}
          style={keycapThemeStyle(docItalic)}
          onClick={() => {
            uiSfx.clickThunk();
            setDocItalic((v) => !v);
          }}
          title="Italic text"
        >
          <Italic size={13} />
        </button>

        <button
          type="button"
          data-testid="writer-bullet-btn"
          className="xploreos-keycap"
          style={keycapThemeStyle(false)}
          onPointerDown={(e) => e.preventDefault()}
          onClick={insertBulletLine}
          title="Add bullet point"
        >
          <List size={13} />
        </button>

        <button
          type="button"
          data-testid="writer-align-btn"
          className={`xploreos-keycap ${docAlign === 'center' ? 'active' : ''}`}
          style={keycapThemeStyle(docAlign === 'center')}
          onClick={() => {
            uiSfx.clickThunk();
            setDocAlign((a) => (a === 'left' ? 'center' : 'left'));
          }}
          title="Toggle left/center alignment"
        >
          {docAlign === 'center' ? <AlignCenter size={13} /> : <AlignLeft size={13} />}
        </button>

        <button
          type="button"
          data-testid="writer-font-btn"
          className="xploreos-keycap"
          style={keycapThemeStyle(false)}
          onClick={() => {
            uiSfx.clickThunk();
            setDocFont((f) => (f === 'sans' ? 'serif' : f === 'serif' ? 'mono' : 'sans'));
          }}
          title="Cycle font style (Sans / Serif / Typewriter)"
        >
          {docFont === 'sans' ? 'Sans' : docFont === 'serif' ? 'Serif' : 'Mono'}
        </button>

        <button
          type="button"
          data-testid="writer-paper-grid-toggle"
          className={`xploreos-keycap ${paperMode !== 'lined' ? 'active' : ''}`}
          style={keycapThemeStyle(paperMode !== 'lined')}
          onClick={() => {
            uiSfx.clickThunk();
            setPaperMode((m) => (m === 'lined' ? 'clean' : m === 'clean' ? 'grid' : 'lined'));
          }}
          title="Switch page style (Lined / Clean Doc Page / Dot Grid)"
        >
          {paperMode === 'grid' ? <Grid3x3 size={13} /> : <AlignLeft size={13} />}
          <span>{paperMode === 'clean' ? 'Page' : paperMode === 'grid' ? 'Grid' : 'Lined'}</span>
        </button>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginLeft: 4 }}>
          {INK_SWATCHES.map((ink) => (
            <button
              key={ink.name}
              type="button"
              aria-label={`Ink ${ink.name}`}
              onClick={() => {
                uiSfx.clickThunk();
                setInkColor(ink.color);
              }}
              style={{
                width: 16,
                height: 16,
                borderRadius: '50%',
                background: ink.color,
                border:
                  inkColor === ink.color
                    ? `2px solid ${isMaker ? '#FF5A1F' : isFieldcraft ? '#C87D20' : '#F59E0B'}`
                    : `1.5px solid ${isToybox || isMaker ? 'rgba(15, 23, 42, 0.3)' : 'rgba(255, 255, 255, 0.45)'}`,
                cursor: 'pointer',
              }}
            />
          ))}
        </div>

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            data-testid="writer-compass-seed-btn"
            className={`xploreos-keycap ${marginSeed && marginExpanded ? 'active' : ''}`}
            style={keycapThemeStyle(Boolean(marginSeed && marginExpanded))}
            disabled={seedBusy}
            onClick={() => void handleRequestMarginSeed()}
            title={
              mcpLive
                ? `Ask ${companionName} for a curiosity question & spelling helper bank`
                : `Get a story spark & spelling helper words from ${companionName}`
            }
          >
            <XploreLogo variant="compass" size={15} alt="" />
            <span>{seedBusy ? 'Sparking…' : 'Story Seed'}</span>
          </button>

          <button
            type="button"
            className="xploreos-keycap"
            style={keycapThemeStyle(showArtDrawer)}
            onClick={() => {
              uiSfx.clickThunk();
              setShowArtDrawer((s) => !s);
            }}
            title="Toggle My Art drawer"
          >
            <ImageIcon size={14} />
            <span>Art</span>
          </button>

          <button
            type="button"
            data-testid="writer-turn-in-btn"
            className="xploreos-pill-btn xploreos-pill-green"
            style={turnInBtnStyle}
            onClick={() => {
              uiSfx.clickThunk();
              const cleanTitle = title.trim() || 'MY_STORY';
              void onSave(saveFolder, cleanTitle, `${cleanTitle}\n\n${body}`).then(async (result) => {
                const turned = await turnInWork({
                  tool: 'story-writer',
                  title: cleanTitle,
                  subject: 'writing',
                  folder: result.ok ? saveFolder : undefined,
                  filename: result.ok ? result.savedName : undefined,
                  bodyText: `${cleanTitle}\n\n${body}`,
                });
                onNotify?.(turned.ok ? 'Turned in for a grown-up.' : turned.error ?? 'Could not turn that in.');
              });
            }}
          >
            <Send size={12} />
            Turn In
          </button>
        </div>
      </div>

      {/* Optional Writing Quest / Save Toast */}
      {activePrompt && activePrompt.nonce !== promptDismissedNonce && (
        <div
          data-testid="writing-prompt-banner"
          style={{
            padding: '8px 14px',
            background: 'var(--xplore-surface-tile)',
            borderBottom: '1px solid var(--xplore-semantic-warn)',
            color: 'var(--xplore-text-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            fontSize: 13,
          }}
        >
          <span>
            <strong style={{ color: 'var(--xplore-semantic-warn)' }}>
              Story Quest (+{activePrompt.rewardCoins} Coins):
            </strong>{' '}
            {activePrompt.title} — {activePrompt.prompt}
          </span>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="xploreos-pill-btn xploreos-pill-amber"
              style={{ padding: '3px 9px', fontSize: 12 }}
              onClick={() => {
                setTitle(activePrompt.title.toUpperCase());
              }}
            >
              Use Title
            </button>
            <button
              type="button"
              className="xploreos-menu-item"
              onClick={() => setPromptDismissedNonce(activePrompt.nonce)}
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {saveFeedback && (
        <div
          data-testid="writer-save-feedback"
          style={{
            padding: '6px 14px',
            background: 'var(--xplore-surface-tile)',
            borderBottom: '1px solid var(--xplore-border-hairline)',
            color: saveFeedback.kind === 'bonus' ? 'var(--xplore-semantic-ok)' : 'var(--xplore-accent-cyan)',
            fontSize: 12.5,
            fontWeight: 600,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{saveFeedback.text}</span>
          <button
            type="button"
            onClick={() => setSaveFeedback(null)}
            style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer' }}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Main Split: Theme-Matched Paper Sheet + Optional Art Drawer */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div
          className="xploreos-ivory-paper"
          data-paper-mode={isMaker ? paperMode : 'lined'}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            const artUrl = e.dataTransfer.getData('text/xploreos-art-url');
            const artName = e.dataTransfer.getData('text/xploreos-art-name') || 'drawing.png';
            if (artUrl) {
              uiSfx.coinMintFanfare();
              setDroppedImages((prev) => [...prev, { src: resolveLoopbackUrl(artUrl), name: artName }]);
            }
          }}
          style={paperStyle}
        >
          {/* Story Title */}
          <input
            aria-label="Story Title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
            }}
            className="xploreos-story-input"
            style={{
              width: '100%',
              border: 'none',
              background: 'transparent',
              fontSize: Math.min(28, fontSize + 4),
              fontWeight: 800,
              letterSpacing: '0.02em',
              textAlign: docAlign,
              color: isFieldcraft ? '#1C2420' : isMaker ? '#181B20' : '#1E293B',
              outline: 'none',
              marginBottom: 14,
              fontFamily: docFontFamily,
            }}
          />

          {/* Flow container so dragged .PNG illustrations sit cleanly on the right like Mocks 16 & 19 */}
          <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 260px', minWidth: 0 }}>
              {speakingSentenceIdx !== null ? (
                <div style={{ fontSize, lineHeight: `${lineHeight}px`, color: inkColor, fontWeight: 500 }}>
                  {sentences.map((sentence, idx) => {
                    const active = idx === speakingSentenceIdx;
                    return (
                      <span
                        key={idx}
                        data-highlighted={active ? 'true' : 'false'}
                        style={{
                          background: active ? spokenHighlightBg : 'transparent',
                          borderRadius: 6,
                          padding: active ? '2px 5px' : 0,
                          marginRight: 4,
                        }}
                      >
                        {sentence}
                        {active && (
                          <Volume2
                            size={15}
                            color={spokenSpeakerColor}
                            style={{ display: 'inline', verticalAlign: 'middle', marginLeft: 5 }}
                          />
                        )}
                      </span>
                    );
                  })}
                </div>
              ) : (
                <textarea
                  ref={bodyTextareaRef}
                  data-testid="story-writer-body"
                  aria-label="Story Body"
                  value={body}
                  onChange={(e) => handleBodyChange(e.target.value)}
                  placeholder="Write your story here... Drag artwork from Finder — My Art right onto this page, or hold Right ⌘ to dictate!"
                  className="xploreos-story-input"
                  rows={9}
                  style={{
                    width: '100%',
                    minHeight: 240,
                    border: 'none',
                    background: 'transparent',
                    fontSize,
                    lineHeight: `${lineHeight}px`,
                    color: inkColor,
                    fontWeight: docBold ? 700 : 500,
                    fontStyle: docItalic ? 'italic' : 'normal',
                    textAlign: docAlign,
                    outline: 'none',
                    resize: 'none',
                    fontFamily: docFontFamily,
                  }}
                />
              )}
            </div>

            {(marginSeed || droppedImages.length > 0) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: marginSeed ? 210 : 172, flexShrink: 0 }}>
                {marginSeed && (
                  <aside
                    data-testid="writer-margin-seed-card"
                    aria-label={`${companionName} Margin Seed`}
                    style={{
                      background: isToybox ? '#FEF9C3' : isFieldcraft ? '#F3ECDC' : isMaker ? '#F4F6FA' : '#FFFBEB',
                      color: '#18181B',
                      border: isToybox ? '2px solid #1E293B' : '1px solid rgba(217, 119, 6, 0.45)',
                      borderRadius: 12,
                      padding: '10px 11px',
                      boxShadow: isToybox ? '3px 3px 0 #1E293B' : '0 4px 12px rgba(24, 24, 27, 0.08)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#0F172A' }}>
                        <XploreLogo variant="compass" size={18} alt="" />
                        <span>{companionName}&apos;s Seed</span>
                      </span>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                        <button
                          type="button"
                          data-testid="writer-margin-seed-toggle"
                          aria-expanded={marginExpanded}
                          aria-label={marginExpanded ? 'Collapse margin seed' : 'Expand margin seed'}
                          onClick={() => {
                            uiSfx.clickThunk();
                            setMarginExpanded((v) => !v);
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#52525B',
                            cursor: 'pointer',
                            padding: 2,
                            display: 'grid',
                            placeItems: 'center',
                          }}
                        >
                          {marginExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                        <button
                          type="button"
                          aria-label="Dismiss margin seed"
                          onClick={() => setMarginSeed(null)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#52525B',
                            cursor: 'pointer',
                            padding: 2,
                            display: 'grid',
                            placeItems: 'center',
                          }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>

                    {marginExpanded && (
                      <>
                        <p
                          data-testid="writer-margin-seed-question"
                          style={{
                            margin: 0,
                            fontSize: 12.5,
                            lineHeight: 1.42,
                            fontWeight: 600,
                            color: '#1E293B',
                          }}
                        >
                          {marginSeed.question}
                        </p>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              letterSpacing: '0.04em',
                              textTransform: 'uppercase',
                              color: '#64748B',
                            }}
                          >
                            Spelling Helper Bank
                          </span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                            {marginSeed.wordBank.map((word, idx) => (
                              <button
                                key={`${word}-${idx}`}
                                type="button"
                                data-testid={`writer-word-bank-chip-${idx}`}
                                onPointerDown={(e) => e.preventDefault()}
                                onClick={() => insertWordBankChip(word)}
                                style={{
                                  padding: '4px 9px',
                                  borderRadius: 999,
                                  border: isToybox ? '1.5px solid #1E293B' : '1px solid #D97706',
                                  background: '#FFFFFF',
                                  color: '#0F172A',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  boxShadow: isToybox ? '1.5px 1.5px 0 #1E293B' : 'none',
                                }}
                                title={`Insert "${word}" into your story`}
                              >
                                + {word}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => {
                              uiSfx.clickThunk();
                              void speakText(marginSeed.question);
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '3px 7px',
                              borderRadius: 7,
                              border: '1px solid rgba(15, 23, 42, 0.16)',
                              background: '#FFFFFF',
                              color: '#334155',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <Volume2 size={12} /> Hear Question
                          </button>
                          {marginSeed.displayTag && (
                            <code
                              style={{
                                fontSize: 9.5,
                                fontFamily: 'var(--xplore-font-mono)',
                                color: '#9A5B0B',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                maxWidth: 96,
                              }}
                              title={marginSeed.displayTag}
                            >
                              {marginSeed.displayTag}
                            </code>
                          )}
                        </div>
                      </>
                    )}
                  </aside>
                )}

                {droppedImages.map((img, idx) => (
                  <figure
                    key={`${img.name}-${idx}`}
                    style={{
                      margin: 0,
                      position: 'relative',
                      background: '#FFFFFF',
                      border: isToybox ? '2px solid #1E293B' : '1px solid rgba(24, 24, 27, 0.14)',
                      borderRadius: 12,
                      padding: 6,
                      boxShadow: isToybox ? '3px 3px 0 #1E293B' : '0 6px 16px rgba(24, 24, 27, 0.08)',
                    }}
                  >
                    <img
                      src={img.src}
                      alt={img.name}
                      width={160}
                      height={146}
                      decoding="async"
                      style={{ width: '100%', height: 146, objectFit: 'cover', borderRadius: 8, display: 'block' }}
                    />
                    <figcaption
                      style={{
                        marginTop: 5,
                        fontSize: 11.5,
                        color: '#52525B',
                        textAlign: 'center',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {img.name}
                    </figcaption>
                    <button
                      type="button"
                      aria-label="Remove illustration"
                      onClick={() => setDroppedImages((prev) => prev.filter((_, i) => i !== idx))}
                      style={{
                        position: 'absolute',
                        top: -7,
                        right: -7,
                        width: 22,
                        height: 22,
                        borderRadius: '50%',
                        border: '1.5px solid #FAF7F0',
                        background: '#18181B',
                        color: '#F3F4F6',
                        display: 'grid',
                        placeItems: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <X size={11} />
                    </button>
                  </figure>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Collapsible Theme-Matched My Art Drawer */}
        {showArtDrawer && (
          <aside
            style={{
              width: 158,
              flexShrink: 0,
              background: 'var(--xplore-surface-elevated)',
              borderLeft: '1px solid var(--xplore-border-hairline)',
              color: 'var(--xplore-text-primary)',
              padding: 10,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--xplore-text-muted)', textTransform: 'uppercase' }}>
              My Art
            </div>
            {artGallery.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--xplore-text-muted)' }}>Drag .png files from Finder onto your story!</div>
            ) : (
              artGallery.map((art) => {
                const src = resolveLoopbackUrl(art.previewImageUrl);
                return (
                  <button
                    key={art.name}
                    type="button"
                    className="xploreos-finder-card"
                    style={{ padding: 6, gap: 5 }}
                    onClick={() => {
                      uiSfx.clickThunk();
                      if (src) setDroppedImages((prev) => [...prev, { src, name: art.name }]);
                    }}
                  >
                    <img
                      src={src}
                      alt={art.name}
                      width={124}
                      height={64}
                      decoding="async"
                      style={{ width: '100%', height: 64, objectFit: 'cover', borderRadius: 7 }}
                    />
                    <span style={{ fontSize: 11.5, wordBreak: 'break-all' }}>{art.name}</span>
                  </button>
                );
              })
            )}
          </aside>
        )}
      </div>

      {/* Word-Style Document Status Bar */}
      <div
        data-testid="writer-status-bar"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '5px 14px',
          background: 'var(--xplore-surface-titlebar)',
          borderTop: '1px solid var(--xplore-border-hairline)',
          fontSize: 11.5,
          color: 'var(--xplore-text-muted)',
          flexShrink: 0,
        }}
      >
        <span>
          {wordCount} {wordCount === 1 ? 'word' : 'words'} · {sentences.length}{' '}
          {sentences.length === 1 ? 'sentence' : 'sentences'}
        </span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span>Folder:</span>
          {(['My Stories', 'School'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                uiSfx.clickThunk();
                setSaveFolder(f);
              }}
              style={{
                border: '1px solid var(--xplore-border-hairline)',
                borderRadius: 999,
                padding: '1px 8px',
                fontSize: 11,
                fontWeight: saveFolder === f ? 700 : 500,
                background: saveFolder === f ? 'var(--xplore-accent, #38BDF8)' : 'transparent',
                color: saveFolder === f ? '#0F172A' : 'var(--xplore-text-secondary)',
                cursor: 'pointer',
              }}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Classic OS Save Document Dialog Window */}
      <SaveFileDialog
        open={showSaveSheet}
        mode={saveDialogMode}
        kind="doc"
        visualTheme={visualTheme}
        initialFilename={sheetFilename}
        initialFolder={saveFolder}
        onCancel={() => setShowSaveSheet(false)}
        onConfirm={performSave}
      />
    </div>
  );
});

StoryWriter.displayName = 'StoryWriter';
