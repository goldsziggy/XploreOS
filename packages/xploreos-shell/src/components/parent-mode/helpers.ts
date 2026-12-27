import React from 'react';
import {
  type AgeTheme,
  type EducationSubjectSlug,
  type GatewayCanonicalTileKey,
  type GatewayTileId,
  type SkillPackModuleSpec,
  type ThermalProfile,
  type WorksheetAdminDetail,
  type WorksheetVisualScaffoldChoice,
} from '@xploreos/shared';
import {
  AGENT_HTTP,
  agentFetch,
} from '../../utils/api';

export type StatusTone = 'neutral' | 'ok' | 'warn' | 'alert';
export type TileAccent = 'sky' | 'amber' | 'emerald' | 'purple' | 'blue' | 'rose' | 'teal';

export interface HubTileDescriptor {
  key: GatewayCanonicalTileKey;
  id: GatewayTileId;
  title: string;
  subtitle: string;
  badgeText: string;
  tone: StatusTone;
  accent: TileAccent;
  icon: React.ReactNode;
}

export interface HomeschoolWorkItem {
  id: string;
  profileId: string;
  title: string;
  subject: string;
  tool: string;
  bodyText: string | null;
  status: string;
  filename: string | null;
}

export interface ChecklistRow {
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

export interface LedgerRow {
  id: string;
  delta: number;
  note: string;
  createdAt: string;
  kind?: string;
}

export interface ContactRuleState {
  allowLinks: boolean;
  allowMedia: boolean;
  autoApprove: boolean;
}

export interface TypingSkillsSummary {
  guideId?: string;
  weakKeys: string[];
  accuracyPercent: number | null;
  wpm: number | null;
  sessionsCount: number;
  grades: Record<string, string>;
}

export const THERMAL_PROFILES: ReadonlyArray<{
  id: ThermalProfile;
  label: string;
  floor: string;
  detail: string;
}> = [
  { id: 'quiet', label: 'Quiet', floor: '62°C floor', detail: 'Whisper-low fan curve for reading & sleep.' },
  { id: 'balanced', label: 'Balanced', floor: '60°C floor', detail: 'Everyday acoustic & thermal balance.' },
  { id: 'cool', label: 'Max Cool', floor: '52°C floor', detail: 'Early ramp-up for active games & warm rooms.' },
];

export const VISUAL_MODEL_CHOICES: ReadonlyArray<{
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

export const ANIMAL_GUIDE_CARDS: ReadonlyArray<{
  id: 'tumble' | 'wren' | 'juniper';
  label: string;
  role: string;
  avatarUrl: string;
}> = [
  { id: 'tumble', label: 'Tumble', role: 'Gentle Bunny', avatarUrl: '/assets/avatars/tumble.png' },
  { id: 'wren', label: 'Wren', role: 'Field Bird', avatarUrl: '/assets/avatars/wren.png' },
  { id: 'juniper', label: 'Juniper', role: 'Curious Fox', avatarUrl: '/assets/avatars/juniper.png' },
];

export const QUEST_TEMPLATES: ReadonlyArray<{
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

export const DEFAULT_SKILL_MODULES: ReadonlyArray<SkillPackModuleSpec> = [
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
  {
    id: '09-homeschool-classroom-teacher',
    filename: '09-homeschool-classroom-teacher.md',
    title: 'Homeschool Teacher Mode',
    summary: '5-act interactive chalkboard classes, parent whispers, and Grok Voice.',
    plane: 'mcp:kid_tutor',
    locked: false,
    defaultEnabled: true,
    enabled: true,
  },
];

export function ageTierShortLabel(theme?: AgeTheme): string {
  if (theme === 'little') return 'Age 4–6';
  if (theme === 'adventurers') return 'Age 9–12';
  return 'Age 6–8';
}

export function formatShortTime(iso?: string | null): string {
  if (!iso) return 'Just now';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Just now';
  return parsed.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function tempColor(tempC: number | null): string {
  if (tempC === null) return 'var(--xplore-text-primary, #F3F4F6)';
  if (tempC >= 82) return 'var(--xplore-semantic-stop, #EF4444)';
  if (tempC >= 68) return 'var(--xplore-semantic-warn, #F59E0B)';
  return 'var(--xplore-semantic-ok, #10B981)';
}

export function tonePillStyle(tone: StatusTone): React.CSSProperties {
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

export function readFileAsBase64Local(file: File): Promise<string> {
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

export async function worksheetParentFetch<T>(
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

export async function educationParentFetch<T>(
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

export const PM_DISPLAY_SUBJECTS: readonly EducationSubjectSlug[] = [
  'math',
  'reading_ela',
  'science',
  'history_geo',
  'writing',
  'logic_coding',
];

export function extractWorksheetDetail(raw: unknown): WorksheetAdminDetail | null {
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
