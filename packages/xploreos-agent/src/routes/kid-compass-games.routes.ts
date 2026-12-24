import type { FastifyInstance } from 'fastify';
import fs from 'node:fs/promises';
import {
  computeGameProgress,
  synthesizeGamePackage,
  type GameSaveSlotStore,
} from '../services/game-packaging.js';
import { appAllowed } from '../services/profiles.js';
import { getWorksheetKidSafe } from '../services/worksheet-store.js';
import type { AgentRouteContext } from './context.js';

const KID_PRINT_MAX_PER_HOUR = 5;

export function registerKidCompassGamesRoutes(kidServer: FastifyInstance, ctx: AgentRouteContext): void {
  // ---------------- Gamepads ----------------
  kidServer.get('/api/kid/gamepads', async (req) => {
    const q = (req.query ?? {}) as { force?: string };
    const gamepads = await ctx.gamepadService.refresh(q.force === '1' || q.force === 'true');
    return { ok: true, gamepads };
  });

  kidServer.post<{ Body?: { powered?: boolean } }>('/api/kid/gamepads/bluetooth', async (req) => {
    const gamepads = await ctx.gamepadService.setBluetoothPower(Boolean(req.body?.powered));
    return { ok: true, gamepads };
  });

  kidServer.post<{ Body?: { action?: 'start' | 'stop'; durationSec?: number } }>(
    '/api/kid/gamepads/scan',
    async (req) => {
      const gamepads =
        req.body?.action === 'stop'
          ? await ctx.gamepadService.stopScan()
          : await ctx.gamepadService.startScan(req.body?.durationSec ?? 18);
      return { ok: true, gamepads };
    }
  );

  kidServer.post<{ Body?: { mac?: string } }>('/api/kid/gamepads/pair', async (req, reply) => {
    const mac = String(req.body?.mac ?? '').trim();
    const res = await ctx.gamepadService.pairAndConnect(mac);
    if (!res.ok) return reply.code(400).send({ ok: false, error: res.error ?? 'Pairing failed', gamepads: res.state });
    return { ok: true, gamepads: res.state };
  });

  kidServer.post<{ Body?: { mac?: string } }>('/api/kid/gamepads/disconnect', async (req) => {
    const gamepads = await ctx.gamepadService.disconnect(String(req.body?.mac ?? ''));
    return { ok: true, gamepads };
  });

  kidServer.post<{ Body?: { mac?: string } }>('/api/kid/gamepads/forget', async (req) => {
    const gamepads = await ctx.gamepadService.forget(String(req.body?.mac ?? ''));
    return { ok: true, gamepads };
  });

  // ---------------- Games Package & Save Slots ----------------
  kidServer.get<{ Params: { slug: string } }>('/api/kid/games/:slug/package', async (req, reply) => {
    const sessionChildId = ctx.getSessionChildId();
    const slug = String(req.params.slug ?? '').trim();
    const app = ctx.bridge.listApps().find((a) => a.slug === slug);
    if (!app) return reply.code(404).send({ ok: false, error: 'Game not found' });
    const packageSpec = app.packageSpec ?? synthesizeGamePackage(app);
    let slots: Awaited<ReturnType<GameSaveSlotStore['listSlots']>> = [];
    try {
      slots = await ctx.gameSaveSlots.listSlots(sessionChildId, slug);
    } catch {
      slots = [];
    }
    const progress = computeGameProgress(ctx.sqlite, sessionChildId, slug);
    return { ok: true, app, packageSpec, slots, progress };
  });

  kidServer.get<{ Params: { slug: string } }>('/api/kid/games/:slug/slots', async (req, reply) => {
    try {
      const slots = await ctx.gameSaveSlots.listSlots(ctx.getSessionChildId(), req.params.slug);
      return { ok: true, slots };
    } catch (err) {
      return reply.code(400).send({ ok: false, error: err instanceof Error ? err.message : 'Invalid slug' });
    }
  });

  kidServer.post<{
    Params: { slug: string };
    Body?: {
      slotId?: string;
      label?: string;
      summary?: string;
      playMinutes?: number;
      tier?: 'core' | 'medium' | 'hard';
      thumbnailBase64?: string;
    };
  }>('/api/kid/games/:slug/slots', async (req, reply) => {
    try {
      const pid = ctx.getSessionChildId();
      const slot = await ctx.gameSaveSlots.upsertSlot(pid, req.params.slug, req.body ?? {});
      const slots = await ctx.gameSaveSlots.listSlots(pid, req.params.slug);
      return { ok: true, slot, slots };
    } catch (err) {
      return reply.code(400).send({ ok: false, error: err instanceof Error ? err.message : 'Failed to save slot' });
    }
  });

  kidServer.delete<{ Params: { slug: string; slotId: string } }>(
    '/api/kid/games/:slug/slots/:slotId',
    async (req, reply) => {
      try {
        const pid = ctx.getSessionChildId();
        const deleted = await ctx.gameSaveSlots.deleteSlot(pid, req.params.slug, req.params.slotId);
        const slots = await ctx.gameSaveSlots.listSlots(pid, req.params.slug);
        return { ok: true, deleted, slots };
      } catch (err) {
        return reply.code(400).send({ ok: false, error: err instanceof Error ? err.message : 'Failed to delete slot' });
      }
    }
  );

  kidServer.get<{ Params: { slug: string; slotId: string } }>(
    '/api/kid/games/:slug/slots/:slotId/thumb',
    async (req, reply) => {
      try {
        const thumbPath = await ctx.gameSaveSlots.resolveThumbnailPath(
          ctx.getSessionChildId(),
          req.params.slug,
          req.params.slotId
        );
        if (!thumbPath) return reply.code(404).send({ ok: false, error: 'Thumbnail not found' });
        const data = await fs.readFile(thumbPath);
        reply.header('Content-Type', 'image/webp');
        reply.header('Cache-Control', 'no-cache');
        return reply.send(data);
      } catch {
        return reply.code(400).send({ ok: false, error: 'Invalid slot thumbnail request' });
      }
    }
  );

  // ---------------- Kid Controls ----------------
  kidServer.get<{ Querystring: { refresh?: string } }>('/api/kid/controls', async (req) => {
    if (req.query?.refresh === '1' || req.query?.refresh === 'true') {
      return ctx.systemControls.refreshFromSystem(true);
    }
    ctx.systemControls.refreshPowerState();
    return ctx.systemControls.getState();
  });

  kidServer.post<{
    Body?: { volumePercent?: number; delta?: number; muted?: boolean; toggleMute?: boolean };
  }>('/api/kid/controls/volume', async (req) => {
    const controls = await ctx.applyVolumeMutation(req.body ?? {});
    return { ok: true, controls };
  });

  kidServer.post<{
    Body?: {
      brightnessPercent?: number;
      delta?: number;
      keyboardBacklightPercent?: number;
      keyboardDelta?: number;
    };
  }>('/api/kid/controls/brightness', async (req) => {
    const controls = await ctx.applyBrightnessMutation(req.body ?? {});
    return { ok: true, controls };
  });

  kidServer.post<{ Body?: { pin?: string } }>('/api/kid/controls/parent-unlock', async (req, reply) => {
    if (!ctx.systemControls.verifyPin(req.body?.pin)) {
      return reply.code(403).send({ ok: false, error: 'Incorrect Parent PIN' });
    }
    return { ok: true };
  });

  kidServer.post<{ Body?: { pin?: string } }>('/api/kid/controls/wifi/scan', async (req, reply) => {
    if (!ctx.systemControls.verifyPin(req.body?.pin)) {
      return reply.code(403).send({ ok: false, error: 'Incorrect Parent PIN' });
    }
    const networks = await ctx.systemControls.scanWifi();
    return { ok: true, networks, controls: ctx.systemControls.getState() };
  });

  kidServer.post<{ Body?: { pin?: string; ssid?: string; password?: string } }>(
    '/api/kid/controls/wifi/connect',
    async (req, reply) => {
      if (!ctx.systemControls.verifyPin(req.body?.pin)) {
        return reply.code(403).send({ ok: false, error: 'Incorrect Parent PIN' });
      }
      const ssid = String(req.body?.ssid ?? '').trim();
      if (!ssid) return reply.code(400).send({ ok: false, error: 'Wi-Fi SSID is required' });
      const result = await ctx.systemControls.connectWifi(ssid, req.body?.password);
      if (!result.ok) {
        return reply.code(400).send({
          ok: false,
          error: result.error ?? 'Unable to connect to Wi-Fi network',
          controls: result.controls,
        });
      }
      ctx.bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls: result.controls });
      return { ok: true, controls: result.controls };
    }
  );

  kidServer.post<{ Body?: { pin?: string; enabled?: boolean } }>(
    '/api/kid/controls/wifi/toggle',
    async (req, reply) => {
      if (!ctx.systemControls.verifyPin(req.body?.pin)) {
        return reply.code(403).send({ ok: false, error: 'Incorrect Parent PIN' });
      }
      if (typeof req.body?.enabled !== 'boolean') {
        return reply.code(400).send({ ok: false, error: 'enabled boolean is required' });
      }
      const controls = await ctx.systemControls.toggleWifi(req.body.enabled);
      ctx.bridge.broadcastShellEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls });
      return { ok: true, controls };
    }
  );

  // ---------------- Kid Grokbot / Compass ----------------
  kidServer.get<{ Querystring: { threadId?: string } }>('/api/kid/grokbot/state', async (req) => {
    const threadId =
      typeof req.query?.threadId === 'string' && req.query.threadId.trim() ? req.query.threadId.trim() : undefined;
    return ctx.grokbotBridge.getKidState(threadId);
  });

  kidServer.post<{ Body: { title?: string } }>('/api/kid/grokbot/threads', async (req, reply) => {
    try {
      ctx.economy.recordHidActivity();
      const res = ctx.grokbotBridge.createThread(typeof req.body?.title === 'string' ? req.body.title : undefined);
      return { ok: true, ...res };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to start a new chat right now',
      });
    }
  });

  kidServer.patch<{ Params: { id: string }; Body: { title?: string } }>(
    '/api/kid/grokbot/threads/:id',
    async (req, reply) => {
      try {
        const res = ctx.grokbotBridge.renameThread(req.params.id, String(req.body?.title ?? ''));
        return { ok: true, ...res };
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to rename chat thread',
        });
      }
    }
  );

  kidServer.delete<{ Params: { id: string } }>('/api/kid/grokbot/threads/:id', async (req, reply) => {
    try {
      const res = ctx.grokbotBridge.deleteThread(req.params.id);
      return { ok: true, ...res };
    } catch (err) {
      return reply.code(400).send({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to delete chat thread',
      });
    }
  });

  kidServer.post<{ Body: { text?: string; artUrl?: string; artName?: string; threadId?: string; hintAttemptCount?: number } }>(
    '/api/kid/grokbot/send',
    async (req, reply) => {
      try {
        ctx.economy.recordHidActivity();
        const result = await ctx.grokbotBridge.sendKidMessage({
          text: typeof req.body?.text === 'string' ? req.body.text : '',
          artUrl: typeof req.body?.artUrl === 'string' ? req.body.artUrl : undefined,
          artName: typeof req.body?.artName === 'string' ? req.body.artName : undefined,
          threadId: typeof req.body?.threadId === 'string' ? req.body.threadId : undefined,
          hintAttemptCount:
            typeof req.body?.hintAttemptCount === 'number' && Number.isFinite(req.body.hintAttemptCount)
              ? req.body.hintAttemptCount
              : undefined,
        });
        try {
          const promptText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
          ctx.activityTracker.recordEvent({
            childId: ctx.getSessionChildId(),
            category: 'compass',
            action: 'compass_chat',
            title: 'Asked Compass',
            detail: promptText ? promptText.slice(0, 180) : 'Shared artwork with Compass',
            appSlug: 'ask-compass',
            metadata: { hasArt: Boolean(req.body?.artName || req.body?.artUrl) },
          });
        } catch {
          // Non-fatal
        }
        return result;
      } catch (err) {
        return reply.code(400).send({
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to send message right now',
          state: ctx.grokbotBridge.getKidState(
            typeof req.body?.threadId === 'string' ? req.body.threadId : undefined
          ),
        });
      }
    }
  );

  kidServer.post('/api/kid/grokbot/interrupt', async () => {
    const res = await ctx.grokbotBridge.interruptRun();
    return { ok: true, ...res };
  });

  kidServer.get<{ Params: { filename: string } }>('/media/grokbot/:filename', async (req, reply) => {
    const file = await ctx.staticMedia.serveGrokbotMediaFile(req.params.filename);
    if (!file) return reply.code(404).send({ ok: false, error: 'Buddy media not found' });
    reply.header('Content-Type', file.contentType);
    return reply.send(file.buffer);
  });

  // ---------------- Windows & Sway IPC ----------------
  kidServer.get('/api/kid/windows', async () => {
    const [windows, activeWorkspace] = await Promise.all([
      ctx.swayIpc.listExternalWindows(),
      ctx.swayIpc.getActiveWorkspace(),
    ]);
    return { windows, activeWorkspace };
  });

  kidServer.post<{ Body?: { slug?: string } }>('/api/kid/windows/launch', async (req, reply) => {
    const sessionChildId = ctx.getSessionChildId();
    const slug = String(req.body?.slug ?? '').trim();
    if (!slug) return reply.code(400).send({ ok: false, error: 'Missing slug' });
    const app = ctx.bridge.listApps().find((a) => a.slug === slug);
    if (!app) return reply.code(404).send({ ok: false, error: `App "${slug}" not found` });
    if (!appAllowed(ctx.sqlite, sessionChildId, slug)) {
      return reply.code(403).send({ ok: false, error: 'This app is turned off for this explorer' });
    }
    const launched = await ctx.swayIpc.launchExternalApp(app, sessionChildId);
    if (launched.pid > 0) ctx.economy.setActivePlayPid(app.slug, launched.pid);
    const windows = await ctx.swayIpc.listExternalWindows();
    const activeWorkspace = await ctx.swayIpc.getActiveWorkspace();
    ctx.bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace });
    ctx.recordSystemLog('sway', 'info', `Launched external app ${app.slug} (runner=${app.runner}, pid=${launched.pid})`);
    try {
      ctx.activityTracker.recordEvent({
        childId: sessionChildId,
        category: app.economyTier === 'play' ? 'game' : 'app',
        action: 'launched_app',
        title: app.economyTier === 'play' ? `Playing ${app.title}` : `Opened ${app.title}`,
        detail: `Runner: ${app.runner}`,
        appSlug: app.slug,
        metadata: { runner: app.runner, pid: launched.pid },
      });
    } catch {
      // Non-fatal
    }
    return { ok: true, runner: app.runner, pid: launched.pid, window: launched.window, windows, activeWorkspace };
  });

  kidServer.post<{ Body?: { id?: string; workspace?: number; slug?: string } }>(
    '/api/kid/windows/focus',
    async (req) => {
      await ctx.swayIpc.focusWindow({
        id: req.body?.id,
        slug: req.body?.slug,
        workspace: typeof req.body?.workspace === 'number' ? req.body.workspace : undefined,
      });
      const activeWorkspace = await ctx.swayIpc.getActiveWorkspace();
      const windows = await ctx.swayIpc.listExternalWindows();
      ctx.bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace });
      return { ok: true, activeWorkspace, windows };
    }
  );

  kidServer.post<{ Body?: { id?: string; pid?: number; slug?: string } }>(
    '/api/kid/windows/close',
    async (req) => {
      await ctx.swayIpc.closeExternalApp({
        id: req.body?.id,
        pid: typeof req.body?.pid === 'number' ? req.body.pid : undefined,
        slug: req.body?.slug,
      });
      const activeWorkspace = await ctx.swayIpc.getActiveWorkspace();
      const windows = await ctx.swayIpc.listExternalWindows();
      ctx.bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace });
      return { ok: true, activeWorkspace, windows };
    }
  );

  kidServer.post('/api/kid/windows/home', async () => {
    if (ctx.grokbotSession.getActiveAuthMode() === 'local_display' || ctx.swayIpc.getCachedActiveWorkspace() === 9) {
      await ctx.grokbotSession.stopAuth({ forceLocalCleanup: true });
    }
    await ctx.swayIpc.returnHome();
    const windows = await ctx.swayIpc.listExternalWindows();
    ctx.bridge.broadcastShellEvent({ type: 'WINDOWS_UPDATED', windows, activeWorkspace: 1 });
    return { ok: true, activeWorkspace: 1 };
  });

  // ---------------- Dictation ----------------
  kidServer.get('/api/kid/dictation/state', async () => ctx.dictationService.getState());

  kidServer.post<{ Body?: { target?: 'dom' | 'wayland' } }>('/api/kid/dictation/start', async () => {
    const state = await ctx.dictationService.startManualListening();
    return { ok: true, dictation: state, state };
  });

  kidServer.post('/api/kid/dictation/stop', async () => {
    const state = await ctx.dictationService.stopManualListening();
    const last = ctx.dictationService.getLastSessionResult();
    return { ok: true, text: last.text, transcriptId: last.transcriptId, dictation: state, state };
  });

  kidServer.post('/api/kid/dictation/toggle', async () => {
    const cur = ctx.dictationService.getState();
    if (cur.status === 'listening') {
      const state = await ctx.dictationService.stopManualListening();
      const last = ctx.dictationService.getLastSessionResult();
      return { ok: true, text: last.text, transcriptId: last.transcriptId, dictation: state, state };
    }
    const state = await ctx.dictationService.startManualListening();
    return { ok: true, dictation: state, state };
  });

  kidServer.post<{
    Body?: { audioBase64?: string; mimeType?: string; inject?: boolean; target?: 'dom' | 'wayland' };
  }>('/api/kid/dictation/audio', async (req, reply) => {
    const b64 = String(req.body?.audioBase64 ?? '').trim();
    if (!b64) return reply.code(400).send({ ok: false, error: 'Missing audioBase64' });
    const cleaned = b64.includes(',') ? b64.split(',').pop()! : b64;
    const buf = Buffer.from(cleaned, 'base64');
    const res = await ctx.dictationService.transcribeAudioBuffer(buf, req.body?.mimeType, {
      inject: Boolean(req.body?.inject),
      target: req.body?.target,
    });
    const state = ctx.dictationService.getState();
    return {
      ok: res.ok,
      text: res.text,
      transcriptId: res.transcriptId,
      peakRms: res.peakRms,
      dictation: state,
      state,
      error: res.error,
    };
  });

  // ---------------- Kid Printers ----------------
  kidServer.get('/api/kid/printers/status', async () => {
    const status = await ctx.printerService.getStatus();
    const ready = status.cupsActive && (status.defaultPrinter !== null || status.printers.length > 0);
    return { ok: true, ready, defaultPrinter: status.defaultPrinter, cupsActive: status.cupsActive };
  });

  kidServer.post<{ Params: { id: string } }>('/api/kid/print/worksheet/:id', async (req, reply) => {
    const childId = ctx.getSessionChildId();
    const ws = getWorksheetKidSafe(ctx.sqlite, req.params.id);
    if (!ws || ws.childId !== childId) {
      return reply.code(404).send({ ok: false, error: 'Worksheet not found' });
    }

    const recentKidPrints = ctx.activityTracker.countRecentEvents(
      childId,
      'print',
      'kid_print_worksheet',
      60 * 60 * 1000
    );
    if (recentKidPrints >= KID_PRINT_MAX_PER_HOUR) {
      return reply.code(429).send({
        ok: false,
        error: `Print limit reached (max ${KID_PRINT_MAX_PER_HOUR} worksheets per hour). Ask a grown-up for more copies.`,
      });
    }

    // STRICTLY ZERO answer keys for kid printouts!
    const compiled = await ctx.worksheetService.compilePrintablePdf(req.params.id, false);
    if (!compiled) {
      return reply.code(404).send({ ok: false, error: 'Worksheet PDF is not ready to print' });
    }

    const printRes = await ctx.printerService.printPdfBuffer(compiled.pdfBytes, { title: ws.title, copies: 1 });
    if (!printRes.ok) {
      return reply.code(503).send({
        ok: false,
        error: printRes.error || 'Could not send worksheet to printer',
        printer: printRes.printer,
      });
    }

    ctx.activityTracker.recordEvent({
      childId,
      category: 'print',
      action: 'kid_print_worksheet',
      title: `Printed ${ws.title}`,
      detail: printRes.printer ? `Sent to ${printRes.printer}` : 'Sent to default printer',
      appSlug: 'xplore-preview',
      metadata: { worksheetId: ws.id, jobId: printRes.jobId, printer: printRes.printer, includeKey: false },
    });

    return { ok: true, jobId: printRes.jobId, printer: printRes.printer };
  });
}
