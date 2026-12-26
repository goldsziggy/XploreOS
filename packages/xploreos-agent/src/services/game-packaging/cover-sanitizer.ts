import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { GameProgressSummary, GameSaveSlot } from '@xploreos/shared';
import type { SqlDb } from '../screen-time.js';
import { PROFILE_ID_RE, SLOT_ID_RE, SLUG_RE, type StoredSlotRecord } from './types.js';

interface AttemptSummaryRow {
  total?: number;
  ok?: number;
  lastAt?: number | null;
}

interface SaveSummaryRow {
  updatedAt?: number;
  json?: string;
}

const EMPTY_GAME_PROGRESS: GameProgressSummary = {
  roundsCompleted: 0,
  accuracyPercent: 0,
  progressPercent: 0,
  lastPlayedAt: null,
};

function summarizeGameProgress(
  row?: AttemptSummaryRow,
  saveRow?: SaveSummaryRow
): GameProgressSummary {
  const total = Number(row?.total ?? 0);
  const ok = Number(row?.ok ?? 0);

  let bestTier: 'core' | 'medium' | 'hard' | undefined;
  if (saveRow?.json) {
    try {
      const parsed = JSON.parse(saveRow.json) as { tier?: string };
      if (parsed.tier === 'core' || parsed.tier === 'medium' || parsed.tier === 'hard') {
        bestTier = parsed.tier;
      }
    } catch {
      // ignore malformed save JSON
    }
  }

  const roundsCompleted = Math.max(0, Math.floor(total / 3) || (total > 0 ? 1 : 0));
  const accuracyPercent = total > 0 ? Math.round((ok / total) * 100) : 0;
  const progressPercent =
    total > 0 ? Math.min(100, Math.max(8, Math.round((total / 30) * 100))) : saveRow ? 15 : 0;
  const lastMs = Math.max(Number(row?.lastAt ?? 0), Number(saveRow?.updatedAt ?? 0));

  return {
    roundsCompleted,
    accuracyPercent,
    progressPercent,
    bestTier,
    lastPlayedAt: lastMs > 0 ? new Date(lastMs).toISOString() : null,
  };
}

export function computeGameProgress(sqlite: SqlDb, profileId: string, slug: string): GameProgressSummary {
  try {
    const row = sqlite
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN correct = 1 THEN 1 ELSE 0 END) AS ok,
                MAX(at) AS lastAt
           FROM attempt_log
          WHERE profile_id = ? AND game_slug = ?`
      )
      .get(profileId, slug) as AttemptSummaryRow | undefined;

    const saveRow = sqlite
      .prepare(
        `SELECT updated_at AS updatedAt, json FROM game_save WHERE profile_id = ? AND game_slug = ? ORDER BY updated_at DESC LIMIT 1`
      )
      .get(profileId, slug) as SaveSummaryRow | undefined;

    return summarizeGameProgress(row, saveRow);
  } catch {
    return { ...EMPTY_GAME_PROGRESS };
  }
}

export function computeAllGameProgress(
  sqlite: SqlDb,
  profileId: string,
  appSlugs: readonly string[]
): Record<string, GameProgressSummary> {
  const out: Record<string, GameProgressSummary> = {};
  if (appSlugs.length === 0) return out;

  try {
    const attemptRows = sqlite
      .prepare(
        `SELECT game_slug AS slug,
                COUNT(*) AS total,
                SUM(CASE WHEN correct = 1 THEN 1 ELSE 0 END) AS ok,
                MAX(at) AS lastAt
           FROM attempt_log
          WHERE profile_id = ?
          GROUP BY game_slug`
      )
      .all(profileId) as Array<AttemptSummaryRow & { slug: string }>;

    const attemptsBySlug = new Map<string, AttemptSummaryRow>();
    for (const r of attemptRows) {
      attemptsBySlug.set(r.slug, r);
    }

    const saveRows = sqlite
      .prepare(
        `SELECT game_slug AS slug, updated_at AS updatedAt, json
           FROM game_save
          WHERE profile_id = ?
          ORDER BY updated_at DESC`
      )
      .all(profileId) as Array<SaveSummaryRow & { slug: string }>;

    const latestSaveBySlug = new Map<string, SaveSummaryRow>();
    for (const s of saveRows) {
      if (!latestSaveBySlug.has(s.slug)) {
        latestSaveBySlug.set(s.slug, s);
      }
    }

    for (const slug of appSlugs) {
      out[slug] = summarizeGameProgress(attemptsBySlug.get(slug), latestSaveBySlug.get(slug));
    }
    return out;
  } catch {
    for (const slug of appSlugs) {
      out[slug] = { ...EMPTY_GAME_PROGRESS };
    }
    return out;
  }
}

export async function sanitizeAndSaveSlotThumbnail(
  dir: string,
  slotId: string,
  thumbnailBase64: string
): Promise<string | null> {
  const cleanB64 = thumbnailBase64.includes(',')
    ? thumbnailBase64.slice(thumbnailBase64.indexOf(',') + 1)
    : thumbnailBase64;
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0 || buf.length > 4 * 1024 * 1024) return null;

  const fileName = `${slotId}.webp`;
  const outPath = path.join(dir, fileName);
  try {
    await sharp(buf).resize(320, 200, { fit: 'cover' }).webp({ quality: 78 }).toFile(outPath);
    return fileName;
  } catch {
    if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
      await fs.writeFile(outPath, buf);
      return fileName;
    }
    return null;
  }
}

export class GameSaveSlotStore {
  private readonly profilesRoot: string;

  constructor(profilesRoot?: string, fallbackDeskRoot?: string) {
    if (profilesRoot) {
      this.profilesRoot = path.resolve(profilesRoot);
    } else if (process.env.XPLOREOS_PROFILES_ROOT) {
      this.profilesRoot = path.resolve(process.env.XPLOREOS_PROFILES_ROOT);
    } else {
      const base = fallbackDeskRoot ? path.resolve(fallbackDeskRoot, '..') : process.cwd();
      this.profilesRoot = path.resolve(base, 'dev-xploreos-profiles');
    }
  }

  private assertSafeSegment(value: string, re: RegExp, label: string): string {
    if (!re.test(value) || value.includes('..') || value.includes('/') || value.includes('\\')) {
      throw new Error(`Invalid ${label}`);
    }
    return value;
  }

  getSlotsDir(profileId: string, slug: string): string {
    const pid = this.assertSafeSegment(profileId, PROFILE_ID_RE, 'profileId');
    const cleanSlug = this.assertSafeSegment(slug, SLUG_RE, 'slug');
    const resolved = path.resolve(this.profilesRoot, pid, 'saves', 'webapps', cleanSlug, 'slots');
    if (!resolved.startsWith(this.profilesRoot + path.sep)) {
      throw new Error('Save slot path escapes profiles root');
    }
    return resolved;
  }

  private async readIndex(profileId: string, slug: string): Promise<StoredSlotRecord[]> {
    const dir = this.getSlotsDir(profileId, slug);
    const indexPath = path.join(dir, 'slots.json');
    if (!existsSync(indexPath)) return [];
    try {
      const raw = await fs.readFile(indexPath, 'utf-8');
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is StoredSlotRecord =>
          Boolean(item) && typeof item === 'object' && typeof (item as StoredSlotRecord).slotId === 'string'
      );
    } catch {
      return [];
    }
  }

  private async writeIndex(profileId: string, slug: string, records: StoredSlotRecord[]): Promise<void> {
    const dir = this.getSlotsDir(profileId, slug);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'slots.json'), JSON.stringify(records, null, 2), 'utf-8');
  }

  async listSlots(profileId: string, slug: string): Promise<GameSaveSlot[]> {
    const cleanSlug = this.assertSafeSegment(slug, SLUG_RE, 'slug');
    const records = await this.readIndex(profileId, cleanSlug);
    return records
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((r) => ({
        slotId: r.slotId,
        label: r.label,
        updatedAt: r.updatedAt,
        playMinutes: r.playMinutes ?? 0,
        summary: r.summary ?? '',
        tier: r.tier,
        thumbnailUrl: r.thumbFile
          ? `/api/kid/games/${encodeURIComponent(cleanSlug)}/slots/${encodeURIComponent(r.slotId)}/thumb?v=${encodeURIComponent(r.updatedAt)}`
          : null,
      }));
  }

  async upsertSlot(
    profileId: string,
    slug: string,
    input: {
      slotId?: string;
      label?: string;
      summary?: string;
      playMinutes?: number;
      tier?: 'core' | 'medium' | 'hard';
      thumbnailBase64?: string;
    }
  ): Promise<GameSaveSlot> {
    const cleanSlug = this.assertSafeSegment(slug, SLUG_RE, 'slug');
    const records = await this.readIndex(profileId, cleanSlug);
    const slotId = input.slotId
      ? this.assertSafeSegment(input.slotId, SLOT_ID_RE, 'slotId')
      : `slot-${records.length + 1}`;
    const label = (input.label?.trim() || `Slot ${records.length + 1}`).slice(0, 48);
    const now = new Date().toISOString();
    const dir = this.getSlotsDir(profileId, cleanSlug);
    await fs.mkdir(dir, { recursive: true });

    const existing = records.find((r) => r.slotId === slotId);
    let thumbFile = existing?.thumbFile ?? null;

    if (typeof input.thumbnailBase64 === 'string' && input.thumbnailBase64.trim()) {
      const saved = await sanitizeAndSaveSlotThumbnail(dir, slotId, input.thumbnailBase64);
      if (saved) thumbFile = saved;
    }

    const nextRecord: StoredSlotRecord = {
      slotId,
      label,
      updatedAt: now,
      playMinutes: Math.max(0, Math.round(Number(input.playMinutes ?? existing?.playMinutes ?? 0))),
      summary: (input.summary ?? existing?.summary ?? '').slice(0, 160),
      tier: input.tier ?? existing?.tier,
      thumbFile,
    };

    const nextList = records.filter((r) => r.slotId !== slotId);
    nextList.unshift(nextRecord);
    await this.writeIndex(profileId, cleanSlug, nextList.slice(0, 12));

    return {
      slotId: nextRecord.slotId,
      label: nextRecord.label,
      updatedAt: nextRecord.updatedAt,
      playMinutes: nextRecord.playMinutes,
      summary: nextRecord.summary,
      tier: nextRecord.tier,
      thumbnailUrl: nextRecord.thumbFile
        ? `/api/kid/games/${encodeURIComponent(cleanSlug)}/slots/${encodeURIComponent(slotId)}/thumb?v=${encodeURIComponent(now)}`
        : null,
    };
  }

  async deleteSlot(profileId: string, slug: string, slotId: string): Promise<boolean> {
    const cleanSlug = this.assertSafeSegment(slug, SLUG_RE, 'slug');
    const cleanSlotId = this.assertSafeSegment(slotId, SLOT_ID_RE, 'slotId');
    const records = await this.readIndex(profileId, cleanSlug);
    const target = records.find((r) => r.slotId === cleanSlotId);
    if (!target) return false;
    const nextList = records.filter((r) => r.slotId !== cleanSlotId);
    await this.writeIndex(profileId, cleanSlug, nextList);
    if (target.thumbFile) {
      const thumbPath = path.join(this.getSlotsDir(profileId, cleanSlug), target.thumbFile);
      await fs.unlink(thumbPath).catch(() => {});
    }
    return true;
  }

  async resolveThumbnailPath(profileId: string, slug: string, slotId: string): Promise<string | null> {
    const cleanSlug = this.assertSafeSegment(slug, SLUG_RE, 'slug');
    const cleanSlotId = this.assertSafeSegment(slotId, SLOT_ID_RE, 'slotId');
    const dir = this.getSlotsDir(profileId, cleanSlug);
    const candidate = path.resolve(dir, `${cleanSlotId}.webp`);
    if (!candidate.startsWith(dir + path.sep)) return null;
    if (!existsSync(candidate)) return null;
    return candidate;
  }
}
