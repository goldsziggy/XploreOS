import type { FastifyInstance } from 'fastify';
import { buildSimulatedInboundMime } from '../services/mail-cdr.js';
import type { AgentRouteContext } from './context.js';

export function registerAdminMailRoutes(adminServer: FastifyInstance, ctx: AgentRouteContext): void {
  adminServer.get('/api/admin/contacts', async () => ({ contacts: ctx.bridge.listContacts() }));

  adminServer.post<{
    Body: {
      id?: string;
      displayName: string;
      emailAddress: string;
      avatarUrl?: string;
      alwaysReviewInbound?: boolean;
      alwaysReviewOutbound?: boolean;
      maxOutboundPerHour?: number;
    };
  }>('/api/admin/contacts', async (req, reply) => {
    try {
      if (!req.body?.displayName?.trim() || !req.body?.emailAddress?.includes('@')) {
        return reply.code(400).send({ ok: false, error: 'displayName and valid emailAddress required' });
      }
      const contact = ctx.bridge.upsertContact(req.body);
      ctx.bridge.broadcastShellEvent(ctx.mailHelpers.mailUpdateEvent());
      return { ok: true, contact };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save contact',
      });
    }
  });

  adminServer.put<{
    Params: { id: string };
    Body: Partial<{
      displayName: string;
      emailAddress: string;
      avatarUrl: string;
      alwaysReviewInbound: boolean;
      alwaysReviewOutbound: boolean;
      maxOutboundPerHour: number;
    }>;
  }>('/api/admin/contacts/:id', async (req, reply) => {
    const existing = ctx.bridge.listContacts().find((c) => c.id === req.params.id);
    if (!existing) return reply.code(404).send({ ok: false, error: `Contact "${req.params.id}" not found` });
    try {
      const contact = ctx.bridge.upsertContact({
        id: existing.id,
        displayName: req.body?.displayName ?? existing.displayName,
        emailAddress: req.body?.emailAddress ?? existing.emailAddress,
        avatarUrl: req.body?.avatarUrl ?? existing.avatarUrl,
        alwaysReviewInbound: req.body?.alwaysReviewInbound ?? existing.alwaysReviewInbound,
        alwaysReviewOutbound: req.body?.alwaysReviewOutbound ?? existing.alwaysReviewOutbound,
        maxOutboundPerHour: req.body?.maxOutboundPerHour ?? existing.maxOutboundPerHour,
      });
      ctx.bridge.broadcastShellEvent(ctx.mailHelpers.mailUpdateEvent());
      return { ok: true, contact };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update contact',
      });
    }
  });

  adminServer.delete<{ Params: { id: string } }>('/api/admin/contacts/:id', async (req, reply) => {
    const deleted = ctx.bridge.deleteContact(req.params.id);
    if (!deleted) return reply.code(404).send({ ok: false, error: `Contact "${req.params.id}" not found` });
    ctx.bridge.broadcastShellEvent(ctx.mailHelpers.mailUpdateEvent());
    return { ok: true, deletedId: req.params.id };
  });

  adminServer.post<{
    Body: { fromPersonaName?: string; subject: string; messageText: string; rewardCoins?: number; profileId?: string };
  }>('/api/admin/mail/postcard', async (req, reply) => {
    if (!req.body?.subject?.trim() || !req.body?.messageText?.trim()) {
      return reply.code(400).send({ ok: false, error: 'subject and messageText are required' });
    }
    const delivered = ctx.bridge.deliverParentPostcard(
      req.body.fromPersonaName ?? 'Dad',
      req.body.subject,
      req.body.messageText,
      Number(req.body.rewardCoins ?? 0),
      req.body.profileId
    );
    ctx.bridge.broadcastShellEvent(ctx.mailHelpers.mailUpdateEvent(ctx.mailHelpers.getUnreadMailCount(), delivered.profileId));
    return { ok: true, id: delivered.id, unreadCount: delivered.unreadCount, profileId: delivered.profileId };
  });

  adminServer.post<{
    Body: { title: string; prompt: string; rewardCoins?: number; fromPersonaName?: string; profileId?: string };
  }>('/api/admin/mail/writing-prompt', async (req, reply) => {
    if (!req.body?.title?.trim() || !req.body?.prompt?.trim()) {
      return reply.code(400).send({ ok: false, error: 'title and prompt are required' });
    }
    const rewardCoins = Math.max(0, Number(req.body.rewardCoins ?? 10));
    const delivered = ctx.bridge.deliverWritingPrompt(
      req.body.title,
      req.body.prompt,
      rewardCoins,
      req.body.fromPersonaName ?? 'Mom',
      req.body.profileId
    );
    ctx.bridge.broadcastShellEvent({
      type: 'WRITING_PROMPT',
      title: req.body.title,
      prompt: req.body.prompt,
      rewardCoins,
    });
    ctx.bridge.broadcastShellEvent(ctx.mailHelpers.mailUpdateEvent(ctx.mailHelpers.getUnreadMailCount(), delivered.profileId));
    return { ok: true, id: delivered.id, unreadCount: delivered.unreadCount, profileId: delivered.profileId };
  });

  adminServer.post<{
    Params: { id: string };
    Body: { action: 'approve_whitelist' | 'approve_once' | 'block'; displayName?: string; profileId?: string };
  }>('/api/admin/mail/:id/moderate', async (req, reply) => {
    const action = req.body?.action;
    if (action !== 'approve_whitelist' && action !== 'approve_once' && action !== 'block') {
      return reply.code(400).send({ ok: false, error: 'Invalid moderation action' });
    }
    const result = await ctx.bridge.moderateQuarantinedMail(
      req.params.id,
      action,
      req.body?.displayName,
      req.body?.profileId
    );
    if (!result.ok) {
      return reply.code(result.status === 'needs_child' ? 400 : 404).send({ ok: false, error: result.message ?? 'Mail item not found' });
    }
    return { ok: true, id: req.params.id, status: result.status };
  });

  adminServer.post<{
    Body?: {
      from?: string;
      to?: string;
      subject?: string;
      childHint?: string;
      htmlBody?: string;
      url?: string;
      attachImage?: boolean;
      passAuth?: boolean;
    };
  }>('/api/admin/mail/simulate-inbound', async (req) => {
    const rawMime = await buildSimulatedInboundMime(req.body ?? {});
    const result = await ctx.mailHelpers.ingestInboundMime(rawMime);
    return {
      ok: true,
      id: result.item.id,
      item: result.item,
      cdrReport: {
        senderEmail: result.cdr.senderEmail,
        spfOrDkimPassed: result.cdr.spfOrDkimPassed,
        status: result.decision.status,
        reason: result.decision.reason,
        attachmentsRebuilt: result.cdr.attachments.length,
        droppedAttachments: result.cdr.droppedAttachments,
      },
    };
  });
}
