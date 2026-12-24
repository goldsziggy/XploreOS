import type Database from 'better-sqlite3';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import {
  SystemPoliciesSchema,
  type AppManifest,
  type CoinLedgerEntry,
  type PiggyBankStatus,
  type SystemPolicies,
} from '@xploreos/shared';
import * as schema from '../db/schema.js';
import type { XploreOsStateBridge } from '../mcp/server.js';
import type { ActivityTrackerService } from '../services/activity-tracker.js';
import type { HandyDictationService } from '../services/dictation.js';
import type { EarnedPlayEngine } from '../services/economy.js';
import { attachPackageSpec, synthesizeGamePackage } from '../services/game-packaging.js';
import { isChildId, updateChild } from '../services/profiles.js';
import { regenerateChromiumPolicy } from '../services/sideloader.js';
import { DEFAULT_SYSTEM_POLICIES } from '../starter-seed.js';
import type { AgentDb } from './db-init.js';
import { parseAppRow, startOfTodayDate } from './mail-helpers.js';

export interface AppsBridgeDeps {
  sqlite: Database.Database;
  db: AgentDb;
  initialCoinBalance: number;
  economy: EarnedPlayEngine;
  getSessionChildId: () => string;
  getEconomyChildId: () => string;
  getActivityTracker: () => ActivityTrackerService | null;
  getDictationService: () => HandyDictationService | null;
  broadcastScreenTime: (profileId?: string) => void;
}

export function createAppsAndEconomyBridgePart(
  deps: AppsBridgeDeps
): Pick<
  XploreOsStateBridge,
  | 'getPiggyBankBalance'
  | 'getPiggyBankStatus'
  | 'getRecentLedger'
  | 'addLedgerEntry'
  | 'listApps'
  | 'upsertWebApp'
  | 'registerRetroGame'
  | 'setAppVisibility'
  | 'configureAppEconomy'
  | 'getPolicies'
  | 'updatePolicies'
  | 'setChildDailyLimit'
> {
  const {
    sqlite,
    db,
    initialCoinBalance,
    economy,
    getSessionChildId,
    getEconomyChildId,
    getActivityTracker,
    getDictationService,
    broadcastScreenTime,
  } = deps;

  return {
    getPiggyBankBalance() {
      const row = db
        .select({
          total: sql<number>`${initialCoinBalance} + COALESCE(SUM(${schema.coinLedger.delta}), 0)`,
        })
        .from(schema.coinLedger)
        .where(eq(schema.coinLedger.profileId, getEconomyChildId()))
        .get();
      return Number(row?.total ?? initialCoinBalance);
    },

    getPiggyBankStatus(): PiggyBankStatus {
      const balance = this.getPiggyBankBalance();
      const today = startOfTodayDate();
      const earnedRow = db
        .select({
          earned: sql<number>`COALESCE(SUM(CASE WHEN ${schema.coinLedger.delta} > 0 THEN ${schema.coinLedger.delta} ELSE 0 END), 0)`,
        })
        .from(schema.coinLedger)
        .where(and(eq(schema.coinLedger.profileId, getEconomyChildId()), gte(schema.coinLedger.createdAt, today)))
        .get();
      const dailyEarned = Number(earnedRow?.earned ?? 0);
      const level = Math.max(1, Math.floor(Math.max(0, balance) / 50) + 1);
      const xpProgress = Math.min(100, Math.max(0, (Math.max(0, balance) % 50) * 2));

      return {
        balance,
        dailyEarned,
        level,
        xpProgress,
        frozenSession: economy.getFrozenSession(),
        unlockedSlugs: economy.getUnlockedSlugs(),
      };
    },

    getRecentLedger(limit = 30): CoinLedgerEntry[] {
      const rows = db
        .select()
        .from(schema.coinLedger)
        .where(eq(schema.coinLedger.profileId, getEconomyChildId()))
        .orderBy(desc(schema.coinLedger.id))
        .limit(limit)
        .all();
      return rows.map((r) => ({
        id: r.id,
        delta: r.delta,
        reasonType: r.reasonType,
        appSlug: r.appSlug ?? null,
        note: r.note ?? null,
        createdAt: r.createdAt.toISOString(),
      }));
    },

    addLedgerEntry(delta, reasonType, note, appSlug = null) {
      const childId = getEconomyChildId();
      db.insert(schema.coinLedger)
        .values({
          delta,
          reasonType,
          appSlug,
          note,
          createdAt: new Date(),
          profileId: childId,
        })
        .run();
      try {
        getActivityTracker()?.recordEvent({
          childId,
          category: 'coins',
          action: delta >= 0 ? 'coins_earned' : 'coins_spent',
          title: note?.trim() || (delta >= 0 ? 'Earned Magic Coins' : 'Spent Magic Coins'),
          detail: `${delta >= 0 ? '+' : ''}${delta} coins (${reasonType})`,
          appSlug: appSlug ?? null,
          metadata: { delta, reasonType },
        });
      } catch {
        // Non-fatal
      }
      return this.getPiggyBankBalance();
    },

    listApps(): AppManifest[] {
      return db.select().from(schema.apps).all().map((row) => attachPackageSpec(parseAppRow(row)));
    },

    async upsertWebApp(input) {
      const mode =
        input.mode ??
        (input.entryUrl.startsWith('http://127.0.0.1') ||
        input.entryUrl.startsWith('/apps/') ||
        input.entryUrl.startsWith('/games/')
          ? 'local-bundle'
          : 'remote-allowlist');
      const baseManifest: AppManifest = {
        slug: input.slug,
        title: input.title,
        subtitle: input.subtitle ?? (mode === 'remote-allowlist' ? 'Allowlisted Web App' : 'Sideloaded HTML5 App'),
        runner: 'webapp',
        economyTier: input.economyTier,
        iconUrl: input.iconUrl ?? '/assets/icon-launchpad.jpg',
        visible: true,
        earnCoinsPer15Min: input.earnCoinsPer15Min ?? (input.economyTier === 'learn' ? 15 : 0),
        dailyEarnCap: input.dailyEarnCap ?? (input.economyTier === 'learn' ? 60 : 0),
        maxMilestoneCoinsPerHour: input.economyTier === 'learn' ? 45 : 0,
        unlockCostCoins: input.unlockCostCoins ?? (input.economyTier === 'play' ? 20 : 0),
        sessionBlockMinutes: input.sessionBlockMinutes ?? 15,
        webapp: {
          mode,
          entryUrl: input.entryUrl,
          allowedDomains: input.allowedDomains ?? [],
        },
      };
      const manifest: AppManifest = {
        ...baseManifest,
        packageSpec: synthesizeGamePackage(baseManifest, {
          ...(input.packageSpec ?? {}),
          ...(input.platform ? { platform: input.platform } : {}),
        }),
      };

      db.insert(schema.apps)
        .values({
          slug: manifest.slug,
          title: manifest.title,
          runner: manifest.runner,
          economyTier: manifest.economyTier,
          visible: manifest.visible,
          earnCoinsPer15Min: manifest.earnCoinsPer15Min,
          dailyEarnCap: manifest.dailyEarnCap,
          unlockCostCoins: manifest.unlockCostCoins,
          sessionBlockMinutes: manifest.sessionBlockMinutes,
          manifestJson: JSON.stringify(manifest),
        })
        .onConflictDoUpdate({
          target: schema.apps.slug,
          set: {
            title: manifest.title,
            runner: manifest.runner,
            economyTier: manifest.economyTier,
            visible: manifest.visible,
            earnCoinsPer15Min: manifest.earnCoinsPer15Min,
            dailyEarnCap: manifest.dailyEarnCap,
            unlockCostCoins: manifest.unlockCostCoins,
            sessionBlockMinutes: manifest.sessionBlockMinutes,
            manifestJson: JSON.stringify(manifest),
          },
        })
        .run();

      let policyPath: string | undefined;
      if (mode === 'remote-allowlist') {
        const policyRes = await regenerateChromiumPolicy(this.listApps());
        policyPath = policyRes.policyPath;
      }

      return { app: manifest, policyPath };
    },

    registerRetroGame(input) {
      const baseManifest: AppManifest = {
        slug: input.slug,
        title: input.title,
        subtitle: input.subtitle ?? `Classic ${input.engine} Edition`,
        runner: 'retro',
        economyTier: input.economyTier,
        iconUrl: input.iconUrl ?? '/assets/icon-launchpad.jpg',
        visible: true,
        earnCoinsPer15Min: input.earnCoinsPer15Min ?? (input.economyTier === 'learn' ? 15 : 0),
        dailyEarnCap: input.economyTier === 'learn' ? 60 : 0,
        maxMilestoneCoinsPerHour: input.economyTier === 'learn' ? 45 : 0,
        unlockCostCoins: input.unlockCostCoins ?? (input.economyTier === 'play' ? 20 : 0),
        sessionBlockMinutes: input.sessionBlockMinutes ?? 15,
        retro: {
          engine: input.engine,
          mediaPath: input.mediaPath,
          ...(input.launchExe ? { launchExe: input.launchExe } : {}),
        },
      };
      const manifest: AppManifest = {
        ...baseManifest,
        packageSpec: synthesizeGamePackage(baseManifest, {
          ...(input.packageSpec ?? {}),
          ...(input.platform ? { platform: input.platform } : {}),
        }),
      };

      db.insert(schema.apps)
        .values({
          slug: manifest.slug,
          title: manifest.title,
          runner: manifest.runner,
          economyTier: manifest.economyTier,
          visible: manifest.visible,
          earnCoinsPer15Min: manifest.earnCoinsPer15Min,
          dailyEarnCap: manifest.dailyEarnCap,
          unlockCostCoins: manifest.unlockCostCoins,
          sessionBlockMinutes: manifest.sessionBlockMinutes,
          manifestJson: JSON.stringify(manifest),
        })
        .onConflictDoUpdate({
          target: schema.apps.slug,
          set: {
            title: manifest.title,
            runner: manifest.runner,
            economyTier: manifest.economyTier,
            visible: manifest.visible,
            earnCoinsPer15Min: manifest.earnCoinsPer15Min,
            dailyEarnCap: manifest.dailyEarnCap,
            unlockCostCoins: manifest.unlockCostCoins,
            sessionBlockMinutes: manifest.sessionBlockMinutes,
            manifestJson: JSON.stringify(manifest),
          },
        })
        .run();

      return manifest;
    },

    async setAppVisibility(slug, visible) {
      const existing = db.select().from(schema.apps).where(eq(schema.apps.slug, slug)).get();
      if (!existing) return null;
      const updatedManifest = { ...parseAppRow(existing), visible };
      db.update(schema.apps)
        .set({ visible, manifestJson: JSON.stringify(updatedManifest) })
        .where(eq(schema.apps.slug, slug))
        .run();
      if (updatedManifest.runner === 'webapp' && updatedManifest.webapp?.mode === 'remote-allowlist') {
        await regenerateChromiumPolicy(this.listApps());
      }
      return updatedManifest;
    },

    async configureAppEconomy(input) {
      const existing = db.select().from(schema.apps).where(eq(schema.apps.slug, input.slug)).get();
      if (!existing) return null;
      const current = parseAppRow(existing);
      const updated: AppManifest = {
        ...current,
        economyTier: input.economyTier ?? current.economyTier,
        earnCoinsPer15Min: input.earnCoinsPer15Min ?? current.earnCoinsPer15Min,
        dailyEarnCap: input.dailyEarnCap ?? current.dailyEarnCap,
        unlockCostCoins: input.unlockCostCoins ?? current.unlockCostCoins,
        sessionBlockMinutes: input.sessionBlockMinutes ?? current.sessionBlockMinutes,
      };

      db.update(schema.apps)
        .set({
          economyTier: updated.economyTier,
          earnCoinsPer15Min: updated.earnCoinsPer15Min,
          dailyEarnCap: updated.dailyEarnCap,
          unlockCostCoins: updated.unlockCostCoins,
          sessionBlockMinutes: updated.sessionBlockMinutes,
          manifestJson: JSON.stringify(updated),
        })
        .where(eq(schema.apps.slug, input.slug))
        .run();

      return updated;
    },

    getPolicies(): SystemPolicies {
      const row = db.select().from(schema.systemPolicies).where(eq(schema.systemPolicies.id, 1)).get();
      if (!row) return { ...DEFAULT_SYSTEM_POLICIES };
      return SystemPoliciesSchema.parse({
        bedtimeStart: row.bedtimeStart,
        bedtimeEnd: row.bedtimeEnd,
        maxVolumePercent: row.maxVolumePercent,
        dailyScreenLimitMinutes: row.dailyScreenLimitMinutes,
        freeExploreMode: Boolean(row.freeExploreMode),
        bedtimeOverrideUntilMs: Number(row.bedtimeOverrideUntilMs ?? 0),
        dictationHotkey: row.dictationHotkey ?? 'right_cmd',
        dictationMode: row.dictationMode ?? 'both',
        macKeyboardMode: row.macKeyboardMode !== undefined ? Boolean(row.macKeyboardMode) : true,
      });
    },

    updatePolicies(patch): SystemPolicies {
      const merged = SystemPoliciesSchema.parse({ ...this.getPolicies(), ...patch });
      db.insert(schema.systemPolicies)
        .values({ id: 1, ...merged, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: schema.systemPolicies.id,
          set: { ...merged, updatedAt: new Date() },
        })
        .run();
      economy.setFreeExploreMode(merged.freeExploreMode);
      getDictationService()?.setConfig({
        hotkey: merged.dictationHotkey,
        mode: merged.dictationMode,
      });
      return merged;
    },

    setChildDailyLimit(profileId, minutes) {
      const id = profileId && isChildId(sqlite, profileId) ? profileId : getSessionChildId();
      const updated = updateChild(sqlite, id, { dailyLimitMinutes: minutes });
      if (!updated.ok) return { ok: false as const, error: updated.error };
      if (id === getSessionChildId()) broadcastScreenTime(id);
      return {
        ok: true as const,
        childName: updated.child.displayName,
        minutes: updated.child.dailyLimitMinutes,
      };
    },
  };
}
