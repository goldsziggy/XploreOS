import React, { useCallback, useEffect, useRef, useState } from 'react';
import { THEME_TOKENS, type AgeTheme, type DeskFileEntry } from '@xploreos/shared';
import {
  fetchDeskFiles,
  postTts,
  resolveLoopbackUrl,
  stopBrowserTts,
  turnInWork,
  type StorySaveResult,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

const RAINBOW_INKS = [
  { name: 'Espresso', color: '#22170B' },
  { name: 'Sky Blue', color: '#1D4ED8' },
  { name: 'Forest', color: '#15803D' },
  { name: 'Grape', color: '#7E22CE' },
  { name: 'Tangerine', color: '#C2410C' },
  { name: 'Berry', color: '#BE123C' },
];

const STORY_STAMPS = ['🚀', '🦕', '🏰', '🌟', '🐱', '🦄', '🌈', '🤖', '🏴‍☠️', '👑'];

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

export const StoryWriter: React.FC<{
  theme?: AgeTheme;
  initialTitle?: string;
  initialBody?: string;
  focused?: boolean;
  externalDocument?: ExternalStoryDoc | null;
  activePrompt?: ActiveWritingPrompt | null;
  artRefreshNonce?: number;
  onSave: (folder: 'My Stories' | 'School', filename: string, content: string) => Promise<StorySaveResult>;
  onReadAloud: (text: string) => void;
  onNotify?: (msg: string) => void;
}> = ({
  theme = 'explorers',
  initialTitle = 'THE RED ROCKET',
  initialBody = 'Once upon a time my rocket flew past the moon!',
  focused = true,
  externalDocument = null,
  activePrompt = null,
  artRefreshNonce = 0,
  onSave,
  onReadAloud,
  onNotify,
}) => {
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [isNamed, setIsNamed] = useState<boolean>(true);
  const [saveFolder, setSaveFolder] = useState<'My Stories' | 'School'>('My Stories');
  const [showSaveSheet, setShowSaveSheet] = useState<boolean>(false);
  const [sheetFilename, setSheetFilename] = useState<string>(initialTitle);

  const paperFloor = Math.max(THEME_TOKENS[theme].type.body, THEME_TOKENS[theme].type.label);
  const [fontSize, setFontSize] = useState<number>(paperFloor);
  const [inkColor, setInkColor] = useState<string>('#22170B');
  const [showSidebar, setShowSidebar] = useState<boolean>(true);
  const [artGallery, setArtGallery] = useState<DeskFileEntry[]>([]);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const [activeKeyFlash, setActiveKeyFlash] = useState<'save' | 'undo' | null>(null);
  const [droppedImages, setDroppedImages] = useState<string[]>([]);
  const [speakingWordIdx, setSpeakingWordIdx] = useState<number | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{ kind: 'bonus' | 'saved'; text: string } | null>(null);
  const [promptDismissedNonce, setPromptDismissedNonce] = useState<number>(0);

  const readTimersRef = useRef<number[]>([]);

  useEffect(() => {
    setFontSize(paperFloor);
  }, [paperFloor]);

  // Load My Art/ thumbnails for Stamps & Art sidebar
  useEffect(() => {
    fetchDeskFiles('My Art').then(({ files }) => {
      setArtGallery(files.filter((f) => f.extension === '.PNG'));
    });
  }, [artRefreshNonce]);

  // Open an existing .DOC selected from Xplore Finder
  useEffect(() => {
    if (!externalDocument) return;
    setTitle(externalDocument.title);
    setBody(externalDocument.body);
    setSaveFolder(externalDocument.folder);
    setSheetFilename(externalDocument.filename.replace(/\.doc$/i, ''));
    setIsNamed(true);
    setUndoStack([]);
    setShowSaveSheet(false);
    setSaveFeedback({ kind: 'saved', text: `📖 Opened ${externalDocument.filename} from ${externalDocument.folder}` });
  }, [externalDocument]);

  const stopReadAloud = useCallback(() => {
    readTimersRef.current.forEach((t) => window.clearTimeout(t));
    readTimersRef.current = [];
    stopBrowserTts();
    setSpeakingWordIdx(null);
  }, []);

  useEffect(() => () => stopReadAloud(), [stopReadAloud]);

  const handleBodyChange = (nextVal: string) => {
    setUndoStack((prev) => [...prev.slice(-24), body]);
    setBody(nextVal);
  };

  const handleUndo = useCallback(() => {
    uiSfx.clickThunk();
    setActiveKeyFlash('undo');
    setTimeout(() => setActiveKeyFlash(null), 320);
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setBody(last);
      return prev.slice(0, -1);
    });
  }, []);

  const performSave = useCallback(
    async (folder: 'My Stories' | 'School', rawName: string) => {
      const cleanTitle = rawName.trim() || 'MY_STORY';
      setTitle(cleanTitle);
      setIsNamed(true);
      setShowSaveSheet(false);

      const content = `${cleanTitle}\n\n${body}`;
      const result = await onSave(folder, cleanTitle, content);

      if (result.authorBonusAwarded) {
        uiSfx.coinMintFanfare();
        const msg = `🎉 Saved ${result.savedName}! +10 Magic Coins! Story Author Bonus!`;
        setSaveFeedback({ kind: 'bonus', text: msg });
        onNotify?.(msg);
      } else if (result.offline) {
        const msg = `💾 Saved ${result.savedName} locally (offline preview).`;
        setSaveFeedback({ kind: 'saved', text: msg });
        onNotify?.(msg);
      } else {
        const msg = `💾 Saved ${result.savedName} in ${folder}! Tip: write 2+ full sentences with real words to earn +10 Magic Coins!`;
        setSaveFeedback({ kind: 'saved', text: msg });
        onNotify?.(msg);
      }
    },
    [body, onSave, onNotify]
  );

  const triggerSave = useCallback(() => {
    uiSfx.clickThunk();
    setActiveKeyFlash('save');
    setTimeout(() => setActiveKeyFlash(null), 320);
    if (!isNamed || !title.trim() || title.trim().toUpperCase() === 'UNTITLED STORY') {
      setSheetFilename(title.trim().toUpperCase() === 'UNTITLED STORY' ? '' : title);
      setShowSaveSheet(true);
    } else {
      performSave(saveFolder, title);
    }
  }, [isNamed, title, saveFolder, performSave]);

  // Hardware Cmd+S / Cmd+Z shortcut coaching
  useEffect(() => {
    if (!focused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        triggerSave();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focused, triggerSave, handleUndo]);

  const triggerReadAloud = () => {
    uiSfx.clickThunk();
    if (speakingWordIdx !== null) {
      stopReadAloud();
      return;
    }
    const textToSpeak = `${title}. ${body}`;
    onReadAloud(textToSpeak);
    postTts(textToSpeak);

    const words = body.split(/\s+/).filter(Boolean);
    if (words.length === 0) return;

    // Schedule gentle fallback word highlight progression
    const timers: number[] = [];
    words.forEach((_, idx) => {
      const id = window.setTimeout(() => setSpeakingWordIdx(idx), idx * 350);
      timers.push(id);
    });
    timers.push(window.setTimeout(() => setSpeakingWordIdx(null), words.length * 350 + 450));
    readTimersRef.current = timers;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(body);
        utt.rate = 0.9;
        utt.pitch = 1.08;
        utt.onboundary = (ev) => {
          if (ev.name === 'word') {
            // Cancel fallback timers once real speech boundary events arrive
            readTimersRef.current.forEach((t) => window.clearTimeout(t));
            readTimersRef.current = [];
            const prefix = body.slice(0, ev.charIndex);
            const wordIndex = prefix.trim() ? prefix.trim().split(/\s+/).length : 0;
            setSpeakingWordIdx(Math.min(words.length - 1, wordIndex));
          }
        };
        utt.onend = () => {
          readTimersRef.current.forEach((t) => window.clearTimeout(t));
          readTimersRef.current = [];
          setSpeakingWordIdx(null);
        };
        window.speechSynthesis.speak(utt);
      } catch {
        // fallback timers already scheduled
      }
    }
  };

  const handleNewDraft = () => {
    uiSfx.clickThunk();
    stopReadAloud();
    setTitle('UNTITLED STORY');
    setBody('');
    setDroppedImages([]);
    setUndoStack([]);
    setIsNamed(false);
    setSheetFilename('');
    setSaveFeedback(null);
  };

  const lineHeight = fontSize + 16;

  return (
    <div data-testid="story-writer" style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 10, position: 'relative' }}>
      {/* Top Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
        <button
          data-testid="writer-save-btn"
          className={`xploreos-pill-btn ${activeKeyFlash === 'save' ? 'key-depressed' : ''}`}
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={triggerSave}
        >
          ⌘+S SAVE
        </button>
        <button
          type="button"
          data-testid="writer-turn-in-btn"
          className="xploreos-pill-btn xploreos-pill-green"
          onMouseEnter={() => uiSfx.hoverPop()}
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
              onNotify?.(turned.ok ? '📬 Turned in for a grown-up.' : turned.error ?? 'Could not turn that in');
            });
          }}
        >
          📬 TURN IN
        </button>
        <button
          data-testid="writer-undo-btn"
          className={`xploreos-pill-btn ${activeKeyFlash === 'undo' ? 'key-depressed' : ''}`}
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={handleUndo}
          disabled={undoStack.length === 0}
        >
          ⌘+Z UNDO
        </button>
        <button
          className="xploreos-pill-btn"
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={handleNewDraft}
          style={{ padding: '6px 10px', fontSize: 'var(--xplore-type-label)' }}
          title="Start a brand-new story"
        >
          📄 NEW
        </button>
        <button
          className="xploreos-pill-btn"
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={() => {
            uiSfx.clickThunk();
            setFontSize((s) => {
              const steps = [paperFloor, paperFloor + 4, paperFloor + 8];
              const index = steps.findIndex((step) => step >= s);
              return steps[(Math.max(index, 0) + 1) % steps.length] ?? paperFloor;
            });
          }}
          style={{ padding: '6px 10px', fontSize: 'var(--xplore-type-label)' }}
          title="Boost text size"
        >
          A+ {fontSize}pt
        </button>

        {/* Rainbow Ink Swatches */}
        <div
          style={{
            display: 'flex',
            gap: 4,
            alignItems: 'center',
            background: '#FFFDF6',
            border: '2px solid #D5B87A',
            borderRadius: 999,
            padding: '3px 7px',
          }}
        >
          {RAINBOW_INKS.map((ink) => (
            <button
              key={ink.name}
              aria-label={`Ink color ${ink.name}`}
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => {
                uiSfx.clickThunk();
                setInkColor(ink.color);
              }}
              style={{
                width: 18,
                height: 18,
                borderRadius: '50%',
                background: ink.color,
                border: inkColor === ink.color ? '3px solid #F59E0B' : '2px solid #FFFDF6',
                cursor: 'pointer',
                transform: inkColor === ink.color ? 'scale(1.18)' : 'scale(1)',
                transition: 'transform 120ms ease',
              }}
            />
          ))}
        </div>

        <button
          className="xploreos-pill-btn"
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={() => {
            uiSfx.clickThunk();
            setShowSidebar((s) => !s);
          }}
          style={{ padding: '6px 10px', fontSize: 'var(--xplore-type-label)' }}
        >
          🎨 {showSidebar ? 'Hide Art' : 'Stamps & Art'}
        </button>

        <button
          className="xploreos-pill-btn xploreos-pill-blue"
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={triggerReadAloud}
          style={{ marginLeft: 'auto' }}
        >
          {speakingWordIdx !== null ? '⏹️ STOP' : '🔊 READ ALOUD'}
        </button>
      </div>

      {/* Parent Writing Prompt Banner */}
      {activePrompt && activePrompt.nonce !== promptDismissedNonce && (
        <div
          data-testid="writing-prompt-banner"
          style={{
            background: 'linear-gradient(90deg, #FFF3C4, #FDE68A)',
            border: '2px solid #D97706',
            borderRadius: 12,
            padding: '8px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            fontSize: 'var(--xplore-type-label)',
            fontWeight: 800,
            color: '#4A2B0B',
          }}
        >
          <div>
            <strong>📝 Parent Story Quest (+{activePrompt.rewardCoins} 🪙):</strong>{' '}
            <span>{activePrompt.title} — {activePrompt.prompt}</span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button
              className="xploreos-pill-btn"
              onClick={() => {
                uiSfx.clickThunk();
                setTitle(activePrompt.title.toUpperCase());
                setIsNamed(true);
              }}
              style={{ padding: '3px 9px', fontSize: 'var(--xplore-type-label)' }}
            >
              Use Title
            </button>
            <button
              className="xploreos-menu-item"
              onClick={() => setPromptDismissedNonce(activePrompt.nonce)}
              style={{ fontSize: 'var(--xplore-type-label)' }}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Anti-Mash / Save Toast Banner */}
      {saveFeedback && (
        <div
          data-testid="writer-save-feedback"
          style={{
            padding: '7px 12px',
            borderRadius: 12,
            fontSize: 'var(--xplore-type-label)',
            fontWeight: 800,
            background: saveFeedback.kind === 'bonus' ? '#DCFCE7' : '#FEF3C7',
            border: saveFeedback.kind === 'bonus' ? '2px solid #22C55E' : '2px solid #E5A93B',
            color: '#3B220A',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{saveFeedback.text}</span>
          <button
            className="xploreos-menu-item"
            onClick={() => setSaveFeedback(null)}
            style={{ fontSize: 'var(--xplore-type-label)', padding: '2px 6px' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Split: Lined Paper + Stamps & Art Sidebar */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 10 }}>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            const artUrl = e.dataTransfer.getData('text/xploreos-art-url');
            if (artUrl) {
              uiSfx.coinMintFanfare();
              setDroppedImages((prev) => [...prev, resolveLoopbackUrl(artUrl)]);
            }
          }}
          style={{
            flex: 1,
            minHeight: 0,
            overflow: 'auto',
            background: `repeating-linear-gradient(#FFFDF8, #FFFDF8 ${lineHeight - 2}px, #C7DCF2 ${lineHeight - 1}px, #C7DCF2 ${lineHeight}px)`,
            border: isDragOver ? '3px dashed #22C55E' : '2px solid #D5B87A',
            borderRadius: 14,
            padding: '16px 22px 18px 52px',
            position: 'relative',
            boxShadow: isDragOver ? '0 0 18px rgba(34, 197, 94, 0.35)' : 'none',
          }}
        >
          <div style={{ position: 'absolute', left: 36, top: 0, bottom: 0, width: 2, background: '#F29B9B' }} />
          <input
            aria-label="Story Title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (e.target.value.trim()) setIsNamed(true);
            }}
            className="xploreos-story-input"
            style={{
              width: '100%',
              border: 'none',
              background: 'transparent',
              fontSize: Math.min(30, fontSize + 4),
              fontWeight: 900,
              color: '#2B1B0E',
              outline: 'none',
              marginBottom: 8,
            }}
          />

          {speakingWordIdx !== null ? (
            <div style={{ fontSize, lineHeight: `${lineHeight}px`, color: inkColor, fontWeight: 700 }}>
              {body.split(/(\s+)/).map((chunk, i) => {
                const wordOrder = Math.floor(i / 2);
                const isHighlighted = Boolean(chunk.trim()) && wordOrder === speakingWordIdx;
                return (
                  <span
                    key={i}
                    style={{
                      background: isHighlighted ? '#FEF08A' : 'transparent',
                      borderRadius: 6,
                      padding: isHighlighted ? '2px 4px' : 0,
                    }}
                  >
                    {chunk}
                  </span>
                );
              })}
            </div>
          ) : (
            <textarea
              aria-label="Story Body"
              value={body}
              onChange={(e) => handleBodyChange(e.target.value)}
              placeholder="Write your adventure here! Write 2 or more sentences and press ⌘+S to earn +10 Magic Coins!"
              className="xploreos-story-input"
              style={{
                width: '100%',
                minHeight: 170,
                border: 'none',
                background: 'transparent',
                fontSize,
                lineHeight: `${lineHeight}px`,
                color: inkColor,
                fontWeight: 700,
                outline: 'none',
                resize: 'none',
                fontFamily: 'inherit',
              }}
            />
          )}

          {droppedImages.length > 0 && (
            <div style={{ display: 'flex', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
              {droppedImages.map((src, idx) => (
                <div key={idx} style={{ position: 'relative' }}>
                  <img
                    src={src}
                    alt="Story art"
                    style={{ height: 104, borderRadius: 12, border: '3px solid #D5A243', background: '#fff' }}
                  />
                  <button
                    type="button"
                    onClick={() => setDroppedImages((prev) => prev.filter((_, i) => i !== idx))}
                    style={{
                      position: 'absolute',
                      top: -6,
                      right: -6,
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      border: '2px solid #FFFDF6',
                      background: '#EF4444',
                      color: '#fff',
                      fontWeight: 900,
                      fontSize: 'var(--xplore-type-label)',
                      cursor: 'pointer',
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Stamps & Art Sidebar */}
        {showSidebar && (
          <aside
            style={{
              width: 158,
              flexShrink: 0,
              background: '#FAF0D4',
              border: '2px solid #D5B87A',
              borderRadius: 14,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              overflowY: 'auto',
            }}
          >
            <div>
              <div style={{ fontSize: 'var(--xplore-type-label)', fontWeight: 900, color: '#7D511B', marginBottom: 6 }}>⭐ STAMPS</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 5 }}>
                {STORY_STAMPS.map((stamp) => (
                  <button
                    key={stamp}
                    type="button"
                    className="xploreos-menu-item"
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => {
                      uiSfx.clickThunk();
                      handleBodyChange(`${body}${body && !body.endsWith(' ') ? ' ' : ''}${stamp} `);
                    }}
                    style={{
                      fontSize: 22,
                      padding: '4px 0',
                      background: '#FFFDF7',
                      border: '1px solid #DFC285',
                    }}
                  >
                    {stamp}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 'var(--xplore-type-label)', fontWeight: 900, color: '#7D511B', marginBottom: 6 }}>🎨 MY ART</div>
              {artGallery.length === 0 ? (
                <div style={{ fontSize: 'var(--xplore-type-label)', fontWeight: 700, color: '#8A5D20' }}>Drag art from Finder!</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {artGallery.map((art) => {
                    const src = resolveLoopbackUrl(art.previewImageUrl);
                    return (
                      <button
                        key={art.name}
                        type="button"
                        className="xploreos-finder-card"
                        onMouseEnter={() => uiSfx.hoverPop()}
                        onClick={() => {
                          uiSfx.clickThunk();
                          if (src) setDroppedImages((prev) => [...prev, src]);
                        }}
                        style={{ padding: 5, gap: 3 }}
                      >
                        <img
                          src={src}
                          alt={art.name}
                          style={{ width: '100%', height: 54, objectFit: 'cover', borderRadius: 7 }}
                        />
                        <span style={{ fontSize: 'var(--xplore-type-label)', fontWeight: 900, color: '#4A2B0B' }}>{art.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Inline macOS Save Sheet */}
      {showSaveSheet && (
        <div
          data-testid="writer-save-sheet"
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(42, 24, 6, 0.35)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'flex-start',
            paddingTop: 12,
            zIndex: 30,
          }}
        >
          <div
            className="xploreos-save-sheet"
            style={{
              width: 390,
              background: '#FFFDF6',
              border: '4px solid #C8963E',
              borderRadius: 18,
              padding: 16,
              boxShadow: '0 18px 40px rgba(42, 24, 6, 0.38)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ fontWeight: 900, fontSize: 'var(--xplore-type-label)', color: '#4A2B0B' }}>💾 Name Your Story (.DOC)</div>
            <input
              autoFocus
              value={sheetFilename}
              onChange={(e) => setSheetFilename(e.target.value)}
              placeholder="e.g. SPACE_DRAGON"
              className="xploreos-story-input"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  performSave(saveFolder, sheetFilename || 'MY_STORY');
                } else if (e.key === 'Escape') {
                  setShowSaveSheet(false);
                }
              }}
              style={{
                padding: '9px 12px',
                borderRadius: 10,
                border: '2px solid #C8963E',
                fontSize: 'var(--xplore-type-label)',
                fontWeight: 800,
                color: '#341E09',
                outline: 'none',
              }}
            />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 'var(--xplore-type-label)', fontWeight: 800 }}>Save in:</span>
              {(['My Stories', 'School'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  className="xploreos-pill-btn"
                  onClick={() => setSaveFolder(f)}
                  style={{
                    padding: '4px 10px',
                    fontSize: 'var(--xplore-type-label)',
                    background: saveFolder === f ? '#FFE082' : '#FFFDF6',
                  }}
                >
                  {f === 'My Stories' ? '📖 My Stories' : '🎒 School'}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="xploreos-pill-btn"
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowSaveSheet(false);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="xploreos-pill-btn xploreos-pill-green"
                onClick={() => performSave(saveFolder, sheetFilename || 'MY_STORY')}
              >
                💾 Save Story
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
