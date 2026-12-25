import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppManifest, DictationState, GameProgressSummary, GamepadsState, VisualTheme } from '@xploreos/shared';
import {
  Cpu,
  Disc3,
  Gamepad2,
  GraduationCap,
  Layers,
  Lock,
  Mic,
  PackageOpen,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fallbackGamePackageSpec,
  resolveLoopbackUrl,
  startDictation,
  stopDictation,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import { GameOpenBox, type GameLaunchOptions } from './GameOpenBox';
import { XploreLogo } from '../components/XploreLogo';
import '../styles/games-library.css';

export type LibraryCategory = 'all' | 'learn' | 'ai' | 'play' | 'cd-rom' | 'carts';

export interface GamesLibraryProps {
  apps: AppManifest[];
  visualTheme: VisualTheme;
  gameProgress: Record<string, GameProgressSummary>;
  unlockedSlugs: string[];
  freeExploreMode: boolean;
  coins: number;
  rattlingSlug: string | null;
  dictation: DictationState;
  gamepads?: GamepadsState;
  browserGamepadNames?: string[];
  focused?: boolean;
  onOpenControllers?: () => void;
  onDictationTranscript?: (text: string, transcriptId?: string, preferredTarget?: HTMLElement | null) => boolean;
  onLaunch: (app: AppManifest, opts?: GameLaunchOptions) => void;
  onViewChange?: (view: 'library' | 'open-box', gameTitle?: string) => void;
}

const AI_LAB_SLUGS = new Set(['token-loom', 'prompt-foundry', 'verification-bureau', 'torque-contraptions', 'clockwork-bug-bot']);
const CART_MEDIA_TYPES = new Set(['snes-cart', 'nes-cart', 'gba-cart', 'n64-cart', 'genesis-cart']);

function consoleShelfLabel(app: AppManifest): string | null {
  const spec = app.packageSpec ?? fallbackGamePackageSpec(app);
  if (spec.mediaType === 'xplore-module' && app.runner !== 'retro') return null;
  const label = (spec.platformLabel || '').toLowerCase();
  if (label.includes('super nintendo') || label.includes('snes') || label.includes('super 16-bit')) return 'SNES';
  if (label.includes('game boy advance') || label.includes('gba')) return 'GBA';
  if (label.includes('game boy')) return 'Game Boy';
  if (label.includes('nintendo ds') || label.includes('nds')) return 'NDS';
  if (label.includes('nintendo 64') || label.includes('n64')) return 'N64';
  if (label.includes('genesis') || label.includes('mega drive')) return 'Genesis';
  if (label.includes('playstation') || label.includes('ps1') || label.includes('psx')) return 'PS1';
  if (label.includes('saturn')) return 'Saturn';
  if (label.includes('game gear')) return 'Game Gear';
  if (label.includes('atari')) return 'Atari 2600';
  if (label.includes('virtual boy')) return 'Virtual Boy';
  if (label.includes('ms-dos') || label === 'dos' || label.includes('dos ')) return 'DOS';
  if (label.includes('nintendo entertainment') || /\bnes\b/.test(label)) return 'NES';
  switch (spec.mediaType) {
    case 'snes-cart':
      return 'SNES';
    case 'nes-cart':
      return 'NES';
    case 'gba-cart':
      return 'GBA';
    case 'n64-cart':
      return 'N64';
    case 'genesis-cart':
      return 'Genesis';
    case 'cd-jewel':
      return 'CD-ROM';
    default:
      return null;
  }
}

function mediaStripLabel(app: AppManifest): string {
  const consoleTag = consoleShelfLabel(app);
  if (consoleTag) return consoleTag.toUpperCase();
  const mt = app.packageSpec?.mediaType ?? fallbackGamePackageSpec(app).mediaType;
  switch (mt) {
    case 'snes-cart':
      return 'SNES';
    case 'nes-cart':
      return 'NES';
    case 'gba-cart':
      return 'GBA';
    case 'n64-cart':
      return 'N64';
    case 'genesis-cart':
      return 'GENESIS';
    case 'cd-jewel':
      return 'CD-ROM';
    default:
      return 'LAB MODULE';
  }
}

export const GamesLibrary: React.FC<GamesLibraryProps> = React.memo(
  ({
    apps,
    visualTheme,
    gameProgress,
    unlockedSlugs,
    freeExploreMode,
    coins,
    rattlingSlug,
    dictation,
    gamepads,
    browserGamepadNames = [],
    focused = true,
    onOpenControllers,
    onDictationTranscript,
    onLaunch,
    onViewChange,
  }) => {
    const [category, setCategory] = useState<LibraryCategory>('all');
    const [selectedConsole, setSelectedConsole] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
    const [inspectedSlug, setInspectedSlug] = useState<string | null>(null);
    const [voiceSearching, setVoiceSearching] = useState(false);

    const searchInputRef = useRef<HTMLInputElement | null>(null);

    // Filter out non-game builtin utilities (Compass, Finder, Story Writer, Mail) so the shelf feels like a genuine Games Library
    const gameApps = useMemo(
      () => apps.filter((a) => a.runner !== 'builtin'),
      [apps]
    );

    const specFor = useCallback((app: AppManifest) => app.packageSpec ?? fallbackGamePackageSpec(app), []);

    const categoryCounts = useMemo(() => {
      let learn = 0;
      let ai = 0;
      let play = 0;
      let cd = 0;
      let carts = 0;
      for (const app of gameApps) {
        const mt = specFor(app).mediaType;
        if (app.economyTier === 'learn') learn += 1;
        if (AI_LAB_SLUGS.has(app.slug)) ai += 1;
        if (app.economyTier === 'play') play += 1;
        if (mt === 'cd-jewel') cd += 1;
        if (CART_MEDIA_TYPES.has(mt)) carts += 1;
      }
      return { all: gameApps.length, learn, ai, play, 'cd-rom': cd, carts };
    }, [gameApps, specFor]);

    const consoleShelves = useMemo(() => {
      const counts = new Map<string, number>();
      for (const app of gameApps) {
        const label = consoleShelfLabel(app);
        if (!label) continue;
        counts.set(label, (counts.get(label) ?? 0) + 1);
      }
      return Array.from(counts.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    }, [gameApps]);

    const filteredApps = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      return gameApps.filter((app) => {
        const spec = specFor(app);
        if (selectedConsole) {
          if (consoleShelfLabel(app) !== selectedConsole) return false;
        } else {
          if (category === 'learn' && app.economyTier !== 'learn') return false;
          if (category === 'ai' && !AI_LAB_SLUGS.has(app.slug)) return false;
          if (category === 'play' && app.economyTier !== 'play') return false;
          if (category === 'cd-rom' && spec.mediaType !== 'cd-jewel') return false;
          if (category === 'carts' && !CART_MEDIA_TYPES.has(spec.mediaType)) return false;
        }

        if (!q) return true;
        return (
          app.title.toLowerCase().includes(q) ||
          app.subtitle.toLowerCase().includes(q) ||
          app.slug.toLowerCase().includes(q) ||
          spec.genre.toLowerCase().includes(q) ||
          spec.platformLabel.toLowerCase().includes(q) ||
          (consoleShelfLabel(app)?.toLowerCase().includes(q) ?? false)
        );
      });
    }, [category, gameApps, searchQuery, selectedConsole, specFor]);

    // Default hero selection
    const heroApp = useMemo(() => {
      if (selectedSlug) {
        const found = filteredApps.find((a) => a.slug === selectedSlug);
        if (found) return found;
      }
      return filteredApps[0] ?? gameApps[0] ?? null;
    }, [filteredApps, gameApps, selectedSlug]);

    const inspectedApp = useMemo(
      () => (inspectedSlug ? gameApps.find((a) => a.slug === inspectedSlug) ?? null : null),
      [gameApps, inspectedSlug]
    );

    useEffect(() => {
      uiSfx.preloadPackaging();
    }, []);

    useEffect(() => {
      onViewChange?.(inspectedApp ? 'open-box' : 'library', inspectedApp?.title);
    }, [inspectedApp, onViewChange]);

    // Keyboard navigation on Level 1 shelf: Arrow keys move hero spotlight, Enter/I opens Open Box
    useEffect(() => {
      if (!focused || inspectedApp) return;
      const onKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
          return;
        }
        if (filteredApps.length === 0) return;
        const curIdx = Math.max(0, filteredApps.findIndex((a) => a.slug === heroApp?.slug));

        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          const next = filteredApps[(curIdx + 1) % filteredApps.length];
          if (next) {
            uiSfx.hoverPop();
            setSelectedSlug(next.slug);
          }
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          const next = filteredApps[(curIdx - 1 + filteredApps.length) % filteredApps.length];
          if (next) {
            uiSfx.hoverPop();
            setSelectedSlug(next.slug);
          }
        } else if ((e.key === 'i' || e.key === 'I' || e.key === 'Enter') && heroApp && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          setInspectedSlug(heroApp.slug);
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [filteredApps, focused, heroApp, inspectedApp]);

    const handleVoiceDown = (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault(); // Prevent focus theft
      if (voiceSearching) return;
      setVoiceSearching(true);
      uiSfx.dictationStart();
      void startDictation();
    };

    const handleVoiceUp = () => {
      if (!voiceSearching) return;
      setVoiceSearching(false);
      uiSfx.dictationStop();
      void stopDictation().then((res) => {
        if (res.ok && res.text && res.text.trim()) {
          const clean = res.text.trim();
          setSearchQuery(clean);
          onDictationTranscript?.(clean, res.transcriptId, searchInputRef.current);
        }
      });
    };

    // Group shelves nicely on the default "All Games" view with no search query
    const shelves = useMemo(() => {
      if (selectedConsole || category !== 'all' || searchQuery.trim()) {
        const heading = searchQuery.trim()
          ? `Matches for "${searchQuery.trim()}"`
          : selectedConsole
            ? `${selectedConsole} Collection`
            : 'Collection';
        return [{ id: 'filtered', title: heading, items: filteredApps }];
      }
      const isRetroMedia = (app: AppManifest) =>
        specFor(app).mediaType !== 'xplore-module' || app.runner === 'retro';
      const gradeAndLearn = filteredApps.filter(
        (a) => a.economyTier === 'learn' && !AI_LAB_SLUGS.has(a.slug) && !isRetroMedia(a)
      );
      const aiAndLogic = filteredApps.filter((a) => AI_LAB_SLUGS.has(a.slug));
      const arcadeAndClassic = filteredApps.filter(
        (a) => isRetroMedia(a) || (a.economyTier !== 'learn' && !AI_LAB_SLUGS.has(a.slug))
      );
      return [
        { id: 'learn-lab', title: 'Learn Lab · Grade K–2 (+15 Coins)', items: gradeAndLearn },
        { id: 'ai-lab', title: 'AI, Logic & STEM Modules (+15 Coins)', items: aiAndLogic },
        { id: 'arcade-classics', title: 'Retro & Arcade Classics', items: arcadeAndClassic },
      ].filter((s) => s.items.length > 0);
    }, [category, filteredApps, searchQuery, selectedConsole, specFor]);

    // Level 2: LaunchBox Open Box Detail Inspector
    if (inspectedApp) {
      return (
        <div className="xgl-root" data-visual-theme={visualTheme} data-testid="games-library-root">
          <GameOpenBox
            app={inspectedApp}
            visualTheme={visualTheme}
            progress={gameProgress[inspectedApp.slug]}
            unlockedSlugs={unlockedSlugs}
            freeExploreMode={freeExploreMode}
            coins={coins}
            rattlingSlug={rattlingSlug}
            gamepads={gamepads}
            browserGamepadNames={browserGamepadNames}
            onOpenControllers={onOpenControllers}
            onBack={() => setInspectedSlug(null)}
            onLaunch={onLaunch}
          />
        </div>
      );
    }

    const heroSpec = heroApp ? specFor(heroApp) : null;
    const heroProgress = heroApp ? gameProgress[heroApp.slug] : undefined;
    const heroIsLocked = Boolean(
      heroApp && heroApp.economyTier === 'play' && !freeExploreMode && !unlockedSlugs.includes(heroApp.slug)
    );

    const sidebarItems: Array<{ id: LibraryCategory; label: string; icon: React.ReactNode }> = [
      { id: 'all', label: 'All Games', icon: <Layers size={14} /> },
      { id: 'learn', label: 'Learn Lab', icon: <GraduationCap size={14} /> },
      { id: 'ai', label: 'AI & Logic', icon: <Cpu size={14} /> },
      { id: 'play', label: 'Arcade & Play', icon: <Gamepad2 size={14} /> },
      { id: 'cd-rom', label: '90s CD-ROMs', icon: <Disc3 size={14} /> },
      { id: 'carts', label: 'Retro Carts', icon: <PackageOpen size={14} /> },
    ];

    return (
      <div className="xgl-root" data-visual-theme={visualTheme} data-testid="games-library-root">
        <div className="xgl-library-layout">
          {/* Left Console / Category Sidebar */}
          <aside className="xgl-sidebar" aria-label="Games Library Categories">
            <div className="xgl-search-box">
              <Search size={13} color="var(--xgl-sidebar-muted)" />
              <input
                ref={searchInputRef}
                type="text"
                data-testid="games-search-input"
                className="xgl-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search games..."
                aria-label="Search games"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--xgl-sidebar-muted)',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <button
              type="button"
              data-testid="games-voice-search-btn"
              className={`xgl-voice-btn ${voiceSearching || dictation.status === 'listening' ? 'recording' : ''}`}
              onPointerDown={handleVoiceDown}
              onPointerUp={handleVoiceUp}
              onPointerLeave={handleVoiceUp}
              onPointerCancel={handleVoiceUp}
            >
              <Mic size={13} />
              {voiceSearching ? 'Listening...' : 'Hold to Search · ⌘R'}
            </button>

            <div className="xgl-nav-label">Shelves &amp; Media</div>
            <nav className="xgl-nav-list">
              {sidebarItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`games-cat-${item.id}`}
                  className={`xgl-nav-btn ${!selectedConsole && category === item.id ? 'active' : ''}`}
                  onMouseEnter={() => uiSfx.hoverPop()}
                  onClick={() => {
                    uiSfx.clickThunk();
                    setSelectedConsole(null);
                    setCategory(item.id);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    {item.icon}
                    {item.label}
                  </span>
                  <span className="xgl-nav-count">{categoryCounts[item.id]}</span>
                </button>
              ))}
            </nav>

            {consoleShelves.length > 0 && (
              <>
                <div className="xgl-nav-label">Consoles</div>
                <nav className="xgl-nav-list" aria-label="Installed Consoles">
                  {consoleShelves.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      data-testid={`games-console-${c.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                      className={`xgl-nav-btn ${selectedConsole === c.label ? 'active' : ''}`}
                      onMouseEnter={() => uiSfx.hoverPop()}
                      onClick={() => {
                        uiSfx.clickThunk();
                        setSelectedConsole((prev) => (prev === c.label ? null : c.label));
                        setCategory('all');
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                        <Gamepad2 size={13} />
                        {c.label}
                      </span>
                      <span className="xgl-nav-count">{c.count}</span>
                    </button>
                  ))}
                </nav>
              </>
            )}

            <div className="xgl-sidebar-footer">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span>Piggy Bank</span>
                <strong style={{ color: visualTheme === 'xplore' ? '#fdba74' : 'var(--xgl-sidebar-text)' }}>
                  {coins} Coins
                </strong>
              </div>
              {freeExploreMode && (
                <span className="xgl-badge ok" style={{ justifyContent: 'center' }}>
                  <Sparkles size={11} /> Free Explore On
                </span>
              )}
              <div style={{ fontSize: 10.5, opacity: 0.78 }}>
                Tip: Click any box or press <strong>I</strong> to inspect in 3D!
              </div>
            </div>
          </aside>

          {/* Main Content: Dynamic Hero Spotlight + 2:3 Poster Shelves */}
          <main className="xgl-main">
            {/* Widescreen Hero Spotlight */}
            {heroApp && heroSpec && (
              <section className="xgl-hero" data-testid="games-hero-spotlight" aria-label="Featured Game Spotlight">
                <div className="xgl-hero-poster">
                  <img
                    src={resolveLoopbackUrl(heroSpec.frontCoverUrl || heroApp.iconUrl)}
                    alt={heroApp.title}
                    decoding="async"
                    draggable={false}
                  />
                </div>

                <div className="xgl-hero-meta">
                  <div className="xgl-pill-row">
                    <span className="xgl-badge accent">{heroSpec.platformLabel}</span>
                    <span className="xgl-badge">{heroSpec.releaseYear}</span>
                    <span className="xgl-badge">{heroSpec.genre}</span>
                    {heroIsLocked ? (
                      <span className="xgl-badge warn">
                        <Lock size={10} /> {heroApp.unlockCostCoins || 20} Coins
                      </span>
                    ) : heroApp.economyTier === 'learn' ? (
                      <span className="xgl-badge ok">+{heroApp.earnCoinsPer15Min || 15} Coins</span>
                    ) : (
                      <span className="xgl-badge ok">{freeExploreMode ? 'Free Explore' : 'Unlocked'}</span>
                    )}
                  </div>

                  <h2 className="xgl-hero-title">{heroApp.title}</h2>
                  <p className="xgl-hero-tagline">{heroSpec.tagline || heroApp.subtitle}</p>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 2 }}>
                    <div className="xgl-progress-track" style={{ maxWidth: 210 }}>
                      <div
                        className="xgl-progress-fill"
                        style={{ width: `${Math.max(5, heroProgress?.progressPercent ?? 0)}%` }}
                      />
                    </div>
                    <span style={{ fontSize: 11, fontFamily: 'var(--xplore-font-mono)', color: 'var(--xplore-text-muted)' }}>
                      {heroProgress?.roundsCompleted
                        ? `${heroProgress.roundsCompleted} rounds · ${heroProgress.accuracyPercent}%`
                        : 'New Adventure'}
                    </span>
                  </div>
                </div>

                <div className="xgl-hero-actions">
                  <button
                    type="button"
                    data-testid="hero-inspect-box-btn"
                    className="xgl-btn-primary"
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => setInspectedSlug(heroApp.slug)}
                  >
                    <PackageOpen size={15} />
                    Open Box (I)
                  </button>
                  <button
                    type="button"
                    data-testid="hero-quick-play-btn"
                    className="xgl-btn-secondary"
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => onLaunch(heroApp)}
                  >
                    <Play size={13} fill="currentColor" />
                    Quick Play
                  </button>
                </div>
              </section>
            )}

            {/* 2:3 Poster Shelves */}
            {filteredApps.length === 0 ? (
              <div style={{ margin: 'auto', textAlign: 'center', padding: 36, color: 'var(--xplore-text-muted)' }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--xplore-text-primary)' }}>
                  No games in this shelf yet
                </div>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>
                  Try switching back to All Games, or ask a grown-up to add classic CD-ROMs or cartridges from Parent Console.
                </div>
              </div>
            ) : (
              shelves.map((shelf) => (
                <section key={shelf.id} className="xgl-shelf" aria-label={shelf.title}>
                  <div className="xgl-shelf-header">
                    <h3 className="xgl-shelf-title">{shelf.title}</h3>
                    <span style={{ fontSize: 11, fontFamily: 'var(--xplore-font-mono)', color: 'var(--xplore-text-muted)' }}>
                      {shelf.items.length} titles
                    </span>
                  </div>

                  <div className="xgl-shelf-grid">
                    {shelf.items.map((app) => {
                      const spec = specFor(app);
                      const prog = gameProgress[app.slug];
                      const isPlay = app.economyTier === 'play';
                      const isLocked = isPlay && !freeExploreMode && !unlockedSlugs.includes(app.slug);
                      const isSelected = heroApp?.slug === app.slug;

                      return (
                        <button
                          key={app.slug}
                          type="button"
                          data-testid={`games-poster-${app.slug}`}
                          className={`xgl-poster-card ${isSelected ? 'selected' : ''} ${rattlingSlug === app.slug ? 'xploreos-card-rattle' : ''}`}
                          onMouseEnter={() => {
                            uiSfx.hoverPop();
                            setSelectedSlug(app.slug);
                          }}
                          onFocus={() => setSelectedSlug(app.slug)}
                          onClick={() => setInspectedSlug(app.slug)}
                        >
                          <div className="xgl-poster-art-wrap">
                            <img
                              src={resolveLoopbackUrl(spec.frontCoverUrl || app.iconUrl)}
                              alt={app.title}
                              loading="lazy"
                              decoding="async"
                              draggable={false}
                              style={{ opacity: isLocked ? 0.72 : 1 }}
                            />
                            <div className="xgl-poster-strip">
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                {spec.mediaType === 'xplore-module' && <XploreLogo variant="mark" size={11} alt="" />}
                                {mediaStripLabel(app)}
                              </span>
                              <span>{spec.releaseYear}</span>
                            </div>
                            {isLocked ? (
                              <span className="xgl-poster-economy locked">
                                <Lock size={10} /> {app.unlockCostCoins || 20}
                              </span>
                            ) : app.economyTier === 'learn' ? (
                              <span className="xgl-poster-economy earn">+{app.earnCoinsPer15Min || 15} Coins</span>
                            ) : (
                              <span className="xgl-poster-economy unlocked">
                                {freeExploreMode ? 'Free' : 'Unlocked'}
                              </span>
                            )}
                          </div>

                          <div className="xgl-poster-body">
                            <div className="xgl-poster-name">{app.title}</div>
                            <div className="xgl-poster-sub">{spec.genre}</div>
                            <div className="xgl-progress-track">
                              <div
                                className="xgl-progress-fill"
                                style={{ width: `${Math.max(4, prog?.progressPercent ?? 0)}%` }}
                              />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </main>
        </div>
      </div>
    );
  }
);

GamesLibrary.displayName = 'GamesLibrary';
