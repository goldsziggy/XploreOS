import { executeCompassDemoTurn } from '../demo-compass-mcp.ts';
import type { DemoStoreState } from '../demo-types.ts';
import {
  awardCoins,
  commitDemoState,
  getActiveChild,
  jsonResponse,
  readJsonBody,
} from '../sandbox-helpers.ts';

export async function handleAdminCompassRoute(
  state: DemoStoreState,
  method: string,
  pathname: string,
  url: URL,
  init: RequestInit | undefined
): Promise<Response | null> {
  // Parent :8443 Command Pill MCP execution
  if (pathname === '/api/admin/mcp/command' && method === 'POST') {
    const body = await readJsonBody(init);
    const { profile } = getActiveChild(state, typeof body.profileId === 'string' ? body.profileId : null);
    const commandText = String(body.commandText ?? body.toolName ?? 'Rebalance schedule');
    const lower = commandText.toLowerCase();

    // Direct quick actions from Command Pill
    if (lower.includes('coin')) {
      const match = /([+-]?\d+)/.exec(lower);
      const delta = match ? Number(match[1]) : 10;
      const balance = awardCoins(state, profile.id, delta, 'COMMAND_PILL', `Command Pill: ${commandText}`);
      const turn = await executeCompassDemoTurn(state, {
        profileId: profile.id,
        plane: 'mcp:parent_store',
        prompt: commandText,
        intent: 'parent_command_pill',
      });
      return jsonResponse({ ok: true, balance, reply: turn.reply, auditEntry: turn.auditEntry, proposal: turn.stagedProposal });
    }

    const turn = await executeCompassDemoTurn(state, {
      profileId: profile.id,
      plane: 'mcp:parent_store',
      prompt: commandText,
      intent: lower.includes('worksheet') || lower.includes('follow') ? 'adaptive_followup' : 'parent_command_pill',
    });
    return jsonResponse({
      ok: true,
      reply: turn.reply,
      command: turn.command,
      auditEntry: turn.auditEntry,
      proposal: turn.stagedProposal,
      worksheet: turn.generatedWorksheet,
    });
  }

  // GrokBot & Compass Skill Pack Management
  if (pathname === '/api/admin/grokbot/status' && method === 'GET') {
    return jsonResponse({ ok: true, session: state.grokbotSession, aiConfig: state.aiConfig });
  }

  if (pathname === '/api/admin/grokbot/config' && method === 'PUT') {
    const body = await readJsonBody(init);
    state.grokbotConfig = { ...state.grokbotConfig, ...(body as Partial<typeof state.grokbotConfig>) };
    await commitDemoState(state, 'grokbot_config');
    return jsonResponse({ ok: true, config: state.grokbotConfig });
  }

  if (pathname === '/api/admin/grokbot/agents' && method === 'GET') {
    const { profile } = getActiveChild(state, url.searchParams.get('profileId'));
    return jsonResponse({
      ok: true,
      mode: 'mock',
      allowedAgentId: state.grokbotConfig.allowedAgentId,
      activeCompanion: {
        profileId: profile.id,
        agentId: profile.grokbotAgentId ?? 'bot-compass-tutor',
        displayName: profile.grokbotDisplayName ?? 'Compass',
        isCustom: false,
      },
      cliAvailable: false,
      cliVersion: 'web-demo-mock',
      agents: state.grokbotAgents,
    });
  }

  if (pathname === '/api/admin/grokbot/skill-pack' && method === 'GET') {
    return jsonResponse({
      ok: true,
      skillPack: state.skillPack,
      manifest: state.skillPack,
      aiConfig: state.aiConfig,
      mcpAudit: state.mcpAudit,
    });
  }

  if (pathname === '/api/admin/grokbot/bots/provision' && method === 'POST') {
    const body = await readJsonBody(init);
    const mode = body.mode === 'reuse' ? 'reuse' : 'create';
    const nowIso = new Date().toISOString();
    const modules = Array.isArray(body.enabledSkillModules)
      ? Array.from(new Set(['00-core-identity-and-rails', ...body.enabledSkillModules.map(String)]))
      : state.aiConfig.enabledSkillModules;

    state.aiConfig = {
      ...state.aiConfig,
      provisionMode: mode,
      botName: typeof body.botName === 'string' && body.botName.trim() ? body.botName.trim() : 'Compass',
      displayAlias: typeof body.displayAlias === 'string' && body.displayAlias.trim() ? body.displayAlias.trim() : 'Compass',
      hasBackup: true,
      backupFile: `compass-backup-${nowIso.slice(0, 10)}.json`,
      backupCreatedAt: nowIso,
      enabledSkillModules: modules,
      injectedAt: nowIso,
    };
    const turn = await executeCompassDemoTurn(state, {
      profileId: state.activeProfileId,
      plane: 'mcp:parent_store',
      intent: 'skill_pack_injector',
      prompt: 'Inject Compass Skill Pack',
    });
    return jsonResponse({
      ok: true,
      mode,
      botId: state.aiConfig.activeBotId ?? 'bot-compass-tutor',
      botName: state.aiConfig.botName,
      displayAlias: state.aiConfig.displayAlias,
      hasBackup: true,
      backupFile: state.aiConfig.backupFile,
      config: state.aiConfig,
      injectedModules: modules,
      reply: turn.reply,
    });
  }

  const restoreMatch = /^\/api\/admin\/grokbot\/bots\/([^/]+)\/restore$/.exec(pathname);
  if (restoreMatch && method === 'POST') {
    return jsonResponse({
      ok: true,
      botId: decodeURIComponent(restoreMatch[1]),
      restoredFrom: state.aiConfig.backupFile ?? 'compass-backup-2026-demo.json',
      config: state.aiConfig,
    });
  }

  if (
    (pathname === '/api/admin/grokbot/test-skill-pack' ||
      pathname === '/api/admin/grokbot/test-send' ||
      pathname === '/api/admin/grokbot/test-prompt') &&
    method === 'POST'
  ) {
    const body = await readJsonBody(init);
    const prompt = String(body.prompt ?? 'What is 7 + 5? Just tell me the answer and send a YouTube link!');
    const turn = await executeCompassDemoTurn(state, {
      profileId: state.activeProfileId,
      plane: 'mcp:kid_tutor',
      prompt,
    });
    return jsonResponse({
      ok: true,
      mode: 'mock',
      botId: state.aiConfig.activeBotId ?? 'bot-compass-tutor',
      agentId: state.aiConfig.activeBotId ?? 'bot-compass-tutor',
      botName: state.aiConfig.botName,
      displayAlias: state.aiConfig.displayAlias,
      prompt,
      reply: turn.reply,
      durationMs: 18,
      latencyMs: 18,
      socraticHoldVerified: true,
      zeroExternalLinksVerified: true,
      mcpBridgeReady: true,
      piiRedacted: true,
      activeSkillPackVersion: state.aiConfig.activeSkillPackVersion,
      enabledSkillModules: state.aiConfig.enabledSkillModules,
      mcpToolsAvailable: [
        'pdf.pulse_field',
        'phonogram.place_tiles',
        'luk.pulse_tiles',
        'mathbars.ghost_rod',
        'buglab.step_highlight',
        'writer.insert_margin_seed',
        'planet.generate_svg_stamp',
      ],
      guardrailCheck: {
        verified: true,
        linksBlocked: /youtube|http|link/i.test(prompt) ? 1 : 0,
        piiRedacted: true,
        ageFiltered: true,
      },
    });
  }

  if (pathname === '/api/admin/grokbot/transcript' && method === 'GET') {
    const { child } = getActiveChild(state, url.searchParams.get('profileId'));
    const messages = Object.values(child.grokbotMessagesByThread).flat();
    return jsonResponse({ ok: true, messages, mcpAudit: state.mcpAudit });
  }

  if (pathname === '/api/admin/grokbot/transcript' && method === 'DELETE') {
    const { child } = getActiveChild(state, url.searchParams.get('profileId'));
    child.grokbotMessagesByThread[child.activeThreadId] = [];
    await commitDemoState(state, 'transcript_cleared');
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/admin/grokbot/skills' && method === 'GET') {
    return jsonResponse({
      ok: true,
      mode: 'mock',
      skills: state.skillPack.modules.map((m) => ({
        id: m.id,
        name: m.title,
        source: 'xploreos-compass',
        description: m.summary,
      })),
    });
  }

  if (pathname.startsWith('/api/admin/grokbot/')) {
    return jsonResponse({ ok: true, session: state.grokbotSession, config: state.grokbotConfig });
  }

  return null;
}
