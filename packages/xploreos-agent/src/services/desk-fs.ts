import fs from 'node:fs/promises';
import { existsSync, readFileSync, watch, type FSWatcher } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { DeskFileEntry, DeskFolder } from '@xploreos/shared';

export const REAL_DESK_FOLDERS = ['My Stories', 'My Art', 'School', 'Trash'] as const;
export type RealDeskFolder = (typeof REAL_DESK_FOLDERS)[number];
export type WritableDeskFolder = Exclude<RealDeskFolder, 'Trash'>;

const WRITABLE_DESK_FOLDERS: readonly WritableDeskFolder[] = ['My Stories', 'My Art', 'School'];
const PROFILE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9._ -]{1,80}$/;
const MAX_SUBPATH_DEPTH = 6;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const TRASH_META_FILE = '.trash-meta.json';
const DEFAULT_TUXPAINT_WATCH_DIRS = [
  '/var/home/kid/.tuxpaint/saved',
  '/var/home/kid/.var/app/org.tuxpaint.Tuxpaint/data/tuxpaint/saved',
];

interface TrashMetaRecord {
  originalFolder: WritableDeskFolder;
  originalSubpath?: string;
  isDirectory?: boolean;
  trashedAt: string;
  backupFilename: string;
}

export interface TuxPaintSyncEvent {
  filename: string;
  profileId: string;
  sourcePath: string;
}

const ROCKET_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="384" viewBox="0 0 512 384">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1E3A8A"/>
      <stop offset="100%" stop-color="#3B82F6"/>
    </linearGradient>
    <linearGradient id="body" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FEF3C7"/>
      <stop offset="100%" stop-color="#FDE68A"/>
    </linearGradient>
  </defs>
  <rect width="512" height="384" fill="url(#sky)"/>
  <circle cx="78" cy="64" r="5" fill="#FDE047"/>
  <circle cx="430" cy="72" r="6" fill="#FDE047"/>
  <circle cx="148" cy="126" r="4" fill="#FFFFFF"/>
  <circle cx="386" cy="168" r="4" fill="#FFFFFF"/>
  <circle cx="96" cy="270" r="5" fill="#FEF08A"/>
  <circle cx="442" cy="290" r="32" fill="#FCD34D" opacity="0.9"/>
  <circle cx="432" cy="280" r="7" fill="#F59E0B" opacity="0.55"/>
  <circle cx="452" cy="302" r="5" fill="#F59E0B" opacity="0.55"/>
  <path d="M256 266 C230 302 222 330 256 364 C290 330 282 302 256 266 Z" fill="#F97316"/>
  <path d="M256 274 C242 298 238 318 256 340 C274 318 270 298 256 274 Z" fill="#FDE047"/>
  <path d="M204 206 L160 258 L206 250 Z" fill="#EF4444" stroke="#7F1D1D" stroke-width="4"/>
  <path d="M308 206 L352 258 L306 250 Z" fill="#EF4444" stroke="#7F1D1D" stroke-width="4"/>
  <path d="M256 44 C208 98 198 172 206 260 L306 260 C314 172 304 98 256 44 Z" fill="url(#body)" stroke="#92400E" stroke-width="5"/>
  <path d="M256 44 C236 68 224 92 218 112 L294 112 C288 92 276 68 256 44 Z" fill="#EF4444"/>
  <circle cx="256" cy="166" r="30" fill="#38BDF8" stroke="#D97706" stroke-width="7"/>
  <circle cx="246" cy="156" r="8" fill="#E0F2FE" opacity="0.85"/>
  <rect x="218" y="246" width="76" height="22" rx="8" fill="#B45309"/>
</svg>`;

const CASTLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="384" viewBox="0 0 512 384">
  <defs>
    <linearGradient id="day" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#7DD3FC"/>
      <stop offset="100%" stop-color="#E0F2FE"/>
    </linearGradient>
  </defs>
  <rect width="512" height="384" fill="url(#day)"/>
  <path d="M40 310 A216 216 0 0 1 472 310" fill="none" stroke="#F87171" stroke-width="14"/>
  <path d="M54 310 A202 202 0 0 1 458 310" fill="none" stroke="#FBBF24" stroke-width="14"/>
  <path d="M68 310 A188 188 0 0 1 444 310" fill="none" stroke="#34D399" stroke-width="14"/>
  <path d="M82 310 A174 174 0 0 1 430 310" fill="none" stroke="#60A5FA" stroke-width="14"/>
  <circle cx="88" cy="76" r="34" fill="#FDE047" stroke="#F59E0B" stroke-width="5"/>
  <ellipse cx="256" cy="364" rx="310" ry="82" fill="#4ADE80"/>
  <rect x="144" y="176" width="224" height="156" fill="#FDE68A" stroke="#92400E" stroke-width="5"/>
  <rect x="114" y="138" width="64" height="194" fill="#FEF3C7" stroke="#92400E" stroke-width="5"/>
  <rect x="334" y="138" width="64" height="194" fill="#FEF3C7" stroke="#92400E" stroke-width="5"/>
  <rect x="216" y="112" width="80" height="84" fill="#FEF3C7" stroke="#92400E" stroke-width="5"/>
  <polygon points="106,138 146,78 186,138" fill="#7C3AED" stroke="#4C1D95" stroke-width="4"/>
  <polygon points="326,138 366,78 406,138" fill="#7C3AED" stroke="#4C1D95" stroke-width="4"/>
  <polygon points="206,112 256,48 306,112" fill="#EF4444" stroke="#7F1D1D" stroke-width="4"/>
  <path d="M222 332 L222 254 A34 34 0 0 1 290 254 L290 332 Z" fill="#92400E" stroke="#451A03" stroke-width="5"/>
  <rect x="134" y="176" width="24" height="32" rx="12" fill="#38BDF8" stroke="#92400E" stroke-width="4"/>
  <rect x="354" y="176" width="24" height="32" rx="12" fill="#38BDF8" stroke="#92400E" stroke-width="4"/>
  <rect x="244" y="136" width="24" height="30" rx="12" fill="#38BDF8" stroke="#92400E" stroke-width="4"/>
  <polygon points="256,48 256,22 292,34 256,44" fill="#F59E0B"/>
</svg>`;

const WELCOME_STORY_TEXT = `My First Space Adventure!

Today Captain Frankie built a bright yellow rocket ship in the sunny backyard. We zoomed past the cheese moon and waved hello to a friendly green dinosaur. When we landed home, Grandma had warm cinnamon cookies waiting for us!`;

function resolveKidUidGid(): { uid: number; gid: number } | null {
  if (process.platform !== 'linux') return null;
  try {
    const passwd = readFileSync('/etc/passwd', 'utf8');
    for (const line of passwd.split(/\r?\n/)) {
      const parts = line.split(':');
      if (parts[0] === 'kid' && parts[2] && parts[3]) {
        const uid = Number(parts[2]);
        const gid = Number(parts[3]);
        if (Number.isInteger(uid) && Number.isInteger(gid)) {
          return { uid, gid };
        }
      }
    }
  } catch {
    // Ignore when /etc/passwd unavailable
  }
  return null;
}

export class ChrootedDeskFs {
  private readonly baseDeskRoot: string;
  private readonly baseBackupRoot: string;
  private readonly profilesRoot: string | null;
  private activeProfileId = 'child-explorer';
  private readonly kidIds: { uid: number; gid: number } | null;

  private tuxWatchers = new Map<string, FSWatcher>();
  private tuxDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private tuxPollTimer: ReturnType<typeof setInterval> | null = null;
  private tuxSeenFiles = new Map<string, string>();
  private tuxSyncInFlight = false;

  constructor(deskRoot: string, backupRoot: string, profilesRoot?: string) {
    this.baseDeskRoot = path.resolve(deskRoot);
    this.baseBackupRoot = path.resolve(backupRoot);
    const configuredProfilesRoot = profilesRoot ?? process.env.XPLOREOS_PROFILES_ROOT;
    this.profilesRoot = configuredProfilesRoot ? path.resolve(configuredProfilesRoot) : null;
    this.kidIds = resolveKidUidGid();
  }

  /** Point the chroot default at one child's art, stories, and trash. */
  setActiveProfile(profileId: string): void {
    this.activeProfileId = this.normalizeProfileId(profileId);
  }

  getActiveProfileId(): string {
    return this.activeProfileId;
  }

  getProfileDeskRoot(profileId?: string): string {
    return this.resolveProfileDeskRoot(profileId);
  }

  private normalizeProfileId(profileId?: string): string {
    const chosen = profileId ?? this.activeProfileId;
    if (!PROFILE_ID_RE.test(chosen)) {
      throw new Error('Invalid profile id');
    }
    return chosen;
  }

  private resolveProfileDeskRoot(profileId?: string): string {
    const pid = this.normalizeProfileId(profileId);
    if (this.profilesRoot) {
      return path.join(this.profilesRoot, pid, 'Desk');
    }
    return path.join(this.baseDeskRoot, pid);
  }

  private resolveProfileBackupRoot(profileId?: string): string {
    const pid = this.normalizeProfileId(profileId);
    return path.join(this.baseBackupRoot, pid);
  }

  private async chownForKid(targetPath: string, recursive = false): Promise<void> {
    if (
      process.platform !== 'linux' ||
      !this.kidIds ||
      typeof process.getuid !== 'function' ||
      process.getuid() !== 0
    ) {
      return;
    }
    try {
      await fs.chown(targetPath, this.kidIds.uid, this.kidIds.gid);
      if (recursive) {
        const entries = await fs.readdir(targetPath, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
          const child = path.join(targetPath, entry.name);
          if (entry.isDirectory()) {
            await this.chownForKid(child, true);
          } else {
            await fs.chown(child, this.kidIds.uid, this.kidIds.gid).catch(() => {});
          }
        }
      }
    } catch {
      // Non-fatal on filesystems that disallow chown
    }
  }

  private async migrateLegacyIntoPosixProfile(profileId: string): Promise<void> {
    if (!this.profilesRoot) return;
    const targetDesk = this.resolveProfileDeskRoot(profileId);
    const candidateSources = [path.join(this.baseDeskRoot, profileId)];
    if (profileId === 'child-explorer') {
      candidateSources.push(this.baseDeskRoot);
    }

    for (const srcRoot of candidateSources) {
      if (path.resolve(srcRoot) === path.resolve(targetDesk)) continue;
      for (const folder of REAL_DESK_FOLDERS) {
        const srcFolder = path.join(srcRoot, folder);
        const destFolder = path.join(targetDesk, folder);
        const entries = await fs.readdir(srcFolder, { withFileTypes: true }).catch(() => []);
        if (entries.length === 0) continue;

        for (const entry of entries) {
          if (entry.name.startsWith('.')) continue;
          const srcItem = path.join(srcFolder, entry.name);
          const destItem = path.join(destFolder, entry.name);
          const alreadyThere = await fs
            .access(destItem)
            .then(() => true)
            .catch(() => false);
          if (alreadyThere) continue;
          try {
            await fs.cp(srcItem, destItem, { recursive: true, errorOnExist: true });
            await this.chownForKid(destItem, entry.isDirectory());
          } catch {
            // Skip conflicting or unreadable legacy entries
          }
        }
      }
    }
  }

  async init(profileId?: string): Promise<void> {
    const pid = this.normalizeProfileId(profileId);
    const deskRoot = this.resolveProfileDeskRoot(pid);
    const backupRoot = this.resolveProfileBackupRoot(pid);

    if (this.profilesRoot) {
      await fs.mkdir(path.join(this.profilesRoot, pid, 'saves'), { recursive: true });
      await this.chownForKid(path.join(this.profilesRoot, pid));
      await this.chownForKid(path.join(this.profilesRoot, pid, 'saves'));
    }

    await fs.mkdir(deskRoot, { recursive: true });
    await this.chownForKid(deskRoot);
    for (const folder of REAL_DESK_FOLDERS) {
      const dir = path.join(deskRoot, folder);
      await fs.mkdir(dir, { recursive: true });
      await this.chownForKid(dir);
    }
    await fs.mkdir(backupRoot, { recursive: true });

    await this.migrateLegacyIntoPosixProfile(pid);

    // Seed starter artwork into My Art if empty so Finder & Quick Look render real PNGs immediately
    const artDir = path.join(deskRoot, 'My Art');
    const existingArt = (await fs.readdir(artDir).catch(() => [])).filter(
      (f) => !f.startsWith('.')
    );
    if (existingArt.length === 0) {
      const rocketPath = path.join(artDir, 'ROCKET.PNG');
      const castlePath = path.join(artDir, 'CASTLE.PNG');
      await sharp(Buffer.from(ROCKET_SVG)).png().toFile(rocketPath);
      await sharp(Buffer.from(CASTLE_SVG)).png().toFile(castlePath);
      await this.chownForKid(rocketPath);
      await this.chownForKid(castlePath);
    }

    // Seed starter welcome story into My Stories if empty
    const storiesDir = path.join(deskRoot, 'My Stories');
    const existingStories = (await fs.readdir(storiesDir).catch(() => [])).filter(
      (f) => !f.startsWith('.')
    );
    if (existingStories.length === 0) {
      const welcomePath = path.join(storiesDir, 'WELCOME_STORY.DOC');
      await fs.writeFile(welcomePath, WELCOME_STORY_TEXT, 'utf8');
      await this.chownForKid(welcomePath);
    }

    await this.pruneExpiredBackups(pid);
  }

  private assertRealFolder(folder: string): RealDeskFolder {
    if ((REAL_DESK_FOLDERS as readonly string[]).includes(folder)) {
      return folder as RealDeskFolder;
    }
    throw new Error(`Invalid Desk folder: ${folder}`);
  }

  private assertWritableFolder(folder: string): WritableDeskFolder {
    const real = this.assertRealFolder(folder);
    if (real === 'Trash') {
      throw new Error('Cannot write directly into Trash');
    }
    return real;
  }

  private assertNoTraversal(name: string): string {
    if (
      !name ||
      name.includes('..') ||
      name.includes('/') ||
      name.includes('\\') ||
      name.includes('\0')
    ) {
      throw new Error('Path traversal rejected');
    }
    const trimmed = name.trim();
    if (!trimmed || trimmed === '.' || trimmed === '..' || trimmed.startsWith('.')) {
      throw new Error('Invalid entry name');
    }
    return trimmed;
  }

  private resolveSafeSubdir(
    folder: RealDeskFolder,
    subpath?: string,
    profileId?: string
  ): { dirPath: string; normalizedSubpath: string } {
    const deskRoot = this.resolveProfileDeskRoot(profileId);
    const folderDir = path.resolve(deskRoot, folder);
    const raw = (subpath ?? '').trim();
    if (!raw || raw === '/') {
      return { dirPath: folderDir, normalizedSubpath: '' };
    }
    if (raw.includes('\\') || raw.includes('\0') || raw.includes('..')) {
      throw new Error('Path traversal rejected');
    }
    const segments = raw
      .replace(/^\/+|\/+$/g, '')
      .split('/')
      .filter((s) => s.length > 0);

    if (segments.length > MAX_SUBPATH_DEPTH) {
      throw new Error('Subfolder nesting depth limit exceeded');
    }

    for (const seg of segments) {
      if (
        seg === '.' ||
        seg === '..' ||
        seg.startsWith('.') ||
        !SAFE_SEGMENT_RE.test(seg)
      ) {
        throw new Error(`Invalid subpath segment: ${seg}`);
      }
    }

    const dirPath = path.resolve(folderDir, ...segments);
    if (segments.length > 0 && !dirPath.startsWith(folderDir + path.sep)) {
      throw new Error('Path escapes chrooted Desk directory');
    }
    return { dirPath, normalizedSubpath: segments.join('/') };
  }

  private resolveSafeFile(
    folder: RealDeskFolder,
    filename: string,
    options: { subpath?: string; sanitizeForWrite?: boolean; profileId?: string } = {}
  ): { fullPath: string; cleanName: string; normalizedSubpath: string } {
    const raw = this.assertNoTraversal(filename);
    const cleanName = options.sanitizeForWrite
      ? raw.replace(/[^a-zA-Z0-9._ -]/g, '').trim()
      : raw;
    if (!cleanName || cleanName !== path.basename(cleanName) || cleanName.startsWith('.')) {
      throw new Error('Invalid filename');
    }
    const ext = path.extname(cleanName).toUpperCase();
    if (ext !== '.DOC' && ext !== '.DECK' && ext !== '.PNG' && ext !== '.PDF') {
      throw new Error('Unsupported extension (only .DOC, .DECK, .PNG, and .PDF allowed)');
    }
    const { dirPath, normalizedSubpath } = this.resolveSafeSubdir(
      folder,
      options.subpath,
      options.profileId
    );
    const fullPath = path.resolve(dirPath, cleanName);
    if (!fullPath.startsWith(dirPath + path.sep)) {
      throw new Error('Path escapes chrooted Desk directory');
    }
    return { fullPath, cleanName, normalizedSubpath };
  }

  private resolveSafeDirectoryName(
    folder: RealDeskFolder,
    dirName: string,
    options: { subpath?: string; sanitizeForWrite?: boolean; profileId?: string } = {}
  ): { fullPath: string; cleanName: string; normalizedSubpath: string } {
    const raw = this.assertNoTraversal(dirName);
    const cleanName = options.sanitizeForWrite
      ? raw.replace(/[^a-zA-Z0-9._ -]/g, '').replace(/\s+/g, ' ').trim()
      : raw;
    if (
      !cleanName ||
      cleanName !== path.basename(cleanName) ||
      cleanName.startsWith('.') ||
      cleanName === '.' ||
      cleanName === '..'
    ) {
      throw new Error('Invalid folder name');
    }
    const ext = path.extname(cleanName).toUpperCase();
    if (ext === '.DOC' || ext === '.DECK' || ext === '.PNG' || ext === '.PDF') {
      throw new Error('Folder name cannot end with a file extension');
    }
    const { dirPath, normalizedSubpath } = this.resolveSafeSubdir(
      folder,
      options.subpath,
      options.profileId
    );
    const fullPath = path.resolve(dirPath, cleanName);
    if (!fullPath.startsWith(dirPath + path.sep)) {
      throw new Error('Path escapes chrooted Desk directory');
    }
    return { fullPath, cleanName, normalizedSubpath };
  }

  private resolveSafeAnyEntry(
    folder: RealDeskFolder,
    name: string,
    options: { subpath?: string; profileId?: string } = {}
  ): { fullPath: string; cleanName: string; normalizedSubpath: string } {
    const cleanName = this.assertNoTraversal(name);
    if (cleanName !== path.basename(cleanName)) {
      throw new Error('Invalid entry name');
    }
    const { dirPath, normalizedSubpath } = this.resolveSafeSubdir(
      folder,
      options.subpath,
      options.profileId
    );
    const fullPath = path.resolve(dirPath, cleanName);
    if (!fullPath.startsWith(dirPath + path.sep)) {
      throw new Error('Path escapes chrooted Desk directory');
    }
    return { fullPath, cleanName, normalizedSubpath };
  }

  private async buildEntry(
    folder: RealDeskFolder,
    name: string,
    fullPath: string,
    normalizedSubpath: string
  ): Promise<DeskFileEntry | null> {
    const stat = await fs.lstat(fullPath).catch(() => null);
    if (!stat || stat.isSymbolicLink()) return null;

    if (stat.isDirectory()) {
      const childNames = (await fs.readdir(fullPath).catch(() => [])).filter((c) => !c.startsWith('.'));
      const childChecks = await Promise.all(
        childNames.map(async (child) => {
          const cStat = await fs.lstat(path.join(fullPath, child)).catch(() => null);
          if (!cStat || cStat.isSymbolicLink()) return 0;
          if (cStat.isDirectory()) return 1;
          const ext = path.extname(child).toUpperCase();
          return ext === '.DOC' || ext === '.DECK' || ext === '.PNG' || ext === '.PDF' ? 1 : 0;
        })
      );
      const visibleCount = childChecks.reduce<number>((sum, n) => sum + n, 0);
      return {
        name,
        folder,
        subpath: normalizedSubpath,
        isDirectory: true,
        extension: 'DIR',
        sizeBytes: 0,
        createdAt: stat.birthtime.toISOString(),
        updatedAt: stat.mtime.toISOString(),
        childCount: visibleCount,
      };
    }

    if (!stat.isFile()) return null;
    const ext = path.extname(name).toUpperCase();
    if (ext !== '.DOC' && ext !== '.DECK' && ext !== '.PNG' && ext !== '.PDF') return null;

    const entry: DeskFileEntry = {
      name,
      folder,
      subpath: normalizedSubpath,
      isDirectory: false,
      extension: ext as '.DOC' | '.DECK' | '.PNG' | '.PDF',
      sizeBytes: stat.size,
      createdAt: stat.birthtime.toISOString(),
      updatedAt: stat.mtime.toISOString(),
    };

    if (ext === '.DOC') {
      const fh = await fs.open(fullPath, 'r').catch(() => null);
      if (fh) {
        try {
          const buf = Buffer.allocUnsafe(Math.min(stat.size, 2400));
          const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
          entry.previewText = buf.subarray(0, bytesRead).toString('utf8').slice(0, 1200);
        } finally {
          await fh.close().catch(() => {});
        }
      }
    } else if (ext === '.DECK') {
      const text = await fs.readFile(fullPath, 'utf8').catch(() => '');
      try {
        const parsed = JSON.parse(text) as { title?: unknown; slides?: Array<{ title?: unknown }> };
        const titles = Array.isArray(parsed.slides)
          ? parsed.slides.map((s) => (typeof s?.title === 'string' ? s.title : '')).filter(Boolean)
          : [];
        const deckTitle = typeof parsed.title === 'string' ? parsed.title : name.replace(/\.deck$/i, '');
        entry.previewText = [deckTitle, ...titles].join(' · ').slice(0, 400);
      } catch {
        entry.previewText = text.slice(0, 400);
      }
    } else if (ext === '.PNG') {
      const baseUrl = `/desk-media/${encodeURIComponent(folder)}/${encodeURIComponent(name)}`;
      entry.previewImageUrl = normalizedSubpath
        ? `${baseUrl}?subpath=${encodeURIComponent(normalizedSubpath)}`
        : baseUrl;
    }

    return entry;
  }

  async listFiles(
    folderFilter?: DeskFolder,
    subpath?: string,
    profileId?: string
  ): Promise<DeskFileEntry[]> {
    const pid = this.normalizeProfileId(profileId);
    const foldersToScan: RealDeskFolder[] =
      !folderFilter
        ? [...REAL_DESK_FOLDERS]
        : folderFilter === 'Desktop'
          ? [...WRITABLE_DESK_FOLDERS]
          : [this.assertRealFolder(folderFilter)];

    const effectiveSubpath = foldersToScan.length === 1 ? subpath : '';
    const folderResults = await Promise.all(
      foldersToScan.map(async (folder) => {
        const { dirPath, normalizedSubpath } = this.resolveSafeSubdir(
          folder,
          effectiveSubpath,
          pid
        );
        const names = (await fs.readdir(dirPath).catch(() => [])).filter((n) => !n.startsWith('.'));
        const built = await Promise.all(
          names.map((name) => this.buildEntry(folder, name, path.join(dirPath, name), normalizedSubpath))
        );
        return built.filter((item): item is DeskFileEntry => item !== null);
      })
    );
    const entries: DeskFileEntry[] = folderResults.flat();

    entries.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      if (a.isDirectory && b.isDirectory) return a.name.localeCompare(b.name);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    return entries;
  }

  /** Lightweight file count for telemetry summaries — avoids reading .DOC/.DECK file contents. */
  async countDeskFiles(profileId?: string): Promise<{ stories: number; art: number }> {
    const pid = this.normalizeProfileId(profileId);
    let stories = 0;
    let art = 0;
    for (const folder of WRITABLE_DESK_FOLDERS) {
      const { dirPath } = this.resolveSafeSubdir(folder, '', pid);
      const names = await fs.readdir(dirPath).catch(() => []);
      for (const name of names) {
        if (name.startsWith('.')) continue;
        const ext = path.extname(name).toUpperCase();
        if (ext !== '.DOC' && ext !== '.PNG') continue;
        const stat = await fs.lstat(path.join(dirPath, name)).catch(() => null);
        if (!stat || !stat.isFile() || stat.isSymbolicLink()) continue;
        if (ext === '.DOC') stories += 1;
        else if (ext === '.PNG') art += 1;
      }
    }
    return { stories, art };
  }

  async getEntryInfo(
    folderInput: string,
    name: string,
    subpath?: string,
    profileId?: string
  ): Promise<DeskFileEntry> {
    const pid = this.normalizeProfileId(profileId);
    const folder = this.assertRealFolder(folderInput);
    const { fullPath, cleanName, normalizedSubpath } = this.resolveSafeAnyEntry(folder, name, {
      subpath,
      profileId: pid,
    });
    const entry = await this.buildEntry(folder, cleanName, fullPath, normalizedSubpath);
    if (!entry) {
      throw new Error(`Entry "${cleanName}" not found`);
    }
    return entry;
  }

  async resolveMediaAsset(
    folderInput: string,
    name: string,
    subpath?: string,
    profileId?: string
  ): Promise<{
    filePath: string;
    size: number;
    mtimeMs: number;
    contentType: string;
    extension: '.DOC' | '.DECK' | '.PNG' | '.PDF';
    name: string;
    folder: RealDeskFolder;
    subpath: string;
  }> {
    const pid = this.normalizeProfileId(profileId);
    const folder = this.assertRealFolder(folderInput);
    const { fullPath, normalizedSubpath } = this.resolveSafeFile(folder, name, {
      subpath,
      sanitizeForWrite: false,
      profileId: pid,
    });
    const st = await fs.stat(fullPath);
    if (!st.isFile()) {
      throw new Error('File not found');
    }
    const ext = path.extname(fullPath).toUpperCase() as '.DOC' | '.DECK' | '.PNG' | '.PDF';
    return {
      filePath: fullPath,
      size: st.size,
      mtimeMs: st.mtimeMs,
      contentType:
        ext === '.PNG'
          ? 'image/png'
          : ext === '.PDF'
            ? 'application/pdf'
            : ext === '.DECK'
              ? 'application/json; charset=utf-8'
              : 'text/plain; charset=utf-8',
      extension: ext,
      name: path.basename(fullPath),
      folder,
      subpath: normalizedSubpath,
    };
  }

  async readFile(
    folderInput: string,
    name: string,
    subpath?: string,
    profileId?: string
  ): Promise<{
    buffer: Buffer;
    contentType: string;
    extension: '.DOC' | '.DECK' | '.PNG' | '.PDF';
    name: string;
    folder: RealDeskFolder;
    subpath: string;
  }> {
    const pid = this.normalizeProfileId(profileId);
    const folder = this.assertRealFolder(folderInput);
    const { fullPath, normalizedSubpath } = this.resolveSafeFile(folder, name, {
      subpath,
      sanitizeForWrite: false,
      profileId: pid,
    });
    const buffer = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toUpperCase() as '.DOC' | '.DECK' | '.PNG' | '.PDF';
    return {
      buffer,
      contentType:
        ext === '.PNG'
          ? 'image/png'
          : ext === '.PDF'
            ? 'application/pdf'
            : ext === '.DECK'
              ? 'application/json; charset=utf-8'
              : 'text/plain; charset=utf-8',
      extension: ext,
      name: path.basename(fullPath),
      folder,
      subpath: normalizedSubpath,
    };
  }

  /**
   * Safe binary read for `.pdf` / `.png` files under the child's Desk.
   * Accepts either `(folder, name, subpath?, profileId?)` or a Desk-relative path
   * like `"School/Addition_Bridging_Ten.pdf"`.
   */
  async readDeskBinaryFile(
    pathOrFolder: string,
    name?: string,
    subpath?: string,
    profileId?: string
  ): Promise<{
    buffer: Buffer;
    contentType: string;
    extension: '.PNG' | '.PDF';
    name: string;
    folder: RealDeskFolder;
    subpath: string;
  }> {
    let targetFolder = pathOrFolder;
    let targetName = name ?? '';
    let targetSubpath = subpath;

    if (!targetName) {
      const cleaned = String(pathOrFolder ?? '')
        .replace(/\\/g, '/')
        .replace(/^\/+/, '')
        .replace(/^Desk\//i, '');
      const parts = cleaned.split('/').filter(Boolean);
      if (parts.length < 2) {
        throw new Error('Invalid Desk binary path');
      }
      targetFolder = parts[0];
      targetName = parts[parts.length - 1];
      targetSubpath = parts.length > 2 ? parts.slice(1, -1).join('/') : '';
    }

    const file = await this.readFile(targetFolder, targetName, targetSubpath, profileId);
    if (file.extension !== '.PDF' && file.extension !== '.PNG') {
      throw new Error('Only binary .PDF and .PNG files are allowed on this endpoint');
    }
    return {
      ...file,
      extension: file.extension,
    };
  }

  /**
   * Writes a `.pdf` file safely into a writable Desk folder (default `School`),
   * applying `chmod 0644` and `chown kid:kid` when running as root on Linux.
   */
  async savePdfBuffer(
    folder: WritableDeskFolder,
    filename: string,
    pdfBytes: Uint8Array | Buffer,
    subpath?: string,
    profileId?: string
  ): Promise<{ filename: string; fullPath: string; deskRelativePath: string }> {
    const pid = this.normalizeProfileId(profileId);
    const validFolder = this.assertWritableFolder(folder);
    const base = this.assertNoTraversal(filename);
    const stripped =
      base
        .replace(/\.pdf$/i, '')
        .replace(/[^a-zA-Z0-9._ -]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 68) || 'Worksheet';
    const normalized = `${stripped}.pdf`;
    const { fullPath, normalizedSubpath } = this.resolveSafeFile(validFolder, normalized, {
      subpath,
      sanitizeForWrite: true,
      profileId: pid,
    });
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, pdfBytes);
    if (process.platform !== 'win32') {
      await fs.chmod(fullPath, 0o644).catch(() => {});
    }
    await this.chownForKid(path.dirname(fullPath));
    await this.chownForKid(fullPath);
    const outName = path.basename(fullPath);
    const deskRelativePath = normalizedSubpath
      ? `${validFolder}/${normalizedSubpath}/${outName}`
      : `${validFolder}/${outName}`;
    return { filename: outName, fullPath, deskRelativePath };
  }

  async saveStoryDoc(
    folder: WritableDeskFolder,
    name: string,
    content: string,
    subpath?: string,
    profileId?: string
  ): Promise<string> {
    const pid = this.normalizeProfileId(profileId);
    const validFolder = this.assertWritableFolder(folder);
    const base = this.assertNoTraversal(name);
    const stripped =
      base
        .replace(/\.(doc|txt)$/i, '')
        .replace(/[^a-zA-Z0-9._ -]/g, '')
        .trim() || 'MY_STORY';
    const normalized = `${stripped}.DOC`;
    const { fullPath } = this.resolveSafeFile(validFolder, normalized, {
      subpath,
      sanitizeForWrite: true,
      profileId: pid,
    });
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, content, 'utf8');
    await this.chownForKid(path.dirname(fullPath));
    await this.chownForKid(fullPath);
    return path.basename(fullPath);
  }

  async saveSlideDeck(
    folder: WritableDeskFolder,
    name: string,
    deckJson: string,
    subpath?: string,
    profileId?: string
  ): Promise<string> {
    const pid = this.normalizeProfileId(profileId);
    const validFolder = this.assertWritableFolder(folder);
    const base = this.assertNoTraversal(name);
    const stripped =
      base
        .replace(/\.(deck|json)$/i, '')
        .replace(/[^a-zA-Z0-9._ -]/g, '')
        .trim() || 'MY_SLIDES';
    const normalized = `${stripped}.DECK`;
    const { fullPath } = this.resolveSafeFile(validFolder, normalized, {
      subpath,
      sanitizeForWrite: true,
      profileId: pid,
    });
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, deckJson, 'utf8');
    await this.chownForKid(path.dirname(fullPath));
    await this.chownForKid(fullPath);
    return path.basename(fullPath);
  }

  async savePngBuffer(
    folder: WritableDeskFolder,
    name: string,
    pngBuf: Buffer,
    subpath?: string,
    profileId?: string
  ): Promise<string> {
    const pid = this.normalizeProfileId(profileId);
    const validFolder = this.assertWritableFolder(folder);
    const base = this.assertNoTraversal(name);
    const stripped =
      base
        .replace(/\.png$/i, '')
        .replace(/[^a-zA-Z0-9._ -]/g, '')
        .trim() || 'DRAWING';
    const normalized = `${stripped}.PNG`;
    const { fullPath } = this.resolveSafeFile(validFolder, normalized, {
      subpath,
      sanitizeForWrite: true,
      profileId: pid,
    });
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, pngBuf);
    await this.chownForKid(path.dirname(fullPath));
    await this.chownForKid(fullPath);
    return path.basename(fullPath);
  }

  async createFolder(
    folderInput: WritableDeskFolder,
    name: string,
    subpath?: string,
    profileId?: string
  ): Promise<DeskFileEntry> {
    const pid = this.normalizeProfileId(profileId);
    const folder = this.assertWritableFolder(folderInput);
    const { fullPath, cleanName, normalizedSubpath } = this.resolveSafeDirectoryName(folder, name, {
      subpath,
      sanitizeForWrite: true,
      profileId: pid,
    });
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    const exists = await fs
      .access(fullPath)
      .then(() => true)
      .catch(() => false);
    if (exists) {
      throw new Error(`Folder "${cleanName}" already exists`);
    }
    await fs.mkdir(fullPath);
    await this.chownForKid(fullPath);
    const entry = await this.buildEntry(folder, cleanName, fullPath, normalizedSubpath);
    if (!entry) throw new Error('Failed to stat created folder');
    return entry;
  }

  async renameEntry(
    folderInput: WritableDeskFolder,
    oldName: string,
    newName: string,
    subpath?: string,
    profileId?: string
  ): Promise<DeskFileEntry> {
    const pid = this.normalizeProfileId(profileId);
    const folder = this.assertWritableFolder(folderInput);
    const source = this.resolveSafeAnyEntry(folder, oldName, { subpath, profileId: pid });
    const stat = await fs.lstat(source.fullPath).catch(() => null);
    if (!stat || stat.isSymbolicLink()) {
      throw new Error(`Entry "${source.cleanName}" not found`);
    }

    let target: { fullPath: string; cleanName: string; normalizedSubpath: string };
    if (stat.isDirectory()) {
      target = this.resolveSafeDirectoryName(folder, newName, {
        subpath,
        sanitizeForWrite: true,
        profileId: pid,
      });
    } else {
      const origExt = path.extname(source.cleanName).toUpperCase();
      if (origExt !== '.DOC' && origExt !== '.DECK' && origExt !== '.PNG' && origExt !== '.PDF') {
        throw new Error('Unsupported file extension');
      }
      const rawNew = this.assertNoTraversal(newName);
      const newExt = path.extname(rawNew).toUpperCase();
      const baseWithoutExt =
        newExt === origExt ? rawNew.slice(0, -origExt.length) : rawNew;
      if (newExt && newExt !== origExt) {
        throw new Error(`Cannot change file extension from ${origExt} to ${newExt}`);
      }
      const cleanedBase = baseWithoutExt.replace(/[^a-zA-Z0-9._ -]/g, '').trim();
      if (!cleanedBase) throw new Error('Invalid target filename');
      target = this.resolveSafeFile(folder, `${cleanedBase}${origExt}`, {
        subpath,
        sanitizeForWrite: true,
        profileId: pid,
      });
    }

    if (source.fullPath !== target.fullPath) {
      const conflict = await fs
        .access(target.fullPath)
        .then(() => true)
        .catch(() => false);
      if (conflict && source.fullPath.toLowerCase() !== target.fullPath.toLowerCase()) {
        throw new Error(`An item named "${target.cleanName}" already exists`);
      }
      await fs.rename(source.fullPath, target.fullPath);
      await this.chownForKid(target.fullPath, stat.isDirectory());
    }

    const updated = await this.buildEntry(
      folder,
      target.cleanName,
      target.fullPath,
      target.normalizedSubpath
    );
    if (!updated) throw new Error('Failed to stat renamed entry');
    return updated;
  }

  async duplicateEntry(
    folderInput: WritableDeskFolder,
    name: string,
    subpath?: string,
    profileId?: string
  ): Promise<DeskFileEntry> {
    const pid = this.normalizeProfileId(profileId);
    const folder = this.assertWritableFolder(folderInput);
    const source = this.resolveSafeAnyEntry(folder, name, { subpath, profileId: pid });
    const stat = await fs.lstat(source.fullPath).catch(() => null);
    if (!stat || stat.isSymbolicLink()) {
      throw new Error(`Entry "${source.cleanName}" not found`);
    }

    const parentDir = path.dirname(source.fullPath);
    const isDir = stat.isDirectory();
    const ext = isDir ? '' : path.extname(source.cleanName).toUpperCase();
    if (!isDir && ext !== '.DOC' && ext !== '.DECK' && ext !== '.PNG' && ext !== '.PDF') {
      throw new Error('Unsupported file extension');
    }
    const stem = isDir
      ? source.cleanName
      : source.cleanName.slice(0, -ext.length);

    let candidateName = `${stem} Copy${ext}`;
    let counter = 2;
    while (
      await fs
        .access(path.join(parentDir, candidateName))
        .then(() => true)
        .catch(() => false)
    ) {
      candidateName = `${stem} Copy ${counter}${ext}`;
      counter += 1;
      if (counter > 200) throw new Error('Too many duplicate copies');
    }

    const target = isDir
      ? this.resolveSafeDirectoryName(folder, candidateName, {
          subpath,
          sanitizeForWrite: true,
          profileId: pid,
        })
      : this.resolveSafeFile(folder, candidateName, {
          subpath,
          sanitizeForWrite: true,
          profileId: pid,
        });

    if (isDir) {
      await fs.cp(source.fullPath, target.fullPath, { recursive: true });
      await this.chownForKid(target.fullPath, true);
    } else {
      await fs.copyFile(source.fullPath, target.fullPath);
      await this.chownForKid(target.fullPath, false);
    }

    const created = await this.buildEntry(
      folder,
      target.cleanName,
      target.fullPath,
      target.normalizedSubpath
    );
    if (!created) throw new Error('Failed to stat duplicated entry');
    return created;
  }

  private async readTrashMeta(profileId?: string): Promise<Record<string, TrashMetaRecord>> {
    const backupRoot = this.resolveProfileBackupRoot(profileId);
    const metaPath = path.join(backupRoot, TRASH_META_FILE);
    try {
      const raw = await fs.readFile(metaPath, 'utf8');
      return JSON.parse(raw) as Record<string, TrashMetaRecord>;
    } catch {
      return {};
    }
  }

  private async writeTrashMeta(
    meta: Record<string, TrashMetaRecord>,
    profileId?: string
  ): Promise<void> {
    const backupRoot = this.resolveProfileBackupRoot(profileId);
    await fs.mkdir(backupRoot, { recursive: true });
    const metaPath = path.join(backupRoot, TRASH_META_FILE);
    await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8');
  }

  async trashFile(
    folderInput: string,
    name: string,
    subpath?: string,
    profileId?: string
  ): Promise<{ name: string; backupFilename: string; originalFolder: WritableDeskFolder }> {
    const pid = this.normalizeProfileId(profileId);
    const folder = this.assertRealFolder(folderInput);
    if (folder === 'Trash') {
      throw new Error('File is already in Trash');
    }

    const source = this.resolveSafeAnyEntry(folder, name, { subpath, profileId: pid });
    const stat = await fs.lstat(source.fullPath).catch(() => null);
    if (!stat || stat.isSymbolicLink()) {
      throw new Error(`Entry "${source.cleanName}" not found`);
    }

    const trashDir = this.resolveSafeSubdir('Trash', '', pid).dirPath;
    await fs.mkdir(trashDir, { recursive: true });

    if (stat.isDirectory()) {
      const cleanName = source.cleanName;
      const trashTarget = this.resolveSafeDirectoryName('Trash', cleanName, { profileId: pid });
      await fs.rm(trashTarget.fullPath, { recursive: true, force: true });
      await fs.cp(source.fullPath, trashTarget.fullPath, { recursive: true });
      await fs.rm(source.fullPath, { recursive: true, force: true });
      await this.chownForKid(trashTarget.fullPath, true);

      const meta = await this.readTrashMeta(pid);
      meta[cleanName] = {
        originalFolder: folder,
        originalSubpath: source.normalizedSubpath || undefined,
        isDirectory: true,
        trashedAt: new Date().toISOString(),
        backupFilename: '',
      };
      await this.writeTrashMeta(meta, pid);
      return { name: cleanName, backupFilename: '', originalFolder: folder };
    }

    const safeFile = this.resolveSafeFile(folder, name, {
      subpath,
      sanitizeForWrite: false,
      profileId: pid,
    });
    const cleanName = safeFile.cleanName;
    const content = await fs.readFile(safeFile.fullPath);

    const backupRoot = this.resolveProfileBackupRoot(pid);
    await fs.mkdir(backupRoot, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeFolderTag = folder.replace(/\s+/g, '_');
    const backupFilename = `${timestamp}__${safeFolderTag}__${cleanName}`;
    const backupPath = path.join(backupRoot, backupFilename);
    await fs.writeFile(backupPath, content);

    const trashTarget = this.resolveSafeFile('Trash', cleanName, {
      sanitizeForWrite: false,
      profileId: pid,
    });
    await fs.writeFile(trashTarget.fullPath, content);
    await this.chownForKid(trashTarget.fullPath);
    await fs.unlink(safeFile.fullPath);

    const meta = await this.readTrashMeta(pid);
    meta[cleanName] = {
      originalFolder: folder,
      originalSubpath: safeFile.normalizedSubpath || undefined,
      isDirectory: false,
      trashedAt: new Date().toISOString(),
      backupFilename,
    };
    await this.writeTrashMeta(meta, pid);
    await this.pruneExpiredBackups(pid);

    return { name: cleanName, backupFilename, originalFolder: folder };
  }

  async restoreFile(
    name: string,
    explicitTargetFolder?: WritableDeskFolder,
    profileId?: string
  ): Promise<{ restoredName: string; targetFolder: WritableDeskFolder; targetSubpath?: string }> {
    const pid = this.normalizeProfileId(profileId);
    const cleanName = this.assertNoTraversal(name);

    const meta = await this.readTrashMeta(pid);
    const record = meta[cleanName];
    const trashEntry = this.resolveSafeAnyEntry('Trash', cleanName, { profileId: pid });
    const trashStat = await fs.lstat(trashEntry.fullPath).catch(() => null);
    const isDirectory = Boolean(record?.isDirectory || trashStat?.isDirectory());

    if (isDirectory) {
      if (!trashStat || !trashStat.isDirectory()) {
        throw new Error(`Folder "${cleanName}" not found in Trash`);
      }
      const targetFolder: WritableDeskFolder =
        explicitTargetFolder && WRITABLE_DESK_FOLDERS.includes(explicitTargetFolder)
          ? explicitTargetFolder
          : record?.originalFolder ?? 'My Stories';
      const targetSubpath = record?.originalSubpath ?? '';
      const dest = this.resolveSafeDirectoryName(targetFolder, cleanName, {
        subpath: targetSubpath,
        profileId: pid,
      });
      await fs.mkdir(path.dirname(dest.fullPath), { recursive: true });
      await fs.cp(trashEntry.fullPath, dest.fullPath, { recursive: true });
      await fs.rm(trashEntry.fullPath, { recursive: true, force: true });
      await this.chownForKid(dest.fullPath, true);
      if (record) {
        delete meta[cleanName];
        await this.writeTrashMeta(meta, pid);
      }
      return {
        restoredName: dest.cleanName,
        targetFolder,
        ...(targetSubpath ? { targetSubpath } : {}),
      };
    }

    const ext = path.extname(cleanName).toUpperCase();
    if (ext !== '.DOC' && ext !== '.DECK' && ext !== '.PNG' && ext !== '.PDF') {
      throw new Error('Unsupported extension');
    }

    const targetFolder: WritableDeskFolder =
      explicitTargetFolder && WRITABLE_DESK_FOLDERS.includes(explicitTargetFolder)
        ? explicitTargetFolder
        : record?.originalFolder ?? (ext === '.PNG' ? 'My Art' : ext === '.PDF' ? 'School' : 'My Stories');
    const targetSubpath = record?.originalSubpath ?? '';

    const trashPath = this.resolveSafeFile('Trash', cleanName, { profileId: pid }).fullPath;
    const dest = this.resolveSafeFile(targetFolder, cleanName, {
      subpath: targetSubpath,
      profileId: pid,
    });
    await fs.mkdir(path.dirname(dest.fullPath), { recursive: true });

    let restoredFromTrash = false;
    try {
      const data = await fs.readFile(trashPath);
      await fs.writeFile(dest.fullPath, data);
      await this.chownForKid(dest.fullPath);
      await fs.unlink(trashPath);
      restoredFromTrash = true;
    } catch {
      restoredFromTrash = false;
    }

    if (!restoredFromTrash) {
      const backupRoot = this.resolveProfileBackupRoot(pid);
      const backups = (await fs.readdir(backupRoot).catch(() => []))
        .filter((f) => f.endsWith(`__${cleanName}`))
        .sort()
        .reverse();
      const chosen = record?.backupFilename || backups[0];
      if (!chosen) {
        throw new Error(`File "${cleanName}" not found in Trash or 30-day backups`);
      }
      const backupPath = path.join(backupRoot, path.basename(chosen));
      const data = await fs.readFile(backupPath);
      await fs.writeFile(dest.fullPath, data);
      await this.chownForKid(dest.fullPath);
    }

    if (record) {
      delete meta[cleanName];
      await this.writeTrashMeta(meta, pid);
    }

    return {
      restoredName: path.basename(dest.fullPath),
      targetFolder,
      ...(targetSubpath ? { targetSubpath } : {}),
    };
  }

  async pruneExpiredBackups(profileId?: string): Promise<number> {
    const backupRoot = this.resolveProfileBackupRoot(profileId);
    const cutoffMs = Date.now() - THIRTY_DAYS_MS;
    const files = await fs.readdir(backupRoot).catch(() => []);
    let pruned = 0;
    for (const file of files) {
      if (file === TRASH_META_FILE) continue;
      const fullPath = path.join(backupRoot, file);
      const stat = await fs.stat(fullPath).catch(() => null);
      if (stat && stat.isFile() && stat.mtimeMs < cutoffMs) {
        await fs.unlink(fullPath).catch(() => {});
        pruned += 1;
      }
    }
    return pruned;
  }

  /**
   * Watch Tux Paint saved-art directories and live-copy any newly saved PNG
   * drawings into the active child's Desk/My Art directory so Finder updates immediately.
   */
  startTuxPaintWatcher(
    onArtAdded: (info?: TuxPaintSyncEvent) => void,
    customWatchDirs?: string[]
  ): void {
    if (this.tuxPollTimer) return;
    if (process.platform !== 'linux' && !customWatchDirs) return;

    const baseWatchDirs = customWatchDirs ?? DEFAULT_TUXPAINT_WATCH_DIRS;

    const getCandidateWatchDirs = (): string[] => {
      const activeArtSaved = path.join(this.resolveProfileDeskRoot(), 'My Art', 'saved');
      return [...new Set([...baseWatchDirs, activeArtSaved])];
    };

    const syncOneDir = async (dir: string): Promise<void> => {
      const names = await fs.readdir(dir).catch(() => []);
      if (names.length === 0) return;

      const profileId = this.activeProfileId;
      const artDir = path.join(this.resolveProfileDeskRoot(profileId), 'My Art');
      await fs.mkdir(artDir, { recursive: true });

      for (const name of names) {
        // Ignore Tux Paint thumbnails, starter backup PNGs, dotfiles, and .dat metadata
        if (name.startsWith('.')) continue;
        const lower = name.toLowerCase();
        if (!lower.endsWith('.png')) continue;
        if (lower.endsWith('-back.png')) continue;

        const srcPath = path.join(dir, name);
        const stat = await fs.lstat(srcPath).catch(() => null);
        if (!stat || !stat.isFile() || stat.isSymbolicLink() || stat.size < 64) continue;

        const fingerprint = `${stat.size}:${Math.trunc(stat.mtimeMs)}`;
        if (this.tuxSeenFiles.get(srcPath) === fingerprint) continue;

        const cleanBase =
          name
            .replace(/\.png$/i, '')
            .replace(/[^a-zA-Z0-9._ -]/g, '_')
            .trim() || `TUXPAINT_${Date.now()}`;
        const targetName = `${cleanBase.toUpperCase()}.PNG`;
        const destPath = path.join(artDir, targetName);

        try {
          const data = await fs.readFile(srcPath);
          await fs.writeFile(destPath, data);
          await this.chownForKid(destPath);
          this.tuxSeenFiles.set(srcPath, fingerprint);
          onArtAdded({ filename: targetName, profileId, sourcePath: srcPath });
        } catch {
          // Retry on next periodic scan if Tux Paint was mid-flush
        }
      }
    };

    const scheduleDirSync = (dir: string): void => {
      const prev = this.tuxDebounceTimers.get(dir);
      if (prev) clearTimeout(prev);
      const timer = setTimeout(() => {
        this.tuxDebounceTimers.delete(dir);
        void syncOneDir(dir);
      }, 60);
      timer.unref?.();
      this.tuxDebounceTimers.set(dir, timer);
    };

    const scanAllAndAttachWatchers = async (): Promise<void> => {
      if (this.tuxSyncInFlight) return;
      this.tuxSyncInFlight = true;
      try {
        for (const dir of getCandidateWatchDirs()) {
          if (!existsSync(dir)) continue;
          if (!this.tuxWatchers.has(dir)) {
            try {
              const watcher = watch(dir, () => {
                scheduleDirSync(dir);
              });
              watcher.on('error', () => {
                watcher.close();
                this.tuxWatchers.delete(dir);
              });
              this.tuxWatchers.set(dir, watcher);
            } catch {
              // Periodic fallback handles unwatched dirs cleanly
            }
          }
          await syncOneDir(dir);
        }
      } finally {
        this.tuxSyncInFlight = false;
      }
    };

    void scanAllAndAttachWatchers();
    // On Linux inotify (fs.watch) delivers <200ms art sync, so calm the fallback poll to 30s
    const fallbackPollMs = process.platform === 'linux' || this.tuxWatchers.size > 0 ? 30_000 : 3_000;
    this.tuxPollTimer = setInterval(() => {
      void scanAllAndAttachWatchers();
    }, fallbackPollMs);
    this.tuxPollTimer.unref?.();
  }

  stopTuxPaintWatcher(): void {
    if (this.tuxPollTimer) {
      clearInterval(this.tuxPollTimer);
      this.tuxPollTimer = null;
    }
    for (const timer of this.tuxDebounceTimers.values()) {
      clearTimeout(timer);
    }
    this.tuxDebounceTimers.clear();
    for (const watcher of this.tuxWatchers.values()) {
      try {
        watcher.close();
      } catch {
        // Ignore
      }
    }
    this.tuxWatchers.clear();
  }
}
