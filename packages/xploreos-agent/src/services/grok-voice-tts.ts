/**
 * XploreOS — Unified Grok Voice TTS Proxy Service.
 *
 * Bridges xAI's documented Grok Text-to-Speech API (`POST https://api.grok.com/v1/tts`)
 * strictly inside the privileged `@xploreos/agent` daemon so API keys NEVER touch the
 * air-gapped kid desktop (`:4000`). Falls back seamlessly to local offline Piper TTS
 * or browser Web Speech when offline or when no xAI Voice key is configured.
 */
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  GROK_VOICE_IDS,
  GrokVoiceConfigPatchSchema,
  GrokVoiceConfigSchema,
  type GrokVoiceConfig,
  type GrokVoiceConfigPatch,
  type GrokVoiceId,
  type GrokVoiceProvider,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import { scrubUrlsAndDomains } from './mail-cdr.js';
import { redactOutboundPii } from './grokbot-cli-adapter.js';

const DEFAULT_GROK_TTS_ENDPOINT = 'https://api.grok.com/v1/tts';
const MAX_TTS_TEXT_CHARS = 600;
const MAX_AUDIO_CACHE_ENTRIES = 40;
const TTS_FETCH_TIMEOUT_MS = 12_000;

export interface GrokVoiceSynthResult {
  ok: boolean;
  engine: 'grok_tts' | 'offline_piper' | 'browser_speech';
  voiceId: GrokVoiceId;
  contentType?: string;
  audioBuffer?: Buffer;
  cached?: boolean;
  fallbackReason?: string;
}

export interface GrokVoiceTtsDeps {
  sqlite: SqlDb;
  endpointUrl?: string;
  fetchImpl?: typeof fetch;
  hasLocalPiper?: () => boolean;
  onConfigUpdated?: (config: GrokVoiceConfig) => void;
  recordLog?: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
}

interface VoiceConfigRow {
  id: string;
  enabled: number;
  provider: string;
  voice_id: string;
  language: string;
  auto_speak_teacher: number;
  api_key: string;
  last_error: string | null;
  updated_at: string;
}

export function ensureGrokVoiceSchema(sqlite: SqlDb): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS grok_voice_config (
      id TEXT PRIMARY KEY DEFAULT 'default',
      enabled INTEGER NOT NULL DEFAULT 1,
      provider TEXT NOT NULL DEFAULT 'auto',
      voice_id TEXT NOT NULL DEFAULT 'ara',
      language TEXT NOT NULL DEFAULT 'en',
      auto_speak_teacher INTEGER NOT NULL DEFAULT 1,
      api_key TEXT NOT NULL DEFAULT '',
      last_error TEXT,
      updated_at TEXT NOT NULL
    );
  `);
}

export function sanitizeKidSpeechText(rawText: string): string {
  const plain = scrubUrlsAndDomains(String(rawText ?? ''))
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[link hidden by Parent\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  const { redacted } = redactOutboundPii(plain);
  return redacted.slice(0, MAX_TTS_TEXT_CHARS).trim();
}

export class GrokVoiceTtsService {
  private readonly sqlite: SqlDb;
  private readonly endpointUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly hasLocalPiper: () => boolean;
  private readonly onConfigUpdated?: (config: GrokVoiceConfig) => void;
  private readonly recordLog?: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
  private readonly audioCache = new Map<string, { buffer: Buffer; contentType: string }>();

  constructor(deps: GrokVoiceTtsDeps) {
    this.sqlite = deps.sqlite;
    this.endpointUrl = deps.endpointUrl?.trim() || process.env.XPLOREOS_GROK_TTS_URL?.trim() || DEFAULT_GROK_TTS_ENDPOINT;
    this.fetchImpl = deps.fetchImpl ?? fetch;
    this.hasLocalPiper =
      deps.hasLocalPiper ?? (() => process.platform === 'linux' && existsSync('/usr/bin/piper-tts-say'));
    this.onConfigUpdated = deps.onConfigUpdated;
    this.recordLog = deps.recordLog;

    ensureGrokVoiceSchema(this.sqlite);
    this.ensureRow();
  }

  private ensureRow(): void {
    const existing = this.sqlite
      .prepare('SELECT id FROM grok_voice_config WHERE id = ?')
      .get('default') as { id: string } | undefined;
    if (existing) return;
    this.sqlite
      .prepare(
        `INSERT INTO grok_voice_config
          (id, enabled, provider, voice_id, language, auto_speak_teacher, api_key, last_error, updated_at)
         VALUES ('default', 1, 'auto', 'ara', 'en', 1, '', NULL, ?)`
      )
      .run(new Date().toISOString());
  }

  private readRow(): VoiceConfigRow {
    this.ensureRow();
    return this.sqlite
      .prepare('SELECT * FROM grok_voice_config WHERE id = ?')
      .get('default') as VoiceConfigRow;
  }

  private resolveEffectiveApiKey(row: VoiceConfigRow): string {
    const persisted = row.api_key?.trim() || '';
    if (persisted) return persisted;
    return (
      process.env.XPLOREOS_XAI_API_KEY?.trim() ||
      process.env.XAI_API_KEY?.trim() ||
      process.env.GROK_VOICE_API_KEY?.trim() ||
      ''
    );
  }

  private resolveActiveEngine(
    enabled: boolean,
    provider: GrokVoiceProvider,
    hasApiKey: boolean
  ): GrokVoiceConfig['activeEngine'] {
    if (enabled && provider !== 'offline_local' && hasApiKey) {
      return 'grok_tts';
    }
    return this.hasLocalPiper() ? 'offline_piper' : 'browser_speech';
  }

  getPublicConfig(): GrokVoiceConfig {
    const row = this.readRow();
    const provider: GrokVoiceProvider =
      row.provider === 'grok_tts' || row.provider === 'offline_local' ? row.provider : 'auto';
    const voiceId: GrokVoiceId = (GROK_VOICE_IDS as readonly string[]).includes(row.voice_id)
      ? (row.voice_id as GrokVoiceId)
      : 'ara';
    const enabled = Boolean(row.enabled);
    const hasApiKey = this.resolveEffectiveApiKey(row).length > 0;

    return GrokVoiceConfigSchema.parse({
      enabled,
      provider,
      voiceId,
      language: row.language || 'en',
      autoSpeakTeacher: Boolean(row.auto_speak_teacher),
      hasApiKey,
      activeEngine: this.resolveActiveEngine(enabled, provider, hasApiKey),
      lastError: row.last_error ?? null,
      updatedAt: row.updated_at,
    });
  }

  updateConfig(rawPatch: GrokVoiceConfigPatch): GrokVoiceConfig {
    const patch = GrokVoiceConfigPatchSchema.parse(rawPatch ?? {});
    const current = this.readRow();
    const nextEnabled = patch.enabled ?? Boolean(current.enabled);
    const nextProvider = patch.provider ?? current.provider;
    const nextVoiceId = patch.voiceId ?? current.voice_id;
    const nextLanguage = patch.language?.trim() || current.language || 'en';
    const nextAutoSpeak = patch.autoSpeakTeacher ?? Boolean(current.auto_speak_teacher);
    let nextApiKey = current.api_key;
    let nextLastError = current.last_error;

    if (patch.clearApiKey) {
      nextApiKey = '';
      nextLastError = null;
    } else if (typeof patch.apiKey === 'string' && patch.apiKey.trim()) {
      nextApiKey = patch.apiKey.trim();
      nextLastError = null;
    }

    const updatedAt = new Date().toISOString();
    this.sqlite
      .prepare(
        `UPDATE grok_voice_config
         SET enabled = ?, provider = ?, voice_id = ?, language = ?, auto_speak_teacher = ?,
             api_key = ?, last_error = ?, updated_at = ?
         WHERE id = 'default'`
      )
      .run(
        nextEnabled ? 1 : 0,
        nextProvider,
        nextVoiceId,
        nextLanguage,
        nextAutoSpeak ? 1 : 0,
        nextApiKey,
        nextLastError,
        updatedAt
      );

    if (patch.voiceId && patch.voiceId !== current.voice_id) {
      this.audioCache.clear();
    }

    const publicCfg = this.getPublicConfig();
    this.onConfigUpdated?.(publicCfg);
    return publicCfg;
  }

  private setLastError(msg: string | null): void {
    this.sqlite
      .prepare(`UPDATE grok_voice_config SET last_error = ?, updated_at = ? WHERE id = 'default'`)
      .run(msg ? msg.slice(0, 280) : null, new Date().toISOString());
  }

  private cachePut(key: string, entry: { buffer: Buffer; contentType: string }): void {
    if (this.audioCache.has(key)) this.audioCache.delete(key);
    this.audioCache.set(key, entry);
    if (this.audioCache.size > MAX_AUDIO_CACHE_ENTRIES) {
      const oldest = this.audioCache.keys().next().value;
      if (oldest) this.audioCache.delete(oldest);
    }
  }

  async synthesize(input: {
    text: string;
    voiceId?: GrokVoiceId;
    language?: string;
  }): Promise<GrokVoiceSynthResult> {
    const row = this.readRow();
    const cfg = this.getPublicConfig();
    const voiceId = input.voiceId ?? cfg.voiceId;
    const language = input.language?.trim() || cfg.language || 'en';
    const cleanText = sanitizeKidSpeechText(input.text);
    const offlineEngine = this.hasLocalPiper() ? 'offline_piper' : 'browser_speech';

    if (!cleanText) {
      return { ok: false, engine: offlineEngine, voiceId, fallbackReason: 'Empty text' };
    }
    if (!cfg.enabled || cfg.provider === 'offline_local') {
      return { ok: false, engine: offlineEngine, voiceId, fallbackReason: 'Offline local voice selected' };
    }

    const apiKey = this.resolveEffectiveApiKey(row);
    if (!apiKey) {
      return {
        ok: false,
        engine: offlineEngine,
        voiceId,
        fallbackReason: 'No xAI Grok Voice API key configured - using local voice',
      };
    }

    const cacheKey = crypto
      .createHash('sha256')
      .update(`${voiceId}|${language}|${cleanText}`)
      .digest('hex');
    const hit = this.audioCache.get(cacheKey);
    if (hit) {
      return {
        ok: true,
        engine: 'grok_tts',
        voiceId,
        contentType: hit.contentType,
        audioBuffer: hit.buffer,
        cached: true,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS);
    try {
      const res = await this.fetchImpl(this.endpointUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg, audio/ogg, application/octet-stream',
        },
        body: JSON.stringify({
          text: cleanText,
          voice_id: voiceId,
          language,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        const msg = `Grok Voice TTS returned HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}`;
        this.setLastError(msg);
        this.recordLog?.('grok-voice', 'warn', msg);
        return { ok: false, engine: offlineEngine, voiceId, fallbackReason: msg };
      }

      const arrayBuf = await res.arrayBuffer();
      const audioBuffer = Buffer.from(arrayBuf);
      if (audioBuffer.byteLength < 64) {
        const msg = 'Grok Voice TTS returned an empty audio stream';
        this.setLastError(msg);
        return { ok: false, engine: offlineEngine, voiceId, fallbackReason: msg };
      }

      const contentType = res.headers.get('content-type')?.split(';')[0]?.trim() || 'audio/mpeg';
      this.setLastError(null);
      this.cachePut(cacheKey, { buffer: audioBuffer, contentType });
      return {
        ok: true,
        engine: 'grok_tts',
        voiceId,
        contentType,
        audioBuffer,
        cached: false,
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.name === 'AbortError'
            ? 'Grok Voice TTS timed out - fell back to local voice'
            : err.message
          : 'Grok Voice TTS request failed';
      this.setLastError(msg);
      this.recordLog?.('grok-voice', 'warn', msg);
      return { ok: false, engine: offlineEngine, voiceId, fallbackReason: msg };
    } finally {
      clearTimeout(timer);
    }
  }
}
