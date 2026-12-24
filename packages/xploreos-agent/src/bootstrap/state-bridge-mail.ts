import type Database from 'better-sqlite3';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import type {
  DeviceTlsInfo,
  MailContact,
  QuarantinedMailItem,
} from '@xploreos/shared';
import * as schema from '../db/schema.js';
import type {
  DeviceStatusSnapshot,
  TelemetrySummarySnapshot,
  XploreOsStateBridge,
} from '../mcp/server.js';
import type { WsClientLike } from '../routes/context.js';
import type { createPinAttemptGuard } from '../services/admin-auth.js';
import type { ChrootedDeskFs } from '../services/desk-fs.js';
import type { EarnedPlayEngine } from '../services/economy.js';
import type { GrokbotBridgeService } from '../services/grokbot-bridge.js';
import { sanitizePlainTextBody } from '../services/mail-cdr.js';
import type { MailWorker } from '../services/mail-worker.js';
import { isChildId, listChildren } from '../services/profiles.js';
import type { ScreenTimeStore } from '../services/screen-time.js';
import type { SwayIpcService } from '../services/sway-ipc.js';
import type { SystemControlsService } from '../services/system-controls.js';
import type { TailscaleService } from '../services/tailscale.js';
import type { AgentDb } from './db-init.js';
import {
  parseAttachments,
  startOfTodayDate,
  type MailHelpers,
} from './mail-helpers.js';
import { createOverridesAndControlsBridgePart } from './state-bridge-overrides.js';

export interface MailAndSystemBridgeDeps {
  sqlite: Database.Database;
  db: AgentDb;
  kidPort: number;
  adminPort: number;
  mailMediaDir: string;
  economy: EarnedPlayEngine;
  swayIpc: SwayIpcService;
  deskFs: ChrootedDeskFs;
  screenTime: ScreenTimeStore;
  mailWorker: MailWorker;
  mailHelpers: MailHelpers;
  wsClients: Set<WsClientLike>;
  adminWsClients: Set<WsClientLike>;
  sinkholeLogs: Array<{ url: string; source: string; timestamp: string }>;
  pinAttempts: ReturnType<typeof createPinAttemptGuard>;
  getSessionChildId: () => string;
  getEconomyChildId: () => string;
  getDeviceTls: () => DeviceTlsInfo;
  getGrokbotBridge: () => GrokbotBridgeService;
  getSystemControls: () => SystemControlsService;
  getTailscaleService: () => TailscaleService;
  recordSystemLog: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
  broadcastScreenTime: (profileId?: string) => void;
}

export function createMailAndSystemBridgePart(
  deps: MailAndSystemBridgeDeps,
  self: () => XploreOsStateBridge
): Omit<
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
  | 'curriculum'
> {
  const {
    sqlite,
    db,
    kidPort,
    adminPort,
    mailMediaDir,
    economy,
    swayIpc,
    deskFs,
    screenTime,
    mailWorker,
    mailHelpers,
    wsClients,
    adminWsClients,
    sinkholeLogs,
    pinAttempts,
    getSessionChildId,
    getEconomyChildId,
    getDeviceTls,
    getGrokbotBridge,
    getSystemControls,
    getTailscaleService,
    recordSystemLog,
    broadcastScreenTime,
  } = deps;

  return {
    listContacts(): MailContact[] {
      return db.select().from(schema.mailContacts).all();
    },

    upsertContact(input): MailContact {
      const cleanEmail = input.emailAddress.trim().toLowerCase();
      const id =
        input.id?.trim() ||
        input.displayName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') ||
        `contact-${crypto.randomBytes(3).toString('hex')}`;

      const existing = db.select().from(schema.mailContacts).where(eq(schema.mailContacts.id, id)).get();
      const contact: MailContact = {
        id,
        displayName: input.displayName.trim(),
        emailAddress: cleanEmail,
        avatarUrl: input.avatarUrl?.trim() || existing?.avatarUrl || '/assets/avatar-grandma.jpg',
        alwaysReviewInbound: input.alwaysReviewInbound ?? existing?.alwaysReviewInbound ?? false,
        alwaysReviewOutbound: input.alwaysReviewOutbound ?? existing?.alwaysReviewOutbound ?? false,
        maxOutboundPerHour: input.maxOutboundPerHour ?? existing?.maxOutboundPerHour ?? 3,
      };

      db.insert(schema.mailContacts)
        .values(contact)
        .onConflictDoUpdate({
          target: schema.mailContacts.id,
          set: {
            displayName: contact.displayName,
            emailAddress: contact.emailAddress,
            avatarUrl: contact.avatarUrl,
            alwaysReviewInbound: contact.alwaysReviewInbound,
            alwaysReviewOutbound: contact.alwaysReviewOutbound,
            maxOutboundPerHour: contact.maxOutboundPerHour,
          },
        })
        .run();

      return contact;
    },

    deleteContact(id: string): boolean {
      const res = db.delete(schema.mailContacts).where(eq(schema.mailContacts.id, id)).run();
      return res.changes > 0;
    },

    listQuarantineQueue(): QuarantinedMailItem[] {
      const rows = db
        .select()
        .from(schema.mailMessages)
        .where(inArray(schema.mailMessages.status, ['quarantined', 'pending_parent_review']))
        .orderBy(desc(schema.mailMessages.createdAt))
        .all();
      return rows.map(mailHelpers.toQuarantinedItem);
    },

    async moderateQuarantinedMail(messageId, action, displayName, profileId) {
      const msg = db.select().from(schema.mailMessages).where(eq(schema.mailMessages.id, messageId)).get();
      if (!msg) {
        return { ok: false, status: 'not_found', message: `Message ${messageId} not found` };
      }

      if (action === 'block') {
        db.update(schema.mailMessages)
          .set({ status: 'blocked', quarantineReason: 'Blocked by parent' })
          .where(eq(schema.mailMessages.id, messageId))
          .run();
        self().broadcastShellEvent(mailHelpers.mailUpdateEvent());
        return { ok: true, status: 'blocked' };
      }

      const children = listChildren(sqlite);
      const assigned =
        msg.profileId && isChildId(sqlite, msg.profileId)
          ? msg.profileId
          : profileId && isChildId(sqlite, profileId)
            ? profileId
            : children.length === 1
              ? children[0]!.id
              : null;
      if (!assigned) {
        return { ok: false, status: 'needs_child', message: 'Choose which explorer receives this postcard' };
      }

      let contactId = msg.contactId;

      if (action === 'approve_whitelist' && msg.direction === 'inbound') {
        const senderEmail = msg.rawSenderAddress.toLowerCase();
        const existingByEmail = db
          .select()
          .from(schema.mailContacts)
          .where(eq(schema.mailContacts.emailAddress, senderEmail))
          .get();
        if (existingByEmail) {
          contactId = existingByEmail.id;
        } else {
          const inferredName =
            displayName?.trim() ||
            senderEmail
              .split('@')[0]
              .replace(/[._-]+/g, ' ')
              .replace(/\b\w/g, (c) => c.toUpperCase());
          const created = self().upsertContact({
            displayName: inferredName || 'Family Friend',
            emailAddress: senderEmail,
            avatarUrl: '/assets/avatar-grandma.jpg',
          });
          contactId = created.id;
        }
      }

      const nextStatus = msg.direction === 'outbound' ? 'sent' : 'delivered';
      db.update(schema.mailMessages)
        .set({ status: nextStatus, contactId, quarantineReason: null, profileId: assigned })
        .where(eq(schema.mailMessages.id, messageId))
        .run();

      if (msg.direction === 'outbound') {
        const contact = contactId
          ? db.select().from(schema.mailContacts).where(eq(schema.mailContacts.id, contactId)).get()
          : undefined;
        if (contact) {
          const attachments = parseAttachments(msg.attachmentsJson).map((att) => ({
            filename: att.filename,
            path: path.join(path.resolve(mailMediaDir), path.basename(att.filename)),
          }));
          void mailWorker.sendOutboundMail({
            toEmail: contact.emailAddress,
            subject: msg.subjectPlain,
            text: msg.bodySanitizedPlain,
            attachmentPaths: attachments,
          });
        }
      }

      self().broadcastShellEvent(mailHelpers.mailUpdateEvent(mailHelpers.getUnreadMailCount(assigned), assigned));
      return { ok: true, status: nextStatus };
    },

    deliverParentPostcard(fromName, subject, body, rewardCoins, profileId) {
      const cleanPersona = fromName.trim() || 'Dad';
      const matchingContact = db
        .select()
        .from(schema.mailContacts)
        .all()
        .find(
          (c) =>
            c.id.toLowerCase() === cleanPersona.toLowerCase() ||
            c.displayName.toLowerCase() === cleanPersona.toLowerCase()
        );
      const targetId = profileId && isChildId(sqlite, profileId) ? profileId : getEconomyChildId();
      const id = crypto.randomUUID();
      db.insert(schema.mailMessages)
        .values({
          id,
          direction: 'inbound',
          status: 'delivered',
          contactId: matchingContact?.id ?? cleanPersona.toLowerCase(),
          rawSenderAddress: matchingContact?.emailAddress ?? `${cleanPersona.toLowerCase()}@xploreos.local`,
          subjectPlain: sanitizePlainTextBody(subject).slice(0, 120) || 'Parent Postcard',
          bodySanitizedPlain: sanitizePlainTextBody(body),
          attachmentsJson: '[]',
          rewardCoins: Math.max(0, Math.floor(rewardCoins)),
          rewardClaimed: false,
          quarantineReason: null,
          readByKid: false,
          createdAt: new Date(),
          profileId: targetId,
        })
        .run();
      return { id, unreadCount: mailHelpers.getUnreadMailCount(targetId), profileId: targetId };
    },

    deliverWritingPrompt(title, prompt, rewardCoins, fromPersonaName = 'Mom', profileId) {
      const body = `Story Writer Challenge: ${prompt}\n\nOpen Story Writer, write at least two sentences, and press Cmd+S to save your story!`;
      return self().deliverParentPostcard(fromPersonaName, title, body, rewardCoins, profileId);
    },

    getDeviceStatus(): DeviceStatusSnapshot {
      const workerStatus = mailWorker.getStatus();
      const systemControls = getSystemControls();
      return {
        online: true,
        hostname: os.hostname(),
        platform: process.platform,
        arch: process.arch,
        uptimeSeconds: Math.floor(process.uptime()),
        memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        agentVersion: '0.2.0',
        kidPort,
        adminPort,
        mcpEndpoint: '/mcp',
        mailMode: workerStatus.mode,
        mailConnected: workerStatus.connected,
        connectedShellClients: wsClients.size,
        policies: self().getPolicies(),
        deviceControls: (() => {
          systemControls.refreshPowerState();
          return systemControls.getState();
        })(),
      };
    },

    async getTelemetrySummary(): Promise<TelemetrySummarySnapshot> {
      const allApps = self().listApps();
      const contacts = self().listContacts();
      const quarantine = self().listQuarantineQueue();
      const today = startOfTodayDate();

      const ledgerToday = db
        .select()
        .from(schema.coinLedger)
        .where(and(eq(schema.coinLedger.profileId, getEconomyChildId()), gte(schema.coinLedger.createdAt, today)))
        .all();

      let dailyEarnedCoins = 0;
      let dailySpentCoins = 0;
      let storiesSavedToday = 0;
      for (const entry of ledgerToday) {
        if (entry.delta > 0) dailyEarnedCoins += entry.delta;
        if (entry.delta < 0) dailySpentCoins += Math.abs(entry.delta);
        if (entry.reasonType === 'STORY_AUTHOR_BONUS') storiesSavedToday += 1;
      }

      const deliveredCountRow = db
        .select({ count: sql<number>`COUNT(*)` })
        .from(schema.mailMessages)
        .where(inArray(schema.mailMessages.status, ['delivered', 'sent']))
        .get();

      const deskFiles = await deskFs.listFiles();
      const totalDeskStories = deskFiles.filter((f) => f.extension === '.DOC' && f.folder !== 'Trash').length;
      const totalDeskArt = deskFiles.filter((f) => f.extension === '.PNG' && f.folder !== 'Trash').length;

      const recentSessions = db
        .select()
        .from(schema.activitySessions)
        .orderBy(desc(schema.activitySessions.id))
        .limit(15)
        .all()
        .map((s) => ({
          id: s.id,
          appSlug: s.appSlug,
          economyTier: s.economyTier,
          startedAt: s.startedAt.toISOString(),
          endedAt: s.endedAt ? s.endedAt.toISOString() : null,
          activeMinutes: s.activeMinutes,
          coinsDelta: s.coinsDelta,
          status: s.status,
        }));

      return {
        totalApps: allApps.length,
        visibleApps: allApps.filter((a) => a.visible).length,
        totalContacts: contacts.length,
        quarantinedCount: quarantine.filter((q) => q.status === 'quarantined').length,
        pendingReviewCount: quarantine.filter((q) => q.status === 'pending_parent_review').length,
        totalDeliveredMail: Number(deliveredCountRow?.count ?? 0),
        unreadMailCount: mailHelpers.getUnreadMailCount(),
        dailyEarnedCoins,
        dailySpentCoins,
        storiesSavedToday,
        totalDeskStories,
        totalDeskArt,
        sinkholeBlockedCount: sinkholeLogs.length,
        recentSessions,
      };
    },

    ...createOverridesAndControlsBridgePart(deps, self),
  };
}
