import React from 'react';
import type { AppManifest } from '@xploreos/shared';
import {
  ArrowRight,
  BookOpen,
  FileText,
  Gamepad2,
  GraduationCap,
  PackageOpen,
  Presentation,
  Sparkles,
} from 'lucide-react';
import { resolveLoopbackUrl } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

export type AppsFilter = 'all' | 'learn' | 'office' | 'create' | 'play';
export type OfficeAppId = 'docs' | 'slides';

export interface AppsLauncherProps {
  apps: AppManifest[];
  filter: AppsFilter;
  unlockedSlugs: string[];
  freeExploreMode: boolean;
  rattlingSlug: string | null;
  onFilterChange: (filter: AppsFilter) => void;
  onLaunch: (app: AppManifest) => void;
  onOpenOfficeApp?: (appId: OfficeAppId) => void;
  onOpenGamesLibrary?: () => void;
  onOpenEducationCenter?: () => void;
  onOpenClassroom?: () => void;
}

const FILTER_TABS: Array<{ id: AppsFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'learn', label: 'Learn' },
  { id: 'office', label: 'Office' },
  { id: 'create', label: 'Create' },
  { id: 'play', label: 'Play' },
];

interface OfficeAppCardSpec {
  id: OfficeAppId;
  slug: string;
  title: string;
  subtitle: string;
  badge: string;
  accent: string;
  gradient: string;
  icon: 'docs' | 'slides';
}

export const OFFICE_APP_CARDS: readonly OfficeAppCardSpec[] = [
  {
    id: 'docs',
    slug: 'xplore-docs',
    title: 'Xplore Docs',
    subtitle: 'Write stories, book reports & school papers with formatting, voice & art',
    badge: 'Word · Docs',
    accent: '#38BDF8',
    gradient: 'linear-gradient(135deg, #0C4A6E 0%, #0369A1 55%, #0284C7 100%)',
    icon: 'docs',
  },
  {
    id: 'slides',
    slug: 'slide-studio',
    title: 'Slide Studio',
    subtitle: 'Design colorful presentations with themes, drawings & full-screen slideshow',
    badge: 'Slides · Deck',
    accent: '#F97316',
    gradient: 'linear-gradient(135deg, #7C2D12 0%, #C2410C 55%, #EA580C 100%)',
    icon: 'slides',
  },
];

function OfficeCardArt({ spec }: { spec: OfficeAppCardSpec }) {
  if (spec.icon === 'docs') {
    return (
      <div
        style={{
          width: '100%',
          aspectRatio: '16 / 10',
          background: spec.gradient,
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 14,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: 82,
            height: 92,
            borderRadius: 9,
            background: '#F8FAFC',
            boxShadow: '0 10px 22px rgba(2, 6, 23, 0.35)',
            padding: '10px 9px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <FileText size={14} color="#0284C7" />
            <div style={{ height: 6, flex: 1, borderRadius: 3, background: '#0284C7' }} />
          </div>
          <div style={{ height: 4, width: '92%', borderRadius: 2, background: '#94A3B8' }} />
          <div style={{ height: 4, width: '78%', borderRadius: 2, background: '#CBD5E1' }} />
          <div style={{ height: 4, width: '86%', borderRadius: 2, background: '#CBD5E1' }} />
          <div style={{ height: 18, width: '100%', borderRadius: 4, background: '#E0F2FE', marginTop: 2 }} />
        </div>
        <span
          style={{
            position: 'absolute',
            top: 8,
            right: 8,
            padding: '2px 7px',
            borderRadius: 6,
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            background: 'rgba(15, 23, 42, 0.72)',
            color: '#E0F2FE',
          }}
        >
          Office
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        width: '100%',
        aspectRatio: '16 / 10',
        background: spec.gradient,
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 14,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: 112,
          height: 74,
          borderRadius: 9,
          background: '#FFF7ED',
          boxShadow: '0 10px 22px rgba(2, 6, 23, 0.35)',
          padding: '9px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <Presentation size={14} color="#EA580C" />
          <div style={{ height: 6, flex: 1, borderRadius: 3, background: '#EA580C' }} />
        </div>
        <div style={{ display: 'flex', gap: 6, flex: 1 }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, justifyContent: 'center' }}>
            <div style={{ height: 4, width: '90%', borderRadius: 2, background: '#9A3412' }} />
            <div style={{ height: 4, width: '72%', borderRadius: 2, background: '#FDBA74' }} />
            <div style={{ height: 4, width: '80%', borderRadius: 2, background: '#FDBA74' }} />
          </div>
          <div
            style={{
              width: 34,
              borderRadius: 5,
              background: 'linear-gradient(135deg, #38BDF8, #10B981)',
            }}
          />
        </div>
      </div>
      <span
        style={{
          position: 'absolute',
          top: 8,
          right: 8,
          padding: '2px 7px',
          borderRadius: 6,
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          background: 'rgba(15, 23, 42, 0.72)',
          color: '#FFEDD5',
        }}
      >
        Office
      </span>
    </div>
  );
}

export const AppsLauncher: React.FC<AppsLauncherProps> = React.memo(({
  apps,
  filter,
  unlockedSlugs,
  freeExploreMode,
  rattlingSlug,
  onFilterChange,
  onLaunch,
  onOpenOfficeApp,
  onOpenGamesLibrary,
  onOpenEducationCenter,
  onOpenClassroom,
}) => {
  // Keep Play games inside the dedicated 3D Games Library so the App Store focuses cleanly on Apps, Office & Learning.
  const playApps = apps.filter((app) => app.economyTier === 'play');
  const learningAndCreateApps = apps.filter((app) => app.economyTier !== 'play');
  const filteredCatalogApps =
    filter === 'all'
      ? learningAndCreateApps
      : filter === 'learn'
        ? apps.filter((app) => app.economyTier === 'learn')
        : filter === 'create'
          ? apps.filter((app) => app.economyTier === 'create')
          : [];

  const showOfficeCards = filter === 'all' || filter === 'office';
  const unlockedPlayCount = freeExploreMode
    ? playApps.length
    : playApps.filter((a) => unlockedSlugs.includes(a.slug)).length;

  return (
    <div
      data-testid="xplore-launchpad"
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        padding: '14px 18px 18px',
        background: 'var(--xplore-surface-window)',
        color: 'var(--xplore-text-primary)',
      }}
    >
      {/* Simplified Segmented Category Bar */}
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div
          role="tablist"
          aria-label="Filter Apps"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: 4,
            borderRadius: 999,
            background: 'var(--xplore-surface-tile)',
            border: '1px solid var(--xplore-border-hairline)',
          }}
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`apps-filter-${tab.id}`}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  onFilterChange(tab.id);
                }}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '6px 16px',
                  fontSize: 13.5,
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                  background: active ? 'var(--xplore-accent)' : 'transparent',
                  color: active ? '#0F172A' : 'var(--xplore-text-secondary)',
                  transition: 'background 110ms ease, color 110ms ease',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {freeExploreMode && (
          <span
            data-testid="apps-free-explore-badge"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 11px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 600,
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid var(--xplore-semantic-ok)',
              color: 'var(--xplore-semantic-ok)',
            }}
          >
            <Sparkles size={13} />
            Free Explore Active
          </span>
        )}
      </div>

      {/* Play Tab: Single Clean Portal Button into the Full Games Library */}
      {filter === 'play' ? (
        <div
          data-testid="apps-play-portal"
          style={{
            flex: 1,
            display: 'grid',
            placeItems: 'center',
            padding: 20,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 460,
              borderRadius: 20,
              padding: '28px 26px',
              background: 'var(--xplore-surface-tile)',
              border: '1px solid var(--xplore-border-strong)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 14,
            }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: 18,
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.36)',
                color: 'var(--xplore-accent-cyan, #38BDF8)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Gamepad2 size={32} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>
                XploreOS Games Library
              </h2>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--xplore-text-muted)', lineHeight: 1.5 }}>
                All arcade &amp; classic games live in the full 3D Games Library with box art, manuals, save slots, and
                controller support.
              </p>
            </div>

            {playApps.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'var(--xplore-surface-elevated)',
                    border: '1px solid var(--xplore-border-hairline)',
                    color: 'var(--xplore-text-secondary)',
                  }}
                >
                  {playApps.length} {playApps.length === 1 ? 'Game' : 'Games'} Installed
                </span>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'rgba(16, 185, 129, 0.14)',
                    border: '1px solid var(--xplore-semantic-ok)',
                    color: 'var(--xplore-semantic-ok)',
                  }}
                >
                  {freeExploreMode ? 'Free Explore · All Open' : `${unlockedPlayCount} Unlocked`}
                </span>
              </div>
            )}

            <button
              type="button"
              data-testid="apps-open-games-library-btn"
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => {
                uiSfx.clickThunk();
                onOpenGamesLibrary?.();
              }}
              style={{
                marginTop: 4,
                minHeight: 46,
                padding: '10px 22px',
                borderRadius: 13,
                border: 'none',
                background: 'var(--xplore-accent, #38BDF8)',
                color: '#0F172A',
                fontSize: 14.5,
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer',
              }}
            >
              <PackageOpen size={17} />
              <span>Open Games Library</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            padding: '2px 4px 10px 2px',
          }}
        >
          {/* Office Section (Docs + Slide Studio) */}
          {showOfficeCards && (
            <section data-testid="apps-office-section" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: 'var(--xplore-text-muted)',
                  }}
                >
                  Office Suite · Word &amp; Slides
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)' }}>
                  Offline-safe · Auto-saved to Desk
                </span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                  gap: 14,
                }}
              >
                {OFFICE_APP_CARDS.map((spec) => (
                  <button
                    key={spec.id}
                    type="button"
                    data-testid={`office-card-${spec.id}`}
                    className="xploreos-app-card"
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => {
                      uiSfx.clickThunk();
                      onOpenOfficeApp?.(spec.id);
                    }}
                  >
                    <OfficeCardArt spec={spec} />
                    <div
                      style={{
                        padding: '11px 12px 12px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 8,
                        flex: 1,
                        justifyContent: 'space-between',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'center', width: '100%' }}>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: 700,
                            color: 'var(--xplore-text-primary)',
                            lineHeight: 1.25,
                            textAlign: 'center',
                          }}
                        >
                          {spec.title}
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 500,
                            color: 'var(--xplore-text-muted)',
                            lineHeight: 1.35,
                            textAlign: 'center',
                          }}
                        >
                          {spec.subtitle}
                        </div>
                      </div>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '3px 11px',
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 700,
                          background: `${spec.accent}22`,
                          border: `1px solid ${spec.accent}`,
                          color: spec.accent,
                        }}
                      >
                        {spec.badge}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Learning & Creative Apps Grid */}
          {filter !== 'office' && (
            <section data-testid="apps-learning-section" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filter === 'all' && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      color: 'var(--xplore-text-muted)',
                    }}
                  >
                    Learning &amp; Studio Apps
                  </span>
                  {onOpenGamesLibrary && (
                    <button
                      type="button"
                      data-testid="apps-inline-games-link"
                      onMouseEnter={() => uiSfx.hoverPop()}
                      onClick={() => {
                        uiSfx.clickThunk();
                        onOpenGamesLibrary();
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--xplore-accent-cyan, #38BDF8)',
                        fontSize: 12,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      <Gamepad2 size={13} />
                      <span>Looking for games? Open Games Library →</span>
                    </button>
                  )}
                </div>
              )}

              {filteredCatalogApps.length === 0 ? (
                <div
                  style={{
                    margin: '24px auto',
                    textAlign: 'center',
                    color: 'var(--xplore-text-muted)',
                    padding: 20,
                  }}
                >
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--xplore-text-primary)' }}>
                    No apps in this category yet
                  </div>
                  <div style={{ fontSize: 13, marginTop: 4 }}>
                    Switch to All or Office to see your learning tools and studio apps.
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(174px, 1fr))',
                    gridAutoRows: 'max-content',
                    gap: 14,
                    alignContent: 'start',
                  }}
                >
                  {onOpenEducationCenter && (filter === 'all' || filter === 'learn') && (
                    <button
                      type="button"
                      data-testid="launchpad-card-education-center"
                      className="xploreos-app-card"
                      onMouseEnter={() => uiSfx.hoverPop()}
                      onClick={() => {
                        uiSfx.clickThunk();
                        onOpenEducationCenter();
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          aspectRatio: '16 / 10',
                          flexShrink: 0,
                          background: 'linear-gradient(135deg, #0F3D3E 0%, #115E59 55%, #0D9488 100%)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          position: 'relative',
                        }}
                      >
                        <div
                          style={{
                            width: 58,
                            height: 58,
                            borderRadius: 16,
                            background: 'rgba(15, 23, 42, 0.45)',
                            border: '1.5px solid rgba(153, 246, 228, 0.55)',
                            color: '#99F6E4',
                            display: 'grid',
                            placeItems: 'center',
                          }}
                        >
                          <GraduationCap size={30} strokeWidth={1.9} />
                        </div>
                        <span
                          style={{
                            position: 'absolute',
                            top: 8,
                            right: 8,
                            padding: '2px 7px',
                            borderRadius: 6,
                            fontSize: 10,
                            fontWeight: 700,
                            letterSpacing: '0.04em',
                            textTransform: 'uppercase',
                            background: 'rgba(15, 23, 42, 0.72)',
                            color: '#CCFBF1',
                          }}
                        >
                          School
                        </span>
                      </div>
                      <div
                        style={{
                          padding: '11px 10px 12px',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 8,
                          flex: 1,
                          justifyContent: 'space-between',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'center', width: '100%' }}>
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 700,
                              color: 'var(--xplore-text-primary)',
                              lineHeight: 1.25,
                              textAlign: 'center',
                            }}
                          >
                            Education Center
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              fontWeight: 500,
                              color: 'var(--xplore-text-muted)',
                              lineHeight: 1.3,
                              textAlign: 'center',
                            }}
                          >
                            Grades, subjects, worksheets &amp; Compass practice
                          </div>
                        </div>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '3px 11px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 600,
                            background: 'rgba(16, 185, 129, 0.14)',
                            border: '1px solid var(--xplore-semantic-ok)',
                            color: 'var(--xplore-semantic-ok)',
                          }}
                        >
                          Grades · Practice
                        </span>
                      </div>
                    </button>
                  )}
                  {onOpenClassroom && (filter === 'all' || filter === 'learn') && (
                    <button
                      type="button"
                      data-testid="launchpad-card-compass-classroom"
                      className="xploreos-app-card"
                      onMouseEnter={() => uiSfx.hoverPop()}
                      onClick={() => {
                        uiSfx.clickThunk();
                        onOpenClassroom();
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          aspectRatio: '16 / 10',
                          flexShrink: 0,
                          background: 'linear-gradient(135deg, #064E3B 0%, #047857 55%, #0284C7 100%)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          position: 'relative',
                        }}
                      >
                        <div
                          style={{
                            width: 58,
                            height: 58,
                            borderRadius: 16,
                            background: 'rgba(15, 23, 42, 0.45)',
                            border: '1.5px solid rgba(110, 231, 183, 0.55)',
                            color: '#6EE7B7',
                            display: 'grid',
                            placeItems: 'center',
                          }}
                        >
                          <BookOpen size={30} strokeWidth={1.9} />
                        </div>
                        <span
                          style={{
                            position: 'absolute',
                            top: 8,
                            right: 8,
                            padding: '2px 7px',
                            borderRadius: 6,
                            fontSize: 10,
                            fontWeight: 700,
                            letterSpacing: '0.04em',
                            textTransform: 'uppercase',
                            background: 'rgba(15, 23, 42, 0.72)',
                            color: '#D1FAE5',
                          }}
                        >
                          Teacher
                        </span>
                      </div>
                      <div
                        style={{
                          padding: '11px 10px 12px',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 8,
                          flex: 1,
                          justifyContent: 'space-between',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'center', width: '100%' }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--xplore-text-primary)', lineHeight: 1.25, textAlign: 'center' }}>
                            Compass Classroom
                          </div>
                          <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--xplore-text-muted)', lineHeight: 1.3, textAlign: 'center' }}>
                            Live teacher lessons, chalkboard &amp; exit tickets
                          </div>
                        </div>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '3px 11px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 600,
                            background: 'rgba(245, 158, 11, 0.16)',
                            border: '1px solid #F59E0B',
                            color: '#FBBF24',
                          }}
                        >
                          +15 Coins · Class
                        </span>
                      </div>
                    </button>
                  )}
                  {filteredCatalogApps.map((card) => {
                    const coverSrc = resolveLoopbackUrl(card.iconUrl || '/assets/icon-launchpad.jpg');
                    const earn = card.earnCoinsPer15Min || 15;

                    return (
                      <button
                        key={card.slug}
                        type="button"
                        data-testid={`launchpad-card-${card.slug}`}
                        className={`xploreos-app-card ${rattlingSlug === card.slug ? 'xploreos-card-rattle' : ''}`}
                        onMouseEnter={() => uiSfx.hoverPop()}
                        onClick={() => onLaunch(card)}
                      >
                        <div
                          style={{
                            width: '100%',
                            aspectRatio: '16 / 10',
                            flexShrink: 0,
                            overflow: 'hidden',
                            background: 'var(--xplore-surface-tile)',
                            position: 'relative',
                          }}
                        >
                          <img
                            src={coverSrc}
                            alt={card.title}
                            width={320}
                            height={200}
                            decoding="async"
                            draggable={false}
                            style={{
                              width: '100%',
                              height: '100%',
                              objectFit: 'cover',
                              display: 'block',
                            }}
                          />
                          {card.runner === 'flatpak' ? (
                            <span
                              style={{
                                position: 'absolute',
                                top: 8,
                                right: 8,
                                padding: '2px 7px',
                                borderRadius: 6,
                                fontSize: 10,
                                fontWeight: 600,
                                textTransform: 'uppercase',
                                letterSpacing: '0.04em',
                                background: 'var(--xplore-surface-elevated)',
                                border: '1px solid var(--xplore-border-strong)',
                                color: 'var(--xplore-text-primary)',
                              }}
                            >
                              Native
                            </span>
                          ) : null}
                        </div>

                        <div
                          style={{
                            padding: '11px 10px 12px',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 8,
                            flex: 1,
                            justifyContent: 'space-between',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 3,
                              alignItems: 'center',
                              width: '100%',
                            }}
                          >
                            <div
                              style={{
                                fontSize: 13,
                                fontWeight: 600,
                                color: 'var(--xplore-text-primary)',
                                lineHeight: 1.25,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                                textAlign: 'center',
                                maxWidth: '100%',
                              }}
                            >
                              {card.title}
                            </div>
                            {card.subtitle ? (
                              <div
                                style={{
                                  fontSize: 11,
                                  fontWeight: 500,
                                  color: 'var(--xplore-text-muted)',
                                  lineHeight: 1.3,
                                  display: '-webkit-box',
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: 'vertical',
                                  overflow: 'hidden',
                                  textAlign: 'center',
                                  maxWidth: '100%',
                                }}
                              >
                                {card.subtitle}
                              </div>
                            ) : null}
                          </div>

                          {card.economyTier === 'learn' ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '3px 11px',
                                borderRadius: 999,
                                fontSize: 12,
                                fontWeight: 600,
                                background: 'rgba(16, 185, 129, 0.14)',
                                border: '1px solid var(--xplore-semantic-ok)',
                                color: 'var(--xplore-semantic-ok)',
                              }}
                            >
                              +{earn} Coins
                            </span>
                          ) : (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '3px 11px',
                                borderRadius: 999,
                                fontSize: 12,
                                fontWeight: 600,
                                background: 'rgba(56, 189, 248, 0.14)',
                                border: '1px solid var(--xplore-accent-cyan)',
                                color: 'var(--xplore-accent-cyan)',
                              }}
                            >
                              Create
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
});

AppsLauncher.displayName = 'AppsLauncher';
