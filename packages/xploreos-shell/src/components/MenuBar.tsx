import React from 'react';
import {
  Compass,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  Palette,
  Printer,
  Search,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  XploreLogo,
} from '../components/XploreLogo';
import {
  GuideSpriteAvatar,
} from '../components/GuideSpriteAvatar';
import {
  TopBarClock,
} from '../components/TopBarClock';
import {
  ScreenTimePill,
} from '../components/ScreenTimePill';
import { MenuBarTimerPill } from './MenuBarTimerPill';
import {
  uiSfx,
} from '../utils/sound-fx';
import { preloadStore, preloadControlCenter, preloadTelemetry, preloadPersonalize, preloadParentMode, rememberSession, ProgressRingSvg, BatteryCapsuleSvg } from './shell-lazy';
import { MenuBarAppMenus } from './MenuBarAppMenus';
import { useShell } from '../context/ShellContext';

export const MenuBar: React.FC = () => {
  const {
    coins,
    freeExploreMode,
    frozenSession,
    frozenOverlayMinimized,
    setFrozenOverlayMinimized,
    focusedWindow,
    todayCollapsed,
    setTodayCollapsed,
    todaySummary,
    mcpLive,
    visualTheme,
    guideOverride,
    aiDisplayName,
    setShowSpotlight,
    showSystemMenu,
    setShowSystemMenu,
    setShowFileMenu,
    setShowWindowMenu,
    setActivePreviewMenu,
    setActiveEducationMenu,
    showNotifications,
    setShowNotifications,
    toggleNotifications,
    unreadNotificationCount,
    studyFocusMode,
    setSleepCurtain,
    setPhase,
    activeChild,
    setPinError,
    setParentToken,
    deviceControls,
    showControlCenter,
    setShowControlCenter,
    quickSettingsTriggerRef,
    openOrFocus,
    fullscreenWindow,
    toggleWindowFullscreen,
    handleOpenTelemetry,
    handleUnifiedPrint,
    openControlCenter,
    toggleControlCenter,
    remainingMin,
    battPct,
    battCharging,
    battLow,
  } = useShell();

  if (!activeChild) return null;

  return (
      <header className="xploreos-menubar kid-chrome" onClick={(e) => e.stopPropagation()}>
        {/* XploreOS System Menu */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            data-testid="golden-star-menu-btn"
            className={`xploreos-menu-item brand ${showSystemMenu ? 'open' : ''}`}
            aria-label="XploreOS Menu"
            aria-expanded={showSystemMenu}
            onClick={() => {
              uiSfx.clickThunk();
              setShowControlCenter(false);
              setShowFileMenu(false);
              setShowWindowMenu(false);
              setShowNotifications(false);
              setActivePreviewMenu(null);
              setActiveEducationMenu(null);
              setShowSystemMenu((s) => !s);
            }}
          >
            <XploreLogo variant="mark" size={20} alt="" />
            <span>XploreOS</span>
          </button>

          {showSystemMenu && (
            <div
              data-testid="golden-star-dropdown"
              className="xploreos-context-menu xploreos-save-sheet"
              style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 244 }}
            >
              <button
                type="button"
                data-testid="menu-about-telemetry"
                className="xploreos-context-item"
                onMouseEnter={preloadTelemetry}
                onFocus={preloadTelemetry}
                onClick={() => {
                  setShowSystemMenu(false);
                  openOrFocus('telemetry');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <XploreLogo variant="mark" size={14} alt="" /> About XploreOS · Telemetry
                </span>
              </button>
              <button
                type="button"
                data-testid="menu-personalize"
                className="xploreos-context-item"
                onMouseEnter={preloadPersonalize}
                onFocus={preloadPersonalize}
                onClick={() => {
                  setShowSystemMenu(false);
                  openOrFocus('personalize');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Palette size={14} color="var(--xplore-semantic-warn)" /> Personalize...
                </span>
              </button>
              <div className="xploreos-context-divider" />
              <button
                type="button"
                data-testid="star-menu-wifi-setup"
                className="xploreos-context-item"
                onMouseEnter={preloadControlCenter}
                onFocus={preloadControlCenter}
                onClick={() => {
                  setShowSystemMenu(false);
                  openControlCenter('wifi');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Wifi size={14} /> Wi-Fi Setup
                </span>
              </button>
              <button
                type="button"
                className="xploreos-context-item"
                onClick={() => {
                  setShowSystemMenu(false);
                  setSleepCurtain(true);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Moon size={14} /> Sleep
                </span>
              </button>
              <div className="xploreos-context-divider" />
              <button
                type="button"
                data-testid="star-menu-switch-profile"
                className="xploreos-context-item"
                onClick={() => {
                  setShowSystemMenu(false);
                  setPhase('picker');
                  rememberSession('picker', null);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <GuideSpriteAvatar
                    avatarUrl={activeChild.avatarUrl}
                    guideId={guideOverride}
                    size={18}
                    radius="50%"
                    animation="idle"
                    waveOnHover
                  />
                  Switch Explorer ({activeChild.displayName})
                </span>
              </button>
              <button
                type="button"
                data-testid="star-menu-parent-lock"
                className="xploreos-context-item"
                onMouseEnter={preloadParentMode}
                onFocus={preloadParentMode}
                onClick={() => {
                  setShowSystemMenu(false);
                  setPinError(null);
                  setParentToken(null);
                  setPhase('parent');
                  rememberSession('parent', null);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Lock size={14} /> Parent Mode
                </span>
              </button>
            </div>
          )}
        </div>

        <MenuBarAppMenus />

        {/* Always-accessible 1-click Print & Full Screen buttons in Top Menu Bar */}
        <button
          type="button"
          data-testid="menubar-print-btn"
          className="xploreos-menu-item"
          title="Print current window (⌘P)"
          onClick={() => {
            void handleUnifiedPrint();
          }}
        >
          <Printer size={14} />
          <span>Print</span>
        </button>

        {focusedWindow && (
          <button
            type="button"
            data-testid="menubar-fullscreen-btn"
            className="xploreos-menu-item"
            aria-label={fullscreenWindow === focusedWindow ? 'Exit Full Screen' : 'Enter Full Screen'}
            title={
              fullscreenWindow === focusedWindow
                ? 'Exit Full Screen (⌃⌘F or F11)'
                : 'Enter Full Screen (⌃⌘F or F11)'
            }
            onClick={() => {
              uiSfx.windowSnap();
              toggleWindowFullscreen(focusedWindow);
            }}
          >
            {fullscreenWindow === focusedWindow ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        )}

        {/* Right Telemetry Cluster (Mock 14) */}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
          {frozenSession && frozenOverlayMinimized && (
            <button
              type="button"
              className="xploreos-telemetry-pill warn"
              onClick={() => setFrozenOverlayMinimized(false)}
            >
              Paused · {frozenSession.appTitle}
            </button>
          )}

          {/* Today X/Y Progress Ring Pill (Toggles Collapsible Left Drawer) */}
          <button
            type="button"
            data-testid="topbar-today-pill"
            className="xploreos-telemetry-pill"
            onClick={() => {
              uiSfx.clickThunk();
              setTodayCollapsed((c) => !c);
            }}
            title={todayCollapsed ? 'Show Today drawer' : 'Hide Today drawer'}
          >
            <ProgressRingSvg done={todaySummary.done} total={todaySummary.total} />
            <span>
              Today {todaySummary.done}/{todaySummary.total}
            </span>
          </button>

          {/* Compass MCP live / Offline Tutor pill (Mock 22) */}
          <button
            type="button"
            data-testid="topbar-compass-mcp-pill"
            data-mcp-callout="menubar-ask-compass"
            data-mcp-live={mcpLive ? 'true' : 'false'}
            className="xploreos-telemetry-pill"
            onClick={() => {
              uiSfx.clickThunk();
              openOrFocus('grokbot');
            }}
            title={
              mcpLive
                ? `${aiDisplayName} Co-Pilot is live — click to open Ask ${aiDisplayName}`
                : `${aiDisplayName} is using offline hints right now — click to open Ask ${aiDisplayName}`
            }
            style={
              mcpLive
                ? {
                    color:
                      visualTheme === 'toybox'
                        ? '#14532D'
                        : visualTheme === 'obsidian' || visualTheme === 'xplore'
                          ? '#34D399'
                          : '#047857',
                    background: visualTheme === 'toybox' ? '#BBF7D0' : 'rgba(16, 185, 129, 0.14)',
                    borderColor: visualTheme === 'toybox' ? '#1F2937' : 'rgba(16, 185, 129, 0.45)',
                  }
                : {
                    color: 'var(--xplore-chrome-muted, var(--xplore-text-muted))',
                    background: visualTheme === 'toybox' ? '#E2E8F0' : 'rgba(100, 116, 139, 0.14)',
                    borderColor: visualTheme === 'toybox' ? '#1F2937' : 'rgba(100, 116, 139, 0.35)',
                  }
            }
          >
            <XploreLogo variant="compass" size={14} alt="" />
            <span>{mcpLive ? `${aiDisplayName} · Ready` : `${aiDisplayName} · Offline`}</span>
          </button>

          {/* Coins Telemetry Pill */}
          <button
            type="button"
            data-testid="piggy-bank-pill"
            className="xploreos-telemetry-pill"
            title="Open Reward Store"
            onMouseEnter={preloadStore}
            onFocus={preloadStore}
            onClick={() => {
              uiSfx.clickThunk();
              openOrFocus('store');
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                background:
                  visualTheme === 'xplore'
                    ? 'radial-gradient(circle at 35% 30%, #FED7AA, #F97316)'
                    : 'radial-gradient(circle at 35% 30%, #FDE68A, #D97706)',
                border: visualTheme === 'xplore' ? '1px solid #FB923C' : '1px solid #F59E0B',
              }}
            />
            <span data-testid="piggy-bank-balance">{coins} Coins</span>
          </button>

          {/* Live Study Timer Countdown Pill (only shown when active) */}
          <MenuBarTimerPill onClick={() => openOrFocus('clock')} />

          {/* Timer / Free Explore Pill */}
          <ScreenTimePill
            freeExploreMode={freeExploreMode}
            remainingMinutes={remainingMin}
            onPreload={preloadTelemetry}
            onClick={handleOpenTelemetry}
          />

          {/* Subtle Quick Find Trigger */}
          <button
            type="button"
            data-testid="spotlight-trigger-btn"
            className="xploreos-qs-btn"
            aria-label="Quick Find (Cmd+Space)"
            title="Quick Find (⌘Space)"
            onClick={() => {
              uiSfx.clickThunk();
              setShowControlCenter(false);
              setShowSpotlight((s) => !s);
            }}
          >
            <Search size={14} color="var(--xplore-chrome-text)" />
          </button>

          {/* Control Center / Wi-Fi / Battery Cluster */}
          <div
            ref={quickSettingsTriggerRef}
            data-testid="menubar-quick-settings"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
          >
            <button
              type="button"
              data-testid="menubar-wifi-btn"
              className={`xploreos-qs-btn ${showControlCenter ? 'open' : ''}`}
              aria-label="Control Center"
              aria-expanded={showControlCenter}
              onMouseEnter={preloadControlCenter}
              onFocus={preloadControlCenter}
              onClick={() => {
                uiSfx.clickThunk();
                toggleControlCenter();
              }}
            >
              {deviceControls.wifiEnabled ? (
                <Wifi
                  size={15}
                  color={deviceControls.wifiConnected ? 'var(--xplore-chrome-text)' : 'var(--xplore-semantic-warn)'}
                />
              ) : (
                <WifiOff size={15} color="var(--xplore-chrome-muted)" />
              )}
            </button>

            {(deviceControls.batteryPresent || deviceControls.acConnected) && (
              <button
                type="button"
                data-testid="menubar-battery-btn"
                className={`xploreos-qs-btn ${battLow ? 'battery-low' : battCharging ? 'battery-charging' : ''}`}
                aria-label="Battery"
                onMouseEnter={preloadControlCenter}
                onFocus={preloadControlCenter}
                onClick={() => {
                  uiSfx.clickThunk();
                  toggleControlCenter();
                }}
              >
                <span style={{ fontSize: 12 }}>{battPct}%</span>
                <BatteryCapsuleSvg percent={battPct} charging={battCharging} low={battLow} />
              </button>
            )}
          </div>

          <TopBarClock
            unreadCount={unreadNotificationCount}
            studyFocusMode={studyFocusMode}
            open={showNotifications}
            onClick={() => {
              uiSfx.clickThunk();
              setShowControlCenter(false);
              setShowSystemMenu(false);
              setShowFileMenu(false);
              setShowWindowMenu(false);
              toggleNotifications();
            }}
          />
        </div>
      </header>
  );
};
