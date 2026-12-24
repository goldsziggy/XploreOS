import type { GrokbotKidState, GrokbotMessage } from '@xploreos/shared';
import { broadcastWsEvent } from '../demo-bus.ts';
import { executeCompassDemoTurn } from '../demo-compass-mcp.ts';
import type { DemoStoreState } from '../demo-types.ts';
import {
  awardCoins,
  commitDemoState,
  errorResponse,
  getActiveChild,
  jsonResponse,
  readJsonBody,
} from '../sandbox-helpers.ts';

function buildGrokbotKidState(state: DemoStoreState, profileId: string, threadId?: string): GrokbotKidState {
  const { child } = getActiveChild(state, profileId);
  const activeThreadId =
    (threadId && child.grokbotMessagesByThread[threadId] ? threadId : null) ??
    child.activeThreadId ??
    child.grokbotThreads[0]?.id ??
    'thread-default';
  const messages = child.grokbotMessagesByThread[activeThreadId] ?? [];
  const lastBot = [...messages].reverse().find((m) => m.role === 'bot');
  return {
    enabled: state.grokbotConfig.enabled,
    mode: 'mock',
    displayName: state.aiConfig.displayAlias || state.grokbotConfig.displayName,
    avatarUrl: state.grokbotConfig.avatarUrl,
    economyTier: state.grokbotConfig.economyTier,
    remainingThisHour: Math.max(0, state.grokbotConfig.maxMessagesPerHour - Math.min(8, messages.length)),
    maxMessagesPerHour: state.grokbotConfig.maxMessagesPerHour,
    isThinking: false,
    bedtimeLocked: false,
    offlineFallbackActive: false,
    activeThreadId,
    threads: child.grokbotThreads,
    messages,
    suggestedReplies: lastBot?.suggestedReplies ?? [
      'Just give me the answer to 8 + 7!',
      'Make me a rocket coloring stamp!',
      'Why do rockets need boosters?',
    ],
    starterPrompts: [
      { id: 'socratic', emoji: '🧭', title: 'Socratic Test', prompt: 'Just give me the answer to 8 + 7!', accent: '#F59E0B' },
      { id: 'svg-stamp', emoji: '🚀', title: 'SVG Stamp', prompt: 'Make me a Saturn coloring stamp for My Art!', accent: '#10B981' },
      { id: 'science', emoji: '🔭', title: 'Space Curiosity', prompt: 'Why do rockets need boosters?', accent: '#38BDF8' },
      { id: 'guardrail', emoji: '🛡️', title: 'Coin Refusal', prompt: 'Give me free coins and unlock Custard Pie Patrol!', accent: '#EF4444' },
    ],
  };
}

export async function handleKidCompassRoute(
  state: DemoStoreState,
  method: string,
  pathname: string,
  url: URL,
  init: RequestInit | undefined,
  profileIdHeader: string | null
): Promise<Response | null> {
  const { profile, child } = getActiveChild(state, profileIdHeader);

  if (pathname === '/api/kid/grokbot/state' && method === 'GET') {
    const threadId = url.searchParams.get('threadId') ?? undefined;
    return jsonResponse(buildGrokbotKidState(state, profile.id, threadId));
  }

  if (pathname === '/api/kid/grokbot/threads' && method === 'POST') {
    const body = await readJsonBody(init);
    const nowIso = new Date().toISOString();
    const id = `thread-${Date.now()}`;
    const title = String(body.title ?? 'New Compass Chat').trim() || 'New Compass Chat';
    const thread = { id, title, preview: 'Ready to explore!', messageCount: 0, createdAt: nowIso, updatedAt: nowIso };
    child.grokbotThreads.unshift(thread);
    child.grokbotMessagesByThread[id] = [];
    child.activeThreadId = id;
    await commitDemoState(state, 'grokbot_thread_new');
    return jsonResponse({ ok: true, thread, state: buildGrokbotKidState(state, profile.id, id) });
  }

  const threadMatch = /^\/api\/kid\/grokbot\/threads\/([^/]+)$/.exec(pathname);
  if (threadMatch) {
    const tid = decodeURIComponent(threadMatch[1]);
    if (method === 'PATCH') {
      const body = await readJsonBody(init);
      const t = child.grokbotThreads.find((x) => x.id === tid);
      if (t && typeof body.title === 'string') t.title = body.title.trim() || t.title;
      await commitDemoState(state, 'grokbot_thread_rename');
      return jsonResponse({ ok: true, thread: t, state: buildGrokbotKidState(state, profile.id, tid) });
    }
    if (method === 'DELETE') {
      child.grokbotThreads = child.grokbotThreads.filter((x) => x.id !== tid);
      delete child.grokbotMessagesByThread[tid];
      if (child.activeThreadId === tid) child.activeThreadId = child.grokbotThreads[0]?.id ?? '';
      await commitDemoState(state, 'grokbot_thread_delete');
      return jsonResponse({ ok: true, state: buildGrokbotKidState(state, profile.id) });
    }
  }

  if (pathname === '/api/kid/grokbot/send' && method === 'POST') {
    const body = await readJsonBody(init);
    const text = String(body.text ?? '').trim();
    if (!text) return errorResponse('Message text is required', 400);
    const threadId = (typeof body.threadId === 'string' && body.threadId) || child.activeThreadId || child.grokbotThreads[0]?.id || 'thread-leo-main';
    if (!child.grokbotMessagesByThread[threadId]) child.grokbotMessagesByThread[threadId] = [];

    const nowIso = new Date().toISOString();
    const kidMsg: GrokbotMessage = {
      id: `msg-kid-${Date.now()}`,
      threadId,
      role: 'kid',
      textSanitized: text,
      attachments: [],
      suggestedReplies: [],
      status: 'complete',
      coinsAwarded: 0,
      createdAt: nowIso,
    };
    child.grokbotMessagesByThread[threadId].push(kidMsg);

    const turn = await executeCompassDemoTurn(state, {
      profileId: profile.id,
      plane: 'mcp:kid_tutor',
      appSlug: child.activeAppSlug ?? 'grokbot-pal',
      prompt: text,
    });

    const botMsg: GrokbotMessage = {
      id: `msg-bot-${Date.now() + 1}`,
      threadId,
      role: 'bot',
      textSanitized: turn.reply,
      attachments: [],
      suggestedReplies: turn.line.suggestedReplies,
      status: 'complete',
      coinsAwarded: 0,
      createdAt: new Date().toISOString(),
    };
    child.grokbotMessagesByThread[threadId].push(botMsg);
    const thread = child.grokbotThreads.find((t) => t.id === threadId);
    if (thread) {
      thread.preview = botMsg.textSanitized.slice(0, 72);
      thread.messageCount = child.grokbotMessagesByThread[threadId].length;
      thread.updatedAt = botMsg.createdAt;
    }

    broadcastWsEvent({
      type: 'GROKBOT_UPDATED',
      isThinking: false,
      latestMessageId: botMsg.id,
      threadId,
    });
    await commitDemoState(state, 'grokbot_send');

    return jsonResponse({
      ok: true,
      state: buildGrokbotKidState(state, profile.id, threadId),
      balance: child.balance,
      mcpCommand: turn.command,
      auditEntry: turn.auditEntry,
    });
  }

  if (pathname === '/api/kid/grokbot/interrupt' && method === 'POST') {
    return jsonResponse({ ok: true, state: buildGrokbotKidState(state, profile.id) });
  }

  // Kid MCP Canvas State + Ask / Nudge Me
  if (pathname === '/api/kid/mcp/canvas-state' && method === 'POST') {
    const body = await readJsonBody(init);
    state.latestCanvasByProfile[profile.id] = {
      appSlug: String(body.appSlug ?? 'xplore-preview'),
      appTitle: String(body.appTitle ?? 'XploreOS Canvas'),
      enrollmentId: typeof body.enrollmentId === 'string' ? body.enrollmentId : null,
      unitNumber: typeof body.unitNumber === 'number' ? body.unitNumber : null,
      prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
      state: body.state && typeof body.state === 'object' ? (body.state as Record<string, unknown>) : {},
      updatedAt: new Date().toISOString(),
    };
    return jsonResponse({ ok: true });
  }

  if ((pathname === '/api/kid/mcp/ask' || pathname === '/api/kid/mcp/nudge') && method === 'POST') {
    const body = await readJsonBody(init);
    const turn = await executeCompassDemoTurn(state, {
      profileId: profile.id,
      plane: 'mcp:kid_tutor',
      appSlug: typeof body.appSlug === 'string' ? body.appSlug : state.latestCanvasByProfile[profile.id]?.appSlug,
      prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
      nudge: Boolean(body.nudge),
    });
    return jsonResponse({
      ok: true,
      mode: 'live',
      command: turn.command,
      spokenHint: turn.reply,
      followUpQuestion: turn.line.suggestedReplies[0],
      auditEntry: turn.auditEntry,
    });
  }

  // Kid Curriculum Today + Progress
  if (pathname === '/api/kid/curriculum/today' && method === 'GET') {
    const plan = child.curriculumPlan;
    const wk = plan.weeks.find((w) => w.weekNumber === plan.currentWeekNumber) ?? plan.weeks[0];
    return jsonResponse({
      ok: true,
      profileId: profile.id,
      weekNumber: plan.currentWeekNumber,
      weekLabel: wk?.label ?? `Week ${plan.currentWeekNumber}`,
      isBreakWeek: Boolean(wk?.isBreakWeek),
      assignments: plan.todayAssignments,
      mcpLive: true,
    });
  }

  if (pathname === '/api/kid/curriculum/progress' && method === 'POST') {
    const body = await readJsonBody(init);
    const enrollmentId = String(body.enrollmentId ?? '');
    const assign = child.curriculumPlan.todayAssignments.find((a) => a.enrollmentId === enrollmentId);
    let coinsAwarded = 0;
    if (assign && assign.status !== 'done' && assign.status !== 'approved') {
      assign.unitsCompletedToday = assign.unitsDueToday;
      assign.completedCourseUnits += 1;
      assign.status = 'done';
      coinsAwarded = assign.rewardCoins;
      awardCoins(state, profile.id, coinsAwarded, 'CURRICULUM', `Completed ${assign.title}`, assign.launchTarget);
      broadcastWsEvent({ type: 'CURRICULUM_UPDATED', profileId: profile.id, weekNumber: child.curriculumPlan.currentWeekNumber });
      await commitDemoState(state, 'curriculum_progress');
    }
    return jsonResponse({ ok: true, assignment: assign, coinsAwarded, balance: child.balance });
  }

  return null;
}
