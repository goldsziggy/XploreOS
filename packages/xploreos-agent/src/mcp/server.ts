import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { EarnedPlayEngine } from '../services/economy.js';
import {
  registerCoreMcpResources,
  type DeviceStatusSnapshot,
  type TelemetrySummarySnapshot,
  type XploreOsStateBridge,
} from './audit-logger.js';
import { registerKidTutorMcpTools } from './plane-kid-tutor.js';
import { registerParentStoreMcpPlane } from './plane-parent-store.js';

export type { DeviceStatusSnapshot, TelemetrySummarySnapshot, XploreOsStateBridge };
export { getRecentMcpAudits, recordMcpAudit, type McpAuditEntry } from './audit-logger.js';

export function createXploreOsMcpServer(
  bridge: XploreOsStateBridge,
  economy: EarnedPlayEngine
): McpServer {
  const mcp = new McpServer({ name: 'xploreos-control-plane', version: '0.2.0' });

  registerCoreMcpResources(mcp, bridge);
  registerKidTutorMcpTools(mcp, bridge, economy);
  registerParentStoreMcpPlane(mcp, bridge);

  return mcp;
}
