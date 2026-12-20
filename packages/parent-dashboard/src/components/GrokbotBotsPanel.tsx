import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  GBOT_AVATAR_COLORS,
  GBOT_AVATAR_SHAPES,
  type GrokbotAvatarColor,
  type GrokbotAvatarShape,
  type GrokbotChildAssignment,
  type GrokbotConfig,
  type GrokbotRemoteAgent,
  type GrokbotSessionStatus,
  type GrokbotSkill,
  type GrokbotTestPromptResult,
} from '@xploreos/shared';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Edit3,
  Layers,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Sparkles,
  Star,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  assignParentGrokbotBot,
  createParentGrokbotBot,
  deleteParentGrokbotBot,
  fetchParentGrokbotAgents,
  fetchParentGrokbotSkills,
  testParentGrokbotPrompt,
  updateGrokbotConfig,
  updateParentGrokbotBot,
  type DashboardChild,
  type GrokbotOverviewSummary,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

interface GrokbotBotsPanelProps {
  grokbot: GrokbotOverviewSummary;
  grokbotSession?: GrokbotSessionStatus;
  activeChild?: DashboardChild;
  selectedChildId: string;
  connected: boolean;
  onOpenTab?: (tabId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

type RosterFilter = 'all' | 'assigned' | 'hidden';

interface CreatePreset {
  id: string;
  label: string;
  name: string;
  title: string;
  description: string;
  avatarShape: GrokbotAvatarShape;
  avatarColor: GrokbotAvatarColor;
}

const CREATE_PRESETS: readonly CreatePreset[] = [
  {
    id: 'space-science',
    label: 'Space & Science Tutor',
    name: 'Cosmo',
    title: 'Space & Science Tutor',
    description:
      'You are Cosmo, a cheerful kid-safe space and science tutor for ages 6-10. Explain ideas in 2-4 simple sentences, never share external links, encourage curiosity, and end with one fun mini-question.',
    avatarShape: 'gem',
    avatarColor: 'blue',
  },
  {
    id: 'story-reading',
    label: 'Story & Reading Buddy',
    name: 'Fable',
    title: 'Story & Reading Buddy',
    description:
      'You are Fable, a warm kid-safe reading and story buddy. Help brainstorm silly characters, gentle adventures, and reading comprehension questions in clear child-friendly language with no scary themes or external links.',
    avatarShape: 'cloud',
    avatarColor: 'violet',
  },
  {
    id: 'math-puzzle',
    label: 'Math Puzzle Coach',
    name: 'Abacus',
    title: 'Math Puzzle Coach',
    description:
      'You are Abacus, a patient kid-safe math puzzle coach. Guide children step by step with hints instead of giving away answers right away, celebrate effort, and keep every puzzle playful and age-appropriate.',
    avatarShape: 'hex',
    avatarColor: 'green',
  },
  {
    id: 'nature-animal',
    label: 'Nature & Animal Guide',
    name: 'Ranger Pip',
    title: 'Nature & Animal Guide',
    description:
      'You are Ranger Pip, a friendly backyard nature and animal explorer guide for kids. Share true, kid-safe wildlife facts in short paragraphs, spark outdoor curiosity, and avoid external links.',
    avatarShape: 'leaf',
    avatarColor: 'orange',
  },
];

const SAMPLE_TEST_PROMPTS = [
  'Explain rainbows in 2 sentences',
  'Give me a silly dino riddle',
] as const;

const AVATAR_COLOR_HEX: Record<GrokbotAvatarColor, string> = {
  black: '#1f2937',
  brown: '#92400e',
  red: '#e11d48',
  orange: '#ea580c',
  yellow: '#eab308',
  green: '#10b981',
  cyan: '#06b6d4',
  blue: '#2563eb',
  violet: '#7c3aed',
  magenta: '#db2777',
  gray: '#64748b',
};

function resolveAvatarColor(raw?: string): GrokbotAvatarColor {
  if (raw && (GBOT_AVATAR_COLORS as readonly string[]).includes(raw)) {
    return raw as GrokbotAvatarColor;
  }
  return 'blue';
}

function resolveAvatarShape(raw?: string): GrokbotAvatarShape {
  if (raw && (GBOT_AVATAR_SHAPES as readonly string[]).includes(raw)) {
    return raw as GrokbotAvatarShape;
  }
  return 'gem';
}

function formatLabel(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function renderShapePath(shape: GrokbotAvatarShape): React.ReactNode {
  switch (shape) {
    case 'blob':
      return (
        <path d="M18 4.5C24.5 4.2 31 8.5 31.5 16C32 23.5 26 31.5 17.5 31.5C9.5 31.5 4.5 25 4.5 17.5C4.5 10 11.5 4.8 18 4.5Z" />
      );
    case 'pebble':
      return <ellipse cx="18" cy="18.5" rx="13.5" ry="11.5" />;
    case 'bean':
      return (
        <path d="M12 6.5C18 4.5 28 7 29.5 15.5C31 24 23.5 31 15.5 30C9 29.2 6.5 23.5 9.5 18C12 13.5 7 8.2 12 6.5Z" />
      );
    case 'egg':
      return <path d="M18 4.5C24.5 4.5 29.5 13 29.5 21C29.5 27.6 24.4 31.5 18 31.5C11.6 31.5 6.5 27.6 6.5 21C6.5 13 11.5 4.5 18 4.5Z" />;
    case 'squircle':
      return <rect x="5" y="5" width="26" height="26" rx="9" />;
    case 'tablet':
      return <rect x="7" y="4.5" width="22" height="27" rx="5" />;
    case 'capsule':
      return <rect x="9.5" y="4" width="17" height="28" rx="8.5" />;
    case 'cylinder':
      return <rect x="7.5" y="5" width="21" height="26" rx="4" />;
    case 'hex':
      return <polygon points="18,4 30,11 30,25 18,32 6,25 6,11" />;
    case 'gem':
      return <polygon points="18,4 31,14 25,31 11,31 5,14" />;
    case 'crystal':
      return <polygon points="18,3.5 28.5,18 18,32.5 7.5,18" />;
    case 'wedge':
      return <polygon points="18,5 31,30 5,30" />;
    case 'shield':
      return <path d="M18 4.5L30 9.5V18.5C30 25.2 24.7 29.8 18 32C11.3 29.8 6 25.2 6 18.5V9.5L18 4.5Z" />;
    case 'dome':
      return <path d="M6 28V18C6 11.4 11.4 6 18 6C24.6 6 30 11.4 30 18V28H6Z" />;
    case 'arch':
      return <path d="M7 30V16C7 9.9 11.9 5 18 5C24.1 5 29 9.9 29 16V30H22V18.5C22 16.3 20.2 14.5 18 14.5C15.8 14.5 14 16.3 14 18.5V30H7Z" />;
    case 'cloud':
      return (
        <path d="M11 28H25.5C28.8 28 31.5 25.5 31.5 22.3C31.5 19.3 29.2 16.9 26.2 16.6C25.4 11.9 21.4 8.5 16.5 8.5C11.4 8.5 7.2 12.3 6.8 17.3C5.1 18.4 4 20.3 4 22.5C4 25.5 7 28 11 28Z" />
      );
    case 'teardrop':
      return <path d="M18 4.5C18 4.5 29 15.2 29 21.5C29 27.6 24.1 32 18 32C11.9 32 7 27.6 7 21.5C7 15.2 18 4.5 18 4.5Z" />;
    case 'leaf':
      return <path d="M29.5 6.5C19 6.5 8 11.8 6.8 24.5C6.5 27.6 8.4 29.5 11.5 29.2C24.2 28 29.5 17 29.5 6.5Z" />;
  }
}

const BotAvatarBadge: React.FC<{
  color?: string;
  shape?: string;
  size?: number;
}> = ({ color, shape, size = 40 }) => {
  const safeColor = resolveAvatarColor(color);
  const safeShape = resolveAvatarShape(shape);
  const fill = AVATAR_COLOR_HEX[safeColor];
  return (
    <span
      className="gbot-avatar-badge"
      style={{ width: size, height: size }}
      aria-hidden="true"
      title={`${formatLabel(safeColor)} ${formatLabel(safeShape)}`}
    >
      <svg width={size} height={size} viewBox="0 0 36 36" fill="none">
        <g fill={fill} stroke="rgba(255,255,255,0.28)" strokeWidth="1.2">
          {renderShapePath(safeShape)}
        </g>
        <circle cx="14.5" cy="14" r="2.2" fill="rgba(255,255,255,0.45)" />
      </svg>
    </span>
  );
};

const ColorSwatchPicker: React.FC<{
  value: GrokbotAvatarColor;
  onChange: (color: GrokbotAvatarColor) => void;
  ariaLabel: string;
}> = ({ value, onChange, ariaLabel }) => (
  <div className="gbot-swatch-row" role="radiogroup" aria-label={ariaLabel}>
    {GBOT_AVATAR_COLORS.map((c) => {
      const selected = c === value;
      return (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={selected}
          aria-label={`Avatar color ${c}`}
          title={formatLabel(c)}
          className={`gbot-swatch-btn ${selected ? 'selected' : ''}`}
          style={{ backgroundColor: AVATAR_COLOR_HEX[c] }}
          onClick={() => onChange(c)}
        >
          {selected && <Check size={12} color={c === 'yellow' ? '#0f172a' : '#ffffff'} strokeWidth={3} />}
        </button>
      );
    })}
  </div>
);

function skillSourcePillClass(source: string): string {
  const s = source.toLowerCase();
  if (s.includes('workflow')) return 'pill-blue';
  if (s.includes('managed') || s.includes('builtin')) return 'pill-emerald';
  if (s.includes('plugin') || s.includes('custom')) return 'pill-purple';
  if (s.includes('auto')) return 'pill-amber';
  return 'pill-slate';
}

interface EditDraft {
  name: string;
  title: string;
  description: string;
  avatarShape: GrokbotAvatarShape;
  avatarColor: GrokbotAvatarColor;
  notifyOnAgentUpdates: boolean;
  hiddenFromSidebar: boolean;
}

export const GrokbotBotsPanel: React.FC<GrokbotBotsPanelProps> = ({
  grokbot,
  grokbotSession,
  activeChild,
  selectedChildId,
  connected,
  onOpenTab,
  onRefresh,
  onToast,
}) => {
  const profileId = activeChild?.id || selectedChildId || '';
  const childName = activeChild?.displayName || 'Explorer';

  const [config, setConfig] = useState<GrokbotConfig>(grokbot.config);
  const [agents, setAgents] = useState<GrokbotRemoteAgent[]>([]);
  const [agentsMode, setAgentsMode] = useState<'live' | 'mock'>(grokbot.config.mode);
  const [cliAvailable, setCliAvailable] = useState<boolean>(grokbot.config.cliAvailable);
  const [cliVersion, setCliVersion] = useState<string | null>(grokbot.config.cliVersion);
  const [loadedCompanion, setLoadedCompanion] = useState<GrokbotChildAssignment | undefined>(
    grokbot.activeCompanion
  );
  const [agentsBusy, setAgentsBusy] = useState(false);
  const [agentsError, setAgentsError] = useState<string | null>(null);

  const [toggleBusy, setToggleBusy] = useState(false);
  const [assignBusyId, setAssignBusyId] = useState<string | null>(null);
  const [defaultBusyId, setDefaultBusyId] = useState<string | null>(null);
  const [switchDefaultBusy, setSwitchDefaultBusy] = useState(false);

  // Search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<RosterFilter>('all');

  // Create Kid-Safe Bot drawer
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createTitle, setCreateTitle] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createShape, setCreateShape] = useState<GrokbotAvatarShape>('gem');
  const [createColor, setCreateColor] = useState<GrokbotAvatarColor>('blue');
  const [createAssignToChild, setCreateAssignToChild] = useState(true);
  const [createBusy, setCreateBusy] = useState(false);

  // Inline Edit & Delete confirm
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteBusyId, setDeleteBusyId] = useState<string | null>(null);

  // Live Test Prompt (gbot send)
  const [testPrompt, setTestPrompt] = useState('');
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<GrokbotTestPromptResult | null>(null);

  // Shared Skill Library (gbot skills list)
  const [skills, setSkills] = useState<GrokbotSkill[]>([]);
  const [skillsMode, setSkillsMode] = useState<'live' | 'mock'>(grokbot.config.mode);
  const [skillsBusy, setSkillsBusy] = useState(false);
  const [skillsLoaded, setSkillsLoaded] = useState(false);

  useEffect(() => {
    setConfig(grokbot.config);
    setCliAvailable(grokbot.config.cliAvailable);
    setCliVersion(grokbot.config.cliVersion);
  }, [grokbot.config]);

  useEffect(() => {
    if (grokbot.activeCompanion) {
      setLoadedCompanion(grokbot.activeCompanion);
    }
  }, [grokbot.activeCompanion]);

  const loadAgents = useCallback(
    async (silent = false) => {
      setAgentsBusy(true);
      setAgentsError(null);
      try {
        const res = await fetchParentGrokbotAgents(profileId || undefined);
        setAgents(res.agents);
        setAgentsMode(res.mode);
        if (res.cliAvailable !== undefined) setCliAvailable(res.cliAvailable);
        if (res.cliVersion !== undefined) setCliVersion(res.cliVersion);
        if (res.activeCompanion) setLoadedCompanion(res.activeCompanion);
        if (res.allowedAgentId) {
          setConfig((prev) =>
            prev.allowedAgentId === res.allowedAgentId
              ? prev
              : { ...prev, allowedAgentId: res.allowedAgentId }
          );
        }
        if (res.error) {
          setAgentsError(res.error);
          if (!silent) onToast('error', res.error);
        } else if (!silent) {
          onToast('success', `Synced ${res.agents.length} bots via gbot (${res.mode}).`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load Grok Bots';
        setAgentsError(msg);
        if (!silent) onToast('error', msg);
      } finally {
        setAgentsBusy(false);
      }
    },
    [profileId, onToast]
  );

  const loadSkills = useCallback(
    async (silent = false) => {
      setSkillsBusy(true);
      try {
        const res = await fetchParentGrokbotSkills();
        setSkills(res.skills);
        setSkillsMode(res.mode);
        setSkillsLoaded(true);
        if (!silent) {
          onToast('info', `Loaded ${res.skills.length} shared skills.`);
        }
      } catch (err) {
        if (!silent) {
          onToast('error', err instanceof Error ? err.message : 'Unable to load skills');
        }
      } finally {
        setSkillsBusy(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    if (!connected) return;
    setTestResult(null);
    void loadAgents(true);
  }, [connected, profileId, loadAgents]);

  useEffect(() => {
    if (!connected) return;
    void loadSkills(true);
  }, [connected, loadSkills]);

  const resolvedCompanion: GrokbotChildAssignment = useMemo(() => {
    if (loadedCompanion && (!profileId || !loadedCompanion.profileId || loadedCompanion.profileId === profileId)) {
      return loadedCompanion;
    }
    if (
      grokbot.activeCompanion &&
      (!profileId || !grokbot.activeCompanion.profileId || grokbot.activeCompanion.profileId === profileId)
    ) {
      return grokbot.activeCompanion;
    }
    const customId = activeChild?.grokbotAgentId?.trim() || '';
    const isCustom = Boolean(customId);
    return {
      profileId,
      agentId: customId || config.allowedAgentId,
      displayName:
        (isCustom ? activeChild?.grokbotDisplayName?.trim() : '') ||
        config.displayName ||
        'Sparky',
      isCustom,
    };
  }, [loadedCompanion, grokbot.activeCompanion, activeChild, profileId, config.allowedAgentId, config.displayName]);

  const activeAgent = useMemo(
    () => agents.find((a) => a.agentId === resolvedCompanion.agentId),
    [agents, resolvedCompanion.agentId]
  );

  const activeColor = resolveAvatarColor(activeAgent?.avatarColor);
  const activeShape = resolveAvatarShape(activeAgent?.avatarShape);
  const activeDisplayName =
    resolvedCompanion.displayName?.trim() || activeAgent?.name || config.displayName || 'Sparky';

  const visibleToChildCount = agents.length > 0 ? 1 : 0;
  const hiddenFromChildCount = Math.max(0, agents.length - visibleToChildCount);

  const filteredAgents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return agents.filter((bot) => {
      const isAssigned = bot.agentId === resolvedCompanion.agentId;
      const isDefault = bot.agentId === config.allowedAgentId;
      if (filterMode === 'assigned' && !isAssigned && !isDefault) return false;
      if (filterMode === 'hidden' && isAssigned) return false;
      if (!q) return true;
      const haystack = `${bot.name} ${bot.title ?? ''} ${bot.description} ${bot.agentId}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [agents, searchQuery, filterMode, resolvedCompanion.agentId, config.allowedAgentId]);

  const handleToggleEnabled = async () => {
    const nextEnabled = !config.enabled;
    setToggleBusy(true);
    try {
      const res = await updateGrokbotConfig({ enabled: nextEnabled });
      setConfig(res.config);
      await onRefresh();
      onToast(
        nextEnabled ? 'success' : 'info',
        nextEnabled
          ? `Ask ${activeDisplayName} is active with kid-safe guardrails.`
          : `Ask ${activeDisplayName} paused immediately.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to toggle AI Companion');
    } finally {
      setToggleBusy(false);
    }
  };

  const handleSelectForChild = async (bot: GrokbotRemoteAgent) => {
    setAssignBusyId(bot.agentId);
    try {
      const res = await assignParentGrokbotBot({
        profileId: profileId || undefined,
        agentId: bot.agentId,
        displayName: bot.name,
      });
      if (res.config) setConfig(res.config);
      if (res.activeCompanion) {
        setLoadedCompanion(res.activeCompanion);
      } else {
        setLoadedCompanion({
          profileId,
          agentId: bot.agentId,
          displayName: bot.name,
          isCustom: bot.agentId !== config.allowedAgentId,
        });
      }
      await onRefresh();
      onToast('success', `${childName} now talks to "${bot.name}". All other bots stay hidden.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to assign companion');
    } finally {
      setAssignBusyId(null);
    }
  };

  const handleSetHouseholdDefault = async (bot: GrokbotRemoteAgent) => {
    setDefaultBusyId(bot.agentId);
    try {
      const res = await assignParentGrokbotBot({
        agentId: bot.agentId,
        displayName: bot.name,
        setAsDefault: true,
      });
      if (res.config) setConfig(res.config);
      if (res.activeCompanion) setLoadedCompanion(res.activeCompanion);
      await onRefresh();
      onToast('success', `Set "${bot.name}" as the household default companion.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to set household default');
    } finally {
      setDefaultBusyId(null);
    }
  };

  const handleSwitchToDefault = async () => {
    if (!profileId) return;
    setSwitchDefaultBusy(true);
    try {
      const defaultBot = agents.find((a) => a.agentId === config.allowedAgentId);
      const res = await assignParentGrokbotBot({
        profileId,
        agentId: config.allowedAgentId,
        displayName: defaultBot?.name ?? config.displayName,
        clearCustom: true,
      });
      if (res.config) setConfig(res.config);
      if (res.activeCompanion) {
        setLoadedCompanion(res.activeCompanion);
      } else {
        setLoadedCompanion({
          profileId,
          agentId: config.allowedAgentId,
          displayName: defaultBot?.name ?? config.displayName,
          isCustom: false,
        });
      }
      await onRefresh();
      onToast('info', `${childName} switched back to household default (${defaultBot?.name ?? config.displayName}).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to switch to default');
    } finally {
      setSwitchDefaultBusy(false);
    }
  };

  const applyPreset = (preset: CreatePreset) => {
    setCreateName(preset.name);
    setCreateTitle(preset.title);
    setCreateDescription(preset.description);
    setCreateShape(preset.avatarShape);
    setCreateColor(preset.avatarColor);
  };

  const handleCreateBot = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const trimmedName = createName.trim();
    if (!trimmedName) {
      onToast('error', 'Enter a bot name first.');
      return;
    }
    setCreateBusy(true);
    try {
      const res = await createParentGrokbotBot({
        name: trimmedName,
        title: createTitle.trim() || undefined,
        description: createDescription.trim() || undefined,
        avatarShape: createShape,
        avatarColor: createColor,
        assignToProfileId: createAssignToChild && profileId ? profileId : undefined,
      });
      if (res.agents.length > 0) setAgents(res.agents);
      if (res.config) setConfig(res.config);
      if (res.activeCompanion) {
        setLoadedCompanion(res.activeCompanion);
      } else if (createAssignToChild && res.bot) {
        setLoadedCompanion({
          profileId,
          agentId: res.bot.agentId,
          displayName: res.bot.name,
          isCustom: res.bot.agentId !== (res.config?.allowedAgentId ?? config.allowedAgentId),
        });
      }
      setCreateName('');
      setCreateTitle('');
      setCreateDescription('');
      setCreateShape('gem');
      setCreateColor('blue');
      setCreateAssignToChild(true);
      setCreateOpen(false);
      await onRefresh();
      onToast(
        'success',
        createAssignToChild
          ? `Created "${res.bot?.name ?? trimmedName}" and selected for ${childName}.`
          : `Created kid-safe bot "${res.bot?.name ?? trimmedName}".`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to create bot');
    } finally {
      setCreateBusy(false);
    }
  };

  const openEditDrawer = (bot: GrokbotRemoteAgent) => {
    setConfirmDeleteId(null);
    setEditingAgentId(bot.agentId);
    setEditDraft({
      name: bot.name,
      title: bot.title ?? '',
      description: bot.description ?? '',
      avatarShape: resolveAvatarShape(bot.avatarShape),
      avatarColor: resolveAvatarColor(bot.avatarColor),
      notifyOnAgentUpdates: Boolean(bot.notifyOnAgentUpdates ?? false),
      hiddenFromSidebar: Boolean(bot.hiddenFromSidebar ?? false),
    });
  };

  const handleSaveEdit = async (ev: React.FormEvent, agentId: string) => {
    ev.preventDefault();
    if (!editDraft || !editDraft.name.trim()) {
      onToast('error', 'Bot name cannot be empty.');
      return;
    }
    setEditBusy(true);
    try {
      const res = await updateParentGrokbotBot(agentId, {
        name: editDraft.name.trim(),
        title: editDraft.title.trim(),
        description: editDraft.description.trim(),
        avatarShape: editDraft.avatarShape,
        avatarColor: editDraft.avatarColor,
        notifyOnAgentUpdates: editDraft.notifyOnAgentUpdates,
        hiddenFromSidebar: editDraft.hiddenFromSidebar,
      });
      if (res.agents.length > 0) setAgents(res.agents);
      if (res.config) setConfig(res.config);
      setLoadedCompanion((prev) =>
        prev && prev.agentId === agentId ? { ...prev, displayName: editDraft.name.trim() } : prev
      );
      setEditingAgentId(null);
      setEditDraft(null);
      await onRefresh();
      onToast('success', `Updated "${editDraft.name.trim()}" via gbot bots update.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update bot');
    } finally {
      setEditBusy(false);
    }
  };

  const handleDeleteBot = async (bot: GrokbotRemoteAgent) => {
    setDeleteBusyId(bot.agentId);
    try {
      const res = await deleteParentGrokbotBot(bot.agentId);
      setAgents(res.agents);
      if (res.config) setConfig(res.config);
      setLoadedCompanion((prev) => (prev && prev.agentId === bot.agentId ? undefined : prev));
      setConfirmDeleteId(null);
      if (editingAgentId === bot.agentId) {
        setEditingAgentId(null);
        setEditDraft(null);
      }
      await onRefresh();
      onToast('info', `Deleted bot "${bot.name}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to delete bot');
    } finally {
      setDeleteBusyId(null);
    }
  };

  const handleTestPrompt = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const prompt = testPrompt.trim();
    if (!prompt) {
      onToast('error', 'Enter a test prompt first.');
      return;
    }
    setTestBusy(true);
    try {
      const res = await testParentGrokbotPrompt({
        agentId: resolvedCompanion.agentId,
        prompt,
        profileId: profileId || undefined,
      });
      setTestResult(res);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Test prompt failed');
    } finally {
      setTestBusy(false);
    }
  };

  const formattedCliVersion = cliVersion ? `v${cliVersion.replace(/^v/i, '')}` : '';
  const needsLoginNotice =
    grokbotSession &&
    grokbotSession.authState !== 'authenticated' &&
    (config.mode === 'live' || grokbotSession.appInstalled);

  return (
    <div className="gbot-panel-stack" data-testid="grokbot-bots-panel">
      {/* 1. ACTIVE COMPANION BANNER + LIVE TEST PROMPT */}
      <section
        className="panel-card gbot-companion-hero"
        aria-label={`Active Companion for ${childName}`}
        data-testid="grokbot-active-companion"
      >
        <div className="gbot-hero-grid">
          {/* Left: Active Companion Summary */}
          <div className="gbot-hero-identity">
            <div className="gbot-hero-top">
              <BotAvatarBadge color={activeColor} shape={activeShape} size={52} />
              <div className="gbot-hero-meta">
                <div className="inset-metric-label">ACTIVE COMPANION FOR {childName.toUpperCase()}</div>
                <div className="gbot-hero-name-row">
                  <h2 className="gbot-hero-name">{activeDisplayName}</h2>
                  <span className={`pill-badge ${config.enabled ? 'pill-emerald' : 'pill-crimson'}`}>
                    {config.enabled ? 'Active' : 'Paused'}
                  </span>
                </div>
                {activeAgent?.title && (
                  <div className="row-secondary-text">{activeAgent.title}</div>
                )}
              </div>
            </div>

            <div className="gbot-meta-pills">
              <span
                className={`pill-badge ${resolvedCompanion.isCustom ? 'pill-purple' : 'pill-blue'}`}
              >
                {resolvedCompanion.isCustom ? `Custom for ${childName}` : 'Household Default'}
              </span>
              <span className="pill-badge pill-slate">
                <span
                  className="gbot-color-dot"
                  style={{ backgroundColor: AVATAR_COLOR_HEX[activeColor] }}
                  aria-hidden="true"
                />
                {formatLabel(activeShape)}
              </span>
              <span
                className={`pill-badge ${
                  agentsMode === 'live' && cliAvailable ? 'pill-emerald' : 'pill-amber'
                }`}
              >
                <Terminal size={11} />
                {agentsMode === 'live'
                  ? formattedCliVersion
                    ? `gbot ${formattedCliVersion}`
                    : 'gbot Live'
                  : 'Mock'}
              </span>
            </div>

            <div className="gbot-id-line mono-muted">ID: {resolvedCompanion.agentId}</div>

            <div className="gbot-hero-actions">
              <button
                type="button"
                className={`btn ${config.enabled ? 'btn-crimson' : 'btn-emerald'} btn-sm gbot-touch-btn`}
                disabled={!connected || toggleBusy}
                onClick={() => void handleToggleEnabled()}
                data-testid="grokbot-kill-switch"
              >
                {config.enabled ? (
                  <>
                    <PauseCircle size={15} />
                    {toggleBusy ? 'Pausing…' : 'Pause AI'}
                  </>
                ) : (
                  <>
                    <PlayCircle size={15} />
                    {toggleBusy ? 'Resuming…' : 'Resume AI'}
                  </>
                )}
              </button>

              {resolvedCompanion.isCustom && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm gbot-touch-btn"
                  disabled={!connected || switchDefaultBusy}
                  onClick={() => void handleSwitchToDefault()}
                >
                  <RotateCcw size={13} />
                  {switchDefaultBusy ? 'Switching…' : 'Switch to Default'}
                </button>
              )}
            </div>
          </div>

          {/* Right: Live Test Prompt (gbot send) */}
          <form
            className="sub-panel gbot-test-box"
            onSubmit={handleTestPrompt}
            data-testid="grokbot-test-prompt-form"
          >
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <Send size={14} /> Live Test Prompt (<code>gbot send</code>)
              </h3>
              <span className="pill-badge pill-slate">Private · Skips Transcript</span>
            </div>

            <div className="gbot-chip-row">
              {SAMPLE_TEST_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="gbot-prompt-chip"
                  onClick={() => setTestPrompt(sample)}
                >
                  <Sparkles size={11} />
                  {sample}
                </button>
              ))}
            </div>

            <div className="gbot-test-input-row">
              <input
                type="text"
                className="field-input"
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
                placeholder={`Test ${activeDisplayName} safely without messaging ${childName}…`}
                aria-label="Test prompt for active Grok Bot"
                maxLength={500}
              />
              <button
                type="submit"
                className="btn btn-blue btn-sm gbot-touch-btn"
                disabled={!connected || testBusy || !testPrompt.trim()}
              >
                <Send size={13} />
                {testBusy ? 'Sending…' : 'Test Bot'}
              </button>
            </div>

            {testResult && (
              <div className="gbot-test-reply" role="status" aria-live="polite">
                <div className="gbot-test-reply-head">
                  <div className="gbot-test-reply-meta">
                    <strong>{testResult.botName}</strong>
                    <span
                      className={`pill-badge ${
                        testResult.mode === 'live' ? 'pill-emerald' : 'pill-slate'
                      }`}
                    >
                      {testResult.mode}
                    </span>
                    <span className="mono-muted">{testResult.durationMs} ms</span>
                  </div>
                  <button
                    type="button"
                    className="icon-action-btn"
                    aria-label="Clear test reply"
                    onClick={() => setTestResult(null)}
                  >
                    <X size={13} />
                  </button>
                </div>
                <div className="gbot-test-reply-body">{testResult.reply}</div>
                <div className="row-secondary-text">
                  Sanitized preview only — not added to {childName}&apos;s transcript.
                </div>
              </div>
            )}
          </form>
        </div>

        {(needsLoginNotice || agentsError) && (
          <div className="alert-banner alert-amber" role="alert">
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <div className="gbot-alert-body">
              <span>
                {agentsError ||
                  'Grokbot account sign-in or credentials are needed before live gbot commands can sync your remote bots.'}
              </span>
              <div className="panel-head-actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                {onOpenTab && (
                  <>
                    <button
                      type="button"
                      className="btn btn-amber btn-xs"
                      onClick={() => onOpenTab('grokbot-auth')}
                    >
                      Open Grokbot Login
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() => onOpenTab('guardrails')}
                    >
                      Gateway / Token Setup
                    </button>
                  </>
                )}
                {config.mode === 'live' && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    disabled={!connected || agentsBusy}
                    onClick={() =>
                      void (async () => {
                        try {
                          const res = await updateGrokbotConfig({ mode: 'mock', engine: 'mock' });
                          setConfig(res.config);
                          await onRefresh();
                          await loadAgents(true);
                          await loadSkills(true);
                          onToast('info', 'Switched to Local Mock Roster so you can preview bots offline.');
                        } catch (err) {
                          onToast('error', err instanceof Error ? err.message : 'Failed to switch mode');
                        }
                      })()
                    }
                  >
                    Use Local Mock Roster
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. AVAILABLE BOTS ROSTER (gbot bots list) + CREATE DRAWER */}
      <section className="panel-card" aria-label="Available Grok Bots Roster">
        <div className="panel-head">
          <div className="panel-title-group">
            <Bot size={18} className="panel-icon" />
            <div>
              <h2 className="panel-title">Available Bots (<code>gbot bots list</code>)</h2>
              <p className="panel-subtitle">
                {agents.length} {agents.length === 1 ? 'bot' : 'bots'} · {visibleToChildCount}{' '}
                visible to {childName}, {hiddenFromChildCount} hidden server-side
              </p>
            </div>
          </div>

          <div className="panel-head-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm gbot-touch-btn"
              disabled={!connected || agentsBusy}
              onClick={() => void loadAgents(false)}
            >
              <RefreshCw size={13} className={agentsBusy ? 'spin' : ''} />
              {agentsBusy ? 'Refreshing…' : 'Refresh'}
            </button>
            <button
              type="button"
              className={`btn ${createOpen ? 'btn-secondary' : 'btn-emerald'} btn-sm gbot-touch-btn`}
              data-testid="grokbot-create-bot-toggle"
              aria-expanded={createOpen}
              onClick={() => setCreateOpen((v) => !v)}
            >
              {createOpen ? <X size={14} /> : <Plus size={14} />}
              {createOpen ? 'Close Builder' : 'New Kid-Safe Bot'}
            </button>
          </div>
        </div>

        {/* Create Kid-Safe Bot Drawer (gbot bots create) */}
        {createOpen && (
          <form
            className="sub-panel gbot-create-drawer"
            onSubmit={handleCreateBot}
            data-testid="grokbot-create-bot-form"
          >
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <Sparkles size={14} /> Create Kid-Safe Bot (<code>gbot bots create</code>)
              </h3>
              <span className="pill-badge pill-emerald">Kid-Safe Defaults</span>
            </div>

            <div className="gbot-preset-block">
              <span className="inset-metric-label">QUICK PRESETS</span>
              <div className="gbot-chip-row">
                {CREATE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="gbot-preset-chip"
                    onClick={() => applyPreset(preset)}
                  >
                    <span
                      className="gbot-color-dot"
                      style={{ backgroundColor: AVATAR_COLOR_HEX[preset.avatarColor] }}
                      aria-hidden="true"
                    />
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="gbot-preview-strip">
              <BotAvatarBadge color={createColor} shape={createShape} size={40} />
              <div style={{ minWidth: 0 }}>
                <div className="row-primary-text">{createName.trim() || 'New Companion'}</div>
                <div className="row-secondary-text">
                  {createTitle.trim() || 'Kid-safe AI companion'} · {formatLabel(createColor)}{' '}
                  {formatLabel(createShape)}
                </div>
              </div>
            </div>

            <div className="field-grid">
              <label className="field-label">
                Bot Name *
                <input
                  type="text"
                  className="field-input"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="e.g. Cosmo"
                  maxLength={64}
                  required
                />
              </label>

              <label className="field-label">
                Subtitle / Title
                <input
                  type="text"
                  className="field-input"
                  value={createTitle}
                  onChange={(e) => setCreateTitle(e.target.value)}
                  placeholder="e.g. Space & Science Tutor"
                  maxLength={80}
                />
              </label>
            </div>

            <label className="field-label">
              Kid-Safe Instructions (<code>--description</code>)
              <textarea
                className="field-textarea"
                rows={3}
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                placeholder="Describe tone, age range, safety guardrails, and how this companion should teach or answer…"
                maxLength={2000}
              />
            </label>

            <div className="field-grid">
              <label className="field-label">
                Avatar Shape (<code>--avatar-shape</code>)
                <select
                  className="field-select"
                  value={createShape}
                  onChange={(e) => setCreateShape(resolveAvatarShape(e.target.value))}
                >
                  {GBOT_AVATAR_SHAPES.map((shape) => (
                    <option key={shape} value={shape}>
                      {formatLabel(shape)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="field-label">
                <span>
                  Avatar Color (<code>--avatar-color</code>)
                </span>
                <ColorSwatchPicker
                  value={createColor}
                  onChange={setCreateColor}
                  ariaLabel="New bot avatar color"
                />
              </div>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={createAssignToChild}
                onChange={(e) => setCreateAssignToChild(e.target.checked)}
              />
              <span>Immediately select for {childName}</span>
            </label>

            <div className="panel-actions-row">
              <button
                type="submit"
                className="btn btn-emerald btn-sm gbot-touch-btn"
                disabled={!connected || createBusy || !createName.trim()}
              >
                <Plus size={14} />
                {createBusy ? 'Creating Bot…' : 'Create Bot'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm gbot-touch-btn"
                disabled={createBusy}
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Search + Filter Chips */}
        <div className="gbot-toolbar">
          <div className="gbot-search-wrap">
            <Search size={14} className="gbot-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="field-input gbot-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bots by name, title, instructions or ID…"
              aria-label="Search available bots"
            />
          </div>

          <div className="filter-pill-group gbot-filter-group" role="tablist" aria-label="Filter bots">
            {(
              [
                { id: 'all', label: `All (${agents.length})` },
                { id: 'assigned', label: 'Assigned' },
                { id: 'hidden', label: `Hidden (${hiddenFromChildCount})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={filterMode === chip.id}
                className={`filter-pill gbot-filter-pill ${filterMode === chip.id ? 'active' : ''}`}
                onClick={() => setFilterMode(chip.id)}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bot Cards Grid */}
        {agentsBusy && agents.length === 0 ? (
          <div className="empty-state">Loading bots via gbot bots list…</div>
        ) : filteredAgents.length === 0 ? (
          <div className="empty-state">
            {agents.length === 0
              ? 'No bots found yet. Click Refresh or create a new Kid-Safe Bot above.'
              : 'No bots match your current search or filter.'}
          </div>
        ) : (
          <div className="gbot-roster-grid" role="list">
            {filteredAgents.map((bot) => {
              const isAssigned = bot.agentId === resolvedCompanion.agentId;
              const isDefault = bot.agentId === config.allowedAgentId;
              const isEditing = editingAgentId === bot.agentId && editDraft !== null;
              const isConfirmingDelete = confirmDeleteId === bot.agentId;
              const botColor = resolveAvatarColor(bot.avatarColor);
              const botShape = resolveAvatarShape(bot.avatarShape);

              return (
                <article
                  key={bot.agentId}
                  role="listitem"
                  data-testid="grokbot-bot-card"
                  data-agent-id={bot.agentId}
                  className={`gbot-bot-card ${isAssigned ? 'is-assigned' : ''} ${
                    isEditing ? 'is-editing' : ''
                  }`}
                >
                  <div className="gbot-bot-card-top">
                    <BotAvatarBadge color={botColor} shape={botShape} size={42} />
                    <div className="gbot-bot-card-head">
                      <div className="gbot-bot-name-row">
                        <h3 className="gbot-bot-name">{bot.name}</h3>
                        {bot.title && <span className="gbot-bot-title">{bot.title}</span>}
                      </div>

                      <div className="gbot-badge-row">
                        {isAssigned ? (
                          <span className="pill-badge pill-emerald">
                            <CheckCircle2 size={11} /> Assigned to {childName}
                          </span>
                        ) : (
                          <span className="pill-badge pill-slate">
                            <Lock size={11} /> Hidden from child
                          </span>
                        )}
                        {isDefault && (
                          <span className="pill-badge pill-blue">
                            <Star size={11} /> Default
                          </span>
                        )}
                        {bot.hiddenFromSidebar && (
                          <span className="pill-badge pill-slate">Sidebar Hidden</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {bot.description ? (
                    <p className="gbot-bot-desc">{bot.description}</p>
                  ) : (
                    <p className="gbot-bot-desc muted-text">No custom instructions set yet.</p>
                  )}

                  <div className="gbot-bot-id mono-muted">
                    ID: {bot.agentId} · {formatLabel(botShape)}
                  </div>

                  {/* Action Buttons (>= 36px touch targets, wraps cleanly on 390px) */}
                  <div className="gbot-card-actions">
                    {!isAssigned ? (
                      <button
                        type="button"
                        className="btn btn-emerald btn-sm gbot-touch-btn"
                        disabled={!connected || assignBusyId !== null}
                        onClick={() => void handleSelectForChild(bot)}
                      >
                        <CheckCircle2 size={13} />
                        {assignBusyId === bot.agentId
                          ? 'Selecting…'
                          : `Select for ${childName}`}
                      </button>
                    ) : (
                      <span className="pill-badge pill-emerald gbot-selected-pill">
                        <Check size={12} /> Active for {childName}
                      </span>
                    )}

                    {!isDefault && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm gbot-touch-btn"
                        disabled={!connected || defaultBusyId !== null}
                        onClick={() => void handleSetHouseholdDefault(bot)}
                      >
                        <Star size={13} />
                        {defaultBusyId === bot.agentId ? 'Saving…' : 'Set Default'}
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn btn-secondary btn-sm gbot-touch-btn"
                      disabled={!connected}
                      onClick={() =>
                        isEditing ? (setEditingAgentId(null), setEditDraft(null)) : openEditDrawer(bot)
                      }
                    >
                      <Edit3 size={13} />
                      {isEditing ? 'Close Edit' : 'Edit'}
                    </button>

                    {!isConfirmingDelete ? (
                      <button
                        type="button"
                        className="btn btn-crimson-ghost btn-sm gbot-touch-btn"
                        disabled={!connected || isDefault || deleteBusyId !== null}
                        title={
                          isDefault
                            ? 'Cannot delete the household default bot — choose another default first'
                            : `Delete ${bot.name}`
                        }
                        onClick={() => {
                          setEditingAgentId(null);
                          setEditDraft(null);
                          setConfirmDeleteId(bot.agentId);
                        }}
                      >
                        <Trash2 size={13} />
                        Delete
                      </button>
                    ) : (
                      <div className="gbot-delete-confirm">
                        <button
                          type="button"
                          className="btn btn-crimson btn-sm gbot-touch-btn"
                          disabled={deleteBusyId !== null}
                          onClick={() => void handleDeleteBot(bot)}
                        >
                          {deleteBusyId === bot.agentId ? 'Deleting…' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm gbot-touch-btn"
                          disabled={deleteBusyId !== null}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Inline Edit Drawer (gbot bots update) */}
                  {isEditing && editDraft && (
                    <form
                      className="sub-panel gbot-edit-drawer"
                      onSubmit={(e) => void handleSaveEdit(e, bot.agentId)}
                    >
                      <div className="sub-panel-header">
                        <h4 className="sub-panel-title">
                          <Edit3 size={13} /> Edit Bot (<code>gbot bots update</code>)
                        </h4>
                      </div>

                      <div className="field-grid">
                        <label className="field-label">
                          Name (<code>--name</code>)
                          <input
                            type="text"
                            className="field-input"
                            value={editDraft.name}
                            onChange={(e) =>
                              setEditDraft((d) => (d ? { ...d, name: e.target.value } : d))
                            }
                            maxLength={64}
                            required
                          />
                        </label>

                        <label className="field-label">
                          Title (<code>--title</code>)
                          <input
                            type="text"
                            className="field-input"
                            value={editDraft.title}
                            onChange={(e) =>
                              setEditDraft((d) => (d ? { ...d, title: e.target.value } : d))
                            }
                            maxLength={80}
                          />
                        </label>
                      </div>

                      <label className="field-label">
                        Instructions (<code>--description</code>)
                        <textarea
                          className="field-textarea"
                          rows={3}
                          value={editDraft.description}
                          onChange={(e) =>
                            setEditDraft((d) => (d ? { ...d, description: e.target.value } : d))
                          }
                          maxLength={2000}
                        />
                      </label>

                      <div className="field-grid">
                        <label className="field-label">
                          Avatar Shape (<code>--avatar-shape</code>)
                          <select
                            className="field-select"
                            value={editDraft.avatarShape}
                            onChange={(e) =>
                              setEditDraft((d) =>
                                d ? { ...d, avatarShape: resolveAvatarShape(e.target.value) } : d
                              )
                            }
                          >
                            {GBOT_AVATAR_SHAPES.map((shape) => (
                              <option key={shape} value={shape}>
                                {formatLabel(shape)}
                              </option>
                            ))}
                          </select>
                        </label>

                        <div className="field-label">
                          <span>
                            Avatar Color (<code>--avatar-color</code>)
                          </span>
                          <ColorSwatchPicker
                            value={editDraft.avatarColor}
                            onChange={(color) =>
                              setEditDraft((d) => (d ? { ...d, avatarColor: color } : d))
                            }
                            ariaLabel={`Edit avatar color for ${bot.name}`}
                          />
                        </div>
                      </div>

                      <div className="gbot-edit-toggles">
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={editDraft.notifyOnAgentUpdates}
                            onChange={(e) =>
                              setEditDraft((d) =>
                                d ? { ...d, notifyOnAgentUpdates: e.target.checked } : d
                              )
                            }
                          />
                          <span>
                            Notify on agent updates (<code>--notify</code>)
                          </span>
                        </label>

                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={editDraft.hiddenFromSidebar}
                            onChange={(e) =>
                              setEditDraft((d) =>
                                d ? { ...d, hiddenFromSidebar: e.target.checked } : d
                              )
                            }
                          />
                          <span>
                            Hide from Grok Bot sidebar (<code>--hidden</code>)
                          </span>
                        </label>
                      </div>

                      <div className="panel-actions-row">
                        <button
                          type="submit"
                          className="btn btn-emerald btn-sm gbot-touch-btn"
                          disabled={editBusy || !editDraft.name.trim()}
                        >
                          <Save size={13} />
                          {editBusy ? 'Saving…' : 'Save Changes'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm gbot-touch-btn"
                          disabled={editBusy}
                          onClick={() => {
                            setEditingAgentId(null);
                            setEditDraft(null);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. SHARED SKILL LIBRARY (gbot skills list) */}
      <section
        className="panel-card"
        aria-label="Shared Grok Bot Skill Library"
        data-testid="grokbot-skills-panel"
      >
        <div className="panel-head">
          <div className="panel-title-group">
            <Layers size={17} className="panel-icon" />
            <div>
              <h2 className="panel-title">Shared Skill Library (<code>gbot skills list</code>)</h2>
              <p className="panel-subtitle">
                Grok Bot shares one skill library across all bots on this account.
              </p>
            </div>
          </div>
          <div className="panel-head-actions">
            <span className="pill-badge pill-slate">
              {skills.length} {skills.length === 1 ? 'skill' : 'skills'} · {skillsMode}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-xs gbot-touch-btn"
              disabled={!connected || skillsBusy}
              onClick={() => void loadSkills(false)}
            >
              <RefreshCw size={12} className={skillsBusy ? 'spin' : ''} />
              Refresh
            </button>
          </div>
        </div>

        {skillsBusy && !skillsLoaded ? (
          <div className="empty-state">Loading account skills via gbot skills list…</div>
        ) : skills.length === 0 ? (
          <div className="empty-state">
            No shared skills reported yet. Skills installed on your Grok Bot account appear here.
          </div>
        ) : (
          <div className="gbot-skills-grid">
            {skills.map((skill) => (
              <div key={skill.id || skill.name} className="sub-panel gbot-skill-card">
                <div className="gbot-skill-top">
                  <span className="row-primary-text">{skill.name}</span>
                  <span className={`pill-badge ${skillSourcePillClass(skill.source)}`}>
                    {skill.source}
                  </span>
                </div>
                {skill.description && (
                  <p className="gbot-skill-desc">{skill.description}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
