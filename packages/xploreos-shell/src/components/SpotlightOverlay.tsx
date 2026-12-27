import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AppManifest, DeskFileEntry, DictationState, VisualTheme } from '@xploreos/shared';
import {
  BookOpen,
  Calculator,
  Camera,
  Clock,
  Compass,
  Copy,
  FileText,
  GraduationCap,
  LayoutGrid,
  Mic,
  Palette,
  Search,
  ShoppingBag,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  evaluateSpotlightMath,
  lookupSpotlightDictionary,
  matchSpotlightQuickActions,
  type SpotlightQuickAction,
} from '../utils/spotlight-engine';
import { speakText } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

export interface SpotlightOverlayProps {
  query: string;
  onQueryChange: (next: string) => void;
  visualTheme: VisualTheme;
  aiDisplayName: string;
  coins: number;
  freeExploreMode: boolean;
  unlockedSlugs: string[];
  matchedApps: AppManifest[];
  matchedFiles: DeskFileEntry[];
  dictation: DictationState;
  spotlightDictating: boolean;
  spotlightTalkStartedAtRef: React.MutableRefObject<number>;
  onStartDictation: () => Promise<void>;
  onStopDictation: () => Promise<void>;
  onClose: () => void;
  onOpenEducationCenter: () => void;
  onOpenRewardStore: () => void;
  onLaunchApp: (app: AppManifest) => void;
  onOpenFile: (file: DeskFileEntry) => Promise<void>;
  onQuickAction: (action: SpotlightQuickAction) => void;
  onNotify: (msg: string) => void;
}

interface SpotlightItem {
  id: string;
  section: 'quick' | 'apps' | 'files';
  label: string;
  meta: string;
  metaTone?: 'ok' | 'warn' | 'muted' | 'cyan';
  icon: React.ReactNode;
  run: () => void;
}

export const SpotlightOverlay: React.FC<SpotlightOverlayProps> = React.memo(({
  query,
  onQueryChange,
  visualTheme,
  aiDisplayName,
  coins,
  freeExploreMode,
  unlockedSlugs,
  matchedApps,
  matchedFiles,
  dictation,
  spotlightDictating,
  spotlightTalkStartedAtRef,
  onStartDictation,
  onStopDictation,
  onClose,
  onOpenEducationCenter,
  onOpenRewardStore,
  onLaunchApp,
  onOpenFile,
  onQuickAction,
  onNotify,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const mathResult = useMemo(() => evaluateSpotlightMath(query), [query]);
  const dictEntry = useMemo(() => lookupSpotlightDictionary(query), [query]);
  const quickActions = useMemo(() => matchSpotlightQuickActions(query, aiDisplayName), [query, aiDisplayName]);

  const items: SpotlightItem[] = useMemo(() => {
    const out: SpotlightItem[] = [];
    const qLower = query.trim().toLowerCase();

    for (const act of quickActions) {
      const icon =
        act.id === 'open-sketch' ? <Palette size={14} color="var(--xplore-semantic-warn)" /> :
        act.id === 'open-clock' || act.id === 'start-timer' ? <Clock size={14} color="var(--xplore-accent-cyan)" /> :
        act.id === 'screenshot' ? <Camera size={14} color="var(--xplore-semantic-ok)" /> :
        act.id === 'mission-control' ? <LayoutGrid size={14} color="var(--xplore-accent-cyan)" /> :
        act.id === 'ask-compass' ? <Compass size={14} color="var(--xplore-semantic-ok)" /> :
        <Sparkles size={14} color="var(--xplore-accent-cyan)" />;
      out.push({
        id: `qa:${act.id}:${act.minutes ?? ''}`,
        section: 'quick',
        label: act.label,
        meta: act.badge,
        metaTone: 'cyan',
        icon,
        run: () => {
          onClose();
          onQuickAction(act);
        },
      });
    }

    const seenAppSlugs = new Set<string>();

    if (!qLower || 'education center school grades subjects practice'.includes(qLower)) {
      seenAppSlugs.add('education-center');
      out.push({
        id: 'app:education-center',
        section: 'apps',
        label: 'Education Center',
        meta: 'School · Practice',
        metaTone: 'ok',
        icon: <GraduationCap size={14} color="var(--xplore-semantic-ok)" />,
        run: () => {
          onClose();
          onOpenEducationCenter();
        },
      });
    }

    if (!qLower || 'reward store shop prizes toys coins'.includes(qLower)) {
      seenAppSlugs.add('reward-store');
      out.push({
        id: 'app:reward-store',
        section: 'apps',
        label: 'Reward Store',
        meta: `${coins} Coins · Shop`,
        metaTone: 'warn',
        icon: <ShoppingBag size={14} color="var(--xplore-semantic-warn)" />,
        run: () => {
          onClose();
          onOpenRewardStore();
        },
      });
    }

    for (const g of matchedApps) {
      if (seenAppSlugs.has(g.slug)) continue;
      seenAppSlugs.add(g.slug);
      if (seenAppSlugs.size > 10) break;
      const isLocked = g.economyTier === 'play' && !freeExploreMode && !unlockedSlugs.includes(g.slug);
      out.push({
        id: `app:${g.slug}`,
        section: 'apps',
        label: g.title,
        meta: isLocked
          ? `${g.unlockCostCoins || 20} Coins`
          : g.economyTier === 'learn'
            ? `+${g.earnCoinsPer15Min || 15} Coins`
            : 'Open',
        metaTone: isLocked ? 'warn' : 'ok',
        icon: <LayoutGrid size={13} color="var(--xplore-text-muted)" />,
        run: () => {
          onClose();
          onLaunchApp(g);
        },
      });
    }

    for (const file of matchedFiles.slice(0, 6)) {
      out.push({
        id: `file:${file.folder}/${file.subpath ?? ''}/${file.name}`,
        section: 'files',
        label: file.name,
        meta: file.folder,
        metaTone: 'muted',
        icon: <FileText size={13} color="var(--xplore-text-muted)" />,
        run: () => {
          onClose();
          void onOpenFile(file);
        },
      });
    }

    return out;
  }, [
    coins,
    freeExploreMode,
    matchedApps,
    matchedFiles,
    onClose,
    onLaunchApp,
    onOpenEducationCenter,
    onOpenFile,
    onOpenRewardStore,
    onQuickAction,
    query,
    quickActions,
    unlockedSlugs,
  ]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    const el = itemRefs.current[selectedIdx];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIdx]);

  const copyMathAnswer = () => {
    if (!mathResult) return;
    uiSfx.clickThunk();
    try {
      void navigator.clipboard?.writeText(mathResult.formatted);
    } catch {
      // Clipboard may be restricted
    }
    onNotify(`Copied ${mathResult.formatted}`);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (items.length > 0) setSelectedIdx((i) => (i + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length > 0) setSelectedIdx((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (mathResult && items.length === 0) {
        copyMathAnswer();
        return;
      }
      const chosen = items[selectedIdx] ?? items[0];
      if (chosen) {
        uiSfx.clickThunk();
        chosen.run();
      } else if (mathResult) {
        copyMathAnswer();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const renderSection = (section: SpotlightItem['section'], heading: string) => {
    const sectionItems = items
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => item.section === section);
    if (sectionItems.length === 0) return null;
    return (
      <div style={{ marginBottom: 12 }}>
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            color: 'var(--xplore-text-muted)',
            letterSpacing: '0.08em',
            marginBottom: 5,
            paddingLeft: 4,
          }}
        >
          {heading}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {sectionItems.map(({ item, idx }) => {
            const active = idx === selectedIdx;
            const toneColor =
              item.metaTone === 'ok'
                ? 'var(--xplore-semantic-ok)'
                : item.metaTone === 'warn'
                  ? 'var(--xplore-semantic-warn)'
                  : item.metaTone === 'cyan'
                    ? 'var(--xplore-accent-cyan)'
                    : 'var(--xplore-text-muted)';
            return (
              <button
                key={item.id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                data-spotlight-active={active ? 'true' : 'false'}
                className="xploreos-context-item"
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => {
                  uiSfx.clickThunk();
                  item.run();
                }}
                style={
                  active
                    ? {
                        background: 'var(--xplore-surface-tile-hover)',
                        outline: '1px solid var(--xplore-accent-cyan)',
                      }
                    : undefined
                }
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  {item.icon}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.label}
                  </span>
                </span>
                <span style={{ fontSize: 11.5, color: toneColor, flexShrink: 0 }}>{item.meta}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="xplore-spotlight"
      onClick={(e) => e.stopPropagation()}
      className="xploreos-save-sheet"
      style={{
        position: 'absolute',
        top: 68,
        left: '50%',
        transform: 'translateX(-50%)',
        width: 560,
        maxWidth: '92vw',
        maxHeight: '72vh',
        overflowY: 'auto',
        background:
          visualTheme === 'xplore' || visualTheme === 'obsidian'
            ? 'rgba(16, 22, 31, 0.97)'
            : 'var(--xplore-surface-elevated)',
        color: 'var(--xplore-text-primary)',
        border: '1px solid var(--xplore-border-strong)',
        borderRadius: 16,
        padding: 16,
        boxShadow: visualTheme === 'toybox' ? '5px 5px 0 #1E293B' : '0 26px 64px rgba(0, 0, 0, 0.42)',
        zIndex: 92,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          paddingBottom: 12,
          borderBottom: '1px solid var(--xplore-border-hairline)',
          marginBottom: 12,
        }}
      >
        <Search size={18} color="var(--xplore-text-muted)" />
        <input
          ref={inputRef}
          data-testid="spotlight-input"
          autoFocus
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search apps, files, math (24*7), units (5 ft to in), or timer 10m..."
          className="xploreos-story-input"
          style={{
            flex: 1,
            border: 'none',
            background: 'transparent',
            fontSize: 16,
            fontWeight: 500,
            outline: 'none',
            color: 'var(--xplore-text-primary)',
          }}
        />
        <button
          type="button"
          data-testid="spotlight-mic-btn"
          className={`xploreos-pill-btn ${spotlightDictating || dictation.status === 'listening' ? 'xploreos-pill-green' : ''}`}
          onPointerDown={(e) => {
            e.preventDefault();
            if (spotlightDictating) void onStopDictation();
            else void onStartDictation();
          }}
          onPointerUp={() => {
            if (spotlightDictating && Date.now() - spotlightTalkStartedAtRef.current > 280) {
              void onStopDictation();
            }
          }}
          onPointerCancel={() => {
            if (spotlightDictating) void onStopDictation();
          }}
          style={{ padding: '4px 9px', fontSize: 12, flexShrink: 0 }}
          title="Hold to dictate your search (or hold Right ⌘)"
        >
          <Mic size={13} />
          <span>{spotlightDictating || dictation.status === 'listening' ? 'Listening...' : 'Talk'}</span>
        </button>
        <span
          style={{
            fontSize: 11,
            fontFamily: 'var(--xplore-font-mono)',
            padding: '3px 7px',
            borderRadius: 6,
            background: 'var(--xplore-surface-tile)',
            border: '1px solid var(--xplore-border-hairline)',
            color: 'var(--xplore-text-muted)',
          }}
        >
          ↑↓ ↵
        </span>
      </div>

      {/* Live Math & Unit Conversion Card */}
      {mathResult && (
        <div
          data-testid="spotlight-math-card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '10px 12px',
            marginBottom: 12,
            borderRadius: 12,
            background: 'var(--xplore-surface-tile)',
            border: '1px solid var(--xplore-accent-cyan)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Calculator size={18} color="var(--xplore-accent-cyan)" />
            <div>
              <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)' }}>{mathResult.expression}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--xplore-text-primary)' }}>
                = {mathResult.formatted}
              </div>
            </div>
          </div>
          <div style={{ display: 'inline-flex', gap: 6 }}>
            <button
              type="button"
              className="xploreos-pill-btn"
              style={{ padding: '5px 9px', fontSize: 12 }}
              onClick={() => void speakText(mathResult.spoken)}
              title="Read aloud"
            >
              <Volume2 size={13} />
            </button>
            <button
              type="button"
              className="xploreos-pill-btn xploreos-pill-blue"
              style={{ padding: '5px 10px', fontSize: 12 }}
              onClick={copyMathAnswer}
            >
              <Copy size={12} /> Copy
            </button>
          </div>
        </div>
      )}

      {/* Offline Kid Dictionary Card */}
      {dictEntry && (
        <div
          data-testid="spotlight-dictionary-card"
          style={{
            padding: '10px 12px',
            marginBottom: 12,
            borderRadius: 12,
            background: 'var(--xplore-surface-tile)',
            border: '1px solid var(--xplore-border-strong)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <BookOpen size={15} color="var(--xplore-semantic-ok)" />
              <strong style={{ fontSize: 14.5 }}>{dictEntry.word}</strong>
              <span style={{ fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)', color: 'var(--xplore-accent-cyan)' }}>
                {dictEntry.syllables}
              </span>
              <span style={{ fontSize: 11, color: 'var(--xplore-text-muted)' }}>({dictEntry.partOfSpeech})</span>
            </div>
            <button
              type="button"
              className="xploreos-pill-btn"
              style={{ padding: '4px 8px', fontSize: 11.5 }}
              onClick={() => void speakText(`${dictEntry.word}. ${dictEntry.definition}`)}
            >
              <Volume2 size={12} /> Say
            </button>
          </div>
          <div style={{ fontSize: 13, color: 'var(--xplore-text-primary)', lineHeight: 1.4 }}>{dictEntry.definition}</div>
          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)', marginTop: 4, fontStyle: 'italic' }}>
            “{dictEntry.example}”
          </div>
        </div>
      )}

      {renderSection('quick', 'QUICK OS ACTIONS')}
      {renderSection('apps', 'APPS')}
      {renderSection('files', 'FILES')}

      {items.length === 0 && !mathResult && !dictEntry && (
        <div style={{ padding: '14px 8px', textAlign: 'center', fontSize: 13, color: 'var(--xplore-text-muted)' }}>
          No matching apps or files. Try typing a math problem like <code>18 * 4</code> or <code>timer 10m</code>.
        </div>
      )}
    </div>
  );
});

SpotlightOverlay.displayName = 'SpotlightOverlay';
