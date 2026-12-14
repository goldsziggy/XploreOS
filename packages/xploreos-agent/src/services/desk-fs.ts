import fs from 'node:fs/promises';
import path from 'node:path';
import type { DeskFileEntry } from '@xploreos/shared';

const ALLOWED_FOLDERS = ['My Stories', 'My Art', 'School', 'Trash'] as const;
type AllowedFolder = (typeof ALLOWED_FOLDERS)[number];

export class ChrootedDeskFs {
  constructor(private readonly deskRoot: string, private readonly backupRoot: string) {}
  async init(): Promise<void> {
    for (const folder of ALLOWED_FOLDERS) await fs.mkdir(path.join(this.deskRoot, folder), { recursive: true });
    await fs.mkdir(this.backupRoot, { recursive: true });
  }
  private resolveSafe(folder: AllowedFolder, filename: string): string {
    const cleanName = path.basename(filename).replace(/[^a-zA-Z0-9._ -]/g, '');
    const ext = path.extname(cleanName).toUpperCase();
    if (ext !== '.DOC' && ext !== '.PNG') throw new Error('Unsupported extension');
    return path.resolve(this.deskRoot, folder, cleanName);
  }
  async listFiles(): Promise<DeskFileEntry[]> {
    const entries: DeskFileEntry[] = [];
    for (const folder of ALLOWED_FOLDERS) {
      const names = await fs.readdir(path.join(this.deskRoot, folder)).catch(() => []);
      for (const name of names) {
        const ext = path.extname(name).toUpperCase();
        if (ext !== '.DOC' && ext !== '.PNG') continue;
        const stat = await fs.stat(path.join(this.deskRoot, folder, name));
        entries.push({ name, folder, extension: ext as '.DOC' | '.PNG', sizeBytes: stat.size, updatedAt: stat.mtime.toISOString() });
      }
    }
    return entries;
  }
  async saveStoryDoc(folder: Exclude<AllowedFolder, 'Trash'>, name: string, content: string): Promise<string> {
    const normalized = name.toUpperCase().endsWith('.DOC') ? name : `${name}.DOC`;
    const target = this.resolveSafe(folder, normalized);
    await fs.writeFile(target, content, 'utf8');
    return path.basename(target);
  }
}
