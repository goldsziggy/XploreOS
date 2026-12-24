import type { FastifyInstance } from 'fastify';
import { and, eq, gte, sql } from 'drizzle-orm';
import type { ActivePlaySession } from '@xploreos/shared';
import * as schema from '../db/schema.js';
import { appAllowed } from '../services/profiles.js';
import type { AgentRouteContext } from './context.js';

const MILESTONE_DEDUP_WINDOW_MS = 2000;

export function registerKidEconomyRoutes(kidServer: FastifyInstance, ctx: AgentRouteContext): void {
  kidServer.get('/api/kid/store', async () => {
    const sessionChildId = ctx.getSessionChildId();
    const snapshot = ctx.rewardStore.getSnapshot({ profileId: sessionChildId, includeInactive: false });
    const balance = ctx.withEconomyChild(sessionChildId, () => ctx.bridge.getPiggyBankBalance());
    return { ok: true, ...snapshot, balance };
  });

  kidServer.post<{ Body?: { itemId?: string; note?: string } }>('/api/kid/store/redeem', async (req, reply) => {
    const sessionChildId = ctx.getSessionChildId();
    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';
    if (!itemId) return reply.code(400).send({ ok: false, error: 'Choose a store reward first.' });
    const currentBalance = ctx.withEconomyChild(sessionChildId, () => ctx.bridge.getPiggyBankBalance());
    const result = ctx.rewardStore.redeemItem({
      profileId: sessionChildId,
      itemId,
      currentBalance,
      note: req.body?.note,
      deductCoins: (delta, reasonType, note) =>
        ctx.withEconomyChild(sessionChildId, () => ctx.bridge.addLedgerEntry(delta, reasonType, note)),
    });
    if (!result.ok) return reply.code(result.statusCode ?? 400).send(result);
    ctx.bridge.broadcastShellEvent({
      type: 'COINS_UPDATED',
      balance: result.balance,
      delta: -result.redemption.priceCoins,
      note: `Bought: ${result.redemption.itemTitle}`,
      profileId: sessionChildId,
    });
    ctx.bridge.broadcastShellEvent({
      type: 'STORE_UPDATED',
      profileId: sessionChildId,
      action: 'redeemed',
    });
    return { ok: true, redemption: result.redemption, balance: result.balance };
  });

  kidServer.post<{ Body: { slug: string; coins?: number; label?: string } }>(
    '/api/kid/milestone',
    async (req, reply) => {
      const sessionChildId = ctx.getSessionChildId();
      const slug = String(req.body?.slug ?? '').trim();
      if (!slug) return reply.code(400).send({ ok: false, error: 'Missing app slug' });
      if (!appAllowed(ctx.sqlite, sessionChildId, slug)) {
        return reply.code(403).send({ ok: false, error: 'This app is turned off for this explorer' });
      }
      ctx.economy.recordHidActivity();

      const label = req.body?.label?.trim() || 'Milestone Completed';
      const nowMs = Date.now();
      const dedupKey = `${slug}::${label.toLowerCase()}`;
      const lastMs = ctx.recentMilestones.get(dedupKey);
      if (lastMs !== undefined && nowMs - lastMs < MILESTONE_DEDUP_WINDOW_MS) {
        return {
          ok: true,
          balance: ctx.bridge.getPiggyBankBalance(),
          awarded: 0,
          deduplicated: true,
          rateLimited: false,
        };
      }
      ctx.recentMilestones.set(dedupKey, nowMs);
      for (const [k, ts] of ctx.recentMilestones.entries()) {
        if (nowMs - ts > 10_000) ctx.recentMilestones.delete(k);
      }

      const app = ctx.bridge.listApps().find((a) => a.slug === slug);
      const maxPerHour = app?.maxMilestoneCoinsPerHour ?? 45;
      const requested = Math.min(25, Math.max(1, Number(req.body?.coins ?? 15)));

      const oneHourAgo = new Date(nowMs - 60 * 60_000);
      const recentRow = ctx.db
        .select({ earned: sql<number>`COALESCE(SUM(${schema.coinLedger.delta}), 0)` })
        .from(schema.coinLedger)
        .where(
          and(
            eq(schema.coinLedger.reasonType, 'LEARN_MILESTONE'),
            eq(schema.coinLedger.profileId, ctx.getEconomyChildId()),
            eq(schema.coinLedger.appSlug, slug),
            gte(schema.coinLedger.createdAt, oneHourAgo)
          )
        )
        .get();

      const earnedInHour = Number(recentRow?.earned ?? 0);
      const remainingBudget = Math.max(0, maxPerHour - earnedInHour);
      const actualDelta = Math.min(requested, remainingBudget);

      let balance = ctx.bridge.getPiggyBankBalance();

      if (actualDelta > 0) {
        balance = ctx.bridge.addLedgerEntry(actualDelta, 'LEARN_MILESTONE', `${slug}: ${label}`, slug);
        ctx.db
          .insert(schema.activitySessions)
          .values({
            appSlug: slug,
            economyTier: app?.economyTier ?? 'learn',
            startedAt: new Date(),
            endedAt: new Date(),
            activeMinutes: 5,
            coinsDelta: actualDelta,
            status: 'completed',
            profileId: sessionChildId,
          })
          .run();
        ctx.bridge.broadcastShellEvent({
          type: 'COINS_UPDATED',
          balance,
          delta: actualDelta,
          note: label,
        });
      }

      return { ok: true, balance, awarded: actualDelta, rateLimited: actualDelta === 0 };
    }
  );

  kidServer.post<{ Body: { slug: string } }>('/api/kid/play/unlock', async (req, reply) => {
    const sessionChildId = ctx.getSessionChildId();
    const slug = String(req.body?.slug ?? '').trim();
    if (!slug) return reply.code(400).send({ ok: false, error: 'Missing slug' });
    const app = ctx.bridge.listApps().find((a) => a.slug === slug);
    if (!app) return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
    if (!appAllowed(ctx.sqlite, sessionChildId, slug)) {
      return reply.code(403).send({ ok: false, error: 'This app is turned off for this explorer' });
    }

    const policies = ctx.bridge.getPolicies();
    const unlocked = ctx.economy.getUnlockedSlugs();
    if (policies.freeExploreMode || unlocked.includes(slug)) {
      const pid = ctx.swayIpc.getTrackedPid(slug) ?? 0;
      const session =
        ctx.economy.getActivePlaySession() ??
        ctx.economy.startPlaySession(app.slug, app.title, 0, Math.max(60, app.sessionBlockMinutes || 15), pid);
      return {
        ok: true,
        alreadyUnlocked: true,
        freeExploreBypass: policies.freeExploreMode,
        balance: ctx.bridge.getPiggyBankBalance(),
        session,
        unlockedSlugs: policies.freeExploreMode
          ? ctx.bridge.listApps().filter((a) => a.economyTier === 'play').map((a) => a.slug)
          : unlocked,
      };
    }

    const cost = Math.max(0, app.unlockCostCoins || (app.economyTier === 'play' ? 20 : 0));
    const currentBalance = ctx.bridge.getPiggyBankBalance();
    if (currentBalance < cost) {
      return reply.code(400).send({
        ok: false,
        error: `Need ${cost - currentBalance} more Magic Coins to unlock ${app.title}`,
        needed: cost - currentBalance,
        balance: currentBalance,
      });
    }

    const balance =
      cost > 0 ? ctx.bridge.addLedgerEntry(-cost, 'PLAY_UNLOCK', `Unlocked ${app.title}`, slug) : currentBalance;

    const session = ctx.economy.startPlaySession(app.slug, app.title, cost, app.sessionBlockMinutes || 15, 0);

    ctx.db
      .insert(schema.activitySessions)
      .values({
        appSlug: app.slug,
        economyTier: app.economyTier,
        startedAt: new Date(),
        activeMinutes: app.sessionBlockMinutes || 15,
        profileId: sessionChildId,
        coinsDelta: -cost,
        status: 'active',
      })
      .run();

    if (cost > 0) {
      ctx.bridge.broadcastShellEvent({
        type: 'COINS_UPDATED',
        balance,
        delta: -cost,
        note: `Unlocked ${app.title}`,
      });
    }

    try {
      ctx.activityTracker.recordEvent({
        childId: sessionChildId,
        category: 'game',
        action: 'unlocked_game',
        title: `Unlocked ${app.title}`,
        detail: cost > 0 ? `Spent ${cost} coins (${app.sessionBlockMinutes || 15}m)` : 'Unlocked for play',
        appSlug: app.slug,
        metadata: { cost, sessionBlockMinutes: app.sessionBlockMinutes || 15 },
      });
    } catch {
      // Non-fatal
    }

    return { ok: true, balance, session, unlockedSlugs: ctx.economy.getUnlockedSlugs() };
  });

  kidServer.post<{ Body?: { cost?: number; minutes?: number } }>(
    '/api/kid/play/spend-extend',
    async (req, reply) => {
      const sessionChildId = ctx.getSessionChildId();
      const policies = ctx.bridge.getPolicies();
      const stOverrides = {
        freeExploreMode: policies.freeExploreMode,
        bedtimeOverrideUntilMs: policies.bedtimeOverrideUntilMs,
      };
      const currentSt = ctx.screenTime.status(
        sessionChildId,
        policies.bedtimeStart,
        policies.bedtimeEnd,
        new Date(),
        stOverrides
      );
      if (currentSt.bedtimeActive) {
        return reply.code(400).send({
          ok: false,
          error: `Bedtime quiet hours run until ${currentSt.bedtimeEnd}. Ask a grown-up for PIN override.`,
        });
      }

      const frozen = ctx.economy.getFrozenSession();
      const cost = Math.max(5, Math.min(200, Math.round(Number(req.body?.cost ?? frozen?.unlockCostCoins ?? 20))));
      const bonusMinutes = Math.max(5, Math.min(60, Math.round(Number(req.body?.minutes ?? 15))));
      const currentBalance = ctx.bridge.getPiggyBankBalance();

      if (currentBalance < cost) {
        return reply.code(400).send({
          ok: false,
          error: `Need ${cost - currentBalance} more Magic Coins (${currentBalance}/${cost}).`,
          needed: cost - currentBalance,
          balance: currentBalance,
        });
      }

      const note = frozen ? `Extended ${frozen.appTitle} (+${bonusMinutes}m)` : `Earned +${bonusMinutes}m Screen Time`;
      const balance = ctx.bridge.addLedgerEntry(-cost, 'PLAY_UNLOCK', note, frozen?.appSlug ?? undefined);
      ctx.bridge.broadcastShellEvent({
        type: 'COINS_UPDATED',
        balance,
        delta: -cost,
        note,
        profileId: sessionChildId,
      });

      let resumedSession: ActivePlaySession | null = null;
      if (frozen) {
        resumedSession = ctx.economy.resumePlaySession(bonusMinutes);
        ctx.swayIpc.markWindowFrozen(frozen.appSlug, false);
        ctx.bridge.broadcastShellEvent({ type: 'PLAY_RESUMED', session: resumedSession });
        const extWin = ctx.swayIpc.getCachedWindows().find((w) => w.slug === frozen.appSlug);
        if (extWin) void ctx.swayIpc.focusWindow({ id: extWin.id, workspace: extWin.workspace });
      }

      let nextScreenTime = currentSt;
      if (currentSt.timeUp || currentSt.remainingMinutes < bonusMinutes) {
        const grant = ctx.screenTime.grant({
          profileId: sessionChildId,
          kind: 'plus_15',
          source: 'shell_override',
          bedtimeStart: policies.bedtimeStart,
          bedtimeEnd: policies.bedtimeEnd,
          overrides: stOverrides,
        });
        if (grant.ok) {
          nextScreenTime = grant.status;
          ctx.broadcastScreenTime(sessionChildId);
        }
      }

      return {
        ok: true,
        balance,
        session: resumedSession,
        screenTime: nextScreenTime,
        unlockedSlugs: ctx.economy.getUnlockedSlugs(),
      };
    }
  );

  kidServer.post<{ Body?: { slug?: string; title?: string } }>('/api/kid/play/freeze-test', async (req) => {
    const slug = req.body?.slug ?? 'pie-patrol';
    const title = req.body?.title ?? 'PIE PATROL';
    const session = ctx.economy.freezePlaySession(slug, title);
    if (session) ctx.bridge.broadcastShellEvent({ type: 'PLAY_FROZEN', session });
    return { ok: true, session };
  });
}
