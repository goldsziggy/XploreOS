import React, { Suspense } from 'react';
import {
  normalizeGatewaySegment,
  type ActiveWorksheetProgressEvent,
  type AskCompassSegment,
  type ClubhouseMailSegment,
  type DeviceControlsState,
  type DeviceTlsInfo,
  type GatewayTileId,
  type GrokbotSessionStatus,
  type MacTailscaleSegment,
  type PiggyBankSegment,
  type ScreenTimeSegment,
  type ThemeKeysSegment,
  type ThermalTelemetry,
  type TodaySchoolSegment,
  type WorksheetAdminDetail,
} from '@xploreos/shared';
import { ArrowLeft, Pin } from 'lucide-react';
import type { AdminOverview, DashboardChild, HomeschoolDaySummary } from '../api';
import type { AppearancePreference, ResolvedTheme } from '../hooks/useColorScheme';
import { GATEWAY_TILE_META, type LiveTileSummary } from '../utils/gateway-tiles';
import type { ToastSender } from './PiggyBankCard';
import { TileIcon } from './TileIcon';

const AskCompassWorkspace = React.lazy(() =>
  import('./AskCompassWorkspace').then((m) => ({ default: m.AskCompassWorkspace }))
);
const ClubhouseMailWorkspace = React.lazy(() =>
  import('./ClubhouseMailWorkspace').then((m) => ({ default: m.ClubhouseMailWorkspace }))
);
const GamesLibraryWorkspace = React.lazy(() =>
  import('./GamesLibraryWorkspace').then((m) => ({ default: m.GamesLibraryWorkspace }))
);
const MacTailscaleWorkspace = React.lazy(() =>
  import('./MacTailscaleWorkspace').then((m) => ({ default: m.MacTailscaleWorkspace }))
);
const PiggyBankWorkspace = React.lazy(() =>
  import('./PiggyBankWorkspace').then((m) => ({ default: m.PiggyBankWorkspace }))
);
const ScreenTimeWorkspace = React.lazy(() =>
  import('./ScreenTimeWorkspace').then((m) => ({ default: m.ScreenTimeWorkspace }))
);
const ThemeKeysWorkspace = React.lazy(() =>
  import('./ThemeKeysWorkspace').then((m) => ({ default: m.ThemeKeysWorkspace }))
);
const TodaySchoolWorkspace = React.lazy(() =>
  import('./TodaySchoolWorkspace').then((m) => ({ default: m.TodaySchoolWorkspace }))
);

interface TileWorkspaceProps {
  tileId: GatewayTileId;
  activeTab: string;
  summary: LiveTileSummary;
  pinned: boolean;
  overview: AdminOverview;
  activeChild?: DashboardChild;
  selectedChildId: string;
  childrenList: DashboardChild[];
  homeschoolSummary?: HomeschoolDaySummary | null;
  liveWorksheetProgress?: Record<string, ActiveWorksheetProgressEvent>;
  fastTrackWorksheet?: WorksheetAdminDetail | null;
  onboardingSkipped?: boolean;
  connected: boolean;
  activityRefreshNonce?: number;
  lastUpdated: Date | null;
  tls?: DeviceTlsInfo;
  appearance: AppearancePreference;
  resolvedTheme: ResolvedTheme;
  onSelectAppearance: (next: AppearancePreference) => void;
  onBack: () => void;
  onSelectTab: (tabId: string) => void;
  onNavigateTo?: (tileId: GatewayTileId, tab?: string | null) => void;
  onOnboardingSkipChanged?: (skipped: boolean) => void;
  onConsumeFastTrackDraft?: () => void;
  onPendingReviewCountChange?: (count: number) => void;
  onTogglePin: (id: GatewayTileId) => void;
  onSelectChild: (id: string) => void;
  onControlsUpdated: (next: DeviceControlsState) => void;
  onThermalUpdated: (next: ThermalTelemetry) => void;
  onGrokbotSessionUpdated: (next: GrokbotSessionStatus) => void;
  onOpenGrokbotAuthModal: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const TileWorkspace: React.FC<TileWorkspaceProps> = ({
  tileId,
  activeTab,
  summary,
  pinned,
  overview,
  activeChild,
  selectedChildId,
  childrenList,
  homeschoolSummary,
  liveWorksheetProgress,
  fastTrackWorksheet,
  onboardingSkipped = false,
  connected,
  activityRefreshNonce = 0,
  lastUpdated,
  tls,
  appearance,
  resolvedTheme,
  onSelectAppearance,
  onBack,
  onSelectTab,
  onNavigateTo,
  onOnboardingSkipChanged,
  onConsumeFastTrackDraft,
  onPendingReviewCountChange,
  onTogglePin,
  onSelectChild,
  onControlsUpdated,
  onThermalUpdated,
  onGrokbotSessionUpdated,
  onOpenGrokbotAuthModal,
  onRefresh,
  onToast,
}) => {
  const meta = GATEWAY_TILE_META[tileId];
  const activeSegment = normalizeGatewaySegment(tileId, activeTab);
  const freeExploreMode = Boolean(
    overview.overrides?.freeExploreMode ?? overview.policies.freeExploreMode
  );
  const pendingReviewCount = homeschoolSummary?.pendingReview ?? 0;
  const heldMailCount = overview.quarantine.length;

  const formatSegmentLabel = (segmentId: string, baseLabel: string): string => {
    if (tileId === 'today-school' && segmentId === 'today' && pendingReviewCount > 0) {
      return `${baseLabel} (${pendingReviewCount})`;
    }
    if (tileId === 'clubhouse-mail' && segmentId === 'hold_queue' && heldMailCount > 0) {
      return `${baseLabel} (${heldMailCount})`;
    }
    return baseLabel;
  };

  return (
    <section
      className="gw-workspace"
      aria-label={`${meta.title} Workspace`}
      data-testid={`tile-workspace-${tileId}`}
    >
      {/* Sticky Level 2 Header + Fixed <= 3-Column Segment Bar (Omitted for single-view Games & Apps) */}
      <div className={`gw-workspace-sticky ${meta.pivots.length <= 1 ? 'no-segments' : ''}`}>
        <div className="gw-workspace-head">
          <button
            type="button"
            className="gw-back-btn"
            data-testid="workspace-back-btn"
            onClick={onBack}
          >
            <ArrowLeft size={15} />
            <span>Gateway</span>
          </button>

          <div className="gw-workspace-title-group">
            <span className={`gw-tile-icon accent-${meta.accent}`} style={{ width: 28, height: 28 }}>
              <TileIcon id={tileId} size={15} />
            </span>
            <h1 className="gw-workspace-title">{meta.title}</h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <span className={`gw-tile-status tone-${summary.pillTone}`}>{summary.statusText}</span>
            <button
              type="button"
              className={`gw-tile-pin-btn ${pinned ? 'pinned' : ''}`}
              style={{ opacity: 1 }}
              aria-label={pinned ? `Unpin ${meta.title}` : `Pin ${meta.title}`}
              aria-pressed={pinned}
              onClick={() => onTogglePin(tileId)}
            >
              <Pin size={14} />
            </button>
          </div>
        </div>

        {meta.pivots.length > 1 && (
          <div
            className={`gw-segment-bar cols-${meta.pivots.length}`}
            role="tablist"
            aria-label={`${meta.title} sections`}
            data-testid={`segment-bar-${tileId}`}
          >
            {meta.pivots.map((pivot) => {
              const isActive = activeSegment === pivot.id;
              return (
                <button
                  key={pivot.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={
                    tileId === 'today-school' ? `edu-segment-${pivot.id}` : `pivot-tab-${pivot.id}`
                  }
                  data-mcp-callout={
                    (tileId === 'ask-compass' || tileId === 'ask-sparky') && pivot.id === 'safety_skills'
                      ? 'compass-skill-packs-tab'
                      : undefined
                  }
                  className={`gw-segment-tab ${isActive ? 'active' : ''}`}
                  onClick={() => onSelectTab(pivot.id)}
                >
                  {formatSegmentLabel(pivot.id, pivot.label)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Level 2 Active Workspace Body */}
      <div className="gw-workspace-body">
        <Suspense
          fallback={
            <div className="gw-card" style={{ padding: 20 }}>
              Loading workspace...
            </div>
          }
        >
          {/* 1. TODAY & SCHOOL (3 fixed segments) */}
        {tileId === 'today-school' && (
          <TodaySchoolWorkspace
            activeSegment={activeSegment as TodaySchoolSegment}
            profileId={selectedChildId}
            childName={activeChild?.displayName}
            childrenList={childrenList}
            apps={overview.apps}
            connected={connected}
            liveWorksheetProgress={liveWorksheetProgress}
            fastTrackDraft={fastTrackWorksheet}
            onConsumeFastTrackDraft={onConsumeFastTrackDraft}
            onSelectSegment={(segment) => onSelectTab(segment)}
            onPendingReviewCountChange={onPendingReviewCountChange}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {/* 2. ASK COMPASS (2 fixed segments, zero CLI terminal tab) */}
        {(tileId === 'ask-compass' || tileId === 'ask-sparky') && (
          <AskCompassWorkspace
            activeSegment={activeSegment as AskCompassSegment}
            overview={overview}
            activeChild={activeChild}
            selectedChildId={selectedChildId}
            connected={connected}
            lastUpdated={lastUpdated}
            onboardingSkipped={onboardingSkipped}
            onOnboardingSkipChanged={onOnboardingSkipChanged}
            onGrokbotSessionUpdated={onGrokbotSessionUpdated}
            onOpenGrokbotAuthModal={onOpenGrokbotAuthModal}
            onOpenTerminalInMac={() => onNavigateTo?.('mac-tailscale', 'logs_cli')}
            onBack={onBack}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {/* 3. GAMES & APPS (1 single library view + 2-Step Add Game Wizard) */}
        {tileId === 'games' && (
          <GamesLibraryWorkspace
            apps={overview.apps}
            activeChild={activeChild}
            unlockedSlugs={overview.overrides?.unlockedSlugs ?? overview.piggyBank.unlockedSlugs}
            freeExploreMode={freeExploreMode}
            windows={overview.windows ?? []}
            connected={connected}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {/* 4. SCREEN TIME (2 fixed segments) */}
        {tileId === 'screen-time' && (
          <ScreenTimeWorkspace
            activeSegment={activeSegment as ScreenTimeSegment}
            overview={overview}
            activeChild={activeChild}
            selectedChildId={selectedChildId}
            childrenList={childrenList}
            connected={connected}
            activityRefreshNonce={activityRefreshNonce}
            onSelectChild={onSelectChild}
            onSelectSegment={(segment) => onSelectTab(segment)}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {/* 5. PIGGY BANK (2 fixed segments: Unified Coins & Ledger + Guided Quest Bounties) */}
        {tileId === 'piggy-bank' && (
          <PiggyBankWorkspace
            activeSegment={activeSegment as PiggyBankSegment}
            profileId={selectedChildId}
            childName={activeChild?.displayName}
            balance={activeChild?.balance ?? overview.balance}
            piggyBank={overview.piggyBank}
            ledger={overview.ledger}
            connected={connected}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {/* 6. CLUBHOUSE MAIL (2 fixed segments: Focused Hold Queue + Family Contacts) */}
        {tileId === 'clubhouse-mail' && (
          <ClubhouseMailWorkspace
            activeSegment={activeSegment as ClubhouseMailSegment}
            quarantine={overview.quarantine}
            contacts={overview.contacts}
            recentDeliveredMail={overview.recentDeliveredMail}
            childrenProfiles={childrenList}
            connected={connected}
            onSelectSegment={(segment) => onSelectTab(segment)}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {/* 7. THEME & KEYS (2 fixed segments: Look & Guide + Grade & Input) */}
        {tileId === 'theme-keys' && (
          <ThemeKeysWorkspace
            activeSegment={activeSegment as ThemeKeysSegment}
            overview={overview}
            activeChild={activeChild}
            selectedChildId={selectedChildId}
            childrenList={childrenList}
            connected={connected}
            appearance={appearance}
            resolvedTheme={resolvedTheme}
            onSelectAppearance={onSelectAppearance}
            onSelectChild={onSelectChild}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}

        {/* 8. MAC & TAILSCALE (3 fixed segments: Hardware & Fans, Remote Access, Logs & CLI) */}
        {tileId === 'mac-tailscale' && (
          <MacTailscaleWorkspace
            activeSegment={activeSegment as MacTailscaleSegment}
            overview={overview}
            tls={tls}
            connected={connected}
            onControlsUpdated={onControlsUpdated}
            onThermalUpdated={onThermalUpdated}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        )}
        </Suspense>
      </div>
    </section>
  );
};
