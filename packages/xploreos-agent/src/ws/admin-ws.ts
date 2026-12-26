import type { FastifyInstance } from 'fastify';
import net from 'node:net';
import { readAdminRequestToken, type AgentRouteContext, type WsClientLike } from '../routes/context.js';
import { verifySessionToken } from '../services/admin-auth.js';

const WS_HEARTBEAT_INTERVAL_MS = 30_000;
const AUTH_VNC_HIGH_WATER_BYTES = 1_048_576;
const AUTH_VNC_LOW_WATER_BYTES = 262_144;

export function registerAdminWebSocketRoutes(adminServer: FastifyInstance, ctx: AgentRouteContext): void {
  const aliveSockets = new WeakSet<object>();

  const heartbeatTimer = setInterval(() => {
    for (const client of ctx.adminWsClients) {
      if (typeof client.ping !== 'function') continue;
      if (!aliveSockets.has(client)) {
        ctx.adminWsClients.delete(client);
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
        ctx.adminWsClients.delete(client);
      }
    }
  }, WS_HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref?.();

  adminServer.addHook('onClose', async () => {
    clearInterval(heartbeatTimer);
  });

  adminServer.get('/ws/admin', { websocket: true }, (socket, req) => {
    const token = readAdminRequestToken(req, true);
    if (!verifySessionToken(token, ctx.adminSessionSecret)) {
      try {
        socket.close(4401, 'Parent sign-in required');
      } catch {
        // Ignore close errors
      }
      return;
    }
    const wsClient = socket as unknown as WsClientLike;
    aliveSockets.add(wsClient);
    ctx.adminWsClients.add(wsClient);
    socket.on('pong', () => aliveSockets.add(wsClient));
    socket.on('message', () => aliveSockets.add(wsClient));
    socket.on('close', () => ctx.adminWsClients.delete(wsClient));
    socket.on('error', () => ctx.adminWsClients.delete(wsClient));
  });

  adminServer.get('/ws/admin/grokbot-auth', { websocket: true }, (socket, req) => {
    const token = readAdminRequestToken(req, true);
    if (!verifySessionToken(token, ctx.adminSessionSecret)) {
      try {
        socket.close(4401, 'Parent sign-in required');
      } catch {
        // Ignore close errors
      }
      return;
    }

    const target = ctx.grokbotSession.getVncTarget();
    if (!target) {
      try {
        socket.close(4409, 'Auth stream not active');
      } catch {
        // Ignore close errors
      }
      return;
    }

    const tcp = net.createConnection({ host: target.host, port: target.port });
    let closed = false;
    let tcpPaused = false;
    let socketAlive = true;

    const authHeartbeatTimer = setInterval(() => {
      if (closed) return;
      if (!socketAlive) {
        cleanup(1001, 'Heartbeat timeout');
        return;
      }
      socketAlive = false;
      try {
        if (socket.readyState === 1 && typeof socket.ping === 'function') {
          socket.ping();
        }
      } catch {
        cleanup(1011, 'WebSocket ping error');
      }
    }, WS_HEARTBEAT_INTERVAL_MS);
    authHeartbeatTimer.unref?.();

    const maybeResumeTcp = () => {
      if (closed || !tcpPaused || tcp.destroyed) return;
      if ((socket.bufferedAmount ?? 0) <= AUTH_VNC_LOW_WATER_BYTES) {
        tcpPaused = false;
        tcp.resume();
      }
    };

    const rawUnderlyingSocket = (socket as unknown as { _socket?: net.Socket })._socket;
    rawUnderlyingSocket?.on?.('drain', maybeResumeTcp);
    (socket as unknown as { on: (ev: string, cb: () => void) => void }).on('drain', maybeResumeTcp);

    const cleanup = (wsCode?: number, wsReason?: string) => {
      if (closed) return;
      closed = true;
      clearInterval(authHeartbeatTimer);
      rawUnderlyingSocket?.removeListener?.('drain', maybeResumeTcp);
      try {
        if (!tcp.destroyed) tcp.destroy();
      } catch {
        // Ignore TCP teardown errors
      }
      try {
        if (socket.readyState === 1 || socket.readyState === 0) {
          socket.close(wsCode ?? 1000, wsReason ?? 'Auth stream closed');
        }
      } catch {
        // Ignore WS teardown errors
      }
    };

    socket.on('pong', () => {
      socketAlive = true;
    });

    tcp.on('data', (chunk: Buffer) => {
      if (closed) return;
      try {
        if (socket.readyState === 1) {
          socket.send(chunk, () => {
            maybeResumeTcp();
          });
          if (!tcpPaused && (socket.bufferedAmount ?? 0) > AUTH_VNC_HIGH_WATER_BYTES) {
            tcpPaused = true;
            tcp.pause();
          }
        }
      } catch {
        cleanup(1011, 'WebSocket send error');
      }
    });

    tcp.on('error', () => cleanup(1011, 'Auth display stream unavailable'));
    tcp.on('close', () => cleanup(1000, 'Auth display stream ended'));

    socket.on('message', (data: Buffer | ArrayBuffer | Buffer[] | string) => {
      socketAlive = true;
      if (closed || tcp.destroyed) return;
      try {
        let buf: Buffer;
        if (Buffer.isBuffer(data)) buf = data;
        else if (Array.isArray(data)) buf = Buffer.concat(data);
        else if (data instanceof ArrayBuffer) buf = Buffer.from(data);
        else buf = Buffer.from(String(data));
        tcp.write(buf);
      } catch {
        cleanup(1011, 'TCP write error');
      }
    });

    socket.on('close', () => cleanup());
    socket.on('error', () => cleanup());
  });
}
