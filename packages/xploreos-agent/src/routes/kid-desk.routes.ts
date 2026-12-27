import type { FastifyInstance } from 'fastify';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { DeskFolderSchema, type DeskFolder } from '@xploreos/shared';
import { buildWeakEtag, MIME_BY_EXT, sendStreamWithEtag } from '../bootstrap/static-media.js';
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

  kidServer.post<{
    Body: { folder?: WritableDeskFolder; filename?: string; dataUrl?: string; base64?: string; subpath?: string };
  }>('/api/kid/art/save', async (req, reply) => {
    const gate = ctx.gateShellApp('paint', true);
    if (!gate.ok) return reply.code(gate.status).send({ ok: false, error: gate.error });
    try {
      const sessionChildId = ctx.getSessionChildId();
      const folder: WritableDeskFolder =
        req.body?.folder === 'School' || req.body?.folder === 'My Stories' ? req.body.folder : 'My Art';
      const filename = String(req.body?.filename ?? `SKETCH_${Date.now().toString().slice(-4)}.PNG`);
      const rawData = String(req.body?.dataUrl ?? req.body?.base64 ?? '').trim();
      const cleanedB64 = rawData.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
      if (!cleanedB64) {
        return reply.code(400).send({ ok: false, error: 'Missing PNG image payload' });
      }
      const rawBuf = Buffer.from(cleanedB64, 'base64');
      if (rawBuf.byteLength === 0 || rawBuf.byteLength > 15 * 1024 * 1024) {
        return reply.code(400).send({ ok: false, error: 'Image size out of bounds' });
      }
      const pngBuf = await sharp(rawBuf).png({ compressionLevel: 7 }).toBuffer();
      const savedName = await ctx.deskFs.savePngBuffer(folder, filename, pngBuf, req.body?.subpath, sessionChildId);
      ctx.bridge.broadcastShellEvent({ type: 'FILES_UPDATED', folder });
      ctx.deskCloudSync.scheduleSync(sessionChildId);
      try {
        ctx.activityTracker.recordEvent({
          childId: sessionChildId,
          category: 'desk',
          action: 'saved_art',
          title: `Saved ${savedName}`,
          detail: `${folder} · Artwork`,
          appSlug: 'paint',
          metadata: { folder, filename: savedName, sizeBytes: pngBuf.byteLength },
        });
      } catch {
        // Non-fatal
      }
      return {
        ok: true,
        savedName,
        folder,
        previewImageUrl: `/desk-media/${encodeURIComponent(folder)}/${encodeURIComponent(savedName)}`,
        balance: ctx.bridge.getPiggyBankBalance(),
      };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save artwork',
      });
    }
  });

  kidServer.post<{ Body: { text: string } }>('/api/kid/tts', async (req) => {
    const spoken = ctx.economy.speakOfflineTts(String(req.body?.text ?? ''));
    return { ok: true, spoken, engine: spoken ? 'offline_piper' : 'none' };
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

  kidServer.get<{
    Params: { folder: string; name: string };
    Querystring: { subpath?: string; w?: string };
  }>('/desk-media/:folder/:name', async (req, reply) => {
    try {
      const folder = decodeURIComponent(req.params.folder);
      const name = decodeURIComponent(req.params.name);
      const subpath = typeof req.query?.subpath === 'string' ? req.query.subpath : undefined;
      const asset = await ctx.deskFs.resolveMediaAsset(folder, name, subpath, ctx.getSessionChildId());
      const reqW = req.query?.w ? Number.parseInt(req.query.w, 10) : NaN;
      if (asset.extension === '.PNG' && Number.isFinite(reqW) && reqW >= 48 && reqW <= 1024) {
        const clampedW = Math.round(reqW);
        const etag = buildWeakEtag(asset.size ^ clampedW, asset.mtimeMs);
        reply.header('ETag', etag);
        reply.header('Cache-Control', 'private, max-age=60, must-revalidate');
        const inm = req.headers['if-none-match'];
        if (typeof inm === 'string' && inm.split(',').some((t) => t.trim() === etag || t.trim() === '*')) {
          return reply.code(304).send();
        }
        const thumb = await sharp(asset.filePath)
          .resize({ width: clampedW, withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
        reply.header('Content-Type', 'image/webp');
        reply.header('Content-Length', String(thumb.byteLength));
        return reply.send(thumb);
      }
      return sendStreamWithEtag(reply, asset, 'private, max-age=0, must-revalidate');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Not found';
      const code = msg.toLowerCase().includes('traversal') || msg.toLowerCase().includes('escape') ? 403 : 404;
      return reply.code(code).send({ ok: false, error: msg });
    }
  });

  // Static app bundles, starter games, emubrowser runtime, shared assets & shell SPA
  kidServer.get<{ Params: { '*': string } }>('/games/*', async (req, reply) =>
    ctx.staticMedia.sendStarterFileReply(
      req.params['*'] || 'index.html',
      reply,
      'public, max-age=60, must-revalidate',
      'Game file not found'
    )
  );

  kidServer.get<{ Params: { slug: string } }>('/apps/:slug', async (req, reply) =>
    ctx.staticMedia.sendAppBundleReply(req.params.slug, 'index.html', reply)
  );

  kidServer.get<{ Params: { slug: string; '*': string } }>('/apps/:slug/*', async (req, reply) =>
    ctx.staticMedia.sendAppBundleReply(req.params.slug, req.params['*'] || 'index.html', reply)
  );

  kidServer.get<{ Params: { '*': string } }>('/emubrowser-runtime/*', async (req, reply) => {
    try {
      const asset = await ctx.emuBrowserService.resolveRuntimeAssetFile(req.params['*'] ?? '');
      return sendStreamWithEtag(reply, asset, 'public, max-age=3600');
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
        const st = await fs.stat(target);
        if (!st.isFile()) continue;
        const ext = path.extname(target).toLowerCase();
        return sendStreamWithEtag(
          reply,
          {
            filePath: target,
            size: st.size,
            mtimeMs: st.mtimeMs,
            contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream',
          },
          'public, max-age=3600'
        );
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
