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
  fetchDeskFiles,
  speakText,
  stopAllSpeech,
  turnInWork,
  type StorySaveResult,
} from '../utils/api';
import { SaveFileDialog, type SaveableDeskFolder } from '../components/SaveFileDialog';
import { uiSfx } from '../utils/sound-fx';
import { WriterToolbar } from './story-writer/WriterToolbar';
import { WriterBanners, WriterCanvas, WriterStatusBar } from './story-writer/WriterCanvas';
import { StampTray } from './story-writer/StampTray';
import type { AttachedIllustration } from './story-writer/MarginSeedRail';
import { splitStorySentences, useStoryCoPilot } from './story-writer/useStoryCoPilot';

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
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const companionName = aiDisplayName.trim() || 'Compass';

  const sentences = useMemo(() => splitStorySentences(body), [body]);
  const wordCount = useMemo(() => body.trim().split(/\s+/).filter(Boolean).length, [body]);

  const copilot = useStoryCoPilot({
    title,
    body,
    wordCount,
    sentenceCount: sentences.length,
    saveFolder,
    droppedImages,
    mcpCommand,
    focused,
    dictation,
    bodyTextareaRef,
    onDictationTranscript,
    onNotify,
  });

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
      if (fileMenuRef.current && !fileMenuRef.current.contains(e.target as Node)) setShowFileMenu(false);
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
      setBody(prev[prev.length - 1]);
      return prev.slice(0, -1);
    });
  }, []);

  const performSave = useCallback(
    async (folder: SaveableDeskFolder, rawName: string) => {
      const cleanName = rawName.trim() || 'MY_STORY';
      setSaveFolder(folder);
      setSavedFilename(cleanName);
      setSheetFilename(cleanName);
      if (!title.trim() || /^UNTITLED (STORY|DOCUMENT)$/i.test(title.trim())) setTitle(cleanName);
      setHasSavedFile(true);
      setShowSaveSheet(false);
      const heading = title.trim() && !/^UNTITLED (STORY|DOCUMENT)$/i.test(title.trim()) ? title.trim() : cleanName;
      const result = await onSave(folder, cleanName, `${heading}\n\n${body}`);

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
    if (!hasSavedFile || !savedFilename.trim()) openSaveDialog('save');
    else void performSave(saveFolder, savedFilename);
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
    if (fileActionCommand.action === 'new') handleNewDraft();
    else if (fileActionCommand.action === 'save') triggerSave();
    else if (fileActionCommand.action === 'save-as') {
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
        if (e.shiftKey) { uiSfx.clickThunk(); openSaveDialog('save-as'); }
        else triggerSave();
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
        setBody(`${before}${inserted}${after}`);
        const cursor = start + inserted.length;
        window.requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(cursor, cursor); });
      } else {
        const spacer = body.length > 0 && !/\s$/.test(body) ? ' ' : '';
        setBody(`${body}${spacer}${clean} `);
        window.requestAnimationFrame(() => ta?.focus());
      }
    },
    [body]
  );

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
      setBody(`${before}${prefix}${after}`);
      const cursor = pos + prefix.length;
      window.requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(cursor, cursor); });
    } else {
      setBody(body.trim() ? `${body}\n• ` : '• ');
      window.requestAnimationFrame(() => ta?.focus());
    }
  }, [body]);

  const handleTurnIn = () => {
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
  };

  return (
    <div
      data-testid="story-writer"
      data-visual-theme={visualTheme}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        position: 'relative',
        background: visualTheme === 'xplore' ? 'transparent' : 'var(--xplore-surface-window)',
        color: 'var(--xplore-text-primary)',
      }}
    >
      <WriterToolbar
        visualTheme={visualTheme}
        companionName={companionName}
        mcpLive={mcpLive}
        fileMenuRef={fileMenuRef}
        showFileMenu={showFileMenu}
        onToggleFileMenu={() => setShowFileMenu((v) => !v)}
        onCloseFileMenu={() => setShowFileMenu(false)}
        onNewDraft={handleNewDraft}
        onOpenFromFinder={() => onOpenFinder?.(saveFolder)}
        onSave={triggerSave}
        onSaveAs={() => openSaveDialog('save-as')}
        hasSavedFile={hasSavedFile}
        savedFilename={savedFilename}
        activeKeyFlash={activeKeyFlash}
        canUndo={undoStack.length > 0}
        onUndo={handleUndo}
        isReadingAloud={speakingSentenceIdx !== null}
        onReadAloud={triggerReadAloud}
        writerListeningActive={copilot.writerListeningActive}
        isTalking={copilot.isTalking}
        talkStartedAtRef={copilot.talkStartedAtRef}
        onStartDictation={() => void copilot.startWriterDictation()}
        onStopDictation={() => void copilot.stopWriterDictation()}
        onCycleFontSize={() => {
          setFontSize((s) => {
            const steps = [paperFloor, paperFloor + 3, paperFloor + 6];
            const idx = steps.findIndex((v) => v >= s);
            return steps[(Math.max(idx, 0) + 1) % steps.length] ?? paperFloor;
          });
        }}
        docBold={docBold}
        onToggleBold={() => setDocBold((v) => !v)}
        docItalic={docItalic}
        onToggleItalic={() => setDocItalic((v) => !v)}
        onInsertBullet={insertBulletLine}
        docAlign={docAlign}
        onToggleAlign={() => setDocAlign((a) => (a === 'left' ? 'center' : 'left'))}
        docFont={docFont}
        onCycleDocFont={() => setDocFont((f) => (f === 'sans' ? 'serif' : f === 'serif' ? 'mono' : 'sans'))}
        paperMode={paperMode}
        onCyclePaperMode={() => setPaperMode((m) => (m === 'lined' ? 'clean' : m === 'clean' ? 'grid' : 'lined'))}
        inkColor={inkColor}
        onSelectInkColor={setInkColor}
        marginSeedActive={Boolean(copilot.marginSeed && copilot.marginExpanded)}
        seedBusy={copilot.seedBusy}
        onRequestMarginSeed={() => void copilot.handleRequestMarginSeed()}
        showArtDrawer={showArtDrawer}
        onToggleArtDrawer={() => setShowArtDrawer((s) => !s)}
        onTurnIn={handleTurnIn}
      />

      <WriterBanners
        activePrompt={activePrompt}
        promptDismissedNonce={promptDismissedNonce}
        onUsePromptTitle={setTitle}
        onDismissPrompt={setPromptDismissedNonce}
        saveFeedback={saveFeedback}
        onDismissFeedback={() => setSaveFeedback(null)}
      />

      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <WriterCanvas
          visualTheme={visualTheme}
          companionName={companionName}
          paperMode={paperMode}
          docFont={docFont}
          fontSize={fontSize}
          inkColor={inkColor}
          docBold={docBold}
          docItalic={docItalic}
          docAlign={docAlign}
          isDragOver={isDragOver}
          onDragOverChange={setIsDragOver}
          onDropArt={(src, name) => setDroppedImages((prev) => [...prev, { src, name }])}
          title={title}
          onTitleChange={setTitle}
          body={body}
          onBodyChange={handleBodyChange}
          bodyTextareaRef={bodyTextareaRef}
          sentences={sentences}
          speakingSentenceIdx={speakingSentenceIdx}
          marginSeed={copilot.marginSeed}
          marginExpanded={copilot.marginExpanded}
          onToggleMarginExpanded={() => copilot.setMarginExpanded((v) => !v)}
          onDismissMarginSeed={() => copilot.setMarginSeed(null)}
          onInsertWordBankChip={insertWordBankChip}
          droppedImages={droppedImages}
          onRemoveDroppedImage={(idx) => setDroppedImages((prev) => prev.filter((_, i) => i !== idx))}
        />

        {showArtDrawer && (
          <StampTray
            artGallery={artGallery}
            onAttachArt={(src, name) => setDroppedImages((prev) => [...prev, { src, name }])}
          />
        )}
      </div>

      <WriterStatusBar
        visualTheme={visualTheme}
        wordCount={wordCount}
        sentenceCount={sentences.length}
        saveFolder={saveFolder}
        onSelectFolder={setSaveFolder}
      />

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
