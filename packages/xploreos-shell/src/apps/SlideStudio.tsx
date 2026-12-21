import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_VISUAL_THEME,
  type DeskFileEntry,
  type DictationState,
  type VisualTheme,
} from '@xploreos/shared';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  FilePlus2,
  FolderOpen,
  Image as ImageIcon,
  LayoutTemplate,
  List,
  Mic,
  Play,
  Plus,
  Presentation,
  Save,
  Send,
  Sparkles,
  Square,
  Trash2,
  Type,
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
  type SlideDeckSaveResult,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import { SaveFileDialog, type SaveableDeskFolder } from '../components/SaveFileDialog';
import type { OfficeFileActionCommand } from './StoryWriter';

export type SlideLayout = 'title' | 'bullets' | 'picture' | 'fact';
export type SlideDeckThemeId = 'sky' | 'sunny' | 'forest' | 'space' | 'maker';

export interface SlideCard {
  id: string;
  layout: SlideLayout;
  title: string;
  body: string;
  imageUrl?: string;
  imageName?: string;
}

export interface SlideDeckDocument {
  version: 1;
  title: string;
  themeId: SlideDeckThemeId;
  slides: SlideCard[];
}

export interface ExternalSlideDeck {
  filename: string;
  folder: 'My Stories' | 'School';
  deck: SlideDeckDocument;
  nonce: number;
}

interface DeckThemePalette {
  id: SlideDeckThemeId;
  label: string;
  bg: string;
  accent: string;
  titleColor: string;
  bodyColor: string;
  badgeBg: string;
  badgeInk: string;
  swatch: string;
}

const DECK_THEMES: Record<SlideDeckThemeId, DeckThemePalette> = {
  sky: {
    id: 'sky',
    label: 'Sky Explorer',
    bg: 'linear-gradient(145deg, #F0F9FF 0%, #E0F2FE 58%, #BAE6FD 100%)',
    accent: '#0284C7',
    titleColor: '#0C4A6E',
    bodyColor: '#1E293B',
    badgeBg: '#0284C7',
    badgeInk: '#FFFFFF',
    swatch: '#38BDF8',
  },
  sunny: {
    id: 'sunny',
    label: 'Sunny Toybox',
    bg: 'linear-gradient(145deg, #FFFBEB 0%, #FEF3C7 55%, #FDE68A 100%)',
    accent: '#EA580C',
    titleColor: '#7C2D12',
    bodyColor: '#1E293B',
    badgeBg: '#EA580C',
    badgeInk: '#FFFFFF',
    swatch: '#F97316',
  },
  forest: {
    id: 'forest',
    label: 'Fieldbook',
    bg: 'linear-gradient(145deg, #F4F9F4 0%, #DCFCE7 60%, #BBF7D0 100%)',
    accent: '#15803D',
    titleColor: '#14532D',
    bodyColor: '#1F2937',
    badgeBg: '#15803D',
    badgeInk: '#FFFFFF',
    swatch: '#10B981',
  },
  space: {
    id: 'space',
    label: 'Starlight',
    bg: 'linear-gradient(145deg, #0F172A 0%, #1E1B4B 55%, #312E81 100%)',
    accent: '#38BDF8',
    titleColor: '#F8FAFC',
    bodyColor: '#E2E8F0',
    badgeBg: '#38BDF8',
    badgeInk: '#0F172A',
    swatch: '#6366F1',
  },
  maker: {
    id: 'maker',
    label: 'Blueprint',
    bg: 'linear-gradient(145deg, #FFFFFF 0%, #F1F5F9 65%, #E2E8F0 100%)',
    accent: '#2563EB',
    titleColor: '#0F172A',
    bodyColor: '#334155',
    badgeBg: '#2563EB',
    badgeInk: '#FFFFFF',
    swatch: '#2563EB',
  },
};

const DECK_THEME_LIST: DeckThemePalette[] = Object.values(DECK_THEMES);

const LAYOUT_OPTIONS: Array<{ id: SlideLayout; label: string; icon: React.ReactNode }> = [
  { id: 'title', label: 'Title', icon: <Type size={13} /> },
  { id: 'bullets', label: 'Bullets', icon: <List size={13} /> },
  { id: 'picture', label: 'Picture', icon: <ImageIcon size={13} /> },
  { id: 'fact', label: 'Big Fact', icon: <Sparkles size={13} /> },
];

function makeId(): string {
  return `s-${Math.random().toString(36).slice(2, 9)}`;
}

export function createStarterDeck(): SlideDeckDocument {
  return {
    version: 1,
    title: 'MY SPACE PRESENTATION',
    themeId: 'sky',
    slides: [
      {
        id: 'slide-1',
        layout: 'title',
        title: 'Exploring Saturn!',
        body: 'By Explorer · A School Presentation',
      },
      {
        id: 'slide-2',
        layout: 'bullets',
        title: '3 Cool Facts About Saturn',
        body: '• Saturn has dazzling rings made of ice and rock\n• It is the second biggest planet in our solar system\n• Saturn is so light it could float in a giant bathtub!',
      },
      {
        id: 'slide-3',
        layout: 'picture',
        title: 'Our Rocket Ship',
        body: 'Click Art in the toolbar to drop one of your drawings right onto this slide!',
      },
    ],
  };
}

export function parseSlideDeckJson(raw: string, fallbackTitle = 'MY SLIDES'): SlideDeckDocument {
  try {
    const parsed = JSON.parse(raw) as Partial<SlideDeckDocument>;
    const themeId: SlideDeckThemeId =
      parsed.themeId && parsed.themeId in DECK_THEMES ? parsed.themeId : 'sky';
    const slides: SlideCard[] = Array.isArray(parsed.slides)
      ? parsed.slides
          .filter((s): s is SlideCard => Boolean(s && typeof s === 'object'))
          .map((s, idx) => ({
            id: typeof s.id === 'string' && s.id.trim() ? s.id : `slide-${idx + 1}`,
            layout:
              s.layout === 'title' || s.layout === 'bullets' || s.layout === 'picture' || s.layout === 'fact'
                ? s.layout
                : 'bullets',
            title: typeof s.title === 'string' ? s.title : '',
            body: typeof s.body === 'string' ? s.body : '',
            ...(typeof s.imageUrl === 'string' && s.imageUrl.trim() ? { imageUrl: s.imageUrl.trim() } : {}),
            ...(typeof s.imageName === 'string' && s.imageName.trim() ? { imageName: s.imageName.trim() } : {}),
          }))
      : [];
    if (slides.length === 0) {
      return createStarterDeck();
    }
    return {
      version: 1,
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : fallbackTitle,
      themeId,
      slides,
    };
  } catch {
    return {
      ...createStarterDeck(),
      title: fallbackTitle,
    };
  }
}

export function deckToPlainOutline(deck: SlideDeckDocument): string {
  return [
    deck.title,
    '',
    ...deck.slides.flatMap((slide, idx) => [
      `Slide ${idx + 1}: ${slide.title || 'Untitled Slide'}`,
      slide.body || '',
      '',
    ]),
  ].join('\n');
}

export interface SlideStudioProps {
  visualTheme?: VisualTheme;
  focused?: boolean;
  externalDeck?: ExternalSlideDeck | null;
  fileActionCommand?: OfficeFileActionCommand | null;
  artRefreshNonce?: number;
  dictation?: DictationState;
  onDictationTranscript?: (text: string, transcriptId?: string, preferredTarget?: HTMLElement | null) => void;
  onTitleChange?: (title: string) => void;
  onOpenFinder?: (folder: SaveableDeskFolder) => void;
  onSave: (folder: 'My Stories' | 'School', filename: string, deckJson: string) => Promise<SlideDeckSaveResult>;
  onNotify?: (msg: string) => void;
}

export const SlideStudio: React.FC<SlideStudioProps> = React.memo(({
  visualTheme = DEFAULT_VISUAL_THEME,
  focused = true,
  externalDeck = null,
  fileActionCommand = null,
  artRefreshNonce = 0,
  dictation,
  onDictationTranscript,
  onTitleChange,
  onOpenFinder,
  onSave,
  onNotify,
}) => {
  const [deck, setDeck] = useState<SlideDeckDocument>(() => createStarterDeck());
  const [activeIdx, setActiveIdx] = useState(0);
  const [saveFolder, setSaveFolder] = useState<SaveableDeskFolder>('School');
  const [hasSavedFile, setHasSavedFile] = useState(false);
  const [savedFilename, setSavedFilename] = useState('MY_SPACE_PRESENTATION');
  const [showSaveSheet, setShowSaveSheet] = useState(false);
  const [saveDialogMode, setSaveDialogMode] = useState<'save' | 'save-as'>('save');
  const [sheetFilename, setSheetFilename] = useState('MY_SPACE_PRESENTATION');
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ kind: 'bonus' | 'saved'; text: string } | null>(null);
  const [showArtDrawer, setShowArtDrawer] = useState(false);
  const [artGallery, setArtGallery] = useState<DeskFileEntry[]>([]);
  const [presenting, setPresenting] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [isTalking, setIsTalking] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const talkStartedAtRef = useRef<number>(0);
  const bodyInputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileMenuRef = useRef<HTMLDivElement | null>(null);
  const lastFileActionNonceRef = useRef<number>(0);

  const safeIdx = Math.max(0, Math.min(activeIdx, deck.slides.length - 1));
  const activeSlide = deck.slides[safeIdx] ?? deck.slides[0];
  const palette = DECK_THEMES[deck.themeId] ?? DECK_THEMES.sky;

  useEffect(() => {
    onTitleChange?.(deck.title.trim() || 'Untitled Presentation');
  }, [deck.title, onTitleChange]);

  useEffect(() => {
    if (!externalDeck) return;
    setDeck(externalDeck.deck);
    setActiveIdx(0);
    setSaveFolder(externalDeck.folder);
    const stem = externalDeck.filename.replace(/\.deck$/i, '');
    setSavedFilename(stem);
    setSheetFilename(stem);
    setHasSavedFile(true);
    setShowSaveSheet(false);
    setShowFileMenu(false);
    setPresenting(false);
    setSaveFeedback({ kind: 'saved', text: `Opened ${externalDeck.filename}` });
  }, [externalDeck]);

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

  useEffect(() => {
    void fetchDeskFiles('My Art').then(({ files }) => {
      setArtGallery(files.filter((f) => f.extension === '.PNG'));
    });
  }, [artRefreshNonce]);

  useEffect(() => () => stopAllSpeech(), []);

  useEffect(() => {
    if (isTalking && dictation && (dictation.status === 'idle' || dictation.status === 'injected' || dictation.status === 'error')) {
      setIsTalking(false);
    }
  }, [dictation, isTalking]);

  const listeningActive = isTalking || (focused && dictation?.status === 'listening');

  const stopSlideDictation = useCallback(async () => {
    if (!isTalking) return;
    setIsTalking(false);
    const res = await stopDictation();
    if (res.ok && res.text?.trim() && onDictationTranscript) {
      onDictationTranscript(res.text.trim(), res.transcriptId, bodyInputRef.current);
    }
  }, [isTalking, onDictationTranscript]);

  const startSlideDictation = useCallback(async () => {
    if (isTalking) {
      void stopSlideDictation();
      return;
    }
    talkStartedAtRef.current = Date.now();
    setIsTalking(true);
    const res = await startDictation();
    if (!res.ok || res.offline) {
      setIsTalking(false);
      onNotify?.('Local dictation unavailable — hold Right ⌘ or type.');
    }
  }, [isTalking, onNotify, stopSlideDictation]);

  const updateActiveSlide = useCallback(
    (patch: Partial<SlideCard>) => {
      setDeck((prev) => ({
        ...prev,
        slides: prev.slides.map((s, i) => (i === safeIdx ? { ...s, ...patch } : s)),
      }));
    },
    [safeIdx]
  );

  const handleAddSlide = useCallback(
    (layout: SlideLayout = 'bullets') => {
      uiSfx.clickThunk();
      const next: SlideCard = {
        id: makeId(),
        layout,
        title: layout === 'title' ? 'New Section' : layout === 'fact' ? 'Amazing Fact!' : 'New Slide',
        body:
          layout === 'bullets'
            ? '• First idea\n• Second idea'
            : layout === 'picture'
              ? 'Write a caption for your drawing!'
              : 'Add your words here...',
      };
      setDeck((prev) => {
        const nextSlides = [...prev.slides];
        nextSlides.splice(safeIdx + 1, 0, next);
        return { ...prev, slides: nextSlides };
      });
      setActiveIdx(safeIdx + 1);
    },
    [safeIdx]
  );

  const handleDuplicateSlide = useCallback(
    (idx: number) => {
      uiSfx.clickThunk();
      setDeck((prev) => {
        const src = prev.slides[idx];
        if (!src) return prev;
        const copy: SlideCard = { ...src, id: makeId() };
        const nextSlides = [...prev.slides];
        nextSlides.splice(idx + 1, 0, copy);
        return { ...prev, slides: nextSlides };
      });
      setActiveIdx(idx + 1);
    },
    []
  );

  const handleDeleteSlide = useCallback((idx: number) => {
    uiSfx.clickThunk();
    setDeck((prev) => {
      if (prev.slides.length <= 1) return prev;
      const nextSlides = prev.slides.filter((_, i) => i !== idx);
      return { ...prev, slides: nextSlides };
    });
    setActiveIdx((cur) => Math.max(0, Math.min(cur, idx > 0 ? idx - 1 : 0)));
  }, []);

  const handleMoveSlide = useCallback((idx: number, dir: -1 | 1) => {
    uiSfx.clickThunk();
    setDeck((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.slides.length) return prev;
      const nextSlides = [...prev.slides];
      const [moved] = nextSlides.splice(idx, 1);
      nextSlides.splice(target, 0, moved);
      return { ...prev, slides: nextSlides };
    });
    setActiveIdx((cur) => (cur === idx ? idx + dir : cur));
  }, []);

  const performSave = useCallback(
    async (folder: SaveableDeskFolder, rawName: string) => {
      const cleanName = rawName.trim() || 'MY_SLIDES';
      const nextDeck: SlideDeckDocument = { ...deck, title: cleanName };
      setSaveFolder(folder);
      setSavedFilename(cleanName);
      setSheetFilename(cleanName);
      setDeck(nextDeck);
      setHasSavedFile(true);
      setShowSaveSheet(false);
      const result = await onSave(folder, cleanName, JSON.stringify(nextDeck, null, 2));
      if (result.bonusAwarded) {
        uiSfx.coinMintFanfare();
        const msg = `Saved ${result.savedName} · +10 Coins Creator Bonus`;
        setSaveFeedback({ kind: 'bonus', text: msg });
        onNotify?.(msg);
      } else {
        const msg = `Saved ${result.savedName} in ${folder}`;
        setSaveFeedback({ kind: 'saved', text: msg });
        onNotify?.(msg);
      }
      return result;
    },
    [deck, onNotify, onSave]
  );

  const openSaveDialog = useCallback(
    (mode: 'save' | 'save-as') => {
      setShowFileMenu(false);
      setSaveDialogMode(mode);
      const suggested =
        hasSavedFile && savedFilename.trim()
          ? savedFilename
          : deck.title.trim() && deck.title.trim().toUpperCase() !== 'UNTITLED PRESENTATION'
            ? deck.title.trim()
            : '';
      setSheetFilename(suggested);
      setShowSaveSheet(true);
    },
    [deck.title, hasSavedFile, savedFilename]
  );

  const triggerSave = useCallback(() => {
    uiSfx.clickThunk();
    setShowFileMenu(false);
    if (!hasSavedFile || !savedFilename.trim()) {
      openSaveDialog('save');
    } else {
      void performSave(saveFolder, savedFilename);
    }
  }, [hasSavedFile, openSaveDialog, performSave, saveFolder, savedFilename]);

  const handleNewDeck = useCallback(() => {
    uiSfx.clickThunk();
    setShowFileMenu(false);
    stopAllSpeech();
    setPresenting(false);
    setDeck((prev) => ({
      version: 1,
      title: 'UNTITLED PRESENTATION',
      themeId: prev.themeId,
      slides: [
        {
          id: makeId(),
          layout: 'title',
          title: 'My New Presentation',
          body: 'By Explorer',
        },
      ],
    }));
    setActiveIdx(0);
    setHasSavedFile(false);
    setSavedFilename('');
    setSheetFilename('');
    setShowSaveSheet(false);
    setSaveFeedback(null);
  }, []);

  useEffect(() => {
    if (!fileActionCommand || fileActionCommand.nonce === lastFileActionNonceRef.current) return;
    lastFileActionNonceRef.current = fileActionCommand.nonce;
    if (fileActionCommand.action === 'new') {
      handleNewDeck();
    } else if (fileActionCommand.action === 'save') {
      triggerSave();
    } else if (fileActionCommand.action === 'save-as') {
      uiSfx.clickThunk();
      openSaveDialog('save-as');
    }
  }, [fileActionCommand, handleNewDeck, openSaveDialog, triggerSave]);

  const handleReadSlide = useCallback(() => {
    uiSfx.clickThunk();
    if (speaking) {
      stopAllSpeech();
      setSpeaking(false);
      return;
    }
    const text = `${activeSlide.title}. ${activeSlide.body.replace(/•/g, '')}`.trim();
    if (!text) return;
    setSpeaking(true);
    void speakText(text, { onEnd: () => setSpeaking(false) });
  }, [activeSlide.body, activeSlide.title, speaking]);

  useEffect(() => {
    if (!focused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewDeck();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (e.shiftKey) {
          uiSfx.clickThunk();
          openSaveDialog('save-as');
        } else {
          triggerSave();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        onOpenFinder?.(saveFolder);
        return;
      }
      if (!presenting) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        stopAllSpeech();
        setSpeaking(false);
        setPresenting(false);
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        setActiveIdx((i) => Math.min(deck.slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setActiveIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deck.slides.length, focused, handleNewDeck, onOpenFinder, openSaveDialog, presenting, saveFolder, triggerSave]);

  const isToybox = visualTheme === 'toybox';
  const isFieldcraft = visualTheme === 'fieldcraft';
  const isMaker = visualTheme === 'maker';

  const bulletLines = useMemo(
    () =>
      activeSlide.body
        .split(/\r?\n/)
        .map((line) => line.replace(/^\s*[-*•]\s*/, '').trim())
        .filter(Boolean),
    [activeSlide.body]
  );

  const attachArtToSlide = useCallback(
    (artUrl: string, artName: string) => {
      uiSfx.coinMintFanfare();
      updateActiveSlide({
        imageUrl: resolveLoopbackUrl(artUrl),
        imageName: artName,
        ...(activeSlide.layout === 'title' ? { layout: 'picture' } : {}),
      });
    },
    [activeSlide.layout, updateActiveSlide]
  );

  return (
    <div
      data-testid="slide-studio"
      data-visual-theme={visualTheme}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        position: 'relative',
        background: 'var(--xplore-surface-window)',
        color: 'var(--xplore-text-primary)',
        overflow: 'hidden',
      }}
    >
      {/* PowerPoint-Style Top Ribbon */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '8px 10px',
          background: isToybox
            ? '#FFFBEB'
            : isFieldcraft
              ? '#1C2A24'
              : isMaker
                ? '#E5E8EE'
                : 'var(--xplore-surface-titlebar)',
          borderBottom: isToybox ? '2px solid #1E293B' : '1px solid var(--xplore-border-hairline)',
          flexWrap: 'wrap',
          flexShrink: 0,
        }}
      >
        {/* Authentic File Dropdown Menu (New / Open / Save / Save As) */}
        <div ref={fileMenuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            data-testid="slides-file-menu-btn"
            aria-haspopup="menu"
            aria-expanded={showFileMenu}
            className={`xploreos-keycap ${showFileMenu ? 'active' : ''}`}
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
              data-testid="slides-file-menu-dropdown"
              className="xploreos-context-menu xploreos-save-sheet"
              style={{ position: 'absolute', top: 'calc(100% + 5px)', left: 0, width: 222, zIndex: 40 }}
            >
              <button
                type="button"
                role="menuitem"
                data-testid="slides-file-new"
                className="xploreos-context-item"
                onClick={handleNewDeck}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <FilePlus2 size={14} /> New Presentation
                </span>
                <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘N</span>
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="slides-file-open"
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
                data-testid="slides-file-save"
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
                data-testid="slides-file-save-as"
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
          data-testid="slides-new-deck-btn"
          className="xploreos-keycap"
          onClick={handleNewDeck}
          title="New Presentation (⌘N)"
        >
          <FilePlus2 size={14} />
          <span>New</span>
        </button>

        <button
          type="button"
          data-testid="slides-save-btn"
          className="xploreos-keycap"
          onClick={triggerSave}
          title={hasSavedFile ? `Save ${savedFilename}.DECK (⌘S)` : 'Save Presentation… (⌘S)'}
        >
          <span style={{ fontFamily: 'var(--xplore-font-mono)', fontSize: 11.5, opacity: 0.7 }}>⌘S</span>
          <span>Save</span>
        </button>

        <button
          type="button"
          data-testid="slides-add-btn"
          className="xploreos-keycap"
          onClick={() => handleAddSlide('bullets')}
        >
          <Plus size={14} />
          <span>New Slide</span>
        </button>

        {/* Layout Selector */}
        <div
          role="group"
          aria-label="Slide layout"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            padding: 2,
            borderRadius: 9,
            background: 'var(--xplore-surface-tile)',
            border: '1px solid var(--xplore-border-hairline)',
          }}
        >
          {LAYOUT_OPTIONS.map((opt) => {
            const active = activeSlide.layout === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`slides-layout-${opt.id}`}
                aria-pressed={active}
                onClick={() => {
                  uiSfx.clickThunk();
                  updateActiveSlide({ layout: opt.id });
                }}
                style={{
                  border: 'none',
                  borderRadius: 7,
                  padding: '4px 8px',
                  fontSize: 11.5,
                  fontWeight: active ? 700 : 500,
                  background: active ? 'var(--xplore-accent, #38BDF8)' : 'transparent',
                  color: active ? '#0F172A' : 'var(--xplore-text-secondary)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  cursor: 'pointer',
                }}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Deck Theme Swatches */}
        <div
          role="group"
          aria-label="Slide theme"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginLeft: 4 }}
        >
          <LayoutTemplate size={13} style={{ color: 'var(--xplore-text-muted)' }} />
          {DECK_THEME_LIST.map((t) => (
            <button
              key={t.id}
              type="button"
              data-testid={`slides-theme-${t.id}`}
              title={t.label}
              aria-label={`Theme ${t.label}`}
              aria-pressed={deck.themeId === t.id}
              onClick={() => {
                uiSfx.clickThunk();
                setDeck((prev) => ({ ...prev, themeId: t.id }));
              }}
              style={{
                width: 17,
                height: 17,
                borderRadius: '50%',
                background: t.swatch,
                border:
                  deck.themeId === t.id
                    ? '2.5px solid var(--xplore-text-primary)'
                    : '1.5px solid rgba(148, 163, 184, 0.5)',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            data-testid="slides-mic-btn"
            className={`xploreos-keycap ${listeningActive ? 'active' : ''}`}
            onPointerDown={(e) => {
              e.preventDefault();
              if (isTalking) void stopSlideDictation();
              else void startSlideDictation();
            }}
            onPointerUp={() => {
              if (isTalking && Date.now() - talkStartedAtRef.current > 280) {
                void stopSlideDictation();
              }
            }}
            onPointerCancel={() => {
              if (isTalking) void stopSlideDictation();
            }}
            title="Hold to dictate onto this slide (or hold Right ⌘)"
          >
            <Mic size={14} color={listeningActive ? 'var(--xplore-semantic-ok)' : undefined} />
            <span>{listeningActive ? 'Listening...' : 'Talk'}</span>
          </button>

          <button
            type="button"
            data-testid="slides-art-btn"
            className={`xploreos-keycap ${showArtDrawer ? 'active' : ''}`}
            onClick={() => {
              uiSfx.clickThunk();
              setShowArtDrawer((s) => !s);
            }}
          >
            <ImageIcon size={14} />
            <span>Art</span>
          </button>

          <button
            type="button"
            data-testid="slides-present-btn"
            className="xploreos-pill-btn xploreos-pill-amber"
            style={{ padding: '5px 12px', fontSize: 12.5, fontWeight: 700 }}
            onClick={() => {
              uiSfx.clickThunk();
              setPresenting(true);
            }}
          >
            <Play size={12} fill="currentColor" />
            <span>Present</span>
          </button>

          <button
            type="button"
            data-testid="slides-turn-in-btn"
            className="xploreos-pill-btn xploreos-pill-green"
            style={{ padding: '5px 11px', fontSize: 12.5 }}
            onClick={() => {
              uiSfx.clickThunk();
              const cleanTitle = deck.title.trim() || 'MY_SLIDES';
              void performSave(saveFolder, cleanTitle).then(async (result) => {
                const turned = await turnInWork({
                  tool: 'slide-studio',
                  title: cleanTitle,
                  subject: 'writing',
                  folder: result.ok ? saveFolder : undefined,
                  filename: result.ok ? result.savedName : undefined,
                  bodyText: deckToPlainOutline({ ...deck, title: cleanTitle }),
                });
                onNotify?.(turned.ok ? 'Presentation turned in for a grown-up!' : turned.error ?? 'Could not turn in.');
              });
            }}
          >
            <Send size={12} />
            <span>Turn In</span>
          </button>
        </div>
      </div>

      {saveFeedback && (
        <div
          data-testid="slides-save-feedback"
          style={{
            padding: '5px 14px',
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

      {/* Main 3-Zone Workspace: Left Thumbnails + Center 16:9 Stage + Optional Art Drawer */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        {/* Left Slide Thumbnail Rail */}
        <aside
          data-testid="slides-thumbnail-rail"
          style={{
            width: 176,
            flexShrink: 0,
            background: 'var(--xplore-surface-elevated)',
            borderRight: '1px solid var(--xplore-border-hairline)',
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            overflowY: 'auto',
          }}
        >
          <input
            aria-label="Presentation Title"
            data-testid="slides-deck-title-input"
            value={deck.title}
            onChange={(e) => {
              setDeck((prev) => ({ ...prev, title: e.target.value }));
            }}
            placeholder="Deck Title..."
            style={{
              width: '100%',
              padding: '6px 8px',
              borderRadius: 8,
              border: '1px solid var(--xplore-border-hairline)',
              background: 'var(--xplore-surface-input)',
              color: 'var(--xplore-text-primary)',
              fontSize: 12,
              fontWeight: 700,
              outline: 'none',
            }}
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
            {deck.slides.map((slide, idx) => {
              const selected = idx === safeIdx;
              return (
                <div
                  key={slide.id}
                  data-testid={`slides-thumb-${idx}`}
                  role="button"
                  tabIndex={0}
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => {
                    uiSfx.clickThunk();
                    setActiveIdx(idx);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveIdx(idx);
                    }
                  }}
                  style={{
                    borderRadius: 10,
                    padding: 5,
                    border: selected
                      ? '2px solid var(--xplore-accent, #38BDF8)'
                      : '1px solid var(--xplore-border-hairline)',
                    background: selected ? 'rgba(56, 189, 248, 0.12)' : 'var(--xplore-surface-tile)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      aspectRatio: '16 / 9',
                      borderRadius: 6,
                      background: palette.bg,
                      padding: 6,
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: slide.layout === 'title' ? 'center' : 'flex-start',
                      alignItems: slide.layout === 'title' ? 'center' : 'flex-start',
                      gap: 3,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 8.5,
                        fontWeight: 800,
                        color: palette.titleColor,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {slide.title || 'Untitled Slide'}
                    </div>
                    <div
                      style={{
                        fontSize: 6.5,
                        color: palette.bodyColor,
                        opacity: 0.85,
                        overflow: 'hidden',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        lineHeight: 1.25,
                      }}
                    >
                      {slide.body}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--xplore-text-muted)' }}>
                      Slide {idx + 1}
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                      <button
                        type="button"
                        aria-label="Move slide up"
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveSlide(idx, -1);
                        }}
                        style={{ border: 'none', background: 'transparent', color: 'var(--xplore-text-muted)', cursor: 'pointer', padding: 1 }}
                      >
                        <ChevronUp size={12} />
                      </button>
                      <button
                        type="button"
                        aria-label="Move slide down"
                        disabled={idx === deck.slides.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveSlide(idx, 1);
                        }}
                        style={{ border: 'none', background: 'transparent', color: 'var(--xplore-text-muted)', cursor: 'pointer', padding: 1 }}
                      >
                        <ChevronDown size={12} />
                      </button>
                      <button
                        type="button"
                        aria-label="Duplicate slide"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDuplicateSlide(idx);
                        }}
                        style={{ border: 'none', background: 'transparent', color: 'var(--xplore-text-muted)', cursor: 'pointer', padding: 1 }}
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete slide"
                        disabled={deck.slides.length <= 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSlide(idx);
                        }}
                        style={{ border: 'none', background: 'transparent', color: 'var(--xplore-text-muted)', cursor: 'pointer', padding: 1 }}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="xploreos-keycap"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={() => handleAddSlide('bullets')}
          >
            <Plus size={13} />
            <span>Add Slide</span>
          </button>
        </aside>

        {/* Center 16:9 Slide Editor Stage */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
            gap: 10,
            overflow: 'auto',
          }}
        >
          <div
            data-testid="slides-canvas"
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
              if (artUrl) attachArtToSlide(artUrl, artName);
            }}
            style={{
              width: '100%',
              maxWidth: 660,
              aspectRatio: '16 / 9',
              borderRadius: 16,
              background: palette.bg,
              border: isDragOver ? '3px dashed var(--xplore-semantic-ok)' : `2px solid ${palette.accent}55`,
              boxShadow: '0 18px 40px rgba(0, 0, 0, 0.24)',
              padding: '24px 28px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: activeSlide.layout === 'title' || activeSlide.layout === 'fact' ? 'center' : 'flex-start',
              gap: 14,
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Accent Top Bar */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 6,
                background: palette.accent,
              }}
            />

            {activeSlide.layout === 'fact' && (
              <span
                style={{
                  alignSelf: 'center',
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  padding: '3px 12px',
                  borderRadius: 999,
                  background: palette.badgeBg,
                  color: palette.badgeInk,
                }}
              >
                Did You Know?
              </span>
            )}

            <input
              aria-label="Slide Title"
              data-testid="slides-active-title"
              value={activeSlide.title}
              onChange={(e) => updateActiveSlide({ title: e.target.value })}
              placeholder="Slide Title..."
              style={{
                width: '100%',
                border: 'none',
                background: 'transparent',
                color: palette.titleColor,
                fontSize: activeSlide.layout === 'title' ? 32 : activeSlide.layout === 'fact' ? 28 : 24,
                fontWeight: 800,
                textAlign: activeSlide.layout === 'title' || activeSlide.layout === 'fact' ? 'center' : 'left',
                outline: 'none',
                fontFamily: 'inherit',
                letterSpacing: '-0.02em',
              }}
            />

            <div
              style={{
                display: 'flex',
                gap: 18,
                flex: activeSlide.layout === 'title' || activeSlide.layout === 'fact' ? undefined : 1,
                minHeight: 0,
                alignItems: activeSlide.layout === 'picture' ? 'stretch' : 'flex-start',
              }}
            >
              <textarea
                ref={bodyInputRef}
                aria-label="Slide Body"
                data-testid="slides-active-body"
                value={activeSlide.body}
                onChange={(e) => updateActiveSlide({ body: e.target.value })}
                placeholder={
                  activeSlide.layout === 'bullets'
                    ? '• Type bullet points here...'
                    : 'Type your slide words or hold Right ⌘ to dictate...'
                }
                rows={activeSlide.layout === 'title' ? 2 : 5}
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: 'none',
                  background: 'transparent',
                  color: palette.bodyColor,
                  fontSize: activeSlide.layout === 'title' ? 17 : 16,
                  lineHeight: 1.55,
                  fontWeight: 500,
                  textAlign: activeSlide.layout === 'title' || activeSlide.layout === 'fact' ? 'center' : 'left',
                  outline: 'none',
                  resize: 'none',
                  fontFamily: 'inherit',
                }}
              />

              {(activeSlide.layout === 'picture' || activeSlide.imageUrl) && (
                <div
                  style={{
                    width: '44%',
                    flexShrink: 0,
                    borderRadius: 12,
                    background: 'rgba(255, 255, 255, 0.72)',
                    border: `1.5px dashed ${palette.accent}88`,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 8,
                    position: 'relative',
                    overflow: 'hidden',
                  }}
                >
                  {activeSlide.imageUrl ? (
                    <>
                      <img
                        src={resolveLoopbackUrl(activeSlide.imageUrl)}
                        alt={activeSlide.imageName || 'Slide art'}
                        style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: 8 }}
                      />
                      <button
                        type="button"
                        aria-label="Remove slide image"
                        onClick={() => updateActiveSlide({ imageUrl: undefined, imageName: undefined })}
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 6,
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          border: 'none',
                          background: 'rgba(15, 23, 42, 0.8)',
                          color: '#FFFFFF',
                          display: 'grid',
                          placeItems: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <X size={12} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        uiSfx.clickThunk();
                        setShowArtDrawer(true);
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: palette.titleColor,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 6,
                        cursor: 'pointer',
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      <ImageIcon size={24} color={palette.accent} />
                      <span>Pick Drawing from My Art</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div
              style={{
                position: 'absolute',
                bottom: 10,
                right: 14,
                fontSize: 11,
                fontWeight: 700,
                color: palette.titleColor,
                opacity: 0.65,
              }}
            >
              {safeIdx + 1} / {deck.slides.length}
            </div>
          </div>

          {/* Bottom Stage Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              maxWidth: 660,
              fontSize: 12,
              color: 'var(--xplore-text-muted)',
              gap: 10,
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Presentation size={13} />
              <span>
                Slide {safeIdx + 1} of {deck.slides.length} · Saved in {saveFolder}
              </span>
            </div>
            <button type="button" className="xploreos-keycap" onClick={handleReadSlide}>
              {speaking ? <Square size={12} /> : <Volume2 size={13} />}
              <span>{speaking ? 'Stop' : 'Read Slide'}</span>
            </button>
          </div>
        </div>

        {/* Collapsible My Art Drawer */}
        {showArtDrawer && (
          <aside
            style={{
              width: 162,
              flexShrink: 0,
              background: 'var(--xplore-surface-elevated)',
              borderLeft: '1px solid var(--xplore-border-hairline)',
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
              <div style={{ fontSize: 12, color: 'var(--xplore-text-muted)' }}>
                Save a drawing in Paint to drop it onto your slides!
              </div>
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
                      if (src) attachArtToSlide(src, art.name);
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
                    <span style={{ fontSize: 11, wordBreak: 'break-all' }}>{art.name}</span>
                  </button>
                );
              })
            )}
          </aside>
        )}
      </div>

      {/* Full-Window Slideshow Presentation Overlay */}
      {presenting && (
        <div
          data-testid="slides-present-overlay"
          style={{
            position: 'absolute',
            inset: 0,
            background: '#080C12',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            gap: 16,
            zIndex: 40,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 820,
              aspectRatio: '16 / 9',
              borderRadius: 18,
              background: palette.bg,
              padding: '34px 40px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: activeSlide.layout === 'title' || activeSlide.layout === 'fact' ? 'center' : 'flex-start',
              gap: 18,
              position: 'relative',
              boxShadow: '0 26px 70px rgba(0, 0, 0, 0.6)',
              overflow: 'hidden',
            }}
          >
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 8, background: palette.accent }} />
            <h1
              style={{
                margin: 0,
                color: palette.titleColor,
                fontSize: activeSlide.layout === 'title' ? 42 : 32,
                fontWeight: 800,
                textAlign: activeSlide.layout === 'title' || activeSlide.layout === 'fact' ? 'center' : 'left',
              }}
            >
              {activeSlide.title}
            </h1>
            <div style={{ display: 'flex', gap: 24, flex: 1, minHeight: 0, alignItems: 'center' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                {activeSlide.layout === 'bullets' ? (
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 24,
                      color: palette.bodyColor,
                      fontSize: 22,
                      lineHeight: 1.6,
                      fontWeight: 600,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    {bulletLines.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  <p
                    style={{
                      margin: 0,
                      color: palette.bodyColor,
                      fontSize: activeSlide.layout === 'title' ? 22 : 21,
                      lineHeight: 1.55,
                      fontWeight: 600,
                      textAlign: activeSlide.layout === 'title' || activeSlide.layout === 'fact' ? 'center' : 'left',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {activeSlide.body}
                  </p>
                )}
              </div>
              {activeSlide.imageUrl && (
                <img
                  src={resolveLoopbackUrl(activeSlide.imageUrl)}
                  alt={activeSlide.imageName || 'Slide art'}
                  style={{
                    width: '42%',
                    maxHeight: '100%',
                    objectFit: 'contain',
                    borderRadius: 12,
                    background: 'rgba(255, 255, 255, 0.85)',
                    padding: 8,
                  }}
                />
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              className="xploreos-pill-btn"
              disabled={safeIdx === 0}
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft size={16} />
              Prev
            </button>
            <span style={{ color: '#E2E8F0', fontSize: 13, fontWeight: 700 }}>
              Slide {safeIdx + 1} / {deck.slides.length}
            </span>
            <button
              type="button"
              className="xploreos-pill-btn"
              disabled={safeIdx >= deck.slides.length - 1}
              onClick={() => setActiveIdx((i) => Math.min(deck.slides.length - 1, i + 1))}
            >
              Next
              <ChevronRight size={16} />
            </button>
            <button type="button" className="xploreos-pill-btn" onClick={handleReadSlide}>
              {speaking ? <Square size={13} /> : <Volume2 size={14} />}
              {speaking ? 'Stop' : 'Read Aloud'}
            </button>
            <button
              type="button"
              data-testid="slides-exit-present-btn"
              className="xploreos-pill-btn xploreos-pill-amber"
              onClick={() => {
                stopAllSpeech();
                setSpeaking(false);
                setPresenting(false);
              }}
            >
              <X size={14} />
              Exit Present
            </button>
          </div>
        </div>
      )}

      {/* Classic OS Save Presentation Dialog Window */}
      <SaveFileDialog
        open={showSaveSheet}
        mode={saveDialogMode}
        kind="deck"
        visualTheme={visualTheme}
        initialFilename={sheetFilename}
        initialFolder={saveFolder}
        onCancel={() => setShowSaveSheet(false)}
        onConfirm={async (folder, name) => {
          await performSave(folder, name);
        }}
      />
    </div>
  );
});

SlideStudio.displayName = 'SlideStudio';
