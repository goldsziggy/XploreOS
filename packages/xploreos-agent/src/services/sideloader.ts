import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import type { AppManifest } from '@xploreos/shared';

const inflateRawAsync = promisify(zlib.inflateRaw);

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
const MAX_ENTRIES = 2500;

interface ParsedZipEntry {
  relPath: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function findEocdOffset(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

function validateZipEntryPath(rawPath: string): string {
  if (!rawPath || rawPath.includes('\0')) {
    throw new Error('Zip entry contains invalid NUL or empty path');
  }
  const normalized = rawPath.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error(`ZipSlip blocked: absolute path "${rawPath}"`);
  }
  const segments = normalized.split('/').filter((s) => s.length > 0);
  if (segments.length === 0) {
    throw new Error(`Invalid zip path "${rawPath}"`);
  }
  for (const seg of segments) {
    if (seg === '..' || seg === '.') {
      throw new Error(`ZipSlip blocked: traversal segment in "${rawPath}"`);
    }
  }
  return segments.join('/');
}

export async function extractZipBundleSafe(
  zipBuffer: Buffer,
  appsRoot: string,
  slug: string
): Promise<{ appDir: string; extractedFiles: string[]; entryFile: string }> {
  if (!/^[a-z0-9-]+$/.test(slug)) {
    throw new Error(`Invalid app slug "${slug}" (must be lowercase alphanumeric + hyphens)`);
  }
  if (zipBuffer.length < 22) {
    throw new Error('Invalid ZIP buffer: file too small');
  }

  const eocdOffset = findEocdOffset(zipBuffer);
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP archive: End of Central Directory not found');
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0) {
    throw new Error('ZIP archive contains no files');
  }
  if (totalEntries > MAX_ENTRIES) {
    throw new Error(`ZIP archive exceeds maximum ${MAX_ENTRIES} entries`);
  }
  if (centralDirOffset + centralDirSize > zipBuffer.length) {
    throw new Error('Corrupt ZIP central directory bounds');
  }

  const entries: ParsedZipEntry[] = [];
  let cursor = centralDirOffset;

  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (cursor + 46 > zipBuffer.length || zipBuffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory entry header');
    }
    const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const fileNameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const externalAttrs = zipBuffer.readUInt32LE(cursor + 38);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const rawName = zipBuffer.subarray(cursor + 46, cursor + 46 + fileNameLen).toString('utf8');
    cursor += 46 + fileNameLen + extraLen + commentLen;

    // Block Unix symlinks inside ZIPs
    const unixMode = (externalAttrs >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      throw new Error(`ZipSlip blocked: symlink entry "${rawName}" is not allowed`);
    }

    const normalizedRaw = rawName.replace(/\\/g, '/');
    if (normalizedRaw.endsWith('/') || normalizedRaw.startsWith('__MACOSX/')) {
      continue;
    }

    const relPath = validateZipEntryPath(normalizedRaw);
    if (uncompressedSize > MAX_FILE_BYTES) {
      throw new Error(`ZIP entry "${relPath}" exceeds 25MB limit`);
    }
    if (compressionMethod !== 0 && compressionMethod !== 8) {
      throw new Error(`Unsupported ZIP compression method ${compressionMethod} for "${relPath}"`);
    }

    entries.push({
      relPath,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
  }

  if (entries.length === 0) {
    throw new Error('ZIP archive contains no extractable files');
  }

  // If every entry is wrapped inside a single root directory and there is no top-level index.html, unwrap it
  const hasTopLevelIndex = entries.some((e) => e.relPath.toLowerCase() === 'index.html');
  const firstSegments = new Set(entries.map((e) => e.relPath.split('/')[0]));
  const stripRootPrefix =
    !hasTopLevelIndex && firstSegments.size === 1 && entries.every((e) => e.relPath.includes('/'))
      ? `${[...firstSegments][0]}/`
      : '';

  const resolvedAppsRoot = path.resolve(appsRoot);
  const appDir = path.resolve(resolvedAppsRoot, slug);
  if (!appDir.startsWith(resolvedAppsRoot + path.sep)) {
    throw new Error('Target app directory escapes apps root');
  }

  await fs.rm(appDir, { recursive: true, force: true });
  await fs.mkdir(appDir, { recursive: true });

  const extractedFiles: string[] = [];
  let totalWritten = 0;

  for (const entry of entries) {
    const localOffset = entry.localHeaderOffset;
    if (localOffset + 30 > zipBuffer.length || zipBuffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`Corrupt local file header for "${entry.relPath}"`);
    }
    const localNameLen = zipBuffer.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > zipBuffer.length) {
      throw new Error(`Truncated ZIP payload for "${entry.relPath}"`);
    }

    const compressedSlice = zipBuffer.subarray(dataStart, dataEnd);
    const content =
      entry.compressionMethod === 0
        ? compressedSlice
        : await inflateRawAsync(compressedSlice, { maxOutputLength: MAX_FILE_BYTES });

    totalWritten += content.length;
    if (totalWritten > MAX_TOTAL_BYTES) {
      throw new Error(`ZIP archive total uncompressed size exceeds ${Math.round(MAX_TOTAL_BYTES / (1024 * 1024))}MB limit`);
    }

    const finalRel = stripRootPrefix ? entry.relPath.slice(stripRootPrefix.length) : entry.relPath;
    const safeRel = validateZipEntryPath(finalRel);
    const destPath = path.resolve(appDir, safeRel);
    if (!destPath.startsWith(appDir + path.sep)) {
      throw new Error(`ZipSlip blocked at write time for "${safeRel}"`);
    }

    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.writeFile(destPath, content);
    extractedFiles.push(safeRel);
  }

  const entryFile =
    extractedFiles.find((f) => f.toLowerCase() === 'index.html') ??
    extractedFiles.find((f) => f.toLowerCase().endsWith('.html')) ??
    'index.html';

  return { appDir, extractedFiles, entryFile };
}

export async function regenerateChromiumPolicy(
  apps: AppManifest[],
  policyPathOverride?: string
): Promise<{ policyPath: string; allowedDomains: string[]; written: boolean }> {
  const policyPath =
    policyPathOverride ??
    process.env.XPLOREOS_CHROMIUM_POLICY_PATH ??
    (process.platform === 'linux'
      ? '/etc/chromium/policies/managed/xploreos.json'
      : path.resolve('./dev-chromium-policy.json'));

  const allowSet = new Set<string>([
    '127.0.0.1:4000',
    'localhost:4000',
    'http://127.0.0.1:4000',
    'ws://127.0.0.1:4000',
    'wss://127.0.0.1:8443/ws/admin/terminal',
    'data:*',
    'blob:*',
  ]);

  for (const app of apps) {
    if (!app.visible || app.runner !== 'webapp' || app.webapp?.mode !== 'remote-allowlist') {
      continue;
    }
    for (const domain of app.webapp.allowedDomains ?? []) {
      const cleaned = domain.trim();
      if (cleaned) allowSet.add(cleaned);
    }
    try {
      const url = new URL(app.webapp.entryUrl);
      if (url.hostname) allowSet.add(url.hostname);
    } catch {
      // ignore non-URL entry strings
    }
  }

  const allowedDomains = [...allowSet];
  const policyDoc = {
    URLBlocklist: [
      '*',
      'chrome://history',
      'chrome://downloads',
      'chrome://bookmarks',
      'chrome://settings',
      'chrome://extensions',
      'chrome://flags',
      'chrome://inspect',
      'chrome://apps',
      'chrome://newtab',
      'chrome://version',
      'chrome://policy',
      'chrome://management',
      'chrome://chrome-urls',
      'chrome://password-manager',
      'chrome://welcome',
      'chrome://whats-new',
      'chrome://dino',
      'view-source:*',
      'file://*',
      'javascript:*',
    ],
    URLAllowlist: allowedDomains,
    DeveloperToolsAvailability: 2,
    SavingBrowserHistoryDisabled: true,
    AllowDeletingBrowserHistory: false,
    BookmarkBarEnabled: false,
    EditBookmarksEnabled: false,
    TaskManagerEndProcessEnabled: false,
    DownloadRestrictions: 3,
    PromptForDownloadLocation: false,
    PrintingEnabled: true,
    BrowserSignin: 0,
    BrowserGuestModeEnabled: false,
    BrowserAddPersonEnabled: false,
    SyncDisabled: true,
    ExtensionInstallBlocklist: ['*'],
    IncognitoModeAvailability: 1,
    DefaultBrowserSettingEnabled: false,
    AutofillAddressEnabled: false,
    AutofillCreditCardEnabled: false,
    PasswordManagerEnabled: false,
    TranslateEnabled: false,
    SearchSuggestEnabled: false,
    ShowHomeButton: false,
    FeedbackAllowed: false,
    UserFeedbackAllowed: false,
    EnableMediaRouter: false,
    ImportBookmarks: false,
    ImportHistory: false,
    ImportSavedPasswords: false,
    DefaultPopupsSetting: 2,
    DefaultNotificationsSetting: 2,
    DefaultGeolocationSetting: 2,
    RestoreOnStartup: 4,
    RestoreOnStartupURLs: ['http://127.0.0.1:4000/'],
    AudioCaptureAllowed: true,
    AudioCaptureAllowedUrls: ['http://127.0.0.1:4000', 'http://localhost:4000'],
  };

  try {
    await fs.mkdir(path.dirname(policyPath), { recursive: true });
    await fs.writeFile(policyPath, JSON.stringify(policyDoc, null, 2) + '\n', 'utf8');
    return { policyPath, allowedDomains, written: true };
  } catch (err) {
    console.warn(`[xploreos-sideloader] Could not write Chromium policy to ${policyPath}:`, err);
    return { policyPath, allowedDomains, written: false };
  }
}
