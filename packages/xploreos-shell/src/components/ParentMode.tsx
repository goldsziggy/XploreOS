import React from 'react';
import { Pause, Play } from 'lucide-react';
import { PARENT_MODE_STYLES } from './parent-mode/parentModeStyles';
import { useParentModeController } from './parent-mode/useParentModeController';
import { ParentModeContext } from './parent-mode/ParentModeContext';
import { ParentTopBar } from './parent-mode/ParentTopBar';
import { OverviewTab } from './parent-mode/OverviewTab';
import { EducationTab } from './parent-mode/EducationTab';
import { CompassTab } from './parent-mode/CompassTab';
import { AppsGamesTab } from './parent-mode/AppsGamesTab';
import { ScreenTimeTab } from './parent-mode/ScreenTimeTab';
import { EconomyTab } from './parent-mode/EconomyTab';
import { MailTab } from './parent-mode/MailTab';
import { ChildrenTab } from './parent-mode/ChildrenTab';
import { HardwareTab } from './parent-mode/HardwareTab';
import { SystemTab } from './parent-mode/SystemTab';

export const ParentMode: React.FC<{
  token: string;
  onClose: () => void;
  onChanged: () => void;
}> = ({ token, onClose, onChanged }) => {
  const controller = useParentModeController(token, onClose, onChanged);
  const {
    activeTile,
    activeTileMeta,
    activeCanonicalKey,
    currentSegment,
    child,
    grokbotBusy,
    grokbotConfig,
    handleUpdateGrokbotConfig,
    renderWorkspaceNav,
  } = controller;

  return (
    <ParentModeContext.Provider value={controller}>
      <div data-testid="parent-mode" className="pm-root">
        <style>{PARENT_MODE_STYLES}</style>
        <ParentTopBar>
          {activeTile === null ? (
            <OverviewTab />
          ) : (
            <section data-testid={`parent-workspace-${activeTile}`} className="pm-panel">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {activeTileMeta ? (
                    <span className={`pm-icon-sq accent-${activeTileMeta.accent}`} style={{ width: 38, height: 38, borderRadius: 12 }}>
                      {activeTileMeta.icon}
                    </span>
                  ) : null}
                  <div>
                    <h2 style={{ margin: 0, fontSize: 20, fontWeight: 750 }}>{activeTileMeta?.title}</h2>
                    <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      Parent Gateway · {activeTileMeta?.title}
                      {child && activeTile !== 'mac-tailscale' ? ` · ${child.displayName}` : ''}
                    </div>
                  </div>
                </div>

                {activeCanonicalKey === 'ask_compass' ? (
                  <button
                    type="button"
                    data-testid="pm-compass-pause-btn"
                    disabled={grokbotBusy !== null}
                    className={`xploreos-pill-btn ${grokbotConfig?.enabled === false ? 'xploreos-pill-green' : 'xploreos-pill-danger'}`}
                    onClick={() => {
                      const nextEnabled = grokbotConfig?.enabled === false;
                      void handleUpdateGrokbotConfig(
                        'toggle-enabled',
                        { enabled: nextEnabled },
                        nextEnabled ? 'Compass resumed for explorers.' : 'Compass paused for explorers.'
                      );
                    }}
                  >
                    {grokbotConfig?.enabled === false ? <Play size={14} /> : <Pause size={14} />}
                    {grokbotConfig?.enabled === false ? 'Resume AI' : 'Pause AI'}
                  </button>
                ) : null}
              </div>

              {renderWorkspaceNav()}

              {activeCanonicalKey === 'today_school' ? <EducationTab /> : null}
              {activeCanonicalKey === 'ask_compass' ? <CompassTab /> : null}
              {activeCanonicalKey === 'games_apps' ? <AppsGamesTab /> : null}
              {activeCanonicalKey === 'screen_time' ? <ScreenTimeTab /> : null}
              {activeCanonicalKey === 'piggy_bank' ? <EconomyTab /> : null}
              {activeCanonicalKey === 'clubhouse_mail' ? <MailTab /> : null}
              {activeCanonicalKey === 'theme_keys' ? <ChildrenTab /> : null}
              {activeCanonicalKey === 'mac_tailscale' ? (
                <div data-testid="parent-mac-fan-workspace" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {currentSegment === 'hardware_fans' ? <HardwareTab /> : <SystemTab />}
                </div>
              ) : null}
            </section>
          )}
        </ParentTopBar>
      </div>
    </ParentModeContext.Provider>
  );
};
