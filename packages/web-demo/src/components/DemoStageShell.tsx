import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_VISUAL_THEME,
  MCP_CALLOUT_REGISTRY,
  VISUAL_THEMES,
  type McpCalloutId,
  type VisualTheme,
} from '@xploreos/shared';
import { postDemoBus, subscribeDemoBus } from '../engine/demo-bus.ts';
import { resetAndReseedDemo } from '../engine/sandbox-transport.ts';
import { useKidDesktopZoom } from './kid-pinch-zoom.ts';
import './demo-stage.css';

type ViewMode = 'split' | 'kid' | 'parent';

const THEME_LABELS: Record<VisualTheme, string> = {
  obsidian: 'Obsidian',
  xplore: 'Xplore Glass',
  toybox: 'Toybox',
  fieldcraft: 'Fieldcraft',
  maker: 'Maker',
};

const ORDERED_TOUR_SPOTS: McpCalloutId[] = (Object.values(MCP_CALLOUT_REGISTRY)
  .sort((a, b) => a.tourOrder - b.tourOrder)
  .map((d) => d.id));

export const DemoStageShell: React.FC = () => {
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1180 ? 'split' : 'kid'
  );
  const [calloutsEnabled, setCalloutsEnabled] = useState(true);
  const [theme, setTheme] = useState<VisualTheme>(DEFAULT_VISUAL_THEME);
  const [timeUpActive, setTimeUpActive] = useState(false);
  const [tourIdx, setTourIdx] = useState(0);
  const [liveSpots, setLiveSpots] = useState<Record<'kid' | 'parent', McpCalloutId[]>>({
    kid: [],
    parent: [],
  });
  const [syncPulse, setSyncPulse] = useState<string>('Ready · <25ms BroadcastChannel');
  const [frameNonce, setFrameNonce] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const macBezelRef = useRef<HTMLDivElement | null>(null);
  const { kidScale, userZoom, adjustZoom: handleAdjustZoom } = useKidDesktopZoom(macBezelRef, viewMode);

  useEffect(() => {
    return subscribeDemoBus((msg) => {
      if (msg.type === 'callout_spots') {
        setLiveSpots((prev) => ({ ...prev, [msg.surface]: msg.spotIds }));
      } else if (msg.type === 'ws_event') {
        setSyncPulse(`Live Sync · ${msg.event.type}`);
        if (msg.event.type === 'PROFILE_UPDATED' && msg.event.visualTheme) {
          setTheme(msg.event.visualTheme);
        }
      }
    });
  }, []);

  const activeTourList = useMemo(() => {
    const visible = [...liveSpots.kid, ...liveSpots.parent];
    if (visible.length === 0) return ORDERED_TOUR_SPOTS.slice(0, 8);
    return ORDERED_TOUR_SPOTS.filter((id) => visible.includes(id));
  }, [liveSpots]);

  const handleToggleCallouts = useCallback(() => {
    setCalloutsEnabled((prev) => {
      const next = !prev;
      postDemoBus({ type: 'callout_toggle', enabled: next, ts: Date.now() });
      return next;
    });
  }, []);

  const handleNextMcpSpot = useCallback(() => {
    const list = activeTourList.length > 0 ? activeTourList : ORDERED_TOUR_SPOTS.slice(0, 8);
    const nextIndex = tourIdx % list.length;
    const spotId = list[nextIndex];
    const desc = MCP_CALLOUT_REGISTRY[spotId];
    setTourIdx((nextIndex + 1) % list.length);
    if (!calloutsEnabled) {
      setCalloutsEnabled(true);
      postDemoBus({ type: 'callout_toggle', enabled: true, ts: Date.now() });
    }
    if (viewMode !== 'split' && desc.surface !== viewMode) {
      setViewMode(desc.surface);
    }
    postDemoBus({
      type: 'callout_focus',
      calloutId: spotId,
      surface: desc.surface,
      ts: Date.now(),
    });
    setSyncPulse(`Tour · ${desc.title}`);
  }, [activeTourList, tourIdx, calloutsEnabled, viewMode]);

  const handleCycleTheme = useCallback(() => {
    const idx = VISUAL_THEMES.indexOf(theme);
    const next = VISUAL_THEMES[(idx + 1) % VISUAL_THEMES.length];
    setTheme(next);
    postDemoBus({ type: 'stage_theme', visualTheme: next, ts: Date.now() });
    setSyncPulse(`Theme · ${THEME_LABELS[next]}`);
  }, [theme]);

  const handleToggleTimeUp = useCallback(() => {
    setTimeUpActive((prev) => {
      const next = !prev;
      postDemoBus({ type: 'stage_timeup', active: next, ts: Date.now() });
      setSyncPulse(next ? 'Simulated Time-Up Active' : 'Time-Up Cleared');
      return next;
    });
  }, []);

  const handleFullscreen = useCallback(() => {
    const el = stageRef.current ?? document.documentElement;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void el.requestFullscreen?.();
    }
  }, []);

  const handleResetDemo = useCallback(async () => {
    setSyncPulse('Resetting sandbox IndexedDB…');
    await resetAndReseedDemo();
    setTheme(DEFAULT_VISUAL_THEME);
    setTimeUpActive(false);
    setTourIdx(0);
    handleAdjustZoom('reset');
    setFrameNonce((n) => n + 1);
    postDemoBus({ type: 'stage_reset', ts: Date.now() });
    setSyncPulse('Sandbox Reset · Fresh Seed Ready');
  }, []);

  const totalSpots = Math.max(1, activeTourList.length);
  const displayStep = (tourIdx % totalSpots) + 1;

  return (
    <div className="xplore-stage-root" ref={stageRef}>
      <header className="xplore-stage-bar">
        <div className="xplore-stage-brand">
          <span className="xplore-stage-dot" />
          <strong>XploreOS</strong>
          <span className="xplore-stage-badge">100% Static Web Demo</span>
        </div>

        <div className="xplore-stage-group" role="tablist" aria-label="Demo view mode">
          <button
            type="button"
            className={`xplore-stage-btn ${viewMode === 'kid' ? 'is-active' : ''}`}
            onClick={() => setViewMode('kid')}
          >
            💻 Kid Desktop OS
          </button>
          <button
            type="button"
            className={`xplore-stage-btn ${viewMode === 'parent' ? 'is-active' : ''}`}
            onClick={() => setViewMode('parent')}
          >
            📱 Parent Phone (:8443)
          </button>
          <button
            type="button"
            className={`xplore-stage-btn ${viewMode === 'split' ? 'is-active' : ''}`}
            onClick={() => setViewMode('split')}
          >
            ◫ Split Live View
          </button>
        </div>

        <div className="xplore-stage-group">
          <button
            type="button"
            className={`xplore-stage-btn ${calloutsEnabled ? 'is-emerald' : ''}`}
            onClick={handleToggleCallouts}
          >
            🧭 MCP Callouts: {calloutsEnabled ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className="xplore-stage-btn is-amber"
            onClick={handleNextMcpSpot}
          >
            Next MCP Spot ({displayStep}/{totalSpots}) →
          </button>
          <button
            type="button"
            className="xplore-stage-btn"
            onClick={handleCycleTheme}
            title="Cycle Visual Theme (Xplore Glass · Obsidian · Toybox · Fieldcraft · Maker)"
          >
            Theme: {THEME_LABELS[theme]}
          </button>
          <button
            type="button"
            className={`xplore-stage-btn ${timeUpActive ? 'is-danger' : ''}`}
            onClick={handleToggleTimeUp}
          >
            {timeUpActive ? '⏱ Time-Up: ON' : 'Simulate Time-Up'}
          </button>
          <button type="button" className="xplore-stage-btn" onClick={handleFullscreen}>
            Fullscreen OS
          </button>
          <button
            type="button"
            className="xplore-stage-btn"
            onClick={() => void handleResetDemo()}
          >
            ↺ Reset Demo
          </button>
        </div>
      </header>

      <main className={`xplore-stage-canvas mode-${viewMode}`}>
        {(viewMode === 'split' || viewMode === 'kid') && (
          <section className="xplore-device-desktop" aria-label="Kid Desktop">
            <div className="xplore-device-caption">
              <span>XploreOS Desktop · Kid Surface (:4000 Sandbox)</span>
              <div className="xplore-caption-right">
                {kidScale && (
                  <div className="xplore-zoom-controls" aria-label="Desktop zoom controls">
                    <button
                      type="button"
                      className="xplore-zoom-btn"
                      onClick={() => handleAdjustZoom(-0.5)}
                      disabled={userZoom <= 1.01}
                      aria-label="Zoom out desktop"
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="xplore-zoom-btn is-readout"
                      onClick={() => handleAdjustZoom('reset')}
                      title="Reset zoom to fit screen"
                    >
                      {userZoom <= 1.01 ? 'Fit' : `${Math.round(userZoom * 100)}%`}
                    </button>
                    <button
                      type="button"
                      className="xplore-zoom-btn"
                      onClick={() => handleAdjustZoom(0.5)}
                      aria-label="Zoom in desktop"
                    >
                      +
                    </button>
                  </div>
                )}
                <span className="xplore-sync-pill">{syncPulse}</span>
              </div>
            </div>
            <div className="xplore-desktop-bezel" ref={macBezelRef}>
              {kidScale ? (
                <div
                  className="xplore-kid-zoom-sizer"
                  style={{
                    width: `${Math.round(kidScale.width * kidScale.scale * userZoom)}px`,
                    height: `${Math.round(kidScale.height * kidScale.scale * userZoom)}px`,
                  }}
                >
                  <iframe
                    key={`kid-${frameNonce}`}
                    src="./kid.html"
                    title="XploreOS Kid Desktop"
                    className="xplore-frame-kid"
                    allow="autoplay"
                    style={{
                      width: `${kidScale.width}px`,
                      height: `${kidScale.height}px`,
                      transform: `scale(${kidScale.scale * userZoom})`,
                      transformOrigin: 'top left',
                    }}
                  />
                </div>
              ) : (
                <iframe
                  key={`kid-${frameNonce}`}
                  src="./kid.html"
                  title="XploreOS Kid Desktop"
                  className="xplore-frame-kid"
                  allow="autoplay"
                  style={{ width: '100%', height: '100%' }}
                />
              )}
            </div>
          </section>
        )}

        {(viewMode === 'split' || viewMode === 'parent') && (
          <section className="xplore-device-phone" aria-label="Parent Phone Gateway">
            <div className="xplore-device-caption">
              <span>Parent Phone · Gateway (:8443 Sandbox)</span>
              <span className="xplore-pin-hint">PIN: 1234</span>
            </div>
            <div className="xplore-phone-bezel">
              <div className="xplore-phone-notch-bar">
                <div className="xplore-phone-notch" />
              </div>
              <iframe
                key={`parent-${frameNonce}`}
                src="./parent.html"
                title="XploreOS Parent Gateway (:8443)"
                className="xplore-frame-parent"
              />
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
