import type { FastifyInstance } from 'fastify';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import crypto from 'node:crypto';
import path from 'node:path';
import type { MailAttachment } from '@xploreos/shared';
import * as schema from '../db/schema.js';
import {
  reconstructImageToWebp,
  sanitizePlainTextBody,
  transcodeAudioToOgg,
} from '../services/mail-cdr.js';
import type { AgentRouteContext } from './context.js';

export function registerKidMailRoutes(kidServer: FastifyInstance, ctx: AgentRouteContext): void {
  kidServer.get<{ Params: { filename: string } }>('/media/mail/:filename', async (req, reply) => {
    const file = await ctx.staticMedia.serveMailMediaFile(req.params.filename);
    if (!file) return reply.code(404).send({ ok: false, error: 'Mail media not found' });
    reply.header('Content-Type', file.contentType);
    return reply.send(file.buffer);
  });

  kidServer.get('/api/kid/mail', async (_req, reply) => {
    const gate = ctx.gateShellApp('clubhouse-mail', false);
    if (!gate.ok) {
      return reply.code(gate.status).send({ ok: false, error: gate.error, contacts: [], messages: [], unreadCount: 0 });
    }
    const contacts = ctx.bridge.listContacts();
    const contactMap = ctx.mailHelpers.getContactMap();
    const rows = ctx.db
      .select()
      .from(schema.mailMessages)
      .where(
        and(
          eq(schema.mailMessages.profileId, ctx.getSessionChildId()),
          inArray(schema.mailMessages.status, ['delivered', 'sent'])
        )
      )
      .orderBy(desc(schema.mailMessages.createdAt))
      .all();

    const messages = rows.map((r) => ctx.mailHelpers.toSanitizedMailCard(r, contactMap));
    return { contacts, messages, unreadCount: ctx.mailHelpers.getUnreadMailCount() };
  });

  kidServer.post<{
    Body: {
      contactId: string;
      subject?: string;
      bodyText: string;
      artUrl?: string;
      artFilename?: string;
      audioBase64?: string;
      audioMime?: string;
    };
  }>('/api/kid/mail/send', async (req, reply) => {
    const gate = ctx.gateShellApp('clubhouse-mail', true);
    if (!gate.ok) return reply.code(gate.status).send({ ok: false, error: gate.error });
    const sessionChildId = ctx.getSessionChildId();
    const contactId = String(req.body?.contactId ?? '').trim();
    const contact = ctx.db.select().from(schema.mailContacts).where(eq(schema.mailContacts.id, contactId)).get();
    if (!contact) {
      return reply.code(400).send({ ok: false, error: 'Selected family contact is not on the allowlist' });
    }

    const bodySanitizedPlain = sanitizePlainTextBody(String(req.body?.bodyText ?? ''));
    if (!bodySanitizedPlain && !req.body?.artUrl && !req.body?.artFilename && !req.body?.audioBase64) {
      return reply.code(400).send({ ok: false, error: 'Postcard message cannot be empty' });
    }

    const oneHourAgo = new Date(Date.now() - 60 * 60_000);
    const recentOutboundRow = ctx.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(schema.mailMessages)
      .where(
        and(
          eq(schema.mailMessages.profileId, sessionChildId),
          eq(schema.mailMessages.direction, 'outbound'),
          eq(schema.mailMessages.contactId, contact.id),
          gte(schema.mailMessages.createdAt, oneHourAgo)
        )
      )
      .get();

    const sentInLastHour = Number(recentOutboundRow?.count ?? 0);
    const maxPerHour = Math.max(1, contact.maxOutboundPerHour || 3);
    const throttled = sentInLastHour >= maxPerHour;

    let status: 'sent' | 'pending_parent_review' = 'sent';
    let quarantineReason: string | null = null;
    if (throttled) {
      status = 'pending_parent_review';
      quarantineReason = `Outbound rate limit reached (${maxPerHour} postcards per hour to ${contact.displayName})`;
    } else if (contact.alwaysReviewOutbound) {
      status = 'pending_parent_review';
      quarantineReason = `Contact policy requires parent review on outbound postcards to ${contact.displayName}`;
    }

    const attachments: MailAttachment[] = [];
    const rawArtRef = req.body?.artFilename?.trim() || req.body?.artUrl?.trim();
    if (rawArtRef) {
      try {
        const artName = decodeURIComponent(path.basename(rawArtRef.split('?')[0]));
        const artFile = await ctx.deskFs.readFile('My Art', artName);
        const webpAtt = await reconstructImageToWebp(artFile.buffer, ctx.config.mailMediaDir);
        if (webpAtt) attachments.push(webpAtt);
      } catch (err) {
        console.warn('[xploreos-mail] Skipping invalid art attachment:', err);
      }
    }

    if (req.body?.audioBase64) {
      try {
        const stripped = req.body.audioBase64.includes(',')
          ? req.body.audioBase64.slice(req.body.audioBase64.indexOf(',') + 1)
          : req.body.audioBase64;
        const audioBuf = Buffer.from(stripped, 'base64');
        if (audioBuf.length > 0 && audioBuf.length <= 10 * 1024 * 1024) {
          const mime = (req.body.audioMime ?? 'audio/webm').toLowerCase();
          const extHint = mime.includes('mp4') || mime.includes('m4a')
            ? 'm4a'
            : mime.includes('ogg')
              ? 'ogg'
              : mime.includes('wav')
                ? 'wav'
                : 'webm';
          const oggAtt = await transcodeAudioToOgg(audioBuf, ctx.config.mailMediaDir, extHint);
          if (oggAtt) attachments.push(oggAtt);
        }
      } catch (err) {
        console.warn('[xploreos-mail] Voice attachment processing skipped:', err);
      }
    }

    const id = crypto.randomUUID();
    const subjectPlain =
      sanitizePlainTextBody(req.body?.subject?.trim() || `Postcard for ${contact.displayName}`).slice(0, 120) ||
      `Postcard for ${contact.displayName}`;
    const createdAt = new Date();

    ctx.db
      .insert(schema.mailMessages)
      .values({
        id,
        direction: 'outbound',
        status,
        contactId: contact.id,
        rawSenderAddress: 'kid@xploreos.local',
        subjectPlain,
        bodySanitizedPlain: bodySanitizedPlain || 'Sent you a special postcard!',
        attachmentsJson: JSON.stringify(attachments),
        rewardCoins: 0,
        rewardClaimed: false,
        quarantineReason,
        readByKid: true,
        profileId: sessionChildId,
        createdAt,
      })
      .run();

    if (status === 'sent') {
      void ctx.mailWorker.sendOutboundMail({
        toEmail: contact.emailAddress,
        subject: subjectPlain,
        text: bodySanitizedPlain || 'Sent you a special postcard!',
        attachmentPaths: attachments.map((att) => ({
          filename: att.filename,
          path: path.join(path.resolve(ctx.config.mailMediaDir), path.basename(att.filename)),
        })),
      });
    }

    const unreadCount = ctx.mailHelpers.getUnreadMailCount();
    ctx.bridge.broadcastShellEvent(ctx.mailHelpers.mailUpdateEvent(unreadCount));

    const inserted = ctx.db.select().from(schema.mailMessages).where(eq(schema.mailMessages.id, id)).get()!;
    return {
      ok: true,
      id,
      status,
      heldForReview: status === 'pending_parent_review',
      reason: quarantineReason,
      message: ctx.mailHelpers.toSanitizedMailCard(inserted, ctx.mailHelpers.getContactMap()),
    };
  });

  kidServer.post<{ Params: { id: string } }>('/api/kid/mail/:id/read', async (req, reply) => {
    const gate = ctx.gateShellApp('clubhouse-mail', false);
    if (!gate.ok) return reply.code(gate.status).send({ ok: false, error: gate.error });
    const res = ctx.db
      .update(schema.mailMessages)
      .set({ readByKid: true })
      .where(
        and(eq(schema.mailMessages.id, req.params.id), eq(schema.mailMessages.profileId, ctx.getSessionChildId()))
      )
      .run();
    if (res.changes === 0) return reply.code(404).send({ ok: false, error: 'Message not found' });
    const unreadCount = ctx.mailHelpers.getUnreadMailCount();
    ctx.bridge.broadcastShellEvent(ctx.mailHelpers.mailUpdateEvent(unreadCount));
    return { ok: true, unreadCount };
  });

  kidServer.post<{ Params: { id: string } }>('/api/kid/mail/:id/claim', async (req, reply) => {
    const gate = ctx.gateShellApp('clubhouse-mail', true);
    if (!gate.ok) return reply.code(gate.status).send({ ok: false, error: gate.error });
    const sessionChildId = ctx.getSessionChildId();
    const claimTx = ctx.sqlite.transaction((msgId: string) => {
      const msg = ctx.sqlite
        .prepare(
          'SELECT id, subject_plain, reward_coins, reward_claimed, status, profile_id FROM mail_messages WHERE id = ?'
        )
        .get(msgId) as
        | {
            id: string;
            subject_plain: string;
            reward_coins: number;
            reward_claimed: number;
            status: string;
            profile_id: string;
          }
        | undefined;

      if (!msg || msg.profile_id !== sessionChildId) {
        return { found: false, claimed: false, rewardCoins: 0, subject: '' };
      }
      if (msg.status !== 'delivered' || msg.reward_coins <= 0 || msg.reward_claimed !== 0) {
        return { found: true, claimed: false, rewardCoins: 0, subject: msg.subject_plain };
      }

      const update = ctx.sqlite
        .prepare('UPDATE mail_messages SET reward_claimed = 1, read_by_kid = 1 WHERE id = ? AND reward_claimed = 0')
        .run(msgId);
      if (update.changes !== 1) {
        return { found: true, claimed: false, rewardCoins: 0, subject: msg.subject_plain };
      }

      ctx.sqlite
        .prepare(
          'INSERT INTO coin_ledger (delta, reason_type, app_slug, note, created_at, profile_id) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(
          msg.reward_coins,
          'MAIL_QUEST_REWARD',
          'clubhouse-mail',
          `Quest reward: ${msg.subject_plain}`,
          Math.floor(Date.now() / 1000),
          sessionChildId
        );

      return { found: true, claimed: true, rewardCoins: msg.reward_coins, subject: msg.subject_plain };
    });

    const result = claimTx(req.params.id);
    if (!result.found) return reply.code(404).send({ ok: false, error: 'Postcard not found' });

    const balance = ctx.bridge.getPiggyBankBalance();
    const unreadCount = ctx.mailHelpers.getUnreadMailCount();

    if (result.claimed) {
      ctx.bridge.broadcastShellEvent({
        type: 'COINS_UPDATED',
        balance,
        delta: result.rewardCoins,
        note: `Quest reward: ${result.subject}`,
      });
      ctx.bridge.broadcastShellEvent(ctx.mailHelpers.mailUpdateEvent(unreadCount));
    }

    return { ok: true, claimed: result.claimed, rewardCoins: result.rewardCoins, balance, unreadCount };
  });
}
