import { isVisualTheme, type ScreenTimeGrantKind } from '@xploreos/shared';
import { broadcastWsEvent } from '../demo-bus.ts';
import type { DemoStoreState } from '../demo-types.ts';
import {
  awardCoins,
  buildAdminOverview,
  commitDemoState,
  computeScreenTime,
  DEMO_ADMIN_TOKEN,
  errorResponse,
  getActiveChild,
  jsonResponse,
  readJsonBody,
} from '../sandbox-helpers.ts';

function minutesForGrant(kind: ScreenTimeGrantKind): number {
  if (kind === 'plus_15') return 15;
  if (kind === 'plus_30') return 30;
  if (kind === 'plus_60') return 60;
  return 120;
}

export async function handleAdminCoreRoute(
  state: DemoStoreState,
  method: string,
  pathname: string,
  url: URL,
  init: RequestInit | undefined
): Promise<Response | null> {
  // Explicitly block PTY/terminal routes in web-demo mode
  if (/^\/(?:api|ws)\/admin\/term/i.test(pathname)) {
    return errorResponse('Terminal disabled in web-demo-mode', 403);
  }

  if (pathname === '/api/admin/auth/status' && method === 'GET') {
    return jsonResponse({ ok: true, authenticated: true, mustChangePin: state.mustChangePin });
  }

  if ((pathname === '/api/admin/session' || pathname === '/api/admin/unlock') && method === 'POST') {
    const body = await readJsonBody(init);
    const pin = String(body.pin ?? '');
    if (pin !== state.parentPin) {
      return errorResponse('Incorrect Parent PIN (demo PIN is 1234)', 401);
    }
    return jsonResponse({ ok: true, token: DEMO_ADMIN_TOKEN });
  }

  if (pathname === '/api/admin/session' && method === 'DELETE') {
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/admin/pin/first-run' && method === 'POST') {
    const body = await readJsonBody(init);
    if (typeof body.newPin === 'string' && body.newPin.length >= 4) {
      state.parentPin = body.newPin;
      state.mustChangePin = false;
      await commitDemoState(state, 'pin_updated');
    }
    return jsonResponse({ ok: true, token: DEMO_ADMIN_TOKEN });
  }

  if (pathname === '/api/admin/overview' && method === 'GET') {
    const profileId = url.searchParams.get('profileId');
    return jsonResponse(buildAdminOverview(state, profileId));
  }

  if (pathname === '/api/admin/coins/adjust' && method === 'POST') {
    const body = await readJsonBody(init);
    const profileId = typeof body.profileId === 'string' ? body.profileId : state.activeProfileId;
    const delta = Math.round(Number(body.delta ?? 0));
    const note = String(body.note ?? (delta >= 0 ? 'Parent coin reward' : 'Parent coin adjustment'));
    const balance = awardCoins(state, profileId, delta, 'PARENT_ADJUST', note);
    await commitDemoState(state, 'coins_adjust');
    return jsonResponse({ ok: true, balance });
  }

  // Child-specific routes (/api/admin/children/:id/*)
  const childExtendMatch = /^\/api\/admin\/children\/([^/]+)\/extend$/.exec(pathname);
  if (childExtendMatch && method === 'POST') {
    const pid = decodeURIComponent(childExtendMatch[1]);
    const body = await readJsonBody(init);
    const kind = (String(body.kind ?? 'plus_15') as ScreenTimeGrantKind) || 'plus_15';
    const mins = minutesForGrant(kind);
    const { profile, child } = getActiveChild(state, pid);
    child.extensionMinutes += mins;
    state.simulatedTimeUp = false;
    child.grants.unshift({
      id: Date.now(),
      profileId: profile.id,
      day: new Date().toISOString().slice(0, 10),
      kind,
      requestedMinutes: mins,
      appliedMinutes: mins,
      source: 'dashboard',
      createdAt: new Date().toISOString(),
    });
    const st = computeScreenTime(state, profile, child);
    broadcastWsEvent({ type: 'SCREEN_TIME', profileId: profile.id, timeUp: st.timeUp, bedtimeActive: false, remainingMinutes: st.remainingMinutes });
    await commitDemoState(state, 'child_extend');
    return jsonResponse({ ok: true, screenTime: st });
  }

  const childCoinsMatch = /^\/api\/admin\/children\/([^/]+)\/coins$/.exec(pathname);
  if (childCoinsMatch && method === 'POST') {
    const pid = decodeURIComponent(childCoinsMatch[1]);
    const body = await readJsonBody(init);
    const delta = Math.round(Number(body.delta ?? 0));
    const balance = awardCoins(state, pid, delta, 'PARENT_ADJUST', String(body.note ?? 'Parent bonus'));
    await commitDemoState(state, 'child_coins');
    return jsonResponse({ ok: true, balance });
  }

  const childLedgerMatch = /^\/api\/admin\/children\/([^/]+)\/ledger$/.exec(pathname);
  if (childLedgerMatch && method === 'GET') {
    const { child } = getActiveChild(state, decodeURIComponent(childLedgerMatch[1]));
    return jsonResponse({ ok: true, ledger: child.ledger });
  }

  const childAppsMatch = /^\/api\/admin\/children\/([^/]+)\/apps$/.exec(pathname);
  if (childAppsMatch && method === 'PUT') {
    const body = await readJsonBody(init);
    const { profile } = getActiveChild(state, decodeURIComponent(childAppsMatch[1]));
    if (Array.isArray(body.slugs)) {
      profile.allowedAppSlugs = body.slugs.map(String);
    }
    await commitDemoState(state, 'child_apps');
    return jsonResponse({ ok: true, profile });
  }

  const childPatchMatch = /^\/api\/admin\/children\/([^/]+)$/.exec(pathname);
  if (childPatchMatch && (method === 'PATCH' || method === 'PUT')) {
    const body = await readJsonBody(init);
    const { profile } = getActiveChild(state, decodeURIComponent(childPatchMatch[1]));
    if (typeof body.displayName === 'string' && body.displayName.trim()) profile.displayName = body.displayName.trim();
    if (isVisualTheme(body.visualTheme)) profile.visualTheme = body.visualTheme;
    if (typeof body.dailyLimitMinutes === 'number') profile.dailyLimitMinutes = Math.max(10, Math.min(480, Math.round(body.dailyLimitMinutes)));
    if (typeof body.macKeyboardMode === 'boolean') profile.macKeyboardMode = body.macKeyboardMode;
    broadcastWsEvent({
      type: 'PROFILE_UPDATED',
      profileId: profile.id,
      displayName: profile.displayName,
      visualTheme: profile.visualTheme,
      macKeyboardMode: profile.macKeyboardMode,
    });
    await commitDemoState(state, 'child_patch');
    return jsonResponse({ ok: true, child: profile });
  }

  // Overrides & Policies
  if (pathname === '/api/admin/overrides/free-explore' && method === 'POST') {
    const body = await readJsonBody(init);
    state.policies.freeExploreMode = Boolean(body.enabled);
    if (state.policies.freeExploreMode) state.simulatedTimeUp = false;
    const { child } = getActiveChild(state);
    broadcastWsEvent({
      type: 'OVERRIDES_UPDATED',
      freeExploreMode: state.policies.freeExploreMode,
      bedtimeOverrideUntilMs: state.policies.bedtimeOverrideUntilMs,
      unlockedSlugs: child.unlockedSlugs,
      dismissedTimeUp: !state.simulatedTimeUp,
    });
    broadcastWsEvent({ type: 'POLICIES_UPDATED', policies: state.policies });
    await commitDemoState(state, 'free_explore');
    return jsonResponse({ ok: true, freeExploreMode: state.policies.freeExploreMode });
  }

  if (pathname === '/api/admin/overrides/dismiss-timeup' && method === 'POST') {
    state.simulatedTimeUp = false;
    const { profile, child } = getActiveChild(state);
    const st = computeScreenTime(state, profile, child);
    broadcastWsEvent({ type: 'SCREEN_TIME', profileId: profile.id, timeUp: false, bedtimeActive: false, remainingMinutes: st.remainingMinutes });
    await commitDemoState(state, 'dismiss_timeup');
    return jsonResponse({ ok: true });
  }

  if ((pathname === '/api/admin/overrides/resume' || pathname === '/api/admin/economy/resume-play') && method === 'POST') {
    state.frozenSession = null;
    state.simulatedTimeUp = false;
    broadcastWsEvent({ type: 'PLAY_RESUMED', session: null });
    await commitDemoState(state, 'play_resumed');
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/admin/overrides/clear-all' && method === 'POST') {
    state.policies.freeExploreMode = false;
    state.policies.bedtimeOverrideUntilMs = 0;
    state.simulatedTimeUp = false;
    state.frozenSession = null;
    const { child } = getActiveChild(state);
    broadcastWsEvent({
      type: 'OVERRIDES_UPDATED',
      freeExploreMode: false,
      bedtimeOverrideUntilMs: 0,
      unlockedSlugs: child.unlockedSlugs,
      dismissedTimeUp: true,
    });
    await commitDemoState(state, 'overrides_clear');
    return jsonResponse({ ok: true, message: 'All overrides cleared.' });
  }

  if (pathname === '/api/admin/overrides/unlock-app' && method === 'POST') {
    const body = await readJsonBody(init);
    const slug = String(body.slug ?? '');
    const { child } = getActiveChild(state, typeof body.profileId === 'string' ? body.profileId : null);
    if (slug && !child.unlockedSlugs.includes(slug)) child.unlockedSlugs.push(slug);
    broadcastWsEvent({
      type: 'OVERRIDES_UPDATED',
      freeExploreMode: state.policies.freeExploreMode,
      bedtimeOverrideUntilMs: state.policies.bedtimeOverrideUntilMs,
      unlockedSlugs: child.unlockedSlugs,
    });
    await commitDemoState(state, 'unlock_app');
    return jsonResponse({ ok: true, unlockedSlugs: child.unlockedSlugs });
  }

  if (pathname === '/api/admin/policies' && (method === 'PUT' || method === 'PATCH' || method === 'POST')) {
    const body = await readJsonBody(init);
    state.policies = { ...state.policies, ...(body as Partial<typeof state.policies>) };
    broadcastWsEvent({ type: 'POLICIES_UPDATED', policies: state.policies });
    await commitDemoState(state, 'policies');
    return jsonResponse({ ok: true, policies: state.policies });
  }

  // Mail moderation & postcards
  const mailModMatch = /^\/api\/admin\/mail\/([^/]+)(?:\/moderate)?$/.exec(pathname);
  if (mailModMatch && method === 'POST') {
    const id = decodeURIComponent(mailModMatch[1]);
    const body = await readJsonBody(init);
    const action = String(body.action ?? 'approve');
    const idx = state.quarantine.findIndex((q) => q.id === id);
    if (idx === -1) return errorResponse('Quarantined mail not found', 404);
    const [item] = state.quarantine.splice(idx, 1);
    if (action === 'approve' || action === 'deliver') {
      const { profile, child } = getActiveChild(state, item.profileId);
      child.mail.unshift({
        id: `mail-rel-${Date.now()}`,
        direction: item.direction,
        status: 'delivered',
        contactId: item.contactId,
        senderName: item.rawSenderAddress.split('@')[0],
        avatarUrl: '/assets/avatar-parent.png',
        subjectPlain: item.subjectPlain,
        bodySanitizedPlain: item.bodySanitizedPlain,
        attachments: item.attachments,
        rewardCoins: 0,
        rewardClaimed: false,
        readByKid: false,
        createdAt: new Date().toISOString(),
      });
      broadcastWsEvent({ type: 'MAIL_UPDATED', profileId: profile.id });
    }
    await commitDemoState(state, 'mail_moderate');
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/admin/mail/postcard' && method === 'POST') {
    const body = await readJsonBody(init);
    const { profile, child } = getActiveChild(state, typeof body.profileId === 'string' ? body.profileId : null);
    const id = `mail-post-${Date.now()}`;
    child.mail.unshift({
      id,
      direction: 'inbound',
      status: 'delivered',
      contactId: 'mom',
      senderName: String(body.senderName ?? 'Mom & Dad'),
      avatarUrl: '/assets/avatar-parent.png',
      subjectPlain: String(body.subject ?? 'Parent Quest Postcard!'),
      bodySanitizedPlain: String(body.body ?? 'Keep exploring — proud of you!'),
      attachments: [],
      rewardCoins: Math.max(0, Number(body.rewardCoins ?? 10)),
      rewardClaimed: false,
      readByKid: false,
      createdAt: new Date().toISOString(),
    });
    broadcastWsEvent({ type: 'MAIL_UPDATED', profileId: profile.id });
    await commitDemoState(state, 'mail_postcard');
    return jsonResponse({ ok: true, id });
  }

  if (pathname === '/api/admin/contacts' && method === 'GET') {
    return jsonResponse({ ok: true, contacts: state.contacts });
  }

  if (pathname === '/api/admin/contacts' && method === 'POST') {
    const body = await readJsonBody(init);
    const contact = {
      id: `contact-${Date.now()}`,
      displayName: String(body.displayName ?? 'Family Member'),
      emailAddress: String(body.emailAddress ?? 'family@example.com'),
      avatarUrl: '/assets/avatar-parent.png',
      alwaysReviewInbound: Boolean(body.alwaysReviewInbound),
      alwaysReviewOutbound: Boolean(body.alwaysReviewOutbound),
      maxOutboundPerHour: 3,
    };
    state.contacts.push(contact);
    await commitDemoState(state, 'contact_add');
    return jsonResponse({ ok: true, contact });
  }

  // Reward Store admin
  if (pathname === '/api/admin/store' && method === 'GET') {
    return jsonResponse({
      items: state.rewardStore.items,
      redemptions: state.rewardStore.redemptions,
      pendingCount: state.rewardStore.redemptions.filter((r) => r.status === 'pending').length,
    });
  }

  if (pathname === '/api/admin/store/items' && method === 'POST') {
    const body = await readJsonBody(init);
    const nowIso = new Date().toISOString();
    const item = {
      id: `reward-${Date.now()}`,
      title: String(body.title ?? 'New Family Reward'),
      description: String(body.description ?? ''),
      priceCoins: Math.max(1, Number(body.priceCoins ?? 40)),
      category: (body.category as 'toy' | 'outing' | 'treat' | 'privilege') || 'toy',
      icon: String(body.icon ?? '🎁'),
      active: true,
      repeatable: true,
      sortOrder: state.rewardStore.items.length,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    state.rewardStore.items.push(item);
    broadcastWsEvent({ type: 'STORE_UPDATED', action: 'item_created' });
    await commitDemoState(state, 'store_item_add');
    return jsonResponse({ ok: true, item });
  }

  // Controls, Activity, Telemetry, Homeschool, Printers, Tailscale, Logs
  if (pathname === '/api/admin/controls/volume' && method === 'POST') {
    const body = await readJsonBody(init);
    if (typeof body.volumePercent === 'number') state.deviceControls.volumePercent = Math.round(body.volumePercent);
    if (typeof body.muted === 'boolean') state.deviceControls.muted = body.muted;
    broadcastWsEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls: state.deviceControls, osd: 'volume' });
    await commitDemoState(state, 'admin_volume');
    return jsonResponse({ ok: true, controls: state.deviceControls });
  }

  if (pathname === '/api/admin/controls/brightness' && method === 'POST') {
    const body = await readJsonBody(init);
    if (typeof body.brightnessPercent === 'number') state.deviceControls.brightnessPercent = Math.round(body.brightnessPercent);
    broadcastWsEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls: state.deviceControls, osd: 'brightness' });
    await commitDemoState(state, 'admin_brightness');
    return jsonResponse({ ok: true, controls: state.deviceControls });
  }

  if (pathname === '/api/admin/device/thermal-profile' && method === 'POST') {
    const body = await readJsonBody(init);
    const p = body.profile === 'quiet' || body.profile === 'cool' ? body.profile : 'balanced';
    state.thermal.thermalProfile = p;
    broadcastWsEvent({ type: 'THERMAL_UPDATED', thermal: state.thermal });
    await commitDemoState(state, 'thermal');
    return jsonResponse({ ok: true, thermal: state.thermal });
  }

  if (pathname === '/api/admin/activity/live' || pathname === '/api/admin/activity/log') {
    const childId = url.searchParams.get('childId') || state.activeProfileId;
    const { profile, child } = getActiveChild(state, childId);
    const entries = state.activityLog.filter((e) => e.childId === profile.id);
    return jsonResponse({
      ok: true,
      childId: profile.id,
      live: {
        childId: profile.id,
        childName: profile.displayName,
        online: true,
        activeSurface: child.activeSurface,
        activeAppSlug: child.activeAppSlug,
        activeAppTitle: child.activeAppTitle,
        activeDetail: child.activeDetail,
        activeWorksheetId: child.activeWorksheetId,
        activeWorksheetProgress: { filled: 2, total: 6 },
        activeGameTitle: null,
        playSessionRemainingSec: null,
        openWindowsCount: 1,
        openWindowTitles: [child.activeAppTitle],
        lastHeartbeatAt: child.lastHeartbeatAt,
        idleSeconds: 0,
        screenSnapshotAvailable: false,
      },
      entries,
      summary: {
        totalToday: entries.length,
        appsUsedToday: ['Phonogram & Chunk Studio', 'Symmetry Deck 12'],
        worksheetsToday: 1,
        compassPromptsToday: state.mcpAudit.length,
        printsToday: 0,
      },
    });
  }

  if (pathname.startsWith('/api/admin/homeschool/')) {
    const { profile, child } = getActiveChild(state, url.searchParams.get('profileId'));
    if (pathname.includes('/review')) {
      return jsonResponse({ ok: true, submissions: state.workSubmissions, items: state.workSubmissions });
    }
    const doneCount = child.checklist.filter((c) => c.status === 'done' || c.status === 'approved').length;
    return jsonResponse({
      ok: true,
      profileId: profile.id,
      day: new Date().toISOString().slice(0, 10),
      checklist: {
        items: child.checklist.map((c) => ({
          ...c,
          done: c.status === 'done' || c.status === 'approved',
        })),
      },
      items: child.checklist,
      done: doneCount,
      total: child.checklist.length,
    });
  }

  if (pathname === '/api/admin/telemetry') return jsonResponse(state.systemTelemetry);
  if (pathname === '/api/admin/tailscale/status') return jsonResponse(state.tailscale);
  if (pathname === '/api/admin/printers') return jsonResponse(state.printers);
  if (pathname === '/api/admin/gamepads') return jsonResponse(state.gamepads);
  if (pathname === '/api/admin/logs') return jsonResponse({ logs: state.systemLogs });
  if (pathname === '/api/admin/cloud-sync/status') return jsonResponse({ ok: true, status: state.cloudSync });
  if (pathname.startsWith('/api/admin/verses')) return jsonResponse({ ok: true, verses: state.verses });
  if (pathname.startsWith('/api/admin/recitals')) return jsonResponse({ ok: true, recitals: state.recitals });
  if (pathname.startsWith('/api/admin/skills/')) return jsonResponse({ ok: true, skills: [] });

  return null;
}
