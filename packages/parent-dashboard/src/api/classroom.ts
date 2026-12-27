import type {
  AdminClassroomOverview,
  GrokVoiceConfig,
  GrokVoiceConfigPatch,
  GrokVoiceId,
  TeacherWhisperNote,
} from '@xploreos/shared';
import { apiRequest } from './core';

export async function fetchAdminClassroomOverview(
  profileId: string
): Promise<AdminClassroomOverview | null> {
  const q = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
  const data = await apiRequest<{ ok?: boolean; overview?: AdminClassroomOverview }>(
    `/api/admin/classroom/overview${q}`
  );
  return data.overview ?? null;
}

export async function scheduleAdminClass(payload: {
  profileId: string;
  templateId: string;
  funTwist?: string;
}): Promise<AdminClassroomOverview | null> {
  const data = await apiRequest<{ ok?: boolean; overview?: AdminClassroomOverview }>(
    '/api/admin/classroom/schedule',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return data.overview ?? null;
}

export async function sendTeacherWhisper(payload: {
  profileId: string;
  sessionId?: string | null;
  instruction: string;
}): Promise<{ whisper: TeacherWhisperNote; overview?: AdminClassroomOverview }> {
  return apiRequest('/api/admin/classroom/whisper', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminVoiceConfig(): Promise<GrokVoiceConfig | null> {
  const data = await apiRequest<{ ok?: boolean; voice?: GrokVoiceConfig }>(
    '/api/admin/voice/config'
  );
  return data.voice ?? null;
}

export async function updateAdminVoiceConfig(
  patch: GrokVoiceConfigPatch
): Promise<GrokVoiceConfig> {
  const data = await apiRequest<{ ok?: boolean; voice: GrokVoiceConfig }>(
    '/api/admin/voice/config',
    {
      method: 'PUT',
      body: JSON.stringify(patch),
    }
  );
  return data.voice;
}

export async function testAdminGrokVoice(payload?: {
  text?: string;
  voiceId?: GrokVoiceId;
}): Promise<{
  ok: boolean;
  liveGrokAudio: boolean;
  engine: string;
  voiceId: GrokVoiceId;
  audioBase64: string | null;
  contentType: string | null;
  fallbackReason: string | null;
  voice: GrokVoiceConfig;
}> {
  return apiRequest('/api/admin/voice/test', {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
}
