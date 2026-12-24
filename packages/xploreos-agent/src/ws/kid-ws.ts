import type { FastifyInstance } from 'fastify';
import type { AgentRouteContext } from '../routes/context.js';

export function registerKidWebSocketRoutes(kidServer: FastifyInstance, ctx: AgentRouteContext): void {
  const registerKidWsClient = (socket: {
    send: (payload: string) => void;
    readyState?: number;
    on: (event: string, listener: () => void) => void;
  }) => {
    ctx.wsClients.add(socket);
    socket.on('close', () => ctx.wsClients.delete(socket));
    socket.on('error', () => ctx.wsClients.delete(socket));
  };

  kidServer.get('/ws', { websocket: true }, registerKidWsClient);
  kidServer.get('/ws/kid', { websocket: true }, registerKidWsClient);
}
