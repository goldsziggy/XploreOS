import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  GrokbotAvatarColorSchema,
  GrokbotAvatarShapeSchema,
  type GrokbotSkill,
} from '@xploreos/shared';
import {
  errorToolResult,
  recordMcpAudit,
  textToolResult,
  type XploreOsStateBridge,
} from './audit-logger.js';

export function registerParentStoreMcpPlane(mcp: McpServer, bridge: XploreOsStateBridge): void {
  // 12. system_control
  mcp.tool(
    'system_control',
    'Execute safe XploreOS appliance control actions (status, sleep, lock_screen, sync_chromium_policy, prune_backups, reload_catalog)',
    {
      action: z.enum([
        'status',
        'sleep',
        'lock_screen',
        'sync_chromium_policy',
        'prune_backups',
        'reload_catalog',
      ]),
    },
    async ({ action }) => {
      const result = await bridge.runSystemControl(action);
      recordMcpAudit({ toolName: 'system_control', plane: 'parent_store', ok: true, summary: action });
      return textToolResult(JSON.stringify({ action, ...result }, null, 2));
    }
  );

  // 13. configure_grokbot_buddy
  mcp.tool(
    'configure_grokbot_buddy',
    'Configure the single-bot Grok Bot AI Buddy pinned for the child (mode, allowedAgentId, displayName, economyTier, hourly cap, curiosity coin bonus, and cloud hardening checklist)',
    {
      enabled: z.boolean().optional(),
      mode: z.enum(['live', 'mock']).optional(),
      allowedAgentId: z.string().min(1).max(128).optional(),
      displayName: z.string().min(1).max(48).optional(),
      avatarUrl: z.string().min(1).optional(),
      economyTier: z.enum(['learn', 'create']).optional(),
      maxMessagesPerHour: z.number().int().positive().max(120).optional(),
      earnCoinsPerQuest: z.number().int().nonnegative().max(25).optional(),
      cloudHardeningChecklist: z
        .object({
          noVaultPayments: z.boolean().optional(),
          noPersonalConnectors: z.boolean().optional(),
          noLocalExec: z.boolean().optional(),
          kidSafePrompt: z.boolean().optional(),
        })
        .optional(),
    },
    async (input) => {
      const updated = await bridge.updateGrokbotConfig(input);
      recordMcpAudit({ toolName: 'configure_grokbot_buddy', plane: 'parent_store', ok: true });
      return textToolResult(JSON.stringify({ ok: true, config: updated }, null, 2));
    }
  );

  // 14. get_grokbot_transcript
  mcp.tool(
    'get_grokbot_transcript',
    'Read the CDR-sanitized conversation transcript and current single-bot configuration for the child AI Buddy',
    {
      limit: z.number().int().positive().max(200).default(40),
    },
    async ({ limit }) => {
      const messages = bridge.getGrokbotTranscript(limit);
      return textToolResult(
        JSON.stringify({ config: bridge.getGrokbotConfig(), messageCount: messages.length, messages }, null, 2)
      );
    }
  );

  // 15. set_grokbot_enabled
  mcp.tool(
    'set_grokbot_enabled',
    'Instantly enable or pause the child AI Buddy on XploreOS',
    { enabled: z.boolean() },
    async ({ enabled }) => {
      const updated = await bridge.updateGrokbotConfig({ enabled });
      recordMcpAudit({ toolName: 'set_grokbot_enabled', plane: 'parent_store', ok: true, summary: String(enabled) });
      return textToolResult(
        `AI Buddy "${updated.displayName}" is now ${updated.enabled ? 'ENABLED' : 'PAUSED'} (mode=${updated.mode}, pinned=${updated.allowedAgentId}).`
      );
    }
  );

  // 16. set_device_controls
  mcp.tool(
    'set_device_controls',
    'Adjust XploreOS hardware device controls: volume (clamped to Parent maxVolumePercent ceiling), mute, display brightness (clamped 15-100%), keyboard backlight (0-100%), or Wi-Fi radio',
    {
      volumePercent: z.number().int().min(0).max(100).optional(),
      muted: z.boolean().optional(),
      brightnessPercent: z.number().int().min(0).max(100).optional(),
      keyboardBacklightPercent: z.number().int().min(0).max(100).optional(),
      wifiEnabled: z.boolean().optional(),
    },
    async (input) => {
      const controls = await bridge.setDeviceControls(input);
      return textToolResult(JSON.stringify({ ok: true, controls }, null, 2));
    }
  );

  // 17. master_override
  mcp.tool(
    'master_override',
    'Parent master override: clear all locks, toggle Free Explore Mode, override bedtime, or unlock Play-tier apps immediately',
    {
      action: z.enum(['clear_all_locks', 'set_free_explore', 'override_bedtime', 'unlock_app']),
      enabled: z.boolean().optional(),
      overrideMinutes: z.number().int().min(0).max(720).optional(),
      slug: z.string().optional(),
      durationMinutes: z.number().int().min(1).max(480).optional(),
      profileId: z.string().optional(),
    },
    async (input) => {
      if (input.action === 'clear_all_locks' && bridge.clearAllLocks) {
        const res = await bridge.clearAllLocks(input.profileId);
        return textToolResult(JSON.stringify({ ok: true, ...res }, null, 2));
      }
      if (input.action === 'set_free_explore' && bridge.setFreeExploreMode) {
        const res = bridge.setFreeExploreMode(Boolean(input.enabled));
        return textToolResult(JSON.stringify({ ok: true, ...res }, null, 2));
      }
      if (input.action === 'override_bedtime' && bridge.setBedtimeOverride) {
        const res = bridge.setBedtimeOverride(input.overrideMinutes ?? 120);
        return textToolResult(JSON.stringify({ ok: true, ...res }, null, 2));
      }
      if (input.action === 'unlock_app' && bridge.unlockAppOverride) {
        const res = bridge.unlockAppOverride(input.slug ?? '*', input.durationMinutes ?? 60);
        return textToolResult(JSON.stringify({ ok: true, ...res }, null, 2));
      }
      return textToolResult(JSON.stringify({ ok: false, error: 'Unsupported override action' }));
    }
  );

  // 18. list_grokbot_agents
  mcp.tool(
    'list_grokbot_agents',
    'List available Grok Bot AI companions (and optionally shared skills) along with the household default and active companion for a child profile',
    {
      profileId: z.string().optional(),
      includeSkills: z.boolean().optional(),
    },
    async ({ profileId, includeSkills }) => {
      if (!bridge.listGrokbotAgents) {
        return errorToolResult('Grok Bot companion listing is not configured on this device.');
      }
      try {
        const result = await bridge.listGrokbotAgents(profileId);
        let skills: GrokbotSkill[] | undefined;
        if (includeSkills && bridge.listGrokbotSkills) {
          const skillRes = await bridge.listGrokbotSkills().catch(() => null);
          if (skillRes) skills = skillRes.skills;
        }
        return textToolResult(
          JSON.stringify({ ok: true, ...result, ...(skills !== undefined ? { skills } : {}) }, null, 2)
        );
      } catch (err) {
        return errorToolResult(err instanceof Error ? err.message : 'Failed to list Grok Bot companions');
      }
    }
  );

  // 19. select_grokbot_companion
  mcp.tool(
    'select_grokbot_companion',
    'Pin a Grok Bot AI companion as the household default, assign a specific companion to a child profile, or clear a child custom override',
    {
      agentId: z.string().max(128).optional(),
      profileId: z.string().optional(),
      displayName: z.string().min(1).max(48).optional(),
      setAsDefault: z.boolean().optional(),
      clearCustom: z.boolean().optional(),
    },
    async (input) => {
      if (!bridge.assignGrokbotBot) {
        return errorToolResult('Grok Bot companion assignment is not configured on this device.');
      }
      try {
        const result = await bridge.assignGrokbotBot(input);
        return textToolResult(JSON.stringify({ ok: true, ...result }, null, 2));
      } catch (err) {
        return errorToolResult(err instanceof Error ? err.message : 'Failed to assign Grok Bot companion');
      }
    }
  );

  // 20. create_grokbot_bot
  mcp.tool(
    'create_grokbot_bot',
    'Create a new Grok Bot AI companion with custom name, title, instructions (description), avatar shape and color, and optionally assign it immediately',
    {
      name: z.string().min(1).max(64),
      title: z.string().max(80).optional(),
      description: z.string().max(2000).optional(),
      avatarShape: GrokbotAvatarShapeSchema.optional(),
      avatarColor: GrokbotAvatarColorSchema.optional(),
      assignToProfileId: z.string().optional(),
      setAsDefault: z.boolean().optional(),
    },
    async (input) => {
      if (!bridge.createGrokbotBot) {
        return errorToolResult('Grok Bot companion creation is not configured on this device.');
      }
      try {
        const result = await bridge.createGrokbotBot(input);
        return textToolResult(JSON.stringify({ ok: true, ...result }, null, 2));
      } catch (err) {
        return errorToolResult(err instanceof Error ? err.message : 'Failed to create Grok Bot companion');
      }
    }
  );

  // PLANE B CURRICULUM STORE & 41-WEEK PLANNER (`mcp:parent_store`)
  mcp.resource('curriculum-plan', 'xploreos://curriculum/plan', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify(bridge.curriculum ? bridge.curriculum.getPlan() : { configured: false }, null, 2),
      },
    ],
  }));

  const runParentCurriculumTool = async (
    toolName: string,
    profileId: string | undefined,
    args: Record<string, unknown>
  ) => {
    if (!bridge.curriculum) {
      return errorToolResult('Curriculum store is not configured on this Device.');
    }
    try {
      const res = await bridge.curriculum.propose({ profileId, toolName, args });
      recordMcpAudit({ toolName, plane: 'parent_store', ok: res.ok });
      if (!res.ok) return errorToolResult(res.error ?? `Failed to run ${toolName}`);
      return textToolResult(JSON.stringify(res, null, 2));
    } catch (err) {
      return errorToolResult(err instanceof Error ? err.message : `Failed to run ${toolName}`);
    }
  };

  mcp.tool(
    'store.search_catalog',
    'Search the XploreOS Curriculum Store kits and courses by subject, grade band, or keyword',
    {
      profileId: z.string().optional(),
      q: z.string().optional(),
      subject: z.string().optional(),
      grade: z.string().optional(),
    },
    async ({ profileId, q, subject, grade }) =>
      runParentCurriculumTool('store.search_catalog', profileId, { q, subject, grade })
  );

  mcp.tool(
    'store.enroll',
    'Stage enrolling a child in a curriculum kit, catalog course, or custom physical book/kit (requires parent Apply)',
    {
      profileId: z.string().optional(),
      kitId: z.string().optional(),
      courseId: z.string().optional(),
      title: z.string().optional(),
      weeklyPace: z.number().nonnegative().optional(),
      weekdays: z.array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri'])).optional(),
      rewardCoins: z.number().int().min(0).max(25).optional(),
      startDate: z.string().optional(),
      breakWeeks: z.array(z.number().int().positive()).optional(),
      customCourse: z
        .object({
          title: z.string().min(1),
          subject: z.string().optional(),
          totalUnits: z.number().int().positive().nullable().optional(),
          unitLabel: z.string().optional(),
          weeklyPace: z.number().nonnegative().optional(),
          weekdays: z.array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri'])).optional(),
        })
        .optional(),
    },
    async ({ profileId, ...args }) => runParentCurriculumTool('store.enroll', profileId, args)
  );

  mcp.tool(
    'store.unenroll',
    'Stage removing an enrolled course from a child plan (requires parent Apply)',
    {
      profileId: z.string().optional(),
      enrollmentId: z.string().optional(),
      courseId: z.string().optional(),
      title: z.string().optional(),
    },
    async ({ profileId, ...args }) => runParentCurriculumTool('store.unenroll', profileId, args)
  );

  mcp.tool(
    'store.parse_curriculum_plan',
    'Parse a Timberdoodle Scheduler PDF (base64 or bundled fixture) and stage a 41-week import proposal (requires parent Apply)',
    {
      profileId: z.string().optional(),
      filename: z.string().optional(),
      pdfBase64: z.string().optional(),
    },
    async ({ profileId, ...args }) => runParentCurriculumTool('store.parse_curriculum_plan', profileId, args)
  );

  mcp.tool(
    'schedule.set_break',
    'Stage toggling one or more academic weeks as break weeks and reflowing finite courses (requires parent Apply)',
    {
      profileId: z.string().optional(),
      weekNumber: z.number().int().min(1).max(60).optional(),
      weeks: z.array(z.number().int().min(1).max(60)).optional(),
      isBreakWeek: z.boolean().default(true),
      reason: z.string().optional(),
    },
    async ({ profileId, ...args }) => runParentCurriculumTool('schedule.set_break', profileId, args)
  );

  mcp.tool(
    'schedule.balance_days',
    'Stage rebalancing flexible courses across Monday–Friday to smooth heavy weekdays (requires parent Apply)',
    { profileId: z.string().optional() },
    async ({ profileId }) => runParentCurriculumTool('schedule.balance_days', profileId, {})
  );

  mcp.tool(
    'schedule.queue_projects',
    'Stage reordering sequential Friday craft projects in the project slot (requires parent Apply)',
    {
      profileId: z.string().optional(),
      order: z.array(z.string().min(1)).min(1),
    },
    async ({ profileId, order }) => runParentCurriculumTool('schedule.queue_projects', profileId, { order })
  );

  mcp.tool(
    'curriculum.analyze_telemetry',
    'Analyze a child profile pacing telemetry across active courses and weekday load',
    { profileId: z.string().optional() },
    async ({ profileId }) => runParentCurriculumTool('curriculum.analyze_telemetry', profileId, {})
  );
}
