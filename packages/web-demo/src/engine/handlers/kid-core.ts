import { isVisualTheme, type PickerProfile } from '@xploreos/shared';
import { broadcastWsEvent, postDemoBus } from '../demo-bus.ts';
import type { DemoStoreState } from '../demo-types.ts';
import {
  awardCoins,
  buildKidBootstrap,
  commitDemoState,
  computeScreenTime,
  errorResponse,
  getActiveChild,
  jsonResponse,
  readJsonBody,
  recordActivity,
} from '../sandbox-helpers.ts';

export async function handleKidCoreRoute(
  state: DemoStoreState,
  method: string,
  pathname: string,
  url: URL,
  init: RequestInit | undefined,
  profileIdHeader: string | null
): Promise<Response | null> {
  const { profile, child } = getActiveChild(state, profileIdHeader);

  if (pathname === '/api/kid/bootstrap' && method === 'GET') {
    return jsonResponse(buildKidBootstrap(state, profile.id));
  }

  if (pathname === '/api/kid/profiles' && method === 'GET') {
    const profiles: PickerProfile[] = state.profiles.map((p) => {
      const cs = state.childrenState[p.id];
      const done = cs.checklist.filter((c) => c.status === 'done' || c.status === 'approved').length;
      return {
        id: p.id,
        kind: 'child',
        displayName: p.displayName,
        avatarUrl: p.avatarUrl,
        theme: p.theme,
        visualTheme: p.visualTheme,
        macKeyboardMode: p.macKeyboardMode,
        coins: cs.balance,
        todayDone: done,
        todayTotal: cs.checklist.length,
        guideId: cs.guideId,
      };
    });
    const unreadByChild: Record<string, number> = {};
    for (const p of state.profiles) {
      unreadByChild[p.id] = state.childrenState[p.id].mail.filter((m) => m.direction === 'inbound' && !m.readByKid).length;
    }
    return jsonResponse({ profiles, mustChangePin: state.mustChangePin, unreadByChild });
  }

  if (pathname === '/api/kid/session' && method === 'POST') {
    const body = await readJsonBody(init);
    const nextId = typeof body.profileId === 'string' ? body.profileId : profile.id;
    if (state.childrenState[nextId]) state.activeProfileId = nextId;
    const next = getActiveChild(state, state.activeProfileId);
    await commitDemoState(state, 'session');
    return jsonResponse({ ok: true, profile: next.profile, screenTime: computeScreenTime(state, next.profile, next.child) });
  }

  if (pathname === '/api/kid/presence' && method === 'POST') {
    return jsonResponse({ ok: true, screenTime: computeScreenTime(state, profile, child) });
  }

  if (pathname === '/api/kid/profile/preferences' && (method === 'PATCH' || method === 'PUT' || method === 'POST')) {
    const body = await readJsonBody(init);
    if (isVisualTheme(body.visualTheme)) profile.visualTheme = body.visualTheme;
    if (typeof body.wallpaper === 'string') child.wallpaper = body.wallpaper;
    if (typeof body.guideId === 'string') child.guideId = body.guideId;
    if (typeof body.macKeyboardMode === 'boolean') profile.macKeyboardMode = body.macKeyboardMode;
    broadcastWsEvent({
      type: 'PROFILE_UPDATED',
      profileId: profile.id,
      visualTheme: profile.visualTheme,
      wallpaper: child.wallpaper,
      guideId: child.guideId,
      macKeyboardMode: profile.macKeyboardMode,
    });
    await commitDemoState(state, 'profile_preferences');
    return jsonResponse({ ok: true, profile });
  }

  if (pathname === '/api/kid/controls' && method === 'GET') {
    return jsonResponse({ ok: true, controls: state.deviceControls });
  }

  if (pathname === '/api/kid/controls/volume' && method === 'POST') {
    const body = await readJsonBody(init);
    if (typeof body.volumePercent === 'number') {
      state.deviceControls.volumePercent = Math.max(0, Math.min(state.deviceControls.maxVolumePercent, Math.round(body.volumePercent)));
    }
    if (typeof body.muted === 'boolean') state.deviceControls.muted = body.muted;
    broadcastWsEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls: state.deviceControls, osd: 'volume' });
    await commitDemoState(state, 'volume');
    return jsonResponse({ ok: true, controls: state.deviceControls });
  }

  if (pathname === '/api/kid/controls/brightness' && method === 'POST') {
    const body = await readJsonBody(init);
    if (typeof body.brightnessPercent === 'number') {
      state.deviceControls.brightnessPercent = Math.max(15, Math.min(100, Math.round(body.brightnessPercent)));
    }
    broadcastWsEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls: state.deviceControls, osd: 'brightness' });
    await commitDemoState(state, 'brightness');
    return jsonResponse({ ok: true, controls: state.deviceControls });
  }

  if (pathname === '/api/kid/controls/wifi/scan') {
    return jsonResponse({
      ok: true,
      networks: [
        { ssid: 'Clubhouse-AirGap-Demo', signal: 92, security: 'WPA3', active: true },
        { ssid: 'Home-WiFi-5G', signal: 78, security: 'WPA2', active: false },
      ],
    });
  }

  if (pathname === '/api/kid/controls/wifi/toggle' || pathname === '/api/kid/controls/wifi/connect') {
    const body = await readJsonBody(init);
    if (typeof body.enabled === 'boolean') {
      state.deviceControls.wifiEnabled = body.enabled;
      state.deviceControls.wifiConnected = body.enabled;
    }
    if (typeof body.ssid === 'string') {
      state.deviceControls.wifiSsid = body.ssid;
      state.deviceControls.wifiConnected = true;
    }
    broadcastWsEvent({ type: 'DEVICE_CONTROLS_UPDATED', controls: state.deviceControls });
    await commitDemoState(state, 'wifi');
    return jsonResponse({ ok: true, controls: state.deviceControls });
  }

  if (pathname === '/api/kid/controls/parent-unlock' && method === 'POST') {
    const body = await readJsonBody(init);
    if (String(body.pin ?? '') !== state.parentPin) {
      return errorResponse('Incorrect Parent PIN (demo PIN is 1234)', 401);
    }
    return jsonResponse({ ok: true, token: 'xploreos-web-demo-parent-token' });
  }

  if (pathname === '/api/kid/dictation/state' && method === 'GET') {
    return jsonResponse({ ok: true, dictation: state.dictation });
  }

  if (pathname === '/api/kid/dictation/start' && method === 'POST') {
    state.dictation = { ...state.dictation, status: 'listening', level: 0.42 };
    broadcastWsEvent({ type: 'DICTATION_STATE', dictation: state.dictation });
    postDemoBus({ type: 'voice_chips_open', open: true, ts: Date.now() });
    await commitDemoState(state, 'dictation_start');
    return jsonResponse({ ok: true, dictation: state.dictation });
  }

  if (pathname === '/api/kid/dictation/stop' && method === 'POST') {
    state.dictation = { ...state.dictation, status: 'idle', level: 0 };
    broadcastWsEvent({ type: 'DICTATION_STATE', dictation: state.dictation });
    await commitDemoState(state, 'dictation_stop');
    return jsonResponse({ ok: true, dictation: state.dictation });
  }

  if (pathname === '/api/kid/dictation/audio' && method === 'POST') {
    return jsonResponse({ ok: true, text: 'Nudge me on this math problem!' });
  }

  if (pathname === '/api/kid/mail' && method === 'GET') {
    const unreadCount = child.mail.filter((m) => m.direction === 'inbound' && !m.readByKid).length;
    return jsonResponse({ contacts: state.contacts, messages: child.mail, unreadCount });
  }

  const mailReadMatch = /^\/api\/kid\/mail\/([^/]+)\/read$/.exec(pathname);
  if (mailReadMatch && method === 'POST') {
    const id = decodeURIComponent(mailReadMatch[1]);
    const msg = child.mail.find((m) => m.id === id);
    if (msg) msg.readByKid = true;
    const unreadCount = child.mail.filter((m) => m.direction === 'inbound' && !m.readByKid).length;
    broadcastWsEvent({ type: 'MAIL_UPDATED', unreadCount, profileId: profile.id });
    await commitDemoState(state, 'mail_read');
    return jsonResponse({ ok: true, unreadCount });
  }

  const mailClaimMatch = /^\/api\/kid\/mail\/([^/]+)\/claim$/.exec(pathname);
  if (mailClaimMatch && method === 'POST') {
    const id = decodeURIComponent(mailClaimMatch[1]);
    const msg = child.mail.find((m) => m.id === id);
    if (!msg) return errorResponse('Mail card not found', 404);
    if (!msg.rewardClaimed && msg.rewardCoins > 0) {
      msg.rewardClaimed = true;
      msg.readByKid = true;
      awardCoins(state, profile.id, msg.rewardCoins, 'MAIL_QUEST', `Claimed postcard reward: ${msg.subjectPlain}`, 'clubhouse-mail');
      broadcastWsEvent({ type: 'MAIL_UPDATED', profileId: profile.id });
      await commitDemoState(state, 'mail_claim');
    }
    return jsonResponse({ ok: true, balance: child.balance, rewardCoins: msg.rewardCoins });
  }

  if (pathname === '/api/kid/mail/send' && method === 'POST') {
    const body = await readJsonBody(init);
    const contact = state.contacts.find((c) => c.id === body.contactId) ?? state.contacts[0];
    const card = {
      id: `mail-out-${Date.now()}`,
      direction: 'outbound' as const,
      status: 'sent' as const,
      contactId: contact?.id ?? null,
      senderName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      subjectPlain: String(body.subject ?? 'Postcard from Clubhouse Desk'),
      bodySanitizedPlain: String(body.body ?? ''),
      attachments: [],
      rewardCoins: 0,
      rewardClaimed: false,
      readByKid: true,
      createdAt: new Date().toISOString(),
    };
    child.mail.unshift(card);
    broadcastWsEvent({ type: 'MAIL_UPDATED', profileId: profile.id });
    await commitDemoState(state, 'mail_send');
    return jsonResponse({ ok: true, message: card });
  }

  if (pathname === '/api/kid/checklist' && method === 'GET') {
    const doneCount = child.checklist.filter((c) => c.status === 'done' || c.status === 'approved').length;
    return jsonResponse({
      day: new Date().toISOString().slice(0, 10),
      items: child.checklist,
      doneCount,
      totalCount: child.checklist.length,
      guideId: child.guideId,
      gradeBySubject: child.gradeBySubject,
    });
  }

  const chkClaimMatch = /^\/api\/kid\/checklist\/([^/]+)\/claim$/.exec(pathname);
  if (chkClaimMatch && method === 'POST') {
    const item = child.checklist.find((c) => c.id === decodeURIComponent(chkClaimMatch[1]));
    if (!item) return errorResponse('Checklist item not found', 404);
    if (item.status !== 'done' && item.status !== 'approved') {
      item.status = 'done';
      item.coinsAwarded = item.coins;
      awardCoins(state, profile.id, item.coins, 'CHECKLIST', `Completed: ${item.title}`, item.appSlug ?? null);
      broadcastWsEvent({ type: 'CHECKLIST_UPDATED', profileId: profile.id });
      await commitDemoState(state, 'checklist_claim');
    }
    return jsonResponse({ ok: true, item, balance: child.balance });
  }

  if (pathname === '/api/kid/store' && method === 'GET') {
    const redemptions = state.rewardStore.redemptions.filter((r) => r.profileId === profile.id);
    return jsonResponse({
      items: state.rewardStore.items.filter((i) => i.active),
      redemptions,
      pendingCount: redemptions.filter((r) => r.status === 'pending').length,
      balance: child.balance,
    });
  }

  if (pathname === '/api/kid/store/redeem' && method === 'POST') {
    const body = await readJsonBody(init);
    const item = state.rewardStore.items.find((i) => i.id === body.itemId);
    if (!item) return errorResponse('Reward not found', 404);
    if (child.balance < item.priceCoins) return errorResponse('Not enough coins yet!', 400);
    awardCoins(state, profile.id, -item.priceCoins, 'STORE_REDEEM', `Redeemed ${item.title}`, 'reward-store');
    const redemption = {
      id: `red-${Date.now()}`,
      profileId: profile.id,
      childName: profile.displayName,
      itemId: item.id,
      itemTitle: item.title,
      itemIcon: item.icon,
      itemCategory: item.category,
      priceCoins: item.priceCoins,
      status: 'pending' as const,
      note: '',
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    };
    state.rewardStore.redemptions.unshift(redemption);
    broadcastWsEvent({ type: 'STORE_UPDATED', profileId: profile.id, action: 'redeemed' });
    await commitDemoState(state, 'store_redeem');
    return jsonResponse({ ok: true, balance: child.balance, redemption });
  }

  if (pathname === '/api/kid/play/spend-extend' && method === 'POST') {
    const body = await readJsonBody(init);
    const cost = Number(body.costCoins ?? 15);
    const minutes = Number(body.minutes ?? 15);
    if (child.balance < cost) return errorResponse('Not enough coins', 400);
    awardCoins(state, profile.id, -cost, 'TIME_EXTEND', `Unlocked +${minutes}m bonus time`);
    child.extensionMinutes += minutes;
    state.simulatedTimeUp = false;
    const st = computeScreenTime(state, profile, child);
    broadcastWsEvent({ type: 'SCREEN_TIME', profileId: profile.id, timeUp: st.timeUp, bedtimeActive: false, remainingMinutes: st.remainingMinutes });
    await commitDemoState(state, 'spend_extend');
    return jsonResponse({ ok: true, balance: child.balance, screenTime: st });
  }

  if (pathname === '/api/kid/play/unlock' && method === 'POST') {
    const body = await readJsonBody(init);
    const slug = String(body.slug ?? '');
    const app = state.apps.find((a) => a.slug === slug);
    const cost = app?.unlockCostCoins ?? 20;
    if (!state.policies.freeExploreMode && !child.unlockedSlugs.includes(slug)) {
      if (child.balance < cost) return errorResponse('Earn more coins to unlock!', 400);
      awardCoins(state, profile.id, -cost, 'GAME_UNLOCK', `Unlocked ${app?.title ?? slug}`, slug);
      child.unlockedSlugs.push(slug);
    }
    await commitDemoState(state, 'play_unlock');
    return jsonResponse({ ok: true, balance: child.balance, unlockedSlugs: child.unlockedSlugs });
  }

  if (pathname === '/api/kid/activity/heartbeat' && method === 'POST') {
    const body = await readJsonBody(init);
    child.activeSurface = (body.surface as typeof child.activeSurface) ?? 'desktop';
    child.activeAppSlug = typeof body.appSlug === 'string' ? body.appSlug : null;
    child.activeAppTitle = typeof body.appTitle === 'string' ? body.appTitle : 'Desktop';
    child.activeDetail = typeof body.detail === 'string' ? body.detail : null;
    child.lastHeartbeatAt = new Date().toISOString();
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/kid/telemetry' && method === 'GET') {
    return jsonResponse(state.systemTelemetry);
  }

  if (pathname === '/api/kid/gamepads' || pathname.startsWith('/api/kid/gamepads/')) {
    return jsonResponse({ ok: true, gamepads: state.gamepads });
  }

  if (pathname === '/api/kid/printers/status') {
    return jsonResponse({ ok: true, printers: state.printers });
  }

  if (pathname === '/api/kid/windows' || pathname.startsWith('/api/kid/windows/')) {
    return jsonResponse({ ok: true, windows: state.windows, activeWorkspace: 1 });
  }

  if (pathname === '/api/kid/tts' && method === 'POST') {
    return jsonResponse({ ok: true, spoken: true });
  }

  const gamePkgMatch = /^\/api\/kid\/games\/([^/]+)\/package$/.exec(pathname);
  if (gamePkgMatch) {
    const slug = decodeURIComponent(gamePkgMatch[1]);
    const app = state.apps.find((a) => a.slug === slug);
    return jsonResponse({ ok: true, app, progress: child.gameProgress[slug] ?? null });
  }

  const gameSlotsMatch = /^\/api\/kid\/games\/([^/]+)\/slots/.exec(pathname);
  if (gameSlotsMatch) {
    if (method === 'GET') return jsonResponse({ ok: true, slots: [] });
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/kid/game-context' && method === 'GET') {
    const st = computeScreenTime(state, profile, child);
    return jsonResponse({
      displayName: profile.displayName,
      theme: profile.theme,
      gradeBySubject: child.gradeBySubject,
      readAloud: profile.theme === 'little',
      reducedMotion: false,
      showWpm: 'best',
      guideId: child.guideId,
      stageStart: 'K1',
      coins: child.balance,
      minutesLeft: st.remainingMinutes,
      verses: [],
      earnedStickers: ['star', 'rocket'],
    });
  }

  if (pathname === '/api/kid/game-report' && method === 'POST') {
    const body = await readJsonBody(init);
    const slug = String(body.appSlug ?? url.searchParams.get('slug') ?? 'game');
    const coins = Number(body.coins ?? 5);
    if (coins > 0) {
      awardCoins(state, profile.id, coins, 'GAME_MILESTONE', `Earned +${coins} Coins in ${slug}`, slug);
      recordActivity(state, profile.id, 'game', 'milestone', slug, `Earned +${coins} Coins`, slug);
      await commitDemoState(state, 'game_report');
    }
    return jsonResponse({ ok: true, balance: child.balance });
  }

  return null;
}
