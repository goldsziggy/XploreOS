import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { eq, sql } from 'drizzle-orm';
import crypto from 'node:crypto';
import * as schema from './db/schema.js';
import { EarnedPlayEngine } from './services/economy.js';
import { ChrootedDeskFs } from './services/desk-fs.js';
import { createXploreOsMcpServer, type XploreOsStateBridge } from './mcp/server.js';
import { BUNDLED_STARTER_GAMES } from './starter-seed.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

const sqlite = new Database(process.env.XPLOREOS_DB_PATH ?? './xploreos-dev.sqlite');
const db = drizzle(sqlite, { schema });

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS apps (slug TEXT PRIMARY KEY, title TEXT NOT NULL, runner TEXT NOT NULL, economy_tier TEXT NOT NULL, visible INTEGER NOT NULL DEFAULT 1, earn_coins_per_15m INTEGER NOT NULL DEFAULT 0, daily_earn_cap INTEGER NOT NULL DEFAULT 60, unlock_cost_coins INTEGER NOT NULL DEFAULT 0, session_block_minutes INTEGER NOT NULL DEFAULT 15, manifest_json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS coin_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, delta INTEGER NOT NULL, reason_type TEXT NOT NULL, app_slug TEXT, note TEXT, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS mail_messages (id TEXT PRIMARY KEY, direction TEXT NOT NULL, status TEXT NOT NULL, contact_id TEXT, raw_sender_address TEXT NOT NULL, subject_plain TEXT NOT NULL, body_sanitized_plain TEXT NOT NULL, attachments_json TEXT NOT NULL DEFAULT '[]', reward_coins INTEGER NOT NULL DEFAULT 0, read_by_kid INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
`);

for (const g of BUNDLED_STARTER_GAMES) {
  db.insert(schema.apps).values({
    slug: g.slug, title: g.title, runner: g.runner, economyTier: g.economyTier, visible: true,
    earnCoinsPer15Min: g.earnCoinsPer15Min, unlockCostCoins: g.unlockCostCoins, manifestJson: JSON.stringify(g),
  }).onConflictDoNothing().run();
}

const economy = new EarnedPlayEngine();
const deskFs = new ChrootedDeskFs(process.env.XPLOREOS_DESK_ROOT ?? './dev-kid-desk', process.env.XPLOREOS_BACKUP_ROOT ?? './dev-xploreos-backups');
await deskFs.init();

const wsClients = new Set<{ send: (payload: string) => void }>();

const bridge: XploreOsStateBridge = {
  getPiggyBankBalance() {
    const row = db.select({ total: sql<number>`45 + COALESCE(SUM(${schema.coinLedger.delta}), 0)` }).from(schema.coinLedger).get();
    return row?.total ?? 45;
  },
  addLedgerEntry(delta, reasonType, note) {
    db.insert(schema.coinLedger).values({ delta, reasonType, note, createdAt: new Date() }).run();
    return this.getPiggyBankBalance();
  },
  listApps() { return db.select().from(schema.apps).all(); },
  upsertWebApp(input) {
    db.insert(schema.apps).values({
      slug: input.slug, title: input.title, runner: 'webapp', economyTier: input.economyTier, visible: true,
      earnCoinsPer15Min: input.earnCoinsPer15Min, unlockCostCoins: input.unlockCostCoins, manifestJson: JSON.stringify(input),
    }).onConflictDoUpdate({
      target: schema.apps.slug,
      set: { title: input.title, economyTier: input.economyTier, earnCoinsPer15Min: input.earnCoinsPer15Min, unlockCostCoins: input.unlockCostCoins, manifestJson: JSON.stringify(input) },
    }).run();
  },
  setAppVisibility(slug, visible) { db.update(schema.apps).set({ visible }).where(eq(schema.apps.slug, slug)).run(); },
  deliverParentPostcard(fromName, subject, body, rewardCoins) {
    db.insert(schema.mailMessages).values({
      id: crypto.randomUUID(), direction: 'inbound', status: 'delivered', contactId: fromName.toLowerCase(),
      rawSenderAddress: 'parent@xploreos.local', subjectPlain: subject, bodySanitizedPlain: body, rewardCoins, createdAt: new Date(),
    }).run();
  },
  broadcastShellEvent(event) {
    const msg = JSON.stringify(event);
    for (const c of wsClients) c.send(msg);
  },
};

const mcpServer = createXploreOsMcpServer(bridge, economy);
const kidServer = Fastify();
await kidServer.register(cors);
await kidServer.register(websocket);

kidServer.get('/ws', { websocket: true }, (socket) => {
  wsClients.add(socket);
  socket.on('close', () => wsClients.delete(socket));
});

kidServer.post<{ Body: { slug: string; coins?: number; label?: string } }>('/api/kid/milestone', async (req) => {
  const delta = Math.min(25, Math.max(1, req.body.coins ?? 15));
  const balance = bridge.addLedgerEntry(delta, 'LEARN_MILESTONE', `${req.body.slug}: ${req.body.label ?? 'Completed'}`);
  bridge.broadcastShellEvent({ type: 'COINS_UPDATED', balance, delta, note: req.body.label });
  return { ok: true, balance };
});

kidServer.post<{ Body: { folder: 'My Stories' | 'School'; filename: string; content: string } }>('/api/kid/story/save', async (req) => {
  const savedName = await deskFs.saveStoryDoc(req.body.folder, req.body.filename, req.body.content);
  const evalResult = economy.evaluateStoryForAuthorBonus(req.body.content);
  let balance = bridge.getPiggyBankBalance();
  if (evalResult.qualified) balance = bridge.addLedgerEntry(10, 'STORY_AUTHOR_BONUS', `Wrote ${savedName}`);
  return { savedName, authorBonusAwarded: evalResult.qualified, balance };
});

kidServer.post<{ Body: { text: string } }>('/api/kid/tts', async (req) => { economy.speakOfflineTts(req.body.text); return { ok: true }; });

const adminServer = Fastify();
await adminServer.register(cors);
adminServer.post('/mcp', async (req, reply) => {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  reply.raw.on('close', () => transport.close());
  await mcpServer.connect(transport);
  await transport.handleRequest(req.raw, reply.raw, req.body);
});

await kidServer.listen({ host: '127.0.0.1', port: 4000 });
await adminServer.listen({ host: '0.0.0.0', port: 8443 });
