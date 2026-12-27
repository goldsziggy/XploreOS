import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppManifest,
  GamePackageSpec,
  GameProgressSummary,
  GameSaveSlot,
  GamepadsState,
  VisualTheme,
} from '@xploreos/shared';
import {
  ArrowLeft,
  CheckCircle2,
  Disc3,
  Gamepad2,
  HardDrive,
  Keyboard,
  Lock,
  Maximize2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  createGameSaveSlot,
  deleteGameSaveSlot,
  fallbackGamePackageSpec,
  fetchGamePackage,
  resolveLoopbackUrl,
  speakText,
  stopAllSpeech,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import { PhysicalMediaStage } from '../components/PhysicalMediaStage';
import { GlyphkinOpenBoxUpdater } from '../components/GlyphkinOpenBoxUpdater';
import { XploreLogo } from '../components/XploreLogo';

export type DifficultyTier = 'core' | 'medium' | 'hard';

export interface GameLaunchOptions {
  tier?: DifficultyTier;
  slotId?: string;
  fullscreen?: boolean;
}

export interface GameOpenBoxProps {
  app: AppManifest;
  visualTheme: VisualTheme;
  progress?: GameProgressSummary;
  unlockedSlugs: string[];
  freeExploreMode: boolean;
  coins: number;
  rattlingSlug: string | null;
  gamepads?: GamepadsState;
  browserGamepadNames?: string[];
  onOpenControllers?: () => void;
  onBack: () => void;
  onLaunch: (app: AppManifest, opts?: GameLaunchOptions) => void;
}

const PROCEDURAL_TIERS: Array<{ id: DifficultyTier; label: string; hint: string }> = [
  { id: 'core', label: 'Core', hint: 'Foundations' },
  { id: 'medium', label: 'Medium', hint: 'Grade 1-2' },
  { id: 'hard', label: 'Extended Hard', hint: 'Challenge' },
];

export const GameOpenBox: React.FC<GameOpenBoxProps> = React.memo(
  ({
    app,
    progress: initialProgress,
    unlockedSlugs,
    freeExploreMode,
    coins,
    rattlingSlug,
    gamepads,
    browserGamepadNames = [],
    onOpenControllers,
    onBack,
    onLaunch,
  }) => {
    const [spec, setSpec] = useState<GamePackageSpec>(() => app.packageSpec ?? fallbackGamePackageSpec(app));
    const [slots, setSlots] = useState<GameSaveSlot[]>([]);
    const [progress, setProgress] = useState<GameProgressSummary>(
      initialProgress ?? { roundsCompleted: 0, accuracyPercent: 0, progressPercent: 0, lastPlayedAt: null }
    );
    const [selectedTier, setSelectedTier] = useState<DifficultyTier>(initialProgress?.bestTier ?? 'core');
    const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
    const [savingSlot, setSavingSlot] = useState(false);
    const [launching, setLaunching] = useState(false);
    const [readingAloud, setReadingAloud] = useState(false);
    const [manualOpen, setManualOpen] = useState(false);
    const openBoxRootRef = useRef<HTMLDivElement | null>(null);

    const isPlay = app.economyTier === 'play';
    const isUnlocked = !isPlay || freeExploreMode || unlockedSlugs.includes(app.slug);
    const isLocked = isPlay && !isUnlocked;
    const cost = app.unlockCostCoins || 20;
    const earn = app.earnCoinsPer15Min || 15;
    const isProcedural =
      app.runner === 'webapp' &&
      app.webapp?.mode === 'local-bundle' &&
      spec.mediaType === 'xplore-module';
    const effectiveControls =
      spec.controlsMap && spec.controlsMap.length > 0
        ? spec.controlsMap
        : fallbackGamePackageSpec(app).controlsMap;
    const realScreenshots = spec.backScreenshots
      .filter((u) => Boolean(u) && u !== spec.frontCoverUrl && u !== app.iconUrl)
      .slice(0, 4)
      .map((u) => resolveLoopbackUrl(u));

    useEffect(() => {
      uiSfx.preloadPackaging();
      const base = app.packageSpec ?? fallbackGamePackageSpec(app);
      setSpec(base);
      setLaunching(false);
      setSelectedSlotId(null);
      if (base.mediaType === 'cd-jewel') uiSfx.jewelCaseOpen();
      else uiSfx.boxFlapOpen();

      let cancelled = false;
      void fetchGamePackage(app.slug).then((res) => {
        if (cancelled) return;
        if (res.packageSpec) setSpec(res.packageSpec);
        setSlots(res.slots);
        if (res.slots[0]) setSelectedSlotId(res.slots[0].slotId);
        if (res.progress) {
          setProgress(res.progress);
          if (res.progress.bestTier) setSelectedTier(res.progress.bestTier);
        }
      });

      return () => {
        cancelled = true;
        stopAllSpeech();
      };
    }, [app]);

    // Escape returns to Library Shelf unless the manual modal is open
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !manualOpen) {
          e.preventDefault();
          uiSfx.clickThunk();
          onBack();
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [manualOpen, onBack]);

    const handleReadAloud = useCallback(() => {
      if (readingAloud) {
        stopAllSpeech();
        setReadingAloud(false);
        return;
      }
      const summary = `${app.title}. ${spec.tagline || app.subtitle}. ${spec.featureBullets.slice(0, 2).join('. ')}.`;
      setReadingAloud(true);
      void speakText(summary, { onEnd: () => setReadingAloud(false) });
    }, [app.subtitle, app.title, readingAloud, spec.featureBullets, spec.tagline]);

    const handleCreateSlot = async () => {
      if (savingSlot) return;
      setSavingSlot(true);
      uiSfx.clickThunk();
      const nextNum = slots.length + 1;
      const tierLabel = selectedTier === 'hard' ? 'Extended Hard' : selectedTier === 'medium' ? 'Medium' : 'Core';
      const res = await createGameSaveSlot(app.slug, {
        label: `Slot ${nextNum}`,
        summary: isProcedural ? `${tierLabel} · ${progress.roundsCompleted} rounds` : `${spec.platformLabel} save`,
        playMinutes: Math.max(1, progress.roundsCompleted * 2),
        tier: isProcedural ? selectedTier : undefined,
      });
      if (res.ok && res.slots) {
        setSlots(res.slots);
        if (res.slot) setSelectedSlotId(res.slot.slotId);
      } else {
        // Offline local fallback slot preview
        const fallbackSlot: GameSaveSlot = {
          slotId: `slot-${nextNum}`,
          label: `Slot ${nextNum}`,
          updatedAt: new Date().toISOString(),
          playMinutes: Math.max(1, progress.roundsCompleted * 2),
          summary: isProcedural ? `${tierLabel} adventure` : `${spec.platformLabel} save`,
          thumbnailUrl: null,
          tier: isProcedural ? selectedTier : undefined,
        };
        setSlots((prev) => [fallbackSlot, ...prev]);
        setSelectedSlotId(fallbackSlot.slotId);
      }
      setSavingSlot(false);
    };

    const handleDeleteSlot = async (slotId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      uiSfx.clickThunk();
      const res = await deleteGameSaveSlot(app.slug, slotId);
      if (res.ok && res.slots) {
        setSlots(res.slots);
      } else {
        setSlots((prev) => prev.filter((s) => s.slotId !== slotId));
      }
      if (selectedSlotId === slotId) setSelectedSlotId(null);
    };

    const handlePlayClick = (launchFullscreen = false) => {
      if (launching) return;
      if (isLocked && coins < cost) {
        onLaunch(app, {
          tier: isProcedural ? selectedTier : undefined,
          slotId: selectedSlotId ?? undefined,
          fullscreen: launchFullscreen,
        });
        return;
      }
      uiSfx.cartInsertClunk();
      setLaunching(true);
      window.setTimeout(() => {
        setLaunching(false);
        onLaunch(app, {
          tier: isProcedural ? selectedTier : undefined,
          slotId: selectedSlotId ?? undefined,
          fullscreen: launchFullscreen,
        });
      }, 280);
    };

    const ctaLabel = isLocked
      ? `Unlock (${cost} Coins) & Play`
      : spec.mediaType === 'cd-jewel'
        ? 'Spin Disc & Play'
        : spec.mediaType === 'xplore-module'
          ? 'Load Module & Play'
          : 'Insert Cart & Play';

    return (
      <div ref={openBoxRootRef} className="xgl-openbox-root" data-testid={`game-openbox-${app.slug}`}>
        {/* Top Breadcrumb & Metadata Header */}
        <div className="xgl-openbox-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <button
              type="button"
              data-testid="openbox-back-btn"
              className="xgl-btn-secondary"
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => {
                uiSfx.clickThunk();
                onBack();
              }}
            >
              <ArrowLeft size={14} />
              Library
            </button>
            <div className="xgl-pill-row">
              {spec.mediaType === 'xplore-module' && (
                <span
                  className="xgl-badge"
                  data-testid="openbox-xploreos-seal"
                  style={{
                    borderColor: 'rgba(251, 191, 36, 0.55)',
                    background: 'rgba(15, 23, 42, 0.85)',
                    color: '#f8fafc',
                    gap: 5,
                  }}
                >
                  <XploreLogo variant="mark" size={14} alt="" />
                  XPLORE HD
                </span>
              )}
              <span className="xgl-badge accent">{spec.platformLabel}</span>
              <span className="xgl-badge">{spec.releaseYear}</span>
              <span className="xgl-badge">{spec.genre}</span>
              {spec.cachedOffline && (
                <span className="xgl-badge ok">
                  <CheckCircle2 size={11} /> Offline Ready
                </span>
              )}
            </div>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {app.slug === 'glyphkin' && <GlyphkinOpenBoxUpdater />}
            <button
              type="button"
              data-testid="openbox-read-aloud-btn"
              className={`xgl-btn-secondary ${readingAloud ? 'active' : ''}`}
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={handleReadAloud}
            >
              {readingAloud ? <VolumeX size={14} /> : <Volume2 size={14} />}
              {readingAloud ? 'Stop' : 'Read Aloud'}
            </button>
          </div>
        </div>

        {/* Two-Column Physical Media Stage + Inspector */}
        <div className="xgl-openbox-body">
          {/* Left Column: 60fps CSS-3D Physical Media Stage */}
          <div className="xgl-stage-col">
            <PhysicalMediaStage
              app={app}
              spec={spec}
              launching={launching}
              modalHostRef={openBoxRootRef}
              onManualOpenChange={setManualOpen}
            />
          </div>

          {/* Right Column: LaunchBox Detail Inspector */}
          <div className="xgl-inspector-col">
            {/* Title, Tagline, Economy & Progress */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800, letterSpacing: '-0.02em' }}>{app.title}</h2>
                {isLocked ? (
                  <span className="xgl-badge warn">
                    <Lock size={11} /> {cost} Coins
                  </span>
                ) : app.economyTier === 'learn' ? (
                  <span className="xgl-badge ok">+{earn} Coins</span>
                ) : (
                  <span className="xgl-badge ok">
                    <Sparkles size={11} /> {freeExploreMode ? 'Free Explore' : 'Unlocked'}
                  </span>
                )}
              </div>

              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.4, color: 'var(--xplore-text-secondary)' }}>
                {spec.tagline || app.subtitle}
              </p>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="xgl-progress-track" style={{ flex: 1 }}>
                  <div className="xgl-progress-fill" style={{ width: `${Math.max(4, progress.progressPercent)}%` }} />
                </div>
                <span
                  style={{
                    fontSize: 11,
                    fontFamily: 'var(--xplore-font-mono)',
                    color: 'var(--xplore-text-muted)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {progress.roundsCompleted > 0
                    ? `${progress.roundsCompleted} rounds · ${progress.accuracyPercent}%`
                    : 'Ready for first run'}
                </span>
              </div>
            </div>

            {/* Primary Tactile Launch CTA + Full Screen Option */}
            <div style={{ display: 'flex', gap: 8, width: '100%' }}>
              <button
                type="button"
                data-testid="openbox-play-cta"
                className={`xgl-btn-primary ${rattlingSlug === app.slug ? 'xploreos-card-rattle' : ''}`}
                disabled={launching}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => handlePlayClick(false)}
                style={{ flex: 1, padding: '11px 16px', fontSize: 14.5 }}
              >
                {spec.mediaType === 'cd-jewel' ? <Disc3 size={17} /> : <Play size={16} fill="currentColor" />}
                {launching ? 'Loading Media...' : ctaLabel}
              </button>
              <button
                type="button"
                data-testid="openbox-play-fullscreen-btn"
                className="xgl-btn-secondary"
                disabled={launching}
                title="Launch directly in Full Screen mode"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => handlePlayClick(true)}
                style={{ padding: '11px 14px', fontSize: 13.5, whiteSpace: 'nowrap' }}
              >
                <Maximize2 size={15} />
                Full Screen
              </button>
            </div>

            {/* Built-in Procedural Tier Selector (Core / Medium / Extended Hard) */}
            {isProcedural && (
              <div className="xgl-section-card" data-testid="openbox-tier-selector">
                <div className="xgl-section-heading">
                  <span>Difficulty Mode</span>
                  <span style={{ fontFamily: 'var(--xplore-font-mono)' }}>Adaptive DDA</span>
                </div>
                <div className="xgl-tier-row">
                  {PROCEDURAL_TIERS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      data-testid={`openbox-tier-${t.id}`}
                      className={`xgl-tier-btn ${selectedTier === t.id ? 'active' : ''}`}
                      onMouseEnter={() => uiSfx.hoverPop()}
                      onClick={() => {
                        uiSfx.clickThunk();
                        setSelectedTier(t.id);
                      }}
                    >
                      <div>{t.label}</div>
                      <div style={{ fontSize: 10, opacity: 0.78, fontWeight: 500 }}>{t.hint}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Real Back-of-Box Screenshots for Retro Cartridges & CD-ROMs */}
            {!isProcedural && realScreenshots.length > 0 && (
              <div className="xgl-section-card" data-testid="openbox-screenshots">
                <div className="xgl-section-heading">
                  <span>Back-of-Box Screenshots</span>
                  <span>{realScreenshots.length} captured</span>
                </div>
                <div className="xgl-screenshots-grid">
                  {realScreenshots.map((src, idx) => (
                    <div key={`${src}-${idx}`} className="xgl-screenshot-thumb">
                      <img
                        src={src}
                        alt={`${app.title} screenshot ${idx + 1}`}
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Visual Keyboard & USB Gamepad Controls Map */}
            <div className="xgl-section-card" data-testid="openbox-controls-map">
              <div className="xgl-section-heading">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Keyboard size={13} /> Keyboard &amp; Gamepad Controls
                </span>
                {(() => {
                  const connectedPad =
                    gamepads?.controllers.find((c) => c.connected)?.name ?? browserGamepadNames[0] ?? null;
                  return (
                    <button
                      type="button"
                      data-testid="openbox-controller-status-btn"
                      onClick={() => {
                        uiSfx.clickThunk();
                        onOpenControllers?.();
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        border: 'none',
                        background: 'transparent',
                        padding: 0,
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: onOpenControllers ? 'pointer' : 'default',
                        color: connectedPad ? 'var(--xplore-semantic-ok)' : 'var(--xplore-accent-cyan)',
                      }}
                    >
                      <Gamepad2 size={13} />
                      {connectedPad ? `${connectedPad} Ready` : 'USB & 8BitDo BT'}
                    </button>
                  );
                })()}
              </div>
              <div className="xgl-controls-grid">
                {effectiveControls.slice(0, 4).map((ctrl, idx) => (
                  <div key={idx} className="xgl-control-item">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, flexWrap: 'wrap' }}>
                      <span className="xgl-keycap">{ctrl.keys}</span>
                      {ctrl.gamepad && (
                        <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--xplore-text-muted)' }}>
                          {ctrl.gamepad}
                        </span>
                      )}
                    </div>
                    <div className="xgl-control-action">{ctrl.action}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Visual Per-Child Save State Slots */}
            <div className="xgl-section-card" data-testid="openbox-save-slots">
              <div className="xgl-section-heading">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <HardDrive size={13} /> Save State Slots
                </span>
                <span>{slots.length} saved</span>
              </div>
              <div className="xgl-slots-grid">
                {slots.slice(0, 2).map((slot) => {
                  const thumb = slot.thumbnailUrl
                    ? resolveLoopbackUrl(slot.thumbnailUrl)
                    : resolveLoopbackUrl(spec.frontCoverUrl || app.iconUrl);
                  return (
                    <div
                      key={slot.slotId}
                      role="button"
                      tabIndex={0}
                      data-testid={`save-slot-${slot.slotId}`}
                      className={`xgl-slot-card ${selectedSlotId === slot.slotId ? 'active' : ''}`}
                      onClick={() => {
                        uiSfx.clickThunk();
                        setSelectedSlotId(slot.slotId);
                        if (slot.tier) setSelectedTier(slot.tier);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedSlotId(slot.slotId);
                        }
                      }}
                    >
                      <div className="xgl-slot-thumb">
                        <img src={thumb} alt={slot.label} decoding="async" draggable={false} />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {slot.label}
                        </span>
                        <button
                          type="button"
                          aria-label={`Delete ${slot.label}`}
                          onClick={(e) => void handleDeleteSlot(slot.slotId, e)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--xplore-text-muted)',
                            cursor: 'pointer',
                            padding: 2,
                            display: 'grid',
                            placeItems: 'center',
                          }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--xplore-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {slot.summary || `${slot.playMinutes}m played`}
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  data-testid="openbox-new-slot-btn"
                  className="xgl-slot-card"
                  disabled={savingSlot}
                  onMouseEnter={() => uiSfx.hoverPop()}
                  onClick={() => void handleCreateSlot()}
                  style={{ alignItems: 'center', justifyContent: 'center', minHeight: 92, borderStyle: 'dashed' }}
                >
                  <Plus size={18} />
                  <span style={{ fontSize: 11.5, fontWeight: 700 }}>{savingSlot ? 'Saving...' : '+ New Slot'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

GameOpenBox.displayName = 'GameOpenBox';
