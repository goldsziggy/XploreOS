import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type { ParentTerminalMode } from '@xploreos/shared';
import {
  ArrowLeft,
  Clock,
  Copy,
  RefreshCw,
  ShieldAlert,
  Terminal as TerminalIcon,
} from 'lucide-react';
import { buildAuthenticatedWsUrl } from '../api';

export interface ParentTerminalWindowProps {
  initialMode?: 'gbot' | 'admin';
  initialCommand?: string;
  onBackToWizard?: () => void;
  onToast?: (kind: 'success' | 'error' | 'info', message: string) => void;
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
    // Fall through to legacy textarea copy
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

const TERMINAL_STYLES = `
.gw-term-card {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  border-radius: var(--gw-radius-card, 16px);
  border: 1px solid var(--gw-border-strong, rgba(15, 23, 42, 0.16));
  background: var(--gw-surface, #ffffff);
  box-shadow: var(--gw-shadow-card, 0 1px 2px rgba(15, 23, 42, 0.04));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  backdrop-filter: none;
}

.gw-term-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 10px;
  padding: 10px 12px;
  background: var(--gw-surface-elevated, #f1f5f9);
  border-bottom: 1px solid var(--gw-border, rgba(15, 23, 42, 0.08));
  min-width: 0;
}

.gw-term-header-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.gw-term-back-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 0 10px;
  border-radius: var(--gw-radius-ctrl, 10px);
  border: 1px solid var(--gw-border-strong, rgba(15, 23, 42, 0.16));
  background: var(--gw-surface, #ffffff);
  color: var(--gw-ink, #0f172a);
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.gw-term-back-btn:hover {
  background: var(--gw-surface-hover, #e6ecf4);
}

.gw-term-title-group {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.gw-term-icon-box {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--gw-sky-icon-bg, #e0f2fe);
  color: var(--gw-sky-icon-ink, #0369a1);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.gw-term-title {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--gw-ink, #0f172a);
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.gw-term-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 9px;
  border-radius: var(--gw-radius-pill, 999px);
  font-size: 0.72rem;
  font-weight: 650;
  white-space: nowrap;
  border: 1px solid transparent;
}

.gw-term-status-pill.is-connected {
  background: var(--gw-emerald-soft, #ecfdf5);
  border-color: var(--gw-emerald-border, #a7f3d0);
  color: var(--gw-emerald-bright, #047857);
}

.gw-term-status-pill.is-connecting {
  background: var(--gw-sky-soft, #f0f9ff);
  border-color: var(--gw-sky-border, #bae6fd);
  color: var(--gw-sky-icon-ink, #0369a1);
}

.gw-term-status-pill.is-closed {
  background: var(--gw-amber-soft, #fffbeb);
  border-color: var(--gw-amber-border, #fde68a);
  color: var(--gw-amber-bright, #b45309);
}

.gw-term-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: currentColor;
  flex-shrink: 0;
}

.gw-term-header-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.gw-term-mode-seg {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: var(--gw-radius-ctrl, 10px);
  background: var(--gw-surface-inset, #f8fafc);
  border: 1px solid var(--gw-border-strong, rgba(15, 23, 42, 0.16));
  max-width: 100%;
}

.gw-term-mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--gw-ink-muted, #475569);
  font-family: inherit;
  font-size: 0.76rem;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
}

.gw-term-mode-btn.is-active {
  background: var(--gw-surface, #ffffff);
  color: var(--gw-ink, #0f172a);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
}

.gw-term-mode-btn.is-admin.is-active {
  background: var(--gw-amber-soft, #fffbeb);
  color: var(--gw-amber-bright, #b45309);
}

.gw-term-reconnect-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 0 11px;
  border-radius: var(--gw-radius-ctrl, 10px);
  border: 1px solid var(--gw-emerald-border, #a7f3d0);
  background: var(--gw-emerald-soft, #ecfdf5);
  color: var(--gw-emerald-bright, #047857);
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
}

.gw-term-reconnect-btn:hover {
  filter: brightness(0.97);
}

.gw-term-quick-bar {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 7px;
  padding: 8px 10px;
  background: var(--gw-surface, #ffffff);
  border-bottom: 1px solid var(--gw-border, rgba(15, 23, 42, 0.08));
  overflow-x: auto;
  overflow-y: hidden;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;
  max-width: 100%;
  box-sizing: border-box;
}

.gw-term-quick-chip {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0 12px;
  border-radius: var(--gw-radius-pill, 999px);
  border: 1px solid var(--gw-border-strong, rgba(15, 23, 42, 0.16));
  background: var(--gw-surface-elevated, #f1f5f9);
  color: var(--gw-ink, #0f172a);
  font-family: var(--gw-font-mono, ui-monospace, monospace);
  font-size: 0.76rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
  transition: background 0.12s ease, border-color 0.12s ease, transform 0.08s ease;
}

.gw-term-quick-chip:hover:not(:disabled) {
  background: var(--gw-surface-hover, #e6ecf4);
  border-color: var(--gw-sky, #0284c7);
}

.gw-term-quick-chip:active:not(:disabled) {
  transform: scale(0.97);
}

.gw-term-quick-chip:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.gw-term-viewport-wrap {
  position: relative;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  background: #0b0f17;
  padding: 8px 10px;
  box-sizing: border-box;
  overflow: hidden;
}

.gw-term-viewport {
  width: 100%;
  height: clamp(260px, 44dvh, 460px);
  background: #0b0f17;
  overflow: hidden;
}

.gw-term-card.is-compact .gw-term-viewport {
  height: clamp(240px, 38dvh, 390px);
}

.gw-term-viewport .xterm {
  height: 100%;
  padding: 2px;
  box-sizing: border-box;
}

.gw-term-viewport .xterm-viewport {
  background-color: #0b0f17 !important;
  overflow-y: auto !important;
}

.gw-term-helper-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  background: var(--gw-surface-elevated, #f1f5f9);
  border-top: 1px solid var(--gw-border, rgba(15, 23, 42, 0.08));
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gw-term-helper-keys {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.gw-term-key-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 40px;
  min-width: 40px;
  padding: 0 11px;
  border-radius: var(--gw-radius-ctrl, 10px);
  border: 1px solid var(--gw-border-strong, rgba(15, 23, 42, 0.16));
  background: var(--gw-surface, #ffffff);
  color: var(--gw-ink, #0f172a);
  font-family: var(--gw-font-mono, ui-monospace, monospace);
  font-size: 0.76rem;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
  transition: background 0.1s ease, transform 0.08s ease;
}

.gw-term-key-btn:hover:not(:disabled) {
  background: var(--gw-surface-hover, #e6ecf4);
}

.gw-term-key-btn:active:not(:disabled) {
  transform: scale(0.96);
}

.gw-term-key-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.gw-term-meta-cluster {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  flex-shrink: 0;
}

.gw-term-countdown {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border-radius: var(--gw-radius-pill, 999px);
  border: 1px solid var(--gw-border-strong, rgba(15, 23, 42, 0.16));
  background: var(--gw-surface, #ffffff);
  color: var(--gw-ink-secondary, #334155);
  font-family: var(--gw-font-mono, ui-monospace, monospace);
  font-size: 0.74rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.gw-term-countdown.is-warning {
  background: var(--gw-amber-soft, #fffbeb);
  border-color: var(--gw-amber-border, #fde68a);
  color: var(--gw-amber-bright, #b45309);
}

.gw-term-backend-tag {
  font-family: var(--gw-font-mono, ui-monospace, monospace);
  font-size: 0.7rem;
  color: var(--gw-ink-dim, #64748b);
  white-space: nowrap;
}
`;

export const ParentTerminalWindow: React.FC<ParentTerminalWindowProps> = ({
  initialMode = 'gbot',
  initialCommand,
  onBackToWizard,
  onToast,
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
  const onToastRef = useRef(onToast);
  const lastSentDimsRef = useRef<{ cols: number; rows: number }>({ cols: 0, rows: 0 });

  const [mode, setMode] = useState<ParentTerminalMode>(initialMode);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [backend, setBackend] = useState<string>('pty');
  const [remainingSec, setRemainingSec] = useState<number>(DEFAULT_IDLE_SEC);
  const [connectEpoch, setConnectEpoch] = useState<number>(0);

  useEffect(() => {
    initialCommandRef.current = initialCommand;
  }, [initialCommand]);

  useEffect(() => {
    onToastRef.current = onToast;
  }, [onToast]);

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

  // Connect authenticated :8443 WebSocket
  useEffect(() => {
    const term = termRef.current;
    setStatus('connecting');
    initialCmdRanRef.current = false;
    lastSentDimsRef.current = { cols: 0, rows: 0 };

    let initialCmdTimer: number | null = null;
    let disposed = false;

    const cols = term?.cols && term.cols >= 20 ? term.cols : 96;
    const rows = term?.rows && term.rows >= 8 ? term.rows : 26;
    const wsPath = `/ws/admin/terminal?mode=${encodeURIComponent(
      modeRef.current
    )}&cols=${cols}&rows=${rows}`;
    const wsUrl = buildAuthenticatedWsUrl(wsPath);

    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      setStatus('closed');
      term?.writeln('\x1b[1;31mUnable to open Parent CLI WebSocket.\x1b[0m');
      return;
    }

    wsRef.current = ws;

    ws.onopen = () => {
      if (disposed || wsRef.current !== ws) return;
      setStatus('connecting');
    };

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
        onToastRef.current?.('info', notice);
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
        onToastRef.current?.('error', msg.message);
      }
    };

    ws.onerror = () => {
      if (disposed || wsRef.current !== ws) return;
      setStatus('closed');
    };

    ws.onclose = (ev) => {
      if (disposed || wsRef.current !== ws) return;
      setStatus('closed');
      if (ev.code === 4401) {
        termRef.current?.write(
          '\r\n\x1b[1;33mParent authentication required. Sign in again to open the terminal.\x1b[0m\r\n'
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

    return () => {
      disposed = true;
      if (initialCmdTimer !== null) window.clearTimeout(initialCmdTimer);
      if (wsRef.current === ws) wsRef.current = null;
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, 'Terminal closed');
        }
      } catch {
        // Ignore close error
      }
    };
  }, [connectEpoch, sendTerminalInput, syncTerminalSize]);

  // Smooth local 1s countdown between server heartbeat ticks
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
    termRef.current?.write('\r\n\x1b[90m[Reconnecting Parent CLI…]\x1b[0m\r\n');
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
      onToast?.('info', 'Terminal buffer is empty.');
      return;
    }
    const ok = await copyTextToClipboard(text);
    if (ok) {
      onToast?.('success', 'Copied terminal output.');
    } else {
      onToast?.('error', 'Could not copy terminal output.');
    }
  };

  const statusLabel =
    status === 'connected'
      ? 'Connected'
      : status === 'connecting'
        ? 'Connecting…'
        : 'Closed';

  return (
    <section
      className={`gw-term-card${compact ? ' is-compact' : ''}`}
      aria-label="Parent CLI Terminal"
      data-testid="parent-terminal-window"
    >
      <style>{TERMINAL_STYLES}</style>

      {/* Header Bar */}
      <div className="gw-term-header">
        <div className="gw-term-header-left">
          {onBackToWizard ? (
            <button
              type="button"
              className="gw-term-back-btn"
              onClick={onBackToWizard}
              data-testid="term-back-to-wizard"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Back to Setup Wizard</span>
            </button>
          ) : null}

          <div className="gw-term-title-group">
            <span className="gw-term-icon-box" aria-hidden="true">
              <TerminalIcon size={15} />
            </span>
            <h3 className="gw-term-title">Parent CLI Terminal</h3>
          </div>

          <span
            className={`gw-term-status-pill is-${status}`}
            role="status"
            data-testid="terminal-status-pill"
          >
            <span className="gw-term-status-dot" aria-hidden="true" />
            <span>{statusLabel}</span>
          </span>
        </div>

        <div className="gw-term-header-right">
          <div className="gw-term-mode-seg" role="group" aria-label="Terminal Shell Mode">
            <button
              type="button"
              className={`gw-term-mode-btn${mode === 'gbot' ? ' is-active' : ''}`}
              aria-pressed={mode === 'gbot'}
              onClick={() => handleModeSwitch('gbot')}
              data-testid="term-mode-gbot"
            >
              Scoped gbot
            </button>
            <button
              type="button"
              className={`gw-term-mode-btn is-admin${mode === 'admin' ? ' is-active' : ''}`}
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
              className="gw-term-reconnect-btn"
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
        className="gw-term-quick-bar"
        data-testid="terminal-quick-bar"
        role="toolbar"
        aria-label="Quick Run Commands"
      >
        {QUICK_RUN_CHIPS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className="gw-term-quick-chip"
            data-testid={chip.testId}
            disabled={status !== 'connected'}
            onClick={() => handleQuickRun(chip)}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Dark #0B0F17 xterm.js Viewport */}
      <div
        className="gw-term-viewport-wrap"
        onClick={() => termRef.current?.focus()}
      >
        <div
          ref={viewportRef}
          className="gw-term-viewport"
          data-testid="parent-terminal-viewport"
        />
      </div>

      {/* Bottom Helper Key Bar + Live Countdown */}
      <div
        className="gw-term-helper-bar"
        data-testid="terminal-helper-bar"
        role="toolbar"
        aria-label="Terminal Helper Keys"
      >
        <div className="gw-term-helper-keys">
          <button
            type="button"
            className="gw-term-key-btn"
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
            className="gw-term-key-btn"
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
            className="gw-term-key-btn"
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
            className="gw-term-key-btn"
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
            className="gw-term-key-btn"
            onClick={handleClear}
            data-testid="term-key-clear"
          >
            Clear
          </button>
          <button
            type="button"
            className="gw-term-key-btn"
            onClick={() => void handleCopyOutput()}
            data-testid="term-key-copy"
          >
            <Copy size={13} aria-hidden="true" />
            <span>Copy Output</span>
          </button>
        </div>

        <div className="gw-term-meta-cluster">
          <span
            className={`gw-term-countdown${remainingSec <= 60 ? ' is-warning' : ''}`}
            data-testid="terminal-countdown"
            title="Auto-closes on inactivity"
          >
            <Clock size={12} aria-hidden="true" />
            <span>{formatCountdown(remainingSec)}</span>
          </span>
          <span className="gw-term-backend-tag" data-testid="terminal-backend-tag">
            {backend}
          </span>
        </div>
      </div>
    </section>
  );
};
