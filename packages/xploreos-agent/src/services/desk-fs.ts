import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { DeskFileEntry, DeskFolder } from '@xploreos/shared';

export const REAL_DESK_FOLDERS = ['My Stories', 'My Art', 'School', 'Trash'] as const;
export type RealDeskFolder = (typeof REAL_DESK_FOLDERS)[number];
export type WritableDeskFolder = Exclude<RealDeskFolder, 'Trash'>;

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const TRASH_META_FILE = '.trash-meta.json';

interface TrashMetaRecord {
  originalFolder: WritableDeskFolder;
  trashedAt: string;
  backupFilename: string;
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

export class ChrootedDeskFs {
  private readonly baseDeskRoot: string;
  private readonly baseBackupRoot: string;
  private resolvedDeskRoot: string;
  private resolvedBackupRoot: string;
  private activeProfileId = 'child-explorer';

  constructor(deskRoot: string, backupRoot: string) {
    this.baseDeskRoot = path.resolve(deskRoot);
    this.baseBackupRoot = path.resolve(backupRoot);
    this.resolvedDeskRoot = path.join(this.baseDeskRoot, this.activeProfileId);
    this.resolvedBackupRoot = path.join(this.baseBackupRoot, this.activeProfileId);
  }

  /** Point the chroot at one child's art, stories, and trash. */
  setActiveProfile(profileId: string): void {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(profileId)) {
      throw new Error('Invalid profile id');
    }
    this.activeProfileId = profileId;
    this.resolvedDeskRoot = path.join(this.baseDeskRoot, profileId);
    this.resolvedBackupRoot = path.join(this.baseBackupRoot, profileId);
  }

  async init(): Promise<void> {
    for (const folder of REAL_DESK_FOLDERS) {
      await fs.mkdir(path.join(this.resolvedDeskRoot, folder), { recursive: true });
    }
    await fs.mkdir(this.resolvedBackupRoot, { recursive: true });

    // Seed starter artwork into My Art if empty so Finder & Quick Look render real PNGs immediately
    const artDir = path.join(this.resolvedDeskRoot, 'My Art');
    const existingArt = (await fs.readdir(artDir).catch(() => [])).filter((f) =>
      f.toUpperCase().endsWith('.PNG')
    );
    if (existingArt.length === 0) {
      await sharp(Buffer.from(ROCKET_SVG)).png().toFile(path.join(artDir, 'ROCKET.PNG'));
      await sharp(Buffer.from(CASTLE_SVG)).png().toFile(path.join(artDir, 'CASTLE.PNG'));
    }

    // Seed starter welcome story into My Stories if empty
    const storiesDir = path.join(this.resolvedDeskRoot, 'My Stories');
    const existingStories = (await fs.readdir(storiesDir).catch(() => [])).filter((f) =>
      f.toUpperCase().endsWith('.DOC')
    );
    if (existingStories.length === 0) {
      await fs.writeFile(path.join(storiesDir, 'WELCOME_STORY.DOC'), WELCOME_STORY_TEXT, 'utf8');
    }

    await this.pruneExpiredBackups();
  }

  private assertRealFolder(folder: string): RealDeskFolder {
    if ((REAL_DESK_FOLDERS as readonly string[]).includes(folder)) {
      return folder as RealDeskFolder;
    }
    throw new Error(`Invalid Desk folder: ${folder}`);
  }

  private assertNoTraversal(filename: string): string {
    if (
      !filename ||
      filename.includes('..') ||
      filename.includes('/') ||
      filename.includes('\\') ||
      filename.includes('\0')
    ) {
      throw new Error('Path traversal rejected');
    }
    return filename.trim();
  }

  private resolveSafe(folder: RealDeskFolder, filename: string, sanitizeForWrite = false): string {
    const raw = this.assertNoTraversal(filename);
    const cleanName = sanitizeForWrite ? raw.replace(/[^a-zA-Z0-9._ -]/g, '').trim() : raw;
    if (!cleanName || cleanName !== path.basename(cleanName)) {
      throw new Error('Invalid filename');
    }
    const ext = path.extname(cleanName).toUpperCase();
    if (ext !== '.DOC' && ext !== '.PNG') {
      throw new Error('Unsupported extension (only .DOC and .PNG allowed)');
    }
    const folderDir = path.resolve(this.resolvedDeskRoot, folder);
    const fullPath = path.resolve(folderDir, cleanName);
    if (!fullPath.startsWith(folderDir + path.sep)) {
      throw new Error('Path escapes chrooted Desk directory');
    }
    return fullPath;
  }

  async listFiles(folderFilter?: DeskFolder): Promise<DeskFileEntry[]> {
    const foldersToScan: RealDeskFolder[] =
      !folderFilter
        ? [...REAL_DESK_FOLDERS]
        : folderFilter === 'Desktop'
          ? ['My Stories', 'My Art', 'School']
          : [this.assertRealFolder(folderFilter)];

    const entries: DeskFileEntry[] = [];
    for (const folder of foldersToScan) {
      const folderPath = path.join(this.resolvedDeskRoot, folder);
      const names = await fs.readdir(folderPath).catch(() => []);
      for (const name of names) {
        const ext = path.extname(name).toUpperCase();
        if (ext !== '.DOC' && ext !== '.PNG') continue;
        const fullPath = path.join(folderPath, name);
        const stat = await fs.stat(fullPath).catch(() => null);
        if (!stat || !stat.isFile()) continue;

        const entry: DeskFileEntry = {
          name,
          folder,
          extension: ext as '.DOC' | '.PNG',
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
        };

        if (ext === '.DOC') {
          const text = await fs.readFile(fullPath, 'utf8').catch(() => '');
          entry.previewText = text.slice(0, 4000);
        } else {
          entry.previewImageUrl = `/desk-media/${encodeURIComponent(folder)}/${encodeURIComponent(name)}`;
        }
        entries.push(entry);
      }
    }

    entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return entries;
  }

  async readFile(
    folderInput: string,
    name: string
  ): Promise<{ buffer: Buffer; contentType: string; extension: '.DOC' | '.PNG'; name: string; folder: RealDeskFolder }> {
    const folder = this.assertRealFolder(folderInput);
    const fullPath = this.resolveSafe(folder, name, false);
    const buffer = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toUpperCase() as '.DOC' | '.PNG';
    return {
      buffer,
      contentType: ext === '.PNG' ? 'image/png' : 'text/plain; charset=utf-8',
      extension: ext,
      name: path.basename(fullPath),
      folder,
    };
  }

  async saveStoryDoc(folder: WritableDeskFolder, name: string, content: string): Promise<string> {
    this.assertRealFolder(folder);
    const base = this.assertNoTraversal(name);
    const stripped = base.replace(/\.(doc|txt)$/i, '').replace(/[^a-zA-Z0-9._ -]/g, '').trim() || 'MY_STORY';
    const normalized = `${stripped}.DOC`;
    const target = this.resolveSafe(folder, normalized, true);
    await fs.writeFile(target, content, 'utf8');
    return path.basename(target);
  }

  private async readTrashMeta(): Promise<Record<string, TrashMetaRecord>> {
    const metaPath = path.join(this.resolvedBackupRoot, TRASH_META_FILE);
    try {
      const raw = await fs.readFile(metaPath, 'utf8');
      return JSON.parse(raw) as Record<string, TrashMetaRecord>;
    } catch {
      return {};
    }
  }

  private async writeTrashMeta(meta: Record<string, TrashMetaRecord>): Promise<void> {
    const metaPath = path.join(this.resolvedBackupRoot, TRASH_META_FILE);
    await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8');
  }

  async trashFile(
    folderInput: string,
    name: string
  ): Promise<{ name: string; backupFilename: string; originalFolder: WritableDeskFolder }> {
    const folder = this.assertRealFolder(folderInput);
    if (folder === 'Trash') {
      throw new Error('File is already in Trash');
    }
    const sourcePath = this.resolveSafe(folder, name, false);
    const cleanName = path.basename(sourcePath);
    const content = await fs.readFile(sourcePath);

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeFolderTag = folder.replace(/\s+/g, '_');
    const backupFilename = `${timestamp}__${safeFolderTag}__${cleanName}`;
    const backupPath = path.join(this.resolvedBackupRoot, backupFilename);
    await fs.writeFile(backupPath, content);

    const trashPath = this.resolveSafe('Trash', cleanName, false);
    await fs.writeFile(trashPath, content);
    await fs.unlink(sourcePath);

    const meta = await this.readTrashMeta();
    meta[cleanName] = {
      originalFolder: folder,
      trashedAt: new Date().toISOString(),
      backupFilename,
    };
    await this.writeTrashMeta(meta);
    await this.pruneExpiredBackups();

    return { name: cleanName, backupFilename, originalFolder: folder };
  }

  async restoreFile(
    name: string,
    explicitTargetFolder?: WritableDeskFolder
  ): Promise<{ restoredName: string; targetFolder: WritableDeskFolder }> {
    const cleanName = this.assertNoTraversal(name);
    const ext = path.extname(cleanName).toUpperCase();
    if (ext !== '.DOC' && ext !== '.PNG') {
      throw new Error('Unsupported extension');
    }

    const meta = await this.readTrashMeta();
    const record = meta[cleanName];
    const targetFolder: WritableDeskFolder =
      explicitTargetFolder && (['My Stories', 'My Art', 'School'] as const).includes(explicitTargetFolder)
        ? explicitTargetFolder
        : record?.originalFolder ?? (ext === '.PNG' ? 'My Art' : 'My Stories');

    const trashPath = this.resolveSafe('Trash', cleanName, false);
    const destPath = this.resolveSafe(targetFolder, cleanName, false);

    let restoredFromTrash = false;
    try {
      const data = await fs.readFile(trashPath);
      await fs.writeFile(destPath, data);
      await fs.unlink(trashPath);
      restoredFromTrash = true;
    } catch {
      restoredFromTrash = false;
    }

    if (!restoredFromTrash) {
      // Fallback: restore most recent snapshot from 30-day rolling backupRoot
      const backups = (await fs.readdir(this.resolvedBackupRoot).catch(() => []))
        .filter((f) => f.endsWith(`__${cleanName}`))
        .sort()
        .reverse();
      const chosen = record?.backupFilename ?? backups[0];
      if (!chosen) {
        throw new Error(`File "${cleanName}" not found in Trash or 30-day backups`);
      }
      const backupPath = path.join(this.resolvedBackupRoot, path.basename(chosen));
      const data = await fs.readFile(backupPath);
      await fs.writeFile(destPath, data);
    }

    if (record) {
      delete meta[cleanName];
      await this.writeTrashMeta(meta);
    }

    return { restoredName: path.basename(destPath), targetFolder };
  }

  async pruneExpiredBackups(): Promise<number> {
    const cutoffMs = Date.now() - THIRTY_DAYS_MS;
    const files = await fs.readdir(this.resolvedBackupRoot).catch(() => []);
    let pruned = 0;
    for (const file of files) {
      if (file === TRASH_META_FILE) continue;
      const fullPath = path.join(this.resolvedBackupRoot, file);
      const stat = await fs.stat(fullPath).catch(() => null);
      if (stat && stat.isFile() && stat.mtimeMs < cutoffMs) {
        await fs.unlink(fullPath).catch(() => {});
        pruned += 1;
      }
    }
    return pruned;
  }
}
