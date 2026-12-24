export const PARENT_MODE_STYLES = `
.pm-root {
  height: 100vh;
  overflow-y: auto;
  background: var(--xplore-canvas-bg, #0E1117);
  color: var(--xplore-text-primary, #F3F4F6);
  font-family: var(--xplore-font-sans, -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif);
}
.pm-root .xploreos-pill-btn {
  min-height: 40px;
  padding: 8px 13px;
  border-radius: 11px;
}
.pm-topbar {
  position: sticky;
  top: 0;
  z-index: 25;
  background: var(--xplore-surface-window, #121720);
  border-bottom: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.11));
}
.pm-topbar-inner {
  max-width: 1140px;
  margin: 0 auto;
  padding: 10px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.pm-main {
  max-width: 1140px;
  margin: 0 auto;
  padding: 18px 22px 40px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.pm-strip {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 18px;
  background: var(--xplore-surface-elevated, #151B26);
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.11)));
}
.pm-strip-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}
.pm-hub-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--xplore-grid-gap, 13px);
}
@media (max-width: 920px) {
  .pm-hub-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.pm-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  text-align: left;
  min-height: 128px;
  padding: 16px 15px 14px;
  border-radius: var(--xplore-box-radius-lg, 20px);
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.11)));
  box-shadow: var(--xplore-box-shadow, none);
  color: var(--xplore-text-primary, #F3F4F6);
  font-family: inherit;
  cursor: pointer;
  touch-action: manipulation;
  transition: transform 100ms ease, background 120ms ease, border-color 120ms ease;
}
.pm-tile:hover,
.pm-tile:focus-visible {
  background: var(--xplore-box-bg-hover, var(--xplore-surface-tile-hover, #283244));
  border-color: var(--xplore-box-border-strong, var(--xplore-border-strong, rgba(255, 255, 255, 0.24)));
  outline: none;
}
.pm-tile:focus-visible {
  box-shadow: 0 0 0 2px var(--xplore-accent-cyan, #38BDF8);
}
.pm-tile:active {
  transform: scale(var(--xplore-press-scale, 0.97));
}
.pm-tile-warn {
  border-color: var(--xplore-pill-warn-border, rgba(245, 158, 11, 0.52));
}
.pm-tile-alert {
  border-color: var(--xplore-pill-danger-border, rgba(239, 68, 68, 0.56));
}
.pm-icon-sq {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
}
.pm-icon-sq.sm {
  width: 28px;
  height: 28px;
  border-radius: 9px;
}
.pm-icon-sq.accent-sky { background: var(--xplore-icon-sky-bg, rgba(56, 189, 248, 0.16)); color: var(--xplore-icon-sky-ink, #7DD3FC); }
.pm-icon-sq.accent-amber { background: var(--xplore-icon-amber-bg, rgba(245, 158, 11, 0.17)); color: var(--xplore-icon-amber-ink, #FBBF24); }
.pm-icon-sq.accent-emerald { background: var(--xplore-icon-emerald-bg, rgba(16, 185, 129, 0.16)); color: var(--xplore-icon-emerald-ink, #34D399); }
.pm-icon-sq.accent-purple { background: var(--xplore-icon-purple-bg, rgba(139, 92, 246, 0.18)); color: var(--xplore-icon-purple-ink, #C4B5FD); }
.pm-icon-sq.accent-blue { background: var(--xplore-icon-blue-bg, rgba(59, 130, 246, 0.18)); color: var(--xplore-icon-blue-ink, #93C5FD); }
.pm-icon-sq.accent-rose { background: var(--xplore-icon-rose-bg, rgba(244, 63, 94, 0.17)); color: var(--xplore-icon-rose-ink, #FB7185); }
.pm-icon-sq.accent-teal { background: var(--xplore-icon-teal-bg, rgba(20, 184, 166, 0.16)); color: var(--xplore-icon-teal-ink, #5EEAD4); }

.pm-panel {
  background: var(--xplore-surface-elevated, #151B26);
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.11)));
  border-radius: 18px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.pm-subcard {
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.11)));
  border-radius: 14px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
/* Strictly fixed <= 3 segment control: zero horizontal scrolling */
.pm-seg-header {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.pm-seg-control {
  flex: 1;
  min-width: 240px;
  display: grid;
  gap: 4px;
  padding: 4px;
  border-radius: 12px;
  background: var(--xplore-surface-input, #171E2B);
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.12));
}
.pm-seg-control.cols-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.pm-seg-control.cols-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.pm-seg-btn {
  min-height: 36px;
  padding: 7px 10px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--xplore-text-muted, #9CA3AF);
  font-family: inherit;
  font-size: 13px;
  font-weight: 650;
  text-align: center;
  cursor: pointer;
  transition: background 110ms ease, color 110ms ease, border-color 110ms ease;
}
.pm-seg-btn:hover,
.pm-seg-btn:focus-visible {
  color: var(--xplore-text-primary, #F3F4F6);
  outline: none;
}
.pm-seg-btn.active {
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  border-color: var(--xplore-accent-cyan, #38BDF8);
  color: var(--xplore-text-primary, #F3F4F6);
}
.pm-back-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 7px 13px;
  border-radius: 11px;
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border-strong, var(--xplore-border-strong, rgba(255, 255, 255, 0.2)));
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  color: var(--xplore-text-primary, #F3F4F6);
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
}
.pm-back-pill:hover,
.pm-back-pill:focus-visible {
  background: var(--xplore-box-bg-hover, var(--xplore-surface-tile-hover, #283244));
  border-color: var(--xplore-accent-cyan, #38BDF8);
  outline: none;
}
.pm-box-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.pm-box-btn,
.pm-toggle-box {
  width: 100%;
  min-height: 64px;
  padding: 12px 13px;
  border-radius: var(--xplore-box-radius, 14px);
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.12)));
  background: var(--xplore-surface-input, #171E2B);
  color: var(--xplore-text-primary, #F3F4F6);
  font-family: inherit;
  text-align: left;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
  transition: transform 90ms ease, background 110ms ease, border-color 110ms ease;
}
.pm-toggle-box {
  min-height: 78px;
}
.pm-box-btn:disabled,
.pm-toggle-box:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.pm-box-btn:not(:disabled):hover,
.pm-toggle-box:not(:disabled):hover {
  background: var(--xplore-box-bg-hover, var(--xplore-surface-tile-hover, #283244));
  border-color: var(--xplore-box-border-strong, var(--xplore-border-strong, rgba(255, 255, 255, 0.24)));
}
.pm-box-btn.active,
.pm-toggle-box.active {
  border-color: var(--xplore-accent-cyan, #38BDF8);
}
.pm-box-btn.active-ok,
.pm-toggle-box.active-ok {
  border-color: var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.58));
  background: rgba(16, 185, 129, 0.1);
}
.pm-box-btn.active-warn,
.pm-toggle-box.active-warn {
  border-color: var(--xplore-pill-warn-border, rgba(245, 158, 11, 0.55));
}
.pm-box-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.pm-child-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 38px;
  padding: 6px 12px;
  border-radius: 11px;
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.14)));
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  color: var(--xplore-text-secondary, #D1D5DB);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
}
.pm-child-pill.active {
  border-color: var(--xplore-accent-cyan, #38BDF8);
  background: var(--xplore-icon-sky-bg, rgba(56, 189, 248, 0.14));
  color: var(--xplore-text-primary, #F3F4F6);
}
.pm-icon-btn {
  display: inline-grid;
  place-items: center;
  min-width: 38px;
  min-height: 38px;
  border-radius: 10px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14));
  background: transparent;
  color: inherit;
  cursor: pointer;
  padding: 0;
}
.pm-icon-btn:hover {
  background: var(--xplore-box-bg-hover, rgba(255, 255, 255, 0.08));
}
.pm-input {
  min-height: 40px;
  padding: 8px 11px;
  border-radius: 10px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14));
  background: var(--xplore-surface-input, #171E2B);
  color: var(--xplore-text-primary, #F3F4F6);
  font-size: 13.5px;
  font-family: inherit;
}
.pm-input:focus {
  outline: 2px solid var(--xplore-accent-cyan, #38BDF8);
  outline-offset: 1px;
}
.pm-bento-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.pm-bento-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 820px) {
  .pm-bento-2,
  .pm-bento-3 {
    grid-template-columns: 1fr;
  }
}
.pm-switch {
  width: 44px;
  height: 24px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(148, 163, 184, 0.25);
  position: relative;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 120ms ease;
  padding: 0;
}
.pm-switch.on {
  background: #10B981;
  border-color: rgba(16, 185, 129, 0.65);
}
.pm-switch-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #FFFFFF;
  transition: transform 120ms ease;
}
.pm-switch.on .pm-switch-knob {
  transform: translateX(20px);
}
.pm-section-kicker {
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--xplore-text-muted, #9CA3AF);
}
.pm-progress-track {
  height: 7px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.2);
  overflow: hidden;
}
.pm-progress-fill {
  height: 100%;
  border-radius: 999px;
  background: #10B981;
  transition: width 180ms ease;
}
.pm-ivory-sheet {
  position: relative;
  border-radius: 14px;
  overflow: hidden;
  background: #FAF7F0;
  color: #1F2937;
  border: 1px solid rgba(15, 23, 42, 0.14);
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.14);
}
.pm-step-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 700;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.12));
  background: var(--xplore-surface-input, #171E2B);
  color: var(--xplore-text-muted, #9CA3AF);
}
.pm-step-badge.active {
  border-color: #10B981;
  background: rgba(16, 185, 129, 0.14);
  color: var(--xplore-text-primary, #F3F4F6);
}
.pm-wifi-row-btn {
  width: 100%;
  min-height: 42px;
  border: none;
  background: transparent;
  color: inherit;
  padding: 4px 2px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}
.pm-tabular {
  font-variant-numeric: tabular-nums;
}
.pm-mono {
  font-family: var(--xplore-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-variant-numeric: tabular-nums;
}
.pm-learning-host input,
.pm-learning-host textarea,
.pm-learning-host select {
  min-height: 38px;
  padding: 7px 10px;
  border-radius: 10px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14));
  background: var(--xplore-surface-input, #171E2B);
  color: var(--xplore-text-primary, #F3F4F6);
  font-size: 13px;
  font-family: inherit;
}
.pm-learning-host button:not([style*="background"]) {
  min-height: 38px;
  padding: 7px 12px;
  border-radius: 10px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14));
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  color: var(--xplore-text-primary, #F3F4F6);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
@media print {
  .pm-root {
    height: auto !important;
    overflow: visible !important;
    background: #ffffff !important;
    color: #0f172a !important;
  }
  .pm-topbar,
  .pm-seg-header {
    display: none !important;
  }
  .pm-main {
    max-width: 100% !important;
    padding: 0 !important;
  }
  .pm-panel,
  .pm-subcard,
  .pm-strip,
  .pm-tile,
  .pm-box-btn {
    background: #ffffff !important;
    color: #0f172a !important;
    border-color: #cbd5e1 !important;
    box-shadow: none !important;
    break-inside: avoid;
  }
}
`;
