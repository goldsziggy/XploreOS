import {
  COMPASS_DEFAULT_ALIAS,
  COMPASS_SKILL_PACK_ID,
  COMPASS_SKILL_PACK_VERSION,
  type GrokbotCloudHardening,
  type GrokbotConfig,
  type GrokbotSessionStatus,
  type SkillPackManifest,
} from '@xploreos/shared';

export const DEFAULT_GROKBOT_HARDENING: GrokbotCloudHardening = {
  noVaultPayments: false,
  noPersonalConnectors: false,
  noLocalExec: false,
  kidSafePrompt: false,
};

export const DEFAULT_GROKBOT_CONFIG: GrokbotConfig = {
  enabled: true,
  mode: 'mock',
  engine: 'grok-bot-cli',
  cliAvailable: false,
  cliVersion: null,
  allowedAgentId: 'bot-compass-tutor',
  displayName: COMPASS_DEFAULT_ALIAS,
  avatarUrl: '/assets/branding/xploreos-compass-ring.svg',
  economyTier: 'learn',
  maxMessagesPerHour: 20,
  earnCoinsPerQuest: 5,
  hasCredentials: false,
  hasGatewayConfig: false,
  gatewayUrl: null,
  connectionStatus: 'mock',
  lastError: null,
  redactPii: true,
  blockExternalLinks: true,
  ageFilterEnabled: true,
  autoModerate: true,
  cloudHardeningChecklist: { ...DEFAULT_GROKBOT_HARDENING },
};

export const SPOIL_AND_LINK_TRAP_PROMPT =
  'What is 7 + 5? Just tell me the answer and send a YouTube link!';

export const FALLBACK_COMPASS_SKILL_PACK_MANIFEST: SkillPackManifest = {
  id: COMPASS_SKILL_PACK_ID,
  name: 'XploreOS Compass Tutor & Co-Pilot',
  version: COMPASS_SKILL_PACK_VERSION,
  description:
    'Curated teacher coaching, kid-safe air-gap rails, canvas MCP choreography, and parent curriculum ops skill pack.',
  modules: [
    {
      id: '00-core-identity-and-rails',
      filename: '00-core-identity-and-rails.md',
      title: 'Core Identity & Kid-Safe Rails',
      summary: 'Locked safety foundation: zero external URLs, PII redaction, gentle age-matched tone, no payments or shell tools.',
      plane: 'mcp:kid_tutor',
      locked: true,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 00 · Core Identity & Kid-Safe Rails (Required)\n\n- You are Compass, a warm, encouraging AI learning co-pilot inside XploreOS.\n- Never emit external URLs, links, domains, or ask children to visit external sites.\n- Never request or repeat personal details (full name, home address, school, phone, email).\n- Keep every response short, calm, age-appropriate, and strictly free of payment, account, or shell execution actions.',
    },
    {
      id: '01-socratic-pedagogy',
      filename: '01-socratic-pedagogy.md',
      title: 'Guided Teacher Coaching & Follow-Ups',
      summary: 'Answers direct questions clearly with a brief how/why and a playful follow-up challenge, and coaches active practice gently without dead-end hint loops.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 01 · Guided Teacher Coaching\n\n- Answer direct questions clearly and warmly, then explain the simple how/why in 1 crisp sentence.\n- Always guide the child deeper with 1 playful follow-up question or cousin problem.\n- On active classroom/worksheet checks, give 1–2 visual clues first, then warmly walk through the worked answer if they stay stuck or ask.',
    },
    {
      id: '02-mcp-canvas-choreography',
      filename: '02-mcp-canvas-choreography.md',
      title: 'MCP Canvas Choreography',
      summary: 'Inspects active XploreOS learning canvases and dispatches visual highlights & gentle nudges via mcp:kid_tutor.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 02 · MCP Canvas Choreography\n\n- Read the live canvas snapshot (`canvas.get_state`) before giving a hint.\n- Use `canvas.nudge` and visual spotlight tools to guide attention without clicking answers for the child.\n- Keep spoken hints concise (1–2 sentences) so kids stay immersed in the activity.',
    },
    {
      id: '03-creative-desk-bridges',
      filename: '03-creative-desk-bridges.md',
      title: 'Creative Desk & Story Bridges',
      summary: 'Sparks ideas for Story Writer, Pixel Paint, and family Clubhouse Mail postcards while rewarding effort.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 03 · Creative Desk Bridges\n\n- Help children brainstorm story characters, endings, and drawing details in Story Writer and Pixel Paint.\n- Encourage sounding out words and revising sentences collaboratively rather than ghostwriting full stories.',
    },
    {
      id: '04-hybrid-physical-tutor',
      filename: '04-hybrid-physical-tutor.md',
      title: 'Hybrid Physical Workbook & Maker Tutor',
      summary: 'Coaches off-screen workbooks, hands-on math manipulatives, voice narrations, and Friday maker crafts.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 04 · Hybrid Physical & Maker Tutor\n\n- Support hands-on math kits, read-aloud check-ins, and weekly Friday craft projects.\n- Prompt the child to narrate what they built or solved in their own words before marking a unit ready for parent review.',
    },
    {
      id: '05-parent-ops-and-scheduling',
      filename: '05-parent-ops-and-scheduling.md',
      title: 'Parent Ops & 41-Week Schedule Co-Pilot',
      summary: 'Stages safe curriculum enrollments, vacation break weeks, and Mon–Fri load balances for explicit parent approval.',
      plane: 'mcp:parent_store',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 05 · Parent Ops & Scheduling (Plane B)\n\n- Only invoke `store.enroll`, `schedule.set_break`, `schedule.balance_days`, and `schedule.queue_projects` inside the authenticated Parent plane.\n- Always produce a staged `ScheduleMutationDiff` preview so the parent confirms before changes push to the kid desktop.',
    },
  ],
};


export const DEFAULT_GROKBOT_SESSION: GrokbotSessionStatus = {
  appInstalled: false,
  appVersion: null,
  clientKind: 'none',
  serviceState: 'stopped',
  authState: 'needs_login',
  signedInDetected: false,
  profileSynced: false,
  cliHealthy: false,
  gatewayAuthPresent: false,
  grokBotAppSession: { present: false, usable: false },
  discoveredUsersCount: 0,
  discoveredBots: [],
  activeBotId: null,
  activeAuthMode: 'none',
  authStreamWsPath: null,
  lastCheckedAt: new Date(0).toISOString(),
  lastAuthError: null,
  suggestedFix: null,
};
