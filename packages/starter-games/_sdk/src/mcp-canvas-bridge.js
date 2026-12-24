// XploreOS.mcp — Compass Co-Pilot canvas bridge (mcp:kid_tutor plane)
// Compass never mints coins or reveals answers — Socratic hints only.

export const SUPPORTED_MCP_COMMANDS = [
  'os.get_active_context',
  'os.get_checklist_progress',
  'os.focus_or_suggest_app',
  'voice.speak_hint',
  'parent.stage_kid_request',
  'writer.read_draft',
  'writer.insert_margin_seed',
  'planet.generate_svg_stamp',
  'planet.query_lore',
  'memory.get_typing_weak_keys',
  'canvas.get_state',
  'luk.inspect_mismatches',
  'luk.pulse_tiles',
  'phonogram.place_tiles',
  'phonogram.highlight_chunks',
  'mathbars.ghost_rod',
  'buglab.trace_execution',
  'buglab.step_highlight',
  'timeline.focus_era',
  'narration.evaluate_retelling',
  'school.stage_submission',
  'scrunchmap.start_hunt',
  'compass.set_bearing',
];

const MCP_LOCAL_HINTS = {
  'luk-logic-deck': [
    'luk.inspect_mismatches',
    [
      'Pick one pulsing tile and check its corners — which way does the small edge point?',
      'Compare that tile side by side with a matched neighbor — does it mirror or turn one quarter-step?',
      'Try one tiny choice: does the pointed edge match the top half or the bottom half of the tray card?',
    ],
  ],
  'wrap-ups-drill': [
    'mathbars.ghost_rod',
    [
      'Start with the bigger number — how many hops up to reach the next ten?',
      'Compare the open gap with the ghost rod length — which colored rod matches that span?',
      'Pick one small test: try one medium rod next to the outline, or combine two smaller rods?',
    ],
  ],
  'clockwork-bug-bot': [
    'buglab.trace_execution',
    [
      'Walk the bot one step at a time — where does it first leave the path?',
      'Pause right before the bump — which way is the bot facing before that step runs?',
      'At the highlighted block, should we test turning LEFT or turning RIGHT first?',
    ],
  ],
  'scrunchmap-caller': [
    'compass.set_bearing',
    [
      'Place your finger on the sea first — which coastline do you meet along the compass bearing?',
      'Check the compass rose bearing again — trace halfway across and name one mountain or river nearby!',
      'Should your finger slide slightly North or South of the landmark you just spotted?',
    ],
  ],
  'dispatch-desk': [
    'canvas.get_state',
    [
      'Look closely at the clues — which detail did you notice first?',
      'Compare two neighboring clues — what single feature do they share?',
      'Check the first highlighted clue or try a Core warm-up round?',
    ],
  ],
};

function mcpLocalCommand(appSlug, hintAttemptCount = 1) {
  const rung = hintAttemptCount <= 1 ? 1 : hintAttemptCount === 2 ? 2 : 3;
  const preset = MCP_LOCAL_HINTS[appSlug] || [
    'canvas.get_state',
    [
      'Tell me what you tried so far — what is the very first clue you notice?',
      'Try a tiny parallel example first — what changes when you test one piece?',
      'Pick one small next step to test, or switch to a Medium warm-up?',
    ],
  ];
  const spokenHint = Array.isArray(preset[1]) ? preset[1][rung - 1] : preset[1];
  return {
    commandId: `local-${appSlug}-${Date.now().toString(36)}`,
    appSlug,
    toolName: preset[0],
    args: { socraticRung: rung },
    spokenHint,
    displayTag: `[mcp: ${preset[0]}]`,
    createdAt: new Date().toISOString(),
  };
}

export function createMcpCanvasBridge({ alone, ask, gameSlug, speakLine }) {
  const mcpRegistration = { appSlug: '', appTitle: '', getState: null, onCommand: null };
  const mcpCommandListeners = new Set();
  const mcpSeenCommandIds = [];
  let mcpLastState = {};
  let mcpLastMeta = {};
  let mcpPushTimer = 0;
  let mcpHintAttemptCount = 0;

  function mcpAppSlug() {
    return mcpRegistration.appSlug || gameSlug();
  }

  function mcpBuildSnapshot(state, meta) {
    const m = meta && typeof meta === 'object' ? meta : {};
    const mergedState = state && typeof state === 'object' ? { ...state } : {};
    if (mergedState.hintAttemptCount === undefined && mcpHintAttemptCount > 0) {
      mergedState.hintAttemptCount = mcpHintAttemptCount;
    }
    const snapshot = {
      appSlug: mcpAppSlug(),
      appTitle: String(m.appTitle || mcpRegistration.appTitle || (typeof document !== 'undefined' && document.title) || mcpAppSlug()),
      state: mergedState,
      updatedAt: new Date().toISOString(),
    };
    if (m.enrollmentId !== undefined) snapshot.enrollmentId = m.enrollmentId;
    if (typeof m.unitNumber === 'number' && m.unitNumber >= 0) snapshot.unitNumber = Math.floor(m.unitNumber);
    if (typeof m.prompt === 'string') snapshot.prompt = m.prompt;
    return snapshot;
  }

  function mcpCurrentState() {
    if (typeof mcpRegistration.getState === 'function') {
      try {
        const s = mcpRegistration.getState();
        if (s && typeof s === 'object') return s;
      } catch {}
    }
    return mcpLastState;
  }

  function mcpDispatchCommand(command) {
    if (!command || typeof command !== 'object') return;
    const tool = String(command.toolName || '');
    const isGlobalOsTool = tool.startsWith('voice.') || tool.startsWith('os.') || tool.startsWith('parent.');
    if (!isGlobalOsTool && command.appSlug && command.appSlug !== mcpAppSlug()) return;
    if (command.commandId) {
      if (mcpSeenCommandIds.includes(command.commandId)) return;
      mcpSeenCommandIds.push(command.commandId);
      if (mcpSeenCommandIds.length > 40) mcpSeenCommandIds.shift();
    }
    if (typeof mcpRegistration.onCommand === 'function') {
      try {
        mcpRegistration.onCommand(command);
      } catch {}
    }
    for (const listener of mcpCommandListeners) {
      try {
        listener(command);
      } catch {}
    }
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('xploreos:mcp-command', { detail: command }));
    }
    const spoken =
      tool === 'voice.speak_hint' && typeof command.args?.text === 'string' && command.args.text.trim()
        ? command.args.text.trim()
        : typeof command.spokenHint === 'string'
          ? command.spokenHint.trim()
          : '';
    if (spoken) {
      void speakLine(spoken);
    }
  }

  function mcpRespondState(requestId) {
    const snapshot = mcpBuildSnapshot(mcpCurrentState(), mcpLastMeta);
    if (alone || typeof window === 'undefined') return snapshot;
    window.parent.postMessage({ type: 'XPLOREOS_MCP_STATE', requestId, snapshot }, '*');
    return snapshot;
  }

  function mcpRegisterApp(appSlug, handlers) {
    const h = handlers && typeof handlers === 'object' ? handlers : {};
    mcpRegistration.appSlug = String(appSlug || gameSlug());
    mcpRegistration.appTitle = typeof h.appTitle === 'string' ? h.appTitle : mcpRegistration.appTitle;
    mcpRegistration.getState = typeof h.getState === 'function' ? h.getState : null;
    mcpRegistration.onCommand = typeof h.onCommand === 'function' ? h.onCommand : null;
    return () => {
      if (mcpRegistration.appSlug !== String(appSlug || gameSlug())) return;
      mcpRegistration.getState = null;
      mcpRegistration.onCommand = null;
    };
  }

  function mcpOnCommand(listener) {
    if (typeof listener !== 'function') return () => {};
    mcpCommandListeners.add(listener);
    return () => mcpCommandListeners.delete(listener);
  }

  function mcpResetHintAttempts() {
    mcpHintAttemptCount = 0;
  }

  function mcpPushState(state, meta) {
    if (state && typeof state === 'object') mcpLastState = state;
    if (meta && typeof meta === 'object') mcpLastMeta = { ...mcpLastMeta, ...meta };
    if (typeof window === 'undefined') return;
    if (mcpPushTimer) window.clearTimeout(mcpPushTimer);
    mcpPushTimer = window.setTimeout(() => {
      mcpPushTimer = 0;
      const snapshot = mcpBuildSnapshot(mcpLastState, mcpLastMeta);
      if (alone) {
        window.__xploreosMcpLastSnapshot = snapshot;
        return;
      }
      window.parent.postMessage({ type: 'XPLOREOS_MCP_STATE', snapshot }, '*');
    }, 250);
  }

  async function mcpAskCoPilot(opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const appSlug = mcpAppSlug();
    const baseState = o.state && typeof o.state === 'object' ? { ...o.state } : { ...mcpCurrentState() };
    const explicitAttempt =
      typeof o.hintAttemptCount === 'number' && Number.isFinite(o.hintAttemptCount)
        ? Math.max(1, Math.floor(o.hintAttemptCount))
        : typeof baseState.hintAttemptCount === 'number' && Number.isFinite(baseState.hintAttemptCount)
          ? Math.max(1, Math.floor(baseState.hintAttemptCount))
          : typeof baseState.hintsUsed === 'number' && Number.isFinite(baseState.hintsUsed) && baseState.hintsUsed > 0
            ? Math.floor(baseState.hintsUsed)
            : null;
    if (explicitAttempt !== null) {
      mcpHintAttemptCount = explicitAttempt;
    } else if (o.nudge !== false) {
      mcpHintAttemptCount += 1;
    }
    const attemptCount = Math.max(1, mcpHintAttemptCount || 1);
    const state = { ...baseState, hintAttemptCount: attemptCount };

    if (alone) {
      const command = mcpLocalCommand(appSlug, attemptCount);
      mcpDispatchCommand(command);
      return command;
    }
    const command = await ask(
      'XPLOREOS_MCP_ASK',
      {
        appSlug,
        prompt: typeof o.prompt === 'string' ? o.prompt : undefined,
        nudge: Boolean(o.nudge),
        hintAttemptCount: attemptCount,
        state,
      },
      15000
    );
    if (command && typeof command === 'object' && command.toolName) return command;
    const fallback = mcpLocalCommand(appSlug, attemptCount);
    mcpDispatchCommand(fallback);
    return fallback;
  }

  const mcp = {
    supportedCommands: SUPPORTED_MCP_COMMANDS,
    registerApp: mcpRegisterApp,
    onCommand: mcpOnCommand,
    resetHintAttempts: mcpResetHintAttempts,
    pushState: mcpPushState,
    askCoPilot: mcpAskCoPilot,
    getSnapshot: () => mcpBuildSnapshot(mcpCurrentState(), mcpLastMeta),
  };

  return { mcp, mcpDispatchCommand, mcpRespondState };
}
