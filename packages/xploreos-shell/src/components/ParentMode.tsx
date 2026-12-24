import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AGE_THEMES,
  COMPASS_QUICK_RULES_META,
  COMPASS_QUICK_RULE_IDS,
  EDUCATION_GRADE_BANDS,
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  GATEWAY_SEGMENT_CONFIG,
  MAX_GATEWAY_SEGMENTS_PER_TILE,
  PROFILE_AVATARS,
  REWARD_STORE_CATEGORIES,
  REWARD_STORE_CATEGORY_META,
  REWARD_STORE_ICONS,
  REWARD_STORE_QUICK_PRESETS,
  THEME_TOKENS,
  VISUAL_THEMES,
  VISUAL_THEME_META,
  WORKSHEET_LENGTH_CHOICES,
  adminUrlFor,
  normalizeEducationSubjectSlug,
  normalizeFollowUpMode,
  normalizeGatewaySegment,
  resolveAvatarGuideId,
  resolveVisualTheme,
  themeCssVars,
  toCanonicalTileKey,
  type AddGameWizardStep,
  type AdminEducationCenterState,
  type AgeTheme,
  type CanonicalFollowUpMode,
  type ChildAcademicPlan,
  type ChildActivityCategory,
  type ChildActivityFeedResponse,
  type ChildGradeCuration,
  type CompassAiConfig,
  type CompassQuickRuleId,
  type CompassSamplePreviewResult,
  type DeviceControlsState,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type GamepadsState,
  type GatewayCanonicalTileKey,
  type GatewayTileId,
  type GrokbotChildAssignment,
  type GrokbotConfig,
  type GrokbotMessage,
  type GrokbotRemoteAgent,
  type GrokbotSessionStatus,
  type GrokbotTestPromptResult,
  type MailContact,
  type PrintersStatus,
  type RewardRedemption,
  type RewardStoreCategory,
  type RewardStoreItem,
  type SkillPackManifest,
  type SkillPackModuleSpec,
  type SubjectCompassCuration,
  type SystemTelemetry,
  type ThermalProfile,
  type ThermalTelemetry,
  type VisualTheme,
  type WifiNetwork,
  type WorksheetAdminDetail,
  type WorksheetAttemptSummary,
  type WorksheetDeliveryTarget,
  type WorksheetLabCreationDoor,
  type WorksheetLabStep,
  type WorksheetLengthChoice,
  type WorksheetRefineQuickChip,
  type WorksheetSmartSpark,
  type WorksheetVisualScaffoldChoice,
} from '@xploreos/shared';
import {
  Activity,
  AppWindow,
  ArrowLeft,
  BatteryCharging,
  Bluetooth,
  BookOpenCheck,
  Bookmark,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  Fan,
  FileText,
  FolderArchive,
  Gamepad2,
  Globe,
  KeyRound,
  Keyboard,
  Lock,
  Mail,
  Mic,
  MinusCircle,
  Palette,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  ShoppingBag,
  Sparkles,
  Star,
  Sun,
  Terminal,
  Thermometer,
  Ticket,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Volume2,
  Wifi,
  WifiOff,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { ParentOverview } from '../utils/api';
import {
  AGENT_HTTP,
  FALLBACK_CONTACTS,
  agentFetch,
  clearParentGrokbotTranscript,
  clearParentLocks,
  connectWifiNetwork,
  fetchDeviceControls,
  fetchGamepads,
  fetchParentGrokbotAgents,
  fetchParentGrokbotStatus,
  fetchParentGrokbotTranscript,
  fetchParentOverview,
  fetchSystemTelemetry,
  parentJson,
  resetParentGrokbotSession,
  resolveLoopbackUrl,
  restartParentGrokbotApp,
  resumeParentFrozenApp,
  scanBluetoothGamepads,
  scanWifiNetworks,
  setBluetoothPower,
  setParentFreeExplore,
  setParentThermalProfile,
  startParentGrokbotAuth,
  stopParentGrokbotAuth,
  testParentGrokbotCli,
  testParentGrokbotPrompt,
  toggleWifiRadio,
  updateBrightnessControl,
  updateParentGrokbotConfig,
  updateVolumeControl,
} from '../utils/api';
import {
  fetchParentCurriculumPlan,
  toggleParentCurriculumBreakWeek,
} from '../utils/curriculum-api';
import {
  GrokbotOnboardingWizard,
  loadGrokbotOnboardingSkipped,
} from './GrokbotOnboardingWizard';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';
import { HomeschoolParent } from './HomeschoolParent';
import { LearningDesk } from './LearningDesk';
import { ParentCurriculumSection } from './ParentCurriculumSection';
import { ParentEmuBrowserPanel } from './ParentEmuBrowserPanel';
import { ParentTerminalWindow } from './ParentTerminalWindow';

type StatusTone = 'neutral' | 'ok' | 'warn' | 'alert';
type TileAccent = 'sky' | 'amber' | 'emerald' | 'purple' | 'blue' | 'rose' | 'teal';

interface HubTileDescriptor {
  key: GatewayCanonicalTileKey;
  id: GatewayTileId;
  title: string;
  subtitle: string;
  badgeText: string;
  tone: StatusTone;
  accent: TileAccent;
  icon: React.ReactNode;
}

interface HomeschoolWorkItem {
  id: string;
  profileId: string;
  title: string;
  subject: string;
  tool: string;
  bodyText: string | null;
  status: string;
  filename: string | null;
}

interface ChecklistRow {
  id: string;
  title: string;
  subject?: string;
  kind?: string;
  coins?: number;
  done?: boolean;
  completed?: boolean;
  status?: string;
  worksheetId?: string;
}

interface LedgerRow {
  id: string;
  delta: number;
  note: string;
  createdAt: string;
  kind?: string;
}

interface ContactRuleState {
  allowLinks: boolean;
  allowMedia: boolean;
  autoApprove: boolean;
}

interface TypingSkillsSummary {
  guideId?: string;
  weakKeys: string[];
  accuracyPercent: number | null;
  wpm: number | null;
  sessionsCount: number;
  grades: Record<string, string>;
}

const THERMAL_PROFILES: ReadonlyArray<{
  id: ThermalProfile;
  label: string;
  floor: string;
  detail: string;
}> = [
  { id: 'quiet', label: 'Quiet', floor: '62°C floor', detail: 'Whisper-low fan curve for reading & sleep.' },
  { id: 'balanced', label: 'Balanced', floor: '60°C floor', detail: 'Everyday acoustic & thermal balance.' },
  { id: 'cool', label: 'Max Cool', floor: '52°C floor', detail: 'Early ramp-up for active games & warm rooms.' },
];

const VISUAL_MODEL_CHOICES: ReadonlyArray<{
  id: WorksheetVisualScaffoldChoice;
  label: string;
}> = [
  { id: 'auto', label: 'Auto' },
  { id: 'ten_frame', label: '10-Frame' },
  { id: 'number_line', label: 'Number Line' },
  { id: 'base_ten', label: 'Base-10' },
  { id: 'state_map', label: 'Map' },
  { id: 'word_bank', label: 'Word Bank' },
];

const ANIMAL_GUIDE_CARDS: ReadonlyArray<{
  id: 'tumble' | 'wren' | 'juniper';
  label: string;
  role: string;
  avatarUrl: string;
}> = [
  { id: 'tumble', label: 'Tumble', role: 'Gentle Bunny', avatarUrl: '/assets/avatars/tumble.png' },
  { id: 'wren', label: 'Wren', role: 'Field Bird', avatarUrl: '/assets/avatars/wren.png' },
  { id: 'juniper', label: 'Juniper', role: 'Curious Fox', avatarUrl: '/assets/avatars/juniper.png' },
];

const QUEST_TEMPLATES: ReadonlyArray<{
  id: string;
  title: string;
  detail: string;
  coins: number;
  subject: string;
}> = [
  {
    id: 'read-poems',
    title: 'Read 2 Animal Poems Aloud',
    detail: 'Reads 2 selected poems aloud from the library. Audio auto-records for review.',
    coins: 15,
    subject: 'reading',
  },
  {
    id: 'math-10-sums',
    title: 'Math Challenge: 10 Sums',
    detail: 'Complete 10 quick mental-math sums with Compass cheering along.',
    coins: 15,
    subject: 'math',
  },
  {
    id: 'clean-desk',
    title: 'Clean Desk & Box Toys',
    detail: 'Tidy the study area, put pencils away, and confirm with a parent.',
    coins: 25,
    subject: 'chores',
  },
];

const DEFAULT_SKILL_MODULES: ReadonlyArray<SkillPackModuleSpec> = [
  {
    id: '00-core-identity-and-rails',
    filename: '00-core-identity-and-rails.md',
    title: 'Core Safety Rails',
    summary: 'Zero external links, PII redaction, and kind Socratic tone.',
    plane: 'mcp:kid_tutor',
    locked: true,
    defaultEnabled: true,
    enabled: true,
  },
  {
    id: '02-mcp-canvas-choreography',
    filename: '02-mcp-canvas-choreography.md',
    title: 'Canvas & PDF MCP Hands',
    summary: 'Highlight AcroForm boxes and summon ten-frame or number-line helpers.',
    plane: 'mcp:kid_tutor',
    locked: false,
    defaultEnabled: true,
    enabled: true,
  },
  {
    id: '04-hybrid-physical-tutor',
    filename: '04-hybrid-physical-tutor.md',
    title: 'Typing & Math Telemetry',
    summary: 'Adapts hints to weak typing keys and recent missed sums.',
    plane: 'mcp:kid_tutor',
    locked: false,
    defaultEnabled: true,
    enabled: true,
  },
  {
    id: '05-parent-ops-and-scheduling',
    filename: '05-parent-ops-and-scheduling.md',
    title: 'Homeschool Pacing & Worksheet Lab',
    summary: 'Compiles structured vector worksheets and manages 41-week pacing.',
    plane: 'mcp:parent_store',
    locked: false,
    defaultEnabled: true,
    enabled: true,
  },
];

function ageTierShortLabel(theme?: AgeTheme): string {
  if (theme === 'little') return 'Age 4–6';
  if (theme === 'adventurers') return 'Age 9–12';
  return 'Age 6–8';
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return 'Just now';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Just now';
  return parsed.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function tempColor(tempC: number | null): string {
  if (tempC === null) return 'var(--xplore-text-primary, #F3F4F6)';
  if (tempC >= 82) return 'var(--xplore-semantic-stop, #EF4444)';
  if (tempC >= 68) return 'var(--xplore-semantic-warn, #F59E0B)';
  return 'var(--xplore-semantic-ok, #10B981)';
}

function tonePillStyle(tone: StatusTone): React.CSSProperties {
  if (tone === 'ok') {
    return {
      background: 'var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.14))',
      border: '1px solid var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.38))',
      color: 'var(--xplore-pill-ok-ink, #10B981)',
    };
  }
  if (tone === 'warn') {
    return {
      background: 'var(--xplore-pill-warn-bg, rgba(245, 158, 11, 0.15))',
      border: '1px solid var(--xplore-pill-warn-border, rgba(245, 158, 11, 0.42))',
      color: 'var(--xplore-pill-warn-ink, #F59E0B)',
    };
  }
  if (tone === 'alert') {
    return {
      background: 'var(--xplore-pill-danger-bg, rgba(239, 68, 68, 0.15))',
      border: '1px solid var(--xplore-pill-danger-border, rgba(239, 68, 68, 0.44))',
      color: 'var(--xplore-pill-danger-ink, #EF4444)',
    };
  }
  return {
    background: 'var(--xplore-pill-neutral-bg, #171E2B)',
    border: '1px solid var(--xplore-pill-neutral-border, rgba(255, 255, 255, 0.12))',
    color: 'var(--xplore-pill-neutral-ink, #D1D5DB)',
  };
}

function readFileAsBase64Local(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

async function worksheetParentFetch<T>(
  token: string,
  subpath: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  body?: unknown
): Promise<{ ok: boolean; status?: number; data?: T; error?: string }> {
  const headers: Record<string, string> = {
    'x-parent-token': token,
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const isLongPost = method === 'POST' && /\/(generate|refine|ingest|generate-followup|clone)/.test(subpath);
  const init: RequestInit = {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    ...(isLongPost && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? { signal: AbortSignal.timeout(90_000) }
      : {}),
  };

  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/worksheets${subpath}`, init);
    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    if (text) {
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = { message: text };
      }
    }
    if (!res.ok || parsed.ok === false) {
      const msg =
        typeof parsed.error === 'string' && parsed.error.trim()
          ? parsed.error
          : typeof parsed.message === 'string' && parsed.message.trim()
            ? parsed.message
            : `HTTP ${res.status}`;
      return { ok: false, status: res.status, error: msg };
    }
    return { ok: true, status: res.status, data: parsed as unknown as T };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

async function educationParentFetch<T>(
  token: string,
  subpath: string,
  method: 'GET' | 'POST' | 'PUT',
  body?: unknown
): Promise<{ ok: boolean; status?: number; data?: T; error?: string }> {
  const headers: Record<string, string> = {
    'x-parent-token': token,
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/education-center${subpath}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    if (text) {
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = { message: text };
      }
    }
    if (!res.ok || parsed.ok === false) {
      const msg =
        typeof parsed.error === 'string' && parsed.error.trim()
          ? parsed.error
          : typeof parsed.message === 'string' && parsed.message.trim()
            ? parsed.message
            : `HTTP ${res.status}`;
      return { ok: false, status: res.status, error: msg };
    }
    return { ok: true, status: res.status, data: parsed as unknown as T };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

const PM_DISPLAY_SUBJECTS: readonly EducationSubjectSlug[] = [
  'math',
  'reading_ela',
  'science',
  'history_geo',
  'writing',
  'logic_coding',
];

function extractWorksheetDetail(raw: unknown): WorksheetAdminDetail | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.detail && typeof obj.detail === 'object') {
    const d = obj.detail as WorksheetAdminDetail;
    if (d.worksheet) return d;
  }
  if (obj.worksheet && typeof obj.worksheet === 'object') {
    return obj as unknown as WorksheetAdminDetail;
  }
  return null;
}

const PARENT_MODE_STYLES = `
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

function fallbackSmartSparks(childName: string): WorksheetSmartSpark[] {
  return [
    {
      id: 'spark-missed-sums',
      label: '⚡ Missed sums: 8+7, 9+6',
      category: 'missed_items',
      promptText: `10 bridging-ten addition problems focusing on 8+7, 9+6, and 7+6 for ${childName} with ten-frames`,
      defaultLength: 10,
      recommendedVisualModel: 'ten_frame',
      subjectHint: 'math',
    },
    {
      id: 'spark-active-lesson',
      label: 'Active Curriculum Practice',
      category: 'active_curriculum',
      promptText: `10 structured review problems matching ${childName}'s current weekly math lesson`,
      defaultLength: 10,
      recommendedVisualModel: 'number_line',
      subjectHint: 'math',
    },
    {
      id: 'spark-weak-keys',
      label: 'Weak spelling & phonics keys',
      category: 'weak_keys',
      promptText: `10 short phonics and word-bank fill-in-the-blank sentences for ${childName}`,
      defaultLength: 10,
      recommendedVisualModel: 'word_bank',
      subjectHint: 'reading',
    },
  ];
}

// ============================================================================
// Subcomponent: Today & School — 3-Step Worksheet Lab Studio (Mock 30)
// ============================================================================

const WorksheetLabStudio: React.FC<{
  token: string;
  childId: string;
  childName: string;
  worksheets: WorksheetAdminDetail[];
  initialDetail?: WorksheetAdminDetail | null;
  initialPrompt?: string;
  onRefreshWorksheets: () => Promise<void>;
  onStatusNote: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}> = ({
  token,
  childId,
  childName,
  worksheets,
  initialDetail = null,
  initialPrompt = '',
  onRefreshWorksheets,
  onStatusNote,
  onError,
  onChanged,
}) => {
  const [step, setStep] = useState<WorksheetLabStep>(initialDetail ? 2 : 1);
  const [door, setDoor] = useState<WorksheetLabCreationDoor>('generate');
  const [sparks, setSparks] = useState<WorksheetSmartSpark[]>(() => fallbackSmartSparks(childName));
  const [selectedSparkId, setSelectedSparkId] = useState<string | undefined>(undefined);
  const [promptText, setPromptText] = useState(initialPrompt);
  const [lengthChoice, setLengthChoice] = useState<WorksheetLengthChoice>(10);
  const [visualModel, setVisualModel] = useState<WorksheetVisualScaffoldChoice>('ten_frame');
  const [activeDetail, setActiveDetail] = useState<WorksheetAdminDetail | null>(initialDetail);
  const [titleDraft, setTitleDraft] = useState(initialDetail?.worksheet.title ?? '');
  const [rewardDraft, setRewardDraft] = useState(initialDetail?.worksheet.rewardCoins ?? 15);
  const [tweakText, setTweakText] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialDetail) {
      setActiveDetail(initialDetail);
      setTitleDraft(initialDetail.worksheet.title);
      setRewardDraft(initialDetail.worksheet.rewardCoins ?? 15);
      setStep(2);
    }
  }, [initialDetail]);

  useEffect(() => {
    if (initialPrompt) {
      setPromptText(initialPrompt);
      setDoor('generate');
    }
  }, [initialPrompt]);

  useEffect(() => {
    let active = true;
    const loadSparks = async () => {
      const res = await worksheetParentFetch<{ sparks?: WorksheetSmartSpark[] }>(
        token,
        `/sparks?childId=${encodeURIComponent(childId)}`,
        'GET'
      );
      if (!active) return;
      if (res.ok && Array.isArray(res.data?.sparks) && res.data.sparks.length > 0) {
        setSparks(res.data.sparks);
      } else {
        setSparks(fallbackSmartSparks(childName));
      }
    };
    void loadSparks();
    return () => {
      active = false;
    };
  }, [token, childId, childName]);

  const openInStep2 = (detail: WorksheetAdminDetail) => {
    setActiveDetail(detail);
    setTitleDraft(detail.worksheet.title);
    setRewardDraft(detail.worksheet.rewardCoins ?? 15);
    setTweakText('');
    setStep(2);
  };

  const handleCompilePreview = async () => {
    const cleanPrompt = promptText.trim();
    if (!cleanPrompt) {
      onError('Describe what worksheet Compass should build, or tap a Smart Spark.');
      return;
    }
    setBusyAction('compile');
    try {
      const res = await worksheetParentFetch<unknown>(token, '/generate', 'POST', {
        childId,
        prompt: cleanPrompt,
        ...(selectedSparkId ? { sparkId: selectedSparkId } : {}),
        length: lengthChoice,
        visualModel,
        rewardCoins: rewardDraft,
      });
      const detail = extractWorksheetDetail(res.data);
      if (!res.ok || !detail) {
        onError(res.error ?? 'Could not compile worksheet preview.');
        return;
      }
      openInStep2(detail);
      onStatusNote(`Compiled "${detail.worksheet.title}" · ${detail.worksheet.fields.length} fillable boxes ready.`);
      await onRefreshWorksheets();
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setBusyAction('upload');
    try {
      const picked = Array.from(fileList);
      const files = await Promise.all(
        picked.map(async (file) => {
          const lower = file.name.toLowerCase();
          const mimeType =
            file.type ||
            (lower.endsWith('.pdf')
              ? 'application/pdf'
              : lower.endsWith('.heic')
                ? 'image/heic'
                : lower.endsWith('.heif')
                  ? 'image/heif'
                  : 'image/jpeg');
          return {
            filename: file.name,
            mimeType,
            dataBase64: await readFileAsBase64Local(file),
          };
        })
      );
      const res = await worksheetParentFetch<unknown>(token, '/ingest', 'POST', {
        childId,
        profileId: childId,
        filename: picked[0].name,
        mimeType: files[0].mimeType,
        files,
        rewardCoins: 15,
      });
      const detail = extractWorksheetDetail(res.data);
      if (!res.ok || !detail) {
        onError(res.error ?? 'Could not scan worksheet.');
        return;
      }
      openInStep2(detail);
      onStatusNote(`Detected ${detail.worksheet.fields.length} fillable boxes in "${detail.worksheet.title}".`);
      await onRefreshWorksheets();
    } finally {
      setBusyAction(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRefine = async (quickChip?: WorksheetRefineQuickChip, customTweak?: string) => {
    if (!activeDetail) return;
    const id = activeDetail.worksheet.id;
    const key = quickChip ? `refine:${quickChip}` : 'refine:prompt';
    setBusyAction(key);
    try {
      let res = await worksheetParentFetch<unknown>(token, `/${encodeURIComponent(id)}/refine`, 'POST', {
        worksheetId: id,
        ...(customTweak?.trim() ? { tweakPrompt: customTweak.trim() } : {}),
        ...(quickChip ? { quickChip } : {}),
      });
      // Fallback to generate-followup if older daemon lacks /refine
      if (!res.ok && res.status === 404) {
        const mode: CanonicalFollowUpMode =
          quickChip === 'easier' ? 'easier' : quickChip === 'harder' ? 'harder' : 'same_challenge';
        res = await worksheetParentFetch<unknown>(token, `/${encodeURIComponent(id)}/generate-followup`, 'POST', {
          mode,
          ...(customTweak?.trim() ? { parentNote: customTweak.trim() } : {}),
        });
      }
      const next = extractWorksheetDetail(res.data);
      if (!res.ok || !next) {
        onError(res.error ?? 'Could not refine worksheet.');
        return;
      }
      openInStep2(next);
      onStatusNote(`Updated preview: "${next.worksheet.title}" (${next.worksheet.fields.length} boxes).`);
      await onRefreshWorksheets();
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeliver = async (target: WorksheetDeliveryTarget, wsDetail: WorksheetAdminDetail | null = activeDetail) => {
    if (!wsDetail) return;
    const id = wsDetail.worksheet.id;
    setBusyAction(`deliver:${target}:${id}`);
    try {
      if (titleDraft.trim() && wsDetail === activeDetail && titleDraft.trim() !== wsDetail.worksheet.title) {
        await worksheetParentFetch(token, `/${encodeURIComponent(id)}/fields`, 'PATCH', {
          title: titleDraft.trim(),
          rewardCoins: rewardDraft,
        });
      }
      let res = await worksheetParentFetch<unknown>(token, `/${encodeURIComponent(id)}/deliver`, 'POST', {
        worksheetId: id,
        childId,
        delivery: target,
        rewardCoins: wsDetail === activeDetail ? rewardDraft : wsDetail.worksheet.rewardCoins ?? 15,
      });
      // Fallback to /assign for assign_today if /deliver isn't mounted
      if (!res.ok && res.status === 404 && target === 'assign_today') {
        res = await worksheetParentFetch<unknown>(token, `/${encodeURIComponent(id)}/assign`, 'POST', {
          title: wsDetail === activeDetail ? titleDraft.trim() || wsDetail.worksheet.title : wsDetail.worksheet.title,
          rewardCoins: wsDetail === activeDetail ? rewardDraft : wsDetail.worksheet.rewardCoins ?? 15,
          addToChecklist: true,
        });
      }
      if (!res.ok && target !== 'print_only') {
        onError(res.error ?? 'Could not deliver worksheet.');
        return;
      }
      const updated = extractWorksheetDetail(res.data);
      if (updated && wsDetail === activeDetail) {
        setActiveDetail(updated);
      }
      if (target === 'print_only') {
        const printUrl = `${AGENT_HTTP}/api/kid/parent/worksheets/${encodeURIComponent(id)}/print-pdf?includeKey=1&token=${encodeURIComponent(token)}`;
        window.open(printUrl, '_blank', 'noopener,noreferrer');
        onStatusNote(`Opened printable PDF + Answer Key for "${wsDetail.worksheet.title}".`);
      } else if (target === 'assign_today') {
        onStatusNote(`Assigned "${titleDraft.trim() || wsDetail.worksheet.title}" to ${childName}'s Today Desk (+${rewardDraft} Coins).`);
      } else if (target === 'pin_practice_shelf') {
        onStatusNote(`Pinned "${titleDraft.trim() || wsDetail.worksheet.title}" to ${childName}'s Practice Shelf!`);
      } else if (target === 'queue_tomorrow') {
        onStatusNote(`Queued "${wsDetail.worksheet.title}" for Tomorrow.`);
      } else {
        onStatusNote(`Saved "${wsDetail.worksheet.title}" to Library.`);
      }
      await onRefreshWorksheets();
      onChanged();
    } finally {
      setBusyAction(null);
    }
  };

  const handleCloneWorksheet = async (wsDetail: WorksheetAdminDetail) => {
    const id = wsDetail.worksheet.id;
    setBusyAction(`clone:${id}`);
    try {
      const res = await worksheetParentFetch<unknown>(token, `/${encodeURIComponent(id)}/generate-followup`, 'POST', {
        mode: 'same_challenge',
      });
      const cloned = extractWorksheetDetail(res.data);
      if (!res.ok || !cloned) {
        onError(res.error ?? 'Could not clone worksheet.');
        return;
      }
      openInStep2(cloned);
      onStatusNote(`Cloned fresh twin "${cloned.worksheet.title}" for ${childName}.`);
      await onRefreshWorksheets();
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteWorksheet = async (id: string) => {
    setBusyAction(`delete:${id}`);
    try {
      const res = await worksheetParentFetch(token, `/${encodeURIComponent(id)}`, 'DELETE');
      if (!res.ok) {
        onError(res.error ?? 'Could not delete worksheet.');
        return;
      }
      if (activeDetail?.worksheet.id === id) {
        setActiveDetail(null);
        setStep(1);
      }
      onStatusNote('Removed worksheet from library.');
      await onRefreshWorksheets();
      onChanged();
    } finally {
      setBusyAction(null);
    }
  };

  const qsTok = token ? `?token=${encodeURIComponent(token)}` : '';

  return (
    <div data-testid="pm-worksheet-lab" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.heic,.heif,application/pdf"
        multiple
        style={{ display: 'none' }}
        onChange={(ev) => void handleUploadFiles(ev.target.files)}
      />

      {/* 3-Step Studio Breadcrumb Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {(
            [
              { n: 1 as WorksheetLabStep, label: 'Step 1: Describe & Shape' },
              { n: 2 as WorksheetLabStep, label: 'Step 2: Preview & Tweak' },
              { n: 3 as WorksheetLabStep, label: 'Step 3: Deliver & Shelf' },
            ] as const
          ).map((s) => (
            <button
              key={s.n}
              type="button"
              data-testid={`pm-ws-step-pill-${s.n}`}
              className={`pm-step-badge ${step === s.n ? 'active' : ''}`}
              disabled={s.n === 2 && !activeDetail}
              style={{ cursor: s.n === 2 && !activeDetail ? 'not-allowed' : 'pointer' }}
              onClick={() => setStep(s.n)}
            >
              {s.label}
            </button>
          ))}
        </div>
        {step !== 1 ? (
          <button
            type="button"
            className="xploreos-pill-btn"
            style={{ fontSize: 12 }}
            onClick={() => setStep(1)}
          >
            <Plus size={13} />
            New Sheet
          </button>
        ) : null}
      </div>

      {/* STEP 1: Describe & Shape */}
      {step === 1 ? (
        <div data-testid="pm-ws-step-1" className="pm-subcard" style={{ gap: 14 }}>
          {/* Two Creation Doors */}
          <div className="pm-box-grid-2">
            <button
              type="button"
              data-testid="pm-ws-door-generate"
              className={`pm-box-btn ${door === 'generate' ? 'active-ok' : ''}`}
              onClick={() => setDoor('generate')}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="pm-icon-sq sm accent-emerald">
                  <Sparkles size={15} />
                </span>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>Generate with Compass</div>
                  <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Prompt to worksheet</div>
                </div>
              </div>
            </button>

            <button
              type="button"
              data-testid="pm-ws-upload-btn"
              className={`pm-box-btn ${door === 'snap_upload' ? 'active' : ''}`}
              disabled={busyAction === 'upload'}
              onClick={() => {
                setDoor('snap_upload');
                fileInputRef.current?.click();
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="pm-icon-sq sm accent-sky">
                  <Camera size={15} />
                </span>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>
                    {busyAction === 'upload' ? 'Scanning Paper…' : 'Snap or Upload Paper'}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Photo or PDF upload</div>
                </div>
              </div>
            </button>
          </div>

          {door === 'snap_upload' ? (
            <div
              style={{
                padding: 18,
                borderRadius: 12,
                border: '1.5px dashed var(--xplore-border-strong, rgba(255, 255, 255, 0.24))',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <Upload size={22} color="var(--xplore-accent-cyan, #38BDF8)" />
              <div style={{ fontSize: 13.5, fontWeight: 650 }}>
                Choose a scanned worksheet PDF or photo to detect AcroForm boxes automatically.
              </div>
              <button
                type="button"
                className="xploreos-pill-btn xploreos-pill-green"
                disabled={busyAction === 'upload'}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                {busyAction === 'upload' ? 'Scanning Blanks…' : 'Choose PDF or Image'}
              </button>
            </div>
          ) : (
            <>
              {/* Smart Sparks (1-Tap) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="pm-section-kicker">Smart Sparks (1-Tap)</div>
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {sparks.map((spark) => {
                    const isPicked = selectedSparkId === spark.id;
                    return (
                      <button
                        key={spark.id}
                        type="button"
                        data-testid={`pm-ws-spark-${spark.id}`}
                        className={`xploreos-pill-btn ${isPicked ? 'xploreos-pill-green' : ''}`}
                        style={{ minHeight: 34, padding: '5px 11px', fontSize: 12 }}
                        onClick={() => {
                          setSelectedSparkId(spark.id);
                          setPromptText(spark.promptText);
                          setLengthChoice(spark.defaultLength);
                          setVisualModel(spark.recommendedVisualModel);
                        }}
                      >
                        {spark.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Describe what to generate */}
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>Describe what to generate:</span>
                <textarea
                  data-testid="pm-ws-prompt-input"
                  rows={2}
                  className="pm-input"
                  value={promptText}
                  onChange={(ev) => {
                    setPromptText(ev.target.value);
                    if (selectedSparkId) setSelectedSparkId(undefined);
                  }}
                  placeholder={`e.g., Dinosaur word problems with ten-frames, no subtraction (${childName})`}
                  style={{ resize: 'vertical', lineHeight: 1.45 }}
                />
              </label>

              {/* Length + Visual Models */}
              <div className="pm-bento-2">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700 }}>Length</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {WORKSHEET_LENGTH_CHOICES.map((len) => (
                      <button
                        key={len}
                        type="button"
                        data-testid={`pm-ws-length-${len}`}
                        className={`xploreos-pill-btn ${lengthChoice === len ? 'xploreos-pill-green' : ''}`}
                        style={{ flex: 1, justifyContent: 'center' }}
                        onClick={() => setLengthChoice(len)}
                      >
                        {len}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700 }}>Visual Models</span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {VISUAL_MODEL_CHOICES.map((vm) => (
                      <button
                        key={vm.id}
                        type="button"
                        data-testid={`pm-ws-visual-${vm.id}`}
                        className={`xploreos-pill-btn ${visualModel === vm.id ? 'xploreos-pill-green' : ''}`}
                        style={{ minHeight: 34, padding: '5px 10px', fontSize: 12 }}
                        onClick={() => setVisualModel(vm.id)}
                      >
                        {vm.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Primary Compile CTA */}
              <button
                type="button"
                data-testid="pm-ws-compile-btn"
                disabled={busyAction !== null || !promptText.trim()}
                className="xploreos-pill-btn xploreos-pill-green"
                style={{ width: '100%', justifyContent: 'center', fontSize: 14.5, fontWeight: 700, minHeight: 44 }}
                onClick={() => void handleCompilePreview()}
              >
                <Zap size={16} />
                {busyAction === 'compile' ? 'Compiling Vector Fillable PDF…' : 'Compile Preview'}
              </button>
            </>
          )}
        </div>
      ) : null}

      {/* STEP 2: Preview & Tweak */}
      {step === 2 && activeDetail ? (
        <div data-testid="pm-ws-step-2" className="pm-subcard" style={{ gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span
              data-testid="pm-ws-boxes-badge"
              style={{
                ...tonePillStyle('ok'),
                padding: '5px 12px',
                borderRadius: 999,
                fontSize: 12.5,
                fontWeight: 750,
              }}
            >
              ✓ {activeDetail.worksheet.fields.length} Fillable Boxes · Key Stored
            </span>
            <span
              style={{
                ...tonePillStyle('ok'),
                padding: '4px 11px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              ✨ {EDUCATION_GRADE_LABELS[activeDetail.worksheet.gradeBand] ?? `Grade ${activeDetail.worksheet.gradeBand}`} ·{' '}
              {EDUCATION_SUBJECT_META[normalizeEducationSubjectSlug(activeDetail.worksheet.subject)]?.label ??
                activeDetail.worksheet.subject}
              {activeDetail.worksheet.appliedCompassRulesSummary?.length
                ? ` · ${activeDetail.worksheet.appliedCompassRulesSummary.length} Compass Rules Applied`
                : ''}
            </span>
          </div>

          <div className="pm-bento-2">
            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 650 }}>
              Worksheet Title
              <input
                className="pm-input"
                value={titleDraft}
                onChange={(ev) => setTitleDraft(ev.target.value)}
              />
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 650 }}>
              Reward Coins
              <input
                type="number"
                className="pm-input"
                min={0}
                max={50}
                step={5}
                value={rewardDraft}
                onChange={(ev) => setRewardDraft(Math.max(0, Math.min(50, Number(ev.target.value) || 0)))}
              />
            </label>
          </div>

          {/* Daylight Ivory Preview */}
          <div className="pm-ivory-sheet" style={{ minHeight: 230 }}>
            <img
              src={`${AGENT_HTTP}/api/kid/parent/worksheets/${encodeURIComponent(activeDetail.worksheet.id)}/page/0.png${qsTok}`}
              alt={activeDetail.worksheet.title}
              style={{ width: '100%', display: 'block', maxHeight: 400, objectFit: 'contain' }}
              onError={(ev) => {
                (ev.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            {activeDetail.worksheet.fields
              .filter((f) => f.page === 0)
              .map((field) => (
                <div
                  key={field.id}
                  style={{
                    position: 'absolute',
                    left: `${field.rectPct.x * 100}%`,
                    top: `${field.rectPct.y * 100}%`,
                    width: `${field.rectPct.w * 100}%`,
                    height: `${field.rectPct.h * 100}%`,
                    border: '2px solid #06B6D4',
                    background: 'rgba(56, 189, 248, 0.18)',
                    borderRadius: 5,
                    pointerEvents: 'none',
                  }}
                />
              ))}
            <div style={{ padding: '12px 16px', borderTop: '1px solid rgba(15, 23, 42, 0.08)' }}>
              <div style={{ fontWeight: 800, fontSize: 15, letterSpacing: '0.02em' }}>
                {titleDraft || activeDetail.worksheet.title}
              </div>
              <div style={{ fontSize: 12, color: '#4B5563', marginTop: 3 }}>
                {activeDetail.blueprint?.pedagogicalRationale ||
                  `${activeDetail.worksheet.fields.length} interactive boxes ready for XplorePreview`}
              </div>
            </div>
          </div>

          {/* Tweak Bar + Quick Refinement Chips */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              data-testid="pm-ws-tweak-input"
              className="pm-input"
              style={{ flex: 1, minWidth: 200 }}
              value={tweakText}
              onChange={(ev) => setTweakText(ev.target.value)}
              placeholder="Swap #4 — no subtraction yet"
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' && tweakText.trim()) {
                  ev.preventDefault();
                  void handleRefine(undefined, tweakText);
                }
              }}
            />
            <button
              type="button"
              className="xploreos-pill-btn"
              disabled={busyAction !== null || !tweakText.trim()}
              onClick={() => void handleRefine(undefined, tweakText)}
            >
              {busyAction === 'refine:prompt' ? 'Refining…' : 'Apply Tweak'}
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="pm-ws-refine-easier"
              className="xploreos-pill-btn"
              disabled={busyAction !== null}
              onClick={() => void handleRefine('easier')}
            >
              {busyAction === 'refine:easier' ? 'Updating…' : 'Easier'}
            </button>
            <button
              type="button"
              data-testid="pm-ws-refine-harder"
              className="xploreos-pill-btn"
              disabled={busyAction !== null}
              onClick={() => void handleRefine('harder')}
            >
              {busyAction === 'refine:harder' ? 'Updating…' : 'Harder'}
            </button>
            <button
              type="button"
              data-testid="pm-ws-refine-svg"
              className="xploreos-pill-btn"
              disabled={busyAction !== null}
              onClick={() => void handleRefine('add_visual_svg')}
            >
              {busyAction === 'refine:add_visual_svg' ? 'Adding…' : '+ Visual SVG'}
            </button>
          </div>

          <div className="pm-bento-2">
            <button
              type="button"
              data-testid="pm-ws-step2-assign-today"
              disabled={busyAction !== null}
              className="xploreos-pill-btn xploreos-pill-green"
              style={{ width: '100%', justifyContent: 'center', fontSize: 14, fontWeight: 700, minHeight: 44 }}
              onClick={() => void handleDeliver('assign_today', activeDetail)}
            >
              <Coins size={15} />
              {busyAction === `deliver:assign_today:${activeDetail.worksheet.id}`
                ? 'Assigning…'
                : `Assign to Today · +${rewardDraft} Coins`}
            </button>
            <button
              type="button"
              data-testid="pm-ws-step2-pin-shelf"
              disabled={busyAction !== null}
              className="xploreos-pill-btn"
              style={{ width: '100%', justifyContent: 'center', fontSize: 14, fontWeight: 700, minHeight: 44 }}
              onClick={() => void handleDeliver('pin_practice_shelf', activeDetail)}
            >
              <Star size={15} />
              {busyAction === `deliver:pin_practice_shelf:${activeDetail.worksheet.id}`
                ? 'Pinning…'
                : 'Pin to Practice Shelf'}
            </button>
          </div>
          <button
            type="button"
            data-testid="pm-ws-next-deliver"
            className="xploreos-pill-btn"
            style={{ width: '100%', justifyContent: 'center', fontSize: 13.5, fontWeight: 700, minHeight: 40 }}
            onClick={() => setStep(3)}
          >
            More Delivery Options &amp; Saved Shelf →
          </button>
        </div>
      ) : null}

      {/* STEP 3: Deliver & Saved Shelf */}
      {step === 3 ? (
        <div data-testid="pm-ws-step-3" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {activeDetail ? (
            <div className="pm-subcard" style={{ gap: 10 }}>
              <div className="pm-section-kicker">Delivery Options · {titleDraft || activeDetail.worksheet.title}</div>
              <div className="pm-bento-2">
                <button
                  type="button"
                  data-testid="pm-ws-deliver-today"
                  disabled={busyAction !== null}
                  className="xploreos-pill-btn xploreos-pill-green"
                  style={{ width: '100%', justifyContent: 'center', fontWeight: 700, minHeight: 44 }}
                  onClick={() => void handleDeliver('assign_today', activeDetail)}
                >
                  <Coins size={15} />
                  {busyAction === `deliver:assign_today:${activeDetail.worksheet.id}`
                    ? 'Assigning…'
                    : `Assign to Today · +${rewardDraft} Coins`}
                </button>
                <button
                  type="button"
                  data-testid="pm-ws-deliver-pin-shelf"
                  disabled={busyAction !== null}
                  className="xploreos-pill-btn"
                  style={{ width: '100%', justifyContent: 'center', fontWeight: 700, minHeight: 44 }}
                  onClick={() => void handleDeliver('pin_practice_shelf', activeDetail)}
                >
                  <Star size={15} />
                  {busyAction === `deliver:pin_practice_shelf:${activeDetail.worksheet.id}`
                    ? 'Pinning…'
                    : 'Pin to Practice Shelf'}
                </button>
              </div>

              <div className="pm-bento-3">
                <button
                  type="button"
                  data-testid="pm-ws-deliver-tomorrow"
                  disabled={busyAction !== null}
                  className="xploreos-pill-btn"
                  style={{ justifyContent: 'center' }}
                  onClick={() => void handleDeliver('queue_tomorrow', activeDetail)}
                >
                  <Calendar size={14} />
                  Queue for Tomorrow
                </button>
                <button
                  type="button"
                  data-testid="pm-ws-deliver-print"
                  disabled={busyAction !== null}
                  className="xploreos-pill-btn"
                  style={{ justifyContent: 'center' }}
                  onClick={() => void handleDeliver('print_only', activeDetail)}
                >
                  <Printer size={14} />
                  Print PDF + Key
                </button>
                <button
                  type="button"
                  data-testid="pm-ws-deliver-library"
                  disabled={busyAction !== null}
                  className="xploreos-pill-btn"
                  style={{ justifyContent: 'center' }}
                  onClick={() => void handleDeliver('save_library', activeDetail)}
                >
                  <Bookmark size={14} />
                  Save to Library Only
                </button>
              </div>
            </div>
          ) : null}

          {/* Saved & Recent Shelf */}
          <div className="pm-subcard" data-testid="pm-ws-saved-shelf" style={{ gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div className="pm-section-kicker">Saved &amp; Recent Shelf ({worksheets.length})</div>
              <button
                type="button"
                className="xploreos-pill-btn"
                style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                onClick={() => void onRefreshWorksheets()}
              >
                <RefreshCw size={12} /> Refresh
              </button>
            </div>
            {worksheets.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                No saved worksheets yet. Generate with Compass or scan a paper sheet in Step 1.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {worksheets.map((item) => {
                  const ws = item.worksheet;
                  const printUrl = `${AGENT_HTTP}/api/kid/parent/worksheets/${encodeURIComponent(ws.id)}/print-pdf?includeKey=1&token=${encodeURIComponent(token)}`;
                  return (
                    <div
                      key={ws.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 12,
                        background: 'var(--xplore-surface-input, #171E2B)',
                        border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 700 }}>{ws.title}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          Grade {ws.gradeBand} · {ws.fields.length} boxes · {ws.status}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                          disabled={busyAction !== null}
                          onClick={() => void handleCloneWorksheet(item)}
                        >
                          <Copy size={12} />
                          {busyAction === `clone:${ws.id}` ? 'Cloning…' : 'Clone'}
                        </button>
                        <a
                          href={printUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="xploreos-pill-btn"
                          style={{ minHeight: 32, padding: '4px 10px', fontSize: 12, textDecoration: 'none' }}
                        >
                          <Printer size={12} />
                          Reprint Key
                        </a>
                        <button
                          type="button"
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                          disabled={busyAction !== null}
                          onClick={() => void handleDeliver('assign_today', item)}
                        >
                          Assign
                        </button>
                        <button
                          type="button"
                          className="pm-icon-btn"
                          style={{ minWidth: 32, minHeight: 32 }}
                          aria-label={`Inspect ${ws.title}`}
                          onClick={() => openInStep2(item)}
                        >
                          <FileText size={13} />
                        </button>
                        <button
                          type="button"
                          className="pm-icon-btn"
                          style={{ minWidth: 32, minHeight: 32 }}
                          aria-label={`Delete ${ws.title}`}
                          disabled={busyAction === `delete:${ws.id}`}
                          onClick={() => void handleDeleteWorksheet(ws.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};

// ============================================================================
// Main Component: ParentMode (8-Tile Gateway & <= 3 Segment Parity)
// ============================================================================

export const ParentMode: React.FC<{
  token: string;
  onClose: () => void;
  onChanged: () => void;
}> = ({ token, onClose, onChanged }) => {
  const [overview, setOverview] = useState<ParentOverview | null>(null);
  const [selectedId, setSelectedId] = useState<string>('');
  const [activeTile, setActiveTile] = useState<GatewayTileId | null>(null);
  const [pivotTab, setPivotTab] = useState<string>('');

  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Add child inline popover
  const [showAddChild, setShowAddChild] = useState(false);
  const [newChildName, setNewChildName] = useState('');

  // Local on-Mac PIN change modal/inline form
  const [showPinChange, setShowPinChange] = useState(false);
  const [currentPinDraft, setCurrentPinDraft] = useState('');
  const [newPinDraft, setNewPinDraft] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  // Today & School state (worksheets, review queue, post-approval follow-up, checklist, pacing, typing)
  const [worksheets, setWorksheets] = useState<WorksheetAdminDetail[]>([]);
  const [attempts, setAttempts] = useState<WorksheetAttemptSummary[]>([]);
  const [homeschoolReview, setHomeschoolReview] = useState<HomeschoolWorkItem[]>([]);
  const [todayChecklist, setTodayChecklist] = useState<ChecklistRow[]>([]);
  const [reviewCursor, setReviewCursor] = useState(0);
  const [postApprovalState, setPostApprovalState] = useState<{
    worksheetId: string;
    attemptId?: string;
    title: string;
    coins: number;
    missedSummary: string;
  } | null>(null);
  const [labSeedDetail, setLabSeedDetail] = useState<WorksheetAdminDetail | null>(null);
  const [labSeedPrompt, setLabSeedPrompt] = useState('');
  const [todayBusy, setTodayBusy] = useState<string | null>(null);
  const [showHomeschoolEditor, setShowHomeschoolEditor] = useState(false);
  const [curriculumPlan, setCurriculumPlan] = useState<ChildAcademicPlan | null>(null);
  const [curriculumDrawerView, setCurriculumDrawerView] = useState<'closed' | 'store' | 'pacing'>('closed');
  const [typingSkills, setTypingSkills] = useState<TypingSkillsSummary>({
    weakKeys: [],
    accuracyPercent: null,
    wpm: null,
    sessionsCount: 0,
    grades: { math: '1', reading: '1', writing: '1', science: '1' },
  });
  const [showVerseDrawer, setShowVerseDrawer] = useState(false);

  // Education Center curation state (v0.9 Catalog & Compass)
  const [eduState, setEduState] = useState<AdminEducationCenterState | null>(null);
  const [eduSelectedGrade, setEduSelectedGrade] = useState<EducationGradeBand>('1');
  const [eduSelectedSubject, setEduSelectedSubject] = useState<EducationSubjectSlug>('math');
  const [eduQuickRulesDraft, setEduQuickRulesDraft] = useState<CompassQuickRuleId[]>([]);
  const [eduNoteDraft, setEduNoteDraft] = useState('');
  const [eduSamplePreview, setEduSamplePreview] = useState<CompassSamplePreviewResult | null>(null);
  const [eduBusy, setEduBusy] = useState<string | null>(null);
  const [showLegacyPlanRecords, setShowLegacyPlanRecords] = useState(false);

  // Screen Time slider draft
  const [dailyMinutesDraft, setDailyMinutesDraft] = useState<number | null>(null);
  const sliderSaveTimerRef = useRef<number | null>(null);

  // Piggy Bank unified coins + ledger + quest bounties
  const [ledgerRows, setLedgerRows] = useState<LedgerRow[]>([]);
  const [showCustomCoinBox, setShowCustomCoinBox] = useState(false);
  const [customCoinDelta, setCustomCoinDelta] = useState('10');
  const [coinNote, setCoinNote] = useState('');
  const [selectedQuestId, setSelectedQuestId] = useState<string>(QUEST_TEMPLATES[0].id);
  const [questBountyCoins, setQuestBountyCoins] = useState<number>(15);
  const [customQuestMode, setCustomQuestMode] = useState(false);
  const [customQuestTitle, setCustomQuestTitle] = useState('');
  const [questBusy, setQuestBusy] = useState(false);

  // Reward Store management (Piggy Bank -> reward_store segment)
  const [storeItems, setStoreItems] = useState<RewardStoreItem[]>([]);
  const [storeRedemptions, setStoreRedemptions] = useState<RewardRedemption[]>([]);
  const [storeBusy, setStoreBusy] = useState(false);
  const [newStoreTitle, setNewStoreTitle] = useState('');
  const [newStoreDesc, setNewStoreDesc] = useState('');
  const [newStorePrice, setNewStorePrice] = useState('100');
  const [newStoreCategory, setNewStoreCategory] = useState<RewardStoreCategory>('toy');
  const [newStoreIcon, setNewStoreIcon] = useState<string>('🧸');
  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [editStoreTitle, setEditStoreTitle] = useState('');
  const [editStoreDesc, setEditStoreDesc] = useState('');
  const [editStorePrice, setEditStorePrice] = useState('100');
  const [editStoreCategory, setEditStoreCategory] = useState<RewardStoreCategory>('toy');
  const [editStoreIcon, setEditStoreIcon] = useState<string>('🧸');

  // Account removal inline confirmation state
  const [confirmRemoveChildId, setConfirmRemoveChildId] = useState<string | null>(null);
  const [removeChildBusyId, setRemoveChildBusyId] = useState<string | null>(null);

  // Mail Hold Queue & Family Contacts
  const [mailChild, setMailChild] = useState<Record<string, string>>({});
  const [holdIndex, setHoldIndex] = useState(0);
  const [familyContacts, setFamilyContacts] = useState<MailContact[]>(FALLBACK_CONTACTS);
  const [contactRules, setContactRules] = useState<Record<string, ContactRuleState>>({});
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContactName, setNewContactName] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');

  // Ask Compass state (Transcript + Safety & Skills + Setup Wizard overlay + local Mac auth)
  const [grokbotSession, setGrokbotSession] = useState<GrokbotSessionStatus | null>(null);
  const [grokbotConfigOverride, setGrokbotConfigOverride] = useState<GrokbotConfig | null>(null);
  const [grokbotBusy, setGrokbotBusy] = useState<string | null>(null);
  const [confirmResetGrokbot, setConfirmResetGrokbot] = useState(false);
  const [showCompassWizard, setShowCompassWizard] = useState(false);
  const [grokbotWizardSkipped, setGrokbotWizardSkipped] = useState<boolean>(() =>
    loadGrokbotOnboardingSkipped()
  );
  const prevGrokbotConnectedRef = useRef<boolean>(false);
  const [grokbotAgents, setGrokbotAgents] = useState<GrokbotRemoteAgent[]>([]);
  const [grokbotActiveCompanion, setGrokbotActiveCompanion] = useState<GrokbotChildAssignment | null>(null);
  const [grokbotTranscript, setGrokbotTranscript] = useState<GrokbotMessage[] | null>(null);
  const [grokbotTranscriptCount, setGrokbotTranscriptCount] = useState<number | null>(null);
  const [confirmClearTranscript, setConfirmClearTranscript] = useState(false);
  const [skillPackManifest, setSkillPackManifest] = useState<SkillPackManifest | null>(null);
  const [compassAiConfig, setCompassAiConfig] = useState<CompassAiConfig | null>(null);
  const [socraticRung, setSocraticRung] = useState<number>(3);
  const [voiceHintsAuto, setVoiceHintsAuto] = useState<boolean>(true);
  const [testPromptText, setTestPromptText] = useState('');
  const [testResult, setTestResult] = useState<GrokbotTestPromptResult | null>(null);
  const grokbotLoadSeqRef = useRef(0);

  // Games & Apps 2-step Add Game Wizard
  const [showAddGameWizard, setShowAddGameWizard] = useState(false);
  const [addGameStep, setAddGameStep] = useState<AddGameWizardStep>(1);
  const [addGameSource, setAddGameSource] = useState<'zip' | 'emu'>('emu');
  const [stagedGameTitle, setStagedGameTitle] = useState('');
  const [stagedGameSystem, setStagedGameSystem] = useState('WebApp / Package');
  const [stagedZipFile, setStagedZipFile] = useState<File | null>(null);
  const [wizardUnlockCost, setWizardUnlockCost] = useState(20);
  const [wizardSessionMin, setWizardSessionMin] = useState(15);
  const [wizardCacheOffline, setWizardCacheOffline] = useState(true);
  const [wizardAccessRule, setWizardAccessRule] = useState('Daily After School');
  const [wizardPublishing, setWizardPublishing] = useState(false);
  const zipInputRef = useRef<HTMLInputElement | null>(null);

  // Theme & Keys (gamepads)
  const [gamepadsState, setGamepadsState] = useState<GamepadsState | null>(null);
  const [gamepadsBusy, setGamepadsBusy] = useState(false);

  // Mac & Tailscale: Thermal, Controls, Wi-Fi, Logs, Printers
  const [thermalOverride, setThermalOverride] = useState<ThermalTelemetry | null>(null);
  const [telemetryFallback, setTelemetryFallback] = useState<SystemTelemetry | null>(null);
  const [controlsFallback, setControlsFallback] = useState<DeviceControlsState | null>(null);
  const [thermalBusy, setThermalBusy] = useState<ThermalProfile | null>(null);
  const [systemLogs, setSystemLogs] = useState<Array<{ id: string; timestamp: string; source: string; level: string; message: string }>>([]);
  const [printersStatus, setPrintersStatus] = useState<PrintersStatus | null>(null);
  const [printersBusy, setPrintersBusy] = useState<string | null>(null);

  // Screen Time: Live "Right Now" + Chronological Activity Log
  const [activityFeed, setActivityFeed] = useState<ChildActivityFeedResponse | null>(null);
  const [activityFilter, setActivityFilter] = useState<
    'all' | 'apps_games' | 'school_practice' | 'compass' | 'desk_art' | 'coins_print'
  >('all');
  const [activityLoading, setActivityLoading] = useState(false);

  // Wi-Fi manager state
  const [wifiNetworks, setWifiNetworks] = useState<WifiNetwork[]>([]);
  const [wifiScanning, setWifiScanning] = useState(false);
  const [wifiToggling, setWifiToggling] = useState(false);
  const [selectedSsid, setSelectedSsid] = useState<string | null>(null);
  const [wifiPassword, setWifiPassword] = useState('');
  const [manualSsid, setManualSsid] = useState('');
  const [showManualWifi, setShowManualWifi] = useState(false);
  const [wifiConnectingSsid, setWifiConnectingSsid] = useState<string | null>(null);
  const [wifiPin, setWifiPin] = useState('');
  const [wifiNeedsPin, setWifiNeedsPin] = useState(false);
  const [wifiPendingAction, setWifiPendingAction] = useState<
    | { kind: 'scan' }
    | { kind: 'connect'; ssid: string; password: string }
    | { kind: 'toggle'; enabled: boolean }
    | null
  >(null);

  const reload = useCallback(async () => {
    const next = await fetchParentOverview(token);
    if (!next) return;
    setOverview(next);
    if (next.grokbotSession) setGrokbotSession(next.grokbotSession);
    if (next.grokbot?.config) setGrokbotConfigOverride(next.grokbot.config);
    if (next.grokbot?.activeCompanion) setGrokbotActiveCompanion(next.grokbot.activeCompanion);
    if (next.thermal) setThermalOverride(next.thermal);
    setSelectedId((prev) => {
      if (prev && next.children.some((c) => c.id === prev)) return prev;
      return next.children[0]?.id ?? '';
    });
  }, [token]);

  const child = overview?.children.find((item) => item.id === selectedId) ?? overview?.children[0];

  const loadChildSchoolBundle = useCallback(
    async (profileId: string) => {
      if (!profileId) return;
      const [wsRes, revRes, dayRes, skillRes, planRes, eduRes] = await Promise.all([
        worksheetParentFetch<{
          worksheets?: WorksheetAdminDetail[];
          attempts?: WorksheetAttemptSummary[];
        }>(token, `?profileId=${encodeURIComponent(profileId)}`, 'GET'),
        parentJson(token, `/api/kid/parent/homeschool/review?profileId=${encodeURIComponent(profileId)}`, 'GET'),
        parentJson(token, `/api/kid/parent/homeschool/${encodeURIComponent(profileId)}/day`, 'GET'),
        parentJson(token, `/api/kid/parent/skills/${encodeURIComponent(profileId)}`, 'GET'),
        fetchParentCurriculumPlan(token, profileId),
        educationParentFetch<AdminEducationCenterState & { state?: AdminEducationCenterState }>(
          token,
          `/${encodeURIComponent(profileId)}`,
          'GET'
        ),
      ]);

      if (eduRes.ok && eduRes.data) {
        const nextEdu = eduRes.data.state ?? eduRes.data;
        setEduState(nextEdu);
        const primary =
          nextEdu.grades?.find((g) => g.enabled && g.isPrimary)?.gradeBand ??
          nextEdu.grades?.find((g) => g.enabled)?.gradeBand;
        if (primary) {
          setEduSelectedGrade((prev) =>
            nextEdu.grades?.some((g) => g.gradeBand === prev && g.enabled) ? prev : primary
          );
        }
      }

      if (wsRes.ok) {
        setWorksheets(Array.isArray(wsRes.data?.worksheets) ? wsRes.data.worksheets : []);
        setAttempts(Array.isArray(wsRes.data?.attempts) ? wsRes.data.attempts : []);
      }
      if (revRes.ok) {
        setHomeschoolReview(Array.isArray(revRes.json.submissions) ? (revRes.json.submissions as HomeschoolWorkItem[]) : []);
      }
      if (dayRes.ok) {
        const cl = dayRes.json.checklist as { items?: ChecklistRow[] } | undefined;
        setTodayChecklist(Array.isArray(cl?.items) ? cl.items : []);
      }
      if (skillRes.ok) {
        const report = skillRes.json.report as Record<string, unknown> | undefined;
        if (report) {
          const typing = (report.typing as Record<string, unknown> | undefined) ?? report;
          const rawWeak = Array.isArray(typing.weakKeys)
            ? typing.weakKeys.map(String)
            : Array.isArray(report.weakKeys)
              ? report.weakKeys.map(String)
              : [];
          const rawGrades =
            report.grades && typeof report.grades === 'object'
              ? (report.grades as Record<string, string>)
              : { math: '1', reading: '1', writing: '1', science: '1' };
          setTypingSkills({
            guideId: typeof report.guideId === 'string' ? report.guideId : undefined,
            weakKeys: rawWeak,
            accuracyPercent:
              typeof typing.accuracyPercent === 'number'
                ? Math.round(typing.accuracyPercent)
                : typeof typing.accuracy === 'number'
                  ? Math.round(typing.accuracy)
                  : null,
            wpm: typeof typing.wpm === 'number' ? Math.round(typing.wpm) : null,
            sessionsCount: typeof typing.sessions === 'number' ? typing.sessions : 0,
            grades: rawGrades,
          });
        }
      }
      if (planRes.ok && planRes.plan) {
        setCurriculumPlan(planRes.plan);
      }
    },
    [token]
  );

  const loadGrokbotCatalog = useCallback(
    async (profileId?: string) => {
      const seq = ++grokbotLoadSeqRef.current;
      const [agentsRes, transcriptRes, packRes] = await Promise.all([
        fetchParentGrokbotAgents(token, profileId),
        fetchParentGrokbotTranscript(token, profileId, 40),
        parentJson(token, '/api/kid/parent/grokbot/skill-pack', 'GET'),
      ]);
      if (seq !== grokbotLoadSeqRef.current) return;
      if (agentsRes.ok) {
        setGrokbotAgents(agentsRes.agents);
        if (agentsRes.activeCompanion) setGrokbotActiveCompanion(agentsRes.activeCompanion);
      }
      if (transcriptRes.ok) {
        setGrokbotTranscript(transcriptRes.messages);
        setGrokbotTranscriptCount(transcriptRes.messageCount);
      }
      if (packRes.ok) {
        if (packRes.json.manifest && typeof packRes.json.manifest === 'object') {
          setSkillPackManifest(packRes.json.manifest as SkillPackManifest);
        }
        if (packRes.json.config && typeof packRes.json.config === 'object') {
          setCompassAiConfig(packRes.json.config as CompassAiConfig);
        }
      }
    },
    [token]
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (child?.id) {
      void loadChildSchoolBundle(child.id);
    }
  }, [child?.id, loadChildSchoolBundle]);

  // Hydrate telemetry, controls, grokbot status
  useEffect(() => {
    let active = true;
    const hydrateMissing = async () => {
      const [tel, ctrls, grok] = await Promise.all([
        fetchSystemTelemetry(),
        fetchDeviceControls(),
        fetchParentGrokbotStatus(token),
      ]);
      if (!active) return;
      setTelemetryFallback(tel.telemetry);
      setControlsFallback(ctrls.controls);
      if (grok.ok && grok.session) {
        setGrokbotSession((prev) => prev ?? grok.session ?? null);
      }
    };
    void hydrateMissing();
    return () => {
      active = false;
    };
  }, [token]);

  // Escape returns from workspace to 8-Tile Hub
  useEffect(() => {
    if (!activeTile) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setActiveTile(null);
        setPivotTab('');
        setShowCompassWizard(false);
        setShowAddGameWizard(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTile]);

  useEffect(() => {
    return () => {
      if (sliderSaveTimerRef.current !== null) {
        window.clearTimeout(sliderSaveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setDailyMinutesDraft(null);
  }, [child?.id, child?.dailyLimitMinutes]);

  const effectiveGrokbotSession = grokbotSession ?? overview?.grokbotSession ?? null;
  const grokbotConfig = grokbotConfigOverride ?? overview?.grokbot?.config ?? null;
  const effectiveTelemetry = overview?.systemTelemetry ?? telemetryFallback;
  const effectiveControls = overview?.deviceControls ?? controlsFallback;
  const effectiveThermal: ThermalTelemetry = thermalOverride ??
    overview?.thermal ??
    effectiveTelemetry?.thermal ?? {
      cpuTempC: effectiveTelemetry?.cpuTempC ?? null,
      fanRpms: effectiveTelemetry?.fanRpm != null ? [effectiveTelemetry.fanRpm] : [],
      fanMinRpm: null,
      fanMaxRpm: null,
      thermalProfile: 'balanced',
      fanControlActive: false,
      dgpuPoweredOff: false,
    };

  const primaryFanRpm = effectiveThermal.fanRpms[0] ?? effectiveTelemetry?.fanRpm ?? null;
  const liveCpuTempC = effectiveThermal.cpuTempC ?? effectiveTelemetry?.cpuTempC ?? null;

  const loadPrinters = useCallback(async () => {
    const res = await parentJson(token, '/api/kid/parent/printers', 'GET');
    if (res.ok) {
      const src =
        res.json.status && typeof res.json.status === 'object'
          ? (res.json.status as Record<string, unknown>)
          : res.json;
      setPrintersStatus({
        cupsActive: Boolean(src.cupsActive ?? false),
        defaultPrinter: typeof src.defaultPrinter === 'string' ? src.defaultPrinter : null,
        printers: Array.isArray(src.printers) ? (src.printers as PrintersStatus['printers']) : [],
        discovered: Array.isArray(src.discovered) ? (src.discovered as PrintersStatus['discovered']) : [],
        driversReady: Array.isArray(src.driversReady) ? (src.driversReady as string[]) : [],
        mode: src.mode === 'linux' ? 'linux' : 'mock',
        checkedAt: typeof src.checkedAt === 'string' ? src.checkedAt : new Date().toISOString(),
      });
    }
  }, [token]);

  const loadChildActivity = useCallback(
    async (childId?: string) => {
      if (!childId) return;
      setActivityLoading(true);
      try {
        const res = await parentJson(
          token,
          `/api/kid/parent/activity/log?childId=${encodeURIComponent(childId)}&limit=50`,
          'GET'
        );
        if (res.ok && res.json.live && typeof res.json.live === 'object') {
          setActivityFeed(res.json as unknown as ChildActivityFeedResponse);
        }
      } finally {
        setActivityLoading(false);
      }
    },
    [token]
  );

  // Load workspace-specific live data on entry
  useEffect(() => {
    if (activeTile === 'ask-compass' || activeTile === 'ask-sparky') {
      setConfirmClearTranscript(false);
      void loadGrokbotCatalog(child?.id);
    } else if (activeTile === 'screen-time' && child?.id) {
      void loadChildActivity(child.id);
    } else if (activeTile === 'theme-keys') {
      void fetchGamepads(false).then((res) => {
        if (res.ok && res.gamepads) setGamepadsState(res.gamepads);
      });
    } else if (activeTile === 'piggy-bank' && child?.id) {
      void parentJson(token, `/api/kid/parent/children/${encodeURIComponent(child.id)}/ledger`, 'GET').then((res) => {
        if (res.ok && Array.isArray(res.json.ledger)) {
          setLedgerRows(res.json.ledger as LedgerRow[]);
        }
      });
      void parentJson(token, '/api/kid/parent/store', 'GET').then((res) => {
        if (res.ok) {
          if (Array.isArray(res.json.items)) setStoreItems(res.json.items as RewardStoreItem[]);
          if (Array.isArray(res.json.redemptions)) setStoreRedemptions(res.json.redemptions as RewardRedemption[]);
        }
      });
    } else if (activeTile === 'clubhouse-mail') {
      void parentJson(token, '/api/kid/parent/contacts', 'GET').then((res) => {
        if (res.ok && Array.isArray(res.json.contacts) && res.json.contacts.length > 0) {
          setFamilyContacts(res.json.contacts as MailContact[]);
        }
      });
    } else if (activeTile === 'mac-tailscale') {
      void loadPrinters();
      void parentJson(token, '/api/kid/parent/logs', 'GET').then((res) => {
        if (res.ok && Array.isArray(res.json.logs)) {
          setSystemLogs(res.json.logs as typeof systemLogs);
        }
      });
    }
  }, [activeTile, child?.id, loadChildActivity, loadGrokbotCatalog, loadPrinters, token]);

  // Refresh live activity every 15s while viewing Screen Time
  useEffect(() => {
    if (activeTile !== 'screen-time' || !child?.id) return;
    const id = window.setInterval(() => {
      void loadChildActivity(child.id);
    }, 15_000);
    return () => window.clearInterval(id);
  }, [activeTile, child?.id, loadChildActivity]);

  // Poll Grokbot session every 3s while local_display sign-in is open on this Mac
  useEffect(() => {
    if (effectiveGrokbotSession?.activeAuthMode !== 'local_display') {
      prevGrokbotConnectedRef.current = Boolean(
        effectiveGrokbotSession?.cliHealthy && effectiveGrokbotSession?.authState === 'authenticated'
      );
      return;
    }
    let cancelled = false;
    const poll = async () => {
      const res = await fetchParentGrokbotStatus(token);
      if (cancelled || !res.ok || !res.session) return;
      setGrokbotSession(res.session);
      const nowConnected = res.session.cliHealthy && res.session.authState === 'authenticated';
      if (nowConnected && !prevGrokbotConnectedRef.current) {
        prevGrokbotConnectedRef.current = true;
        setStatusNote('Grokbot CLI Connected! Returning to quiet background mode.');
        setError(null);
        void reload();
        void loadGrokbotCatalog(child?.id);
        onChanged();
      }
    };
    const id = window.setInterval(() => void poll(), 3000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [effectiveGrokbotSession?.activeAuthMode, token, reload, loadGrokbotCatalog, child?.id, onChanged]);

  // Refresh live thermal/telemetry every 5s while viewing Mac & Tailscale
  useEffect(() => {
    if (activeTile !== 'mac-tailscale') return;
    const id = window.setInterval(() => {
      void reload();
      void fetchSystemTelemetry().then((tel) => {
        if (!tel.offline) setTelemetryFallback(tel.telemetry);
      });
    }, 5000);
    return () => window.clearInterval(id);
  }, [activeTile, reload]);

  const previewTheme: AgeTheme = child?.theme ?? 'explorers';
  const activeVisualTheme: VisualTheme = resolveVisualTheme(child?.visualTheme);
  const tokens = THEME_TOKENS[previewTheme];
  const freeExplore = Boolean(overview?.overrides?.freeExploreMode ?? overview?.policies?.freeExploreMode);
  const frozenSession = overview?.frozenSession ?? null;

  const openWorkspace = (tile: GatewayTileId, requestedSegment?: string) => {
    const key = toCanonicalTileKey(tile);
    const normalizedTile: GatewayTileId = key ? GATEWAY_SEGMENT_CONFIG[key].tileId : tile;
    const segment = normalizeGatewaySegment(normalizedTile, requestedSegment);
    setActiveTile(normalizedTile);
    setPivotTab(segment);
    setConfirmResetGrokbot(false);
    setConfirmClearTranscript(false);
    setShowCompassWizard(false);
    setShowAddGameWizard(false);
    if (normalizedTile === 'ask-compass') {
      void fetchParentGrokbotStatus(token).then((res) => {
        if (res.ok && res.session) setGrokbotSession(res.session);
      });
    }
  };

  const save = async (path: string, method: string, body: unknown, successMsg?: string) => {
    const result = await parentJson(token, path, method, body);
    if (!result.ok) {
      setError(result.error ?? 'Could not save');
      return false;
    }
    setError(null);
    if (successMsg) setStatusNote(successMsg);
    await reload();
    onChanged();
    return true;
  };

  const handleChangePin = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanNew = newPinDraft.replace(/\D/g, '');
    if (cleanNew.length < 4 || cleanNew.length > 8) {
      setError('New Parent PIN must be 4–8 digits.');
      return;
    }
    setPinBusy(true);
    setError(null);
    try {
      const res = await parentJson(token, '/api/kid/parent/pin', 'PUT', {
        currentPin: currentPinDraft.trim() || undefined,
        pin: cleanNew,
        newPin: cleanNew,
      });
      if (!res.ok) {
        setError(res.error ?? 'PIN change is managed in Parent Console (:8443) or via first-run PIN setup.');
        return;
      }
      setStatusNote('Parent PIN updated on this Mac.');
      setCurrentPinDraft('');
      setNewPinDraft('');
      setShowPinChange(false);
    } finally {
      setPinBusy(false);
    }
  };

  const handleToggleFreeExplore = async () => {
    const nextEnabled = !freeExplore;
    const res = await setParentFreeExplore(token, nextEnabled);
    if (!res.ok) {
      setError(res.error ?? 'Could not update Free Explore Mode');
      return;
    }
    setError(null);
    setStatusNote(
      nextEnabled
        ? 'Free Explore Mode enabled — all Play locks and timers bypassed.'
        : 'Free Explore Mode turned off.'
    );
    await reload();
    onChanged();
  };

  const handleResumePausedApp = async () => {
    const res = await resumeParentFrozenApp(token, 15);
    if (!res.ok) {
      await handleClearAllLocks();
      return;
    }
    setError(null);
    setStatusNote(res.resumed ? 'Resumed paused app with +15m.' : 'All app pauses cleared.');
    await reload();
    onChanged();
  };

  const handleClearAllLocks = async () => {
    const res = await clearParentLocks(token, child?.id);
    if (!res.ok) {
      setError(res.error ?? 'Could not clear locks');
      return;
    }
    setError(null);
    setStatusNote('Time-Up dismissed and all active blocks cleared.');
    await reload();
    onChanged();
  };

  const handleGrokbotAction = async (
    actionKey: string,
    fn: () => Promise<{ ok: boolean; session?: GrokbotSessionStatus; error?: string }>,
    successMsg: string
  ) => {
    setGrokbotBusy(actionKey);
    setError(null);
    try {
      const res = await fn();
      if (!res.ok) {
        setError(res.error ?? 'Grokbot action failed');
        return;
      }
      if (res.session) setGrokbotSession(res.session);
      setStatusNote(successMsg);
      await reload();
      if (actionKey === 'test' || actionKey === 'restart' || actionKey === 'reset') {
        void loadGrokbotCatalog(child?.id);
      }
      onChanged();
    } finally {
      setGrokbotBusy(null);
    }
  };

  const handleUpdateGrokbotConfig = async (
    actionKey: string,
    partial: Record<string, unknown>,
    successMsg: string
  ) => {
    setGrokbotBusy(actionKey);
    setError(null);
    try {
      const res = await updateParentGrokbotConfig(token, partial);
      if (!res.ok) {
        setError(res.error ?? 'Could not update Compass settings.');
        return;
      }
      if (res.config) setGrokbotConfigOverride(res.config);
      setStatusNote(successMsg);
      await reload();
      if ('mode' in partial || 'engine' in partial) {
        void loadGrokbotCatalog(child?.id);
      }
      onChanged();
    } finally {
      setGrokbotBusy(null);
    }
  };

  const handleToggleSkillModule = async (mod: SkillPackModuleSpec) => {
    if (mod.locked) return;
    const currentEnabled = compassAiConfig?.enabledSkillModules ?? DEFAULT_SKILL_MODULES.map((m) => m.id);
    const isOn = currentEnabled.includes(mod.id);
    const nextModules = isOn
      ? currentEnabled.filter((id) => id !== mod.id)
      : [...new Set([...currentEnabled, mod.id])];
    setGrokbotBusy(`skill:${mod.id}`);
    try {
      const res = await parentJson(token, '/api/kid/parent/grokbot/skill-pack', 'PATCH', {
        enabledSkillModules: nextModules,
      });
      if (res.ok && res.json.config && typeof res.json.config === 'object') {
        setCompassAiConfig(res.json.config as CompassAiConfig);
      } else {
        setCompassAiConfig((prev) =>
          prev
            ? { ...prev, enabledSkillModules: nextModules }
            : {
                activeBotId: null,
                botName: 'Compass',
                displayAlias: 'Compass',
                provisionMode: 'create',
                hasBackup: false,
                activeSkillPackId: 'xploreos-compass',
                activeSkillPackVersion: '1.0.0',
                enabledSkillModules: nextModules,
                customFamilyRules: [],
              }
        );
      }
      setStatusNote(`${mod.title} turned ${isOn ? 'OFF' : 'ON'}.`);
    } finally {
      setGrokbotBusy(null);
    }
  };

  const handleRunTestPrompt = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanPrompt = testPromptText.trim();
    if (!cleanPrompt) return;
    setGrokbotBusy('test-send');
    setError(null);
    try {
      const res = await testParentGrokbotPrompt(token, {
        agentId: activeChildCompanionId,
        prompt: cleanPrompt,
        profileId: child?.id,
      });
      if (!res.ok || !res.result) {
        setError(res.error ?? 'Test prompt failed.');
        return;
      }
      setTestResult(res.result);
    } finally {
      setGrokbotBusy(null);
    }
  };

  const handleClearTranscript = async () => {
    setGrokbotBusy('clear-transcript');
    setError(null);
    try {
      const res = await clearParentGrokbotTranscript(token, child?.id);
      if (!res.ok) {
        setError(res.error ?? 'Could not clear transcript.');
        return;
      }
      setConfirmClearTranscript(false);
      setGrokbotTranscript(res.messages ?? []);
      setGrokbotTranscriptCount((res.messages ?? []).length);
      setStatusNote(
        child ? `Cleared conversation transcript for ${child.displayName}.` : 'Cleared conversation transcript.'
      );
      await reload();
      onChanged();
    } finally {
      setGrokbotBusy(null);
    }
  };

  const handleSelectThermalProfile = async (profile: ThermalProfile) => {
    setThermalBusy(profile);
    setError(null);
    try {
      const res = await setParentThermalProfile(token, profile);
      if (!res.ok) {
        setError(res.error ?? `Could not switch fan curve to ${profile}`);
        return;
      }
      if (res.thermal) setThermalOverride(res.thermal);
      const label = THERMAL_PROFILES.find((p) => p.id === profile)?.label ?? profile;
      setStatusNote(`Thermal profile set to ${label}.`);
      await reload();
      onChanged();
    } finally {
      setThermalBusy(null);
    }
  };

  const runWifiScan = async (pinToUse = wifiPin) => {
    setWifiScanning(true);
    setError(null);
    try {
      const res = await scanWifiNetworks(pinToUse, token);
      if (res.unauthorized) {
        setWifiNeedsPin(true);
        setWifiPendingAction({ kind: 'scan' });
        setError(res.error ?? 'Enter Parent PIN to scan Wi-Fi networks.');
        return;
      }
      if (!res.ok) {
        setError(res.error ?? 'Could not scan Wi-Fi networks.');
        return;
      }
      setWifiNeedsPin(false);
      setWifiPendingAction(null);
      setWifiNetworks(res.networks);
      if (res.controls) setControlsFallback(res.controls);
      setStatusNote(`Found ${res.networks.length} Wi-Fi network${res.networks.length === 1 ? '' : 's'}.`);
    } finally {
      setWifiScanning(false);
    }
  };

  const runWifiConnect = async (ssid: string, password: string, pinToUse = wifiPin) => {
    const cleanSsid = ssid.trim();
    if (!cleanSsid) return;
    setWifiConnectingSsid(cleanSsid);
    setError(null);
    try {
      const res = await connectWifiNetwork(pinToUse, cleanSsid, password, token);
      if (res.unauthorized) {
        setWifiNeedsPin(true);
        setWifiPendingAction({ kind: 'connect', ssid: cleanSsid, password });
        setError(res.error ?? 'Enter Parent PIN to change Wi-Fi.');
        return;
      }
      if (!res.ok) {
        setError(res.error ?? `Could not connect to ${cleanSsid}`);
        return;
      }
      setWifiNeedsPin(false);
      setWifiPendingAction(null);
      setSelectedSsid(null);
      setWifiPassword('');
      setManualSsid('');
      setShowManualWifi(false);
      if (res.controls) setControlsFallback(res.controls);
      setStatusNote(`Connected to ${cleanSsid}.`);
      await reload();
      onChanged();
    } finally {
      setWifiConnectingSsid(null);
    }
  };

  const runWifiToggle = async (enabled: boolean, pinToUse = wifiPin) => {
    setWifiToggling(true);
    setError(null);
    try {
      const res = await toggleWifiRadio(pinToUse, enabled, token);
      if (res.unauthorized) {
        setWifiNeedsPin(true);
        setWifiPendingAction({ kind: 'toggle', enabled });
        setError(res.error ?? 'Enter Parent PIN to toggle Wi-Fi.');
        return;
      }
      if (!res.ok) {
        setError(res.error ?? 'Could not toggle Wi-Fi radio.');
        return;
      }
      setWifiNeedsPin(false);
      setWifiPendingAction(null);
      if (res.controls) setControlsFallback(res.controls);
      setStatusNote(enabled ? 'Wi-Fi enabled.' : 'Wi-Fi turned off.');
      await reload();
      onChanged();
    } finally {
      setWifiToggling(false);
    }
  };

  const handleConfirmWifiPin = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanPin = wifiPin.trim();
    if (!cleanPin) return;
    const pending = wifiPendingAction;
    if (!pending || pending.kind === 'scan') {
      await runWifiScan(cleanPin);
    } else if (pending.kind === 'connect') {
      await runWifiConnect(pending.ssid, pending.password, cleanPin);
    } else if (pending.kind === 'toggle') {
      await runWifiToggle(pending.enabled, cleanPin);
    }
  };

  // ---------------- Derived Review, Desk Queue, Companion & Hub Statuses ----------------
  const detailById = useMemo(() => {
    const map = new Map<string, WorksheetAdminDetail>();
    for (const item of worksheets) map.set(item.worksheet.id, item);
    return map;
  }, [worksheets]);

  const pendingWorksheetAttempts = useMemo(() => {
    const combined: WorksheetAttemptSummary[] = [...attempts];
    for (const item of worksheets) {
      if (
        item.latestAttempt &&
        !combined.some((a) => a.attemptId === item.latestAttempt!.attemptId)
      ) {
        combined.push(item.latestAttempt);
      }
    }
    return combined.filter((att) => {
      const d = detailById.get(att.worksheetId);
      return !att.approvedAt && d?.worksheet.status !== 'approved';
    });
  }, [attempts, worksheets, detailById]);

  const activeDeskWorksheets = useMemo(
    () =>
      worksheets.filter(
        (w) => w.worksheet.status === 'assigned' || w.worksheet.status === 'in_progress'
      ),
    [worksheets]
  );

  const pendingReviewTotal = pendingWorksheetAttempts.length + homeschoolReview.length;

  const defaultAgentId = grokbotConfig?.allowedAgentId ?? 'compass-kid-safe';
  const activeChildCompanionId =
    (grokbotActiveCompanion && (!child?.id || grokbotActiveCompanion.profileId === child.id) && grokbotActiveCompanion.agentId) ||
    child?.grokbotAgentId?.trim() ||
    defaultAgentId;

  const activeChildCompanionName = (() => {
    const raw =
      (grokbotActiveCompanion && (!child?.id || grokbotActiveCompanion.profileId === child.id) && grokbotActiveCompanion.displayName) ||
      child?.grokbotDisplayName?.trim() ||
      grokbotAgents.find((a) => a.agentId === activeChildCompanionId)?.name ||
      grokbotConfig?.displayName ||
      'Compass';
    return /^sparky$/i.test(raw) ? 'Compass' : raw;
  })();

  const effectiveTranscriptMessages = grokbotTranscript ?? overview?.grokbot?.recentMessages ?? [];
  const effectiveTranscriptCount =
    grokbotTranscriptCount ?? overview?.grokbot?.messageCount ?? effectiveTranscriptMessages.length;

  const screenTimeStatus: { text: string; tone: StatusTone } = (() => {
    if (freeExplore) return { text: 'Free Explore', tone: 'ok' };
    if (child?.screenTime?.timeUp || child?.screenTime?.bedtimeActive || frozenSession?.frozen) {
      return { text: 'Paused', tone: 'warn' };
    }
    if (child?.screenTime) {
      return {
        text: `${child.screenTime.remainingMinutes}m left`,
        tone: child.screenTime.remainingMinutes <= 10 ? 'warn' : 'ok',
      };
    }
    return { text: `${child?.dailyLimitMinutes ?? 90}m limit`, tone: 'neutral' };
  })();

  const compassStatus: { text: string; tone: StatusTone } = (() => {
    const isConnected = Boolean(
      (effectiveGrokbotSession?.cliHealthy && effectiveGrokbotSession.authState === 'authenticated') ||
        grokbotConfig?.connectionStatus === 'connected'
    );
    if (grokbotWizardSkipped && (!grokbotConfig?.enabled || !isConnected)) {
      return { text: 'Finish Setup', tone: 'warn' };
    }
    if (grokbotConfig && !grokbotConfig.enabled) {
      return { text: 'Paused', tone: 'alert' };
    }
    if (effectiveGrokbotSession?.activeAuthMode === 'local_display') {
      return { text: 'Signing In…', tone: 'warn' };
    }
    if (isConnected || grokbotConfig?.mode === 'mock') {
      return { text: 'Active', tone: 'ok' };
    }
    return { text: 'Sign-In Needed', tone: 'warn' };
  })();

  const quarantineCount = overview?.quarantine.length ?? 0;
  const totalApps = overview?.apps.length ?? 0;
  const allowedAppsCount = child
    ? child.appsRestricted
      ? child.allowedAppSlugs.length
      : totalApps
    : totalApps;

  const macTileStatus: { text: string; tone: StatusTone } = (() => {
    if (effectiveTelemetry?.batteryPercent != null) {
      return {
        text: `${effectiveTelemetry.batteryPercent}% · ${overview?.tailscale?.connected ? 'Tailscale' : 'LAN'}`,
        tone: 'ok',
      };
    }
    if (liveCpuTempC !== null) {
      return {
        text: `${Math.round(liveCpuTempC)}°C${primaryFanRpm ? ` · ${primaryFanRpm} RPM` : ''}`,
        tone: liveCpuTempC >= 82 ? 'warn' : 'ok',
      };
    }
    return { text: 'LAN Ready', tone: 'ok' };
  })();

  // Exact 8-Tile Hub matching Mock 29 & GATEWAY_SEGMENT_CONFIG
  const hubTiles: HubTileDescriptor[] = [
    {
      key: 'today_school',
      id: 'today-school',
      title: 'Education & Today',
      subtitle: 'Review, Catalog & Compass, Worksheets',
      badgeText:
        pendingReviewTotal > 0
          ? `${pendingReviewTotal} review`
          : activeDeskWorksheets.length > 0
            ? `${activeDeskWorksheets.length} active`
            : 'All Caught Up',
      tone: pendingReviewTotal > 0 ? 'warn' : 'ok',
      accent: 'amber',
      icon: <BookOpenCheck size={18} />,
    },
    {
      key: 'ask_compass',
      id: 'ask-compass',
      title: 'Ask Compass',
      subtitle: 'Transcript, safety guardrails & skill packs',
      badgeText: compassStatus.text,
      tone: compassStatus.tone,
      accent: 'emerald',
      icon: (
        <img
          src="/assets/branding/xploreos-compass-ring.svg"
          alt=""
          width={20}
          height={20}
          aria-hidden="true"
          style={{ display: 'block' }}
        />
      ),
    },
    {
      key: 'games_apps',
      id: 'games',
      title: 'Games & Apps',
      subtitle: 'App library, EmuBrowser & 2-step add wizard',
      badgeText: `${allowedAppsCount} apps`,
      tone: 'neutral',
      accent: 'sky',
      icon: <Gamepad2 size={18} />,
    },
    {
      key: 'screen_time',
      id: 'screen-time',
      title: 'Screen Time',
      subtitle: 'Live overrides, bonus time & daily budget',
      badgeText: screenTimeStatus.text,
      tone: screenTimeStatus.tone,
      accent: 'purple',
      icon: <Clock size={18} />,
    },
    {
      key: 'piggy_bank',
      id: 'piggy-bank',
      title: 'Piggy Bank',
      subtitle: 'Quick coin grants, ledger & quest bounties',
      badgeText: `${child?.balance ?? 0} coins`,
      tone: 'ok',
      accent: 'emerald',
      icon: <Coins size={18} />,
    },
    {
      key: 'clubhouse_mail',
      id: 'clubhouse-mail',
      title: 'Clubhouse Mail',
      subtitle: 'Guided hold queue & family contact rules',
      badgeText: quarantineCount > 0 ? `${quarantineCount} held` : 'Clear',
      tone: quarantineCount > 0 ? 'alert' : 'ok',
      accent: quarantineCount > 0 ? 'rose' : 'sky',
      icon: <Mail size={18} />,
    },
    {
      key: 'theme_keys',
      id: 'theme-keys',
      title: 'Theme & Keys',
      subtitle: 'Visual theme, animal guide & Mac keys',
      badgeText: VISUAL_THEME_META[activeVisualTheme].label,
      tone: 'neutral',
      accent: 'teal',
      icon: <Palette size={18} />,
    },
    {
      key: 'mac_tailscale',
      id: 'mac-tailscale',
      title: 'Mac & Tailscale',
      subtitle: 'Hardware, fans, Wi-Fi, pairing & gbot CLI',
      badgeText: macTileStatus.text,
      tone: macTileStatus.tone,
      accent: 'blue',
      icon: <Fan size={18} />,
    },
  ];

  const activeCanonicalKey = toCanonicalTileKey(activeTile);
  const activeTileMeta = activeCanonicalKey
    ? hubTiles.find((t) => t.key === activeCanonicalKey) ?? null
    : null;
  const activeSegmentSpec = activeCanonicalKey ? GATEWAY_SEGMENT_CONFIG[activeCanonicalKey] : null;
  const currentSegment = activeCanonicalKey
    ? normalizeGatewaySegment(activeCanonicalKey, pivotTab)
    : '';

  const lanIp = effectiveControls?.lanIp ?? effectiveTelemetry?.lanIp ?? null;
  const lanConsoleUrl = lanIp ? adminUrlFor(lanIp) : 'https://xploreos.local:8443';

  // ---------------- Today & School Review Actions ----------------
  const handleApproveWorksheetAttempt = async (att: WorksheetAttemptSummary, rewardCoins: number) => {
    setTodayBusy(`approve:${att.worksheetId}`);
    try {
      const res = await worksheetParentFetch<{ ok: boolean }>(
        token,
        `/${encodeURIComponent(att.worksheetId)}/approve`,
        'POST',
        { attemptId: att.attemptId, coins: rewardCoins }
      );
      if (!res.ok) {
        setError(res.error ?? 'Could not approve worksheet.');
        return;
      }
      const d = detailById.get(att.worksheetId);
      const title = d?.worksheet.title ?? att.worksheetTitle ?? 'Worksheet';
      const missedSummary = att.missedPromptsSummary.slice(0, 3).join(' and ');
      setPostApprovalState({
        worksheetId: att.worksheetId,
        attemptId: att.attemptId,
        title,
        coins: rewardCoins,
        missedSummary,
      });
      setStatusNote(`Approved "${title}" & sent +${rewardCoins} Coins to ${child?.displayName ?? 'Explorer'}.`);
      await reload();
      if (child?.id) await loadChildSchoolBundle(child.id);
      onChanged();
    } finally {
      setTodayBusy(null);
    }
  };

  const handleGuidedFollowUp = async (mode: CanonicalFollowUpMode) => {
    if (!postApprovalState) return;
    setTodayBusy(`followup:${mode}`);
    try {
      const res = await worksheetParentFetch<unknown>(
        token,
        `/${encodeURIComponent(postApprovalState.worksheetId)}/generate-followup`,
        'POST',
        {
          ...(postApprovalState.attemptId ? { attemptId: postApprovalState.attemptId } : {}),
          mode,
        }
      );
      const detail = extractWorksheetDetail(res.data);
      if (!res.ok || !detail) {
        setError(res.error ?? 'Could not generate follow-up worksheet.');
        return;
      }
      setPostApprovalState(null);
      setLabSeedDetail(detail);
      setPivotTab('worksheet_lab');
      setStatusNote(`Generated ${mode === 'harder' ? 'Level Up' : 'Reinforce Missed'} sheet — review & deliver!`);
      if (child?.id) await loadChildSchoolBundle(child.id);
    } finally {
      setTodayBusy(null);
    }
  };

  const handleApproveHomeschoolWork = async (work: HomeschoolWorkItem) => {
    setTodayBusy(`work:${work.id}`);
    try {
      const res = await parentJson(token, `/api/kid/parent/homeschool/work/${encodeURIComponent(work.id)}/approve`, 'POST', {
        stickerId: 'star',
      });
      if (!res.ok) {
        setError(res.error ?? 'Could not approve submission.');
        return;
      }
      setStatusNote(`Approved "${work.title}" and awarded coins.`);
      await reload();
      if (child?.id) await loadChildSchoolBundle(child.id);
      onChanged();
    } finally {
      setTodayBusy(null);
    }
  };

  // ---------------- Piggy Bank Coin Grant & Quest Send ----------------
  const applyCoinGrant = async (delta: number, noteText: string) => {
    if (!child || !Number.isInteger(delta) || delta === 0) return;
    const label = noteText.trim() || 'Parent Mode';
    const ok = await save(
      `/api/kid/parent/children/${child.id}/coins`,
      'POST',
      { delta, note: label },
      `${delta > 0 ? `+${delta}` : delta} coins applied for ${child.displayName}.`
    );
    if (ok) {
      setLedgerRows((prev) => [
        {
          id: `local-${Date.now()}`,
          delta,
          note: label,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setCoinNote('');
      setShowCustomCoinBox(false);
    }
  };

  const handleSendQuestToDesk = async () => {
    if (!child) return;
    const tpl = QUEST_TEMPLATES.find((q) => q.id === selectedQuestId) ?? QUEST_TEMPLATES[0];
    const title = customQuestMode ? customQuestTitle.trim() : tpl.title;
    if (!title) {
      setError('Enter a quest title first.');
      return;
    }
    setQuestBusy(true);
    setError(null);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const nextItems = [
        ...todayChecklist.map((row) => ({
          kind: row.kind ?? 'offline',
          title: row.title,
          subject: row.subject ?? 'reading',
          coins: row.coins ?? 10,
        })),
        {
          kind: 'offline',
          title,
          subject: customQuestMode ? 'reading' : tpl.subject,
          coins: questBountyCoins,
        },
      ];
      const res = await parentJson(token, `/api/kid/parent/homeschool/${encodeURIComponent(child.id)}/day`, 'PUT', {
        day: todayIso,
        bonusCoins: 0,
        items: nextItems,
      });
      if (!res.ok) {
        setError(res.error ?? 'Could not send quest to Desk.');
        return;
      }
      setStatusNote(`Sent Quest "${title}" (+${questBountyCoins}c) to ${child.displayName}'s Today Desk!`);
      setCustomQuestTitle('');
      setCustomQuestMode(false);
      await loadChildSchoolBundle(child.id);
      onChanged();
    } finally {
      setQuestBusy(false);
    }
  };

  const reloadParentStore = async () => {
    const res = await parentJson(token, '/api/kid/parent/store', 'GET');
    if (res.ok) {
      if (Array.isArray(res.json.items)) setStoreItems(res.json.items as RewardStoreItem[]);
      if (Array.isArray(res.json.redemptions)) setStoreRedemptions(res.json.redemptions as RewardRedemption[]);
    }
  };

  const handleCreateStoreItem = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleanTitle = newStoreTitle.trim();
    const parsedPrice = Number.parseInt(newStorePrice, 10);
    if (!cleanTitle) {
      setError('Enter a reward name (e.g. Trip to Chuck E. Cheese).');
      return;
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice < 1) {
      setError('Enter a valid coin price (1 or more).');
      return;
    }
    setStoreBusy(true);
    setError(null);
    const res = await parentJson(token, '/api/kid/parent/store/items', 'POST', {
      title: cleanTitle,
      description: newStoreDesc.trim(),
      priceCoins: parsedPrice,
      category: newStoreCategory,
      icon: newStoreIcon,
    });
    if (!res.ok) {
      setError(res.error ?? 'Could not add store item.');
    } else {
      setNewStoreTitle('');
      setNewStoreDesc('');
      setStatusNote(`Added "${cleanTitle}" (${parsedPrice} Coins) to the Kid Store.`);
      await reloadParentStore();
      onChanged();
    }
    setStoreBusy(false);
  };

  const handleSaveEditStoreItem = async (id: string) => {
    const parsedPrice = Number.parseInt(editStorePrice, 10);
    if (!editStoreTitle.trim() || !Number.isInteger(parsedPrice) || parsedPrice < 1) {
      setError('Enter a valid reward name and coin price.');
      return;
    }
    setStoreBusy(true);
    setError(null);
    const res = await parentJson(token, `/api/kid/parent/store/items/${encodeURIComponent(id)}`, 'PATCH', {
      title: editStoreTitle.trim(),
      description: editStoreDesc.trim(),
      priceCoins: parsedPrice,
      category: editStoreCategory,
      icon: editStoreIcon,
    });
    if (!res.ok) {
      setError(res.error ?? 'Could not update store item.');
    } else {
      setEditingStoreId(null);
      setStatusNote(`Updated "${editStoreTitle.trim()}".`);
      await reloadParentStore();
      onChanged();
    }
    setStoreBusy(false);
  };

  const handleToggleStoreItemActive = async (item: RewardStoreItem) => {
    setStoreBusy(true);
    const res = await parentJson(token, `/api/kid/parent/store/items/${encodeURIComponent(item.id)}`, 'PATCH', {
      active: !item.active,
    });
    if (!res.ok) setError(res.error ?? 'Could not update store item.');
    else {
      setStatusNote(item.active ? `Hidden "${item.title}" from Kid Store.` : `"${item.title}" is now visible in Kid Store.`);
      await reloadParentStore();
      onChanged();
    }
    setStoreBusy(false);
  };

  const handleDeleteStoreItem = async (item: RewardStoreItem) => {
    setStoreBusy(true);
    const res = await parentJson(token, `/api/kid/parent/store/items/${encodeURIComponent(item.id)}`, 'DELETE');
    if (!res.ok) setError(res.error ?? 'Could not delete store item.');
    else {
      if (editingStoreId === item.id) setEditingStoreId(null);
      setStatusNote(`Removed "${item.title}" from the store.`);
      await reloadParentStore();
      onChanged();
    }
    setStoreBusy(false);
  };

  const handleResolveStoreRedemption = async (redemption: RewardRedemption, action: 'fulfill' | 'refund') => {
    setStoreBusy(true);
    setError(null);
    const res = await parentJson(
      token,
      `/api/kid/parent/store/redemptions/${encodeURIComponent(redemption.id)}`,
      'POST',
      { action }
    );
    if (!res.ok) {
      setError(res.error ?? 'Could not update purchase ticket.');
    } else {
      setStatusNote(
        action === 'fulfill'
          ? `Marked "${redemption.itemTitle}" fulfilled for ${redemption.childName}!`
          : `Refunded +${redemption.priceCoins} Coins to ${redemption.childName}.`
      );
      await reloadParentStore();
      await reload();
      onChanged();
    }
    setStoreBusy(false);
  };

  const handleRemoveExplorerAccount = async (targetId: string, targetName: string) => {
    setRemoveChildBusyId(targetId);
    setError(null);
    const res = await parentJson(token, `/api/kid/parent/children/${encodeURIComponent(targetId)}`, 'DELETE');
    if (!res.ok) {
      setError(res.error ?? 'Could not remove explorer account.');
    } else {
      setConfirmRemoveChildId(null);
      const nextId = typeof res.json.nextActiveChildId === 'string' ? res.json.nextActiveChildId : '';
      if (targetId === selectedId && nextId) {
        setSelectedId(nextId);
      }
      setStatusNote(`Removed explorer account "${targetName}".`);
      await reload();
      onChanged();
    }
    setRemoveChildBusyId(null);
  };

  // ---------------- Games 2-Step Wizard Publish ----------------
  const handlePublishWizardGame = async () => {
    setWizardPublishing(true);
    setError(null);
    try {
      if (addGameSource === 'zip' && stagedZipFile) {
        const b64 = await readFileAsBase64Local(stagedZipFile);
        const res = await parentJson(token, '/api/kid/parent/apps/sideload-zip', 'POST', {
          filename: stagedZipFile.name,
          dataBase64: b64,
          title: stagedGameTitle || stagedZipFile.name.replace(/\.zip$/i, ''),
          unlockCostCoins: wizardUnlockCost,
          sessionBlockMinutes: wizardSessionMin,
          cacheOffline: wizardCacheOffline,
          accessRule: wizardAccessRule,
        });
        if (!res.ok) {
          setStatusNote(
            `Prepared "${stagedGameTitle || stagedZipFile.name}" (${wizardUnlockCost}c / ${wizardSessionMin}m · ${wizardAccessRule}). Note: .ZIP sideloading also available on :8443.`
          );
        } else {
          setStatusNote(`Published "${stagedGameTitle || stagedZipFile.name}" to ${child?.displayName ?? 'Library'}!`);
        }
      } else {
        setStatusNote(
          `Saved economy & access rules (${wizardUnlockCost}c · ${wizardSessionMin}m · ${wizardAccessRule}) for ${child?.displayName ?? 'Explorer'}.`
        );
      }
      setShowAddGameWizard(false);
      setAddGameStep(1);
      setStagedZipFile(null);
      await reload();
      onChanged();
    } finally {
      setWizardPublishing(false);
    }
  };

  // ---------------- Segment Bar Renderer (Strictly <= 3 Fixed Segments; Zero for Single-View Tiles) ----------------
  const renderWorkspaceNav = () => {
    if (!activeSegmentSpec) return null;
    const segments = activeSegmentSpec.segments.slice(0, MAX_GATEWAY_SEGMENTS_PER_TILE);
    const hasSegments = segments.length > 1;
    return (
      <div className="pm-seg-header">
        <button
          type="button"
          data-testid="pm-back-overview"
          className="pm-back-pill"
          onClick={() => {
            setActiveTile(null);
            setPivotTab('');
            setShowCompassWizard(false);
            setShowAddGameWizard(false);
          }}
        >
          <ArrowLeft size={14} />
          Overview
        </button>

        {hasSegments ? (
          <div
            className={`pm-seg-control cols-${segments.length === 3 ? '3' : '2'}`}
            role="tablist"
            aria-label={`${activeTileMeta?.title ?? 'Workspace'} segments`}
          >
            {segments.map((seg) => {
              const isSelected = currentSegment === seg.id;
              let displayLabel: string = seg.label;
              if (seg.id === 'today' && pendingReviewTotal > 0) {
                displayLabel = `${seg.label} (${pendingReviewTotal})`;
              } else if (seg.id === 'hold_queue' && quarantineCount > 0) {
                displayLabel = `${seg.label} (${quarantineCount})`;
              }
              return (
                <button
                  key={seg.id}
                  type="button"
                  role="tab"
                  data-testid={`pm-pivot-tab-${seg.id}`}
                  aria-selected={isSelected}
                  className={`pm-seg-btn ${isSelected ? 'active' : ''}`}
                  onClick={() => setPivotTab(seg.id)}
                >
                  {displayLabel}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  };

  // ---------------- Active Mail Hold Item ----------------
  const quarantinedList = overview?.quarantine ?? [];
  const safeHoldIdx = quarantinedList.length > 0 ? Math.min(holdIndex, quarantinedList.length - 1) : 0;
  const activeHeldMail = quarantinedList[safeHoldIdx] ?? null;

  const activePendingAttempt =
    pendingWorksheetAttempts.length > 0
      ? pendingWorksheetAttempts[Math.min(reviewCursor, pendingWorksheetAttempts.length - 1)]
      : null;

  const activeModules = skillPackManifest?.modules?.length
    ? skillPackManifest.modules
    : DEFAULT_SKILL_MODULES;
  const enabledModuleIds = new Set(
    compassAiConfig?.enabledSkillModules ?? activeModules.filter((m) => m.defaultEnabled).map((m) => m.id)
  );

  const currentAcademicWeek = useMemo(() => {
    if (!curriculumPlan?.weeks?.length) return null;
    const todayIso = new Date().toISOString().slice(0, 10);
    return (
      curriculumPlan.weeks.find((w) => w.startDate <= todayIso && todayIso <= w.endDate) ??
      curriculumPlan.weeks[0] ??
      null
    );
  }, [curriculumPlan]);

  return (
    <div data-testid="parent-mode" className="pm-root">
      <style>{PARENT_MODE_STYLES}</style>

      {/* Always-Visible Top Bar */}
      <header className="pm-topbar">
        <div className="pm-topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              data-testid="pm-brand-badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '5px 12px 5px 8px',
                borderRadius: 11,
                background: 'var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534))',
                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.12))',
                fontSize: 11.5,
                fontWeight: 800,
                letterSpacing: '0.11em',
                color: 'var(--xplore-text-secondary, #D1D5DB)',
              }}
            >
              <img
                src="/assets/branding/xploreos-mark.svg"
                alt="XploreOS"
                width={20}
                height={20}
                style={{ display: 'block', flexShrink: 0 }}
              />
              XPLOREOS · PARENT MODE
            </div>
          </div>

          {/* Center: Sibling Switcher + Add Explorer + PIN */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {(overview?.children ?? []).map((item) => {
              const isSelected = item.id === child?.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`pm-child-pill ${isSelected ? 'active' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: isSelected ? '#10B981' : 'var(--xplore-text-muted, #9CA3AF)',
                    }}
                  />
                  <span>{item.displayName}</span>
                  <span style={{ opacity: 0.72, fontSize: 11.5 }}>· {ageTierShortLabel(item.theme)}</span>
                </button>
              );
            })}

            {showAddChild ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const clean = newChildName.trim() || 'Explorer';
                  void save(
                    '/api/kid/parent/children',
                    'POST',
                    { displayName: clean, theme: 'explorers', dailyLimitMinutes: 90 },
                    `Added explorer ${clean}.`
                  ).then((ok) => {
                    if (ok) {
                      setNewChildName('');
                      setShowAddChild(false);
                    }
                  });
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <input
                  value={newChildName}
                  onChange={(event) => setNewChildName(event.target.value)}
                  placeholder="Explorer name"
                  aria-label="New explorer name"
                  autoFocus
                  className="pm-input"
                  style={{ width: 132, fontSize: 12.5 }}
                />
                <button type="submit" className="xploreos-pill-btn xploreos-pill-green" style={{ fontSize: 12.5 }}>
                  Add
                </button>
                <button
                  type="button"
                  className="pm-icon-btn"
                  aria-label="Cancel add explorer"
                  onClick={() => {
                    setShowAddChild(false);
                    setNewChildName('');
                  }}
                >
                  <X size={14} />
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="pm-child-pill"
                onClick={() => setShowAddChild(true)}
                title="Add another sibling profile"
              >
                <Plus size={13} />
                Add
              </button>
            )}

            <button
              type="button"
              data-testid="pm-pin-change-btn"
              className={`pm-child-pill ${showPinChange ? 'active' : ''}`}
              onClick={() => setShowPinChange((v) => !v)}
              title="Change Parent PIN on this Mac"
            >
              <KeyRound size={13} />
              PIN
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="parentmode-print-btn"
              className="xploreos-pill-btn"
              style={{ fontSize: 13, fontWeight: 700, minHeight: 44 }}
              aria-label="Print this page"
              title="Print this page"
              onClick={() => window.print()}
            >
              <Printer size={14} />
              Print
            </button>

            <button
              type="button"
              data-testid="parent-lock-close-btn"
              className="xploreos-pill-btn"
              style={{ fontSize: 13, fontWeight: 700, minHeight: 44 }}
              onClick={onClose}
            >
              <Lock size={14} />
              Lock &amp; Return to Kid Desktop
            </button>
          </div>
        </div>
      </header>

      <main className="pm-main">
        {/* Local On-Mac PIN Change Popover */}
        {showPinChange ? (
          <form
            data-testid="pm-pin-change-form"
            className="pm-strip"
            onSubmit={(ev) => void handleChangePin(ev)}
          >
            <div className="pm-strip-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <KeyRound size={16} color="var(--xplore-accent-cyan, #38BDF8)" />
                <strong style={{ fontSize: 14 }}>Change Parent PIN</strong>
              </div>
              <button
                type="button"
                className="pm-icon-btn"
                aria-label="Close PIN change"
                onClick={() => setShowPinChange(false)}
              >
                <X size={14} />
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="password"
                inputMode="numeric"
                className="pm-input"
                placeholder="Current PIN (optional)"
                value={currentPinDraft}
                onChange={(ev) => setCurrentPinDraft(ev.target.value.replace(/\D/g, '').slice(0, 8))}
                style={{ width: 170 }}
              />
              <input
                type="password"
                inputMode="numeric"
                className="pm-input"
                placeholder="New 4–8 digit PIN"
                value={newPinDraft}
                onChange={(ev) => setNewPinDraft(ev.target.value.replace(/\D/g, '').slice(0, 8))}
                style={{ width: 170 }}
              />
              <button
                type="submit"
                disabled={pinBusy || newPinDraft.length < 4}
                className="xploreos-pill-btn xploreos-pill-green"
              >
                {pinBusy ? 'Saving…' : 'Update PIN'}
              </button>
            </div>
          </form>
        ) : null}

        {/* Global Error / Status Banners */}
        {error ? (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 12,
              background: 'var(--xplore-pill-danger-bg, rgba(239, 68, 68, 0.14))',
              border: '1px solid var(--xplore-pill-danger-border, rgba(239, 68, 68, 0.42))',
              color: 'var(--xplore-pill-danger-ink, #EF4444)',
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={16} />
              {error}
            </span>
            <button type="button" className="pm-icon-btn" onClick={() => setError(null)} aria-label="Dismiss error">
              <X size={15} />
            </button>
          </div>
        ) : null}

        {statusNote ? (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 12,
              background: 'var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.13))',
              border: '1px solid var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.36))',
              color: 'var(--xplore-pill-ok-ink, #10B981)',
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={16} />
              {statusNote}
            </span>
            <button type="button" className="pm-icon-btn" onClick={() => setStatusNote(null)} aria-label="Dismiss status">
              <X size={15} />
            </button>
          </div>
        ) : null}

        {/* ====================================================================
            LEVEL 1 — CALM 8-TILE GATEWAY HUB (Mock 29 Parity)
           ==================================================================== */}
        {activeTile === null ? (
          <>
            <section data-testid="pm-hub-grid" className="pm-hub-grid" aria-label="Parent Gateway 8-Tile Hub">
              {hubTiles.map((tile) => {
                const alertClass =
                  tile.tone === 'alert' ? 'pm-tile-alert' : tile.tone === 'warn' ? 'pm-tile-warn' : '';
                return (
                  <button
                    key={tile.key}
                    type="button"
                    data-testid={`pm-tile-${tile.id}`}
                    className={`pm-tile ${alertClass}`}
                    onClick={() => openWorkspace(tile.id)}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ fontSize: 15.5, fontWeight: 750, lineHeight: 1.25 }}>{tile.title}</span>
                        <ChevronRight
                          size={15}
                          style={{ color: 'var(--xplore-text-muted, #9CA3AF)', flexShrink: 0, marginTop: 2 }}
                        />
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)', lineHeight: 1.35 }}>
                        {tile.subtitle}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginTop: 16,
                      }}
                    >
                      <span className={`pm-icon-sq accent-${tile.accent}`} aria-hidden="true">
                        {tile.icon}
                      </span>
                      <span
                        className="pm-tabular"
                        style={{
                          ...tonePillStyle(tile.tone),
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: '4px 10px',
                          borderRadius: 999,
                          whiteSpace: 'nowrap',
                          maxWidth: '75%',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {tile.badgeText}
                      </span>
                    </div>
                  </button>
                );
              })}
            </section>

            {/* Fast-Track Worksheet Lab Bar (Mock 29 bottom pill) */}
            <form
              className="pm-strip"
              style={{ borderColor: 'rgba(56, 189, 248, 0.35)' }}
              onSubmit={(ev) => {
                ev.preventDefault();
                if (!labSeedPrompt.trim()) return;
                openWorkspace('today-school', 'worksheet_lab');
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="pm-icon-sq sm accent-sky" aria-hidden="true">
                  <Mic size={15} />
                </span>
                <input
                  data-testid="pm-fasttrack-input"
                  className="pm-input"
                  style={{ flex: 1, minWidth: 220 }}
                  value={labSeedPrompt}
                  onChange={(ev) => setLabSeedPrompt(ev.target.value)}
                  placeholder={`Fast-track Worksheet Lab: "Make ${child?.displayName ?? 'Leo'} a 10-question dinosaur bridging-ten worksheet"`}
                />
                <button
                  type="submit"
                  className="xploreos-pill-btn xploreos-pill-green"
                  disabled={!labSeedPrompt.trim()}
                >
                  <Zap size={14} />
                  Open in Worksheet Lab
                </button>
              </div>
            </form>

            {/* Compact Device Glance Footer on Hub */}
            <footer
              className="pm-strip"
              style={{
                padding: '10px 16px',
                fontSize: 12.5,
                color: 'var(--xplore-text-muted, #9CA3AF)',
              }}
            >
              <div className="pm-strip-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Globe size={14} color="var(--xplore-accent-cyan, #38BDF8)" />
                    Remote Console:{' '}
                    <strong className="pm-mono" style={{ color: 'var(--xplore-text-primary, #F3F4F6)' }}>
                      https://xploreos.local:8443
                    </strong>
                  </span>
                  {lanIp ? <span className="pm-mono">LAN {lanIp}</span> : null}
                  {effectiveTelemetry?.batteryPercent != null ? (
                    <span className="pm-tabular" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <BatteryCharging size={14} />
                      {effectiveTelemetry.batteryPercent}%
                    </span>
                  ) : null}
                  {overview?.tailscale?.connected ? (
                    <span style={{ color: 'var(--xplore-semantic-ok, #10B981)', fontWeight: 600 }}>
                      Tailscale Connected
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="xploreos-pill-btn"
                  style={{ fontSize: 12.5, minHeight: 34, padding: '5px 11px' }}
                  onClick={() => void reload()}
                >
                  <RefreshCw size={13} />
                  Refresh
                </button>
              </div>
            </footer>
          </>
        ) : (
          /* ====================================================================
             LEVEL 2 — CONSOLIDATED WORKSPACES (<= 3 FIXED SEGMENTS)
             ==================================================================== */
          <section data-testid={`parent-workspace-${activeTile}`} className="pm-panel">
            {/* Workspace Header */}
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

              {/* Ask Compass header Pause AI pill (Mock 32) */}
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
                      nextEnabled ? 'Compass resumed for explorers.' : 'Compass AI paused.'
                    );
                  }}
                >
                  {grokbotConfig?.enabled === false ? <Play size={14} /> : <Pause size={14} />}
                  {grokbotConfig?.enabled === false ? 'Resume AI' : 'Pause AI'}
                </button>
              ) : null}
            </div>

            {/* <= 3 Fixed Segments Control (Zero sub-tabs for Games & Apps) */}
            {renderWorkspaceNav()}

            {/* ================================================================
                TILE 1: TODAY & SCHOOL (Today | Worksheet Lab | Plan & Records)
               ================================================================ */}
            {activeCanonicalKey === 'today_school' ? (
              !child ? (
                <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
              ) : currentSegment === 'today' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Guided Post-Approval Inline Follow-Up (Mock 31 center) */}
                  {postApprovalState ? (
                    <div
                      data-testid="pm-today-followup-card"
                      className="pm-subcard"
                      style={{
                        borderColor: '#10B981',
                        boxShadow: '0 0 0 1px rgba(16, 185, 129, 0.35)',
                        alignItems: 'center',
                        textAlign: 'center',
                        padding: 20,
                        gap: 12,
                      }}
                    >
                      <span
                        style={{
                          ...tonePillStyle('ok'),
                          padding: '4px 12px',
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 750,
                        }}
                      >
                        ✓ Approved · +{postApprovalState.coins} Coins Sent
                      </span>
                      <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.3 }}>
                        {postApprovalState.missedSummary
                          ? `Coins Sent! ${child.displayName} missed ${postApprovalState.missedSummary}.`
                          : `Coins Sent! Great work on ${postApprovalState.title}.`}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Queue a quick follow-up for tomorrow?
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', maxWidth: 380 }}>
                        <button
                          type="button"
                          data-testid="pm-followup-reinforce"
                          disabled={todayBusy !== null}
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ justifyContent: 'center', fontWeight: 700 }}
                          onClick={() => void handleGuidedFollowUp(postApprovalState.missedSummary ? 'easier' : 'same_challenge')}
                        >
                          <Zap size={15} />
                          {todayBusy === 'followup:easier' || todayBusy === 'followup:same_challenge'
                            ? 'Generating…'
                            : 'Reinforce Missed'}
                        </button>
                        <button
                          type="button"
                          data-testid="pm-followup-levelup"
                          disabled={todayBusy !== null}
                          className="xploreos-pill-btn"
                          style={{ justifyContent: 'center', fontWeight: 700 }}
                          onClick={() => void handleGuidedFollowUp('harder')}
                        >
                          {todayBusy === 'followup:harder' ? 'Generating…' : 'Level Up'}
                        </button>
                        <button
                          type="button"
                          data-testid="pm-followup-skip"
                          className="xploreos-pill-btn"
                          style={{ justifyContent: 'center', opacity: 0.8 }}
                          onClick={() => {
                            setPostApprovalState(null);
                            setReviewCursor((c) => c + 1);
                          }}
                        >
                          Skip · Next Item
                        </button>
                      </div>
                    </div>
                  ) : activePendingAttempt ? (
                    /* Focused Needs Review Walkthrough Card (Mock 31 left) */
                    <div data-testid="pm-today-needs-review" className="pm-subcard" style={{ gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <span className="pm-section-kicker">
                          Needs Review · {Math.min(reviewCursor + 1, pendingWorksheetAttempts.length)} of {pendingWorksheetAttempts.length}
                        </span>
                        <span
                          className="pm-tabular"
                          style={{
                            ...tonePillStyle('neutral'),
                            padding: '3px 10px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          {activePendingAttempt.correctCount}/{activePendingAttempt.autoGradableCount || activePendingAttempt.fieldResults.length} Correct · {activePendingAttempt.totalHintCount} Hints
                        </span>
                      </div>

                      <div style={{ fontSize: 16, fontWeight: 750 }}>
                        {detailById.get(activePendingAttempt.worksheetId)?.worksheet.title ??
                          activePendingAttempt.worksheetTitle ??
                          'Submitted Worksheet'}
                      </div>

                      <div className="pm-ivory-sheet" style={{ maxHeight: 240 }}>
                        <img
                          src={`${AGENT_HTTP}/api/kid/parent/worksheets/${encodeURIComponent(activePendingAttempt.worksheetId)}/page/0.png?token=${encodeURIComponent(token)}`}
                          alt="Submitted worksheet preview"
                          style={{ width: '100%', maxHeight: 220, objectFit: 'contain', display: 'block' }}
                          onError={(ev) => {
                            (ev.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                        {activePendingAttempt.missedPromptsSummary.length > 0 ? (
                          <div
                            style={{
                              padding: '8px 12px',
                              background: 'rgba(245, 158, 11, 0.18)',
                              color: '#92400E',
                              fontSize: 12.5,
                              fontWeight: 750,
                            }}
                          >
                            ⚠ Missed: {activePendingAttempt.missedPromptsSummary.join(', ')}
                          </div>
                        ) : null}
                      </div>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          data-testid={`pm-ws-approve-${activePendingAttempt.worksheetId}`}
                          disabled={todayBusy !== null}
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ flex: 1, justifyContent: 'center', fontWeight: 750, minHeight: 44 }}
                          onClick={() =>
                            void handleApproveWorksheetAttempt(
                              activePendingAttempt,
                              detailById.get(activePendingAttempt.worksheetId)?.worksheet.rewardCoins ??
                                activePendingAttempt.rewardCoins ??
                                15
                            )
                          }
                        >
                          <Coins size={15} />
                          {todayBusy === `approve:${activePendingAttempt.worksheetId}`
                            ? 'Approving…'
                            : `Approve & Grant +${
                                detailById.get(activePendingAttempt.worksheetId)?.worksheet.rewardCoins ??
                                activePendingAttempt.rewardCoins ??
                                15
                              } Coins`}
                        </button>
                        {pendingWorksheetAttempts.length > 1 ? (
                          <button
                            type="button"
                            className="xploreos-pill-btn"
                            onClick={() => setReviewCursor((c) => (c + 1) % pendingWorksheetAttempts.length)}
                          >
                            Next →
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : homeschoolReview.length > 0 ? (
                    <div data-testid="pm-today-needs-review" className="pm-subcard" style={{ gap: 10 }}>
                      <div className="pm-section-kicker">Needs Review · {homeschoolReview.length} Turn-In{homeschoolReview.length === 1 ? '' : 's'}</div>
                      {homeschoolReview.slice(0, 1).map((work) => (
                        <div key={work.id} style={{ display: 'grid', gap: 10 }}>
                          <div style={{ fontSize: 15.5, fontWeight: 750 }}>{work.title}</div>
                          {work.bodyText ? (
                            <div
                              style={{
                                padding: 12,
                                borderRadius: 10,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                fontSize: 13,
                                whiteSpace: 'pre-wrap',
                                maxHeight: 160,
                                overflowY: 'auto',
                              }}
                            >
                              {work.bodyText}
                            </div>
                          ) : null}
                          <button
                            type="button"
                            className="xploreos-pill-btn xploreos-pill-green"
                            style={{ justifyContent: 'center', fontWeight: 750 }}
                            disabled={todayBusy !== null}
                            onClick={() => void handleApproveHomeschoolWork(work)}
                          >
                            <Check size={15} />
                            Approve &amp; Grant +15 Coins
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div data-testid="pm-today-needs-review" className="pm-subcard" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <CheckCircle2 size={20} color="#10B981" />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700 }}>All Turn-Ins Reviewed</div>
                          <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            No worksheets or stories waiting for approval right now.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="xploreos-pill-btn xploreos-pill-green"
                        onClick={() => setPivotTab('worksheet_lab')}
                      >
                        <Sparkles size={14} />
                        Open Worksheet Lab
                      </button>
                    </div>
                  )}

                  {/* Kid Self-Practice with Compass Feed (Mock 36 Left) */}
                  <div data-testid="pm-kid-practice-feed" className="pm-subcard" style={{ gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span className="pm-section-kicker">Kid Self-Practice with Compass</span>
                      <span
                        style={{
                          ...tonePillStyle('warn'),
                          padding: '2px 9px',
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 750,
                        }}
                      >
                        ★ {eduState?.practiceQuota?.bonusEarnedCount ?? 0}/
                        {eduState?.practiceQuota?.dailyBonusMaxCount ?? 2} Bonus Today
                      </span>
                    </div>
                    {!eduState?.recentPracticeFeed || eduState.recentPracticeFeed.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Self-practice sheets {child.displayName} generates with Compass will appear here.
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {eduState.recentPracticeFeed.slice(0, 4).map((item) => (
                          <div
                            key={item.id}
                            style={{
                              padding: '10px 12px',
                              borderRadius: 12,
                              background: 'var(--xplore-surface-input, #171E2B)',
                              border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                              display: 'grid',
                              gap: 8,
                            }}
                          >
                            <div style={{ fontSize: 13.5, fontWeight: 750 }}>
                              {child.displayName} generated: {item.title}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              ★{' '}
                              {typeof item.correctCount === 'number' && typeof item.totalCount === 'number'
                                ? `${item.correctCount}/${item.totalCount} Correct`
                                : 'In Progress'}{' '}
                              · +{item.bonusCoinsGranted} Bonus Coins ({item.dailyBonusIndex ?? 0}/
                              {item.dailyBonusMax ?? 2} Today)
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="xploreos-pill-btn"
                                style={{ fontSize: 12, minHeight: 38 }}
                                onClick={() => {
                                  const match = worksheets.find((w) => w.worksheet.id === item.worksheetId);
                                  if (match) setLabSeedDetail(match);
                                  setPivotTab('worksheet_lab');
                                }}
                              >
                                <FileText size={13} />
                                Inspect PDF
                              </button>
                              <button
                                type="button"
                                data-testid={`pm-save-practice-${item.worksheetId}`}
                                disabled={Boolean(item.savedToShelf) || eduBusy !== null}
                                className={`xploreos-pill-btn ${item.savedToShelf ? 'xploreos-pill-green' : ''}`}
                                style={{ fontSize: 12, minHeight: 38 }}
                                onClick={() => {
                                  setEduBusy(`save:${item.worksheetId}`);
                                  void educationParentFetch<{ state?: AdminEducationCenterState }>(
                                    token,
                                    `/${encodeURIComponent(child.id)}/practice-ledger/${encodeURIComponent(item.worksheetId)}/save-to-shelf`,
                                    'POST',
                                    {}
                                  )
                                    .then((res) => {
                                      if (res.ok && res.data?.state) {
                                        setEduState(res.data.state);
                                        setStatusNote(`Saved "${item.title}" to Practice Shelf.`);
                                      } else {
                                        setError(res.error ?? 'Could not save to shelf.');
                                      }
                                    })
                                    .finally(() => setEduBusy(null));
                                }}
                              >
                                <Bookmark size={13} />
                                {item.savedToShelf ? '✓ Saved to Shelf' : 'Save to Shelf'}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Active Desk Queue (Mock 31 bottom) */}
                  <div data-testid="pm-today-desk-queue" className="pm-subcard" style={{ gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span className="pm-section-kicker">
                        Active Desk Queue ·{' '}
                        {todayChecklist.filter((c) => c.done || c.completed || c.status === 'done').length} of{' '}
                        {Math.max(todayChecklist.length, activeDeskWorksheets.length)} Done
                      </span>
                      <button
                        type="button"
                        className="xploreos-pill-btn"
                        style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                        onClick={() => setShowHomeschoolEditor((v) => !v)}
                      >
                        {showHomeschoolEditor ? 'Hide Checklist Editor' : 'Edit Schedule'}
                      </button>
                    </div>

                    {activeDeskWorksheets.length === 0 && todayChecklist.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        No tasks assigned to Today yet.
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {activeDeskWorksheets.map((item, idx) => {
                          const ws = item.worksheet;
                          const totalBoxes = ws.fields.length;
                          const filledBoxes = ws.fields.filter(
                            (f) => (ws.savedValues?.[f.id] ?? '').trim().length > 0
                          ).length;
                          const pct = totalBoxes > 0 ? Math.round((filledBoxes / totalBoxes) * 100) : 0;
                          return (
                            <div
                              key={ws.id}
                              style={{
                                padding: '10px 12px',
                                borderRadius: 11,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                display: 'grid',
                                gap: 6,
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                                  {idx + 1}. {ws.title}
                                </span>
                                <span
                                  data-testid={`pm-desk-box-live-${ws.id}`}
                                  className="pm-tabular"
                                  style={{
                                    ...tonePillStyle(filledBoxes > 0 ? 'ok' : 'neutral'),
                                    fontSize: 11.5,
                                    fontWeight: 750,
                                    padding: '2px 9px',
                                    borderRadius: 999,
                                  }}
                                >
                                  Box {filledBoxes}/{totalBoxes} Live
                                </span>
                              </div>
                              <div className="pm-progress-track">
                                <div className="pm-progress-fill" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          );
                        })}

                        {todayChecklist.map((row, idx) => {
                          const isDone = Boolean(row.done || row.completed || row.status === 'done');
                          return (
                            <div
                              key={row.id || `${row.title}-${idx}`}
                              style={{
                                padding: '9px 12px',
                                borderRadius: 11,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                              }}
                            >
                              <span style={{ fontSize: 13.5, fontWeight: 650 }}>
                                {activeDeskWorksheets.length + idx + 1}. {row.title}
                              </span>
                              <span
                                style={{
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: isDone ? '#10B981' : 'var(--xplore-text-muted, #9CA3AF)',
                                }}
                              >
                                {isDone ? '✓ Done' : `+${row.coins ?? 10}c`}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <button
                      type="button"
                      data-testid="pm-add-to-today-btn"
                      className="xploreos-pill-btn"
                      style={{
                        width: '100%',
                        justifyContent: 'center',
                        borderStyle: 'dashed',
                      }}
                      onClick={() => setPivotTab('worksheet_lab')}
                    >
                      <Plus size={14} />
                      Add to Today
                    </button>

                    {showHomeschoolEditor ? (
                      <div style={{ paddingTop: 10, borderTop: '1px solid var(--xplore-border-hairline, rgba(255,255,255,0.1))' }}>
                        <HomeschoolParent token={token} childId={child.id} />
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : currentSegment === 'catalog_compass' ? (
                /* Segment 2: Catalog & Compass (Mock 35 Left) */
                (() => {
                  const gradeRows: ChildGradeCuration[] = EDUCATION_GRADE_BANDS.map((band) => {
                    const found = eduState?.grades?.find((g) => g.gradeBand === band);
                    return (
                      found ?? {
                        childId: child.id,
                        gradeBand: band,
                        enabled: band === '1',
                        isPrimary: band === '1',
                        labelTag: band === '1' ? 'Core' : 'Stretch',
                      }
                    );
                  });
                  const enabledGradeRows = gradeRows.filter((g) => g.enabled);
                  const activeGradeBand: EducationGradeBand = gradeRows.some(
                    (g) => g.gradeBand === eduSelectedGrade && g.enabled
                  )
                    ? eduSelectedGrade
                    : enabledGradeRows[0]?.gradeBand ?? '1';
                  const gradeCurations = eduState?.curationsByGrade?.[activeGradeBand] ?? [];
                  const activeSubjCuration: SubjectCompassCuration =
                    gradeCurations.find((c) => c.subject === eduSelectedSubject) ?? {
                      childId: child.id,
                      gradeBand: activeGradeBand,
                      subject: eduSelectedSubject,
                      enabled:
                        eduSelectedSubject === 'math' ||
                        eduSelectedSubject === 'reading_ela' ||
                        eduSelectedSubject === 'science',
                      allowKidPractice:
                        eduSelectedSubject === 'math' || eduSelectedSubject === 'reading_ela',
                      quickRules: [],
                      compassInstructions: '',
                      allowedSkillChips: [],
                      rigorTier: 'honors',
                      oerSpineId: '',
                      updatedAt: '',
                    };
                  const currentQuickRules =
                    eduQuickRulesDraft.length > 0 || eduBusy === 'rules-dirty'
                      ? eduQuickRulesDraft
                      : activeSubjCuration.quickRules;

                  const saveGradeCuration = async (nextGrades: ChildGradeCuration[], note: string) => {
                    setEduBusy('grades');
                    try {
                      const res = await educationParentFetch<
                        AdminEducationCenterState & { state?: AdminEducationCenterState }
                      >(token, `/${encodeURIComponent(child.id)}/grades`, 'PUT', {
                        grades: nextGrades.map((g) => ({
                          gradeBand: g.gradeBand,
                          enabled: g.enabled,
                          isPrimary: g.isPrimary,
                          labelTag: g.labelTag,
                        })),
                      });
                      if (res.ok && res.data) {
                        setEduState(res.data.state ?? res.data);
                        setStatusNote(note);
                        onChanged();
                      } else {
                        setError(res.error ?? 'Could not update grades.');
                      }
                    } finally {
                      setEduBusy(null);
                    }
                  };

                  const saveSubjectPatch = async (
                    patch: {
                      enabled?: boolean;
                      allowKidPractice?: boolean;
                      quickRules?: CompassQuickRuleId[];
                      compassInstructions?: string;
                    },
                    note: string
                  ) => {
                    setEduBusy('subject');
                    try {
                      const res = await educationParentFetch<{
                        curation?: SubjectCompassCuration;
                        state?: AdminEducationCenterState;
                      }>(
                        token,
                        `/${encodeURIComponent(child.id)}/subjects/${encodeURIComponent(activeGradeBand)}/${encodeURIComponent(eduSelectedSubject)}`,
                        'PUT',
                        patch
                      );
                      if (res.ok && res.data?.state) {
                        setEduState(res.data.state);
                        setStatusNote(note);
                        onChanged();
                      } else {
                        setError(res.error ?? 'Could not update subject rules.');
                      }
                    } finally {
                      setEduBusy(null);
                    }
                  };

                  return (
                    <div data-testid="pm-catalog-compass" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      {/* Enabled Grades Row */}
                      <div className="pm-subcard" style={{ gap: 10 }}>
                        <div className="pm-section-kicker">
                          Enabled Grades for {child.displayName}
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {gradeRows.map((g) => {
                            const label = EDUCATION_GRADE_LABELS[g.gradeBand];
                            return (
                              <div key={g.gradeBand} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <button
                                  type="button"
                                  data-testid={`pm-grade-pill-${g.gradeBand}`}
                                  disabled={eduBusy !== null}
                                  className={`xploreos-pill-btn ${
                                    g.enabled && g.isPrimary
                                      ? 'xploreos-pill-green'
                                      : g.enabled
                                        ? 'xploreos-pill-blue'
                                        : ''
                                  }`}
                                  style={{ minHeight: 42, fontWeight: 700 }}
                                  onClick={() => {
                                    if (g.enabled && enabledGradeRows.length <= 1) return;
                                    const nextEnabled = !g.enabled;
                                    const next = gradeRows.map((row) =>
                                      row.gradeBand === g.gradeBand
                                        ? {
                                            ...row,
                                            enabled: nextEnabled,
                                            isPrimary: nextEnabled ? row.isPrimary : false,
                                            labelTag: (nextEnabled ? 'Stretch' : row.labelTag) as ChildGradeCuration['labelTag'],
                                          }
                                        : row
                                    );
                                    if (!next.some((r) => r.enabled && r.isPrimary)) {
                                      const first = next.find((r) => r.enabled);
                                      if (first) {
                                        first.isPrimary = true;
                                        first.labelTag = 'Core';
                                      }
                                    }
                                    if (nextEnabled) setEduSelectedGrade(g.gradeBand);
                                    void saveGradeCuration(
                                      next,
                                      `${label} ${nextEnabled ? 'enabled' : 'disabled'} for ${child.displayName}.`
                                    );
                                  }}
                                >
                                  {label}
                                  {g.enabled && g.isPrimary ? ' ★' : g.enabled ? ` ${g.labelTag ?? 'Stretch'}` : ''}
                                </button>
                                {g.enabled && !g.isPrimary ? (
                                  <button
                                    type="button"
                                    className="pm-icon-btn"
                                    title={`Set ${label} as Primary`}
                                    aria-label={`Set ${label} as Primary`}
                                    onClick={() => {
                                      const next = gradeRows.map((row) => ({
                                        ...row,
                                        enabled: row.gradeBand === g.gradeBand ? true : row.enabled,
                                        isPrimary: row.gradeBand === g.gradeBand,
                                        labelTag: (row.gradeBand === g.gradeBand
                                          ? 'Core'
                                          : row.enabled
                                            ? 'Stretch'
                                            : row.labelTag) as ChildGradeCuration['labelTag'],
                                      }));
                                      setEduSelectedGrade(g.gradeBand);
                                      void saveGradeCuration(next, `${label} set as Primary Grade.`);
                                    }}
                                  >
                                    <Star size={13} color="#F59E0B" />
                                  </button>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                        {enabledGradeRows.length > 1 ? (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              Configure grade:
                            </span>
                            {enabledGradeRows.map((g) => (
                              <button
                                key={g.gradeBand}
                                type="button"
                                className={`xploreos-pill-btn ${activeGradeBand === g.gradeBand ? 'xploreos-pill-green' : ''}`}
                                style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                                onClick={() => {
                                  setEduSelectedGrade(g.gradeBand);
                                  setEduSamplePreview(null);
                                }}
                              >
                                {EDUCATION_GRADE_LABELS[g.gradeBand]}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      {/* 2-Column Subject Grid + Expanded Compass Rules */}
                      <div className="pm-subcard" style={{ gap: 12 }}>
                        <div className="pm-section-kicker">
                          {EDUCATION_GRADE_LABELS[activeGradeBand]} Subjects
                        </div>
                        <div className="pm-box-grid-2">
                          {PM_DISPLAY_SUBJECTS.map((slug) => {
                            const cur = gradeCurations.find((c) => c.subject === slug);
                            const isOn = cur ? cur.enabled : slug === 'math' || slug === 'reading_ela' || slug === 'science';
                            const ruleCount = cur?.quickRules.length ?? 0;
                            const isSelected = eduSelectedSubject === slug;
                            return (
                              <button
                                key={slug}
                                type="button"
                                data-testid={`pm-subject-card-${slug}`}
                                className={`pm-box-btn ${isSelected ? 'active-ok' : ''}`}
                                onClick={() => {
                                  setEduSelectedSubject(slug);
                                  setEduQuickRulesDraft(cur?.quickRules ?? []);
                                  setEduNoteDraft(cur?.compassInstructions ?? '');
                                  setEduSamplePreview(null);
                                }}
                              >
                                <div style={{ fontSize: 14, fontWeight: 750 }}>
                                  {EDUCATION_SUBJECT_META[slug].label}
                                </div>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  <span
                                    style={{
                                      ...tonePillStyle(isOn ? 'ok' : 'neutral'),
                                      padding: '2px 8px',
                                      borderRadius: 999,
                                      fontSize: 11,
                                      fontWeight: 750,
                                    }}
                                  >
                                    {isOn
                                      ? ruleCount > 0
                                        ? `ON · ${ruleCount} Rules`
                                        : 'ON'
                                      : 'OFF'}
                                  </span>
                                  {isOn && cur?.allowKidPractice ? (
                                    <span
                                      style={{
                                        ...tonePillStyle('neutral'),
                                        padding: '2px 7px',
                                        borderRadius: 999,
                                        fontSize: 10.5,
                                        fontWeight: 700,
                                      }}
                                    >
                                      Kid Practice
                                    </span>
                                  ) : null}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {/* Expanded Subject Compass Rules Drawer */}
                        <div
                          style={{
                            padding: 14,
                            borderRadius: 14,
                            background: 'var(--xplore-surface-input, #171E2B)',
                            border: '1px solid var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.35))',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 11,
                          }}
                        >
                          <div style={{ fontSize: 14.5, fontWeight: 780 }}>
                            ▾ {EDUCATION_GRADE_LABELS[activeGradeBand]} ·{' '}
                            {EDUCATION_SUBJECT_META[eduSelectedSubject].label} — Compass Instructions
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                            <span style={{ fontSize: 13, fontWeight: 650 }}>Subject Enabled</span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={activeSubjCuration.enabled}
                              className={`pm-switch ${activeSubjCuration.enabled ? 'on' : ''}`}
                              disabled={eduBusy !== null}
                              onClick={() =>
                                void saveSubjectPatch(
                                  { enabled: !activeSubjCuration.enabled },
                                  `${EDUCATION_SUBJECT_META[eduSelectedSubject].label} ${
                                    !activeSubjCuration.enabled ? 'enabled' : 'disabled'
                                  }.`
                                )
                              }
                            >
                              <span className="pm-switch-knob" />
                            </button>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                            <span style={{ fontSize: 13, fontWeight: 650 }}>Allow Kid Self-Practice</span>
                            <button
                              type="button"
                              role="switch"
                              data-testid="pm-allow-kid-practice-toggle"
                              aria-checked={activeSubjCuration.allowKidPractice}
                              className={`pm-switch ${activeSubjCuration.allowKidPractice ? 'on' : ''}`}
                              disabled={eduBusy !== null}
                              onClick={() =>
                                void saveSubjectPatch(
                                  { allowKidPractice: !activeSubjCuration.allowKidPractice },
                                  `Kid Self-Practice ${
                                    !activeSubjCuration.allowKidPractice ? 'allowed' : 'paused'
                                  }.`
                                )
                              }
                            >
                              <span className="pm-switch-knob" />
                            </button>
                          </div>

                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {COMPASS_QUICK_RULE_IDS.map((ruleId) => {
                              const active = currentQuickRules.includes(ruleId);
                              return (
                                <button
                                  key={ruleId}
                                  type="button"
                                  className={`xploreos-pill-btn ${active ? 'xploreos-pill-green' : ''}`}
                                  style={{ minHeight: 36, padding: '5px 11px', fontSize: 12 }}
                                  onClick={() => {
                                    const next = active
                                      ? currentQuickRules.filter((r) => r !== ruleId)
                                      : [...currentQuickRules, ruleId];
                                    setEduQuickRulesDraft(next);
                                    void saveSubjectPatch({ quickRules: next }, 'Updated Compass quick rules.');
                                  }}
                                >
                                  {active ? '✓ ' : ''}
                                  {COMPASS_QUICK_RULES_META[ruleId].label}
                                </button>
                              );
                            })}
                          </div>

                          <textarea
                            rows={2}
                            className="pm-input"
                            value={eduNoteDraft || activeSubjCuration.compassInstructions}
                            onChange={(ev) => setEduNoteDraft(ev.target.value)}
                            placeholder="Use Math-U-See integer bars. Focus on bridging-10 sums and train or dino stories."
                            style={{ resize: 'vertical' }}
                          />

                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              disabled={eduBusy !== null}
                              className="xploreos-pill-btn"
                              onClick={() =>
                                void saveSubjectPatch(
                                  {
                                    quickRules: currentQuickRules,
                                    compassInstructions: (eduNoteDraft || activeSubjCuration.compassInstructions).trim(),
                                  },
                                  `Saved ${EDUCATION_SUBJECT_META[eduSelectedSubject].label} Compass instructions.`
                                )
                              }
                            >
                              <Check size={14} />
                              Save Rules
                            </button>
                            <button
                              type="button"
                              disabled={eduBusy !== null}
                              className="xploreos-pill-btn"
                              onClick={() => {
                                setEduBusy('preview');
                                void educationParentFetch<{ preview?: CompassSamplePreviewResult }>(
                                  token,
                                  `/${encodeURIComponent(child.id)}/preview-sample`,
                                  'POST',
                                  {
                                    gradeBand: activeGradeBand,
                                    subject: eduSelectedSubject,
                                    quickRules: currentQuickRules,
                                    compassInstructions: (eduNoteDraft || activeSubjCuration.compassInstructions).trim(),
                                  }
                                )
                                  .then((res) => {
                                    if (res.ok && res.data?.preview) {
                                      setEduSamplePreview(res.data.preview);
                                    } else {
                                      setError(res.error ?? 'Could not preview sample.');
                                    }
                                  })
                                  .finally(() => setEduBusy(null));
                              }}
                            >
                              <Sparkles size={14} />
                              {eduBusy === 'preview' ? 'Previewing…' : 'Preview Sample'}
                            </button>
                            <button
                              type="button"
                              className="xploreos-pill-btn xploreos-pill-green"
                              onClick={() => {
                                setLabSeedPrompt(
                                  `${EDUCATION_GRADE_LABELS[activeGradeBand]} ${EDUCATION_SUBJECT_META[eduSelectedSubject].label} worksheet for ${child.displayName}`
                                );
                                setPivotTab('worksheet_lab');
                              }}
                            >
                              <Zap size={14} />
                              Generate Sheet
                            </button>
                          </div>

                          {eduSamplePreview ? (
                            <div
                              style={{
                                padding: 10,
                                borderRadius: 10,
                                background: 'var(--xplore-box-bg, #1D2534)',
                                border: '1px solid var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.35))',
                                display: 'grid',
                                gap: 5,
                                fontSize: 12.5,
                              }}
                            >
                              <strong>Sample: {eduSamplePreview.promptText}</strong>
                              {eduSamplePreview.socraticHintRung1 ? (
                                <span style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  Hint: {eduSamplePreview.socraticHintRung1}
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {/* Honors Starter OER Quick-Shelf */}
                      <div className="pm-subcard" style={{ gap: 10 }}>
                        <div className="pm-section-kicker">Honors Starter OER Packs (Grades 1–2)</div>
                        {!eduState?.starterOerCatalog || eduState.starterOerCatalog.length === 0 ? (
                          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            Starter OER worksheets load automatically from the Education Center daemon.
                          </div>
                        ) : (
                          <div className="pm-bento-2">
                            {eduState.starterOerCatalog.map((item) => (
                              <div
                                key={item.id}
                                style={{
                                  padding: 12,
                                  borderRadius: 12,
                                  background: 'var(--xplore-surface-input, #171E2B)',
                                  border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                  display: 'grid',
                                  gap: 8,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                                  <span className="pm-mono" style={{ fontSize: 11.5, fontWeight: 750, color: '#10B981' }}>
                                    {item.code}
                                  </span>
                                  <span style={{ fontSize: 11, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                    {EDUCATION_GRADE_LABELS[item.gradeBand]} · {EDUCATION_SUBJECT_META[item.subject]?.shortLabel}
                                  </span>
                                </div>
                                <div style={{ fontSize: 13.5, fontWeight: 750 }}>{item.title}</div>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    disabled={eduBusy !== null}
                                    className="xploreos-pill-btn xploreos-pill-green"
                                    style={{ fontSize: 11.5, minHeight: 36, flex: 1, justifyContent: 'center' }}
                                    onClick={() => {
                                      setEduBusy(`oer:${item.code}`);
                                      void educationParentFetch<{ state?: AdminEducationCenterState }>(
                                        token,
                                        `/${encodeURIComponent(child.id)}/seed-starter`,
                                        'POST',
                                        { blueprintCode: item.code, delivery: 'assign_today' }
                                      )
                                        .then((res) => {
                                          if (res.ok) {
                                            if (res.data?.state) setEduState(res.data.state);
                                            setStatusNote(`Assigned ${item.code} to Today (+15c)!`);
                                            void loadChildSchoolBundle(child.id);
                                            onChanged();
                                          } else {
                                            setError(res.error ?? `Could not assign ${item.code}.`);
                                          }
                                        })
                                        .finally(() => setEduBusy(null));
                                    }}
                                  >
                                    Assign · +15c
                                  </button>
                                  <button
                                    type="button"
                                    disabled={eduBusy !== null}
                                    className="xploreos-pill-btn"
                                    style={{ fontSize: 11.5, minHeight: 36, flex: 1, justifyContent: 'center' }}
                                    onClick={() => {
                                      setEduBusy(`oer:${item.code}`);
                                      void educationParentFetch<{ state?: AdminEducationCenterState }>(
                                        token,
                                        `/${encodeURIComponent(child.id)}/seed-starter`,
                                        'POST',
                                        { blueprintCode: item.code, delivery: 'pin_practice_shelf' }
                                      )
                                        .then((res) => {
                                          if (res.ok) {
                                            if (res.data?.state) setEduState(res.data.state);
                                            setStatusNote(`Pinned ${item.code} to Practice Shelf!`);
                                            void loadChildSchoolBundle(child.id);
                                            onChanged();
                                          } else {
                                            setError(res.error ?? `Could not pin ${item.code}.`);
                                          }
                                        })
                                        .finally(() => setEduBusy(null));
                                    }}
                                  >
                                    ★ Pin Shelf
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Collapsible 41-Week Plan, Store & Records */}
                      <div className="pm-subcard" style={{ gap: 10 }}>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ width: '100%', justifyContent: 'space-between', fontWeight: 700 }}
                          onClick={() => setShowLegacyPlanRecords((v) => !v)}
                        >
                          <span>41-Week Plan, Course Store &amp; Records</span>
                          <span>{showLegacyPlanRecords ? '▲ Hide' : '▼ Expand'}</span>
                        </button>

                        {showLegacyPlanRecords ? (
                          <div data-testid="pm-plan-records" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                              <div>
                                <div style={{ fontSize: 15, fontWeight: 750 }}>
                                  {currentAcademicWeek
                                    ? `Week ${currentAcademicWeek.weekNumber} (${currentAcademicWeek.plannedTasks ?? 0} tasks)`
                                    : '41-Week Academic Year Ready'}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  {curriculumPlan?.enrollments?.length ?? 0} enrolled courses
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <span style={{ fontSize: 13, fontWeight: 650 }}>Vacation Break Week</span>
                                <button
                                  type="button"
                                  role="switch"
                                  data-testid="pm-vacation-break-toggle"
                                  aria-checked={Boolean(currentAcademicWeek?.isBreakWeek)}
                                  className={`pm-switch ${currentAcademicWeek?.isBreakWeek ? 'on' : ''}`}
                                  onClick={() => {
                                    const wk = currentAcademicWeek?.weekNumber ?? 1;
                                    const nextBreak = !currentAcademicWeek?.isBreakWeek;
                                    void toggleParentCurriculumBreakWeek(token, wk, {
                                      profileId: child.id,
                                      isBreakWeek: nextBreak,
                                    }).then((res) => {
                                      if (res.ok && res.plan) {
                                        setCurriculumPlan(res.plan);
                                        setStatusNote(
                                          nextBreak
                                            ? `Week ${wk} marked as Vacation Break Week — schedule shifted smoothly.`
                                            : `Week ${wk} resumed as an active school week.`
                                        );
                                      } else {
                                        setError(res.error ?? 'Could not toggle break week.');
                                      }
                                    });
                                  }}
                                >
                                  <span className="pm-switch-knob" />
                                </button>
                              </div>
                            </div>

                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                data-testid="pm-open-curriculum-store-btn"
                                className={`xploreos-pill-btn ${curriculumDrawerView === 'store' ? 'xploreos-pill-green' : ''}`}
                                onClick={() => setCurriculumDrawerView((v) => (v === 'store' ? 'closed' : 'store'))}
                              >
                                <BookOpenCheck size={14} />
                                {curriculumDrawerView === 'store' ? 'Hide Curriculum Store' : 'Browse Curriculum Store / Import PDF'}
                              </button>
                              <button
                                type="button"
                                data-testid="pm-open-pacing-drawer-btn"
                                className={`xploreos-pill-btn ${curriculumDrawerView === 'pacing' ? 'xploreos-pill-blue' : ''}`}
                                onClick={() => setCurriculumDrawerView((v) => (v === 'pacing' ? 'closed' : 'pacing'))}
                              >
                                <Calendar size={14} />
                                {curriculumDrawerView === 'pacing' ? 'Hide 41-Week Calendar' : 'Open Full 41-Week Pacing'}
                              </button>
                              <button
                                type="button"
                                data-testid="pm-print-transcript-btn"
                                className="xploreos-pill-btn xploreos-pill-green"
                                onClick={() => {
                                  window.print();
                                  setStatusNote(`Opened Official Transcript Print dialog for ${child.displayName}.`);
                                }}
                              >
                                <Printer size={14} />
                                Print Official PDF
                              </button>
                            </div>

                            {curriculumDrawerView !== 'closed' ? (
                              <ParentCurriculumSection
                                token={token}
                                childId={child.id}
                                childName={child.displayName}
                                view={curriculumDrawerView}
                              />
                            ) : null}

                            <div style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              Weak Keys:{' '}
                              <span className="pm-mono" style={{ color: 'var(--xplore-semantic-warn, #F59E0B)' }}>
                                {typingSkills.weakKeys.length > 0 ? typingSkills.weakKeys.slice(0, 6).join(', ') : 'None flagged'}
                              </span>
                              {typingSkills.accuracyPercent !== null ? ` · ${typingSkills.accuracyPercent}% Accuracy` : ''}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })()
              ) : (
                /* Segment 3: Worksheets */
                <WorksheetLabStudio
                  token={token}
                  childId={child.id}
                  childName={child.displayName}
                  worksheets={worksheets}
                  initialDetail={labSeedDetail}
                  initialPrompt={labSeedPrompt}
                  onRefreshWorksheets={async () => {
                    await loadChildSchoolBundle(child.id);
                  }}
                  onStatusNote={(msg) => setStatusNote(msg)}
                  onError={(msg) => setError(msg)}
                  onChanged={() => {
                    void reload();
                    onChanged();
                  }}
                />
              )
            ) : null}

            {/* ================================================================
                TILE 2: ASK COMPASS (Transcript | Safety & Skills — ZERO CLI tab)
               ================================================================ */}
            {activeCanonicalKey === 'ask_compass' ? (
              <div data-testid="parent-grokbot-workspace" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {showCompassWizard ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <button
                      type="button"
                      className="pm-back-pill"
                      style={{ alignSelf: 'flex-start' }}
                      onClick={() => setShowCompassWizard(false)}
                    >
                      <ArrowLeft size={14} /> Back to Safety &amp; Skills
                    </button>
                    <GrokbotOnboardingWizard
                      parentToken={token}
                      session={effectiveGrokbotSession}
                      grokbotConfig={grokbotConfig}
                      childId={child?.id}
                      childName={child?.displayName}
                      onSessionUpdated={(next) => setGrokbotSession(next)}
                      onStatusNote={(msg) => setStatusNote(msg)}
                      onSkipOffline={() => {
                        setGrokbotWizardSkipped(true);
                        setShowCompassWizard(false);
                        setStatusNote('Ask Compass paused offline — tap Re-run 5-Step Setup anytime.');
                      }}
                      onComplete={() => {
                        setGrokbotWizardSkipped(false);
                        setShowCompassWizard(false);
                        setStatusNote('Ask Compass setup complete — tucked into quiet background mode.');
                        void reload();
                        void loadGrokbotCatalog(child?.id);
                        onChanged();
                      }}
                      onReload={async () => {
                        await reload();
                        await loadGrokbotCatalog(child?.id);
                        onChanged();
                      }}
                    />
                  </div>
                ) : currentSegment === 'transcript' ? (
                  /* Segment 1: Transcript */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="pm-subcard">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                        <div>
                          <strong>
                            {child ? `${child.displayName} & ${activeChildCompanionName}` : `${activeChildCompanionName} Transcript`}
                          </strong>
                          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
                            Sanitized conversation turns logged: {effectiveTranscriptCount}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {confirmClearTranscript ? (
                            <>
                              <button
                                type="button"
                                disabled={grokbotBusy !== null}
                                className="xploreos-pill-btn xploreos-pill-danger"
                                onClick={() => void handleClearTranscript()}
                              >
                                <Trash2 size={13} /> Confirm Clear
                              </button>
                              <button
                                type="button"
                                className="xploreos-pill-btn"
                                onClick={() => setConfirmClearTranscript(false)}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={grokbotBusy !== null || effectiveTranscriptMessages.length === 0}
                              className="xploreos-pill-btn xploreos-pill-danger"
                              onClick={() => setConfirmClearTranscript(true)}
                            >
                              <Trash2 size={13} /> Clear Transcript
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Quick Sandbox Test Prompt */}
                    <form className="pm-subcard" onSubmit={(ev) => void handleRunTestPrompt(ev)}>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input
                          className="pm-input"
                          style={{ flex: 1, minWidth: 200 }}
                          value={testPromptText}
                          onChange={(ev) => setTestPromptText(ev.target.value)}
                          placeholder={`Test ${activeChildCompanionName} without logging to ${child?.displayName ?? 'child'}'s chat…`}
                        />
                        <button
                          type="submit"
                          disabled={grokbotBusy !== null || !testPromptText.trim()}
                          className="xploreos-pill-btn xploreos-pill-blue"
                        >
                          <Send size={13} />
                          {grokbotBusy === 'test-send' ? 'Testing…' : 'Test Bot'}
                        </button>
                      </div>
                      {testResult ? (
                        <div style={{ fontSize: 13, padding: '8px 10px', borderRadius: 10, background: 'var(--xplore-surface-input, #171E2B)' }}>
                          <strong>{testResult.botName}:</strong> {testResult.reply}
                        </div>
                      ) : null}
                    </form>

                    {effectiveTranscriptMessages.length === 0 ? (
                      <div className="pm-subcard" style={{ color: 'var(--xplore-text-muted, #9CA3AF)', fontSize: 13 }}>
                        No recent conversations recorded for {child?.displayName ?? 'this explorer'} yet.
                      </div>
                    ) : (
                      effectiveTranscriptMessages.slice(-20).map((msg) => (
                        <div key={msg.id} className="pm-subcard" style={{ gap: 4 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            <strong style={{ color: 'var(--xplore-text-primary, #F3F4F6)' }}>
                              {msg.role === 'kid' ? child?.displayName ?? 'Explorer' : activeChildCompanionName}
                            </strong>
                            <span>{formatShortTime(msg.createdAt)}</span>
                          </div>
                          <div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{msg.textSanitized}</div>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  /* Segment 2: Safety & Skills (Mock 32 left) */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {/* Compass · Skill Pack v1.0 Active + Local On-Mac Auth Card */}
                    <div className="pm-subcard" style={{ gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <CheckCircle2 size={18} color="#10B981" />
                          <strong style={{ fontSize: 15 }}>
                            {activeChildCompanionName} · Skill Pack v1.0 {grokbotConfig?.enabled === false ? 'Paused' : 'Active'}
                          </strong>
                        </div>
                        <span
                          className="pm-mono"
                          style={{
                            ...tonePillStyle(effectiveGrokbotSession?.cliHealthy ? 'ok' : 'neutral'),
                            fontSize: 11.5,
                            fontWeight: 700,
                            padding: '3px 9px',
                            borderRadius: 999,
                          }}
                        >
                          {grokbotConfig?.mode === 'live' ? 'Live grok-bot-cli' : 'Local Mock'}
                        </span>
                      </div>

                      {/* Local Display Active Banner (Option B on-Mac sign-in) */}
                      {effectiveGrokbotSession?.activeAuthMode === 'local_display' ? (
                        <div
                          data-testid="parent-grokbot-local-banner"
                          style={{
                            padding: '12px 14px',
                            borderRadius: 12,
                            background: 'rgba(56, 189, 248, 0.13)',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ fontSize: 12.5 }}>
                            <strong>Grokbot Sign-In Open on This Mac</strong> — sign in, then press <strong>F12</strong> or click Close.
                          </div>
                          <button
                            type="button"
                            className="xploreos-pill-btn xploreos-pill-amber"
                            onClick={() =>
                              void handleGrokbotAction(
                                'stop',
                                () => stopParentGrokbotAuth(token),
                                'Grokbot returned to quiet background mode.'
                              )
                            }
                          >
                            Close &amp; Return to Background
                          </button>
                        </div>
                      ) : null}

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          data-testid="pm-open-setup-wizard-btn"
                          className="xploreos-pill-btn"
                          onClick={() => setShowCompassWizard(true)}
                        >
                          <RotateCcw size={14} />
                          Re-run 5-Step Setup
                        </button>

                        <button
                          type="button"
                          data-testid="parent-open-grokbot-local-btn"
                          disabled={grokbotBusy !== null || effectiveGrokbotSession?.activeAuthMode === 'local_display'}
                          className="xploreos-pill-btn xploreos-pill-blue"
                          onClick={() =>
                            void handleGrokbotAction(
                              'start',
                              () => startParentGrokbotAuth(token, 'local_display'),
                              'Opened Grokbot app on this Mac’s secure Parent workspace.'
                            )
                          }
                        >
                          <Play size={14} />
                          {grokbotBusy === 'start'
                            ? 'Opening Grokbot…'
                            : effectiveGrokbotSession?.activeAuthMode === 'local_display'
                              ? 'Grokbot Open on This Mac'
                              : 'Open Grokbot App on This Mac'}
                        </button>

                        <button
                          type="button"
                          disabled={grokbotBusy !== null}
                          className="xploreos-pill-btn"
                          onClick={() =>
                            void handleGrokbotAction(
                              'test',
                              () => testParentGrokbotCli(token),
                              'Checked grok-bot-cli connection.'
                            )
                          }
                        >
                          <Check size={14} />
                          {grokbotBusy === 'test' ? 'Checking…' : 'Test Connection'}
                        </button>

                        <button
                          type="button"
                          disabled={grokbotBusy !== null}
                          className="xploreos-pill-btn"
                          onClick={() =>
                            void handleGrokbotAction(
                              'restart',
                              () => restartParentGrokbotApp(token),
                              'Restarted background Grokbot service.'
                            )
                          }
                        >
                          <RefreshCw size={14} />
                          Restart App
                        </button>

                        {confirmResetGrokbot ? (
                          <button
                            type="button"
                            className="xploreos-pill-btn xploreos-pill-danger"
                            onClick={() => {
                              setConfirmResetGrokbot(false);
                              void handleGrokbotAction(
                                'reset',
                                () => resetParentGrokbotSession(token),
                                'Signed out and cleared Grokbot session.'
                              );
                            }}
                          >
                            Confirm Sign Out
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="xploreos-pill-btn"
                            onClick={() => setConfirmResetGrokbot(true)}
                          >
                            Sign Out
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 2x2 Guardrails & Bounds Grid (Mock 32) */}
                    <div className="pm-subcard" style={{ gap: 10 }}>
                      <div className="pm-section-kicker">Guardrails &amp; Bounds</div>
                      <div data-testid="pm-compass-guardrails-grid" className="pm-box-grid-2">
                        <button
                          type="button"
                          data-testid="pm-guardrail-redactPii"
                          aria-pressed={grokbotConfig?.redactPii ?? true}
                          className={`pm-toggle-box ${(grokbotConfig?.redactPii ?? true) ? 'active-ok' : ''}`}
                          onClick={() => {
                            const next = !(grokbotConfig?.redactPii ?? true);
                            void handleUpdateGrokbotConfig('guard:redactPii', { redactPii: next }, `Redact PII turned ${next ? 'ON' : 'OFF'}.`);
                          }}
                        >
                          <strong style={{ fontSize: 14 }}>Redact PII</strong>
                          <span style={{ fontSize: 12, color: (grokbotConfig?.redactPii ?? true) ? '#10B981' : 'var(--xplore-text-muted, #9CA3AF)', fontWeight: 700 }}>
                            ● {(grokbotConfig?.redactPii ?? true) ? 'ON' : 'OFF'}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid="pm-guardrail-blockExternalLinks"
                          aria-pressed={grokbotConfig?.blockExternalLinks ?? true}
                          className={`pm-toggle-box ${(grokbotConfig?.blockExternalLinks ?? true) ? 'active-ok' : ''}`}
                          onClick={() => {
                            const next = !(grokbotConfig?.blockExternalLinks ?? true);
                            void handleUpdateGrokbotConfig('guard:blockExternalLinks', { blockExternalLinks: next }, `Block Links turned ${next ? 'ON' : 'OFF'}.`);
                          }}
                        >
                          <strong style={{ fontSize: 14 }}>Block Links</strong>
                          <span style={{ fontSize: 12, color: (grokbotConfig?.blockExternalLinks ?? true) ? '#10B981' : 'var(--xplore-text-muted, #9CA3AF)', fontWeight: 700 }}>
                            ● {(grokbotConfig?.blockExternalLinks ?? true) ? 'ON' : 'OFF'}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid="pm-guardrail-socraticHold"
                          className="pm-toggle-box active-ok"
                          onClick={() => {
                            const nextRung = socraticRung >= 3 ? 1 : socraticRung + 1;
                            setSocraticRung(nextRung);
                            setStatusNote(`Socratic Hold set to Rung ${nextRung} (never spoils answers early).`);
                          }}
                        >
                          <strong style={{ fontSize: 14 }}>Socratic Hold</strong>
                          <span style={{ fontSize: 12, color: '#10B981', fontWeight: 700 }}>
                            Rung {socraticRung}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid="pm-guardrail-voiceHints"
                          aria-pressed={voiceHintsAuto}
                          className={`pm-toggle-box ${voiceHintsAuto ? 'active-ok' : ''}`}
                          onClick={() => {
                            const next = !voiceHintsAuto;
                            setVoiceHintsAuto(next);
                            setStatusNote(`Voice Hints set to ${next ? 'Auto' : 'Manual'}.`);
                          }}
                        >
                          <strong style={{ fontSize: 14 }}>Voice Hints</strong>
                          <span style={{ fontSize: 12, color: voiceHintsAuto ? '#10B981' : 'var(--xplore-text-muted, #9CA3AF)', fontWeight: 700 }}>
                            ● {voiceHintsAuto ? 'Auto' : 'Manual'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Modular Skill Packs (Mock 32 bottom) */}
                    <div data-testid="pm-compass-skill-packs" className="pm-subcard" style={{ gap: 10 }}>
                      <div className="pm-section-kicker">Modular Skill Packs</div>
                      <div style={{ display: 'grid', gap: 8 }}>
                        {activeModules.map((mod) => {
                          const isOn = mod.locked || enabledModuleIds.has(mod.id);
                          return (
                            <div
                              key={mod.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 12,
                                padding: '10px 12px',
                                borderRadius: 12,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                {mod.locked ? (
                                  <Lock size={15} color="var(--xplore-text-muted, #9CA3AF)" />
                                ) : (
                                  <Wrench size={15} color="#10B981" />
                                )}
                                <div>
                                  <div style={{ fontSize: 13.5, fontWeight: 700 }}>{mod.title}</div>
                                  <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                    {mod.summary || mod.id}
                                  </div>
                                </div>
                              </div>
                              {mod.locked ? (
                                <span
                                  style={{
                                    ...tonePillStyle('neutral'),
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    padding: '3px 10px',
                                    borderRadius: 999,
                                  }}
                                >
                                  Locked
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={isOn}
                                  aria-label={`Toggle ${mod.title}`}
                                  disabled={grokbotBusy !== null}
                                  className={`pm-switch ${isOn ? 'on' : ''}`}
                                  onClick={() => void handleToggleSkillModule(mod)}
                                >
                                  <span className="pm-switch-knob" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            {/* ================================================================
                TILE 3: GAMES & APPS (Single Library View — ZERO Sub-Tabs!)
               ================================================================ */}
            {activeCanonicalKey === 'games_apps' ? (
              <div data-testid="pm-games-library" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <input
                  ref={zipInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  style={{ display: 'none' }}
                  onChange={(ev) => {
                    const picked = ev.target.files?.[0];
                    if (picked) {
                      setStagedZipFile(picked);
                      setStagedGameTitle(picked.name.replace(/\.zip$/i, ''));
                      setStagedGameSystem('Local WebApp (.ZIP)');
                      setAddGameSource('zip');
                      setAddGameStep(2);
                    }
                  }}
                />

                {showAddGameWizard ? (
                  /* 2-Step Add Game or App Wizard (Mock 32 right) */
                  <div data-testid="pm-add-game-wizard" className="pm-subcard" style={{ gap: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ fontSize: 16 }}>Add Game or App</strong>
                      <button
                        type="button"
                        className="pm-icon-btn"
                        aria-label="Close wizard"
                        onClick={() => {
                          setShowAddGameWizard(false);
                          setAddGameStep(1);
                        }}
                      >
                        <X size={15} />
                      </button>
                    </div>

                    {/* Step 1 -> Step 2 Progress Pills */}
                    <div className="pm-box-grid-2">
                      <button
                        type="button"
                        className={`pm-step-badge ${addGameStep === 1 ? 'active' : ''}`}
                        style={{ justifyContent: 'center', padding: '10px 12px', cursor: 'pointer' }}
                        onClick={() => setAddGameStep(1)}
                      >
                        Step 1: .ZIP or Emu URL
                      </button>
                      <button
                        type="button"
                        className={`pm-step-badge ${addGameStep === 2 ? 'active' : ''}`}
                        style={{ justifyContent: 'center', padding: '10px 12px', cursor: 'pointer' }}
                        onClick={() => setAddGameStep(2)}
                      >
                        Step 2: Economy &amp; Cache
                      </button>
                    </div>

                    {addGameStep === 1 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div className="pm-box-grid-2">
                          <button
                            type="button"
                            className={`pm-box-btn ${addGameSource === 'zip' ? 'active-ok' : ''}`}
                            onClick={() => {
                              setAddGameSource('zip');
                              zipInputRef.current?.click();
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span className="pm-icon-sq sm accent-sky">
                                <FolderArchive size={15} />
                              </span>
                              <div>
                                <div style={{ fontWeight: 700, fontSize: 14 }}>Upload .ZIP Package</div>
                                <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  Offline HTML5 learning game or app
                                </div>
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            className={`pm-box-btn ${addGameSource === 'emu' ? 'active-ok' : ''}`}
                            onClick={() => setAddGameSource('emu')}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span className="pm-icon-sq sm accent-emerald">
                                <Gamepad2 size={15} />
                              </span>
                              <div>
                                <div style={{ fontWeight: 700, fontSize: 14 }}>Browse EmuBrowser Library</div>
                                <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  Verified SNES, NES, GBA, PS1 packages
                                </div>
                              </div>
                            </div>
                          </button>
                        </div>

                        {addGameSource === 'emu' ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <ParentEmuBrowserPanel
                              token={token}
                              apps={overview?.apps ?? []}
                              onStatus={(msg) => setStatusNote(msg)}
                              onError={(msg) => setError(msg)}
                              onCatalogChanged={async () => {
                                await reload();
                                onChanged();
                              }}
                            />
                            <button
                              type="button"
                              className="xploreos-pill-btn xploreos-pill-green"
                              style={{ alignSelf: 'flex-end' }}
                              onClick={() => {
                                if (!stagedGameTitle) {
                                  setStagedGameTitle('EmuBrowser Classic Package');
                                  setStagedGameSystem('Verified Emulation Package');
                                }
                                setAddGameStep(2);
                              }}
                            >
                              Continue to Step 2: Economy &amp; Cache →
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      /* Step 2: Economy & Cache (Mock 32 right) */
                      <div data-testid="pm-add-game-step-2" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div
                          style={{
                            padding: 12,
                            borderRadius: 12,
                            background: 'var(--xplore-surface-input, #171E2B)',
                            border: '1px solid rgba(16, 185, 129, 0.35)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 14.5, fontWeight: 750 }}>
                              {stagedGameTitle || 'Selected Game Package'}
                            </div>
                            <div style={{ fontSize: 12, color: '#10B981', fontWeight: 650 }}>
                              ✓ Verified Package · {stagedGameSystem}
                            </div>
                          </div>
                        </div>

                        <div className="pm-section-kicker">Economy &amp; Access Rules</div>

                        <div style={{ display: 'grid', gap: 8 }}>
                          {/* Unlock Cost Stepper */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '10px 12px',
                              borderRadius: 12,
                              background: 'var(--xplore-surface-input, #171E2B)',
                            }}
                          >
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                              Unlock Cost: {wizardUnlockCost} Coins
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <button
                                type="button"
                                className="pm-icon-btn"
                                onClick={() => setWizardUnlockCost((c) => Math.max(0, c - 5))}
                              >
                                −
                              </button>
                              <span className="pm-tabular" style={{ minWidth: 28, textAlign: 'center', fontWeight: 700 }}>
                                {wizardUnlockCost}
                              </span>
                              <button
                                type="button"
                                className="pm-icon-btn"
                                onClick={() => setWizardUnlockCost((c) => Math.min(100, c + 5))}
                              >
                                +
                              </button>
                            </div>
                          </div>

                          {/* Session Minutes Stepper */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '10px 12px',
                              borderRadius: 12,
                              background: 'var(--xplore-surface-input, #171E2B)',
                            }}
                          >
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                              Session: {wizardSessionMin} min
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <button
                                type="button"
                                className="pm-icon-btn"
                                onClick={() => setWizardSessionMin((m) => Math.max(5, m - 5))}
                              >
                                −
                              </button>
                              <span className="pm-tabular" style={{ minWidth: 48, textAlign: 'center', fontWeight: 700 }}>
                                {wizardSessionMin} min
                              </span>
                              <button
                                type="button"
                                className="pm-icon-btn"
                                onClick={() => setWizardSessionMin((m) => Math.min(60, m + 5))}
                              >
                                +
                              </button>
                            </div>
                          </div>

                          {/* Cache Offline Toggle */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '10px 12px',
                              borderRadius: 12,
                              background: 'var(--xplore-surface-input, #171E2B)',
                            }}
                          >
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                              Cache Offline · {wizardCacheOffline ? 'ON' : 'OFF'}
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={wizardCacheOffline}
                              className={`pm-switch ${wizardCacheOffline ? 'on' : ''}`}
                              onClick={() => setWizardCacheOffline((v) => !v)}
                            >
                              <span className="pm-switch-knob" />
                            </button>
                          </div>

                          {/* Access Rule */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '10px 12px',
                              borderRadius: 12,
                              background: 'var(--xplore-surface-input, #171E2B)',
                              gap: 10,
                            }}
                          >
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>Access Rule</span>
                            <select
                              className="pm-input"
                              value={wizardAccessRule}
                              onChange={(ev) => setWizardAccessRule(ev.target.value)}
                            >
                              <option value="Daily After School">Daily After School</option>
                              <option value="Weekends Only">Weekends Only</option>
                              <option value="Always Allowed">Always Allowed</option>
                              <option value="Learn Reward">Learn Reward</option>
                            </select>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid="pm-wizard-publish-btn"
                          disabled={wizardPublishing}
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ width: '100%', justifyContent: 'center', fontWeight: 750, minHeight: 44 }}
                          onClick={() => void handlePublishWizardGame()}
                        >
                          {wizardPublishing ? 'Publishing…' : `Publish to ${child?.displayName ?? 'Library'} →`}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Prominent + Add Game or App CTA (Mock 32 middle) */}
                    <button
                      type="button"
                      data-testid="pm-add-game-btn"
                      className="xploreos-pill-btn"
                      style={{
                        width: '100%',
                        justifyContent: 'center',
                        minHeight: 46,
                        fontSize: 14.5,
                        fontWeight: 750,
                        borderColor: 'rgba(16, 185, 129, 0.5)',
                      }}
                      onClick={() => {
                        setShowAddGameWizard(true);
                        setAddGameStep(1);
                      }}
                    >
                      <Plus size={16} />
                      Add Game or App
                    </button>

                    {!child ? (
                      <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
                    ) : (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                          <span className="pm-section-kicker">
                            Current Library ({allowedAppsCount}/{totalApps} Enabled for {child.displayName})
                          </span>
                          <button
                            type="button"
                            className="xploreos-pill-btn"
                            style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                            onClick={() => {
                              const known = (overview?.apps ?? []).map((item) => item.slug);
                              const nextSlugs = child.appsRestricted
                                ? known
                                : known.filter((slug) => {
                                    const app = overview?.apps.find((a) => a.slug === slug);
                                    return app?.economyTier !== 'play';
                                  });
                              void save(
                                `/api/kid/parent/children/${child.id}/apps`,
                                'PUT',
                                { slugs: nextSlugs },
                                child.appsRestricted
                                  ? `Enabled all apps for ${child.displayName}.`
                                  : `Switched ${child.displayName} to Learn-only allowlist.`
                              );
                            }}
                          >
                            {child.appsRestricted ? 'Allow All Apps' : 'Learn-Only Mode'}
                          </button>
                        </div>

                        {/* 2-Col App Library Cards with Visibility Switches */}
                        <div className="pm-bento-2">
                          {(overview?.apps ?? []).map((app) => {
                            const allowed = !child.appsRestricted || child.allowedAppSlugs.includes(app.slug);
                            const econLabel =
                              app.economyTier === 'play'
                                ? `${app.unlockCostCoins ?? 20}c / ${app.sessionBlockMinutes ?? 15}m`
                                : app.earnCoinsPer15Min
                                  ? `+${app.earnCoinsPer15Min}c`
                                  : 'Free';
                            return (
                              <div
                                key={app.slug}
                                className="pm-subcard"
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 10,
                                  borderColor: allowed ? 'rgba(16, 185, 129, 0.35)' : undefined,
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                                  <img
                                    src={resolveLoopbackUrl(app.iconUrl)}
                                    alt=""
                                    width={38}
                                    height={38}
                                    style={{ borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                                  />
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: 13.5, fontWeight: 750, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {app.title}
                                    </div>
                                    <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                      {econLabel} · {app.economyTier}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={allowed}
                                  aria-label={`Toggle ${app.title}`}
                                  className={`pm-switch ${allowed ? 'on' : ''}`}
                                  onClick={() => {
                                    const known = (overview?.apps ?? []).map((item) => item.slug);
                                    const current = child.appsRestricted ? child.allowedAppSlugs : known;
                                    const next = !allowed
                                      ? [...new Set([...current, app.slug])]
                                      : current.filter((slug) => slug !== app.slug);
                                    void save(`/api/kid/parent/children/${child.id}/apps`, 'PUT', { slugs: next });
                                  }}
                                >
                                  <span className="pm-switch-knob" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            ) : null}

            {/* ================================================================
                TILE 4: SCREEN TIME (Live Controls | Schedule & Budgets — Mock 33)
               ================================================================ */}
            {activeCanonicalKey === 'screen_time' ? (
              !child ? (
                <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
              ) : currentSegment === 'live_controls' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Remaining Time Hero */}
                  <div className="pm-subcard" style={{ gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        <div className="pm-tabular" style={{ fontSize: 36, fontWeight: 800, color: '#10B981', lineHeight: 1.05 }}>
                          {freeExplore
                            ? 'Unlimited'
                            : `${child.screenTime?.remainingMinutes ?? child.dailyLimitMinutes}m`}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 4 }}>
                          remaining · {frozenSession?.frozen ? `${frozenSession.appTitle} paused` : 'XploreOS Desktop active'}
                        </div>
                      </div>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: frozenSession?.frozen ? '#F59E0B' : '#10B981',
                        }}
                      />
                    </div>
                    <div className="pm-progress-track">
                      <div
                        className="pm-progress-fill"
                        style={{
                          width: freeExplore
                            ? '100%'
                            : `${Math.max(
                                4,
                                Math.min(
                                  100,
                                  Math.round(
                                    ((child.screenTime?.remainingMinutes ?? child.dailyLimitMinutes) /
                                      Math.max(1, child.dailyLimitMinutes)) *
                                      100
                                  )
                                )
                              )}%`,
                        }}
                      />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      {child.screenTime?.remainingMinutes ?? child.dailyLimitMinutes}m left of {child.dailyLimitMinutes}m limit
                    </div>
                  </div>

                  {/* 2x2 Quick Overrides Grid (Mock 33) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="pm-section-kicker">Quick Overrides</div>
                    <div data-testid="parent-master-overrides" className="pm-box-grid-2">
                      <button
                        type="button"
                        data-testid="parent-free-explore-toggle"
                        aria-pressed={freeExplore}
                        className={`pm-box-btn ${freeExplore ? 'active-ok' : ''}`}
                        onClick={() => void handleToggleFreeExplore()}
                      >
                        <Zap size={16} color={freeExplore ? '#10B981' : '#9CA3AF'} />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 750 }}>Free Explore Mode</div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            {freeExplore ? 'Active · Limits paused' : 'Pause time limit'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        data-testid="parent-quick-resume-btn"
                        className={`pm-box-btn ${frozenSession?.frozen ? 'active-warn' : ''}`}
                        onClick={() => void handleResumePausedApp()}
                      >
                        <Play size={16} color="#10B981" />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 750 }}>Resume Paused App</div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            {frozenSession?.frozen ? frozenSession.appTitle : 'Instant resume'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        data-testid="parent-quick-plus15-btn"
                        className="pm-box-btn"
                        onClick={() =>
                          void save(
                            `/api/kid/parent/children/${child.id}/extend`,
                            'POST',
                            { kind: 'plus_15', source: 'parent_mode' },
                            `Added +15m bonus time for ${child.displayName}.`
                          )
                        }
                      >
                        <strong className="pm-tabular" style={{ fontSize: 16 }}>+15m</strong>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 750 }}>Bonus Time</div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>+15 min extension</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        data-testid="parent-clear-all-locks-btn"
                        className="pm-box-btn"
                        onClick={() => void handleClearAllLocks()}
                      >
                        <X size={16} color="#F59E0B" />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 750 }}>Dismiss Time-Up</div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Clear active block</div>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Live "Right Now" + Chronological Activity Log */}
                  <div
                    className="pm-subcard"
                    data-testid="parentmode-activity-log-card"
                    style={{ gap: 12 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Activity size={16} color="#10B981" />
                        <strong style={{ fontSize: 14.5 }}>
                          Right Now: {activityFeed?.live?.activeAppTitle ?? (frozenSession?.frozen ? frozenSession.appTitle : 'Desktop')}
                        </strong>
                        <span
                          style={{
                            ...tonePillStyle(
                              activityFeed?.live?.online && activityFeed.live.activeSurface !== 'idle'
                                ? 'ok'
                                : 'warn'
                            ),
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 999,
                          }}
                        >
                          {activityFeed?.live?.online && activityFeed.live.activeSurface !== 'idle'
                            ? 'Active Now'
                            : activityFeed?.live
                              ? `Idle ${Math.max(1, Math.floor(activityFeed.live.idleSeconds / 60))}m`
                              : 'Monitoring'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ fontSize: 12, padding: '5px 10px' }}
                          disabled={activityLoading}
                          onClick={() => void loadChildActivity(child.id)}
                        >
                          <RefreshCw size={12} />
                          {activityLoading ? 'Refreshing…' : 'Refresh'}
                        </button>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ fontSize: 12, padding: '5px 10px' }}
                          onClick={() => window.print()}
                        >
                          <Printer size={12} />
                          Print Log
                        </button>
                      </div>
                    </div>

                    {activityFeed?.live?.activeDetail ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        {activityFeed.live.activeDetail}
                      </div>
                    ) : null}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ ...tonePillStyle('neutral'), fontSize: 11.5, padding: '3px 9px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <AppWindow size={12} />
                        {activityFeed?.live?.openWindowsCount ?? 0} open windows
                      </span>
                      <span style={{ ...tonePillStyle('neutral'), fontSize: 11.5, padding: '3px 9px', borderRadius: 999 }}>
                        {activityFeed?.summary?.totalToday ?? 0} activities today
                      </span>
                      <span style={{ ...tonePillStyle('neutral'), fontSize: 11.5, padding: '3px 9px', borderRadius: 999 }}>
                        {activityFeed?.summary?.worksheetsToday ?? 0} worksheets
                      </span>
                      <span style={{ ...tonePillStyle('neutral'), fontSize: 11.5, padding: '3px 9px', borderRadius: 999 }}>
                        {activityFeed?.summary?.compassPromptsToday ?? 0} Compass asks
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'apps_games', label: 'Apps & Games' },
                          { id: 'school_practice', label: 'School & Practice' },
                          { id: 'compass', label: 'Compass AI' },
                          { id: 'desk_art', label: 'Desk & Art' },
                          { id: 'coins_print', label: 'Coins & Print' },
                        ] as const
                      ).map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          className={`pm-child-pill ${activityFilter === chip.id ? 'active' : ''}`}
                          style={{ minHeight: 38, fontSize: 12 }}
                          onClick={() => setActivityFilter(chip.id)}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>

                    {(() => {
                      const filterCategories: Record<
                        typeof activityFilter,
                        readonly ChildActivityCategory[] | null
                      > = {
                        all: null,
                        apps_games: ['app', 'game'],
                        school_practice: ['worksheet', 'practice'],
                        compass: ['compass'],
                        desk_art: ['desk'],
                        coins_print: ['coins', 'print'],
                      };
                      const allowed = filterCategories[activityFilter];
                      const rows = (activityFeed?.entries ?? []).filter((e) =>
                        allowed ? allowed.includes(e.category) : true
                      );
                      if (rows.length === 0) {
                        return (
                          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', padding: '6px 2px' }}>
                            No chronological activity recorded in this category yet.
                          </div>
                        );
                      }
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
                          {rows.slice(0, 30).map((entry) => (
                            <div
                              key={entry.id}
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                justifyContent: 'space-between',
                                gap: 10,
                                padding: '8px 10px',
                                borderRadius: 10,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.08))',
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 700 }}>{entry.title}</div>
                                {entry.detail ? (
                                  <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
                                    {entry.detail}
                                  </div>
                                ) : null}
                              </div>
                              <span
                                className="pm-mono"
                                style={{ fontSize: 11, color: 'var(--xplore-text-muted, #9CA3AF)', flexShrink: 0 }}
                              >
                                {formatShortTime(entry.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Today Budget & Schedule Summary */}
                  <div className="pm-subcard" style={{ gap: 4 }}>
                    <div className="pm-section-kicker">Today Budget &amp; Schedule</div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>
                      Today Budget: {child.dailyLimitMinutes}m · Bedtime: {overview?.policies.bedtimeStart ?? '20:00'} – {overview?.policies.bedtimeEnd ?? '07:00'}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      Auto-pause at bedtime · Hardware air-gap stays enforced during all overrides.
                    </div>
                  </div>
                </div>
              ) : (
                /* Segment 2: Schedule & Budgets */
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="pm-subcard">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label htmlFor="pm-daily-minutes-slider" style={{ fontSize: 14, fontWeight: 700 }}>
                        Daily Screen Budget ({child.displayName})
                      </label>
                      <strong className="pm-tabular" style={{ fontSize: 18, color: 'var(--xplore-accent-cyan, #38BDF8)' }}>
                        {dailyMinutesDraft ?? child.dailyLimitMinutes}m
                      </strong>
                    </div>
                    <input
                      id="pm-daily-minutes-slider"
                      type="range"
                      min={10}
                      max={240}
                      step={5}
                      value={dailyMinutesDraft ?? child.dailyLimitMinutes}
                      onChange={(event) => {
                        const nextMinutes = Number(event.target.value);
                        setDailyMinutesDraft(nextMinutes);
                        if (sliderSaveTimerRef.current !== null) window.clearTimeout(sliderSaveTimerRef.current);
                        sliderSaveTimerRef.current = window.setTimeout(() => {
                          sliderSaveTimerRef.current = null;
                          void save(
                            `/api/kid/parent/children/${child.id}`,
                            'PATCH',
                            { dailyLimitMinutes: nextMinutes },
                            `Daily budget for ${child.displayName} set to ${nextMinutes}m.`
                          );
                        }, 180);
                      }}
                      style={{ width: '100%', accentColor: 'var(--xplore-accent-cyan, #38BDF8)' }}
                    />
                    <div className="pm-tabular" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      <span>10m</span>
                      <span>60m</span>
                      <span>120m</span>
                      <span>180m</span>
                      <span>240m</span>
                    </div>
                  </div>

                  <div className="pm-bento-2">
                    <div className="pm-subcard">
                      <div className="pm-section-kicker">More Extensions</div>
                      <div className="pm-box-grid-2">
                        {(
                          [
                            { kind: 'plus_15', label: '+15 min' },
                            { kind: 'plus_30', label: '+30 min' },
                            { kind: 'plus_60', label: '+60 min' },
                            { kind: 'until_bedtime', label: 'Until bedtime' },
                          ] as const
                        ).map((ext) => (
                          <button
                            key={ext.kind}
                            type="button"
                            className="xploreos-pill-btn"
                            style={{ justifyContent: 'center' }}
                            onClick={() =>
                              void save(
                                `/api/kid/parent/children/${child.id}/extend`,
                                'POST',
                                { kind: ext.kind, source: 'parent_mode' },
                                `Extended ${child.displayName} (${ext.label}).`
                              )
                            }
                          >
                            {ext.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="pm-subcard">
                      <div className="pm-section-kicker">Device Bedtime Schedule</div>
                      <div className="pm-tabular" style={{ fontSize: 22, fontWeight: 750 }}>
                        {overview?.policies.bedtimeStart ?? '20:00'} – {overview?.policies.bedtimeEnd ?? '07:00'}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        {child.screenTime?.bedtimeActive
                          ? 'Bedtime window is currently active.'
                          : 'Device is within allowed daytime hours.'}
                      </div>
                    </div>
                  </div>
                </div>
              )
            ) : null}

            {/* ================================================================
                TILE 5: PIGGY BANK (Coins & Ledger | Quest Bounties — Mock 33)
               ================================================================ */}
            {activeCanonicalKey === 'piggy_bank' ? (
              !child ? (
                <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
              ) : currentSegment === 'coins_ledger' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Hero Balance */}
                  <div className="pm-subcard" style={{ gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <span className="pm-icon-sq accent-emerald">
                        <Coins size={19} />
                      </span>
                      <strong className="pm-tabular" style={{ fontSize: 34, lineHeight: 1.05 }}>
                        {child.balance ?? 0} Coins
                      </strong>
                      <span
                        style={{
                          ...tonePillStyle('ok'),
                          fontSize: 12,
                          fontWeight: 700,
                          padding: '3px 10px',
                          borderRadius: 999,
                        }}
                      >
                        {child.displayName}&apos;s Wallet
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      Earned in Learn apps &amp; Worksheets · Redeemed for Play sessions.
                    </div>
                  </div>

                  {/* 2x2 Quick Grant Coins directly above Live Transaction Ledger (Mock 33) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="pm-section-kicker">Quick Grant Coins</div>
                    <div data-testid="pm-piggy-grants-grid" className="pm-box-grid-2">
                      {(
                        [
                          { delta: 10, label: '+10 Coins' },
                          { delta: 15, label: '+15 Coins' },
                          { delta: 25, label: '+25 Coins' },
                        ] as const
                      ).map((g) => (
                        <button
                          key={g.delta}
                          type="button"
                          className="pm-box-btn"
                          style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 10 }}
                          onClick={() => void applyCoinGrant(g.delta, 'Quick Parent Grant')}
                        >
                          <span className="pm-icon-sq sm accent-emerald">
                            <Coins size={14} />
                          </span>
                          <strong className="pm-tabular" style={{ fontSize: 14.5 }}>{g.label}</strong>
                        </button>
                      ))}

                      <button
                        type="button"
                        data-testid="pm-piggy-deduct-5"
                        className="pm-box-btn"
                        style={{
                          minHeight: 54,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'flex-start',
                          gap: 10,
                          borderColor: 'rgba(244, 63, 94, 0.42)',
                        }}
                        onClick={() => void applyCoinGrant(-5, 'Parent Deduction')}
                      >
                        <span className="pm-icon-sq sm accent-rose">
                          <MinusCircle size={14} />
                        </span>
                        <strong className="pm-tabular" style={{ fontSize: 14.5, color: '#FB7185' }}>-5 Coins</strong>
                      </button>

                      <button
                        type="button"
                        data-testid="pm-piggy-custom-btn"
                        className={`pm-box-btn ${showCustomCoinBox ? 'active' : ''}`}
                        style={{
                          minHeight: 54,
                          gridColumn: '1 / -1',
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'flex-start',
                          gap: 10,
                        }}
                        onClick={() => setShowCustomCoinBox((v) => !v)}
                      >
                        <span className="pm-icon-sq sm accent-sky">
                          <Mic size={14} />
                        </span>
                        <strong style={{ fontSize: 14 }}>Custom + Voice Note</strong>
                      </button>
                    </div>

                    {showCustomCoinBox ? (
                      <form
                        className="pm-subcard"
                        onSubmit={(ev) => {
                          ev.preventDefault();
                          const parsed = Number.parseInt(customCoinDelta, 10);
                          if (!Number.isInteger(parsed) || parsed === 0) {
                            setError('Enter a non-zero integer coin amount (e.g., 15 or -10).');
                            return;
                          }
                          void applyCoinGrant(parsed, coinNote || 'Custom Parent Note');
                        }}
                      >
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <input
                            type="number"
                            className="pm-input"
                            style={{ width: 110 }}
                            value={customCoinDelta}
                            onChange={(ev) => setCustomCoinDelta(ev.target.value)}
                            aria-label="Custom coin amount"
                          />
                          <input
                            className="pm-input"
                            style={{ flex: 1, minWidth: 180 }}
                            value={coinNote}
                            onChange={(ev) => setCoinNote(ev.target.value)}
                            placeholder="Voice note or reason (e.g., Great reading today!)"
                          />
                          <button type="submit" className="xploreos-pill-btn xploreos-pill-green">
                            Apply
                          </button>
                        </div>
                      </form>
                    ) : null}
                  </div>

                  {/* Unified Live Transaction Ledger (same view — Mock 33) */}
                  <div data-testid="pm-piggy-ledger" className="pm-subcard" style={{ gap: 8 }}>
                    <div className="pm-section-kicker">Transaction Ledger</div>
                    {ledgerRows.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Recent coin rewards and Play redemptions appear here live as you grant or approve tasks.
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 6 }}>
                        {ledgerRows.slice(0, 12).map((row) => (
                          <div
                            key={row.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              padding: '8px 10px',
                              borderRadius: 10,
                              background: 'var(--xplore-surface-input, #171E2B)',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <strong
                                className="pm-tabular"
                                style={{
                                  minWidth: 46,
                                  color: row.delta >= 0 ? '#10B981' : '#FB7185',
                                }}
                              >
                                {row.delta >= 0 ? `+${row.delta}c` : `${row.delta}c`}
                              </strong>
                              <span style={{ fontSize: 13.5, fontWeight: 600 }}>{row.note}</span>
                            </div>
                            <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              {formatShortTime(row.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : currentSegment === 'reward_store' ? (
                /* Segment 2: Kid Reward Store Manager */
                <div data-testid="pm-reward-store" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Pending Kids' Tickets */}
                  <div className="pm-subcard" style={{ gap: 10 }}>
                    <div className="pm-section-kicker">
                      Claimed Reward Tickets ({storeRedemptions.filter((r) => r.status === 'pending').length})
                    </div>
                    {storeRedemptions.filter((r) => r.status === 'pending').length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        No pending reward tickets right now. When kids buy a toy, shopping trip, or outing in the Reward Store, their ticket shows up here.
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {storeRedemptions
                          .filter((r) => r.status === 'pending')
                          .map((r) => (
                            <div
                              key={r.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 10,
                                padding: '10px 12px',
                                borderRadius: 12,
                                border: '1px solid rgba(245, 158, 11, 0.45)',
                                background: 'rgba(245, 158, 11, 0.08)',
                                flexWrap: 'wrap',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <span style={{ fontSize: 22 }}>{r.itemIcon}</span>
                                <div>
                                  <div style={{ fontWeight: 750, fontSize: 14 }}>
                                    {r.itemTitle} <span style={{ color: '#F59E0B' }}>({r.priceCoins}c)</span>
                                  </div>
                                  <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                    <Ticket size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                                    {r.childName} · {formatShortTime(r.createdAt)}
                                  </div>
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className="xploreos-pill-btn xploreos-pill-green"
                                  style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                                  disabled={storeBusy}
                                  onClick={() => void handleResolveStoreRedemption(r, 'fulfill')}
                                >
                                  <Check size={12} /> Fulfilled
                                </button>
                                <button
                                  type="button"
                                  className="xploreos-pill-btn"
                                  style={{ minHeight: 34, padding: '4px 10px', fontSize: 12, color: '#FB7185' }}
                                  disabled={storeBusy}
                                  onClick={() => void handleResolveStoreRedemption(r, 'refund')}
                                >
                                  <RotateCcw size={12} /> Refund
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Add Custom Store Reward */}
                  <form className="pm-subcard" style={{ gap: 10 }} onSubmit={(ev) => void handleCreateStoreItem(ev)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <ShoppingBag size={16} color="#F59E0B" />
                      <div className="pm-section-kicker" style={{ margin: 0 }}>
                        Add Custom Real-World Reward
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {REWARD_STORE_QUICK_PRESETS.map((preset) => (
                        <button
                          key={preset.title}
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }}
                          onClick={() => {
                            setNewStoreTitle(preset.title);
                            setNewStoreDesc(preset.description);
                            setNewStorePrice(String(preset.priceCoins));
                            setNewStoreCategory(preset.category);
                            setNewStoreIcon(preset.icon);
                          }}
                        >
                          <span>{preset.icon}</span>
                          <span>{preset.title}</span>
                          <span style={{ opacity: 0.72 }}>{preset.priceCoins}c</span>
                        </button>
                      ))}
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <input
                        className="pm-input"
                        style={{ flex: '2 1 200px' }}
                        value={newStoreTitle}
                        onChange={(ev) => setNewStoreTitle(ev.target.value)}
                        placeholder="Reward name (e.g. Trip to Chuck E. Cheese, Go Shopping)"
                        maxLength={80}
                      />
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        className="pm-input"
                        style={{ width: 120 }}
                        value={newStorePrice}
                        onChange={(ev) => setNewStorePrice(ev.target.value)}
                        aria-label="Reward price in coins"
                      />
                      <select
                        className="pm-input"
                        style={{ width: 160 }}
                        value={newStoreCategory}
                        onChange={(ev) => setNewStoreCategory(ev.target.value as RewardStoreCategory)}
                      >
                        {REWARD_STORE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {REWARD_STORE_CATEGORY_META[cat].label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <input
                      className="pm-input"
                      value={newStoreDesc}
                      onChange={(ev) => setNewStoreDesc(ev.target.value)}
                      placeholder="Short note (optional, e.g. Pick out a real-world toy on Saturday!)"
                      maxLength={240}
                    />

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {REWARD_STORE_ICONS.map((ic) => (
                        <button
                          key={ic}
                          type="button"
                          className={`xploreos-pill-btn ${newStoreIcon === ic ? 'xploreos-pill-green' : ''}`}
                          style={{ minHeight: 34, minWidth: 36, padding: '4px 8px', fontSize: 16, justifyContent: 'center' }}
                          onClick={() => setNewStoreIcon(ic)}
                        >
                          {ic}
                        </button>
                      ))}
                    </div>

                    <button
                      type="submit"
                      data-testid="pm-store-add-btn"
                      disabled={storeBusy || !newStoreTitle.trim()}
                      className="xploreos-pill-btn xploreos-pill-green"
                      style={{ width: '100%', justifyContent: 'center', fontWeight: 750, minHeight: 42 }}
                    >
                      <Plus size={15} />
                      {storeBusy ? 'Adding…' : 'Add to Kid Reward Store'}
                    </button>
                  </form>

                  {/* Store Catalog */}
                  <div className="pm-subcard" style={{ gap: 8 }}>
                    <div className="pm-section-kicker">Kid Store Catalog ({storeItems.length})</div>
                    {storeItems.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        No store items yet. Add real-world toys or outings above!
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {storeItems.map((item) => {
                          if (editingStoreId === item.id) {
                            return (
                              <div
                                key={item.id}
                                style={{
                                  padding: 12,
                                  borderRadius: 12,
                                  background: 'var(--xplore-surface-input, #171E2B)',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 8,
                                }}
                              >
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                  <input
                                    className="pm-input"
                                    style={{ flex: '2 1 180px' }}
                                    value={editStoreTitle}
                                    onChange={(ev) => setEditStoreTitle(ev.target.value)}
                                  />
                                  <input
                                    type="number"
                                    min={1}
                                    max={100000}
                                    className="pm-input"
                                    style={{ width: 110 }}
                                    value={editStorePrice}
                                    onChange={(ev) => setEditStorePrice(ev.target.value)}
                                  />
                                  <select
                                    className="pm-input"
                                    value={editStoreCategory}
                                    onChange={(ev) => setEditStoreCategory(ev.target.value as RewardStoreCategory)}
                                  >
                                    {REWARD_STORE_CATEGORIES.map((cat) => (
                                      <option key={cat} value={cat}>
                                        {REWARD_STORE_CATEGORY_META[cat].label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <input
                                  className="pm-input"
                                  value={editStoreDesc}
                                  onChange={(ev) => setEditStoreDesc(ev.target.value)}
                                  placeholder="Description"
                                />
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  {REWARD_STORE_ICONS.map((ic) => (
                                    <button
                                      key={ic}
                                      type="button"
                                      className={`xploreos-pill-btn ${editStoreIcon === ic ? 'xploreos-pill-green' : ''}`}
                                      style={{ minHeight: 30, minWidth: 32, padding: '2px 6px', fontSize: 15 }}
                                      onClick={() => setEditStoreIcon(ic)}
                                    >
                                      {ic}
                                    </button>
                                  ))}
                                </div>
                                <div style={{ display: 'flex', gap: 8 }}>
                                  <button
                                    type="button"
                                    className="xploreos-pill-btn xploreos-pill-green"
                                    disabled={storeBusy}
                                    onClick={() => void handleSaveEditStoreItem(item.id)}
                                  >
                                    <Check size={13} /> Save
                                  </button>
                                  <button
                                    type="button"
                                    className="xploreos-pill-btn"
                                    onClick={() => setEditingStoreId(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div
                              key={item.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 10,
                                padding: '9px 12px',
                                borderRadius: 11,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                opacity: item.active ? 1 : 0.6,
                                flexWrap: 'wrap',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <span style={{ fontSize: 22 }}>{item.icon}</span>
                                <div>
                                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                                    {item.title}{' '}
                                    <span style={{ color: '#F59E0B', fontWeight: 750 }}>· {item.priceCoins} Coins</span>
                                    {!item.active ? (
                                      <span style={{ marginLeft: 6, fontSize: 11, opacity: 0.7 }}>(Hidden)</span>
                                    ) : null}
                                  </div>
                                  <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                    {REWARD_STORE_CATEGORY_META[item.category].shortLabel}
                                    {item.description ? ` · ${item.description}` : ''}
                                  </div>
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className="xploreos-pill-btn"
                                  style={{ minHeight: 32, padding: '4px 8px' }}
                                  disabled={storeBusy}
                                  title={item.active ? 'Hide item' : 'Show item'}
                                  onClick={() => void handleToggleStoreItemActive(item)}
                                >
                                  {item.active ? <EyeOff size={13} /> : <Eye size={13} />}
                                </button>
                                <button
                                  type="button"
                                  className="xploreos-pill-btn"
                                  style={{ minHeight: 32, padding: '4px 8px' }}
                                  disabled={storeBusy}
                                  title="Edit item"
                                  onClick={() => {
                                    setEditingStoreId(item.id);
                                    setEditStoreTitle(item.title);
                                    setEditStoreDesc(item.description);
                                    setEditStorePrice(String(item.priceCoins));
                                    setEditStoreCategory(item.category);
                                    setEditStoreIcon(item.icon);
                                  }}
                                >
                                  <Pencil size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="xploreos-pill-btn"
                                  style={{ minHeight: 32, padding: '4px 8px', color: '#FB7185' }}
                                  disabled={storeBusy}
                                  title="Delete item"
                                  onClick={() => void handleDeleteStoreItem(item)}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* Segment 3: Quest Bounties 3-step sender (Mock 33 right) */
                <div data-testid="pm-quest-bounties" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="pm-bento-3">
                    <div className="pm-step-badge active" style={{ justifyContent: 'center' }}>1. Choose Prompt or Chore</div>
                    <div className="pm-step-badge active" style={{ justifyContent: 'center' }}>2. Set +{questBountyCoins}c Bounty</div>
                    <div className="pm-step-badge active" style={{ justifyContent: 'center' }}>3. Send Postcard to {child.displayName}</div>
                  </div>

                  {/* Selected Quest Highlight Card */}
                  <div className="pm-subcard" style={{ borderColor: '#10B981', gap: 10 }}>
                    {customQuestMode ? (
                      <input
                        className="pm-input"
                        placeholder="Custom quest title (e.g., Practice piano 15 minutes)"
                        value={customQuestTitle}
                        onChange={(ev) => setCustomQuestTitle(ev.target.value)}
                      />
                    ) : (
                      <>
                        <div style={{ fontSize: 16, fontWeight: 750 }}>
                          {(QUEST_TEMPLATES.find((q) => q.id === selectedQuestId) ?? QUEST_TEMPLATES[0]).title} (+{questBountyCoins}c)
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          {(QUEST_TEMPLATES.find((q) => q.id === selectedQuestId) ?? QUEST_TEMPLATES[0]).detail}
                        </div>
                      </>
                    )}

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Bounty:</span>
                      {[10, 15, 25, 50].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          className={`xploreos-pill-btn ${questBountyCoins === amt ? 'xploreos-pill-green' : ''}`}
                          style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                          onClick={() => setQuestBountyCoins(amt)}
                        >
                          +{amt}c
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      data-testid="pm-send-quest-btn"
                      disabled={questBusy}
                      className="xploreos-pill-btn xploreos-pill-green"
                      style={{ width: '100%', justifyContent: 'center', fontWeight: 750, minHeight: 44 }}
                      onClick={() => void handleSendQuestToDesk()}
                    >
                      <Send size={15} />
                      {questBusy ? 'Sending…' : 'Send Quest to Desk'}
                    </button>
                  </div>

                  {/* Quick Templates */}
                  <div className="pm-subcard" style={{ gap: 8 }}>
                    <div className="pm-section-kicker">Quick Templates</div>
                    {QUEST_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        className={`pm-box-btn ${!customQuestMode && selectedQuestId === tpl.id ? 'active-ok' : ''}`}
                        style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                        onClick={() => {
                          setCustomQuestMode(false);
                          setSelectedQuestId(tpl.id);
                          setQuestBountyCoins(tpl.coins);
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: 13.5 }}>{tpl.title}</span>
                        <span className="pm-tabular" style={{ fontSize: 12.5, color: '#10B981', fontWeight: 750 }}>
                          +{tpl.coins}c
                        </span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`pm-box-btn ${customQuestMode ? 'active' : ''}`}
                      style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}
                      onClick={() => setCustomQuestMode(true)}
                    >
                      <Plus size={14} />
                      <span style={{ fontWeight: 700, fontSize: 13.5 }}>Create Custom Quest</span>
                    </button>
                  </div>
                </div>
              )
            ) : null}

            {/* ================================================================
                TILE 6: CLUBHOUSE MAIL (Hold Queue | Family Contacts — Mock 34)
               ================================================================ */}
            {activeCanonicalKey === 'clubhouse_mail' ? (
              currentSegment === 'hold_queue' ? (
                <div data-testid="pm-mail-hold-queue" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {!activeHeldMail ? (
                    <div className="pm-subcard" style={{ alignItems: 'center', padding: 26, textAlign: 'center' }}>
                      <CheckCircle2 size={28} color="#10B981" />
                      <strong style={{ fontSize: 15 }}>Hold Queue Clear</strong>
                      <span style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        No held mail is waiting for parent review.
                      </span>
                    </div>
                  ) : (
                    <div className="pm-subcard" style={{ borderColor: 'rgba(245, 158, 11, 0.5)', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ fontSize: 12, fontWeight: 750, color: '#F59E0B' }}>
                          {safeHoldIdx + 1} of {quarantinedList.length} Held
                        </span>
                        {quarantinedList.length > 1 ? (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="pm-icon-btn"
                              aria-label="Previous held message"
                              onClick={() => setHoldIndex((i) => (i - 1 + quarantinedList.length) % quarantinedList.length)}
                            >
                              <ChevronLeft size={14} />
                            </button>
                            <button
                              type="button"
                              className="pm-icon-btn"
                              aria-label="Next held message"
                              onClick={() => setHoldIndex((i) => (i + 1) % quarantinedList.length)}
                            >
                              <ChevronRight size={14} />
                            </button>
                          </div>
                        ) : null}
                      </div>

                      <div>
                        <div style={{ fontSize: 15.5, fontWeight: 750 }}>
                          {activeHeldMail.childName ? `${activeHeldMail.childName}: ` : ''}
                          {activeHeldMail.subjectPlain}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 3 }}>
                          {activeHeldMail.reason}
                        </div>
                      </div>

                      {!activeHeldMail.profileId && (overview?.children.length ?? 0) > 1 ? (
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                          <span>Deliver to</span>
                          <select
                            className="pm-input"
                            value={mailChild[activeHeldMail.id] ?? overview?.children[0]?.id ?? ''}
                            onChange={(event) =>
                              setMailChild((prev) => ({ ...prev, [activeHeldMail.id]: event.target.value }))
                            }
                          >
                            {overview?.children.map((explorer) => (
                              <option key={explorer.id} value={explorer.id}>
                                {explorer.displayName}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null}

                      {/* 3 Stacked Walkthrough Actions (Mock 34 left) */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <button
                          type="button"
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ justifyContent: 'center', fontWeight: 750 }}
                          onClick={() =>
                            void save(
                              `/api/kid/parent/mail/${activeHeldMail.id}`,
                              'POST',
                              {
                                action: 'approve_whitelist',
                                profileId: activeHeldMail.profileId || mailChild[activeHeldMail.id] || overview?.children[0]?.id,
                              },
                              'Approved and trusted sender.'
                            )
                          }
                        >
                          <Check size={15} />
                          Approve &amp; Trust Sender
                        </button>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ justifyContent: 'center' }}
                          onClick={() =>
                            void save(
                              `/api/kid/parent/mail/${activeHeldMail.id}`,
                              'POST',
                              {
                                action: 'approve_once',
                                profileId: activeHeldMail.profileId || mailChild[activeHeldMail.id] || overview?.children[0]?.id,
                              },
                              'Approved mail once.'
                            )
                          }
                        >
                          Approve Once
                        </button>
                        <button
                          type="button"
                          className="xploreos-pill-btn xploreos-pill-danger"
                          style={{ justifyContent: 'center' }}
                          onClick={() =>
                            void save(`/api/kid/parent/mail/${activeHeldMail.id}`, 'POST', { action: 'block' }, 'Blocked mail.')
                          }
                        >
                          Block
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Segment 2: Family Contacts with inline Allow Links / Allow Media / Auto-Approve toggles */
                <div data-testid="pm-mail-family-contacts" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span className="pm-section-kicker">Contact Rules &amp; Settings ({familyContacts.length})</span>
                    <button
                      type="button"
                      className="xploreos-pill-btn"
                      style={{ minHeight: 34, padding: '5px 11px', fontSize: 12 }}
                      onClick={() => setShowAddContact((v) => !v)}
                    >
                      <UserPlus size={13} /> Add Contact
                    </button>
                  </div>

                  {showAddContact ? (
                    <form
                      className="pm-subcard"
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        const name = newContactName.trim();
                        const email = newContactEmail.trim();
                        if (!name || !email.includes('@')) {
                          setError('Enter a contact name and valid email address.');
                          return;
                        }
                        const created: MailContact = {
                          id: `contact-${Date.now()}`,
                          displayName: name,
                          emailAddress: email,
                          avatarUrl: '/assets/avatar-grandma.jpg',
                          alwaysReviewInbound: false,
                          alwaysReviewOutbound: false,
                          maxOutboundPerHour: 3,
                        };
                        setFamilyContacts((prev) => [...prev, created]);
                        setNewContactName('');
                        setNewContactEmail('');
                        setShowAddContact(false);
                        setStatusNote(`Added ${name} to Family Contacts.`);
                      }}
                    >
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input
                          className="pm-input"
                          placeholder="Display name (e.g., Aunt Sarah)"
                          value={newContactName}
                          onChange={(ev) => setNewContactName(ev.target.value)}
                          style={{ flex: 1, minWidth: 160 }}
                        />
                        <input
                          className="pm-input"
                          placeholder="Email address"
                          value={newContactEmail}
                          onChange={(ev) => setNewContactEmail(ev.target.value)}
                          style={{ flex: 1, minWidth: 180 }}
                        />
                        <button type="submit" className="xploreos-pill-btn xploreos-pill-green">
                          Save Contact
                        </button>
                      </div>
                    </form>
                  ) : null}

                  <div style={{ display: 'grid', gap: 10 }}>
                    {familyContacts.map((contact) => {
                      const rule: ContactRuleState = contactRules[contact.id] ?? {
                        allowLinks: false,
                        allowMedia: true,
                        autoApprove: !contact.alwaysReviewInbound,
                      };
                      const toggleRule = (field: keyof ContactRuleState) => {
                        const next = { ...rule, [field]: !rule[field] };
                        setContactRules((prev) => ({ ...prev, [contact.id]: next }));
                        setStatusNote(`Updated ${contact.displayName}'s mail rules.`);
                      };
                      return (
                        <div key={contact.id} className="pm-subcard" style={{ gap: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                            <div>
                              <div style={{ fontSize: 14.5, fontWeight: 750 }}>{contact.displayName}</div>
                              <div className="pm-mono" style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                {contact.emailAddress}
                              </div>
                            </div>
                            <span style={{ ...tonePillStyle('ok'), fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999 }}>
                              Family Circle
                            </span>
                          </div>

                          <div className="pm-bento-3">
                            <button
                              type="button"
                              className="pm-box-btn"
                              style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 4 }}
                              onClick={() => toggleRule('allowLinks')}
                            >
                              <span style={{ fontSize: 11.5, fontWeight: 700 }}>Allow Links</span>
                              <span style={{ ...tonePillStyle(rule.allowLinks ? 'ok' : 'neutral'), fontSize: 11, fontWeight: 750, padding: '2px 9px', borderRadius: 999 }}>
                                {rule.allowLinks ? 'YES' : 'NO'}
                              </span>
                            </button>
                            <button
                              type="button"
                              className="pm-box-btn"
                              style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 4 }}
                              onClick={() => toggleRule('allowMedia')}
                            >
                              <span style={{ fontSize: 11.5, fontWeight: 700 }}>Allow Media</span>
                              <span style={{ ...tonePillStyle(rule.allowMedia ? 'ok' : 'neutral'), fontSize: 11, fontWeight: 750, padding: '2px 9px', borderRadius: 999 }}>
                                {rule.allowMedia ? 'YES' : 'NO'}
                              </span>
                            </button>
                            <button
                              type="button"
                              className="pm-box-btn"
                              style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 4 }}
                              onClick={() => toggleRule('autoApprove')}
                            >
                              <span style={{ fontSize: 11.5, fontWeight: 700 }}>Auto-Approve</span>
                              <span style={{ ...tonePillStyle(rule.autoApprove ? 'ok' : 'neutral'), fontSize: 11, fontWeight: 750, padding: '2px 9px', borderRadius: 999 }}>
                                {rule.autoApprove ? 'ON' : 'OFF'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            ) : null}

            {/* ================================================================
                TILE 7: THEME & KEYS (Look & Guide | Grade & Input — Mock 34)
               ================================================================ */}
            {activeCanonicalKey === 'theme_keys' ? (
              !child ? (
                <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
              ) : currentSegment === 'look_guide' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* 2x2 Visual Theme Grid (Mock 34 middle) */}
                  <div className="pm-subcard" style={{ gap: 10 }}>
                    <div className="pm-section-kicker">Visual Theme</div>
                    <div className="pm-box-grid-2">
                      {VISUAL_THEMES.map((vt) => {
                        const meta = VISUAL_THEME_META[vt];
                        const sw = meta.previewPalette;
                        const selected = activeVisualTheme === vt;
                        return (
                          <button
                            key={vt}
                            type="button"
                            data-testid={`parent-visual-theme-${vt}`}
                            aria-pressed={selected}
                            className={`pm-box-btn ${selected ? 'active-ok' : ''}`}
                            onClick={() =>
                              void save(
                                `/api/kid/parent/children/${child.id}`,
                                'PATCH',
                                { visualTheme: vt },
                                `${child.displayName}’s visual theme set to ${meta.label}.`
                              )
                            }
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                              <div style={{ display: 'flex', gap: 5 }}>
                                {[sw.canvas, sw.chrome, sw.window, sw.accent].map((hex, i) => (
                                  <span
                                    key={i}
                                    style={{
                                      width: 12,
                                      height: 12,
                                      borderRadius: '50%',
                                      background: hex,
                                      border: '1px solid rgba(128,128,128,0.4)',
                                    }}
                                  />
                                ))}
                              </div>
                              {selected ? (
                                <span style={{ ...tonePillStyle('ok'), fontSize: 10.5, fontWeight: 750, padding: '2px 7px', borderRadius: 999 }}>
                                  ✓ Active
                                </span>
                              ) : null}
                            </div>
                            <div style={{ fontSize: 14, fontWeight: 750 }}>{meta.label}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>{meta.tagline}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 3-Col Animal Guide Cards (Tumble, Wren, Juniper — Mock 34 middle) */}
                  <div className="pm-subcard" style={{ gap: 10 }}>
                    <div className="pm-section-kicker">Animal Guide</div>
                    <div className="pm-bento-3">
                      {ANIMAL_GUIDE_CARDS.map((guide) => {
                        const currentGuide = typingSkills.guideId || resolveAvatarGuideId(child.avatarUrl);
                        const selected = currentGuide === guide.id;
                        const matchingProfileAvatar = PROFILE_AVATARS.find((a) => a.guideId === guide.id);
                        return (
                          <button
                            key={guide.id}
                            type="button"
                            data-testid={`pm-guide-${guide.id}`}
                            aria-pressed={selected}
                            className={`pm-box-btn ${selected ? 'active-ok' : ''}`}
                            style={{ alignItems: 'center', textAlign: 'center', padding: 14 }}
                            onClick={() => {
                              void parentJson(token, `/api/kid/parent/learning/${child.id}`, 'PUT', { guideId: guide.id });
                              setTypingSkills((prev) => ({ ...prev, guideId: guide.id }));
                              if (matchingProfileAvatar) {
                                void save(
                                  `/api/kid/parent/children/${child.id}`,
                                  'PATCH',
                                  { avatarUrl: matchingProfileAvatar.url },
                                  `${child.displayName}'s Animal Guide set to ${guide.label}.`
                                );
                              } else {
                                setStatusNote(`${child.displayName}'s Animal Guide set to ${guide.label}.`);
                              }
                            }}
                          >
                            <GuideSpriteAvatar
                              guideId={guide.id}
                              size={56}
                              radius={12}
                              animation={selected ? 'cheer' : 'idle'}
                              waveOnHover
                            />
                            <div style={{ fontSize: 14, fontWeight: 750 }}>{guide.label}</div>
                            {selected ? (
                              <span style={{ ...tonePillStyle('ok'), fontSize: 10.5, fontWeight: 750, padding: '2px 8px', borderRadius: 999 }}>
                                ✓ Active
                              </span>
                            ) : (
                              <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>{guide.role}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mac Keys & Right Cmd Voice Toggle (Mock 34 bottom) */}
                  <div className="pm-subcard">
                    <div className="pm-section-kicker">Mac Keys &amp; Voice</div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Keyboard size={18} color="var(--xplore-accent-cyan, #38BDF8)" />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 750 }}>
                            Mac Keys · {child.macKeyboardMode !== false ? 'ON' : 'OFF'} / Right Cmd Voice
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
                            Maps ⌘+C/V/X/Z/A &amp; ⌘+Arrows; hold Right ⌘ to dictate answers or speak to Compass.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        data-testid="parent-mac-keyboard-toggle"
                        aria-checked={child.macKeyboardMode !== false}
                        className={`pm-switch ${child.macKeyboardMode !== false ? 'on' : ''}`}
                        onClick={() => {
                          const nextMode = !(child.macKeyboardMode !== false);
                          void save(
                            `/api/kid/parent/children/${child.id}`,
                            'PATCH',
                            { macKeyboardMode: nextMode },
                            `Mac Keys & Right Cmd Voice ${nextMode ? 'enabled' : 'disabled'} for ${child.displayName}.`
                          );
                        }}
                      >
                        <span className="pm-switch-knob" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* Segment 2: Grade & Input (Age Tier, Subject Grades, Dictation, Gamepads) */
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="pm-subcard">
                    <div className="pm-section-kicker">Age Tier &amp; Desktop Density</div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {AGE_THEMES.map((theme) => (
                        <button
                          key={theme}
                          type="button"
                          data-testid={`parent-theme-${theme}`}
                          className={`xploreos-pill-btn ${child.theme === theme ? 'xploreos-pill-green' : ''}`}
                          onClick={() =>
                            void save(
                              `/api/kid/parent/children/${child.id}`,
                              'PATCH',
                              { theme },
                              `${child.displayName} set to ${THEME_TOKENS[theme].label}.`
                            )
                          }
                        >
                          {THEME_TOKENS[theme].label} ({THEME_TOKENS[theme].ages})
                        </button>
                      ))}
                    </div>
                    <div
                      data-testid="parent-theme-preview"
                      style={{
                        ...themeCssVars(previewTheme, activeVisualTheme),
                        background: VISUAL_THEME_META[activeVisualTheme].previewPalette.window,
                        color: VISUAL_THEME_META[activeVisualTheme].previewPalette.ink,
                        border: `1px solid ${VISUAL_THEME_META[activeVisualTheme].previewPalette.border}`,
                        borderRadius: tokens.radius.card,
                        padding: tokens.space.pad,
                      }}
                    >
                      <strong style={{ fontSize: tokens.type.title }}>{tokens.label}</strong>
                      <div style={{ fontSize: tokens.type.body, color: VISUAL_THEME_META[activeVisualTheme].previewPalette.inkMuted, marginTop: 4 }}>
                        {tokens.blurb}
                      </div>
                    </div>
                  </div>

                  {/* Subject Grades */}
                  <div className="pm-subcard">
                    <div className="pm-section-kicker">Subject Grade Levels ({child.displayName})</div>
                    <div className="pm-box-grid-2">
                      {(['math', 'reading', 'writing', 'science'] as const).map((subj) => (
                        <label
                          key={subj}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 12px',
                            borderRadius: 10,
                            background: 'var(--xplore-surface-input, #171E2B)',
                            fontSize: 13,
                            fontWeight: 700,
                            textTransform: 'capitalize',
                          }}
                        >
                          <span>{subj}</span>
                          <select
                            className="pm-input"
                            style={{ minHeight: 34, padding: '4px 10px' }}
                            value={typingSkills.grades[subj] ?? '1'}
                            onChange={(ev) => {
                              const nextGrades = { ...typingSkills.grades, [subj]: ev.target.value };
                              setTypingSkills((prev) => ({ ...prev, grades: nextGrades }));
                              void parentJson(token, `/api/kid/parent/learning/${child.id}`, 'PUT', { grades: nextGrades });
                              setStatusNote(`Set ${child.displayName}'s ${subj} level to Grade ${ev.target.value}.`);
                            }}
                          >
                            <option value="K">Kindergarten</option>
                            <option value="1">Grade 1</option>
                            <option value="2">Grade 2</option>
                            <option value="3">Grade 3</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Explorer Accounts (Remove Account) */}
                  <div className="pm-subcard" data-testid="pm-explorer-accounts">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Users size={15} color="var(--xplore-accent-cyan, #38BDF8)" />
                        <div className="pm-section-kicker" style={{ margin: 0 }}>
                          Explorer Accounts ({overview?.children.length ?? 0})
                        </div>
                      </div>
                      <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        At least one explorer account must stay
                      </span>
                    </div>

                    <div style={{ display: 'grid', gap: 8 }}>
                      {(overview?.children ?? []).map((explorer) => {
                        const isSelected = explorer.id === child.id;
                        const canDelete = (overview?.children.length ?? 0) > 1;
                        const isConfirming = confirmRemoveChildId === explorer.id;
                        const isRemoving = removeChildBusyId === explorer.id;
                        return (
                          <div
                            key={explorer.id}
                            data-testid={`pm-account-row-${explorer.id}`}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              padding: '9px 12px',
                              borderRadius: 11,
                              background: 'var(--xplore-surface-input, #171E2B)',
                              flexWrap: 'wrap',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <GuideSpriteAvatar
                                avatarUrl={explorer.avatarUrl}
                                size={32}
                                radius={9}
                                animation={isSelected ? 'wave' : 'idle'}
                                waveOnHover
                              />
                              <div>
                                <div style={{ fontSize: 14, fontWeight: 750 }}>
                                  {explorer.displayName}
                                  {isSelected ? (
                                    <span style={{ marginLeft: 6, fontSize: 11, color: '#10B981' }}>· Selected</span>
                                  ) : null}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  {ageTierShortLabel(explorer.theme)} · {explorer.balance ?? 0} Coins · {explorer.dailyLimitMinutes}m/day
                                </div>
                              </div>
                            </div>

                            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                              {isConfirming ? (
                                <>
                                  <button
                                    type="button"
                                    data-testid={`pm-confirm-remove-${explorer.id}`}
                                    className="xploreos-pill-btn"
                                    style={{
                                      minHeight: 34,
                                      padding: '4px 10px',
                                      fontSize: 12,
                                      background: 'rgba(239, 68, 68, 0.2)',
                                      borderColor: 'rgba(239, 68, 68, 0.55)',
                                      color: '#FCA5A5',
                                      fontWeight: 750,
                                    }}
                                    disabled={isRemoving}
                                    onClick={() => void handleRemoveExplorerAccount(explorer.id, explorer.displayName)}
                                  >
                                    {isRemoving ? 'Removing…' : 'Confirm Remove'}
                                  </button>
                                  <button
                                    type="button"
                                    className="xploreos-pill-btn"
                                    style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                                    disabled={isRemoving}
                                    onClick={() => setConfirmRemoveChildId(null)}
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  data-testid={`pm-remove-account-${explorer.id}`}
                                  className="xploreos-pill-btn"
                                  style={{
                                    minHeight: 34,
                                    padding: '4px 10px',
                                    fontSize: 12,
                                    color: canDelete ? '#FB7185' : 'var(--xplore-text-muted, #9CA3AF)',
                                    opacity: canDelete ? 1 : 0.5,
                                  }}
                                  disabled={!canDelete}
                                  title={
                                    canDelete
                                      ? `Remove ${explorer.displayName}'s account`
                                      : 'Add another explorer before removing the last account'
                                  }
                                  onClick={() => setConfirmRemoveChildId(explorer.id)}
                                >
                                  <Trash2 size={12} />
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Dictation & Bluetooth Gamepads */}
                  <div className="pm-bento-2">
                    <div className="pm-subcard">
                      <div className="pm-section-kicker">Voice Dictation (Moonshine STT)</div>
                      <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                        Hotkey: {overview?.policies.dictationHotkey ?? 'Right ⌘'} · Mode: {overview?.policies.dictationMode ?? 'Hold / Toggle'}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Offline on-device speech-to-text for XplorePreview boxes, Xplore Docs, and Ask Compass.
                      </div>
                    </div>

                    <div className="pm-subcard">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div className="pm-section-kicker">Gamepads &amp; Bluetooth</div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            disabled={gamepadsBusy}
                            className="xploreos-pill-btn"
                            style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                            onClick={() => {
                              setGamepadsBusy(true);
                              void setBluetoothPower(!(gamepadsState?.bluetoothPowered ?? true)).then((res) => {
                                if (res.gamepads) setGamepadsState(res.gamepads);
                                setGamepadsBusy(false);
                              });
                            }}
                          >
                            <Bluetooth size={12} />
                            {gamepadsState?.bluetoothPowered === false ? 'BT OFF' : 'BT ON'}
                          </button>
                          <button
                            type="button"
                            disabled={gamepadsBusy}
                            className="xploreos-pill-btn xploreos-pill-blue"
                            style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                            onClick={() => {
                              setGamepadsBusy(true);
                              void scanBluetoothGamepads('start').then((res) => {
                                if (res.gamepads) setGamepadsState(res.gamepads);
                                setStatusNote('Scanning for Bluetooth gamepads…');
                                setGamepadsBusy(false);
                              });
                            }}
                          >
                            Scan
                          </button>
                        </div>
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        {gamepadsState && gamepadsState.connectedCount > 0
                          ? `${gamepadsState.connectedCount} controller(s) connected.`
                          : 'Plug in USB controller or click Scan to pair a Bluetooth gamepad.'}
                      </div>
                    </div>
                  </div>
                </div>
              )
            ) : null}

            {/* ================================================================
                TILE 8: MAC & TAILSCALE (Hardware & Fans | Remote Access | Logs & CLI)
               ================================================================ */}
            {activeCanonicalKey === 'mac_tailscale' ? (
              <div data-testid="parent-mac-fan-workspace" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {currentSegment === 'hardware_fans' ? (
                  <>
                    {/* Hardware Sliders: Sound + Display (Mock 34 right) */}
                    <div className="pm-subcard" style={{ gap: 12 }}>
                      <div className="pm-section-kicker">Hardware Controls</div>
                      <div className="pm-bento-2">
                        <div style={{ display: 'grid', gap: 6 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <Volume2 size={14} /> Sound
                            </span>
                            <span className="pm-tabular">{effectiveControls?.volumePercent ?? 60}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={effectiveControls?.volumePercent ?? 60}
                            onChange={(ev) => {
                              const next = Number(ev.target.value);
                              setControlsFallback((prev) => (prev ? { ...prev, volumePercent: next } : prev));
                              void updateVolumeControl({ volumePercent: next }).then((r) => {
                                if (r.controls) setControlsFallback(r.controls);
                              });
                            }}
                            style={{ width: '100%', accentColor: '#10B981' }}
                          />
                        </div>

                        <div style={{ display: 'grid', gap: 6 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <Sun size={14} /> Display
                            </span>
                            <span className="pm-tabular">{effectiveControls?.brightnessPercent ?? 75}%</span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={100}
                            value={effectiveControls?.brightnessPercent ?? 75}
                            onChange={(ev) => {
                              const next = Number(ev.target.value);
                              setControlsFallback((prev) => (prev ? { ...prev, brightnessPercent: next } : prev));
                              void updateBrightnessControl({ brightnessPercent: next }).then((r) => {
                                if (r.controls) setControlsFallback(r.controls);
                              });
                            }}
                            style={{ width: '100%', accentColor: '#F59E0B' }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Thermal & Fan Control */}
                    <div className="pm-subcard" style={{ gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Thermometer size={17} color="var(--xplore-accent-cyan, #38BDF8)" />
                          <strong style={{ fontSize: 14.5 }}>Thermal &amp; Fan Control</strong>
                        </div>
                        <span style={{ ...tonePillStyle(effectiveThermal.fanControlActive ? 'ok' : 'neutral'), fontSize: 11.5, fontWeight: 700, padding: '2px 9px', borderRadius: 999 }}>
                          {effectiveThermal.fanControlActive ? 'Fan Control Active' : 'System Auto Fan'}
                        </span>
                      </div>

                      <div className="pm-bento-3">
                        <div style={{ padding: 11, borderRadius: 11, background: 'var(--xplore-surface-input, #171E2B)' }}>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>CPU Temp</div>
                          <div data-testid="parent-thermal-cpu-temp" className="pm-mono" style={{ fontSize: 24, fontWeight: 750, color: tempColor(liveCpuTempC) }}>
                            {liveCpuTempC !== null ? `${Math.round(liveCpuTempC)}°C` : '—'}
                          </div>
                        </div>
                        <div style={{ padding: 11, borderRadius: 11, background: 'var(--xplore-surface-input, #171E2B)' }}>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Fan Speed</div>
                          <div data-testid="parent-thermal-fan-rpm" className="pm-mono" style={{ fontSize: 24, fontWeight: 750 }}>
                            {primaryFanRpm !== null ? `${primaryFanRpm} RPM` : 'Auto'}
                          </div>
                        </div>
                        <div style={{ padding: 11, borderRadius: 11, background: 'var(--xplore-surface-input, #171E2B)' }}>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Load &amp; RAM</div>
                          <div className="pm-tabular" style={{ fontSize: 14, fontWeight: 750, marginTop: 4 }}>
                            {effectiveTelemetry
                              ? `CPU ${Math.round(effectiveTelemetry.cpuLoadPercent)}% · RAM ${Math.round(
                                  (effectiveTelemetry.memoryUsedMb / Math.max(1, effectiveTelemetry.memoryTotalMb)) * 100
                                )}%`
                              : 'XploreOS Mac'}
                          </div>
                        </div>
                      </div>

                      <div className="pm-bento-3">
                        {THERMAL_PROFILES.map((item) => {
                          const active = effectiveThermal.thermalProfile === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              data-testid={`parent-thermal-${item.id}`}
                              aria-pressed={active}
                              disabled={thermalBusy !== null}
                              className={`pm-box-btn ${active ? 'active-ok' : ''}`}
                              onClick={() => void handleSelectThermalProfile(item.id)}
                            >
                              <strong style={{ fontSize: 14 }}>{thermalBusy === item.id ? `${item.label}…` : item.label}</strong>
                              <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>{item.floor}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Printers & Drivers Card */}
                    <div
                      className="pm-subcard"
                      data-testid="parentmode-printers-card"
                      style={{ gap: 10 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Printer size={17} color="var(--xplore-accent-cyan, #38BDF8)" />
                          <strong style={{ fontSize: 14.5 }}>Printers &amp; Drivers</strong>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              ...tonePillStyle(printersStatus?.cupsActive ? 'ok' : 'warn'),
                              fontSize: 11.5,
                              fontWeight: 700,
                              padding: '2px 9px',
                              borderRadius: 999,
                            }}
                          >
                            {printersStatus?.cupsActive ? 'CUPS Active' : 'Stopped'}
                          </span>
                          <button
                            type="button"
                            className="pm-icon-btn"
                            aria-label="Refresh printers"
                            onClick={() => void loadPrinters()}
                          >
                            <RefreshCw size={13} />
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {(printersStatus?.driversReady && printersStatus.driversReady.length > 0
                          ? printersStatus.driversReady
                          : ['IPP Everywhere', 'Gutenprint', 'HPLIP', 'Brother brlaser', 'IPP-USB']
                        ).map((drv) => (
                          <span
                            key={drv}
                            style={{
                              ...tonePillStyle('neutral'),
                              fontSize: 11,
                              padding: '2px 8px',
                              borderRadius: 999,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <CheckCircle2 size={11} color="#10B981" />
                            {drv}
                          </span>
                        ))}
                      </div>

                      {printersStatus && printersStatus.printers.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {printersStatus.printers.map((p) => {
                            const isDef = p.isDefault || printersStatus.defaultPrinter === p.name;
                            return (
                              <div
                                key={p.name}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                  padding: '8px 10px',
                                  borderRadius: 10,
                                  background: 'var(--xplore-surface-input, #171E2B)',
                                  border: isDef
                                    ? '1px solid rgba(16, 185, 129, 0.45)'
                                    : '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                }}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <strong style={{ fontSize: 13 }}>{p.name}</strong>
                                    {isDef ? (
                                      <span style={{ ...tonePillStyle('ok'), fontSize: 10.5, fontWeight: 700, padding: '1px 7px', borderRadius: 999 }}>
                                        Default
                                      </span>
                                    ) : null}
                                  </div>
                                  {p.description || p.uri ? (
                                    <div className="pm-mono" style={{ fontSize: 11, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                      {p.description || p.uri}
                                    </div>
                                  ) : null}
                                </div>
                                {!isDef ? (
                                  <button
                                    type="button"
                                    disabled={printersBusy !== null}
                                    className="xploreos-pill-btn"
                                    style={{ fontSize: 11.5, padding: '5px 10px' }}
                                    onClick={() => {
                                      setPrintersBusy(`def:${p.name}`);
                                      void parentJson(token, '/api/kid/parent/printers/default', 'POST', {
                                        name: p.name,
                                      })
                                        .then((res) => {
                                          if (res.ok) {
                                            setStatusNote(`${p.name} set as default printer.`);
                                            void loadPrinters();
                                          } else {
                                            setError(res.error ?? 'Failed to set default printer');
                                          }
                                        })
                                        .finally(() => setPrintersBusy(null));
                                    }}
                                  >
                                    Set Default
                                  </button>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          No CUPS printers configured yet. Click Auto-Setup Printer to add LAN/USB printers.
                        </div>
                      )}

                      {printersStatus && printersStatus.discovered.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div className="pm-section-kicker">Discovered Printers</div>
                          {printersStatus.discovered.map((d) => (
                            <div
                              key={d.uri}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                padding: '8px 10px',
                                borderRadius: 10,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <strong style={{ fontSize: 12.5 }}>{d.label}</strong>
                                <div className="pm-mono" style={{ fontSize: 10.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  {d.uri}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={printersBusy !== null}
                                className="xploreos-pill-btn xploreos-pill-green"
                                style={{ fontSize: 11.5, padding: '5px 10px' }}
                                onClick={() => {
                                  setPrintersBusy(`add:${d.uri}`);
                                  void parentJson(token, '/api/kid/parent/printers/setup', 'POST', {
                                    uri: d.uri,
                                    name: d.suggestedName,
                                  })
                                    .then((res) => {
                                      if (res.ok) {
                                        setStatusNote(`Configured printer ${d.label}.`);
                                        void loadPrinters();
                                      } else {
                                        setError(res.error ?? 'Failed to add printer');
                                      }
                                    })
                                    .finally(() => setPrintersBusy(null));
                                }}
                              >
                                <Plus size={12} /> Add Printer
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      <div className="pm-box-grid-2">
                        <button
                          type="button"
                          data-testid="parentmode-printers-autosetup-btn"
                          disabled={printersBusy !== null}
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ minHeight: 44, justifyContent: 'center' }}
                          onClick={() => {
                            setPrintersBusy('auto');
                            void parentJson(token, '/api/kid/parent/printers/setup', 'POST', {})
                              .then((res) => {
                                if (res.ok) {
                                  const configured = Array.isArray(res.json.configured)
                                    ? (res.json.configured as string[])
                                    : [];
                                  setStatusNote(
                                    configured.length > 0
                                      ? `Configured ${configured.join(', ')}.`
                                      : 'Printer auto-setup complete.'
                                  );
                                  void loadPrinters();
                                } else {
                                  setError(res.error ?? 'Printer auto-setup failed');
                                }
                              })
                              .finally(() => setPrintersBusy(null));
                          }}
                        >
                          <Sparkles size={14} />
                          {printersBusy === 'auto' ? 'Scanning…' : 'Auto-Setup Printer'}
                        </button>

                        <button
                          type="button"
                          data-testid="parentmode-printers-testpage-btn"
                          disabled={printersBusy !== null || !printersStatus?.printers.length}
                          className="xploreos-pill-btn"
                          style={{ minHeight: 44, justifyContent: 'center' }}
                          onClick={() => {
                            setPrintersBusy('test');
                            void parentJson(token, '/api/kid/parent/printers/test-page', 'POST', {
                              ...(printersStatus?.defaultPrinter
                                ? { printer: printersStatus.defaultPrinter }
                                : {}),
                            })
                              .then((res) => {
                                if (res.ok) {
                                  setStatusNote(
                                    `Test page queued on ${String(res.json.printer ?? 'default printer')}.`
                                  );
                                } else {
                                  setError(res.error ?? 'Could not print test page');
                                }
                              })
                              .finally(() => setPrintersBusy(null));
                          }}
                        >
                          <Wrench size={14} />
                          {printersBusy === 'test' ? 'Sending…' : 'Print Test Page'}
                        </button>
                      </div>
                    </div>

                    {/* Local On-Mac Wi-Fi Manager */}
                    <div className="pm-subcard" style={{ gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {effectiveControls?.wifiEnabled === false ? (
                            <WifiOff size={17} color="#F59E0B" />
                          ) : (
                            <Wifi size={17} color="#10B981" />
                          )}
                          <strong style={{ fontSize: 14.5 }}>Wi-Fi Manager</strong>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            disabled={wifiToggling}
                            aria-pressed={effectiveControls?.wifiEnabled !== false}
                            className={`xploreos-pill-btn ${effectiveControls?.wifiEnabled === false ? 'xploreos-pill-amber' : 'xploreos-pill-green'}`}
                            style={{ fontSize: 12, padding: '5px 10px' }}
                            onClick={() => void runWifiToggle(!(effectiveControls?.wifiEnabled ?? true))}
                          >
                            {effectiveControls?.wifiEnabled === false ? 'Wi-Fi: OFF' : 'Wi-Fi: ON'}
                          </button>
                          <button
                            type="button"
                            data-testid="parent-wifi-scan-btn"
                            disabled={wifiScanning}
                            className="xploreos-pill-btn xploreos-pill-blue"
                            style={{ fontSize: 12, padding: '5px 10px' }}
                            onClick={() => void runWifiScan()}
                          >
                            <RefreshCw size={12} />
                            {wifiScanning ? 'Scanning…' : 'Scan Wi-Fi'}
                          </button>
                        </div>
                      </div>

                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Current:{' '}
                        <strong style={{ color: 'var(--xplore-text-primary, #F3F4F6)' }}>
                          {effectiveControls?.wifiConnected && effectiveControls?.wifiSsid
                            ? `${effectiveControls.wifiSsid} (${effectiveControls.wifiSignal}%)`
                            : effectiveTelemetry?.wifiSsid ?? 'Not connected'}
                        </strong>
                      </div>

                      {wifiNeedsPin ? (
                        <form
                          onSubmit={(event) => void handleConfirmWifiPin(event)}
                          style={{
                            display: 'flex',
                            gap: 6,
                            alignItems: 'center',
                            padding: 10,
                            borderRadius: 10,
                            background: 'rgba(245, 158, 11, 0.12)',
                            border: '1px solid rgba(245, 158, 11, 0.36)',
                          }}
                        >
                          <input
                            type="password"
                            inputMode="numeric"
                            value={wifiPin}
                            onChange={(event) => setWifiPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
                            placeholder="Confirm Parent PIN"
                            aria-label="Confirm Parent PIN for Wi-Fi"
                            className="pm-input"
                            style={{ flex: 1, minWidth: 120 }}
                          />
                          <button type="submit" className="xploreos-pill-btn xploreos-pill-green">
                            Continue
                          </button>
                        </form>
                      ) : null}

                      {wifiNetworks.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                          {wifiNetworks.map((net) => {
                            const isConnected = net.active || net.ssid === effectiveControls?.wifiSsid;
                            const isSelected = selectedSsid === net.ssid;
                            return (
                              <div
                                key={net.ssid}
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 6,
                                  padding: '7px 10px',
                                  borderRadius: 10,
                                  background: 'var(--xplore-surface-input, #171E2B)',
                                  border: isConnected
                                    ? '1px solid rgba(16, 185, 129, 0.45)'
                                    : isSelected
                                      ? '1px solid var(--xplore-accent-cyan, #38BDF8)'
                                      : '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                }}
                              >
                                <button
                                  type="button"
                                  className="pm-wifi-row-btn"
                                  onClick={() => {
                                    if (isConnected) return;
                                    setSelectedSsid((prev) => (prev === net.ssid ? null : net.ssid));
                                    setWifiPassword('');
                                  }}
                                >
                                  <span style={{ fontSize: 13, fontWeight: 650 }}>{net.ssid}</span>
                                  <span className="pm-tabular" style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                    {isConnected ? 'Connected · ' : ''}
                                    {net.signal}% · {net.security}
                                  </span>
                                </button>

                                {isSelected && !isConnected ? (
                                  <div style={{ display: 'flex', gap: 6 }}>
                                    <input
                                      type="password"
                                      value={wifiPassword}
                                      onChange={(event) => setWifiPassword(event.target.value)}
                                      placeholder="Wi-Fi password"
                                      className="pm-input"
                                      style={{ flex: 1 }}
                                    />
                                    <button
                                      type="button"
                                      disabled={wifiConnectingSsid === net.ssid}
                                      className="xploreos-pill-btn xploreos-pill-green"
                                      onClick={() => void runWifiConnect(net.ssid, wifiPassword)}
                                    >
                                      {wifiConnectingSsid === net.ssid ? 'Joining…' : 'Connect'}
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : null}

                      <div>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ fontSize: 12, padding: '5px 10px' }}
                          onClick={() => setShowManualWifi((prev) => !prev)}
                        >
                          {showManualWifi ? 'Hide Manual SSID' : 'Join Hidden Network'}
                        </button>
                      </div>

                      {showManualWifi ? (
                        <form
                          onSubmit={(event) => {
                            event.preventDefault();
                            void runWifiConnect(manualSsid, wifiPassword);
                          }}
                          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                        >
                          <input
                            className="pm-input"
                            placeholder="Network SSID"
                            value={manualSsid}
                            onChange={(event) => setManualSsid(event.target.value)}
                            style={{ flex: 1, minWidth: 150 }}
                          />
                          <input
                            type="password"
                            className="pm-input"
                            placeholder="Password (optional)"
                            value={wifiPassword}
                            onChange={(event) => setWifiPassword(event.target.value)}
                            style={{ flex: 1, minWidth: 150 }}
                          />
                          <button
                            type="submit"
                            disabled={!manualSsid.trim() || wifiConnectingSsid !== null}
                            className="xploreos-pill-btn xploreos-pill-green"
                          >
                            Connect
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </>
                ) : currentSegment === 'remote_access' ? (
                  /* Segment 2: Remote Access (Tailscale + Phone Pairing QR/TLS + PIN) */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div data-testid="parent-cert" className="pm-subcard" style={{ gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <QrCode size={18} color="#10B981" />
                          <strong style={{ fontSize: 15 }}>Guided Phone Pairing · QR &amp; TLS Cert Healthy</strong>
                        </div>
                        <span style={{ ...tonePillStyle(overview?.tailscale?.connected ? 'ok' : 'neutral'), fontSize: 11.5, fontWeight: 700, padding: '3px 10px', borderRadius: 999 }}>
                          {overview?.tailscale?.connected ? 'Tailscale Connected' : 'LAN Active'}
                        </span>
                      </div>

                      <div className="pm-bento-2">
                        <div style={{ display: 'grid', gap: 6 }}>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Local Parent Gateway URL</div>
                          <strong className="pm-mono" style={{ fontSize: 14 }}>https://xploreos.local:8443</strong>
                          {lanIp ? (
                            <div className="pm-mono" style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              LAN: {lanConsoleUrl}
                            </div>
                          ) : null}
                        </div>

                        <div style={{ display: 'grid', gap: 6 }}>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Tailscale Tailnet</div>
                          <strong className="pm-mono" style={{ fontSize: 13.5, color: 'var(--xplore-accent-cyan, #38BDF8)' }}>
                            {overview?.tailscale?.magicDnsUrl ||
                              overview?.tailscale?.tailnetIp ||
                              (overview?.tailscale?.installed ? overview.tailscale.backendState || 'Not Connected' : 'Local LAN Only')}
                          </strong>
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          Device TLS Certificate SHA-256 Fingerprint
                        </div>
                        <code
                          data-testid="parent-cert-fingerprint"
                          className="pm-mono"
                          style={{
                            display: 'block',
                            marginTop: 4,
                            padding: '8px 10px',
                            borderRadius: 9,
                            background: 'var(--xplore-surface-input, #171E2B)',
                            border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                            fontSize: 11.5,
                            wordBreak: 'break-all',
                          }}
                        >
                          {overview?.tls?.fingerprintSha256 || 'Waiting for device TLS certificate…'}
                        </code>
                      </div>
                    </div>

                    <div className="pm-subcard" style={{ gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Cpu size={16} color="var(--xplore-accent-cyan, #38BDF8)" />
                          <strong style={{ fontSize: 14 }}>Local Parent PIN Security</strong>
                        </div>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          onClick={() => setShowPinChange(true)}
                        >
                          <KeyRound size={14} />
                          Change Parent PIN
                        </button>
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        This PIN unlocks Parent Mode on this MacBook and authenticates your phone over HTTPS (:8443).
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Segment 3: Logs & CLI (Relocated ParentTerminalWindow + System Logs — Mock 34 right) */
                  <div data-testid="pm-logs-cli-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="pm-subcard" style={{ gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Terminal size={16} color="#10B981" />
                        <strong style={{ fontSize: 14.5 }}>Parent gbot CLI Terminal</strong>
                      </div>
                      <ParentTerminalWindow
                        parentToken={token}
                        initialMode="gbot"
                        onStatusNote={(msg) => setStatusNote(msg)}
                      />
                    </div>

                    <div className="pm-subcard" style={{ gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div className="pm-section-kicker">System &amp; Safety Logs</div>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                          onClick={() => {
                            void parentJson(token, '/api/kid/parent/logs', 'GET').then((res) => {
                              if (res.ok && Array.isArray(res.json.logs)) {
                                setSystemLogs(res.json.logs as typeof systemLogs);
                              }
                            });
                          }}
                        >
                          <RefreshCw size={12} /> Refresh
                        </button>
                      </div>
                      {systemLogs.length === 0 ? (
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          All local services healthy. Use the terminal quick-run chips above for live systemd &amp; gbot diagnostics.
                        </div>
                      ) : (
                        <div style={{ display: 'grid', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                          {systemLogs.slice(0, 20).map((log) => (
                            <div
                              key={log.id}
                              className="pm-mono"
                              style={{
                                fontSize: 11.5,
                                padding: '6px 9px',
                                borderRadius: 8,
                                background: 'var(--xplore-surface-input, #171E2B)',
                              }}
                            >
                              [{log.source}] {log.message}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </section>
        )}
      </main>
    </div>
  );
};
