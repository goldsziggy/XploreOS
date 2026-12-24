import type { FastifyInstance } from 'fastify';
import net from 'node:net';
import { readAdminRequestToken, type AgentRouteContext } from '../routes/context.js';
import { verifySessionToken } from '../services/admin-auth.js';

export function registerAdminWebSocketRoutes(adminServer: FastifyInstance, ctx: AgentRouteContext): void {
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
    ctx.adminWsClients.add(socket);
    socket.on('close', () => ctx.adminWsClients.delete(socket));
    socket.on('error', () => ctx.adminWsClients.delete(socket));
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

    const cleanup = (wsCode?: number, wsReason?: string) => {
      if (closed) return;
      closed = true;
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

    tcp.on('data', (chunk: Buffer) => {
      if (closed) return;
      try {
        if (socket.readyState === 1) socket.send(chunk);
      } catch {
        cleanup(1011, 'WebSocket send error');
      }
    });

    tcp.on('error', () => cleanup(1011, 'Auth display stream unavailable'));
    tcp.on('close', () => cleanup(1000, 'Auth display stream ended'));

    socket.on('message', (data: Buffer | ArrayBuffer | Buffer[] | string) => {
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
