import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type { ParentTerminalMode } from '@xploreos/shared';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Copy,
  RefreshCw,
  ShieldAlert,
  Terminal as TerminalIcon,
} from 'lucide-react';
import { fetchParentTerminalTicket } from '../utils/api';

export interface ParentTerminalWindowProps {
  parentToken: string;
  initialMode?: 'gbot' | 'admin';
  initialCommand?: string;
  onBackToWizard?: () => void;
  onStatusNote?: (msg: string) => void;
  compact?: boolean;
}

type ConnectionStatus = 'connecting' | 'connected' | 'closed';

interface QuickRunChip {
  id: string;
  testId: string;
  label: string;
  command: string;
}

const QUICK_RUN_CHIPS: readonly QuickRunChip[] = [
  {
    id: 'doctor',
    testId: 'term-quick-doctor',
    label: 'gbot doctor',
    command: 'gbot doctor\r',
  },
  {
    id: 'bots',
    testId: 'term-quick-bots',
    label: 'gbot bots list',
    command: 'gbot bots list\r',
  },
  {
    id: 'test',
    testId: 'term-quick-test',
    label: 'Test Compass',
    command: 'gbot doctor --json && gbot bots list --json\r',
  },
  {
    id: 'restart',
    testId: 'term-quick-restart',
    label: 'Restart App',
    command: 'systemctl restart xploreos-grokbot-app && systemctl is-active xploreos-grokbot-app\r',
  },
  {
    id: 'logs',
    testId: 'term-quick-logs',
    label: 'Service Logs',
    command: 'journalctl -u xploreos-grokbot-app --no-pager -n 25\r',
  },
];

const DEFAULT_IDLE_SEC = 600;

function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function appendDimsToWsUrl(wsUrl: string, cols: number, rows: number): string {
  const sep = wsUrl.includes('?') ? '&' : '?';
  return `${wsUrl}${sep}cols=${encodeURIComponent(String(cols))}&rows=${encodeURIComponent(
    String(rows)
  )}`;
}

function extractTerminalText(term: Terminal): string {
  const buf = term.buffer.active;
  const lines: string[] = [];
  for (let i = 0; i < buf.length; i += 1) {
    const line = buf.getLine(i);
    if (!line) continue;
    const text = line.translateToString(true);
    if (line.isWrapped && lines.length > 0) {
      lines[lines.length - 1] += text;
    } else {
      lines.push(text);
    }
  }
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  return lines.join('\n');
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to textarea copy fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

const SHELL_TERMINAL_STYLES = `
.pm-term-card {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  border-radius: 16px;
  border: 1px solid var(--xplore-border-strong, rgba(255, 255, 255, 0.18));
  background: var(--xplore-surface-window, #121720);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  backdrop-filter: none;
}

.pm-term-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 10px;
  padding: 10px 12px;
  background: var(--xplore-surface-titlebar, #1b2230);
  border-bottom: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.11));
  min-width: 0;
}

.pm-term-header-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.pm-term-back-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--xplore-border-strong, rgba(255, 255, 255, 0.18));
  background: var(--xplore-surface-tile, #1d2534);
  color: var(--xplore-text-primary, #f3f4f6);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.pm-term-back-btn:hover {
  background: var(--xplore-surface-tile-hover, #283244);
}

.pm-term-title-group {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.pm-term-icon-box {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--xplore-icon-sky-bg, rgba(56, 189, 248, 0.16));
  color: var(--xplore-icon-sky-ink, #7dd3fc);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.pm-term-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--xplore-text-primary, #f3f4f6);
  white-space: nowrap;
}

.pm-term-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 650;
  white-space: nowrap;
  border: 1px solid transparent;
}

.pm-term-status-pill.is-connected {
  background: var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.14));
  border-color: var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.36));
  color: var(--xplore-pill-ok-ink, #34d399);
}

.pm-term-status-pill.is-connecting {
  background: var(--xplore-icon-sky-bg, rgba(56, 189, 248, 0.16));
  border-color: rgba(56, 189, 248, 0.36);
  color: var(--xplore-icon-sky-ink, #7dd3fc);
}

.pm-term-status-pill.is-closed {
  background: var(--xplore-pill-warn-bg, rgba(245, 158, 11, 0.15));
  border-color: var(--xplore-pill-warn-border, rgba(245, 158, 11, 0.38));
  color: var(--xplore-pill-warn-ink, #fbbf24);
}

.pm-term-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: currentColor;
  flex-shrink: 0;
}

.pm-term-header-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.pm-term-mode-seg {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 10px;
  background: var(--xplore-surface-input, #171e2b);
  border: 1px solid var(--xplore-border-strong, rgba(255, 255, 255, 0.18));
  max-width: 100%;
}

.pm-term-mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--xplore-text-muted, #9ca3af);
  font-family: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
}

.pm-term-mode-btn.is-active {
  background: var(--xplore-surface-tile-hover, #283244);
  color: var(--xplore-text-primary, #f3f4f6);
}

.pm-term-mode-btn.is-admin.is-active {
  background: var(--xplore-pill-warn-bg, rgba(245, 158, 11, 0.18));
  color: var(--xplore-pill-warn-ink, #fbbf24);
}

.pm-term-reconnect-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 0 11px;
  border-radius: 10px;
  border: 1px solid var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.36));
  background: var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.14));
  color: var(--xplore-pill-ok-ink, #34d399);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
}

.pm-term-quick-bar {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 7px;
  padding: 8px 10px;
  background: var(--xplore-surface-elevated, #151b26);
  border-bottom: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.11));
  overflow-x: auto;
  overflow-y: hidden;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;
  max-width: 100%;
  box-sizing: border-box;
}

.pm-term-quick-chip {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--xplore-border-strong, rgba(255, 255, 255, 0.18));
  background: var(--xplore-surface-tile, #1d2534);
  color: var(--xplore-text-primary, #f3f4f6);
  font-family: var(--xplore-font-mono, ui-monospace, monospace);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
  transition: background 0.12s ease, border-color 0.12s ease, transform 0.08s ease;
}

.pm-term-quick-chip:hover:not(:disabled) {
  background: var(--xplore-surface-tile-hover, #283244);
  border-color: var(--xplore-accent-cyan, #38bdf8);
}

.pm-term-quick-chip:active:not(:disabled) {
  transform: scale(0.97);
}

.pm-term-quick-chip:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.pm-term-viewport-wrap {
  position: relative;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  background: #0b0f17;
  padding: 8px 10px;
  box-sizing: border-box;
  overflow: hidden;
}

.pm-term-viewport {
  width: 100%;
  height: clamp(260px, 44dvh, 460px);
  background: #0b0f17;
  overflow: hidden;
}

.pm-term-card.is-compact .pm-term-viewport {
  height: clamp(240px, 38dvh, 380px);
}

.pm-term-viewport .xterm {
  height: 100%;
  padding: 2px;
  box-sizing: border-box;
}

.pm-term-viewport .xterm-viewport {
  background-color: #0b0f17 !important;
  overflow-y: auto !important;
}

.pm-term-diag-banner {
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: 14px;
  z-index: 6;
  padding: 12px 14px;
  border-radius: 12px;
  background: #151b26;
  border: 1px solid rgba(245, 158, 11, 0.48);
  color: #f3f4f6;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.48);
  backdrop-filter: none;
}

.pm-term-diag-copy {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex: 1 1 260px;
  min-width: 0;
}

.pm-term-diag-icon {
  color: #fbbf24;
  flex-shrink: 0;
  margin-top: 2px;
}

.pm-term-diag-title {
  font-size: 13px;
  font-weight: 700;
  color: #fde68a;
  margin: 0 0 3px;
}

.pm-term-diag-text {
  font-size: 12px;
  line-height: 1.45;
  color: #cbd5e1;
  margin: 0;
}

.pm-term-diag-code {
  font-family: var(--xplore-font-mono, ui-monospace, monospace);
  color: #7dd3fc;
}

.pm-term-diag-retry {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 13px;
  border-radius: 10px;
  border: 1px solid rgba(56, 189, 248, 0.45);
  background: #1e293b;
  color: #e0f2fe;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
}

.pm-term-diag-retry:hover {
  background: #273549;
}

.pm-term-helper-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  background: var(--xplore-surface-titlebar, #1b2230);
  border-top: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.11));
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.pm-term-helper-keys {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pm-term-key-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 40px;
  min-width: 40px;
  padding: 0 11px;
  border-radius: 10px;
  border: 1px solid var(--xplore-border-strong, rgba(255, 255, 255, 0.18));
  background: var(--xplore-surface-tile, #1d2534);
  color: var(--xplore-text-primary, #f3f4f6);
  font-family: var(--xplore-font-mono, ui-monospace, monospace);
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
  transition: background 0.1s ease, transform 0.08s ease;
}

.pm-term-key-btn:hover:not(:disabled) {
  background: var(--xplore-surface-tile-hover, #283244);
}

.pm-term-key-btn:active:not(:disabled) {
  transform: scale(0.96);
}

.pm-term-key-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.pm-term-meta-cluster {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  flex-shrink: 0;
}

.pm-term-countdown {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid var(--xplore-border-strong, rgba(255, 255, 255, 0.18));
  background: var(--xplore-surface-input, #171e2b);
  color: var(--xplore-text-secondary, #d1d5db);
  font-family: var(--xplore-font-mono, ui-monospace, monospace);
  font-size: 12px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.pm-term-countdown.is-warning {
  background: var(--xplore-pill-warn-bg, rgba(245, 158, 11, 0.15));
  border-color: var(--xplore-pill-warn-border, rgba(245, 158, 11, 0.38));
  color: var(--xplore-pill-warn-ink, #fbbf24);
}

.pm-term-backend-tag {
  font-family: var(--xplore-font-mono, ui-monospace, monospace);
  font-size: 11px;
  color: var(--xplore-text-muted, #9ca3af);
  white-space: nowrap;
}
`;

export const ParentTerminalWindow: React.FC<ParentTerminalWindowProps> = ({
  parentToken,
  initialMode = 'gbot',
  initialCommand,
  onBackToWizard,
  onStatusNote,
  compact = false,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const modeRef = useRef<ParentTerminalMode>(initialMode);
  const initialCommandRef = useRef<string | undefined>(initialCommand);
  const initialCmdRanRef = useRef<boolean>(false);
  const idleTimeoutSecRef = useRef<number>(DEFAULT_IDLE_SEC);
  const onStatusNoteRef = useRef(onStatusNote);
  const lastSentDimsRef = useRef<{ cols: number; rows: number }>({ cols: 0, rows: 0 });

  const [mode, setMode] = useState<ParentTerminalMode>(initialMode);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [backend, setBackend] = useState<string>('pty');
  const [remainingSec, setRemainingSec] = useState<number>(DEFAULT_IDLE_SEC);
  const [diagnostic, setDiagnostic] = useState<{ title: string; detail: string; port: number } | null>(
    null
  );
  const [connectEpoch, setConnectEpoch] = useState<number>(0);

  useEffect(() => {
    initialCommandRef.current = initialCommand;
  }, [initialCommand]);

  useEffect(() => {
    onStatusNoteRef.current = onStatusNote;
  }, [onStatusNote]);

  const sendSocketJson = useCallback((payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendTerminalInput = useCallback(
    (data: string) => {
      if (!data) return;
      if (sendSocketJson({ type: 'input', data })) {
        setRemainingSec(idleTimeoutSecRef.current);
      }
    },
    [sendSocketJson]
  );

  const syncTerminalSize = useCallback(
    (force = false) => {
      const term = termRef.current;
      const fit = fitRef.current;
      if (!term || !fit) return;
      try {
        fit.fit();
      } catch {
        return;
      }
      const cols = term.cols;
      const rows = term.rows;
      if (cols <= 0 || rows <= 0) return;
      if (
        !force &&
        lastSentDimsRef.current.cols === cols &&
        lastSentDimsRef.current.rows === rows
      ) {
        return;
      }
      if (sendSocketJson({ type: 'resize', cols, rows })) {
        lastSentDimsRef.current = { cols, rows };
      }
    },
    [sendSocketJson]
  );

  // Mount xterm.js + FitAddon + ResizeObserver once
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontSize: 13,
      lineHeight: 1.32,
      fontFamily:
        "'JetBrains Mono', 'SF Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      scrollback: 2000,
      convertEol: false,
      theme: {
        background: '#0B0F17',
        foreground: '#E2E8F0',
        cursor: '#38BDF8',
        cursorAccent: '#0B0F17',
        selectionBackground: 'rgba(56, 189, 248, 0.28)',
        black: '#1E293B',
        red: '#F87171',
        green: '#34D399',
        yellow: '#FBBF24',
        blue: '#60A5FA',
        magenta: '#C084FC',
        cyan: '#22D3EE',
        white: '#E2E8F0',
        brightBlack: '#64748B',
        brightRed: '#FCA5A5',
        brightGreen: '#6EE7B7',
        brightYellow: '#FDE68A',
        brightBlue: '#93C5FD',
        brightMagenta: '#D8B4FE',
        brightCyan: '#67E8F9',
        brightWhite: '#F8FAFC',
      },
    });

    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    termRef.current = term;
    fitRef.current = fit;

    try {
      fit.fit();
    } catch {
      // Container may still be settling layout
    }

    const inputDisp = term.onData((data) => {
      sendTerminalInput(data);
    });

    let resizeTimer: number | null = null;
    const scheduleFit = () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        syncTerminalSize(false);
      }, 60);
    };

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleFit) : null;
    observer?.observe(container);
    window.addEventListener('resize', scheduleFit);

    return () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      observer?.disconnect();
      window.removeEventListener('resize', scheduleFit);
      inputDisp.dispose();
      term.dispose();
      if (termRef.current === term) termRef.current = null;
      if (fitRef.current === fit) fitRef.current = null;
    };
  }, [sendTerminalInput, syncTerminalSize]);

  // Exchange Parent PIN session token for short-lived :8443 terminal ticket, then connect WSS
  useEffect(() => {
    let disposed = false;
    let initialCmdTimer: number | null = null;
    let activeWs: WebSocket | null = null;
    let receivedReady = false;

    setStatus('connecting');
    setDiagnostic(null);
    initialCmdRanRef.current = false;
    lastSentDimsRef.current = { cols: 0, rows: 0 };

    const openWithTicket = async () => {
      const ticket = await fetchParentTerminalTicket(parentToken, modeRef.current);
      if (disposed) return;

      const adminPort = ticket.adminPort ?? 8443;
      if (!ticket.ok || !ticket.wsUrl) {
        const errText = ticket.error || 'Could not obtain a secure Parent CLI session ticket.';
        setStatus('closed');
        setDiagnostic({
          title: 'Could not start Parent CLI session',
          detail: errText,
          port: adminPort,
        });
        termRef.current?.write(`\r\n\x1b[1;33m${errText}\x1b[0m\r\n`);
        return;
      }

      const term = termRef.current;
      const cols = term?.cols && term.cols >= 20 ? term.cols : 96;
      const rows = term?.rows && term.rows >= 8 ? term.rows : 26;
      const wsUrl = appendDimsToWsUrl(ticket.wsUrl, cols, rows);

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setStatus('closed');
        setDiagnostic({
          title: `Secure :${adminPort} terminal socket unavailable`,
          detail: `The encrypted :${adminPort} socket requires the XploreOS device TLS SPKI pin (present on XploreOS appliances) or opening the :${adminPort} Parent Gateway directly.`,
          port: adminPort,
        });
        return;
      }

      activeWs = ws;
      wsRef.current = ws;

      ws.onmessage = (ev) => {
        if (disposed || wsRef.current !== ws) return;
        if (typeof ev.data !== 'string') return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(ev.data) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = msg.type;
        if (type === 'ready') {
          receivedReady = true;
          const nextMode: ParentTerminalMode = msg.mode === 'admin' ? 'admin' : 'gbot';
          const timeoutSec =
            typeof msg.idleTimeoutSec === 'number' && Number.isFinite(msg.idleTimeoutSec)
              ? Math.max(1, Math.round(msg.idleTimeoutSec))
              : DEFAULT_IDLE_SEC;
          modeRef.current = nextMode;
          idleTimeoutSecRef.current = timeoutSec;
          setMode(nextMode);
          setRemainingSec(timeoutSec);
          setBackend(typeof msg.backend === 'string' ? msg.backend : 'pty');
          setDiagnostic(null);
          setStatus('connected');
          syncTerminalSize(true);
          termRef.current?.focus();

          const cmdToRun = initialCommandRef.current?.trim();
          if (cmdToRun && !initialCmdRanRef.current) {
            initialCmdRanRef.current = true;
            initialCmdTimer = window.setTimeout(() => {
              if (disposed || wsRef.current !== ws || ws.readyState !== WebSocket.OPEN) return;
              sendTerminalInput(`${cmdToRun}\r`);
            }, 120);
          }
          return;
        }

        if (type === 'output' && typeof msg.data === 'string') {
          termRef.current?.write(msg.data);
          return;
        }

        if (type === 'heartbeat' && typeof msg.remainingSec === 'number') {
          setRemainingSec(Math.max(0, Math.floor(msg.remainingSec)));
          return;
        }

        if (type === 'timeout') {
          const notice =
            typeof msg.message === 'string'
              ? msg.message
              : 'Terminal closed after 10 minutes of inactivity.';
          termRef.current?.write(`\r\n\x1b[1;33m⏱ ${notice}\x1b[0m\r\n`);
          setStatus('closed');
          setRemainingSec(0);
          onStatusNoteRef.current?.(notice);
          return;
        }

        if (type === 'exit') {
          const code = typeof msg.code === 'number' ? msg.code : 0;
          termRef.current?.write(`\r\n\x1b[90m[Shell exited with code ${code}]\x1b[0m\r\n`);
          setStatus('closed');
          return;
        }

        if (type === 'error' && typeof msg.message === 'string') {
          termRef.current?.write(`\r\n\x1b[1;31m${msg.message}\x1b[0m\r\n`);
          onStatusNoteRef.current?.(msg.message);
        }
      };

      ws.onerror = () => {
        if (disposed || wsRef.current !== ws) return;
        setStatus('closed');
        if (!receivedReady) {
          setDiagnostic({
            title: `Could not reach secure :${adminPort} terminal socket`,
            detail: `The encrypted :${adminPort} WebSocket requires the XploreOS device TLS pin (configured automatically on XploreOS hardware) or opening the :${adminPort} Parent Gateway directly in your browser.`,
            port: adminPort,
          });
        }
      };

      ws.onclose = (ev) => {
        if (disposed || wsRef.current !== ws) return;
        setStatus('closed');
        if (!receivedReady && ev.code !== 1000) {
          setDiagnostic({
            title: `Secure :${adminPort} connection closed (${ev.code || 'TLS'})`,
            detail: `The secure :${adminPort} socket requires the XploreOS device TLS pin or opening the :${adminPort} Parent Gateway directly.`,
            port: adminPort,
          });
        } else if (ev.code === 4401) {
          termRef.current?.write(
            '\r\n\x1b[1;33mParent session ticket expired. Click Reconnect to open a new session.\x1b[0m\r\n'
          );
        } else if (ev.code === 4429) {
          termRef.current?.write(
            '\r\n\x1b[1;33mToo many concurrent terminal sessions are open.\x1b[0m\r\n'
          );
        } else if (ev.code !== 1000 && ev.code !== 4408) {
          termRef.current?.write(
            `\r\n\x1b[90m[Disconnected${ev.reason ? `: ${ev.reason}` : ''}]\x1b[0m\r\n`
          );
        }
      };
    };

    void openWithTicket();

    return () => {
      disposed = true;
      if (initialCmdTimer !== null) window.clearTimeout(initialCmdTimer);
      if (activeWs && wsRef.current === activeWs) wsRef.current = null;
      if (activeWs) {
        try {
          if (
            activeWs.readyState === WebSocket.OPEN ||
            activeWs.readyState === WebSocket.CONNECTING
          ) {
            activeWs.close(1000, 'Terminal closed');
          }
        } catch {
          // Ignore close errors
        }
      }
    };
  }, [parentToken, connectEpoch, sendTerminalInput, syncTerminalSize]);

  // Smooth local 1s countdown between server heartbeats
  useEffect(() => {
    if (status !== 'connected') return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => Math.max(0, prev - 1));
    }, 1_000);
    return () => window.clearInterval(id);
  }, [status]);

  const handleModeSwitch = (nextMode: ParentTerminalMode) => {
    if (nextMode === mode && status === 'connected') return;
    modeRef.current = nextMode;
    setMode(nextMode);
    if (status === 'connected' && sendSocketJson({ type: 'switch_mode', mode: nextMode })) {
      termRef.current?.write(
        `\r\n\x1b[90m[Switching shell mode to ${
          nextMode === 'admin' ? 'Full Shell' : 'Scoped gbot'
        }…]\x1b[0m\r\n`
      );
      setRemainingSec(idleTimeoutSecRef.current);
      termRef.current?.focus();
    } else {
      setConnectEpoch((n) => n + 1);
    }
  };

  const handleReconnect = () => {
    setDiagnostic(null);
    termRef.current?.write('\r\n\x1b[90m[Connecting to secure :8443 Parent CLI…]\x1b[0m\r\n');
    setConnectEpoch((n) => n + 1);
  };

  const handleQuickRun = (chip: QuickRunChip) => {
    if (status !== 'connected') return;
    sendTerminalInput(chip.command);
    termRef.current?.focus();
  };

  const handleClear = () => {
    termRef.current?.clear();
    if (status === 'connected') {
      sendTerminalInput('\x0c');
    }
    termRef.current?.focus();
  };

  const handleCopyOutput = async () => {
    const term = termRef.current;
    if (!term) return;
    const text = extractTerminalText(term);
    if (!text) {
      onStatusNote?.('Terminal buffer is empty.');
      return;
    }
    const ok = await copyTextToClipboard(text);
    onStatusNote?.(ok ? 'Copied terminal output.' : 'Could not copy terminal output.');
  };

  const statusLabel =
    status === 'connected'
      ? 'Connected'
      : status === 'connecting'
        ? 'Connecting…'
        : 'Closed';

  return (
    <section
      className={`pm-term-card${compact ? ' is-compact' : ''}`}
      aria-label="Parent CLI Terminal"
      data-testid="parent-terminal-window"
    >
      <style>{SHELL_TERMINAL_STYLES}</style>

      {/* Header Bar */}
      <div className="pm-term-header">
        <div className="pm-term-header-left">
          {onBackToWizard ? (
            <button
              type="button"
              className="pm-term-back-btn"
              onClick={onBackToWizard}
              data-testid="term-back-to-wizard"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Back to Setup Wizard</span>
            </button>
          ) : null}

          <div className="pm-term-title-group">
            <span className="pm-term-icon-box" aria-hidden="true">
              <TerminalIcon size={15} />
            </span>
            <h3 className="pm-term-title">Parent CLI Terminal</h3>
          </div>

          <span
            className={`pm-term-status-pill is-${status}`}
            role="status"
            data-testid="terminal-status-pill"
          >
            <span className="pm-term-status-dot" aria-hidden="true" />
            <span>{statusLabel}</span>
          </span>
        </div>

        <div className="pm-term-header-right">
          <div className="pm-term-mode-seg" role="group" aria-label="Terminal Shell Mode">
            <button
              type="button"
              className={`pm-term-mode-btn${mode === 'gbot' ? ' is-active' : ''}`}
              aria-pressed={mode === 'gbot'}
              onClick={() => handleModeSwitch('gbot')}
              data-testid="term-mode-gbot"
            >
              Scoped gbot
            </button>
            <button
              type="button"
              className={`pm-term-mode-btn is-admin${mode === 'admin' ? ' is-active' : ''}`}
              aria-pressed={mode === 'admin'}
              onClick={() => handleModeSwitch('admin')}
              data-testid="term-mode-admin"
            >
              <ShieldAlert size={13} aria-hidden="true" />
              <span>Full Shell</span>
            </button>
          </div>

          {status === 'closed' ? (
            <button
              type="button"
              className="pm-term-reconnect-btn"
              onClick={handleReconnect}
              data-testid="term-reconnect-btn"
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>Reconnect</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Top 1-Tap Quick-Run Chip Bar */}
      <div
        className="pm-term-quick-bar"
        data-testid="terminal-quick-bar"
        role="toolbar"
        aria-label="Quick Run Commands"
      >
        {QUICK_RUN_CHIPS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className="pm-term-quick-chip"
            data-testid={chip.testId}
            disabled={status !== 'connected'}
            onClick={() => handleQuickRun(chip)}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Dark #0B0F17 xterm.js Viewport + Inline TLS Diagnostic Banner */}
      <div
        className="pm-term-viewport-wrap"
        onClick={() => termRef.current?.focus()}
      >
        <div
          ref={viewportRef}
          className="pm-term-viewport"
          data-testid="parent-terminal-viewport"
        />

        {diagnostic ? (
          <div
            className="pm-term-diag-banner"
            role="alert"
            data-testid="terminal-diagnostic-banner"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="pm-term-diag-copy">
              <AlertTriangle size={18} className="pm-term-diag-icon" aria-hidden="true" />
              <div>
                <p className="pm-term-diag-title">{diagnostic.title}</p>
                <p className="pm-term-diag-text">
                  {diagnostic.detail}{' '}
                  <span className="pm-term-diag-code">
                    https://127.0.0.1:{diagnostic.port}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              className="pm-term-diag-retry"
              onClick={handleReconnect}
              data-testid="terminal-retry-btn"
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>Retry Connection</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Bottom Helper Key Bar + Live Countdown */}
      <div
        className="pm-term-helper-bar"
        data-testid="terminal-helper-bar"
        role="toolbar"
        aria-label="Terminal Helper Keys"
      >
        <div className="pm-term-helper-keys">
          <button
            type="button"
            className="pm-term-key-btn"
            disabled={status !== 'connected'}
            onClick={() => {
              sendTerminalInput('\x03');
              termRef.current?.focus();
            }}
            data-testid="term-key-ctrlc"
          >
            Ctrl+C
          </button>
          <button
            type="button"
            className="pm-term-key-btn"
            disabled={status !== 'connected'}
            aria-label="Previous command"
            onClick={() => {
              sendTerminalInput('\x1b[A');
              termRef.current?.focus();
            }}
            data-testid="term-key-up"
          >
            ↑
          </button>
          <button
            type="button"
            className="pm-term-key-btn"
            disabled={status !== 'connected'}
            aria-label="Next command"
            onClick={() => {
              sendTerminalInput('\x1b[B');
              termRef.current?.focus();
            }}
            data-testid="term-key-down"
          >
            ↓
          </button>
          <button
            type="button"
            className="pm-term-key-btn"
            disabled={status !== 'connected'}
            onClick={() => {
              sendTerminalInput('\t');
              termRef.current?.focus();
            }}
            data-testid="term-key-tab"
          >
            Tab
          </button>
          <button
            type="button"
            className="pm-term-key-btn"
            onClick={handleClear}
            data-testid="term-key-clear"
          >
            Clear
          </button>
          <button
            type="button"
            className="pm-term-key-btn"
            onClick={() => void handleCopyOutput()}
            data-testid="term-key-copy"
          >
            <Copy size={13} aria-hidden="true" />
            <span>Copy Output</span>
          </button>
        </div>

        <div className="pm-term-meta-cluster">
          <span
            className={`pm-term-countdown${remainingSec <= 60 ? ' is-warning' : ''}`}
            data-testid="terminal-countdown"
            title="Auto-closes on inactivity"
          >
            <Clock size={12} aria-hidden="true" />
            <span>{formatCountdown(remainingSec)}</span>
          </span>
          <span className="pm-term-backend-tag" data-testid="terminal-backend-tag">
            {backend}
          </span>
        </div>
      </div>
    </section>
  );
};
