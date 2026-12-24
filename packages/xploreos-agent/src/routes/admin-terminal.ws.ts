import type { FastifyInstance } from 'fastify';
import { verifySessionToken } from '../services/admin-auth.js';
import {
  normalizeTerminalMode,
  PARENT_TERMINAL_WS_PATH,
  sanitizeTerminalDims,
} from '../services/parent-terminal.js';
import { readAdminRequestToken, type AgentRouteContext } from './context.js';

export function registerAdminTerminalWsRoute(adminServer: FastifyInstance, ctx: AgentRouteContext): void {
  adminServer.get(PARENT_TERMINAL_WS_PATH, { websocket: true }, (socket, req) => {
    const token = readAdminRequestToken(req, true);
    if (!verifySessionToken(token, ctx.adminSessionSecret)) {
      try {
        socket.close(4401, 'Parent sign-in required');
      } catch {
        // Ignore close errors
      }
      return;
    }

    let mode = normalizeTerminalMode('gbot');
    let dims = sanitizeTerminalDims(undefined, undefined);
    try {
      const parsedUrl = new URL(req.url, 'https://localhost');
      mode = normalizeTerminalMode(parsedUrl.searchParams.get('mode'));
      dims = sanitizeTerminalDims(
        parsedUrl.searchParams.get('cols'),
        parsedUrl.searchParams.get('rows')
      );
    } catch {
      // Use defaults
    }

    ctx.parentTerminal.attachSession(socket as never, {
      mode,
      cols: dims.cols,
      rows: dims.rows,
      remoteAddress: req.ip,
    });
  });
}
