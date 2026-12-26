import type { FastifyInstance } from 'fastify';
import type { AgentRouteContext, WsClientLike } from '../routes/context.js';

const WS_HEARTBEAT_INTERVAL_MS = 30_000;

export function registerKidWebSocketRoutes(kidServer: FastifyInstance, ctx: AgentRouteContext): void {
  const aliveSockets = new WeakSet<WsClientLike>();

  const heartbeatTimer = setInterval(() => {
    for (const client of ctx.wsClients) {
      if (typeof client.ping !== 'function') continue;
      if (!aliveSockets.has(client)) {
        ctx.wsClients.delete(client);
        try {
          if (typeof client.terminate === 'function') client.terminate();
          else client.close?.(1001, 'Heartbeat timeout');
        } catch {
          // Ignore dead socket teardown errors
        }
        continue;
      }
      aliveSockets.delete(client);
      try {
        if (client.readyState === undefined || client.readyState === 1) {
          client.ping();
        }
      } catch {
        ctx.wsClients.delete(client);
      }
    }
  }, WS_HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref?.();

  kidServer.addHook('onClose', async () => {
    clearInterval(heartbeatTimer);
  });

  const registerKidWsClient = (socket: WsClientLike & { on: (event: string, listener: () => void) => void }) => {
    aliveSockets.add(socket);
    ctx.wsClients.add(socket);
    socket.on('pong', () => aliveSockets.add(socket));
    socket.on('message', () => aliveSockets.add(socket));
    socket.on('close', () => ctx.wsClients.delete(socket));
    socket.on('error', () => ctx.wsClients.delete(socket));
  };

  kidServer.get('/ws', { websocket: true }, registerKidWsClient);
  kidServer.get('/ws/kid', { websocket: true }, registerKidWsClient);
}
