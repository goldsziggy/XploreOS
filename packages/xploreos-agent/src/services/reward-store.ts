import crypto from 'node:crypto';
import {
  REWARD_STORE_CATEGORIES,
  REWARD_STORE_QUICK_PRESETS,
  type RewardRedemption,
  type RewardRedemptionStatus,
  type RewardStoreCategory,
  type RewardStoreItem,
  type RewardStoreSnapshot,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';

interface RewardStoreItemRow {
  id: string;
  title: string;
  description: string;
  price_coins: number;
  category: string;
  icon: string;
  active: number;
  repeatable: number;
  sort_order: number;
  created_at: number;
  updated_at: number;
}

interface RewardRedemptionRow {
  id: string;
  profile_id: string;
  child_name?: string | null;
  item_id: string | null;
  item_title: string;
  item_icon: string;
  item_category: string;
  price_coins: number;
  status: string;
  note: string;
  created_at: number;
  resolved_at: number | null;
}

function isStoreCategory(val: unknown): val is RewardStoreCategory {
  return typeof val === 'string' && (REWARD_STORE_CATEGORIES as readonly string[]).includes(val);
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function cleanIcon(raw: unknown): string {
  if (typeof raw !== 'string') return '🎁';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 16) return '🎁';
  return trimmed;
}

function toIso(tsSeconds: number | null | undefined): string {
  if (!tsSeconds || !Number.isFinite(tsSeconds)) return new Date().toISOString();
  const ms = tsSeconds > 1_000_000_000_000 ? tsSeconds : tsSeconds * 1000;
  return new Date(ms).toISOString();
}

function rowToItem(row: RewardStoreItemRow): RewardStoreItem {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    priceCoins: Number(row.price_coins),
    category: isStoreCategory(row.category) ? row.category : 'toy',
    icon: row.icon || '🎁',
    active: row.active !== 0,
    repeatable: row.repeatable !== 0,
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function rowToRedemption(row: RewardRedemptionRow): RewardRedemption {
  const status: RewardRedemptionStatus =
    row.status === 'fulfilled' || row.status === 'refunded' ? row.status : 'pending';
  return {
    id: row.id,
    profileId: row.profile_id,
    childName: row.child_name?.trim() || 'Explorer',
    itemId: row.item_id ?? null,
    itemTitle: row.item_title,
    itemIcon: row.item_icon || '🎁',
    itemCategory: isStoreCategory(row.item_category) ? row.item_category : 'toy',
    priceCoins: Number(row.price_coins),
    status,
    note: row.note ?? '',
    createdAt: toIso(row.created_at),
    resolvedAt: row.resolved_at ? toIso(row.resolved_at) : null,
  };
}

export class RewardStoreService {
  constructor(private readonly sqlite: SqlDb) {}

  ensureSchema(): void {
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS reward_store_items (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        price_coins INTEGER NOT NULL,
        category TEXT NOT NULL DEFAULT 'toy',
        icon TEXT NOT NULL DEFAULT '🎁',
        active INTEGER NOT NULL DEFAULT 1,
        repeatable INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS reward_redemptions (
        id TEXT PRIMARY KEY,
        profile_id TEXT NOT NULL,
        item_id TEXT,
        item_title TEXT NOT NULL,
        item_icon TEXT NOT NULL DEFAULT '🎁',
        item_category TEXT NOT NULL DEFAULT 'toy',
        price_coins INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        resolved_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_reward_redemptions_profile_created
        ON reward_redemptions (profile_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS schema_flags (name TEXT PRIMARY KEY);
    `);

    const seeded = this.sqlite
      .prepare('SELECT name FROM schema_flags WHERE name = ?')
      .get('reward_store_seeded_v1');
    if (!seeded) {
      const countRow = this.sqlite
        .prepare('SELECT COUNT(*) AS n FROM reward_store_items')
        .get() as { n: number };
      if (Number(countRow?.n ?? 0) === 0) {
        const now = Math.floor(Date.now() / 1000);
        const insert = this.sqlite.prepare(
          `INSERT INTO reward_store_items
            (id, title, description, price_coins, category, icon, active, repeatable, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)`
        );
        REWARD_STORE_QUICK_PRESETS.forEach((preset, idx) => {
          insert.run(
            `store-starter-${idx + 1}`,
            preset.title,
            preset.description,
            preset.priceCoins,
            preset.category,
            preset.icon,
            idx,
            now,
            now
          );
        });
      }
      this.sqlite
        .prepare('INSERT OR IGNORE INTO schema_flags (name) VALUES (?)')
        .run('reward_store_seeded_v1');
    }
  }

  listItems(includeInactive = true): RewardStoreItem[] {
    const sql = includeInactive
      ? 'SELECT * FROM reward_store_items ORDER BY sort_order ASC, created_at ASC'
      : 'SELECT * FROM reward_store_items WHERE active = 1 ORDER BY sort_order ASC, created_at ASC';
    const rows = this.sqlite.prepare(sql).all() as RewardStoreItemRow[];
    return rows.map(rowToItem);
  }

  getItem(id: string): RewardStoreItem | null {
    const row = this.sqlite
      .prepare('SELECT * FROM reward_store_items WHERE id = ?')
      .get(id) as RewardStoreItemRow | undefined;
    return row ? rowToItem(row) : null;
  }

  createItem(input: {
    title?: unknown;
    description?: unknown;
    priceCoins?: unknown;
    category?: unknown;
    icon?: unknown;
    active?: unknown;
    repeatable?: unknown;
  }): { ok: true; item: RewardStoreItem } | { ok: false; error: string } {
    const title = cleanText(input.title, 80);
    if (!title) return { ok: false, error: 'Reward name is required (1–80 characters).' };
    const priceCoins = Number(input.priceCoins);
    if (!Number.isInteger(priceCoins) || priceCoins < 1 || priceCoins > 100000) {
      return { ok: false, error: 'Price must be a whole number between 1 and 100,000 coins.' };
    }
    const description = cleanText(input.description, 240);
    const category: RewardStoreCategory = isStoreCategory(input.category) ? input.category : 'toy';
    const icon = cleanIcon(input.icon);
    const active = input.active === undefined ? 1 : input.active ? 1 : 0;
    const repeatable = input.repeatable === undefined ? 1 : input.repeatable ? 1 : 0;
    const now = Math.floor(Date.now() / 1000);
    const sortRow = this.sqlite
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS n FROM reward_store_items')
      .get() as { n: number };
    const id = `store-${crypto.randomBytes(4).toString('hex')}`;

    this.sqlite
      .prepare(
        `INSERT INTO reward_store_items
          (id, title, description, price_coins, category, icon, active, repeatable, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, title, description, priceCoins, category, icon, active, repeatable, Number(sortRow?.n ?? -1) + 1, now, now);

    const item = this.getItem(id);
    if (!item) return { ok: false, error: 'Could not create reward item.' };
    return { ok: true, item };
  }

  updateItem(
    id: string,
    patch: {
      title?: unknown;
      description?: unknown;
      priceCoins?: unknown;
      category?: unknown;
      icon?: unknown;
      active?: unknown;
      repeatable?: unknown;
    }
  ): { ok: true; item: RewardStoreItem } | { ok: false; error: string; statusCode?: number } {
    const existing = this.getItem(id);
    if (!existing) return { ok: false, error: 'Reward item not found.', statusCode: 404 };

    const title = patch.title === undefined ? existing.title : cleanText(patch.title, 80);
    if (!title) return { ok: false, error: 'Reward name is required (1–80 characters).', statusCode: 400 };

    const priceCoins =
      patch.priceCoins === undefined ? existing.priceCoins : Number(patch.priceCoins);
    if (!Number.isInteger(priceCoins) || priceCoins < 1 || priceCoins > 100000) {
      return {
        ok: false,
        error: 'Price must be a whole number between 1 and 100,000 coins.',
        statusCode: 400,
      };
    }

    const description =
      patch.description === undefined ? existing.description : cleanText(patch.description, 240);
    const category: RewardStoreCategory =
      patch.category === undefined
        ? existing.category
        : isStoreCategory(patch.category)
          ? patch.category
          : existing.category;
    const icon = patch.icon === undefined ? existing.icon : cleanIcon(patch.icon);
    const active = patch.active === undefined ? (existing.active ? 1 : 0) : patch.active ? 1 : 0;
    const repeatable =
      patch.repeatable === undefined ? (existing.repeatable ? 1 : 0) : patch.repeatable ? 1 : 0;
    const now = Math.floor(Date.now() / 1000);

    this.sqlite
      .prepare(
        `UPDATE reward_store_items
         SET title = ?, description = ?, price_coins = ?, category = ?, icon = ?, active = ?, repeatable = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(title, description, priceCoins, category, icon, active, repeatable, now, id);

    const item = this.getItem(id);
    if (!item) return { ok: false, error: 'Reward item not found.', statusCode: 404 };
    return { ok: true, item };
  }

  deleteItem(id: string): { ok: true; deletedId: string } | { ok: false; error: string; statusCode?: number } {
    const existing = this.getItem(id);
    if (!existing) return { ok: false, error: 'Reward item not found.', statusCode: 404 };
    this.sqlite.prepare('DELETE FROM reward_store_items WHERE id = ?').run(id);
    return { ok: true, deletedId: id };
  }

  listRedemptions(opts?: { profileId?: string; limit?: number }): RewardRedemption[] {
    const limit = Math.max(1, Math.min(200, opts?.limit ?? 60));
    const hasProfilesTable = Boolean(
      this.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'profiles'")
        .get()
    );
    const selectClause = hasProfilesTable
      ? `SELECT r.*, p.display_name AS child_name
         FROM reward_redemptions r
         LEFT JOIN profiles p ON p.id = r.profile_id`
      : `SELECT r.*, NULL AS child_name FROM reward_redemptions r`;

    const rows = opts?.profileId
      ? (this.sqlite
          .prepare(`${selectClause} WHERE r.profile_id = ? ORDER BY r.created_at DESC, r.rowid DESC LIMIT ?`)
          .all(opts.profileId, limit) as RewardRedemptionRow[])
      : (this.sqlite
          .prepare(`${selectClause} ORDER BY r.created_at DESC, r.rowid DESC LIMIT ?`)
          .all(limit) as RewardRedemptionRow[]);

    return rows.map(rowToRedemption);
  }

  getRedemption(id: string): RewardRedemption | null {
    const hasProfilesTable = Boolean(
      this.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'profiles'")
        .get()
    );
    const row = (hasProfilesTable
      ? this.sqlite
          .prepare(
            `SELECT r.*, p.display_name AS child_name
             FROM reward_redemptions r
             LEFT JOIN profiles p ON p.id = r.profile_id
             WHERE r.id = ?`
          )
          .get(id)
      : this.sqlite
          .prepare('SELECT r.*, NULL AS child_name FROM reward_redemptions r WHERE r.id = ?')
          .get(id)) as RewardRedemptionRow | undefined;
    return row ? rowToRedemption(row) : null;
  }

  getSnapshot(opts?: { profileId?: string; includeInactive?: boolean }): RewardStoreSnapshot {
    const items = this.listItems(opts?.includeInactive ?? true);
    const redemptions = this.listRedemptions({ profileId: opts?.profileId });
    const pendingCount = redemptions.filter((r) => r.status === 'pending').length;
    return { items, redemptions, pendingCount };
  }

  redeemItem(params: {
    profileId: string;
    itemId: string;
    currentBalance: number;
    note?: string;
    deductCoins: (delta: number, reasonType: string, note: string) => number;
  }):
    | { ok: true; redemption: RewardRedemption; balance: number }
    | { ok: false; error: string; statusCode?: number; neededCoins?: number } {
    const item = this.getItem(params.itemId);
    if (!item || !item.active) {
      return { ok: false, error: 'That store item is not available right now.', statusCode: 404 };
    }
    if (params.currentBalance < item.priceCoins) {
      const needed = item.priceCoins - params.currentBalance;
      return {
        ok: false,
        error: `You need ${needed} more coins to buy "${item.title}"!`,
        statusCode: 400,
        neededCoins: needed,
      };
    }

    const now = Math.floor(Date.now() / 1000);
    const id = `redemp-${crypto.randomBytes(4).toString('hex')}`;
    const note = cleanText(params.note, 160);

    const balance = params.deductCoins(-item.priceCoins, 'STORE_PURCHASE', `Store: ${item.title}`);

    this.sqlite
      .prepare(
        `INSERT INTO reward_redemptions
          (id, profile_id, item_id, item_title, item_icon, item_category, price_coins, status, note, created_at, resolved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, NULL)`
      )
      .run(id, params.profileId, item.id, item.title, item.icon, item.category, item.priceCoins, note, now);

    if (!item.repeatable) {
      this.sqlite
        .prepare('UPDATE reward_store_items SET active = 0, updated_at = ? WHERE id = ?')
        .run(now, item.id);
    }

    const redemption = this.getRedemption(id);
    if (!redemption) {
      return { ok: false, error: 'Could not save purchase receipt.', statusCode: 500 };
    }
    return { ok: true, redemption, balance };
  }

  resolveRedemption(params: {
    id: string;
    action: 'fulfill' | 'refund';
    creditCoins?: (profileId: string, delta: number, reasonType: string, note: string) => number;
  }):
    | { ok: true; redemption: RewardRedemption; balance?: number }
    | { ok: false; error: string; statusCode?: number } {
    const existing = this.getRedemption(params.id);
    if (!existing) {
      return { ok: false, error: 'Purchase ticket not found.', statusCode: 404 };
    }
    if (existing.status !== 'pending') {
      return {
        ok: false,
        error: `Ticket is already marked as ${existing.status}.`,
        statusCode: 400,
      };
    }

    const now = Math.floor(Date.now() / 1000);
    const nextStatus: RewardRedemptionStatus = params.action === 'refund' ? 'refunded' : 'fulfilled';
    this.sqlite
      .prepare('UPDATE reward_redemptions SET status = ?, resolved_at = ? WHERE id = ?')
      .run(nextStatus, now, existing.id);

    let balance: number | undefined;
    if (params.action === 'refund' && params.creditCoins && existing.priceCoins > 0) {
      balance = params.creditCoins(
        existing.profileId,
        existing.priceCoins,
        'STORE_REFUND',
        `Refund: ${existing.itemTitle}`
      );
    }

    const updated = this.getRedemption(existing.id);
    if (!updated) return { ok: false, error: 'Purchase ticket not found.', statusCode: 404 };
    return { ok: true, redemption: updated, balance };
  }
}
