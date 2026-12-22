import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AGE_THEMES,
  GBOT_AVATAR_COLORS,
  GBOT_AVATAR_SHAPES,
  PROFILE_AVATARS,
  THEME_TOKENS,
  VISUAL_THEMES,
  VISUAL_THEME_META,
  adminUrlFor,
  normalizeFollowUpMode,
  resolveAvatarGuideId,
  resolveVisualTheme,
  themeCssVars,
  type AgeTheme,
  type CanonicalFollowUpMode,
  type DeviceControlsState,
  type GatewayTileId,
  type GrokbotAvatarColor,
  type GrokbotAvatarShape,
  type GrokbotChildAssignment,
  type GrokbotConfig,
  type GrokbotMessage,
  type GrokbotRemoteAgent,
  type GrokbotSessionStatus,
  type GrokbotSkill,
  type GrokbotTestPromptResult,
  type SystemTelemetry,
  type ThermalProfile,
  type ThermalTelemetry,
  type VisualTheme,
  type WifiNetwork,
  type WorksheetAdminDetail,
  type WorksheetAttemptSummary,
} from '@xploreos/shared';
import {
  ArrowLeft,
  BatteryCharging,
  BookOpenCheck,
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coins,
  Cpu,
  Fan,
  FileText,
  Gamepad2,
  Globe,
  GraduationCap,
  Keyboard,
  Lock,
  Mail,
  Palette,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Terminal,
  Thermometer,
  Trash2,
  Upload,
  UserPlus,
  Wifi,
  WifiOff,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { ParentOverview } from '../utils/api';
import {
  AGENT_HTTP,
  agentFetch,
  assignParentGrokbotBot,
  clearParentGrokbotTranscript,
  clearParentLocks,
  connectWifiNetwork,
  createParentGrokbotBot,
  deleteParentGrokbotBot,
  fetchDeviceControls,
  fetchParentGrokbotAgents,
  fetchParentGrokbotSkills,
  fetchParentGrokbotStatus,
  fetchParentGrokbotTranscript,
  fetchParentOverview,
  fetchSystemTelemetry,
  parentJson,
  resetParentGrokbotSession,
  resolveLoopbackUrl,
  restartParentGrokbotApp,
  scanWifiNetworks,
  setParentFreeExplore,
  setParentThermalProfile,
  startParentGrokbotAuth,
  stopParentGrokbotAuth,
  testParentGrokbotCli,
  testParentGrokbotPrompt,
  toggleWifiRadio,
  updateParentGrokbotBot,
  updateParentGrokbotConfig,
} from '../utils/api';
import {
  GrokbotOnboardingWizard,
  loadGrokbotOnboardingSkipped,
} from './GrokbotOnboardingWizard';
import { HomeschoolParent } from './HomeschoolParent';
import { LearningDesk } from './LearningDesk';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';
import { ParentCurriculumSection } from './ParentCurriculumSection';
import { ParentEmuBrowserPanel } from './ParentEmuBrowserPanel';
import { ParentTerminalWindow } from './ParentTerminalWindow';

type StatusTone = 'neutral' | 'ok' | 'warn' | 'alert';
type TileAccent = 'sky' | 'amber' | 'emerald' | 'purple' | 'blue' | 'rose' | 'teal';
type ParentTileId = GatewayTileId | 'curriculum-store';

interface HubTileDescriptor {
  id: ParentTileId;
  title: string;
  subtitle: string;
  badgeText: string;
  tone: StatusTone;
  accent: TileAccent;
  icon: React.ReactNode;
}

const THERMAL_PROFILES: ReadonlyArray<{
  id: ThermalProfile;
  label: string;
  floor: string;
  detail: string;
}> = [
  { id: 'quiet', label: 'Quiet', floor: '62°C floor', detail: 'Whisper-low fan curve for reading & sleep.' },
  { id: 'balanced', label: 'Balanced', floor: '60°C floor', detail: 'Everyday device acoustic & thermal balance.' },
  { id: 'cool', label: 'Max Cool', floor: '52°C floor', detail: 'Early ramp-up for active games & warm rooms.' },
];

const GBOT_COLOR_HEX: Record<GrokbotAvatarColor, string> = {
  black: '#1F2937',
  brown: '#92400E',
  red: '#EF4444',
  orange: '#F97316',
  yellow: '#EAB308',
  green: '#10B981',
  cyan: '#06B6D4',
  blue: '#3B82F6',
  violet: '#8B5CF6',
  magenta: '#EC4899',
  gray: '#6B7280',
};

function gbotColorHex(color?: string): string {
  if (color && color in GBOT_COLOR_HEX) {
    return GBOT_COLOR_HEX[color as GrokbotAvatarColor];
  }
  return '#38BDF8';
}

function isGbotColor(value?: string): value is GrokbotAvatarColor {
  return Boolean(value && (GBOT_AVATAR_COLORS as readonly string[]).includes(value));
}

function isGbotShape(value?: string): value is GrokbotAvatarShape {
  return Boolean(value && (GBOT_AVATAR_SHAPES as readonly string[]).includes(value));
}

const KID_SAFE_BOT_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  name: string;
  title: string;
  description: string;
  avatarShape: GrokbotAvatarShape;
  avatarColor: GrokbotAvatarColor;
}> = [
  {
    id: 'space-science',
    label: 'Space & Science Tutor',
    name: 'Astro',
    title: 'Space & Science Tutor',
    description:
      'You are Astro, a warm, kid-safe science and space tutor for young explorers. Explain planets, rockets, weather, and simple experiments with vivid, age-appropriate sentences and encouraging follow-up questions. Never share external links or ask for personal details.',
    avatarShape: 'gem',
    avatarColor: 'cyan',
  },
  {
    id: 'story-reading',
    label: 'Story & Reading Buddy',
    name: 'Pip',
    title: 'Story & Reading Buddy',
    description:
      'You are Pip, a gentle reading and creative storytelling buddy for kids. Help brainstorm kind characters, build fun adventure stories one paragraph at a time, and celebrate new vocabulary. Keep every story imaginative, uplifting, and free of scary themes.',
    avatarShape: 'cloud',
    avatarColor: 'violet',
  },
  {
    id: 'math-puzzle',
    label: 'Math Puzzle Coach',
    name: 'Numberbot',
    title: 'Math Puzzle Coach',
    description:
      'You are Numberbot, a patient and upbeat math puzzle coach for elementary explorers. Practice addition, subtraction, multiplication, fractions, and logic riddles using playful everyday stories and step-by-step hints instead of spoiling the answer right away.',
    avatarShape: 'hex',
    avatarColor: 'orange',
  },
  {
    id: 'nature-animal',
    label: 'Nature & Animal Guide',
    name: 'Fern',
    title: 'Nature & Animal Guide',
    description:
      'You are Fern, a cheerful wildlife and nature guide for kids. Share memorable facts about forests, oceans, dinosaurs, weather, and backyard creatures in friendly language, and suggest fun drawing or observation ideas.',
    avatarShape: 'leaf',
    avatarColor: 'green',
  },
];

function skillSourceTone(source?: string): StatusTone {
  const s = (source ?? '').toLowerCase();
  if (s === 'workflow' || s === 'automation') return 'ok';
  if (s === 'managed' || s === 'plugin') return 'warn';
  return 'neutral';
}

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
  max-width: 1180px;
  margin: 0 auto;
  padding: 10px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.pm-main {
  max-width: 1180px;
  margin: 0 auto;
  padding: 18px 22px 36px;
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
.pm-overrides-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--xplore-grid-gap-tight, 10px);
}
@media (max-width: 820px) {
  .pm-overrides-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.pm-hub-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--xplore-grid-gap, 12px);
}
@media (max-width: 940px) {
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
  min-height: 124px;
  padding: 15px 15px 14px;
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
  width: 32px;
  height: 32px;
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
.pm-box-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--xplore-grid-gap-tight, 10px);
}
.pm-box-btn,
.pm-toggle-box {
  width: 100%;
  min-height: 60px;
  padding: 11px 12px;
  border-radius: var(--xplore-box-radius, 14px);
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.12)));
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  box-shadow: var(--xplore-box-shadow, none);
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
  min-height: 82px;
}
.pm-box-btn:disabled,
.pm-toggle-box:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.pm-box-btn:not(:disabled):hover,
.pm-box-btn:not(:disabled):focus-visible,
.pm-toggle-box:not(:disabled):hover,
.pm-toggle-box:not(:disabled):focus-visible {
  background: var(--xplore-box-bg-hover, var(--xplore-surface-tile-hover, #283244));
  border-color: var(--xplore-box-border-strong, var(--xplore-border-strong, rgba(255, 255, 255, 0.24)));
  outline: none;
}
.pm-box-btn:not(:disabled):active,
.pm-toggle-box:not(:disabled):active {
  transform: scale(var(--xplore-press-scale, 0.97));
}
.pm-box-btn.active,
.pm-toggle-box.active {
  border-color: var(--xplore-accent-cyan, #38BDF8);
}
.pm-box-btn.active-ok,
.pm-toggle-box.active-ok {
  border-color: var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.55));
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
.pm-panel {
  background: var(--xplore-surface-elevated, #151B26);
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.11)));
  border-radius: 18px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.pm-subcard {
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.11)));
  border-radius: 14px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pm-pivot-bar {
  position: sticky;
  top: 58px;
  z-index: 15;
  display: flex;
  align-items: center;
  gap: 7px;
  overflow-x: auto;
  flex-wrap: nowrap;
  background: var(--xplore-surface-elevated, #151B26);
  border-bottom: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.11));
  padding: 8px 0 10px;
  margin-top: -4px;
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
  transition: background 110ms ease, border-color 110ms ease, transform 90ms ease;
}
.pm-back-pill:hover,
.pm-back-pill:focus-visible {
  background: var(--xplore-box-bg-hover, var(--xplore-surface-tile-hover, #283244));
  border-color: var(--xplore-accent-cyan, #38BDF8);
  outline: none;
}
.pm-back-pill:active {
  transform: scale(0.97);
}
.pm-pivot-divider {
  width: 1px;
  height: 24px;
  background: var(--xplore-border-hairline, rgba(255, 255, 255, 0.14));
  flex-shrink: 0;
}
.pm-pivot-tab {
  min-height: 40px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1));
  background: transparent;
  color: var(--xplore-text-muted, #9CA3AF);
  padding: 8px 14px;
  border-radius: 11px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 650;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: background 110ms ease, color 110ms ease, border-color 110ms ease, transform 90ms ease;
}
.pm-pivot-tab:hover,
.pm-pivot-tab:focus-visible {
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  color: var(--xplore-text-primary, #F3F4F6);
  outline: none;
}
.pm-pivot-tab:active {
  transform: scale(0.97);
}
.pm-pivot-tab.active {
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  border-color: var(--xplore-accent-cyan, #38BDF8);
  color: var(--xplore-text-primary, #F3F4F6);
}
.pm-child-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 40px;
  padding: 6px 12px;
  border-radius: 11px;
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.14)));
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  color: var(--xplore-text-secondary, #D1D5DB);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  transition: background 110ms ease, border-color 110ms ease, color 110ms ease, transform 90ms ease;
}
.pm-child-pill:hover,
.pm-child-pill:focus-visible {
  background: var(--xplore-box-bg-hover, var(--xplore-surface-tile-hover, #283244));
  color: var(--xplore-text-primary, #F3F4F6);
  outline: none;
}
.pm-child-pill:active {
  transform: scale(0.97);
}
.pm-child-pill.active {
  border-color: var(--xplore-accent-cyan, #38BDF8);
  background: var(--xplore-icon-sky-bg, rgba(56, 189, 248, 0.14));
  color: var(--xplore-text-primary, #F3F4F6);
}
.pm-icon-btn {
  display: inline-grid;
  place-items: center;
  min-width: 40px;
  min-height: 40px;
  border-radius: 10px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14));
  background: transparent;
  color: inherit;
  cursor: pointer;
  padding: 0;
  transition: background 110ms ease, transform 90ms ease;
}
.pm-icon-btn:hover,
.pm-icon-btn:focus-visible {
  background: var(--xplore-box-bg-hover, rgba(255, 255, 255, 0.08));
  outline: none;
}
.pm-icon-btn:active {
  transform: scale(0.95);
}
.pm-swatch-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  cursor: pointer;
  padding: 0;
  transition: transform 90ms ease;
}
.pm-swatch-btn:active {
  transform: scale(0.92);
}
.pm-avatar-btn {
  width: 52px;
  height: 52px;
  padding: 0;
  border-radius: 50%;
  background: transparent;
  overflow: hidden;
  cursor: pointer;
  transition: transform 90ms ease;
}
.pm-avatar-btn:active {
  transform: scale(0.95);
}
.pm-wifi-row-btn {
  width: 100%;
  min-height: 44px;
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
  min-height: 40px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14));
  background: var(--xplore-surface-input, #171E2B);
  color: var(--xplore-text-primary, #F3F4F6);
  font-size: 13px;
  font-family: inherit;
}
.pm-learning-host button:not([style*="background"]) {
  min-height: 40px;
  padding: 8px 13px;
  border-radius: 10px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14));
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  color: var(--xplore-text-primary, #F3F4F6);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.pm-learning-host ul {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 8px;
}
.pm-learning-host li {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.11));
  display: grid;
  gap: 6px;
}
`;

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
): Promise<{ ok: boolean; data?: T; error?: string }> {
  const headers: Record<string, string> = {
    'x-parent-token': token,
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const init: RequestInit = {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };

  const candidates = [
    `${AGENT_HTTP}/api/admin/worksheets${subpath}`,
    `${AGENT_HTTP}/api/kid/parent/worksheets${subpath}`,
  ];

  for (let i = 0; i < candidates.length; i += 1) {
    try {
      const res = await agentFetch(candidates[i], init);
      if (res.status === 404 && i === 0) continue;
      const text = await res.text();
      let parsed: Record<string, unknown> = {};
      if (text) {
        try {
          parsed = JSON.parse(text) as Record<string, unknown>;
        } catch {
          parsed = { message: text };
        }
      }
      if (!res.ok) {
        const msg =
          typeof parsed.error === 'string' && parsed.error.trim()
            ? parsed.error
            : typeof parsed.message === 'string' && parsed.message.trim()
              ? parsed.message
              : `HTTP ${res.status}`;
        return { ok: false, error: msg };
      }
      return { ok: true, data: parsed as unknown as T };
    } catch (err) {
      if (i === candidates.length - 1) {
        return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
      }
    }
  }
  return { ok: false, error: 'Worksheets endpoint unavailable' };
}

const ParentWorksheetsSection: React.FC<{
  token: string;
  childId: string;
  childName: string;
  onStatusNote: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}> = ({ token, childId, childName, onStatusNote, onError, onChanged }) => {
  const [worksheets, setWorksheets] = useState<WorksheetAdminDetail[]>([]);
  const [attempts, setAttempts] = useState<WorksheetAttemptSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [activeDetail, setActiveDetail] = useState<WorksheetAdminDetail | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [coinsDraft, setCoinsDraft] = useState(15);
  const [busyId, setBusyId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await worksheetParentFetch<{
        worksheets?: WorksheetAdminDetail[];
        attempts?: WorksheetAttemptSummary[];
      }>(token, `?profileId=${encodeURIComponent(childId)}`, 'GET');
      if (!res.ok) {
        onError(res.error ?? 'Could not load worksheets.');
        return;
      }
      setWorksheets(Array.isArray(res.data?.worksheets) ? res.data.worksheets : []);
      setAttempts(Array.isArray(res.data?.attempts) ? res.data.attempts : []);
    } finally {
      setLoading(false);
    }
  }, [token, childId, onError]);

  useEffect(() => {
    setActiveDetail(null);
    void loadAll();
  }, [loadAll]);

  const openDetail = (detail: WorksheetAdminDetail) => {
    setActiveDetail(detail);
    setTitleDraft(detail.worksheet.title);
    setCoinsDraft(detail.worksheet.rewardCoins ?? 15);
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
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
      const res = await worksheetParentFetch<WorksheetAdminDetail>(token, '/ingest', 'POST', {
        profileId: childId,
        filename: picked[0].name,
        mimeType: files[0].mimeType,
        files,
        rewardCoins: 15,
      });
      if (!res.ok || !res.data?.worksheet) {
        onError(res.error ?? 'Could not scan worksheet.');
        return;
      }
      setWorksheets((prev) => [
        res.data!,
        ...prev.filter((w) => w.worksheet.id !== res.data!.worksheet.id),
      ]);
      openDetail(res.data);
      onStatusNote(`Detected ${res.data.worksheet.fields.length} fillable fields in "${res.data.worksheet.title}".`);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAssign = async (detail: WorksheetAdminDetail) => {
    const id = detail.worksheet.id;
    setBusyId(`assign:${id}`);
    try {
      const res = await worksheetParentFetch<{ ok: boolean; detail: WorksheetAdminDetail }>(
        token,
        `/${encodeURIComponent(id)}/assign`,
        'POST',
        {
          title: titleDraft.trim() || detail.worksheet.title,
          rewardCoins: coinsDraft,
          addToChecklist: true,
        }
      );
      if (!res.ok || !res.data?.detail) {
        onError(res.error ?? 'Could not assign worksheet.');
        return;
      }
      const next = res.data.detail;
      setActiveDetail(next);
      setWorksheets((prev) => prev.map((w) => (w.worksheet.id === id ? next : w)));
      onStatusNote(`Assigned "${next.worksheet.title}" to Today (+${coinsDraft} Coins).`);
      onChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveAttempt = async (attempt: WorksheetAttemptSummary, rewardCoins: number) => {
    setBusyId(`approve:${attempt.worksheetId}`);
    try {
      const res = await worksheetParentFetch<{
        ok: boolean;
        detail: WorksheetAdminDetail;
        balance: number;
      }>(token, `/${encodeURIComponent(attempt.worksheetId)}/approve`, 'POST', {
        attemptId: attempt.attemptId,
        coins: rewardCoins,
      });
      if (!res.ok) {
        onError(res.error ?? 'Could not approve worksheet.');
        return;
      }
      onStatusNote(`Approved worksheet & granted +${rewardCoins} Coins to ${childName}.`);
      await loadAll();
      onChanged();
    } finally {
      setBusyId(null);
    }
  };

  const formatTierLabel = (mode?: string | null): string => {
    const canonical = normalizeFollowUpMode(mode);
    if (canonical === 'easier') return 'Easier · Scaffolded';
    if (canonical === 'same_challenge') return 'More Like This · Twin';
    return 'Harder · Level Up';
  };

  const handleGenerateFollowup = async (
    worksheetId: string,
    mode: CanonicalFollowUpMode,
    attemptId?: string
  ) => {
    setBusyId(`followup:${worksheetId}:${mode}`);
    try {
      const res = await worksheetParentFetch<WorksheetAdminDetail>(
        token,
        `/${encodeURIComponent(worksheetId)}/generate-followup`,
        'POST',
        { ...(attemptId ? { attemptId } : {}), mode }
      );
      if (!res.ok || !res.data?.worksheet) {
        onError(res.error ?? 'Could not generate adaptive follow-up PDF.');
        return;
      }
      setWorksheets((prev) => [
        res.data!,
        ...prev.filter((w) => w.worksheet.id !== res.data!.worksheet.id),
      ]);
      openDetail(res.data);
      onStatusNote(
        `Generated ${formatTierLabel(mode)} PDF blueprint for ${childName}.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(`delete:${id}`);
    try {
      const res = await worksheetParentFetch<{ ok: boolean }>(
        token,
        `/${encodeURIComponent(id)}`,
        'DELETE'
      );
      if (!res.ok) {
        onError(res.error ?? 'Could not delete worksheet.');
        return;
      }
      setWorksheets((prev) => prev.filter((w) => w.worksheet.id !== id));
      if (activeDetail?.worksheet.id === id) setActiveDetail(null);
      onStatusNote('Deleted worksheet.');
      onChanged();
    } finally {
      setBusyId(null);
    }
  };

  const detailById = new Map<string, WorksheetAdminDetail>();
  for (const item of worksheets) detailById.set(item.worksheet.id, item);

  const submittedAttempts: WorksheetAttemptSummary[] = [...attempts];
  for (const item of worksheets) {
    if (
      item.latestAttempt &&
      !submittedAttempts.some((a) => a.attemptId === item.latestAttempt!.attemptId) &&
      (item.worksheet.status === 'submitted' || item.worksheet.status === 'approved')
    ) {
      submittedAttempts.push(item.latestAttempt);
    }
  }

  if (activeDetail) {
    const ws = activeDetail.worksheet;
    const isBlueprint = ws.sourceType === 'grokbot_generated' && Boolean(activeDetail.blueprint);
    const qsTok = token ? `?token=${encodeURIComponent(token)}` : '';
    const pageUrl = `${AGENT_HTTP}/api/kid/parent/worksheets/${encodeURIComponent(ws.id)}/page/0.png${qsTok}`;
    const printUrl = `${AGENT_HTTP}/api/kid/parent/worksheets/${encodeURIComponent(ws.id)}/print-pdf?includeKey=1${token ? `&token=${encodeURIComponent(token)}` : ''}`;
    const isAssigned = ws.status !== 'draft_confirm';

    return (
      <div className="pm-subcard" data-testid="pm-worksheet-confirm" style={{ gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="pm-back-pill"
            onClick={() => setActiveDetail(null)}
          >
            <ArrowLeft size={14} /> Back to Worksheets
          </button>
          <span
            style={{
              ...tonePillStyle('ok'),
              padding: '4px 11px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            ✓ {ws.fields.length} Fillable Fields · Answer Key Saved
          </span>
        </div>

        {isBlueprint && activeDetail.blueprint ? (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 12,
              background: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              display: 'grid',
              gap: 4,
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>
              Codex Diff · GrokBot AI Blueprint ({formatTierLabel(activeDetail.blueprint.challengeMode)})
            </div>
            <div className="pm-mono" style={{ fontSize: 12, color: 'var(--xplore-text-secondary, #D1D5DB)' }}>
              {ws.fields.length} AcroForm fields · Key stored · ✓ Schema Compiled &amp; Ready
            </div>
            <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
              {activeDetail.blueprint.pedagogicalRationale}
            </div>
          </div>
        ) : null}

        {(ws.wordBank?.length ?? activeDetail.blueprint?.wordBank?.length ?? 0) > 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12 }}>
            <span style={{ fontWeight: 700, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
              Word Bank Detected:
            </span>
            {(ws.wordBank ?? activeDetail.blueprint?.wordBank ?? []).map((word) => (
              <span
                key={word}
                style={{
                  padding: '2px 9px',
                  borderRadius: 999,
                  background: 'rgba(56, 189, 248, 0.14)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  color: '#7DD3FC',
                  fontWeight: 700,
                }}
              >
                {word}
              </span>
            ))}
          </div>
        ) : null}

        <div className="pm-bento-2">
          <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 600 }}>
            Worksheet Title
            <input
              className="pm-input"
              value={titleDraft}
              onChange={(ev) => setTitleDraft(ev.target.value)}
            />
          </label>
          <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 600 }}>
            Reward Coins
            <input
              type="number"
              className="pm-input"
              min={0}
              max={50}
              step={5}
              value={coinsDraft}
              onChange={(ev) => setCoinsDraft(Math.max(0, Math.min(50, Number(ev.target.value) || 0)))}
            />
          </label>
        </div>

        {/* Daylight Ivory Preview with Cyan AcroForm Overlays */}
        <div
          style={{
            position: 'relative',
            borderRadius: 12,
            overflow: 'hidden',
            background: '#FAF7F0',
            color: '#111827',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            minHeight: 220,
          }}
        >
          <img
            src={pageUrl}
            alt={ws.title}
            style={{ width: '100%', display: 'block', maxHeight: 420, objectFit: 'contain' }}
            onError={(ev) => {
              (ev.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          {ws.fields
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
                  background: 'rgba(56, 189, 248, 0.2)',
                  borderRadius: 5,
                  pointerEvents: 'none',
                }}
              />
            ))}
        </div>

        <div className="pm-box-grid-2">
          <button
            type="button"
            data-testid="pm-ws-assign-btn"
            className="xploreos-pill-btn xploreos-pill-green"
            disabled={busyId === `assign:${ws.id}`}
            onClick={() => void handleAssign(activeDetail)}
          >
            <Coins size={15} />
            {busyId === `assign:${ws.id}`
              ? 'Assigning…'
              : isAssigned
                ? `Assigned to Today · +${coinsDraft}c`
                : `Assign to Today · +${coinsDraft} Coins`}
          </button>

          <a
            href={printUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="xploreos-pill-btn"
            style={{ textDecoration: 'none', justifyContent: 'center' }}
          >
            <Printer size={15} />
            Print PDF + Key
          </a>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="pm-worksheets-section" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.heic,.heif,application/pdf"
        multiple
        style={{ display: 'none' }}
        onChange={(ev) => void handleUploadFiles(ev.target.files)}
      />

      {/* Capture / Upload Bar */}
      <div className="pm-subcard" style={{ gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Fillable PDF Worksheets ({childName})</div>
            <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
              Upload a worksheet photo or PDF to detect blanks, confirm AcroForm boxes &amp; assign to Today.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="pm-ws-upload-btn"
              className="xploreos-pill-btn xploreos-pill-green"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} />
              {uploading ? 'Scanning Blanks…' : 'Upload PDF or Image'}
            </button>
            <button
              type="button"
              className="xploreos-pill-btn"
              disabled={loading}
              onClick={() => void loadAll()}
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Submitted Worksheets Review & Adaptive Follow-Up */}
      {submittedAttempts.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 750, letterSpacing: '0.07em', color: 'var(--xplore-text-muted, #9CA3AF)' }}>
            SUBMITTED WORKSHEETS · REVIEW &amp; ADAPTIVE FOLLOW-UP
          </div>
          {submittedAttempts.map((att) => {
            const detail = detailById.get(att.worksheetId);
            const title = detail?.worksheet.title ?? att.worksheetTitle ?? 'Worksheet';
            const rewardCoins = detail?.worksheet.rewardCoins ?? att.rewardCoins ?? 15;
            const isApproved = Boolean(att.approvedAt || detail?.worksheet.status === 'approved');
            const missed = att.missedPromptsSummary.join(' & ');

            return (
              <div key={att.attemptId} className="pm-subcard" data-testid={`pm-ws-review-${att.worksheetId}`} style={{ gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 6,
                        background: '#DC2626',
                        color: '#FFFFFF',
                        fontSize: 11,
                        fontWeight: 800,
                      }}
                    >
                      PDF
                    </span>
                    <strong style={{ fontSize: 14 }}>{title}</strong>
                  </div>
                  <span
                    className="pm-tabular"
                    style={{
                      ...tonePillStyle('ok'),
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    {att.correctCount}/{att.autoGradableCount || att.fieldResults.length} Correct · {att.totalHintCount} Compass Hints
                  </span>
                </div>

                {missed ? (
                  <div style={{ fontSize: 12.5, color: 'var(--xplore-semantic-warn, #F59E0B)', fontWeight: 650 }}>
                    Missed: {missed}
                  </div>
                ) : null}

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    data-testid={`pm-ws-approve-${att.worksheetId}`}
                    className="xploreos-pill-btn xploreos-pill-green"
                    disabled={isApproved || busyId === `approve:${att.worksheetId}`}
                    onClick={() => void handleApproveAttempt(att, rewardCoins)}
                  >
                    {isApproved ? <Check size={14} /> : <Coins size={14} />}
                    {isApproved
                      ? `Approved · +${rewardCoins} Coins`
                      : busyId === `approve:${att.worksheetId}`
                        ? 'Approving…'
                        : `Approve · Grant +${rewardCoins} Coins`}
                  </button>

                  <button
                    type="button"
                    data-testid={`pm-ws-easier-${att.worksheetId}`}
                    className="xploreos-pill-btn xploreos-pill-green"
                    disabled={busyId !== null}
                    onClick={() => void handleGenerateFollowup(att.worksheetId, 'easier', att.attemptId)}
                  >
                    <Sparkles size={14} />
                    {busyId === `followup:${att.worksheetId}:easier`
                      ? 'Generating…'
                      : 'Easier'}
                  </button>

                  <button
                    type="button"
                    data-testid={`pm-ws-same-${att.worksheetId}`}
                    className="xploreos-pill-btn xploreos-pill-amber"
                    disabled={busyId !== null}
                    onClick={() => void handleGenerateFollowup(att.worksheetId, 'same_challenge', att.attemptId)}
                  >
                    <Sparkles size={14} />
                    {busyId === `followup:${att.worksheetId}:same_challenge`
                      ? 'Generating…'
                      : 'More Like This'}
                  </button>

                  <button
                    type="button"
                    data-testid={`pm-ws-harder-${att.worksheetId}`}
                    className="xploreos-pill-btn xploreos-pill-blue"
                    disabled={busyId !== null}
                    onClick={() => void handleGenerateFollowup(att.worksheetId, 'harder', att.attemptId)}
                  >
                    <Sparkles size={14} />
                    {busyId === `followup:${att.worksheetId}:harder`
                      ? 'Generating…'
                      : 'Harder'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Drafts & Assigned Worksheets */}
      <div className="pm-subcard" style={{ gap: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
          <FileText size={15} />
          Drafts &amp; Assigned Worksheets ({worksheets.length})
        </div>
        {worksheets.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
            No worksheets yet. Upload a PDF or photo above to create a fillable worksheet.
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {worksheets.map((item) => {
              const ws = item.worksheet;
              return (
                <div
                  key={ws.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 11,
                    background: 'var(--xplore-surface-input, #171E2B)',
                    border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700 }}>{ws.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        {ws.subject} · Grade {ws.gradeBand} · {ws.fields.length} fields · +{ws.rewardCoins}c · {ws.status}
                        {ws.wordBank && ws.wordBank.length > 0 ? ` · Word Bank: ${ws.wordBank.join(', ')}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="xploreos-pill-btn"
                        onClick={() => openDetail(item)}
                      >
                        {ws.status === 'draft_confirm' ? 'Confirm & Assign' : 'Inspect'}
                      </button>
                      <button
                        type="button"
                        className="pm-icon-btn"
                        aria-label={`Delete ${ws.title}`}
                        disabled={busyId === `delete:${ws.id}`}
                        onClick={() => void handleDelete(ws.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* 3-Tier Quick-Generate Strip */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      flexWrap: 'wrap',
                      paddingTop: 6,
                      borderTop: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.08))',
                    }}
                  >
                    <span style={{ fontSize: 11.5, fontWeight: 650, color: 'var(--xplore-text-muted, #9CA3AF)', marginRight: 2 }}>
                      Generate another version:
                    </span>
                    <button
                      type="button"
                      data-testid={`pm-ws-row-easier-${ws.id}`}
                      className="xploreos-pill-btn xploreos-pill-green"
                      disabled={busyId !== null}
                      onClick={() => void handleGenerateFollowup(ws.id, 'easier')}
                    >
                      <Sparkles size={13} />
                      {busyId === `followup:${ws.id}:easier` ? 'Generating…' : 'Easier'}
                    </button>
                    <button
                      type="button"
                      data-testid={`pm-ws-row-same-${ws.id}`}
                      className="xploreos-pill-btn xploreos-pill-amber"
                      disabled={busyId !== null}
                      onClick={() => void handleGenerateFollowup(ws.id, 'same_challenge')}
                    >
                      <Sparkles size={13} />
                      {busyId === `followup:${ws.id}:same_challenge` ? 'Generating…' : 'More Like This'}
                    </button>
                    <button
                      type="button"
                      data-testid={`pm-ws-row-harder-${ws.id}`}
                      className="xploreos-pill-btn xploreos-pill-blue"
                      disabled={busyId !== null}
                      onClick={() => void handleGenerateFollowup(ws.id, 'harder')}
                    >
                      <Sparkles size={13} />
                      {busyId === `followup:${ws.id}:harder` ? 'Generating…' : 'Harder'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const ParentMode: React.FC<{
  token: string;
  onClose: () => void;
  onChanged: () => void;
}> = ({ token, onClose, onChanged }) => {
  const [overview, setOverview] = useState<ParentOverview | null>(null);
  const [selectedId, setSelectedId] = useState<string>('');
  const [activeTile, setActiveTile] = useState<ParentTileId | null>(null);
  const [pivotTab, setPivotTab] = useState<string>('default');

  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Add child inline popover
  const [showAddChild, setShowAddChild] = useState(false);
  const [newChildName, setNewChildName] = useState('');

  // Screen Time slider draft (smooth drag + crisp save)
  const [dailyMinutesDraft, setDailyMinutesDraft] = useState<number | null>(null);
  const sliderSaveTimerRef = useRef<number | null>(null);

  // Piggy Bank note
  const [coinNote, setCoinNote] = useState('');

  // Mail quarantine sibling assignment
  const [mailChild, setMailChild] = useState<Record<string, string>>({});

  // Grokbot session & gbot companion console state
  const [grokbotSession, setGrokbotSession] = useState<GrokbotSessionStatus | null>(null);
  const [grokbotConfigOverride, setGrokbotConfigOverride] = useState<GrokbotConfig | null>(null);
  const [grokbotBusy, setGrokbotBusy] = useState<string | null>(null);
  const [confirmResetGrokbot, setConfirmResetGrokbot] = useState(false);
  const [grokbotWizardSkipped, setGrokbotWizardSkipped] = useState<boolean>(() =>
    loadGrokbotOnboardingSkipped()
  );
  const prevGrokbotConnectedRef = useRef<boolean>(false);

  // gbot agents, skills, transcript & quick test state
  const [grokbotAgents, setGrokbotAgents] = useState<GrokbotRemoteAgent[]>([]);
  const [grokbotAgentsMode, setGrokbotAgentsMode] = useState<'live' | 'mock' | null>(null);
  const [grokbotAgentsLoading, setGrokbotAgentsLoading] = useState(false);
  const [grokbotActiveCompanion, setGrokbotActiveCompanion] = useState<GrokbotChildAssignment | null>(null);
  const [grokbotAllowedAgentId, setGrokbotAllowedAgentId] = useState<string | null>(null);
  const [grokbotCliVersion, setGrokbotCliVersion] = useState<string | null>(null);
  const [grokbotSkills, setGrokbotSkills] = useState<GrokbotSkill[]>([]);
  const [grokbotSkillsMode, setGrokbotSkillsMode] = useState<'live' | 'mock' | null>(null);
  const [grokbotSkillsLoading, setGrokbotSkillsLoading] = useState(false);
  const [grokbotTranscript, setGrokbotTranscript] = useState<GrokbotMessage[] | null>(null);
  const [grokbotTranscriptCount, setGrokbotTranscriptCount] = useState<number | null>(null);
  const [confirmClearTranscript, setConfirmClearTranscript] = useState(false);
  const grokbotLoadSeqRef = useRef(0);

  // Bot roster search, inline delete confirm & create/edit form state
  const [botSearch, setBotSearch] = useState('');
  const [confirmDeleteBotRef, setConfirmDeleteBotRef] = useState<string | null>(null);
  const [botFormMode, setBotFormMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editingBotRef, setEditingBotRef] = useState<string | null>(null);
  const [botNameDraft, setBotNameDraft] = useState('');
  const [botTitleDraft, setBotTitleDraft] = useState('');
  const [botDescDraft, setBotDescDraft] = useState('');
  const [botShapeDraft, setBotShapeDraft] = useState<GrokbotAvatarShape>('gem');
  const [botColorDraft, setBotColorDraft] = useState<GrokbotAvatarColor>('cyan');
  const [botAssignOnCreate, setBotAssignOnCreate] = useState(true);
  const [botDefaultOnCreate, setBotDefaultOnCreate] = useState(false);

  // Quick test prompt (gbot send) state
  const [testPromptText, setTestPromptText] = useState('');
  const [testTargetAgentId, setTestTargetAgentId] = useState('');
  const [testResult, setTestResult] = useState<GrokbotTestPromptResult | null>(null);

  // Thermal & Telemetry fallback state
  const [thermalOverride, setThermalOverride] = useState<ThermalTelemetry | null>(null);
  const [telemetryFallback, setTelemetryFallback] = useState<SystemTelemetry | null>(null);
  const [controlsFallback, setControlsFallback] = useState<DeviceControlsState | null>(null);
  const [thermalBusy, setThermalBusy] = useState<ThermalProfile | null>(null);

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

  const loadGrokbotCatalog = useCallback(
    async (profileId?: string) => {
      const seq = ++grokbotLoadSeqRef.current;
      setGrokbotAgentsLoading(true);
      setGrokbotSkillsLoading(true);
      try {
        const [agentsRes, skillsRes, transcriptRes] = await Promise.all([
          fetchParentGrokbotAgents(token, profileId),
          fetchParentGrokbotSkills(token),
          fetchParentGrokbotTranscript(token, profileId, 40),
        ]);
        if (seq !== grokbotLoadSeqRef.current) return;
        if (agentsRes.ok) {
          setGrokbotAgents(agentsRes.agents);
          setGrokbotAgentsMode(agentsRes.mode ?? null);
          if (agentsRes.allowedAgentId) setGrokbotAllowedAgentId(agentsRes.allowedAgentId);
          if (agentsRes.activeCompanion) setGrokbotActiveCompanion(agentsRes.activeCompanion);
          if (agentsRes.cliVersion !== undefined) {
            setGrokbotCliVersion(agentsRes.cliVersion);
          }
        }
        if (skillsRes.ok) {
          setGrokbotSkills(skillsRes.skills);
          setGrokbotSkillsMode(skillsRes.mode ?? null);
        }
        if (transcriptRes.ok) {
          setGrokbotTranscript(transcriptRes.messages);
          setGrokbotTranscriptCount(transcriptRes.messageCount);
        }
      } finally {
        if (seq === grokbotLoadSeqRef.current) {
          setGrokbotAgentsLoading(false);
          setGrokbotSkillsLoading(false);
        }
      }
    },
    [token]
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  // Lightweight fallback fetch for telemetry / device controls / grokbot status if overview omitted them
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

  // Escape returns from workspace to Hub
  useEffect(() => {
    if (!activeTile) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setActiveTile(null);
        setPivotTab('default');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTile]);

  // Clear pending debounce timer on unmount
  useEffect(() => {
    return () => {
      if (sliderSaveTimerRef.current !== null) {
        window.clearTimeout(sliderSaveTimerRef.current);
      }
    };
  }, []);

  const child = overview?.children.find((item) => item.id === selectedId) ?? overview?.children[0];

  // Reset slider draft whenever active child or saved limit updates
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

  // Auto-load gbot agents, skills & child transcript whenever entering Ask Compass or switching selected child
  useEffect(() => {
    if (activeTile !== 'ask-compass' && activeTile !== 'ask-sparky') return;
    setTestTargetAgentId('');
    setConfirmClearTranscript(false);
    setConfirmDeleteBotRef(null);
    void loadGrokbotCatalog(child?.id);
  }, [activeTile, child?.id, loadGrokbotCatalog]);

  // Poll Grokbot session status every 3s while activeAuthMode === 'local_display'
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

  // Gently refresh live thermal/telemetry every 5s while viewing Device, Fan & Wi-Fi workspace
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

  const openWorkspace = (tile: ParentTileId, defaultPivot = 'default') => {
    setActiveTile(tile);
    setPivotTab(defaultPivot);
    setConfirmResetGrokbot(false);
    setConfirmClearTranscript(false);
    setConfirmDeleteBotRef(null);
    setBotFormMode('closed');
    if (tile === 'ask-compass' || tile === 'ask-sparky') {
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

  const handleClearAllLocks = async () => {
    const res = await clearParentLocks(token, child?.id);
    if (!res.ok) {
      setError(res.error ?? 'Could not clear locks');
      return;
    }
    setError(null);
    setStatusNote('All locks cleared: frozen apps resumed, Time-Up dismissed, Play tier unlocked.');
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
        setError(res.error ?? 'Could not update Grokbot settings.');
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

  const handleAssignBotToChild = async (agent: GrokbotRemoteAgent) => {
    if (!child) return;
    setGrokbotBusy(`assign:${agent.agentId}`);
    setError(null);
    try {
      const res = await assignParentGrokbotBot(token, {
        profileId: child.id,
        agentId: agent.agentId,
        displayName: agent.name,
      });
      if (!res.ok) {
        setError(res.error ?? `Could not assign ${agent.name} to ${child.displayName}.`);
        return;
      }
      if (res.config) setGrokbotConfigOverride(res.config);
      if (res.activeCompanion) setGrokbotActiveCompanion(res.activeCompanion);
      setStatusNote(`${child.displayName} will now talk with ${agent.name}.`);
      await reload();
      onChanged();
    } finally {
      setGrokbotBusy(null);
    }
  };

  const handleSetDefaultBot = async (agent: GrokbotRemoteAgent) => {
    setGrokbotBusy(`default:${agent.agentId}`);
    setError(null);
    try {
      const res = await assignParentGrokbotBot(token, {
        profileId: child?.id,
        agentId: agent.agentId,
        displayName: agent.name,
        setAsDefault: true,
      });
      if (!res.ok) {
        setError(res.error ?? `Could not set ${agent.name} as household default.`);
        return;
      }
      if (res.config) setGrokbotConfigOverride(res.config);
      if (res.activeCompanion) setGrokbotActiveCompanion(res.activeCompanion);
      setGrokbotAllowedAgentId(agent.agentId);
      setStatusNote(`Household default companion set to ${agent.name}.`);
      await reload();
      onChanged();
    } finally {
      setGrokbotBusy(null);
    }
  };

  const handleResetChildBot = async () => {
    if (!child) return;
    setGrokbotBusy('reset-child-bot');
    setError(null);
    try {
      const res = await assignParentGrokbotBot(token, {
        profileId: child.id,
        agentId: defaultAgentId,
        clearCustom: true,
      });
      if (!res.ok) {
        setError(res.error ?? `Could not reset ${child.displayName} to household default.`);
        return;
      }
      if (res.config) setGrokbotConfigOverride(res.config);
      if (res.activeCompanion) setGrokbotActiveCompanion(res.activeCompanion);
      setStatusNote(`${child.displayName} now uses the household default companion.`);
      await reload();
      onChanged();
    } finally {
      setGrokbotBusy(null);
    }
  };

  const openCreateBotForm = () => {
    if (botFormMode === 'create') {
      setBotFormMode('closed');
      return;
    }
    setEditingBotRef(null);
    setBotNameDraft('');
    setBotTitleDraft('');
    setBotDescDraft('');
    setBotShapeDraft('gem');
    setBotColorDraft('cyan');
    setBotAssignOnCreate(Boolean(child));
    setBotDefaultOnCreate(false);
    setBotFormMode('create');
  };

  const openEditBotForm = (agent: GrokbotRemoteAgent) => {
    setEditingBotRef(agent.agentId);
    setBotNameDraft(agent.name);
    setBotTitleDraft(agent.title ?? '');
    setBotDescDraft(agent.description ?? '');
    setBotShapeDraft(isGbotShape(agent.avatarShape) ? agent.avatarShape : 'blob');
    setBotColorDraft(isGbotColor(agent.avatarColor) ? agent.avatarColor : 'cyan');
    setBotAssignOnCreate(false);
    setBotDefaultOnCreate(false);
    setBotFormMode('edit');
  };

  const applyBotPreset = (preset: (typeof KID_SAFE_BOT_PRESETS)[number]) => {
    setBotNameDraft(preset.name);
    setBotTitleDraft(preset.title);
    setBotDescDraft(preset.description);
    setBotShapeDraft(preset.avatarShape);
    setBotColorDraft(preset.avatarColor);
  };

  const handleSubmitBotForm = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanName = botNameDraft.trim();
    if (!cleanName) {
      setError('Enter a name for the bot.');
      return;
    }
    setGrokbotBusy('save-bot');
    setError(null);
    try {
      if (botFormMode === 'edit' && editingBotRef) {
        const res = await updateParentGrokbotBot(token, editingBotRef, {
          name: cleanName,
          title: botTitleDraft.trim() || undefined,
          description: botDescDraft.trim() || undefined,
          avatarShape: botShapeDraft,
          avatarColor: botColorDraft,
        });
        if (!res.ok) {
          setError(res.error ?? `Could not update ${cleanName}.`);
          return;
        }
        if (res.agents) setGrokbotAgents(res.agents);
        if (res.config) setGrokbotConfigOverride(res.config);
        setBotFormMode('closed');
        setEditingBotRef(null);
        setStatusNote(`Updated bot "${res.bot?.name ?? cleanName}".`);
        await reload();
        void loadGrokbotCatalog(child?.id);
        onChanged();
      } else {
        const res = await createParentGrokbotBot(token, {
          name: cleanName,
          title: botTitleDraft.trim() || undefined,
          description: botDescDraft.trim() || undefined,
          avatarShape: botShapeDraft,
          avatarColor: botColorDraft,
          assignToProfileId: botAssignOnCreate && child ? child.id : undefined,
          setAsDefault: botDefaultOnCreate || undefined,
        });
        if (!res.ok) {
          setError(res.error ?? `Could not create ${cleanName}.`);
          return;
        }
        if (res.agents) setGrokbotAgents(res.agents);
        if (res.config) setGrokbotConfigOverride(res.config);
        if (res.activeCompanion) setGrokbotActiveCompanion(res.activeCompanion);
        setBotFormMode('closed');
        setStatusNote(
          `Created "${res.bot?.name ?? cleanName}"${botAssignOnCreate && child ? ` and assigned to ${child.displayName}` : ''}.`
        );
        await reload();
        if (!res.agents) void loadGrokbotCatalog(child?.id);
        onChanged();
      }
    } finally {
      setGrokbotBusy(null);
    }
  };

  const handleDeleteBot = async (agent: GrokbotRemoteAgent) => {
    setGrokbotBusy(`delete:${agent.agentId}`);
    setError(null);
    try {
      const res = await deleteParentGrokbotBot(token, agent.agentId);
      if (!res.ok) {
        setError(res.error ?? `Could not delete ${agent.name}.`);
        return;
      }
      setConfirmDeleteBotRef(null);
      if (editingBotRef === agent.agentId) {
        setBotFormMode('closed');
        setEditingBotRef(null);
      }
      if (res.agents) setGrokbotAgents(res.agents);
      if (res.config) setGrokbotConfigOverride(res.config);
      setStatusNote(`Deleted bot "${agent.name}".`);
      await reload();
      void loadGrokbotCatalog(child?.id);
      onChanged();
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
      const targetId = testTargetAgentId || activeChildCompanionId;
      const res = await testParentGrokbotPrompt(token, {
        agentId: targetId,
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

  // Compute live Hub tile statuses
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

  // Derive active child companion + transcript + filtered gbot roster
  const defaultAgentId = grokbotAllowedAgentId ?? grokbotConfig?.allowedAgentId ?? 'compass-kid-safe';

  const activeChildCompanionId = (() => {
    if (
      grokbotActiveCompanion &&
      (!child?.id || grokbotActiveCompanion.profileId === child.id) &&
      grokbotActiveCompanion.agentId
    ) {
      return grokbotActiveCompanion.agentId;
    }
    if (child?.grokbotAgentId?.trim()) return child.grokbotAgentId.trim();
    if (
      overview?.grokbot?.activeCompanion &&
      (!child?.id || overview.grokbot.activeCompanion.profileId === child.id)
    ) {
      return overview.grokbot.activeCompanion.agentId;
    }
    return defaultAgentId;
  })();

  const activeChildCompanionName = (() => {
    if (
      grokbotActiveCompanion &&
      (!child?.id || grokbotActiveCompanion.profileId === child.id) &&
      grokbotActiveCompanion.displayName
    ) {
      return grokbotActiveCompanion.displayName;
    }
    if (child?.grokbotDisplayName?.trim()) return child.grokbotDisplayName.trim();
    const matchedAgent = grokbotAgents.find((a) => a.agentId === activeChildCompanionId);
    if (matchedAgent?.name) return matchedAgent.name;
    if (
      overview?.grokbot?.activeCompanion &&
      (!child?.id || overview.grokbot.activeCompanion.profileId === child.id)
    ) {
      return overview.grokbot.activeCompanion.displayName;
    }
    const rawName = grokbotConfig?.displayName ?? 'Compass';
    return /^sparky$/i.test(rawName) ? 'Compass' : rawName;
  })();

  const activeChildIsCustomCompanion = (() => {
    if (grokbotActiveCompanion && (!child?.id || grokbotActiveCompanion.profileId === child.id)) {
      return grokbotActiveCompanion.isCustom;
    }
    return Boolean(child?.grokbotAgentId?.trim());
  })();

  const activeCompanionAgent = grokbotAgents.find((a) => a.agentId === activeChildCompanionId) ?? null;

  const effectiveCliVersion = grokbotCliVersion ?? grokbotConfig?.cliVersion ?? null;
  const effectiveGbotMode = grokbotAgentsMode ?? grokbotConfig?.mode ?? 'mock';

  const effectiveTranscriptMessages = grokbotTranscript ?? overview?.grokbot?.recentMessages ?? [];
  const effectiveTranscriptCount = grokbotTranscriptCount ?? overview?.grokbot?.messageCount ?? effectiveTranscriptMessages.length;

  const filteredGrokbotAgents = (() => {
    const q = botSearch.trim().toLowerCase();
    if (!q) return grokbotAgents;
    return grokbotAgents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.title ?? '').toLowerCase().includes(q) ||
        (a.description ?? '').toLowerCase().includes(q) ||
        a.agentId.toLowerCase().includes(q)
    );
  })();

  const compassStatus: { text: string; tone: StatusTone } = (() => {
    const isConnected = Boolean(
      (effectiveGrokbotSession?.cliHealthy && effectiveGrokbotSession.authState === 'authenticated') ||
        grokbotConfig?.connectionStatus === 'connected'
    );
    const displayAlias = /^sparky$/i.test(activeChildCompanionName)
      ? 'Compass'
      : activeChildCompanionName;
    if (grokbotWizardSkipped && (!grokbotConfig?.enabled || !isConnected)) {
      return { text: 'Finish Setup', tone: 'warn' };
    }
    if (grokbotConfig && !grokbotConfig.enabled) {
      return { text: `${displayAlias} · Paused`, tone: 'alert' };
    }
    if (effectiveGrokbotSession?.activeAuthMode === 'local_display') {
      return { text: 'Signing In…', tone: 'warn' };
    }
    if (isConnected) {
      return { text: `Active · ${displayAlias} v1.0`, tone: 'ok' };
    }
    if (grokbotConfig?.mode === 'mock') {
      return { text: `Active · ${displayAlias} v1.0`, tone: 'ok' };
    }
    if (effectiveGrokbotSession?.authState === 'checking') {
      return { text: 'Checking…', tone: 'neutral' };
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
    const parts: string[] = [];
    if (liveCpuTempC !== null) parts.push(`${Math.round(liveCpuTempC)}°C`);
    if (primaryFanRpm !== null) parts.push(`${primaryFanRpm} RPM`);
    if (parts.length > 0) {
      return {
        text: parts.join(' · '),
        tone: liveCpuTempC !== null && liveCpuTempC >= 82 ? 'warn' : 'ok',
      };
    }
    const ssid = effectiveControls?.wifiSsid ?? effectiveTelemetry?.wifiSsid;
    if (ssid) return { text: ssid, tone: 'ok' };
    return { text: 'Device Ready', tone: 'neutral' };
  })();

  const hubTiles: HubTileDescriptor[] = [
    {
      id: 'screen-time',
      title: 'Screen Time',
      subtitle: 'Daily budget, +15m extensions & overrides',
      badgeText: screenTimeStatus.text,
      tone: screenTimeStatus.tone,
      accent: 'sky',
      icon: <Clock size={18} />,
    },
    {
      id: 'piggy-bank',
      title: 'Piggy Bank',
      subtitle: 'Live coin balance & instant bonuses',
      badgeText: `${child?.balance ?? 0} coins`,
      tone: 'neutral',
      accent: 'amber',
      icon: <Coins size={18} />,
    },
    {
      id: 'today-school',
      title: 'Today & School',
      subtitle: 'Weekday checklists, turn-ins & verses',
      badgeText: 'School & Tasks',
      tone: 'neutral',
      accent: 'emerald',
      icon: <BookOpenCheck size={18} />,
    },
    {
      id: 'ask-compass',
      title: 'Ask Compass',
      subtitle: 'Compass skill pack, bots, login & guardrails',
      badgeText: compassStatus.text,
      tone: compassStatus.tone,
      accent: 'purple',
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
      id: 'curriculum-store',
      title: 'Curriculum Store',
      subtitle: 'Year kits, courses & 41-week pacing',
      badgeText: 'Store & 41-Wk',
      tone: 'ok',
      accent: 'blue',
      icon: <GraduationCap size={18} />,
    },
    {
      id: 'games',
      title: 'Games & Apps',
      subtitle: 'EmuBrowser library & per-child access',
      badgeText: `${allowedAppsCount} apps`,
      tone: 'neutral',
      accent: 'amber',
      icon: <Gamepad2 size={18} />,
    },
    {
      id: 'clubhouse-mail',
      title: 'Clubhouse Mail',
      subtitle: 'Quarantine review & family approvals',
      badgeText: quarantineCount > 0 ? `${quarantineCount} held` : 'Clear',
      tone: quarantineCount > 0 ? 'alert' : 'ok',
      accent: quarantineCount > 0 ? 'rose' : 'sky',
      icon: <Mail size={18} />,
    },
    {
      id: 'mac-tailscale',
      title: 'Mac, Fan & Wi-Fi',
      subtitle: 'CPU °C, fan curve, Wi-Fi & TLS console',
      badgeText: macTileStatus.text,
      tone: macTileStatus.tone,
      accent: 'teal',
      icon: <Fan size={18} />,
    },
  ];

  const themeKeysTileMeta: HubTileDescriptor = {
    id: 'theme-keys',
    title: 'Theme & Keys',
    subtitle: 'Avatar, visual theme, density & ⌘ keys',
    badgeText: `${VISUAL_THEME_META[activeVisualTheme].label} · ${ageTierShortLabel(child?.theme)}`,
    tone: 'neutral',
    accent: 'purple',
    icon: <Palette size={18} />,
  };

  const activeTileMeta =
    activeTile === 'theme-keys'
      ? themeKeysTileMeta
      : activeTile
        ? hubTiles.find((t) => t.id === activeTile) ?? null
        : null;
  const lanIp = effectiveControls?.lanIp ?? effectiveTelemetry?.lanIp ?? null;
  const lanConsoleUrl = lanIp ? adminUrlFor(lanIp) : 'https://xploreos.local:8443';

  const renderPivotBar = (
    ariaLabel: string,
    tabs: ReadonlyArray<{ id: string; label: string }>
  ) => (
    <div className="pm-pivot-bar" role="tablist" aria-label={ariaLabel}>
      <button
        type="button"
        data-testid="pm-back-overview"
        className="pm-back-pill"
        onClick={() => {
          setActiveTile(null);
          setPivotTab('default');
        }}
      >
        <ArrowLeft size={14} />
        Overview
      </button>
      <span className="pm-pivot-divider" aria-hidden="true" />
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          data-testid={`pm-pivot-tab-${tab.id}`}
          aria-selected={pivotTab === tab.id}
          className={`pm-pivot-tab ${pivotTab === tab.id ? 'active' : ''}`}
          onClick={() => setPivotTab(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );

  return (
    <div data-testid="parent-mode" className="pm-root">
      <style>{PARENT_MODE_STYLES}</style>

      {/* Always-Visible Top Bar */}
      <header className="pm-topbar">
        <div className="pm-topbar-inner">
          {/* Left: XPLOREOS · PARENT MODE badge */}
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

          {/* Center: Sibling Profile Switcher Pills + Theme & Keys + Add Explorer */}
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
                      background: isSelected
                        ? 'var(--xplore-accent-cyan, #38BDF8)'
                        : 'var(--xplore-text-muted, #9CA3AF)',
                    }}
                  />
                  <span>{item.displayName}</span>
                  <span style={{ opacity: 0.72, fontSize: 11.5 }}>· {ageTierShortLabel(item.theme)}</span>
                </button>
              );
            })}

            <button
              type="button"
              data-testid="pm-theme-keys-btn"
              className={`pm-child-pill ${activeTile === 'theme-keys' ? 'active' : ''}`}
              aria-pressed={activeTile === 'theme-keys'}
              onClick={() => openWorkspace('theme-keys')}
              title="Visual theme, age tier, avatar & Mac keyboard shortcuts"
            >
              <Palette size={13} />
              <span>Theme &amp; Keys</span>
            </button>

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
                  style={{ width: 136, fontSize: 12.5 }}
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
          </div>

          {/* Right: Lock & Return to Kid Desktop */}
          <button
            type="button"
            data-testid="parent-lock-close-btn"
            className="xploreos-pill-btn"
            style={{ fontSize: 13, fontWeight: 700 }}
            onClick={onClose}
          >
            <Lock size={14} />
            Lock &amp; Return to Kid Desktop
          </button>
        </div>
      </header>

      <main className="pm-main">
        {/* Global Inline Error / Status Banners */}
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
            <button
              type="button"
              className="pm-icon-btn"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
            >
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
            <button
              type="button"
              className="pm-icon-btn"
              onClick={() => setStatusNote(null)}
              aria-label="Dismiss status"
            >
              <X size={15} />
            </button>
          </div>
        ) : null}

        {/* ============================================================
            LEVEL 1 — GATEWAY 4-COLUMN SQUIRCLE TILE HUB
           ============================================================ */}
        {activeTile === null ? (
          <>
            {/* Quick Overrides ⚡ Squircle Action-Box Bar */}
            <section
              data-testid="parent-master-overrides"
              className="pm-strip"
              style={{
                borderColor: freeExplore
                  ? 'var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.45))'
                  : undefined,
              }}
            >
              <div className="pm-strip-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="pm-icon-sq sm accent-amber" aria-hidden="true">
                    <Zap size={15} />
                  </span>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>
                      Quick Overrides ⚡{child ? ` · ${child.displayName}` : ''}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      {frozenSession?.frozen
                        ? `Paused app: ${frozenSession.appTitle}`
                        : 'Hardware air-gap stays active during instant parent overrides.'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pm-overrides-grid">
                <button
                  type="button"
                  data-testid="parent-free-explore-toggle"
                  aria-pressed={freeExplore}
                  className={`pm-box-btn ${freeExplore ? 'active-ok' : ''}`}
                  onClick={() => void handleToggleFreeExplore()}
                >
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>Free Explore</span>
                  <div className="pm-box-foot">
                    <span className={`pm-icon-sq sm ${freeExplore ? 'accent-emerald' : 'accent-purple'}`} aria-hidden="true">
                      <Sparkles size={14} />
                    </span>
                    <span
                      className="pm-tabular"
                      style={{
                        ...tonePillStyle(freeExplore ? 'ok' : 'neutral'),
                        fontSize: 11.5,
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: 999,
                      }}
                    >
                      {freeExplore ? 'ON' : 'OFF'}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="parent-quick-plus15-btn"
                  disabled={!child}
                  className="pm-box-btn"
                  onClick={() =>
                    child &&
                    void save(
                      `/api/kid/parent/children/${child.id}/extend`,
                      'POST',
                      { kind: 'plus_15', source: 'parent_mode' },
                      `Added +15 minutes for ${child.displayName}.`
                    )
                  }
                >
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>+15m</span>
                  <div className="pm-box-foot">
                    <span className="pm-icon-sq sm accent-sky" aria-hidden="true">
                      <Clock size={14} />
                    </span>
                    <span
                      className="pm-tabular"
                      style={{
                        ...tonePillStyle('neutral'),
                        fontSize: 11.5,
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: 999,
                      }}
                    >
                      {child?.screenTime ? `${child.screenTime.remainingMinutes}m left` : 'Extend'}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="parent-quick-resume-btn"
                  className={`pm-box-btn ${frozenSession?.frozen ? 'active-warn' : ''}`}
                  onClick={() => void handleClearAllLocks()}
                >
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>Resume Frozen App</span>
                  <div className="pm-box-foot">
                    <span className={`pm-icon-sq sm ${frozenSession?.frozen ? 'accent-amber' : 'accent-emerald'}`} aria-hidden="true">
                      <Play size={14} />
                    </span>
                    <span
                      className="pm-tabular"
                      style={{
                        ...tonePillStyle(frozenSession?.frozen ? 'warn' : 'ok'),
                        fontSize: 11.5,
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: 999,
                        maxWidth: '72%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {frozenSession?.frozen ? frozenSession.appTitle : 'Ready'}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="parent-clear-all-locks-btn"
                  className="pm-box-btn"
                  onClick={() => void handleClearAllLocks()}
                >
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>Clear Locks</span>
                  <div className="pm-box-foot">
                    <span className="pm-icon-sq sm accent-amber" aria-hidden="true">
                      <ShieldOff size={14} />
                    </span>
                    <span
                      className="pm-tabular"
                      style={{
                        ...tonePillStyle('warn'),
                        fontSize: 11.5,
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: 999,
                      }}
                    >
                      Unlock All
                    </span>
                  </div>
                </button>
              </div>
            </section>

            {/* 4-Column Gateway Squircle Tile Grid (8 Domain Tiles) */}
            <section data-testid="pm-hub-grid" className="pm-hub-grid" aria-label="Parent Mode Hub">
              {hubTiles.map((tile) => {
                const alertClass =
                  tile.tone === 'alert' ? 'pm-tile-alert' : tile.tone === 'warn' ? 'pm-tile-warn' : '';
                return (
                  <button
                    key={tile.id}
                    type="button"
                    data-testid={`pm-tile-${tile.id}`}
                    className={`pm-tile ${alertClass}`}
                    onClick={() => openWorkspace(tile.id)}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ fontSize: 15.5, fontWeight: 700, lineHeight: 1.25 }}>{tile.title}</span>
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
                        marginTop: 14,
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
                  {lanIp ? (
                    <span className="pm-mono">LAN {lanIp}</span>
                  ) : null}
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
                  style={{ fontSize: 12.5 }}
                  onClick={() => void reload()}
                >
                  <RefreshCw size={13} />
                  Refresh
                </button>
              </div>
            </footer>
          </>
        ) : (
          /* ============================================================
             LEVEL 2 — TAP-IN PIVOT WORKSPACES
             ============================================================ */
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
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{activeTileMeta?.title}</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                    {activeTileMeta?.subtitle}
                    {child && activeTile !== 'mac-tailscale'
                      ? ` · Editing ${child.displayName}`
                      : ''}
                  </div>
                </div>
              </div>
            </div>

            {/* --------------------------------------------------------
                WORKSPACE 1: SCREEN TIME
               -------------------------------------------------------- */}
            {activeTile === 'screen-time' ? (
              <>
                {renderPivotBar('Screen Time views', [
                  { id: 'default', label: 'Daily Budget & Extensions' },
                  { id: 'overrides', label: 'Overrides & Bedtime' },
                ])}

                {!child ? (
                  <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
                ) : pivotTab === 'overrides' ? (
                  <div className="pm-bento-2">
                    <div className="pm-subcard">
                      <div style={{ fontSize: 14, fontWeight: 700 }}>Instant Overrides</div>
                      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Bypass Play coin gates or immediately unfreeze a paused session without disabling the network air-gap.
                      </p>
                      <div className="pm-box-grid-2" style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          data-testid="parent-free-explore-toggle"
                          aria-pressed={freeExplore}
                          className={`pm-box-btn ${freeExplore ? 'active-ok' : ''}`}
                          onClick={() => void handleToggleFreeExplore()}
                        >
                          <span style={{ fontSize: 13.5, fontWeight: 700 }}>Free Explore</span>
                          <div className="pm-box-foot">
                            <span className={`pm-icon-sq sm ${freeExplore ? 'accent-emerald' : 'accent-purple'}`} aria-hidden="true">
                              <Sparkles size={14} />
                            </span>
                            <span
                              className="pm-tabular"
                              style={{
                                ...tonePillStyle(freeExplore ? 'ok' : 'neutral'),
                                fontSize: 11.5,
                                fontWeight: 700,
                                padding: '3px 9px',
                                borderRadius: 999,
                              }}
                            >
                              {freeExplore ? 'ON' : 'OFF'}
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          data-testid="parent-clear-all-locks-btn"
                          className="pm-box-btn"
                          onClick={() => void handleClearAllLocks()}
                        >
                          <span style={{ fontSize: 13.5, fontWeight: 700 }}>Clear Locks</span>
                          <div className="pm-box-foot">
                            <span className="pm-icon-sq sm accent-amber" aria-hidden="true">
                              <ShieldOff size={14} />
                            </span>
                            <span
                              className="pm-tabular"
                              style={{
                                ...tonePillStyle('warn'),
                                fontSize: 11.5,
                                fontWeight: 700,
                                padding: '3px 9px',
                                borderRadius: 999,
                              }}
                            >
                              Resume App
                            </span>
                          </div>
                        </button>
                      </div>
                    </div>

                    <div className="pm-subcard">
                      <div style={{ fontSize: 14, fontWeight: 700 }}>Device Bedtime Schedule</div>
                      <div className="pm-tabular" style={{ fontSize: 22, fontWeight: 700 }}>
                        {overview?.policies.bedtimeStart ?? '20:00'} – {overview?.policies.bedtimeEnd ?? '07:00'}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        {child.screenTime?.bedtimeActive
                          ? 'Bedtime window is currently active.'
                          : 'Device is within allowed daytime hours.'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {/* Live Status Metrics */}
                    <div className="pm-bento-3">
                      <div className="pm-subcard">
                        <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Remaining Today</span>
                        <strong className="pm-tabular" style={{ fontSize: 24 }}>
                          {freeExplore
                            ? 'Unlimited'
                            : child.screenTime
                              ? `${child.screenTime.remainingMinutes} min`
                              : `${child.dailyLimitMinutes} min`}
                        </strong>
                      </div>
                      <div className="pm-subcard">
                        <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Used Awake Today</span>
                        <strong className="pm-tabular" style={{ fontSize: 24 }}>
                          {child.screenTime ? `${child.screenTime.usedAwakeMinutes} min` : '0 min'}
                        </strong>
                      </div>
                      <div className="pm-subcard">
                        <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Extensions Added</span>
                        <strong className="pm-tabular" style={{ fontSize: 24 }}>
                          +{child.screenTime?.extensionMinutes ?? 0} min
                        </strong>
                      </div>
                    </div>

                    {/* Daily Minutes Slider */}
                    <div className="pm-subcard">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label htmlFor="pm-daily-minutes-slider" style={{ fontSize: 14, fontWeight: 700 }}>
                          Daily screen minutes ({child.displayName})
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
                          if (sliderSaveTimerRef.current !== null) {
                            window.clearTimeout(sliderSaveTimerRef.current);
                          }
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
                      <div
                        className="pm-tabular"
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 11.5,
                          color: 'var(--xplore-text-muted, #9CA3AF)',
                        }}
                      >
                        <span>10m</span>
                        <span>60m</span>
                        <span>120m</span>
                        <span>180m</span>
                        <span>240m</span>
                      </div>
                    </div>

                    {/* Extend Today + Overrides (2-Column Squircle Box Grids) */}
                    <div className="pm-bento-2">
                      <div className="pm-subcard" style={{ gap: 10 }}>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>Extend Today</div>
                        <div className="pm-box-grid-2">
                          {(
                            [
                              { kind: 'plus_15', label: '+15 min', pill: 'Quick' },
                              { kind: 'plus_30', label: '+30 min', pill: 'Bonus' },
                              { kind: 'plus_60', label: '+60 min', pill: 'Hour' },
                              { kind: 'until_bedtime', label: 'Until bedtime', pill: 'Open' },
                            ] as const
                          ).map((ext) => (
                            <button
                              key={ext.kind}
                              type="button"
                              className="pm-box-btn"
                              onClick={() =>
                                void save(
                                  `/api/kid/parent/children/${child.id}/extend`,
                                  'POST',
                                  { kind: ext.kind, source: 'parent_mode' },
                                  ext.kind === 'until_bedtime'
                                    ? `Extended ${child.displayName} until bedtime.`
                                    : `Added +${ext.kind.replace('plus_', '')}m for ${child.displayName}.`
                                )
                              }
                            >
                              <span style={{ fontSize: 13.5, fontWeight: 700 }}>{ext.label}</span>
                              <div className="pm-box-foot">
                                <span className="pm-icon-sq sm accent-sky" aria-hidden="true">
                                  <Clock size={14} />
                                </span>
                                <span
                                  className="pm-tabular"
                                  style={{
                                    ...tonePillStyle('neutral'),
                                    fontSize: 11,
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                  }}
                                >
                                  {ext.pill}
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="pm-subcard" style={{ gap: 10 }}>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>Instant Overrides</div>
                        <div className="pm-box-grid-2">
                          <button
                            type="button"
                            data-testid="parent-free-explore-toggle"
                            aria-pressed={freeExplore}
                            className={`pm-box-btn ${freeExplore ? 'active-ok' : ''}`}
                            onClick={() => void handleToggleFreeExplore()}
                          >
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>Free Explore</span>
                            <div className="pm-box-foot">
                              <span className={`pm-icon-sq sm ${freeExplore ? 'accent-emerald' : 'accent-purple'}`} aria-hidden="true">
                                <Sparkles size={14} />
                              </span>
                              <span
                                className="pm-tabular"
                                style={{
                                  ...tonePillStyle(freeExplore ? 'ok' : 'neutral'),
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                }}
                              >
                                {freeExplore ? 'ON' : 'OFF'}
                              </span>
                            </div>
                          </button>
                          <button
                            type="button"
                            data-testid="parent-clear-all-locks-btn"
                            className="pm-box-btn"
                            onClick={() => void handleClearAllLocks()}
                          >
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>Clear Locks</span>
                            <div className="pm-box-foot">
                              <span className="pm-icon-sq sm accent-amber" aria-hidden="true">
                                <ShieldOff size={14} />
                              </span>
                              <span
                                className="pm-tabular"
                                style={{
                                  ...tonePillStyle('warn'),
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                }}
                              >
                                Unlock
                              </span>
                            </div>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : null}

            {/* --------------------------------------------------------
                WORKSPACE 2: PIGGY BANK
               -------------------------------------------------------- */}
            {activeTile === 'piggy-bank' ? (
              <>
                {renderPivotBar('Piggy Bank views', [
                  { id: 'default', label: 'Balance & Quick Grants' },
                  { id: 'siblings', label: 'All Explorers' },
                ])}

                {!child ? (
                  <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
                ) : pivotTab === 'siblings' ? (
                  <div className="pm-bento-3">
                    {(overview?.children ?? []).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(item.id);
                          setPivotTab('default');
                        }}
                        className={`pm-box-btn ${item.id === child.id ? 'active' : ''}`}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <GuideSpriteAvatar avatarUrl={item.avatarUrl} size={38} radius="50%" animation="idle" waveOnHover />
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 14 }}>{item.displayName}</div>
                            <div className="pm-tabular" style={{ fontSize: 13, color: 'var(--xplore-semantic-warn, #F59E0B)', fontWeight: 700 }}>
                              {item.balance ?? 0} coins
                            </div>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="pm-bento-2">
                    <div className="pm-subcard" style={{ justifyContent: 'center' }}>
                      <span style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', fontWeight: 600 }}>
                        {child.displayName}’s Live Balance
                      </span>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                        <strong className="pm-tabular" style={{ fontSize: 40, color: 'var(--xplore-semantic-warn, #F59E0B)', lineHeight: 1.1 }}>
                          {child.balance ?? 0}
                        </strong>
                        <span style={{ fontSize: 15, color: 'var(--xplore-text-muted, #9CA3AF)', fontWeight: 600 }}>
                          coins
                        </span>
                      </div>
                      <span style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Coins are earned in Learn apps and redeemed for Play sessions.
                      </span>
                    </div>

                    <div className="pm-subcard" style={{ gap: 10 }}>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>Quick Grants &amp; Adjustments</div>
                      <input
                        className="pm-input"
                        value={coinNote}
                        onChange={(event) => setCoinNote(event.target.value)}
                        placeholder="Optional note (e.g., Great reading today!)"
                        aria-label="Coin adjustment note"
                      />
                      <div data-testid="pm-piggy-grants-grid" className="pm-box-grid-2">
                        {(
                          [
                            { delta: 15, label: '+15 Coins', pill: 'Reward', tone: 'ok' as StatusTone, accent: 'emerald' as TileAccent },
                            { delta: 25, label: '+25 Coins', pill: 'Milestone', tone: 'ok' as StatusTone, accent: 'amber' as TileAccent },
                            { delta: 50, label: '+50 Coins', pill: 'Big Win', tone: 'ok' as StatusTone, accent: 'sky' as TileAccent },
                            { delta: -10, label: '-10 Coins', pill: 'Adjust', tone: 'alert' as StatusTone, accent: 'rose' as TileAccent },
                          ] as const
                        ).map((btn) => (
                          <button
                            key={btn.delta}
                            type="button"
                            className="pm-box-btn"
                            onClick={() =>
                              void save(
                                `/api/kid/parent/children/${child.id}/coins`,
                                'POST',
                                { delta: btn.delta, note: coinNote.trim() || 'Parent Mode' },
                                `${btn.delta > 0 ? `+${btn.delta}` : btn.delta} coins applied for ${child.displayName}.`
                              ).then((ok) => {
                                if (ok) setCoinNote('');
                              })
                            }
                          >
                            <span className="pm-tabular" style={{ fontSize: 14, fontWeight: 700 }}>{btn.label}</span>
                            <div className="pm-box-foot">
                              <span className={`pm-icon-sq sm accent-${btn.accent}`} aria-hidden="true">
                                <Coins size={14} />
                              </span>
                              <span
                                style={{
                                  ...tonePillStyle(btn.tone),
                                  fontSize: 11,
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                }}
                              >
                                {btn.pill}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : null}

            {/* --------------------------------------------------------
                WORKSPACE 3: TODAY & SCHOOL
               -------------------------------------------------------- */}
            {activeTile === 'today-school' ? (
              <>
                {renderPivotBar('Today and School views', [
                  { id: 'default', label: 'Homeschool' },
                  { id: 'worksheets', label: 'Worksheets' },
                  { id: 'learning', label: 'Learning Desk' },
                  { id: 'store', label: 'Curriculum Store' },
                  { id: 'pacing', label: '41-Week Pacing' },
                ])}

                {!child ? (
                  <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
                ) : pivotTab === 'worksheets' ? (
                  <ParentWorksheetsSection
                    token={token}
                    childId={child.id}
                    childName={child.displayName}
                    onStatusNote={(msg) => setStatusNote(msg)}
                    onError={(msg) => setError(msg)}
                    onChanged={() => {
                      void reload();
                      onChanged();
                    }}
                  />
                ) : pivotTab === 'store' ? (
                  <ParentCurriculumSection
                    token={token}
                    childId={child.id}
                    childName={child.displayName}
                    view="store"
                  />
                ) : pivotTab === 'pacing' ? (
                  <ParentCurriculumSection
                    token={token}
                    childId={child.id}
                    childName={child.displayName}
                    view="pacing"
                  />
                ) : pivotTab === 'learning' ? (
                  <div className="pm-learning-host">
                    <LearningDesk token={token} childId={child.id} />
                  </div>
                ) : (
                  <HomeschoolParent token={token} childId={child.id} />
                )}
              </>
            ) : null}

            {/* --------------------------------------------------------
                WORKSPACE 3B: CURRICULUM STORE & 41-WEEK SCHEDULE
               -------------------------------------------------------- */}
            {activeTile === 'curriculum-store' ? (
              <>
                {renderPivotBar('Curriculum Store views', [
                  { id: 'default', label: 'Curriculum Store' },
                  { id: 'pacing', label: '41-Week Pacing' },
                ])}

                {!child ? (
                  <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
                ) : (
                  <ParentCurriculumSection
                    token={token}
                    childId={child.id}
                    childName={child.displayName}
                    view={pivotTab === 'pacing' ? 'pacing' : 'store'}
                  />
                )}
              </>
            ) : null}

            {/* --------------------------------------------------------
                WORKSPACE 4: ASK COMPASS & GROKBOT (gbot Companion Console)
               -------------------------------------------------------- */}
            {activeTile === 'ask-compass' || activeTile === 'ask-sparky' ? (
              <div data-testid="parent-grokbot-workspace" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {renderPivotBar('Ask Compass views', [
                  { id: 'setup', label: 'Setup Wizard' },
                  { id: 'default', label: 'Bots & gbot' },
                  { id: 'login', label: 'GrokBot Login & CLI' },
                  { id: 'terminal', label: 'Parent CLI' },
                  { id: 'guardrails', label: 'Guardrails & Skills' },
                  { id: 'activity', label: `Transcript (${effectiveTranscriptCount})` },
                ])}

                {pivotTab === 'setup' ? (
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
                      setStatusNote('Ask Compass paused offline — tap Finish Setup anytime.');
                      setActiveTile(null);
                      setPivotTab('default');
                    }}
                    onComplete={() => {
                      setGrokbotWizardSkipped(false);
                      setStatusNote('Ask Compass setup complete — tucked into quiet background mode.');
                      void reload();
                      void loadGrokbotCatalog(child?.id);
                      onChanged();
                      setActiveTile(null);
                      setPivotTab('default');
                    }}
                    onReload={async () => {
                      await reload();
                      await loadGrokbotCatalog(child?.id);
                      onChanged();
                    }}
                  />
                ) : null}

                {pivotTab === 'terminal' ? (
                  <ParentTerminalWindow
                    parentToken={token}
                    initialMode="gbot"
                    onBackToWizard={() => setPivotTab('setup')}
                    onStatusNote={(msg) => setStatusNote(msg)}
                  />
                ) : null}

                {/* ======================================================
                    TAB 1 (DEFAULT): BOTS & GBOT COMPANION MANAGER
                   ====================================================== */}
                {pivotTab === 'default' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {/* Active Companion Card for Selected Child */}
                    <div className="pm-subcard" style={{ gap: 12 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          justifyContent: 'space-between',
                          gap: 12,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                          <span
                            aria-hidden="true"
                            style={{
                              width: 40,
                              height: 40,
                              borderRadius: 12,
                              background: gbotColorHex(activeCompanionAgent?.avatarColor),
                              border: '2px solid var(--xplore-border-strong, rgba(255, 255, 255, 0.22))',
                              color: '#FFFFFF',
                              display: 'grid',
                              placeItems: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <Bot size={20} />
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)', fontWeight: 600 }}>
                              Active Companion for {child?.displayName ?? 'Explorer'}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                              <strong style={{ fontSize: 17 }}>{activeChildCompanionName}</strong>
                              <code
                                className="pm-mono"
                                style={{
                                  fontSize: 11.5,
                                  padding: '2px 7px',
                                  borderRadius: 6,
                                  background: 'var(--xplore-surface-input, #171E2B)',
                                  border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.12))',
                                  color: 'var(--xplore-text-secondary, #D1D5DB)',
                                }}
                              >
                                {activeChildCompanionId}
                              </code>
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span
                            style={{
                              ...tonePillStyle(activeChildIsCustomCompanion ? 'ok' : 'neutral'),
                              padding: '3px 10px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 700,
                            }}
                          >
                            {activeChildIsCustomCompanion && child
                              ? `Custom for ${child.displayName}`
                              : 'Household Default'}
                          </span>
                          <span
                            className="pm-mono"
                            style={{
                              ...tonePillStyle(effectiveGbotMode === 'live' ? 'ok' : 'warn'),
                              padding: '3px 10px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 700,
                            }}
                          >
                            {effectiveGbotMode === 'live' ? 'Live gbot' : 'Mock Mode'}
                            {effectiveCliVersion ? ` · ${effectiveCliVersion}` : ''}
                          </span>
                          {grokbotConfig?.enabled === false ? (
                            <span
                              style={{
                                ...tonePillStyle('alert'),
                                padding: '3px 10px',
                                borderRadius: 999,
                                fontSize: 11.5,
                                fontWeight: 700,
                              }}
                            >
                              AI Paused
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                          paddingTop: 10,
                          borderTop: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                        }}
                      >
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          {activeCompanionAgent?.title
                            ? activeCompanionAgent.title
                            : 'Only the assigned bot is visible to this child on their desktop.'}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            data-testid="pm-open-setup-wizard-btn"
                            className="xploreos-pill-btn"
                            onClick={() => setPivotTab('setup')}
                          >
                            <Sparkles size={13} />
                            Setup Wizard
                          </button>

                          <button
                            type="button"
                            data-testid="pm-open-parent-cli-btn"
                            className="xploreos-pill-btn xploreos-pill-blue"
                            onClick={() => setPivotTab('terminal')}
                          >
                            <Terminal size={13} />
                            Open Parent CLI
                          </button>

                          {activeChildIsCustomCompanion && child ? (
                            <button
                              type="button"
                              disabled={grokbotBusy !== null}
                              className="xploreos-pill-btn"
                              onClick={() => void handleResetChildBot()}
                            >
                              <RotateCcw size={13} />
                              {grokbotBusy === 'reset-child-bot' ? 'Resetting…' : 'Reset to Default'}
                            </button>
                          ) : null}

                          <button
                            type="button"
                            disabled={grokbotBusy !== null}
                            className={`xploreos-pill-btn ${grokbotConfig?.enabled === false ? 'xploreos-pill-green' : 'xploreos-pill-amber'}`}
                            onClick={() => {
                              const nextEnabled = grokbotConfig?.enabled === false;
                              void handleUpdateGrokbotConfig(
                                'toggle-enabled',
                                { enabled: nextEnabled },
                                nextEnabled ? 'AI Companion resumed for explorers.' : 'AI Companion paused.'
                              );
                            }}
                          >
                            {grokbotConfig?.enabled === false ? <Play size={13} /> : <Pause size={13} />}
                            {grokbotBusy === 'toggle-enabled'
                              ? 'Saving…'
                              : grokbotConfig?.enabled === false
                                ? 'Resume AI'
                                : 'Pause AI'}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Quick Test Prompt (gbot send) */}
                    <form
                      data-testid="pm-grokbot-test-form"
                      className="pm-subcard"
                      style={{ gap: 10 }}
                      onSubmit={(event) => void handleRunTestPrompt(event)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <Terminal size={15} color="var(--xplore-accent-cyan, #38BDF8)" />
                          <strong style={{ fontSize: 14 }}>Quick Test Prompt (gbot send)</strong>
                        </div>
                        <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          Parent sandbox — does not add to {child?.displayName ?? 'child'}&apos;s chat log
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        {grokbotAgents.length > 0 ? (
                          <select
                            aria-label="Bot to test"
                            className="pm-input"
                            value={testTargetAgentId || activeChildCompanionId}
                            onChange={(event) => setTestTargetAgentId(event.target.value)}
                            style={{ minWidth: 168, padding: '8px 10px' }}
                          >
                            {grokbotAgents.map((agent) => (
                              <option key={agent.agentId} value={agent.agentId}>
                                {agent.name}
                                {agent.agentId === activeChildCompanionId ? ' (Active)' : ''}
                              </option>
                            ))}
                          </select>
                        ) : null}

                        <input
                          type="text"
                          className="pm-input"
                          value={testPromptText}
                          onChange={(event) => setTestPromptText(event.target.value)}
                          placeholder={`Ask ${activeChildCompanionName} a sample kid question (e.g., Why is the sky blue?)`}
                          aria-label="Test prompt"
                          style={{ flex: 1, minWidth: 220 }}
                        />

                        <button
                          type="submit"
                          disabled={grokbotBusy !== null || !testPromptText.trim()}
                          className="xploreos-pill-btn xploreos-pill-blue"
                          style={{ padding: '8px 14px' }}
                        >
                          <Send size={13} />
                          {grokbotBusy === 'test-send' ? 'Testing…' : 'Test Bot'}
                        </button>
                      </div>

                      {testResult ? (
                        <div
                          style={{
                            padding: '10px 12px',
                            borderRadius: 11,
                            background: 'var(--xplore-surface-input, #171E2B)',
                            border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.12))',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: 13 }}>{testResult.botName}</strong>
                              <span
                                className="pm-mono"
                                style={{
                                  ...tonePillStyle(testResult.mode === 'live' ? 'ok' : 'neutral'),
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                  fontSize: 11,
                                  fontWeight: 700,
                                }}
                              >
                                {testResult.mode} · {testResult.durationMs}ms
                              </span>
                            </div>
                            <button
                              type="button"
                              className="pm-icon-btn"
                              aria-label="Dismiss test reply"
                              onClick={() => setTestResult(null)}
                            >
                              <X size={14} />
                            </button>
                          </div>
                          <div style={{ fontSize: 13.5, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{testResult.reply}</div>
                        </div>
                      ) : null}
                    </form>

                    {/* Create / Edit Bot Form (gbot bots create / gbot bots update) */}
                    {botFormMode !== 'closed' ? (
                      <form
                        className="pm-subcard"
                        style={{
                          gap: 12,
                          borderColor: 'var(--xplore-accent-cyan, #38BDF8)',
                        }}
                        onSubmit={(event) => void handleSubmitBotForm(event)}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 15 }}>
                            {botFormMode === 'edit'
                              ? `Edit Bot Instructions (${botNameDraft || editingBotRef})`
                              : 'Create Kid-Safe Bot (gbot bots create)'}
                          </strong>
                          <button
                            type="button"
                            className="xploreos-pill-btn"
                            style={{ padding: '4px 10px', fontSize: 12 }}
                            onClick={() => {
                              setBotFormMode('closed');
                              setEditingBotRef(null);
                            }}
                          >
                            <X size={13} />
                            Cancel
                          </button>
                        </div>

                        {/* 1-Click Kid-Safe Preset Templates */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            1-Click Kid-Safe Presets
                          </span>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {KID_SAFE_BOT_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                className="xploreos-pill-btn"
                                style={{ padding: '5px 10px', fontSize: 12 }}
                                onClick={() => applyBotPreset(preset)}
                              >
                                <span
                                  aria-hidden="true"
                                  style={{
                                    width: 8,
                                    height: 8,
                                    borderRadius: '50%',
                                    background: gbotColorHex(preset.avatarColor),
                                    flexShrink: 0,
                                  }}
                                />
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="pm-bento-2">
                          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontWeight: 600 }}>
                            <span>Bot Name</span>
                            <input
                              type="text"
                              required
                              maxLength={64}
                              className="pm-input"
                              value={botNameDraft}
                              onChange={(event) => setBotNameDraft(event.target.value)}
                              placeholder="e.g., Astro"
                            />
                          </label>

                          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontWeight: 600 }}>
                            <span>Title / Role</span>
                            <input
                              type="text"
                              maxLength={80}
                              className="pm-input"
                              value={botTitleDraft}
                              onChange={(event) => setBotTitleDraft(event.target.value)}
                              placeholder="e.g., Space & Science Tutor"
                            />
                          </label>
                        </div>

                        <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontWeight: 600 }}>
                          <span>Instructions (--description)</span>
                          <textarea
                            rows={4}
                            maxLength={2000}
                            className="pm-input"
                            value={botDescDraft}
                            onChange={(event) => setBotDescDraft(event.target.value)}
                            placeholder="Describe the bot's personality, teaching style, and kid-safety boundaries..."
                            style={{ resize: 'vertical', lineHeight: 1.45 }}
                          />
                        </label>

                        <div className="pm-bento-2">
                          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontWeight: 600 }}>
                            <span>Avatar Shape</span>
                            <select
                              className="pm-input"
                              value={botShapeDraft}
                              onChange={(event) => {
                                const val = event.target.value;
                                if (isGbotShape(val)) setBotShapeDraft(val);
                              }}
                            >
                              {GBOT_AVATAR_SHAPES.map((shape) => (
                                <option key={shape} value={shape}>
                                  {shape}
                                </option>
                              ))}
                            </select>
                          </label>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Avatar Color ({botColorDraft})</span>
                            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
                              {GBOT_AVATAR_COLORS.map((color) => {
                                const selected = botColorDraft === color;
                                return (
                                  <button
                                    key={color}
                                    type="button"
                                    className="pm-swatch-btn"
                                    aria-label={`Color ${color}`}
                                    aria-pressed={selected}
                                    title={color}
                                    onClick={() => setBotColorDraft(color)}
                                    style={{
                                      background: GBOT_COLOR_HEX[color],
                                      border: selected
                                        ? '2.5px solid var(--xplore-text-primary, #F3F4F6)'
                                        : '1.5px solid var(--xplore-border-strong, rgba(255, 255, 255, 0.26))',
                                      boxShadow: selected ? '0 0 0 2px var(--xplore-accent-cyan, #38BDF8)' : 'none',
                                    }}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {botFormMode === 'create' ? (
                          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', paddingTop: 4 }}>
                            {child ? (
                              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, cursor: 'pointer' }}>
                                <input
                                  type="checkbox"
                                  checked={botAssignOnCreate}
                                  onChange={(event) => setBotAssignOnCreate(event.target.checked)}
                                  style={{ width: 16, height: 16, accentColor: 'var(--xplore-accent-cyan, #38BDF8)' }}
                                />
                                <span>Assign immediately to {child.displayName}</span>
                              </label>
                            ) : null}

                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, cursor: 'pointer' }}>
                              <input
                                type="checkbox"
                                checked={botDefaultOnCreate}
                                onChange={(event) => setBotDefaultOnCreate(event.target.checked)}
                                style={{ width: 16, height: 16, accentColor: 'var(--xplore-accent-cyan, #38BDF8)' }}
                              />
                              <span>Set as household default</span>
                            </label>
                          </div>
                        ) : null}

                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
                          <button
                            type="submit"
                            disabled={grokbotBusy !== null || !botNameDraft.trim()}
                            className="xploreos-pill-btn xploreos-pill-green"
                            style={{ padding: '8px 16px' }}
                          >
                            <Check size={14} />
                            {grokbotBusy === 'save-bot'
                              ? 'Saving…'
                              : botFormMode === 'edit'
                                ? 'Save Bot Changes'
                                : 'Create Kid-Safe Bot'}
                          </button>
                          <button
                            type="button"
                            className="xploreos-pill-btn"
                            onClick={() => {
                              setBotFormMode('closed');
                              setEditingBotRef(null);
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : null}

                    {/* Available Bots Roster (gbot bots list) */}
                    <div data-testid="pm-grokbot-roster" className="pm-subcard" style={{ gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong style={{ fontSize: 15 }}>Available Bots (gbot bots list)</strong>
                          <span
                            className="pm-tabular"
                            style={{
                              ...tonePillStyle('neutral'),
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 700,
                            }}
                          >
                            {filteredGrokbotAgents.length}
                            {botSearch.trim() ? `/${grokbotAgents.length}` : ''}
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                            <Search
                              size={13}
                              style={{
                                position: 'absolute',
                                left: 10,
                                color: 'var(--xplore-text-muted, #9CA3AF)',
                                pointerEvents: 'none',
                              }}
                            />
                            <input
                              type="search"
                              className="pm-input"
                              value={botSearch}
                              onChange={(event) => setBotSearch(event.target.value)}
                              placeholder="Search bots…"
                              aria-label="Search bots"
                              style={{ padding: '6px 10px 6px 28px', fontSize: 12.5, width: 175 }}
                            />
                          </div>

                          <button
                            type="button"
                            disabled={grokbotAgentsLoading}
                            className="xploreos-pill-btn"
                            style={{ padding: '6px 11px', fontSize: 12.5 }}
                            onClick={() => {
                              void reload();
                              void loadGrokbotCatalog(child?.id);
                            }}
                          >
                            <RefreshCw size={13} />
                            {grokbotAgentsLoading ? 'Loading…' : 'Refresh'}
                          </button>

                          <button
                            type="button"
                            data-testid="pm-grokbot-create-btn"
                            className={`xploreos-pill-btn ${botFormMode === 'create' ? 'xploreos-pill-amber' : 'xploreos-pill-blue'}`}
                            style={{ padding: '6px 12px', fontSize: 12.5 }}
                            onClick={openCreateBotForm}
                          >
                            <Plus size={14} />
                            {botFormMode === 'create' ? 'Close Form' : 'Create Kid-Safe Bot'}
                          </button>
                        </div>
                      </div>

                      {grokbotAgentsLoading && grokbotAgents.length === 0 ? (
                        <div style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)', padding: '8px 0' }}>
                          Loading available bots from gbot…
                        </div>
                      ) : filteredGrokbotAgents.length === 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 0' }}>
                          <div style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            {grokbotAgents.length === 0
                              ? 'No live bots synced yet. Sign into Grokbot, enter a Gateway URL + Token, or switch to Local Mock Mode to preview bots offline.'
                              : `No bots match “${botSearch.trim()}”.`}
                          </div>
                          {grokbotAgents.length === 0 ? (
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="xploreos-pill-btn xploreos-pill-blue"
                                style={{ padding: '6px 12px', fontSize: 12.5 }}
                                onClick={() => setPivotTab('login')}
                              >
                                Open Grokbot Login
                              </button>
                              {(grokbotConfigOverride ?? overview?.grokbot?.config)?.mode === 'live' ? (
                                <button
                                  type="button"
                                  disabled={grokbotBusy !== null}
                                  className="xploreos-pill-btn"
                                  style={{ padding: '6px 12px', fontSize: 12.5 }}
                                  onClick={() =>
                                    void handleUpdateGrokbotConfig(
                                      'mode-mock',
                                      { mode: 'mock', engine: 'mock' },
                                      'Switched to Local Mock Roster.'
                                    )
                                  }
                                >
                                  Use Local Mock Roster
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {filteredGrokbotAgents.map((agent) => {
                            const isAssignedToChild = agent.agentId === activeChildCompanionId;
                            const isHouseholdDefault = agent.agentId === defaultAgentId;
                            const isConfirmingDelete = confirmDeleteBotRef === agent.agentId;
                            return (
                              <div
                                key={agent.agentId}
                                style={{
                                  padding: '12px 14px',
                                  borderRadius: 12,
                                  background: 'var(--xplore-surface-input, #171E2B)',
                                  border: isAssignedToChild
                                    ? '1.5px solid rgba(16, 185, 129, 0.55)'
                                    : '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.11))',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 8,
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                                    <span
                                      aria-hidden="true"
                                      style={{
                                        width: 14,
                                        height: 14,
                                        borderRadius: '50%',
                                        background: gbotColorHex(agent.avatarColor),
                                        border: '1.5px solid var(--xplore-border-strong, rgba(255, 255, 255, 0.28))',
                                        flexShrink: 0,
                                      }}
                                    />
                                    <div style={{ minWidth: 0 }}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                                        <strong style={{ fontSize: 14.5 }}>{agent.name}</strong>
                                        {agent.title ? (
                                          <span style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                            · {agent.title}
                                          </span>
                                        ) : null}
                                        {agent.avatarShape ? (
                                          <span
                                            className="pm-mono"
                                            style={{
                                              fontSize: 11,
                                              padding: '1px 7px',
                                              borderRadius: 999,
                                              background: 'var(--xplore-surface-tile, #1D2534)',
                                              border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                              color: 'var(--xplore-text-muted, #9CA3AF)',
                                            }}
                                          >
                                            {agent.avatarShape}
                                          </span>
                                        ) : null}
                                      </div>
                                      <div className="pm-mono" style={{ fontSize: 11, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 1 }}>
                                        {agent.agentId}
                                      </div>
                                    </div>
                                  </div>

                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <span
                                      style={{
                                        ...tonePillStyle(isAssignedToChild ? 'ok' : 'neutral'),
                                        padding: '3px 9px',
                                        borderRadius: 999,
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                      }}
                                    >
                                      {isAssignedToChild
                                        ? `Assigned to ${child?.displayName ?? 'Explorer'}`
                                        : 'Hidden from child'}
                                    </span>
                                    {isHouseholdDefault ? (
                                      <span
                                        style={{
                                          ...tonePillStyle('neutral'),
                                          padding: '3px 9px',
                                          borderRadius: 999,
                                          fontSize: 11,
                                          fontWeight: 700,
                                        }}
                                      >
                                        Default
                                      </span>
                                    ) : null}
                                  </div>
                                </div>

                                <div
                                  style={{
                                    fontSize: 12.5,
                                    color: 'var(--xplore-text-secondary, #D1D5DB)',
                                    lineHeight: 1.45,
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                  }}
                                >
                                  {agent.description?.trim() || 'No custom instructions set yet.'}
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', paddingTop: 2 }}>
                                  {child ? (
                                    <button
                                      type="button"
                                      disabled={grokbotBusy !== null || isAssignedToChild}
                                      className={`xploreos-pill-btn ${isAssignedToChild ? 'xploreos-pill-green' : 'xploreos-pill-blue'}`}
                                      style={{ padding: '5px 11px', fontSize: 12 }}
                                      onClick={() => void handleAssignBotToChild(agent)}
                                    >
                                      <Check size={13} />
                                      {grokbotBusy === `assign:${agent.agentId}`
                                        ? 'Assigning…'
                                        : isAssignedToChild
                                          ? `Active for ${child.displayName}`
                                          : `Select for ${child.displayName}`}
                                    </button>
                                  ) : null}

                                  <button
                                    type="button"
                                    disabled={grokbotBusy !== null || isHouseholdDefault}
                                    className="xploreos-pill-btn"
                                    style={{ padding: '5px 10px', fontSize: 12 }}
                                    onClick={() => void handleSetDefaultBot(agent)}
                                  >
                                    {grokbotBusy === `default:${agent.agentId}`
                                      ? 'Saving…'
                                      : isHouseholdDefault
                                        ? 'Household Default'
                                        : 'Set Default'}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={grokbotBusy !== null}
                                    className="xploreos-pill-btn"
                                    style={{ padding: '5px 10px', fontSize: 12 }}
                                    onClick={() => openEditBotForm(agent)}
                                  >
                                    <Pencil size={12} />
                                    Edit
                                  </button>

                                  {isConfirmingDelete ? (
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                      <button
                                        type="button"
                                        disabled={grokbotBusy !== null}
                                        className="xploreos-pill-btn xploreos-pill-danger"
                                        style={{ padding: '5px 10px', fontSize: 12 }}
                                        onClick={() => void handleDeleteBot(agent)}
                                      >
                                        <Trash2 size={12} />
                                        {grokbotBusy === `delete:${agent.agentId}` ? 'Deleting…' : 'Confirm Delete'}
                                      </button>
                                      <button
                                        type="button"
                                        className="xploreos-pill-btn"
                                        style={{ padding: '5px 9px', fontSize: 12 }}
                                        onClick={() => setConfirmDeleteBotRef(null)}
                                      >
                                        Cancel
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={grokbotBusy !== null || isHouseholdDefault}
                                      title={
                                        isHouseholdDefault
                                          ? 'Choose another default bot before deleting this one.'
                                          : `Delete ${agent.name}`
                                      }
                                      className="xploreos-pill-btn xploreos-pill-danger"
                                      style={{ padding: '5px 10px', fontSize: 12 }}
                                      onClick={() => setConfirmDeleteBotRef(agent.agentId)}
                                    >
                                      <Trash2 size={12} />
                                      Delete
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}

                {/* ======================================================
                    TAB 2: GROKBOT LOGIN & CLI (Option B + Bridge Mode)
                   ====================================================== */}
                {pivotTab === 'login' ? (
                  <>
                    {/* 3 Live Status Cards */}
                    <div className="pm-bento-3">
                      {/* Card 1: Thick Client */}
                      <div className="pm-subcard">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            Thick Client
                          </span>
                          <span
                            style={{
                              ...tonePillStyle(
                                effectiveGrokbotSession?.serviceState === 'running'
                                  ? 'ok'
                                  : effectiveGrokbotSession?.serviceState === 'error'
                                    ? 'alert'
                                    : 'warn'
                              ),
                              padding: '3px 9px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 700,
                            }}
                          >
                            {effectiveGrokbotSession?.serviceState === 'running'
                              ? 'Running'
                              : effectiveGrokbotSession?.serviceState === 'error'
                                ? 'Error'
                                : 'Stopped'}
                          </span>
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>
                          {effectiveGrokbotSession?.appInstalled === false || effectiveGrokbotSession?.clientKind === 'none'
                            ? 'App Not Installed'
                            : effectiveGrokbotSession?.clientKind === 'chromium-fallback'
                              ? 'Web Fallback (Install Native App)'
                              : 'Grok Bot Desktop (Native)'}
                        </div>
                        <div className="pm-mono" style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          {effectiveGrokbotSession?.appVersion
                            ? /^\d/.test(effectiveGrokbotSession.appVersion)
                              ? `v${effectiveGrokbotSession.appVersion}`
                              : effectiveGrokbotSession.appVersion
                            : 'Background service'}
                        </div>
                      </div>

                      {/* Card 2: Account Session */}
                      <div className="pm-subcard">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            Account Session
                          </span>
                          <span
                            style={{
                              ...tonePillStyle(
                                effectiveGrokbotSession?.authState === 'authenticated'
                                  ? 'ok'
                                  : effectiveGrokbotSession?.authState === 'expired'
                                    ? 'alert'
                                    : 'warn'
                              ),
                              padding: '3px 9px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 700,
                            }}
                          >
                            {effectiveGrokbotSession?.authState === 'authenticated'
                              ? 'Signed In'
                              : effectiveGrokbotSession?.authState === 'expired'
                                ? 'Expired'
                                : effectiveGrokbotSession?.authState === 'checking'
                                  ? 'Checking…'
                                  : 'Sign-In Needed'}
                          </span>
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>
                          {effectiveGrokbotSession?.activeAuthMode === 'local_display'
                            ? 'On-Device Sign-In Active'
                            : effectiveGrokbotSession?.activeAuthMode === 'remote_stream'
                              ? 'Remote Stream Active'
                              : 'Quiet Background Mode'}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          Parent-only account login
                        </div>
                      </div>

                      {/* Card 3: CLI Proxy */}
                      <div className="pm-subcard">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            CLI Proxy (grok-bot-cli)
                          </span>
                          <span
                            style={{
                              ...tonePillStyle(effectiveGrokbotSession?.cliHealthy ? 'ok' : 'warn'),
                              padding: '3px 9px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 700,
                            }}
                          >
                            {effectiveGrokbotSession?.cliHealthy ? 'Connected' : 'Offline'}
                          </span>
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>
                          {effectiveGrokbotSession?.cliHealthy ? 'Compass Ready' : 'Waiting for Login'}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          Checked {formatShortTime(effectiveGrokbotSession?.lastCheckedAt)}
                          {effectiveCliVersion ? ` · ${effectiveCliVersion}` : ''}
                        </div>
                      </div>
                    </div>

                    {/* Bridge Mode Switch (Local Mock vs Live grok-bot-cli) */}
                    <div className="pm-subcard" style={{ gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ fontSize: 14.5, fontWeight: 700 }}>Bridge Mode</div>
                          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
                            Switch between the offline Local Mock companion and the live <code className="pm-mono">grok-bot-cli</code> bridge on this device.
                            {grokbotConfig?.gatewayUrl ? ` Gateway: ${grokbotConfig.gatewayUrl}` : ''}
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            disabled={grokbotBusy !== null}
                            aria-pressed={grokbotConfig?.mode !== 'live'}
                            className={`xploreos-pill-btn ${grokbotConfig?.mode !== 'live' ? 'xploreos-pill-blue' : ''}`}
                            onClick={() =>
                              void handleUpdateGrokbotConfig(
                                'mode-mock',
                                { mode: 'mock', engine: 'mock' },
                                'Switched Grokbot bridge to Local Mock mode.'
                              )
                            }
                          >
                            {grokbotBusy === 'mode-mock' ? 'Switching…' : 'Local Mock'}
                          </button>

                          <button
                            type="button"
                            disabled={grokbotBusy !== null}
                            aria-pressed={grokbotConfig?.mode === 'live'}
                            className={`xploreos-pill-btn ${grokbotConfig?.mode === 'live' ? 'xploreos-pill-green' : ''}`}
                            onClick={() =>
                              void handleUpdateGrokbotConfig(
                                'mode-live',
                                { mode: 'live', engine: 'grok-bot-cli' },
                                'Switched Grokbot bridge to Live grok-bot-cli mode.'
                              )
                            }
                          >
                            <Terminal size={13} />
                            {grokbotBusy === 'mode-live' ? 'Switching…' : 'Live grok-bot-cli'}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Local Display Active Banner (Option B) */}
                    {effectiveGrokbotSession?.activeAuthMode === 'local_display' ? (
                      <div
                        data-testid="parent-grokbot-local-banner"
                        style={{
                          padding: '14px 16px',
                          borderRadius: 14,
                          background: 'rgba(56, 189, 248, 0.13)',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 240 }}>
                          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--xplore-text-primary, #F3F4F6)' }}>
                            Grokbot Sign-In Workspace Open (Polling every 3s)
                          </div>
                          <div style={{ fontSize: 13, color: 'var(--xplore-text-secondary, #D1D5DB)' }}>
                            Grokbot app is open on the secure Parent workspace — sign in with the built-in keyboard, then click <strong>◀ Close Login &amp; Return (F12)</strong> at the top of the screen or press <strong>F12</strong> anytime when finished.
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={grokbotBusy !== null}
                          className="xploreos-pill-btn xploreos-pill-amber"
                          style={{ padding: '8px 14px', fontSize: 13 }}
                          onClick={() =>
                            void handleGrokbotAction(
                              'stop',
                              () => stopParentGrokbotAuth(token),
                              'Grokbot returned to quiet background mode.'
                            )
                          }
                        >
                          {grokbotBusy === 'stop' ? 'Closing…' : 'Close & Return to Background'}
                        </button>
                      </div>
                    ) : null}

                    {effectiveGrokbotSession?.lastAuthError ? (
                      <div
                        style={{
                          padding: '10px 14px',
                          borderRadius: 12,
                          background: 'rgba(239, 68, 68, 0.12)',
                          border: '1px solid rgba(239, 68, 68, 0.35)',
                          color: 'var(--xplore-semantic-stop, #EF4444)',
                          fontSize: 13,
                        }}
                      >
                        Last Grokbot auth note: {effectiveGrokbotSession.lastAuthError}
                      </div>
                    ) : null}

                    {/* Primary & Secondary Actions */}
                    <div className="pm-subcard" style={{ gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                        <div>
                          <div style={{ fontSize: 15, fontWeight: 700 }}>On-Device Grokbot App Sign-In</div>
                          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
                            Opens the Grokbot desktop window directly on this device’s secure Parent workspace so you can sign in locally with the keyboard.
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid="parent-open-grokbot-local-btn"
                          disabled={grokbotBusy !== null || effectiveGrokbotSession?.activeAuthMode === 'local_display'}
                          className="xploreos-pill-btn xploreos-pill-blue"
                          style={{ padding: '10px 16px', fontSize: 14, fontWeight: 700 }}
                          onClick={() =>
                            void handleGrokbotAction(
                              'start',
                              () => startParentGrokbotAuth(token, 'local_display'),
                              'Opened Grokbot app on this Mac’s secure Parent workspace.'
                            )
                          }
                        >
                          <Play size={15} />
                          {grokbotBusy === 'start'
                            ? 'Opening Grokbot…'
                            : effectiveGrokbotSession?.activeAuthMode === 'local_display'
                              ? 'Grokbot Open on This Mac'
                              : 'Open Grokbot App on This Mac'}
                        </button>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          gap: 8,
                          flexWrap: 'wrap',
                          paddingTop: 10,
                          borderTop: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                        }}
                      >
                        <button
                          type="button"
                          data-testid="pm-login-open-parent-cli-btn"
                          className="xploreos-pill-btn xploreos-pill-blue"
                          onClick={() => setPivotTab('terminal')}
                        >
                          <Terminal size={14} />
                          Open Parent CLI
                        </button>

                        <button
                          type="button"
                          data-testid="pm-login-open-wizard-btn"
                          className="xploreos-pill-btn"
                          onClick={() => setPivotTab('setup')}
                        >
                          <Sparkles size={14} />
                          Run Setup Wizard
                        </button>

                        <button
                          type="button"
                          disabled={grokbotBusy !== null}
                          className="xploreos-pill-btn xploreos-pill-green"
                          onClick={() =>
                            void handleGrokbotAction(
                              'test',
                              () => testParentGrokbotCli(token),
                              'Checked grok-bot-cli connection.'
                            )
                          }
                        >
                          <Terminal size={14} />
                          {grokbotBusy === 'test' ? 'Testing CLI…' : 'Test CLI Connection'}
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
                          <RotateCcw size={14} />
                          {grokbotBusy === 'restart' ? 'Restarting…' : 'Restart Background App'}
                        </button>

                        {confirmResetGrokbot ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              disabled={grokbotBusy !== null}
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
                              <Trash2 size={14} />
                              Confirm Sign Out &amp; Reset
                            </button>
                            <button
                              type="button"
                              className="xploreos-pill-btn"
                              onClick={() => setConfirmResetGrokbot(false)}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={grokbotBusy !== null}
                            className="xploreos-pill-btn xploreos-pill-danger"
                            onClick={() => setConfirmResetGrokbot(true)}
                          >
                            <Trash2 size={14} />
                            Sign Out &amp; Reset Session
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                ) : null}

                {/* ======================================================
                    TAB 3: GUARDRAILS & SKILLS
                   ====================================================== */}
                {pivotTab === 'guardrails' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="pm-bento-2">
                      {/* Kid Safety Guardrails (2-Column Squircle Toggle-Box Grid) */}
                      <div className="pm-subcard" style={{ gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <ShieldCheck size={16} color="var(--xplore-semantic-ok, #10B981)" />
                          <strong style={{ fontSize: 14.5 }}>Kid Safety Guardrails</strong>
                        </div>

                        <div data-testid="pm-compass-guardrails-grid" className="pm-box-grid-2">
                          {(
                            [
                              {
                                key: 'redactPii',
                                label: 'Redact PII',
                                detail: 'Strips emails, phones & addresses locally.',
                                value: grokbotConfig?.redactPii ?? true,
                                accent: 'emerald' as TileAccent,
                              },
                              {
                                key: 'blockExternalLinks',
                                label: 'Block External Links',
                                detail: 'Replaces web URLs with safe hidden pills.',
                                value: grokbotConfig?.blockExternalLinks ?? true,
                                accent: 'sky' as TileAccent,
                              },
                              {
                                key: 'ageFilterEnabled',
                                label: 'Age Filter',
                                detail: 'Keeps reading level & tone kid-friendly.',
                                value: grokbotConfig?.ageFilterEnabled ?? true,
                                accent: 'purple' as TileAccent,
                              },
                              {
                                key: 'autoModerate',
                                label: 'Auto-Moderate',
                                detail: 'Screens prompts & replies automatically.',
                                value: grokbotConfig?.autoModerate ?? true,
                                accent: 'amber' as TileAccent,
                              },
                            ] as const
                          ).map((guard) => (
                            <button
                              key={guard.key}
                              type="button"
                              data-testid={`pm-guardrail-${guard.key}`}
                              disabled={grokbotBusy !== null}
                              aria-pressed={guard.value}
                              className={`pm-toggle-box ${guard.value ? 'active-ok' : ''}`}
                              onClick={() =>
                                void handleUpdateGrokbotConfig(
                                  `guard:${guard.key}`,
                                  { [guard.key]: !guard.value },
                                  `${guard.label} turned ${!guard.value ? 'ON' : 'OFF'}.`
                                )
                              }
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.25 }}>{guard.label}</div>
                                <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 3, lineHeight: 1.3 }}>
                                  {guard.detail}
                                </div>
                              </div>
                              <div className="pm-box-foot">
                                <span className={`pm-icon-sq sm accent-${guard.value ? guard.accent : 'teal'}`} aria-hidden="true">
                                  <ShieldCheck size={14} />
                                </span>
                                <span
                                  style={{
                                    ...tonePillStyle(guard.value ? 'ok' : 'neutral'),
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    padding: '2px 9px',
                                    borderRadius: 999,
                                  }}
                                >
                                  {guard.value ? 'ON' : 'OFF'}
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Rate Limits & Curiosity Coins */}
                      <div className="pm-subcard" style={{ gap: 14 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <Coins size={16} color="#F59E0B" />
                          <strong style={{ fontSize: 14.5 }}>Hourly Limits &amp; Curiosity Coins</strong>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: 13, fontWeight: 600 }}>Max Messages / Hour</span>
                            <strong className="pm-tabular" style={{ fontSize: 14, color: 'var(--xplore-accent-cyan, #38BDF8)' }}>
                              {grokbotConfig?.maxMessagesPerHour ?? 20}/hr
                            </strong>
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {[10, 15, 20, 30, 50].map((val) => {
                              const active = (grokbotConfig?.maxMessagesPerHour ?? 20) === val;
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  disabled={grokbotBusy !== null}
                                  aria-pressed={active}
                                  className={`xploreos-pill-btn pm-tabular ${active ? 'xploreos-pill-blue' : ''}`}
                                  style={{ padding: '5px 11px', fontSize: 12.5 }}
                                  onClick={() =>
                                    void handleUpdateGrokbotConfig(
                                      `rate:${val}`,
                                      { maxMessagesPerHour: val },
                                      `Set hourly AI limit to ${val} messages/hr.`
                                    )
                                  }
                                >
                                  {val}/hr
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: 13, fontWeight: 600 }}>Curiosity Coins / Quest</span>
                            <strong className="pm-tabular" style={{ fontSize: 14, color: '#F59E0B' }}>
                              +{grokbotConfig?.earnCoinsPerQuest ?? 5} coins
                            </strong>
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {[0, 3, 5, 10].map((val) => {
                              const active = (grokbotConfig?.earnCoinsPerQuest ?? 5) === val;
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  disabled={grokbotBusy !== null}
                                  aria-pressed={active}
                                  className={`xploreos-pill-btn pm-tabular ${active ? 'xploreos-pill-amber' : ''}`}
                                  style={{ padding: '5px 11px', fontSize: 12.5 }}
                                  onClick={() =>
                                    void handleUpdateGrokbotConfig(
                                      `coins:${val}`,
                                      { earnCoinsPerQuest: val },
                                      val === 0
                                        ? 'Disabled Curiosity Coin bonuses for AI chats.'
                                        : `Curiosity Coin bonus set to +${val} coins.`
                                    )
                                  }
                                >
                                  {val === 0 ? 'Off (0)' : `+${val} Coins`}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 'auto' }}>
                          All child messages pass through the local air-gap sanitizer before reaching <code className="pm-mono">gbot</code>.
                        </div>
                      </div>
                    </div>

                    {/* Shared Skill Library (gbot skills list) */}
                    <div className="pm-subcard" style={{ gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Wrench size={15} color="var(--xplore-accent-cyan, #38BDF8)" />
                          <strong style={{ fontSize: 14.5 }}>Shared Skill Library (gbot skills list)</strong>
                          <span
                            className="pm-tabular"
                            style={{
                              ...tonePillStyle('neutral'),
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 700,
                            }}
                          >
                            {grokbotSkills.length}
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {grokbotSkillsMode ? (
                            <span
                              className="pm-mono"
                              style={{
                                ...tonePillStyle(grokbotSkillsMode === 'live' ? 'ok' : 'neutral'),
                                padding: '2px 8px',
                                borderRadius: 999,
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              {grokbotSkillsMode}
                            </span>
                          ) : null}
                          <button
                            type="button"
                            disabled={grokbotSkillsLoading}
                            className="xploreos-pill-btn"
                            style={{ padding: '5px 10px', fontSize: 12 }}
                            onClick={() => void loadGrokbotCatalog(child?.id)}
                          >
                            <RefreshCw size={12} />
                            {grokbotSkillsLoading ? 'Refreshing…' : 'Refresh'}
                          </button>
                        </div>
                      </div>

                      {grokbotSkillsLoading && grokbotSkills.length === 0 ? (
                        <div style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          Loading shared skills from gbot…
                        </div>
                      ) : grokbotSkills.length === 0 ? (
                        <div style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          No shared skills reported by <code className="pm-mono">gbot skills list</code>.
                        </div>
                      ) : (
                        <div className="pm-bento-2">
                          {grokbotSkills.map((skill) => (
                            <div
                              key={skill.id}
                              style={{
                                padding: '10px 12px',
                                borderRadius: 11,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 5,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                <strong style={{ fontSize: 13.5 }}>{skill.name}</strong>
                                <span
                                  style={{
                                    ...tonePillStyle(skillSourceTone(skill.source)),
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    fontSize: 11,
                                    fontWeight: 700,
                                    textTransform: 'lowercase',
                                    flexShrink: 0,
                                  }}
                                >
                                  {skill.source}
                                </span>
                              </div>
                              {skill.description ? (
                                <div style={{ fontSize: 12, color: 'var(--xplore-text-secondary, #D1D5DB)', lineHeight: 1.4 }}>
                                  {skill.description}
                                </div>
                              ) : null}
                              <div className="pm-mono" style={{ fontSize: 11, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                {skill.id}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}

                {/* ======================================================
                    TAB 4: TRANSCRIPT
                   ====================================================== */}
                {pivotTab === 'activity' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="pm-subcard">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong>
                              {child ? `${child.displayName} & ${activeChildCompanionName}` : `${activeChildCompanionName} Transcript`}
                            </strong>
                            <span
                              style={{
                                ...tonePillStyle(grokbotConfig?.enabled === false ? 'alert' : 'ok'),
                                padding: '2px 9px',
                                borderRadius: 999,
                                fontSize: 11.5,
                                fontWeight: 700,
                              }}
                            >
                              {grokbotConfig?.enabled === false
                                ? 'Paused'
                                : grokbotConfig?.mode === 'live'
                                  ? 'Live Engine'
                                  : 'Preview / Mock'}
                            </span>
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 3 }}>
                            Sanitized conversation turns logged: {effectiveTranscriptCount}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          {confirmClearTranscript ? (
                            <>
                              <button
                                type="button"
                                disabled={grokbotBusy !== null}
                                className="xploreos-pill-btn xploreos-pill-danger"
                                style={{ padding: '6px 12px', fontSize: 12.5 }}
                                onClick={() => void handleClearTranscript()}
                              >
                                <Trash2 size={13} />
                                {grokbotBusy === 'clear-transcript' ? 'Clearing…' : 'Confirm Clear'}
                              </button>
                              <button
                                type="button"
                                className="xploreos-pill-btn"
                                style={{ padding: '6px 10px', fontSize: 12.5 }}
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
                              style={{ padding: '6px 12px', fontSize: 12.5 }}
                              onClick={() => setConfirmClearTranscript(true)}
                            >
                              <Trash2 size={13} />
                              Clear Transcript
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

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
                ) : null}
              </div>
            ) : null}

            {/* --------------------------------------------------------
                WORKSPACE 5: GAMES & APP ACCESS
               -------------------------------------------------------- */}
            {activeTile === 'games' ? (
              <>
                {renderPivotBar('Games views', [
                  { id: 'default', label: `Allowed Apps (${allowedAppsCount}/${totalApps})` },
                  { id: 'emubrowser', label: 'EmuBrowser Library' },
                ])}

                {pivotTab === 'emubrowser' ? (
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
                ) : !child ? (
                  <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="pm-subcard" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>
                          Per-Child App Restrictions ({child.displayName})
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          {child.appsRestricted
                            ? `Custom allowlist active — ${child.allowedAppSlugs.length} of ${totalApps} apps enabled.`
                            : 'All catalog apps are currently available to this explorer.'}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`xploreos-pill-btn ${child.appsRestricted ? 'xploreos-pill-amber' : 'xploreos-pill-green'}`}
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
                        {child.appsRestricted ? 'Allow All Apps' : 'Restrict Play Apps'}
                      </button>
                    </div>

                    <div className="pm-bento-2">
                      {(overview?.apps ?? []).map((app) => {
                        const allowed = !child.appsRestricted || child.allowedAppSlugs.includes(app.slug);
                        return (
                          <label
                            key={app.slug}
                            className="pm-subcard"
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              cursor: 'pointer',
                              borderColor: allowed
                                ? 'rgba(56, 189, 248, 0.34)'
                                : 'var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                              <input
                                type="checkbox"
                                checked={allowed}
                                onChange={(event) => {
                                  const known = (overview?.apps ?? []).map((item) => item.slug);
                                  const current = child.appsRestricted ? child.allowedAppSlugs : known;
                                  const next = event.target.checked
                                    ? [...new Set([...current, app.slug])]
                                    : current.filter((slug) => slug !== app.slug);
                                  void save(`/api/kid/parent/children/${child.id}/apps`, 'PUT', { slugs: next });
                                }}
                                style={{ width: 17, height: 17, accentColor: 'var(--xplore-accent-cyan, #38BDF8)', flexShrink: 0 }}
                              />
                              <img
                                src={resolveLoopbackUrl(app.iconUrl)}
                                alt=""
                                width={34}
                                height={34}
                                style={{ borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                              />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {app.title}
                                </div>
                                <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {app.subtitle || app.slug}
                                </div>
                              </div>
                            </div>
                            <span
                              style={{
                                ...tonePillStyle(app.economyTier === 'play' ? 'warn' : 'ok'),
                                fontSize: 11,
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: 999,
                                textTransform: 'uppercase',
                                flexShrink: 0,
                              }}
                            >
                              {app.economyTier}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            ) : null}

            {/* --------------------------------------------------------
                WORKSPACE 6: CLUBHOUSE MAIL
               -------------------------------------------------------- */}
            {activeTile === 'clubhouse-mail' ? (
              <>
                {renderPivotBar('Clubhouse Mail views', [
                  { id: 'default', label: `Quarantine Review (${quarantineCount})` },
                ])}

                {quarantineCount === 0 ? (
                  <div className="pm-subcard" style={{ alignItems: 'center', padding: 26, textAlign: 'center' }}>
                    <CheckCircle2 size={28} color="var(--xplore-semantic-ok, #10B981)" />
                    <strong style={{ fontSize: 15 }}>Inbox Clear</strong>
                    <span style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      No mail is waiting for parent review.
                    </span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {(overview?.quarantine ?? []).map((item) => (
                      <div key={item.id} className="pm-subcard">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                          <div>
                            <strong style={{ fontSize: 14.5 }}>
                              {item.childName ? `${item.childName}: ` : ''}
                              {item.subjectPlain}
                            </strong>
                            <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
                              {item.reason}
                            </div>
                          </div>
                          <span
                            style={{
                              ...tonePillStyle('alert'),
                              fontSize: 11.5,
                              fontWeight: 700,
                              padding: '3px 9px',
                              borderRadius: 999,
                            }}
                          >
                            Held
                          </span>
                        </div>

                        {!item.profileId && (overview?.children.length ?? 0) > 1 ? (
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                            <span>Deliver to</span>
                            <select
                              className="pm-input"
                              style={{ padding: '5px 9px' }}
                              value={mailChild[item.id] ?? overview?.children[0]?.id ?? ''}
                              onChange={(event) => setMailChild((prev) => ({ ...prev, [item.id]: event.target.value }))}
                            >
                              {overview?.children.map((explorer) => (
                                <option key={explorer.id} value={explorer.id}>
                                  {explorer.displayName}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : null}

                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                          <button
                            type="button"
                            className="xploreos-pill-btn xploreos-pill-green"
                            onClick={() =>
                              void save(
                                `/api/kid/parent/mail/${item.id}`,
                                'POST',
                                {
                                  action: 'approve_once',
                                  profileId: item.profileId || mailChild[item.id] || overview?.children[0]?.id,
                                },
                                'Approved mail for delivery.'
                              )
                            }
                          >
                            <Check size={14} />
                            Approve once
                          </button>
                          <button
                            type="button"
                            className="xploreos-pill-btn xploreos-pill-blue"
                            onClick={() =>
                              void save(
                                `/api/kid/parent/mail/${item.id}`,
                                'POST',
                                {
                                  action: 'approve_whitelist',
                                  profileId: item.profileId || mailChild[item.id] || overview?.children[0]?.id,
                                },
                                'Approved and whitelisted sender.'
                              )
                            }
                          >
                            <UserPlus size={14} />
                            Approve &amp; Whitelist
                          </button>
                          <button
                            type="button"
                            className="xploreos-pill-btn xploreos-pill-danger"
                            onClick={() => void save(`/api/kid/parent/mail/${item.id}`, 'POST', { action: 'block' }, 'Blocked mail.')}
                          >
                            <X size={14} />
                            Block
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : null}

            {/* --------------------------------------------------------
                WORKSPACE 7: THEME & KEYS
               -------------------------------------------------------- */}
            {activeTile === 'theme-keys' ? (
              <>
                {renderPivotBar('Theme and Keys views', [
                  { id: 'default', label: 'All Appearance & Keys' },
                  { id: 'themes', label: 'Visual & Age Tier' },
                  { id: 'avatar-keys', label: 'Avatar & Keyboard Shortcuts' },
                ])}

                {!child ? (
                  <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
                ) : (
                  <div className="pm-bento-2">
                    {/* Visual Theme + Age Tier Column */}
                    {pivotTab === 'default' || pivotTab === 'themes' ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <div className="pm-subcard">
                          <div style={{ fontSize: 13.5, fontWeight: 700 }}>Visual Theme</div>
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
                                  className={`pm-box-btn ${selected ? 'active' : ''}`}
                                  onClick={() =>
                                    void save(
                                      `/api/kid/parent/children/${child.id}`,
                                      'PATCH',
                                      { visualTheme: vt },
                                      `${child.displayName}’s visual theme set to ${meta.label}.`
                                    )
                                  }
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                    {[sw.canvas, sw.chrome, sw.titlebar, sw.window, sw.accent].map((hex, i) => (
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
                                  <div style={{ fontSize: 13, fontWeight: 700 }}>{meta.label}</div>
                                  <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>{meta.tagline}</div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="pm-subcard">
                          <div style={{ fontSize: 13.5, fontWeight: 700 }}>Age Tier &amp; Desktop Density</div>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {AGE_THEMES.map((theme) => (
                              <button
                                key={theme}
                                type="button"
                                data-testid={`parent-theme-${theme}`}
                                className={`xploreos-pill-btn ${child.theme === theme ? 'xploreos-pill-blue' : ''}`}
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
                              marginTop: 4,
                            }}
                          >
                            <strong style={{ fontSize: tokens.type.title }}>{tokens.label}</strong>
                            <div
                              style={{
                                fontSize: tokens.type.body,
                                color: VISUAL_THEME_META[activeVisualTheme].previewPalette.inkMuted,
                                marginTop: 4,
                              }}
                            >
                              {tokens.blurb}
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {/* Avatar + Mac Keyboard Shortcuts Column */}
                    {pivotTab === 'default' || pivotTab === 'avatar-keys' ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <div className="pm-subcard">
                          <div style={{ fontSize: 13.5, fontWeight: 700 }}>Explorer Avatar</div>
                          <div
                            role="group"
                            aria-label="Choose a picture"
                            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 52px)', gap: 10 }}
                          >
                            {PROFILE_AVATARS.map((avatar) => {
                              const selected =
                                child.avatarUrl === avatar.url ||
                                resolveAvatarGuideId(child.avatarUrl) === avatar.guideId;
                              return (
                                <button
                                  key={avatar.id}
                                  type="button"
                                  className="pm-avatar-btn"
                                  title={avatar.label}
                                  aria-label={avatar.label}
                                  aria-pressed={selected}
                                  onClick={() =>
                                    void save(
                                      `/api/kid/parent/children/${child.id}`,
                                      'PATCH',
                                      { avatarUrl: avatar.url },
                                      `Updated ${child.displayName}’s avatar to ${avatar.label}.`
                                    )
                                  }
                                  style={{
                                    border: selected
                                      ? '2.5px solid var(--xplore-accent-cyan, #38BDF8)'
                                      : '2px solid transparent',
                                  }}
                                >
                                  <GuideSpriteAvatar
                                    guideId={avatar.guideId}
                                    size={52}
                                    radius={10}
                                    animation={selected ? 'cheer' : 'idle'}
                                    waveOnHover
                                  />
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="pm-subcard">
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <Keyboard size={18} color="var(--xplore-accent-cyan, #38BDF8)" />
                              <div>
                                <div style={{ fontSize: 14, fontWeight: 700 }}>Command Keyboard Shortcuts (⌘+Arrows)</div>
                                <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
                                  Maps ⌘+C/V/X/Z/A, ⌘+Arrows (line start/end), and ⌥+Arrows word jumps on the built-in keyboard.
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              data-testid="parent-mac-keyboard-toggle"
                              aria-pressed={child.macKeyboardMode !== false}
                              className={`xploreos-pill-btn ${child.macKeyboardMode !== false ? 'xploreos-pill-green' : ''}`}
                              style={{ flexShrink: 0 }}
                              onClick={() => {
                                const nextMode = !(child.macKeyboardMode !== false);
                                void save(
                                  `/api/kid/parent/children/${child.id}`,
                                  'PATCH',
                                  { macKeyboardMode: nextMode },
                                  `Command Keyboard Shortcuts ${nextMode ? 'enabled' : 'disabled'} for ${child.displayName}.`
                                );
                              }}
                            >
                              {child.macKeyboardMode !== false ? 'ON' : 'OFF'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}
              </>
            ) : null}

            {/* --------------------------------------------------------
                WORKSPACE 8: MAC, FAN & WI-FI
               -------------------------------------------------------- */}
            {activeTile === 'mac-tailscale' ? (
              <div data-testid="parent-mac-fan-workspace" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {renderPivotBar('Device hardware views', [
                  { id: 'default', label: 'All Hardware' },
                  { id: 'thermal', label: 'Thermal & Fan' },
                  { id: 'wifi', label: 'Wi-Fi' },
                  { id: 'console', label: 'Console & TLS' },
                ])}

                {/* Thermal & Fan Control Panel */}
                {pivotTab === 'default' || pivotTab === 'thermal' ? (
                  <div className="pm-subcard" style={{ gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Thermometer size={18} color="var(--xplore-accent-cyan, #38BDF8)" />
                        <strong style={{ fontSize: 15 }}>Thermal &amp; Fan Control</strong>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            ...tonePillStyle(effectiveThermal.fanControlActive ? 'ok' : 'neutral'),
                            fontSize: 12,
                            fontWeight: 700,
                            padding: '3px 10px',
                            borderRadius: 999,
                          }}
                        >
                          {effectiveThermal.fanControlActive ? 'Fan Control Active' : 'System Auto Fan'}
                        </span>
                        {effectiveThermal.dgpuPoweredOff ? (
                          <span
                            style={{
                              ...tonePillStyle('ok'),
                              fontSize: 12,
                              fontWeight: 700,
                              padding: '3px 10px',
                              borderRadius: 999,
                            }}
                          >
                            dGPU Off
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="pm-bento-3">
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          background: 'var(--xplore-surface-input, #171E2B)',
                          border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                        }}
                      >
                        <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>CPU Temperature</div>
                        <div
                          data-testid="parent-thermal-cpu-temp"
                          className="pm-mono"
                          style={{ fontSize: 26, fontWeight: 700, color: tempColor(liveCpuTempC), marginTop: 2 }}
                        >
                          {liveCpuTempC !== null ? `${Math.round(liveCpuTempC)}°C` : '—'}
                        </div>
                      </div>

                      <div
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          background: 'var(--xplore-surface-input, #171E2B)',
                          border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                        }}
                      >
                        <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Fan Speed</div>
                        <div
                          data-testid="parent-thermal-fan-rpm"
                          className="pm-mono"
                          style={{ fontSize: 26, fontWeight: 700, marginTop: 2 }}
                        >
                          {primaryFanRpm !== null ? `${primaryFanRpm} RPM` : 'Auto'}
                        </div>
                        {effectiveThermal.fanMinRpm != null && effectiveThermal.fanMaxRpm != null ? (
                          <div className="pm-mono" style={{ fontSize: 11, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            Range {effectiveThermal.fanMinRpm}–{effectiveThermal.fanMaxRpm} RPM
                          </div>
                        ) : null}
                      </div>

                      <div
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          background: 'var(--xplore-surface-input, #171E2B)',
                          border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                        }}
                      >
                        <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Device Hardware</div>
                        <div className="pm-tabular" style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>
                          {effectiveTelemetry
                            ? `CPU ${Math.round(effectiveTelemetry.cpuLoadPercent)}% · RAM ${Math.round(
                                (effectiveTelemetry.memoryUsedMb / Math.max(1, effectiveTelemetry.memoryTotalMb)) * 100
                              )}%`
                            : 'XploreOS Device'}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
                          {effectiveTelemetry?.hardwareModel ?? 'xploreos.local'}
                        </div>
                      </div>
                    </div>

                    {/* Quiet / Balanced / Max Cool Selector */}
                    <div className="pm-bento-3">
                      {THERMAL_PROFILES.map((item) => {
                        const active = effectiveThermal.thermalProfile === item.id;
                        const busy = thermalBusy === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-testid={`parent-thermal-${item.id}`}
                            aria-pressed={active}
                            disabled={thermalBusy !== null}
                            className={`pm-box-btn ${active ? 'active' : ''}`}
                            onClick={() => void handleSelectThermalProfile(item.id)}
                          >
                            <div style={{ minWidth: 0 }}>
                              <strong style={{ fontSize: 14 }}>{busy ? `${item.label}…` : item.label}</strong>
                              <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 3 }}>
                                {item.detail}
                              </div>
                            </div>
                            <div className="pm-box-foot">
                              <span className={`pm-icon-sq sm ${active ? 'accent-sky' : 'accent-teal'}`} aria-hidden="true">
                                <Fan size={14} />
                              </span>
                              <span
                                className="pm-mono"
                                style={{
                                  ...tonePillStyle(active ? 'ok' : 'neutral'),
                                  fontSize: 11,
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                }}
                              >
                                {item.floor}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Wi-Fi Manager & Console/TLS Grid */}
                <div className={pivotTab === 'default' ? 'pm-bento-2' : ''}>
                  {/* Wi-Fi Manager */}
                  {pivotTab === 'default' || pivotTab === 'wifi' ? (
                    <div className="pm-subcard" style={{ gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {effectiveControls?.wifiEnabled === false ? (
                            <WifiOff size={17} color="var(--xplore-semantic-warn, #F59E0B)" />
                          ) : (
                            <Wifi size={17} color="var(--xplore-semantic-ok, #10B981)" />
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

                      {/* Inline PIN prompt only if backend requires numeric PIN on /api/kid/controls/wifi/* */}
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
                            style={{ flex: 1, minWidth: 120, padding: '6px 9px' }}
                          />
                          <button type="submit" className="xploreos-pill-btn xploreos-pill-green" style={{ fontSize: 12.5 }}>
                            Continue
                          </button>
                        </form>
                      ) : null}

                      {/* Scanned Networks List */}
                      {wifiNetworks.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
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
                                  padding: '8px 10px',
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
                                  style={{ cursor: isConnected ? 'default' : 'pointer' }}
                                >
                                  <span style={{ fontSize: 13, fontWeight: 600 }}>{net.ssid}</span>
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
                                      aria-label={`Password for ${net.ssid}`}
                                      className="pm-input"
                                      style={{ flex: 1, padding: '6px 9px', fontSize: 12.5 }}
                                      onKeyDown={(event) => {
                                        if (event.key === 'Enter') {
                                          event.preventDefault();
                                          void runWifiConnect(net.ssid, wifiPassword);
                                        }
                                      }}
                                    />
                                    <button
                                      type="button"
                                      disabled={wifiConnectingSsid === net.ssid}
                                      className="xploreos-pill-btn xploreos-pill-green"
                                      style={{ fontSize: 12.5 }}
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
                      ) : (
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          Click “Scan Wi-Fi” to list nearby networks or join a hidden SSID below.
                        </div>
                      )}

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
                          style={{ display: 'grid', gap: 6 }}
                        >
                          <input
                            className="pm-input"
                            placeholder="Network SSID"
                            value={manualSsid}
                            onChange={(event) => setManualSsid(event.target.value)}
                          />
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input
                              type="password"
                              className="pm-input"
                              placeholder="Password (leave blank if open)"
                              value={wifiPassword}
                              onChange={(event) => setWifiPassword(event.target.value)}
                              style={{ flex: 1 }}
                            />
                            <button
                              type="submit"
                              disabled={!manualSsid.trim() || wifiConnectingSsid !== null}
                              className="xploreos-pill-btn xploreos-pill-green"
                            >
                              Connect
                            </button>
                          </div>
                        </form>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Parent Console & TLS Trust */}
                  {pivotTab === 'default' || pivotTab === 'console' ? (
                    <div data-testid="parent-cert" className="pm-subcard" style={{ gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Cpu size={17} color="var(--xplore-accent-cyan, #38BDF8)" />
                        <strong style={{ fontSize: 14.5 }}>Parent Console &amp; TLS Trust</strong>
                      </div>

                      <div style={{ display: 'grid', gap: 8, fontSize: 13 }}>
                        <div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Remote Parent Console</div>
                          <strong className="pm-mono">https://xploreos.local:8443</strong>
                          {lanIp ? (
                            <div className="pm-mono" style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              LAN IP: {lanIp} · {lanConsoleUrl}
                            </div>
                          ) : null}
                        </div>

                        <div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Tailscale Remote Access</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                            <span
                              style={{
                                ...tonePillStyle(overview?.tailscale?.connected ? 'ok' : 'neutral'),
                                fontSize: 11.5,
                                fontWeight: 700,
                                padding: '2px 9px',
                                borderRadius: 999,
                              }}
                            >
                              {overview?.tailscale?.connected
                                ? 'Connected'
                                : overview?.tailscale?.installed
                                  ? overview.tailscale.backendState || 'Disconnected'
                                  : 'Not Installed'}
                            </span>
                            {overview?.tailscale?.tailnetIp ? (
                              <span className="pm-mono" style={{ fontSize: 12 }}>
                                {overview.tailscale.tailnetIp}
                              </span>
                            ) : null}
                          </div>
                          {overview?.tailscale?.magicDnsUrl ? (
                            <div className="pm-mono" style={{ fontSize: 12, color: 'var(--xplore-accent-cyan, #38BDF8)', marginTop: 2 }}>
                              {overview.tailscale.magicDnsUrl}
                            </div>
                          ) : null}
                        </div>

                        <div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            Device Certificate SHA-256 Fingerprint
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
                              color: 'var(--xplore-text-primary, #F3F4F6)',
                            }}
                          >
                            {overview?.tls?.fingerprintSha256 || 'Waiting for device…'}
                          </code>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>
        )}
      </main>
    </div>
  );
};
