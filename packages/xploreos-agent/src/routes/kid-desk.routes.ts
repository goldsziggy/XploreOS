import type { FastifyInstance } from 'fastify';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DeskFolderSchema, type DeskFolder } from '@xploreos/shared';
import { MIME_BY_EXT } from '../bootstrap/static-media.js';
import type { WritableDeskFolder } from '../services/desk-fs.js';
import { asWritableFolder, type AgentRouteContext } from './context.js';

export function registerKidDeskRoutes(kidServer: FastifyInstance, ctx: AgentRouteContext): void {
  kidServer.post<{ Body: { folder?: WritableDeskFolder; filename: string; content: string } }>(
    '/api/kid/story/save',
    async (req, reply) => {
      const gate = ctx.gateShellApp('story-writer', true);
      if (!gate.ok) return reply.code(gate.status).send({ ok: false, error: gate.error });
      try {
        const sessionChildId = ctx.getSessionChildId();
        const folder: WritableDeskFolder =
          req.body?.folder === 'School' || req.body?.folder === 'My Art' ? req.body.folder : 'My Stories';
        const filename = String(req.body?.filename ?? 'MY_STORY.DOC');
        const content = String(req.body?.content ?? '');

        const savedName = await ctx.deskFs.saveStoryDoc(folder, filename, content);
        const evalResult = ctx.economy.evaluateStoryForAuthorBonus(content);
        let balance = ctx.bridge.getPiggyBankBalance();

        if (evalResult.qualified) {
          balance = ctx.bridge.addLedgerEntry(10, 'STORY_AUTHOR_BONUS', `Wrote ${savedName}`, 'story-writer');
          ctx.bridge.broadcastShellEvent({
            type: 'COINS_UPDATED',
            balance,
            delta: 10,
            note: `Story Author Bonus: ${savedName}`,
          });
        }

        ctx.bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder });
        ctx.deskCloudSync.scheduleSync(sessionChildId);
        try {
          ctx.activityTracker.recordEvent({
            childId: sessionChildId,
            category: 'desk',
            action: 'saved_doc',
            title: `Saved ${savedName}`,
            detail: `${folder} · ${evalResult.wordCount} words`,
            appSlug: 'story-writer',
            metadata: { folder, filename: savedName, wordCount: evalResult.wordCount },
          });
        } catch {
          // Non-fatal
        }

        return {
          ok: true,
          savedName,
          folder,
          authorBonusAwarded: evalResult.qualified,
          wordCount: evalResult.wordCount,
          uniqueWordCount: evalResult.uniqueWordCount,
          sentenceCount: evalResult.sentenceCount,
          balance,
        };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to save story',
        });
      }
    }
  );

  kidServer.post<{ Body: { folder?: WritableDeskFolder; filename: string; content: string } }>(
    '/api/kid/slides/save',
    async (req, reply) => {
      const gate = ctx.gateShellApp('story-writer', true);
      if (!gate.ok) return reply.code(gate.status).send({ ok: false, error: gate.error });
      try {
        const sessionChildId = ctx.getSessionChildId();
        const folder: WritableDeskFolder =
          req.body?.folder === 'School' || req.body?.folder === 'My Art' ? req.body.folder : 'My Stories';
        const filename = String(req.body?.filename ?? 'MY_SLIDES.DECK');
        const content = String(req.body?.content ?? '');

        const savedName = await ctx.deskFs.saveSlideDeck(folder, filename, content);

        let slideCount = 0;
        let outlineText = '';
        try {
          const parsed = JSON.parse(content) as {
            title?: unknown;
            slides?: Array<{ title?: unknown; body?: unknown }>;
          };
          const slides = Array.isArray(parsed.slides) ? parsed.slides : [];
          slideCount = slides.length;
          outlineText = [
            typeof parsed.title === 'string' ? parsed.title : '',
            ...slides.flatMap((s) => [
              typeof s?.title === 'string' ? s.title : '',
              typeof s?.body === 'string' ? s.body : '',
            ]),
          ]
            .filter(Boolean)
            .join('. ');
        } catch {
          outlineText = '';
        }

        const evalResult = ctx.economy.evaluateStoryForAuthorBonus(outlineText);
        const nowMs = Date.now();
        const lastBonusMs = ctx.lastSlideBonusAtByChild.get(sessionChildId) ?? 0;
        const bonusQualified = slideCount >= 2 && evalResult.qualified && nowMs - lastBonusMs >= 10 * 60_000;
        let balance = ctx.bridge.getPiggyBankBalance();

        if (bonusQualified) {
          ctx.lastSlideBonusAtByChild.set(sessionChildId, nowMs);
          balance = ctx.bridge.addLedgerEntry(10, 'SLIDE_CREATOR_BONUS', `Built ${savedName}`, 'story-writer');
          ctx.bridge.broadcastShellEvent({
            type: 'COINS_UPDATED',
            balance,
            delta: 10,
            note: `Slide Studio Bonus: ${savedName}`,
          });
        }

        ctx.bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder });
        ctx.deskCloudSync.scheduleSync(sessionChildId);
        try {
          ctx.activityTracker.recordEvent({
            childId: sessionChildId,
            category: 'desk',
            action: 'saved_deck',
            title: `Saved ${savedName}`,
            detail: `${folder} · ${slideCount} slides`,
            appSlug: 'story-writer',
            metadata: { folder, filename: savedName, slideCount, wordCount: evalResult.wordCount },
          });
        } catch {
          // Non-fatal
        }

        return {
          ok: true,
          savedName,
          folder,
          bonusAwarded: bonusQualified,
          slideCount,
          wordCount: evalResult.wordCount,
          balance,
        };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to save slide deck',
        });
      }
    }
  );

  kidServer.post<{ Body: { text: string } }>('/api/kid/tts', async (req) => {
    ctx.economy.speakOfflineTts(String(req.body?.text ?? ''));
    return { ok: true };
  });

  kidServer.post<{ Body?: { url?: string; blockedUrl?: string; source?: string } }>(
    '/api/kid/sinkhole',
    async (req) => {
      const entry = {
        url: String(req.body?.url ?? req.body?.blockedUrl ?? 'unknown'),
        source: String(req.body?.source ?? 'xdg-open'),
        timestamp: new Date().toISOString(),
      };
      ctx.sinkholeLogs.push(entry);
      if (ctx.sinkholeLogs.length > 200) ctx.sinkholeLogs.shift();
      ctx.recordSystemLog('sinkhole', 'warn', `Blocked external URI: ${entry.url} (${entry.source})`);
      console.log(`[xploreos-sinkhole] Blocked external URI: ${entry.url} (source=${entry.source})`);
      return { ok: true, blocked: true };
    }
  );

  kidServer.get<{ Querystring: { folder?: string; subpath?: string } }>('/api/kid/files', async (req, reply) => {
    try {
      let folderFilter: DeskFolder | undefined;
      if (req.query?.folder) {
        const parsed = DeskFolderSchema.safeParse(req.query.folder);
        if (!parsed.success) {
          return reply.code(400).send({ ok: false, error: `Invalid folder "${req.query.folder}"` });
        }
        folderFilter = parsed.data;
      }
      const subpath = typeof req.query?.subpath === 'string' ? req.query.subpath : undefined;
      const files = await ctx.deskFs.listFiles(folderFilter, subpath, ctx.getSessionChildId());
      return { files };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to list files',
      });
    }
  });

  kidServer.post<{ Body: { folder: string; subpath?: string; name: string } }>(
    '/api/kid/files/folder',
    async (req, reply) => {
      try {
        const entry = await ctx.deskFs.createFolder(
          asWritableFolder(req.body?.folder),
          String(req.body?.name ?? ''),
          req.body?.subpath,
          ctx.getSessionChildId()
        );
        ctx.bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder: entry.folder });
        return { ok: true, entry };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to create folder',
        });
      }
    }
  );

  kidServer.post<{ Body: { folder: string; subpath?: string; oldName: string; newName: string } }>(
    '/api/kid/files/rename',
    async (req, reply) => {
      try {
        const res = await ctx.deskFs.renameEntry(
          asWritableFolder(req.body?.folder),
          String(req.body?.oldName ?? ''),
          String(req.body?.newName ?? ''),
          req.body?.subpath,
          ctx.getSessionChildId()
        );
        ctx.bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder: res.folder });
        return { ok: true, name: res.name };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to rename entry',
        });
      }
    }
  );

  kidServer.post<{ Body: { folder: string; subpath?: string; name: string } }>(
    '/api/kid/files/duplicate',
    async (req, reply) => {
      try {
        const res = await ctx.deskFs.duplicateEntry(
          asWritableFolder(req.body?.folder),
          String(req.body?.name ?? ''),
          req.body?.subpath,
          ctx.getSessionChildId()
        );
        ctx.bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder: res.folder });
        return { ok: true, name: res.name };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to duplicate entry',
        });
      }
    }
  );

  kidServer.get<{ Querystring: { folder?: string; subpath?: string; name?: string } }>(
    '/api/kid/files/info',
    async (req, reply) => {
      try {
        const entry = await ctx.deskFs.getEntryInfo(
          String(req.query?.folder ?? ''),
          String(req.query?.name ?? ''),
          req.query?.subpath,
          ctx.getSessionChildId()
        );
        return { ok: true, entry };
      } catch (err) {
        return reply.code(404).send({
          ok: false,
          error: err instanceof Error ? err.message : 'File not found',
        });
      }
    }
  );

  kidServer.post<{ Body: { folder: string; subpath?: string; name: string } }>(
    '/api/kid/files/trash',
    async (req, reply) => {
      try {
        const result = await ctx.deskFs.trashFile(
          String(req.body?.folder ?? ''),
          String(req.body?.name ?? ''),
          req.body?.subpath,
          ctx.getSessionChildId()
        );
        ctx.bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder: 'Trash' });
        return { ok: true, ...result };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to move file to Trash',
        });
      }
    }
  );

  kidServer.post<{ Body: { name: string; targetFolder?: WritableDeskFolder } }>(
    '/api/kid/files/restore',
    async (req, reply) => {
      try {
        const result = await ctx.deskFs.restoreFile(
          String(req.body?.name ?? ''),
          req.body?.targetFolder,
          ctx.getSessionChildId()
        );
        ctx.bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder: result.targetFolder });
        return { ok: true, ...result };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to restore file',
        });
      }
    }
  );

  kidServer.get<{ Params: { folder: string; name: string }; Querystring: { subpath?: string } }>(
    '/desk-media/:folder/:name',
    async (req, reply) => {
      try {
        const folder = decodeURIComponent(req.params.folder);
        const name = decodeURIComponent(req.params.name);
        const subpath = typeof req.query?.subpath === 'string' ? req.query.subpath : undefined;
        const file = await ctx.deskFs.readFile(folder, name, subpath, ctx.getSessionChildId());
        reply.header('Content-Type', file.contentType);
        reply.header('Cache-Control', 'no-cache');
        return reply.send(file.buffer);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Not found';
        const code = msg.toLowerCase().includes('traversal') || msg.toLowerCase().includes('escape') ? 403 : 404;
        return reply.code(code).send({ ok: false, error: msg });
      }
    }
  );

  // Static app bundles, starter games, emubrowser runtime, shared assets & shell SPA
  kidServer.get<{ Params: { '*': string } }>('/games/*', async (req, reply) => {
    const asset = await ctx.staticMedia.serveStarterFile(req.params['*'] || 'index.html');
    if (!asset) return reply.code(404).send({ ok: false, error: 'Game file not found' });
    reply.header('Content-Type', asset.contentType);
    reply.header('Cache-Control', 'no-cache');
    return reply.send(asset.buffer);
  });

  kidServer.get<{ Params: { slug: string } }>('/apps/:slug', async (req, reply) =>
    ctx.staticMedia.sendAppBundleReply(req.params.slug, 'index.html', reply)
  );

  kidServer.get<{ Params: { slug: string; '*': string } }>('/apps/:slug/*', async (req, reply) =>
    ctx.staticMedia.sendAppBundleReply(req.params.slug, req.params['*'] || 'index.html', reply)
  );

  kidServer.get<{ Params: { '*': string } }>('/emubrowser-runtime/*', async (req, reply) => {
    try {
      const asset = await ctx.emuBrowserService.resolveRuntimeAsset(req.params['*'] ?? '');
      reply.header('Content-Type', asset.contentType);
      reply.header('Cache-Control', 'public, max-age=86400');
      return reply.send(asset.buffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Runtime asset unavailable';
      const isBadPath = /invalid|unsafe|disallowed|malformed|escapes/i.test(msg);
      return reply.code(isBadPath ? 400 : 404).send({ ok: false, error: msg });
    }
  });

  kidServer.get<{ Params: { '*': string } }>('/assets/*', async (req, reply) => {
    const rel = (req.params['*'] ?? '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rel || rel.includes('..') || rel.includes('\0')) {
      return reply.code(403).send({ ok: false, error: 'Forbidden' });
    }
    for (const root of ctx.config.sharedAssetsDirs.map((d) => path.resolve(d))) {
      const target = path.resolve(root, rel);
      if (!target.startsWith(root + path.sep)) continue;
      try {
        const data = await fs.readFile(target);
        const ext = path.extname(target).toLowerCase();
        reply.header('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream');
        return reply.send(data);
      } catch {
        // try next asset dir
      }
    }
    return reply.code(404).send({ ok: false, error: 'Asset not found' });
  });

  kidServer.get('/', async (_req, reply) => ctx.staticMedia.serveShellDistPath('/', reply));
  kidServer.get('/shell', async (_req, reply) => ctx.staticMedia.serveShellDistPath('/', reply));
  kidServer.get<{ Params: { '*': string } }>('/shell/*', async (req, reply) =>
    ctx.staticMedia.serveShellDistPath(`/${req.params['*'] ?? ''}`, reply)
  );

  kidServer.setNotFoundHandler(async (req, reply) => {
    const urlPath = (req.url ?? '/').split('?')[0];
    if (
      req.method !== 'GET' ||
      urlPath.startsWith('/api/') ||
      urlPath.startsWith('/ws') ||
      urlPath.startsWith('/games/') ||
      urlPath.startsWith('/apps/') ||
      urlPath.startsWith('/emubrowser-runtime/') ||
      urlPath.startsWith('/media/') ||
      urlPath.startsWith('/desk-media/')
    ) {
      return reply.code(404).send({ ok: false, error: `Not found: ${req.method} ${urlPath}` });
    }
    return ctx.staticMedia.serveShellDistPath(urlPath, reply);
  });
}
