import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { DeskCloudSyncStatus, DeskCloudSyncUploadRecord } from '@xploreos/shared';
import type { ChrootedDeskFs } from './desk-fs.js';

export type SyncableDeskFolder = 'School' | 'My Stories';

export interface DeskCloudSyncConfigUpdate {
  enabled?: boolean;
  autoSyncOnSave?: boolean;
  convertToGoogleDocs?: boolean;
  includeArt?: boolean;
  syncFolders?: SyncableDeskFolder[];
  driveFolderId?: string | null;
  driveFolderName?: string;
  /** Paste full Google Service Account JSON (recommended zero-expiry setup) */
  serviceAccountJson?: string;
  /** Or configure OAuth refresh-token credentials */
  oauthClientId?: string;
  oauthClientSecret?: string;
  oauthRefreshToken?: string;
  clearCredentials?: boolean;
}

interface StoredSyncConfig {
  enabled: boolean;
  autoSyncOnSave: boolean;
  convertToGoogleDocs: boolean;
  includeArt: boolean;
  syncFolders: SyncableDeskFolder[];
  driveFolderId: string | null;
  driveFolderName: string;
  authMode: 'service_account' | 'oauth' | 'unconfigured';
  serviceAccountEmail?: string;
  serviceAccountPrivateKey?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
  oauthRefreshToken?: string;
}

interface ManifestFileEntry {
  driveFileId: string;
  driveFileName: string;
  sha256: string;
  syncedAt: string;
}

interface StoredSyncManifest {
  folderIds: Record<string, string>;
  files: Record<string, ManifestFileEntry>;
  recentUploads: DeskCloudSyncUploadRecord[];
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface DeskCloudSyncProfileInfo {
  id: string;
  displayName: string;
}

export interface DeskCloudSyncDeps {
  deskFs: ChrootedDeskFs;
  stateDir: string;
  listProfiles: () => DeskCloudSyncProfileInfo[];
  fetchImpl?: typeof fetch;
  recordLog?: (level: 'info' | 'warn' | 'error', scope: string, message: string) => void;
}

export interface DeskCloudSyncRunResult {
  ok: boolean;
  uploaded: number;
  skipped: number;
  errors: string[];
  status: DeskCloudSyncStatus;
}

const DEFAULT_CONFIG: StoredSyncConfig = {
  enabled: false,
  autoSyncOnSave: true,
  convertToGoogleDocs: true,
  includeArt: false,
  syncFolders: ['School', 'My Stories'],
  driveFolderId: null,
  driveFolderName: 'XploreOS Kid Work',
  authMode: 'unconfigured',
};

const DEFAULT_MANIFEST: StoredSyncManifest = {
  folderIds: {},
  files: {},
  recentUploads: [],
  lastSyncedAt: null,
  lastError: null,
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

/**
 * Extracts a Google Drive folder ID from either a raw ID or a full Drive folder URL.
 */
export function normalizeDriveFolderId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const urlMatch = /\/folders\/([a-zA-Z0-9_-]{10,})/.exec(trimmed);
  if (urlMatch) return urlMatch[1];
  const idMatch = /^[a-zA-Z0-9_-]{10,}$/.exec(trimmed);
  return idMatch ? trimmed : null;
}

/**
 * Converts a kid's plain-text `.DOC` file into clean semantic HTML so Google Drive
 * imports it neatly as a formatted Google Doc (or readable HTML archive).
 */
export function renderDocToHtml(filename: string, rawText: string): string {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const firstLine = (lines[0] ?? '').trim();
  const hasHeader = lines.length >= 2 && lines[1].trim() === '' && firstLine.length > 0 && firstLine.length <= 80;
  const title = hasHeader ? firstLine : filename.replace(/\.doc$/i, '').replace(/[_-]+/g, ' ');
  const bodyLines = hasHeader ? lines.slice(2) : lines;

  const blocks: string[] = [];
  let listBuf: string[] = [];
  const flushList = () => {
    if (listBuf.length > 0) {
      blocks.push(`<ul>${listBuf.map((li) => `<li>${escapeHtml(li)}</li>`).join('')}</ul>`);
      listBuf = [];
    }
  };

  for (const line of bodyLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    const bulletMatch = /^[•*-]\s+(.+)$/.exec(trimmed);
    if (bulletMatch) {
      listBuf.push(bulletMatch[1]);
    } else {
      flushList();
      blocks.push(`<p>${escapeHtml(trimmed)}</p>`);
    }
  }
  flushList();

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 720px; margin: 36px auto; padding: 0 20px; line-height: 1.65; color: #1E293B; }
    h1 { color: #0C4A6E; border-bottom: 2px solid #BAE6FD; padding-bottom: 8px; }
    p, li { font-size: 16px; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  ${blocks.join('\n  ')}
</body>
</html>`;
}

/**
 * Converts a kid's `.DECK` Slide Studio JSON file into a self-contained HTML presentation
 * viewable directly in any browser or phone from Google Drive.
 */
export function renderDeckToHtml(filename: string, rawJson: string): string {
  let title = filename.replace(/\.deck$/i, '').replace(/[_-]+/g, ' ');
  let slides: Array<{ layout?: string; title?: string; body?: string }> = [];
  let accent = '#0284C7';
  let bg = '#F0F9FF';
  let fg = '#0F172A';

  try {
    const parsed = JSON.parse(rawJson) as {
      title?: string;
      themeId?: string;
      slides?: Array<{ layout?: string; title?: string; body?: string }>;
    };
    if (typeof parsed.title === 'string' && parsed.title.trim()) title = parsed.title.trim();
    if (Array.isArray(parsed.slides)) slides = parsed.slides;
    if (parsed.themeId === 'sunny') {
      accent = '#EA580C';
      bg = '#FFFBEB';
    } else if (parsed.themeId === 'forest') {
      accent = '#15803D';
      bg = '#F0FDF4';
    } else if (parsed.themeId === 'space') {
      accent = '#38BDF8';
      bg = '#0F172A';
      fg = '#F8FAFC';
    } else if (parsed.themeId === 'maker') {
      accent = '#2563EB';
      bg = '#F8FAFC';
    }
  } catch {
    slides = [{ title, body: rawJson }];
  }

  const slideHtml = slides
    .map((s, idx) => {
      const sTitle = escapeHtml(s.title || `Slide ${idx + 1}`);
      const lines = String(s.body || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const bodyMarkup =
        s.layout === 'bullets'
          ? `<ul>${lines.map((l) => `<li>${escapeHtml(l.replace(/^[•*-]\s*/, ''))}</li>`).join('')}</ul>`
          : lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('');
      return `<section class="slide">
        <div class="bar"></div>
        <h2>${sTitle}</h2>
        <div class="content">${bodyMarkup}</div>
        <div class="num">Slide ${idx + 1} of ${slides.length}</div>
      </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} — XploreOS Slide Studio</title>
  <style>
    body { margin: 0; padding: 28px; background: #0E1117; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; display: flex; flex-direction: column; align-items: center; gap: 24px; }
    .slide { width: min(860px, 94vw); aspect-ratio: 16 / 9; background: ${bg}; color: ${fg}; border-radius: 16px; padding: 34px 40px; box-sizing: border-box; position: relative; overflow: hidden; box-shadow: 0 18px 42px rgba(0,0,0,0.35); display: flex; flex-direction: column; gap: 14px; }
    .bar { position: absolute; top: 0; left: 0; right: 0; height: 8px; background: ${accent}; }
    h2 { margin: 4px 0 0; font-size: 28px; }
    .content { font-size: 19px; line-height: 1.55; }
    .num { position: absolute; bottom: 14px; right: 20px; font-size: 12px; opacity: 0.65; font-weight: 700; }
  </style>
</head>
<body>
${slideHtml}
</body>
</html>`;
}

/**
 * Root-only background Google Drive sync service for XploreOS kid documents.
 *
 * Security Invariant:
 * - Credentials & sync manifest live strictly under a root-only 0700 directory
 *   (default /var/lib/xploreos/gdrive-sync), completely inaccessible to UID kid.
 * - UID kid remains 100% air-gapped by nftables with zero Google sign-in or WAN routes.
 */
export class DeskCloudSyncService {
  private readonly deskFs: ChrootedDeskFs;
  private readonly stateDir: string;
  private readonly configPath: string;
  private readonly manifestPath: string;
  private readonly listProfiles: () => DeskCloudSyncProfileInfo[];
  private readonly fetchImpl: typeof fetch;
  private readonly recordLog?: (level: 'info' | 'warn' | 'error', scope: string, message: string) => void;

  private config: StoredSyncConfig = { ...DEFAULT_CONFIG };
  private manifest: StoredSyncManifest = { ...DEFAULT_MANIFEST, folderIds: {}, files: {}, recentUploads: [] };
  private cachedAccessToken: { token: string; expiresAtMs: number } | null = null;
  private syncing = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(deps: DeskCloudSyncDeps) {
    this.deskFs = deps.deskFs;
    this.stateDir = path.resolve(deps.stateDir);
    this.configPath = path.join(this.stateDir, 'config.json');
    this.manifestPath = path.join(this.stateDir, 'manifest.json');
    this.listProfiles = deps.listProfiles;
    this.fetchImpl = deps.fetchImpl ?? globalThis.fetch;
    this.recordLog = deps.recordLog;
  }

  async init(): Promise<void> {
    await fs.mkdir(this.stateDir, { recursive: true, mode: 0o700 });
    await fs.chmod(this.stateDir, 0o700).catch(() => {});

    if (existsSync(this.configPath)) {
      try {
        const raw = await fs.readFile(this.configPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<StoredSyncConfig>;
        this.config = {
          ...DEFAULT_CONFIG,
          ...parsed,
          syncFolders: Array.isArray(parsed.syncFolders) && parsed.syncFolders.length > 0
            ? parsed.syncFolders.filter((f): f is SyncableDeskFolder => f === 'School' || f === 'My Stories')
            : [...DEFAULT_CONFIG.syncFolders],
        };
      } catch {
        this.config = { ...DEFAULT_CONFIG };
      }
    }

    if (existsSync(this.manifestPath)) {
      try {
        const raw = await fs.readFile(this.manifestPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<StoredSyncManifest>;
        this.manifest = {
          folderIds: parsed.folderIds && typeof parsed.folderIds === 'object' ? parsed.folderIds : {},
          files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {},
          recentUploads: Array.isArray(parsed.recentUploads) ? parsed.recentUploads.slice(0, 20) : [],
          lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
          lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
        };
      } catch {
        this.manifest = { ...DEFAULT_MANIFEST, folderIds: {}, files: {}, recentUploads: [] };
      }
    }
  }

  private async persistConfig(): Promise<void> {
    await fs.mkdir(this.stateDir, { recursive: true, mode: 0o700 });
    await fs.chmod(this.stateDir, 0o700).catch(() => {});
    await fs.writeFile(this.configPath, JSON.stringify(this.config, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fs.chmod(this.configPath, 0o600).catch(() => {});
  }

  private async persistManifest(): Promise<void> {
    await fs.mkdir(this.stateDir, { recursive: true, mode: 0o700 });
    await fs.writeFile(this.manifestPath, JSON.stringify(this.manifest, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fs.chmod(this.manifestPath, 0o600).catch(() => {});
  }

  hasCredentials(): boolean {
    if (this.config.authMode === 'service_account') {
      return Boolean(this.config.serviceAccountEmail?.trim() && this.config.serviceAccountPrivateKey?.trim());
    }
    if (this.config.authMode === 'oauth') {
      return Boolean(
        this.config.oauthClientId?.trim() &&
          this.config.oauthClientSecret?.trim() &&
          this.config.oauthRefreshToken?.trim()
      );
    }
    return false;
  }

  getStatus(): DeskCloudSyncStatus {
    return {
      enabled: this.config.enabled,
      autoSyncOnSave: this.config.autoSyncOnSave,
      convertToGoogleDocs: this.config.convertToGoogleDocs,
      includeArt: this.config.includeArt,
      syncFolders: [...this.config.syncFolders],
      driveFolderId: this.config.driveFolderId,
      driveFolderName: this.config.driveFolderName,
      authMode: this.hasCredentials() ? this.config.authMode : 'unconfigured',
      accountEmail: this.config.serviceAccountEmail ?? null,
      hasCredentials: this.hasCredentials(),
      syncing: this.syncing,
      lastSyncedAt: this.manifest.lastSyncedAt,
      lastError: this.manifest.lastError,
      syncedFilesCount: Object.keys(this.manifest.files).length,
      recentUploads: [...this.manifest.recentUploads],
    };
  }

  async updateConfig(input: DeskCloudSyncConfigUpdate): Promise<DeskCloudSyncStatus> {
    if (input.clearCredentials) {
      delete this.config.serviceAccountEmail;
      delete this.config.serviceAccountPrivateKey;
      delete this.config.oauthClientId;
      delete this.config.oauthClientSecret;
      delete this.config.oauthRefreshToken;
      this.config.authMode = 'unconfigured';
      this.config.enabled = false;
      this.cachedAccessToken = null;
      this.manifest.lastError = null;
    }

    if (typeof input.serviceAccountJson === 'string' && input.serviceAccountJson.trim()) {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(input.serviceAccountJson.trim()) as Record<string, unknown>;
      } catch {
        throw new Error('Invalid Service Account JSON format');
      }
      const email = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : '';
      const privateKey = typeof parsed.private_key === 'string' ? parsed.private_key.trim() : '';
      if (!email || !privateKey || !privateKey.includes('PRIVATE KEY')) {
        throw new Error('Service Account JSON must include client_email and private_key');
      }
      this.config.authMode = 'service_account';
      this.config.serviceAccountEmail = email;
      this.config.serviceAccountPrivateKey = privateKey;
      delete this.config.oauthClientId;
      delete this.config.oauthClientSecret;
      delete this.config.oauthRefreshToken;
      this.cachedAccessToken = null;
      this.manifest.lastError = null;
    } else if (
      typeof input.oauthRefreshToken === 'string' &&
      input.oauthRefreshToken.trim() &&
      typeof input.oauthClientId === 'string' &&
      input.oauthClientId.trim() &&
      typeof input.oauthClientSecret === 'string' &&
      input.oauthClientSecret.trim()
    ) {
      this.config.authMode = 'oauth';
      this.config.oauthClientId = input.oauthClientId.trim();
      this.config.oauthClientSecret = input.oauthClientSecret.trim();
      this.config.oauthRefreshToken = input.oauthRefreshToken.trim();
      delete this.config.serviceAccountEmail;
      delete this.config.serviceAccountPrivateKey;
      this.cachedAccessToken = null;
      this.manifest.lastError = null;
    }

    if (typeof input.enabled === 'boolean') this.config.enabled = input.enabled;
    if (typeof input.autoSyncOnSave === 'boolean') this.config.autoSyncOnSave = input.autoSyncOnSave;
    if (typeof input.convertToGoogleDocs === 'boolean') this.config.convertToGoogleDocs = input.convertToGoogleDocs;
    if (typeof input.includeArt === 'boolean') this.config.includeArt = input.includeArt;
    if (Array.isArray(input.syncFolders)) {
      const clean = input.syncFolders.filter((f): f is SyncableDeskFolder => f === 'School' || f === 'My Stories');
      if (clean.length > 0) this.config.syncFolders = [...new Set(clean)];
    }
    if (input.driveFolderId !== undefined) {
      const normalized = normalizeDriveFolderId(input.driveFolderId);
      if (input.driveFolderId && !normalized) {
        throw new Error('Enter a valid Google Drive folder ID or folder URL');
      }
      if (normalized !== this.config.driveFolderId) {
        this.manifest.folderIds = {};
      }
      this.config.driveFolderId = normalized;
    }
    if (typeof input.driveFolderName === 'string' && input.driveFolderName.trim()) {
      this.config.driveFolderName = input.driveFolderName.trim().slice(0, 64);
    }

    await this.persistConfig();
    await this.persistManifest();
    return this.getStatus();
  }

  /**
   * Non-blocking background sync trigger called when a kid saves a .DOC or .DECK file.
   */
  scheduleSync(profileId?: string): void {
    if (!this.config.enabled || !this.config.autoSyncOnSave || !this.hasCredentials()) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.syncNow(profileId).catch((err) => {
        this.recordLog?.('warn', 'gdrive-sync', err instanceof Error ? err.message : 'Background sync failed');
      });
    }, 4_000);
  }

  stop(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedAccessToken && this.cachedAccessToken.expiresAtMs > Date.now() + 60_000) {
      return this.cachedAccessToken.token;
    }

    if (this.config.authMode === 'service_account') {
      const email = this.config.serviceAccountEmail?.trim();
      const key = this.config.serviceAccountPrivateKey?.trim();
      if (!email || !key) throw new Error('Google Service Account credentials are incomplete');

      const nowSec = Math.floor(Date.now() / 1000);
      const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
      const claim = base64Url(
        JSON.stringify({
          iss: email,
          scope: 'https://www.googleapis.com/auth/drive.file',
          aud: 'https://oauth2.googleapis.com/token',
          iat: nowSec,
          exp: nowSec + 3600,
        })
      );
      const signer = crypto.createSign('RSA-SHA256');
      signer.update(`${header}.${claim}`);
      const sig = base64Url(signer.sign(key));
      const assertion = `${header}.${claim}.${sig}`;

      const body = new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      });
      const resp = await this.fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(15_000),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(`Google token exchange failed (HTTP ${resp.status}): ${errText.slice(0, 160)}`);
      }
      const data = (await resp.json()) as { access_token?: string; expires_in?: number };
      if (!data.access_token) throw new Error('Google OAuth response missing access_token');
      this.cachedAccessToken = {
        token: data.access_token,
        expiresAtMs: Date.now() + Math.max(300, Number(data.expires_in ?? 3600)) * 1000,
      };
      return data.access_token;
    }

    if (this.config.authMode === 'oauth') {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: this.config.oauthClientId ?? '',
        client_secret: this.config.oauthClientSecret ?? '',
        refresh_token: this.config.oauthRefreshToken ?? '',
      });
      const resp = await this.fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(15_000),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(`Google OAuth refresh failed (HTTP ${resp.status}): ${errText.slice(0, 160)}`);
      }
      const data = (await resp.json()) as { access_token?: string; expires_in?: number };
      if (!data.access_token) throw new Error('Google OAuth refresh response missing access_token');
      this.cachedAccessToken = {
        token: data.access_token,
        expiresAtMs: Date.now() + Math.max(300, Number(data.expires_in ?? 3600)) * 1000,
      };
      return data.access_token;
    }

    throw new Error('Google Drive credentials are not configured yet');
  }

  private async ensureDriveFolder(token: string, name: string, parentId: string | null): Promise<string> {
    const cacheKey = `${parentId ?? 'root'}::${name}`;
    if (this.manifest.folderIds[cacheKey]) {
      return this.manifest.folderIds[cacheKey];
    }
    const safeName = name.replace(/'/g, "\\'");
    const qParts = [
      `mimeType = 'application/vnd.google-apps.folder'`,
      `name = '${safeName}'`,
      'trashed = false',
    ];
    if (parentId) qParts.push(`'${parentId}' in parents`);
    const q = encodeURIComponent(qParts.join(' and '));

    const searchResp = await this.fetchImpl(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15_000),
      }
    );
    if (searchResp.ok) {
      const found = (await searchResp.json()) as { files?: Array<{ id?: string }> };
      const existingId = found.files?.[0]?.id;
      if (existingId) {
        this.manifest.folderIds[cacheKey] = existingId;
        return existingId;
      }
    }

    const createResp = await this.fetchImpl('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!createResp.ok) {
      const detail = await createResp.text().catch(() => '');
      throw new Error(`Could not create Drive folder "${name}" (HTTP ${createResp.status}): ${detail.slice(0, 140)}`);
    }
    const created = (await createResp.json()) as { id?: string };
    if (!created.id) throw new Error(`Drive did not return folder ID for "${name}"`);
    this.manifest.folderIds[cacheKey] = created.id;
    return created.id;
  }

  private async upsertMultipartFile(params: {
    token: string;
    existingFileId?: string;
    parentId: string;
    driveFileName: string;
    targetMimeType?: string;
    contentType: string;
    bodyBuffer: Buffer;
  }): Promise<string> {
    const boundary = `xploreos_${crypto.randomBytes(8).toString('hex')}`;
    const metadata: Record<string, unknown> = {
      name: params.driveFileName,
      ...(params.targetMimeType ? { mimeType: params.targetMimeType } : {}),
      ...(!params.existingFileId ? { parents: [params.parentId] } : {}),
    };

    const head = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: ${params.contentType}\r\n\r\n`,
      'utf8'
    );
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
    const payload = Buffer.concat([head, params.bodyBuffer, tail]);

    const url = params.existingFileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(params.existingFileId)}?uploadType=multipart&fields=id`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';

    const resp = await this.fetchImpl(url, {
      method: params.existingFileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${params.token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: payload,
      signal: AbortSignal.timeout(30_000),
    });

    if (!resp.ok) {
      const detail = await resp.text().catch(() => '');
      throw new Error(`Drive upload failed for "${params.driveFileName}" (HTTP ${resp.status}): ${detail.slice(0, 160)}`);
    }
    const json = (await resp.json()) as { id?: string };
    return json.id || params.existingFileId || '';
  }

  async syncNow(onlyProfileId?: string): Promise<DeskCloudSyncRunResult> {
    if (this.syncing) {
      return { ok: true, uploaded: 0, skipped: 0, errors: [], status: this.getStatus() };
    }
    if (!this.hasCredentials()) {
      const err = 'Configure Google Service Account JSON or OAuth credentials first.';
      this.manifest.lastError = err;
      await this.persistManifest();
      return { ok: false, uploaded: 0, skipped: 0, errors: [err], status: this.getStatus() };
    }

    this.syncing = true;
    let uploaded = 0;
    let skipped = 0;
    const errors: string[] = [];

    try {
      const token = await this.getAccessToken();
      const rootParentId = this.config.driveFolderId
        ? this.config.driveFolderId
        : await this.ensureDriveFolder(token, this.config.driveFolderName || 'XploreOS Kid Work', null);

      const profiles = this.listProfiles().filter((p) => !onlyProfileId || p.id === onlyProfileId);
      const foldersToSync: Array<'School' | 'My Stories' | 'My Art'> = [...this.config.syncFolders];
      if (this.config.includeArt && !foldersToSync.includes('My Art')) {
        foldersToSync.push('My Art');
      }

      for (const profile of profiles) {
        const childFolderId = await this.ensureDriveFolder(token, profile.displayName || profile.id, rootParentId);

        for (const folder of foldersToSync) {
          const entries = await this.deskFs.listFiles(folder, '', profile.id).catch(() => []);
          const files = entries.filter((e) => !e.isDirectory);
          if (files.length === 0) continue;

          const driveSubFolderId = await this.ensureDriveFolder(token, folder, childFolderId);

          for (const entry of files) {
            try {
              const raw = await this.deskFs.readFile(folder, entry.name, entry.subpath, profile.id);
              const sha256 = crypto.createHash('sha256').update(raw.buffer).digest('hex');
              const manifestKey = `${profile.id}/${folder}/${entry.name}`;
              const prev = this.manifest.files[manifestKey];

              if (prev && prev.sha256 === sha256) {
                skipped += 1;
                continue;
              }

              let driveFileName = entry.name;
              let targetMimeType: string | undefined;
              let contentType = raw.contentType;
              let bodyBuffer = raw.buffer;

              if (raw.extension === '.DOC') {
                const stem = entry.name.replace(/\.doc$/i, '');
                const html = renderDocToHtml(entry.name, raw.buffer.toString('utf8'));
                bodyBuffer = Buffer.from(html, 'utf8');
                contentType = 'text/html; charset=utf-8';
                if (this.config.convertToGoogleDocs) {
                  driveFileName = stem;
                  targetMimeType = 'application/vnd.google-apps.document';
                } else {
                  driveFileName = `${stem}.html`;
                }
              } else if (raw.extension === '.DECK') {
                const stem = entry.name.replace(/\.deck$/i, '');
                const html = renderDeckToHtml(entry.name, raw.buffer.toString('utf8'));
                bodyBuffer = Buffer.from(html, 'utf8');
                contentType = 'text/html; charset=utf-8';
                driveFileName = `${stem} (Slides).html`;
              }

              const driveFileId = await this.upsertMultipartFile({
                token,
                existingFileId: prev?.driveFileId,
                parentId: driveSubFolderId,
                driveFileName,
                targetMimeType,
                contentType,
                bodyBuffer,
              });

              const syncedAt = new Date().toISOString();
              this.manifest.files[manifestKey] = {
                driveFileId,
                driveFileName,
                sha256,
                syncedAt,
              };
              this.manifest.recentUploads = [
                {
                  profileId: profile.id,
                  childName: profile.displayName || profile.id,
                  folder,
                  localName: entry.name,
                  driveFileName,
                  driveFileId,
                  syncedAt,
                },
                ...this.manifest.recentUploads.filter(
                  (u) => !(u.profileId === profile.id && u.folder === folder && u.localName === entry.name)
                ),
              ].slice(0, 20);
              uploaded += 1;
            } catch (fileErr) {
              errors.push(`${entry.name}: ${fileErr instanceof Error ? fileErr.message : 'upload failed'}`);
            }
          }
        }
      }

      this.manifest.lastSyncedAt = new Date().toISOString();
      this.manifest.lastError = errors.length > 0 ? errors[0] : null;
      await this.persistManifest();
      this.recordLog?.('info', 'gdrive-sync', `Synced ${uploaded} file(s), skipped ${skipped} unchanged.`);
      return { ok: errors.length === 0, uploaded, skipped, errors, status: this.getStatus() };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Drive sync failed';
      this.manifest.lastError = msg;
      await this.persistManifest();
      this.recordLog?.('warn', 'gdrive-sync', msg);
      return { ok: false, uploaded, skipped, errors: [msg], status: this.getStatus() };
    } finally {
      this.syncing = false;
    }
  }
}
