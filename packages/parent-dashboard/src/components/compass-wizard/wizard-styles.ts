// Zero backdrop-filter, strict --gw-* Light/Dark tokens
export const WIZARD_STYLES = `
.gw-wizard-wrap {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  max-width: 100%;
}
.gw-wizard-escape-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--gw-radius-sub, 12px);
  border: 1px solid var(--gw-border);
  background: var(--gw-surface-inset);
  min-width: 0;
}
.gw-wizard-escape-label {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--gw-ink-muted);
}
.gw-wizard-escape-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1 1 auto;
  justify-content: flex-end;
}
.gw-wizard-btn {
  min-height: 44px;
  touch-action: manipulation;
  white-space: normal;
  text-align: center;
}
.gw-wizard-step-strip {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 6px;
  min-width: 0;
}
.gw-wizard-step-btn {
  min-height: 52px;
  padding: 6px 4px;
  border-radius: 12px;
  border: 1px solid var(--gw-border);
  background: var(--gw-surface-inset);
  color: var(--gw-ink-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  font-family: inherit;
  font-size: 0.69rem;
  font-weight: 650;
  line-height: 1.15;
  cursor: pointer;
  touch-action: manipulation;
  min-width: 0;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease, transform 0.1s ease;
}
.gw-wizard-step-btn:disabled {
  opacity: 0.52;
  cursor: default;
}
.gw-wizard-step-btn:not(:disabled):hover {
  background: var(--gw-surface-hover);
  border-color: var(--gw-border-strong);
  color: var(--gw-ink);
}
.gw-wizard-step-btn:not(:disabled):active {
  transform: scale(0.97);
}
.gw-wizard-step-btn.active {
  background: var(--gw-blue-soft);
  border-color: var(--gw-blue);
  color: var(--gw-blue);
}
.gw-wizard-step-btn.done {
  background: var(--gw-emerald-soft);
  border-color: var(--gw-emerald-border);
  color: var(--gw-emerald-bright);
}
.gw-wizard-step-dot {
  width: 20px;
  height: 20px;
  border-radius: 999px;
  border: 1.5px solid currentColor;
  background: var(--gw-surface);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7rem;
  font-weight: 750;
  flex-shrink: 0;
}
.gw-wizard-step-text {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gw-wizard-check-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  min-width: 0;
}
.gw-wizard-check-box {
  min-height: 82px;
  padding: 12px;
  border-radius: var(--gw-box-radius, 16px);
  border: 1px solid var(--gw-border);
  background: var(--gw-surface-inset);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.gw-wizard-check-box.ok {
  border-color: var(--gw-emerald-border);
  background: var(--gw-emerald-soft);
}
.gw-wizard-check-box.warn {
  border-color: var(--gw-amber-border);
  background: var(--gw-amber-soft);
}
.gw-wizard-check-box.error {
  border-color: var(--gw-rose-border);
  background: var(--gw-rose-soft);
}
.gw-wizard-check-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}
.gw-wizard-check-title {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--gw-ink);
  overflow-wrap: anywhere;
}
.gw-wizard-check-sub {
  font-size: 0.74rem;
  color: var(--gw-ink-muted);
  overflow-wrap: anywhere;
}
.gw-wizard-create-box {
  padding: 14px;
  border-radius: var(--gw-box-radius, 16px);
  border: 1.5px solid var(--gw-border);
  background: var(--gw-surface-inset);
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  transition: border-color 0.14s ease, background 0.14s ease;
}
.gw-wizard-create-box.selected {
  border-color: var(--gw-emerald);
  background: var(--gw-emerald-soft);
}
.gw-wizard-preset-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}
.gw-wizard-preset-chip {
  min-height: 40px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid var(--gw-border-strong);
  background: var(--gw-surface);
  color: var(--gw-ink);
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;
  touch-action: manipulation;
  transition: background 0.11s ease, border-color 0.11s ease, transform 0.09s ease;
}
.gw-wizard-preset-chip:hover {
  background: var(--gw-surface-hover);
}
.gw-wizard-preset-chip.active {
  border-color: var(--gw-emerald);
  background: var(--gw-emerald);
  color: var(--gw-emerald-on-solid);
}
.gw-wizard-bot-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  min-width: 0;
}
@media (min-width: 640px) {
  .gw-wizard-bot-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.gw-wizard-bot-card {
  min-height: 76px;
  padding: 12px;
  border-radius: var(--gw-box-radius, 16px);
  border: 1.5px solid var(--gw-border);
  background: var(--gw-surface-inset);
  color: var(--gw-ink);
  font-family: inherit;
  text-align: left;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
  touch-action: manipulation;
  min-width: 0;
  width: 100%;
  transition: background 0.12s ease, border-color 0.12s ease, transform 0.1s ease;
}
.gw-wizard-bot-card:hover:not(:disabled) {
  background: var(--gw-surface-hover);
  border-color: var(--gw-border-strong);
}
.gw-wizard-bot-card:active:not(:disabled) {
  transform: scale(0.98);
}
.gw-wizard-bot-card.selected {
  background: var(--gw-emerald-soft);
  border-color: var(--gw-emerald);
}
.gw-wizard-bot-card:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.gw-wizard-bot-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}
.gw-wizard-bot-avatar {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #ffffff;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.24);
}
.gw-wizard-bot-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.gw-wizard-bot-name {
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--gw-ink);
  overflow-wrap: anywhere;
}
.gw-wizard-bot-title {
  font-size: 0.74rem;
  color: var(--gw-ink-muted);
  overflow-wrap: anywhere;
}
.gw-wizard-reuse-toggles {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
@media (min-width: 640px) {
  .gw-wizard-reuse-toggles {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.gw-wizard-toggle-box {
  min-height: 48px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--gw-border-strong);
  background: var(--gw-surface);
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--gw-ink);
}
.gw-wizard-toggle-box input[type='checkbox'] {
  width: 18px;
  height: 18px;
  accent-color: var(--gw-emerald);
  flex-shrink: 0;
}
.gw-wizard-summary-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  min-width: 0;
}
@media (min-width: 640px) {
  .gw-wizard-summary-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.gw-wizard-done-hero {
  padding: 16px;
  border-radius: var(--gw-box-radius, 16px);
  border: 1.5px solid var(--gw-emerald);
  background: var(--gw-emerald-soft);
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.gw-wizard-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 6px;
  border-top: 1px solid var(--gw-border-subtle);
}
.gw-wizard-actions-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
@media (max-width: 440px) {
  .gw-wizard-escape-actions {
    width: 100%;
    justify-content: stretch;
  }
  .gw-wizard-escape-actions > button {
    flex: 1 1 140px;
  }
}
`;
