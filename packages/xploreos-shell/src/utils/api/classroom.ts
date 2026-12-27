import type {
  GrokVoiceConfig,
  KidClassroomState,
  LessonSessionView,
  WorksheetDocument,
} from '@xploreos/shared';
import { AGENT_HTTP, agentFetch, readJson } from './core';

export interface ClassroomRespondPayload {
  sessionId?: string;
  answerText?: string;
  movedDots?: number;
  currentAt?: number;
  placedTiles?: string[];
  requestNudge?: boolean;
}

export interface ClassroomRespondResult {
  ok: boolean;
  session?: LessonSessionView;
  state?: KidClassroomState;
  correct?: boolean;
  advanced?: boolean;
  teacherReply?: string;
  socraticRung?: 1 | 2 | 3;
  coinsAwarded?: number;
  balance?: number;
  error?: string;
}

export async function fetchKidClassroomState(): Promise<KidClassroomState | null> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/classroom/state`);
    if (!res.ok) return null;
    const data = await readJson(res);
    return (data.state as KidClassroomState | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function startKidClassroom(payload: {
  templateId?: string;
  funTwist?: string;
}): Promise<{ ok: boolean; session?: LessonSessionView; state?: KidClassroomState; error?: string }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/classroom/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await readJson(res);
    return {
      ok: Boolean(res.ok && data.ok),
      session: data.session as LessonSessionView | undefined,
      state: data.state as KidClassroomState | undefined,
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to start class' };
  }
}

export async function respondKidClassroom(
  payload: ClassroomRespondPayload
): Promise<ClassroomRespondResult> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/classroom/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await readJson(res);
    return {
      ok: Boolean(res.ok && data.ok),
      session: data.session as LessonSessionView | undefined,
      state: data.state as KidClassroomState | undefined,
      correct: typeof data.correct === 'boolean' ? data.correct : undefined,
      advanced: typeof data.advanced === 'boolean' ? data.advanced : undefined,
      teacherReply: typeof data.teacherReply === 'string' ? data.teacherReply : undefined,
      socraticRung: (data.socraticRung as 1 | 2 | 3 | undefined) ?? undefined,
      coinsAwarded: typeof data.coinsAwarded === 'number' ? data.coinsAwarded : undefined,
      balance: typeof data.balance === 'number' ? data.balance : undefined,
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to send response' };
  }
}

export async function compileClassroomPracticeSheet(
  sessionId?: string
): Promise<{ ok: boolean; worksheet?: WorksheetDocument | null; state?: KidClassroomState; error?: string }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/classroom/practice-sheet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
    const data = await readJson(res);
    return {
      ok: Boolean(res.ok && data.ok),
      worksheet: (data.worksheet as WorksheetDocument | null | undefined) ?? null,
      state: data.state as KidClassroomState | undefined,
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not create practice sheet' };
  }
}

export async function fetchKidVoiceConfig(): Promise<GrokVoiceConfig | null> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/voice/config`);
    if (!res.ok) return null;
    const data = await readJson(res);
    return (data.voice as GrokVoiceConfig | undefined) ?? null;
  } catch {
    return null;
  }
}
