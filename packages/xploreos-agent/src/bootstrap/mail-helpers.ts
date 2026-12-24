import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { and, eq, sql } from 'drizzle-orm';
import type {
  AppManifest,
  MailAttachment,
  MailContact,
  QuarantinedMailItem,
  SanitizedMailCard,
  ShellWsEvent,
} from '@xploreos/shared';
import * as schema from '../db/schema.js';
import { evaluateStage1Gate, sanitizeInboundMime } from '../services/mail-cdr.js';
import { resolveInboundChild } from '../services/mail-routing.js';
import { getChild, listChildren } from '../services/profiles.js';
import type { AgentDb } from './db-init.js';

export function startOfTodayDate(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
}

export function parseAppRow(row: typeof schema.apps.$inferSelect): AppManifest {
  let base: Partial<AppManifest> = {};
  try {
    base = JSON.parse(row.manifestJson) as Partial<AppManifest>;
  } catch {
    base = {};
  }
  return {
    slug: row.slug,
    title: row.title,
    subtitle: base.subtitle ?? '',
    runner: row.runner,
    economyTier: row.economyTier,
    iconUrl: base.iconUrl ?? '/assets/icon-launchpad.jpg',
    visible: row.visible,
    earnCoinsPer15Min: row.earnCoinsPer15Min,
    dailyEarnCap: row.dailyEarnCap,
    maxMilestoneCoinsPerHour: base.maxMilestoneCoinsPerHour ?? 45,
    unlockCostCoins: row.unlockCostCoins,
    sessionBlockMinutes: row.sessionBlockMinutes,
    ...(base.webapp ? { webapp: base.webapp } : {}),
    ...(base.retro ? { retro: base.retro } : {}),
    ...(base.flatpak ? { flatpak: base.flatpak } : {}),
    ...(base.subjects ? { subjects: base.subjects } : {}),
    ...(base.gradePacks ? { gradePacks: base.gradePacks } : {}),
    ...(base.packageSpec ? { packageSpec: base.packageSpec } : {}),
  };
}

export function parseAttachments(jsonStr: string): MailAttachment[] {
  try {
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? (parsed as MailAttachment[]) : [];
  } catch {
    return [];
  }
}

export function createMailHelpers(deps: {
  sqlite: Database.Database;
  db: AgentDb;
  mailMediaDir: string;
  getSessionChildId: () => string;
  broadcastShellEvent: (event: ShellWsEvent) => void;
}) {
  const { sqlite, db, mailMediaDir, getSessionChildId, broadcastShellEvent } = deps;

  function getContactMap(): Map<string, MailContact> {
    const rows = db.select().from(schema.mailContacts).all();
    const map = new Map<string, MailContact>();
    for (const r of rows) {
      map.set(r.id, r);
      map.set(r.emailAddress.toLowerCase(), r);
    }
    return map;
  }

  function toSanitizedMailCard(
    row: typeof schema.mailMessages.$inferSelect,
    contactMap: Map<string, MailContact>
  ): SanitizedMailCard {
    const contact =
      (row.contactId ? contactMap.get(row.contactId) : undefined) ??
      contactMap.get(row.rawSenderAddress.toLowerCase());
    const fallbackName = row.contactId
      ? row.contactId.charAt(0).toUpperCase() + row.contactId.slice(1)
      : row.rawSenderAddress.split('@')[0] || 'Family';

    return {
      id: row.id,
      direction: row.direction,
      status: row.status as SanitizedMailCard['status'],
      contactId: row.contactId,
      senderName: contact?.displayName ?? fallbackName,
      avatarUrl: contact?.avatarUrl ?? '/assets/avatar-dad.jpg',
      subjectPlain: row.subjectPlain,
      bodySanitizedPlain: row.bodySanitizedPlain,
      attachments: parseAttachments(row.attachmentsJson),
      rewardCoins: row.rewardCoins,
      rewardClaimed: row.rewardClaimed,
      readByKid: row.readByKid,
      createdAt: row.createdAt.toISOString(),
    };
  }

  function toQuarantinedItem(row: typeof schema.mailMessages.$inferSelect): QuarantinedMailItem {
    return {
      id: row.id,
      direction: row.direction,
      status: row.status as QuarantinedMailItem['status'],
      contactId: row.contactId,
      rawSenderAddress: row.rawSenderAddress,
      subjectPlain: row.subjectPlain,
      bodySanitizedPlain: row.bodySanitizedPlain,
      attachments: parseAttachments(row.attachmentsJson),
      reason:
        row.quarantineReason ??
        (row.status === 'pending_parent_review'
          ? 'Held for parent review (rate limit or outbound policy)'
          : 'Held by CDR sender/authentication policy'),
      createdAt: row.createdAt.toISOString(),
      profileId: row.profileId,
      childName: getChild(sqlite, row.profileId)?.displayName,
    };
  }

  function unreadCountsByChild(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const child of listChildren(sqlite)) counts[child.id] = 0;
    const rows = sqlite
      .prepare(
        `SELECT profile_id AS profileId, COUNT(*) AS n
         FROM mail_messages
         WHERE direction = 'inbound' AND status = 'delivered' AND read_by_kid = 0
         GROUP BY profile_id`
      )
      .all() as Array<{ profileId: string; n: number }>;
    for (const row of rows) counts[row.profileId] = Number(row.n);
    return counts;
  }

  function getUnreadMailCount(profileId = getSessionChildId()): number {
    const row = db
      .select({ count: sql<number>`COUNT(*)` })
      .from(schema.mailMessages)
      .where(
        and(
          eq(schema.mailMessages.profileId, profileId),
          eq(schema.mailMessages.direction, 'inbound'),
          eq(schema.mailMessages.status, 'delivered'),
          eq(schema.mailMessages.readByKid, false)
        )
      )
      .get();
    return Number(row?.count ?? 0);
  }

  function mailUpdateEvent(unreadCount = getUnreadMailCount(), profileId?: string) {
    return {
      type: 'MAIL_UPDATED' as const,
      unreadCount,
      unreadByChild: unreadCountsByChild(),
      ...(profileId ? { profileId } : {}),
    };
  }

  async function ingestInboundMime(rawMimeBuffer: Buffer) {
    const cdr = await sanitizeInboundMime(rawMimeBuffer, mailMediaDir);
    const contact =
      db
        .select()
        .from(schema.mailContacts)
        .where(eq(schema.mailContacts.emailAddress, cdr.senderEmail))
        .get() ?? null;

    const decision = evaluateStage1Gate(contact, cdr.spfOrDkimPassed);
    const routed = resolveInboundChild(listChildren(sqlite), {
      recipients: cdr.recipients,
      headerChild: cdr.childHint,
    });
    let status = decision.status;
    let quarantineReason = decision.reason;
    let profileId = routed.ok ? routed.profileId : '';
    if (!routed.ok) {
      status = 'quarantined';
      quarantineReason = decision.reason ? `${decision.reason}. ${routed.reason}` : routed.reason;
      profileId = '';
    }
    const id = crypto.randomUUID();
    const createdAt = new Date();

    db.insert(schema.mailMessages)
      .values({
        id,
        direction: 'inbound',
        status,
        contactId: contact?.id ?? null,
        rawSenderAddress: cdr.senderEmail,
        subjectPlain: cdr.subjectPlain,
        bodySanitizedPlain: cdr.bodySanitizedPlain,
        attachmentsJson: JSON.stringify(cdr.attachments),
        rewardCoins: 0,
        rewardClaimed: false,
        quarantineReason,
        readByKid: false,
        createdAt,
        profileId,
      })
      .run();

    broadcastShellEvent(mailUpdateEvent(getUnreadMailCount(), profileId || undefined));

    const inserted = db.select().from(schema.mailMessages).where(eq(schema.mailMessages.id, id)).get()!;
    return {
      row: inserted,
      item: toQuarantinedItem(inserted),
      cdr,
      decision,
    };
  }

  return {
    getContactMap,
    toSanitizedMailCard,
    toQuarantinedItem,
    unreadCountsByChild,
    getUnreadMailCount,
    mailUpdateEvent,
    ingestInboundMime,
  };
}

export type MailHelpers = ReturnType<typeof createMailHelpers>;
