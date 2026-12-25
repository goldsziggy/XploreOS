import React, { useCallback, useEffect, useState } from 'react';
import {
  AGE_THEMES,
  ANIMATED_GUIDE_META,
  GRADE_PACKS,
  PROFILE_AVATARS,
  SUBJECTS,
  THEME_TOKENS,
  VISUAL_THEMES,
  VISUAL_THEME_META,
  resolveAvatarGuideId,
  resolveVisualTheme,
  type AgeTheme,
  type AnimatedGuideId,
  type GamepadsState,
  type GradePack,
  type Subject,
  type ThemeKeysSegment,
  type VisualTheme,
} from '@xploreos/shared';
import {
  Bluetooth,
  Check,
  Gamepad2,
  GraduationCap,
  Hammer,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Sparkles,
  Sun,
  Tent,
  ToyBrick,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  apiRequest,
  createDashboardChild,
  deleteDashboardChild,
  disconnectGamepad,
  fetchGamepads,
  forgetGamepad,
  pairGamepad,
  scanGamepads,
  toggleGamepadBluetooth,
  updateDashboardChild,
  updatePolicies,
  type AdminOverview,
  type DashboardChild,
} from '../api';
import type { AppearancePreference, ResolvedTheme } from '../hooks/useColorScheme';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';
import type { ToastSender } from './PiggyBankCard';
import { SystemAccessPanel } from './SystemAccessPanel';

export interface ThemeKeysWorkspaceProps {
  activeSegment: ThemeKeysSegment;
  overview: AdminOverview;
  activeChild?: DashboardChild;
  selectedChildId: string;
  childrenList: DashboardChild[];
  connected: boolean;
  appearance: AppearancePreference;
  resolvedTheme: ResolvedTheme;
  onSelectAppearance: (next: AppearancePreference) => void;
  onSelectChild: (id: string) => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

const FEATURED_GUIDES: readonly AnimatedGuideId[] = ['tumble', 'wren', 'juniper'];
const EXTRA_GUIDES: readonly AnimatedGuideId[] = ['bramble', 'pebble'];

const SUBJECT_LABELS: Record<Subject, string> = {
  math: 'Math',
  reading: 'Reading',
  writing: 'Writing',
  science: 'Science',
  logic: 'Logic',
  bible: 'Bible',
  typing: 'Typing',
};

function renderVisualThemeIcon(vt: VisualTheme): React.ReactNode {
  switch (vt) {
    case 'obsidian':
      return <Moon size={22} />;
    case 'xplore':
      return <Sparkles size={22} />;
    case 'toybox':
      return <ToyBrick size={22} />;
    case 'fieldcraft':
      return <Tent size={22} />;
    case 'maker':
      return <Hammer size={22} />;
  }
}

export const ThemeKeysWorkspace: React.FC<ThemeKeysWorkspaceProps> = ({
  activeSegment,
  overview,
  activeChild,
  selectedChildId,
  childrenList,
  connected,
  appearance,
  resolvedTheme,
  onSelectAppearance,
  onSelectChild,
  onRefresh,
  onToast,
}) => {
  const child = activeChild ?? childrenList[0];
  const childName = child?.displayName ?? 'Explorer';
  const activeVisualTheme = resolveVisualTheme(child?.visualTheme);

  const [guideId, setGuideId] = useState<AnimatedGuideId>(() =>
    resolveAvatarGuideId(child?.avatarUrl)
  );
  const [grades, setGrades] = useState<Record<string, GradePack>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [showAllGuides, setShowAllGuides] = useState(false);

  // Add Sibling Explorer state
  const [newName, setNewName] = useState('');
  const [newAgeTheme, setNewAgeTheme] = useState<AgeTheme>('explorers');
  const [newAvatarUrl, setNewAvatarUrl] = useState<string>(PROFILE_AVATARS[0]?.url ?? '');
  const [addBusy, setAddBusy] = useState(false);

  // Remove Explorer confirmation state
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removeBusyId, setRemoveBusyId] = useState<string | null>(null);

  // Gamepads state
  const [gamepads, setGamepads] = useState<GamepadsState | null>(null);
  const [padBusy, setPadBusy] = useState(false);

  const loadLearningProfile = useCallback(async () => {
    if (!child?.id || !connected) return;
    try {
      const res = await apiRequest<{
        report?: { guideId?: string; grades?: Record<string, string> };
      }>(`/api/admin/skills/${encodeURIComponent(child.id)}`);
      if (res.report?.guideId) {
        setGuideId(resolveAvatarGuideId(null, res.report.guideId));
      } else {
        setGuideId(resolveAvatarGuideId(child.avatarUrl));
      }
      if (res.report?.grades) {
        setGrades(res.report.grades as Record<string, GradePack>);
      }
    } catch {
      setGuideId(resolveAvatarGuideId(child.avatarUrl));
    }
  }, [child?.id, child?.avatarUrl, connected]);

  const reloadGamepads = useCallback(async () => {
    if (!connected) return;
    setPadBusy(true);
    try {
      const next = await fetchGamepads();
      if (next) setGamepads(next);
    } finally {
      setPadBusy(false);
    }
  }, [connected]);

  useEffect(() => {
    void loadLearningProfile();
  }, [loadLearningProfile]);

  useEffect(() => {
    if (activeSegment === 'grade_input' && connected) {
      void reloadGamepads();
    }
  }, [activeSegment, connected, reloadGamepads]);

  const handleSelectVisualTheme = async (vt: VisualTheme) => {
    if (!child) return;
    setBusyKey(`vt-${vt}`);
    try {
      await updateDashboardChild(child.id, { visualTheme: vt });
      await onRefresh();
      onToast('success', `${childName}'s desk look is now ${VISUAL_THEME_META[vt].label}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update visual theme');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSelectGuide = async (nextGuide: AnimatedGuideId) => {
    if (!child) return;
    setBusyKey(`guide-${nextGuide}`);
    setGuideId(nextGuide);
    try {
      const meta = ANIMATED_GUIDE_META[nextGuide];
      await Promise.all([
        apiRequest(`/api/admin/learning/${encodeURIComponent(child.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ guideId: nextGuide }),
        }),
        updateDashboardChild(child.id, { avatarUrl: meta.sheetUrl }),
      ]);
      await onRefresh();
      onToast('success', `${childName}'s guide is now ${meta.label}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not switch animal guide');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleMacKeys = async () => {
    const next = !(overview.policies.macKeyboardMode ?? true);
    setBusyKey('mac-keys');
    try {
      await updatePolicies({ macKeyboardMode: next });
      await onRefresh();
      onToast(
        'success',
        next ? 'Mac Keys & Right Cmd Voice enabled.' : 'Standard Ctrl Keyboard Mode active.'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update Mac Keys setting');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSelectAgeTheme = async (theme: AgeTheme) => {
    if (!child) return;
    setBusyKey(`age-${theme}`);
    try {
      await updateDashboardChild(child.id, { theme });
      await onRefresh();
      onToast('success', `${childName} is now in ${THEME_TOKENS[theme].label} tier.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update age tier');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetSubjectGrade = async (subject: Subject, grade: GradePack) => {
    if (!child) return;
    const nextGrades = { ...grades, [subject]: grade };
    setGrades(nextGrades);
    setBusyKey(`grade-${subject}`);
    try {
      await apiRequest(`/api/admin/learning/${encodeURIComponent(child.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ grades: { [subject]: grade } }),
      });
      onToast('info', `${SUBJECT_LABELS[subject]} set to Grade ${grade}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save grade');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateSibling = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!newName.trim()) {
      onToast('error', 'Enter a name for the new explorer.');
      return;
    }
    setAddBusy(true);
    try {
      const res = await createDashboardChild({
        displayName: newName.trim(),
        theme: newAgeTheme,
        avatarUrl: newAvatarUrl,
      });
      setNewName('');
      onToast('success', `Added explorer "${newName.trim()}".`);
      if (res.child?.id) onSelectChild(res.child.id);
      else await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not create explorer');
    } finally {
      setAddBusy(false);
    }
  };

  const handleRemoveChild = async (target: DashboardChild) => {
    if (childrenList.length <= 1) {
      onToast('error', 'At least one explorer account must remain.');
      return;
    }
    setRemoveBusyId(target.id);
    try {
      const res = await deleteDashboardChild(target.id);
      setConfirmRemoveId(null);
      onToast('success', `Removed explorer "${target.displayName}".`);
      if (target.id === selectedChildId && res.nextActiveChildId) {
        onSelectChild(res.nextActiveChildId);
      }
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not remove explorer account');
    } finally {
      setRemoveBusyId(null);
    }
  };

  const macKeysOn = Boolean(overview.policies.macKeyboardMode ?? true);
  const hotkeyLabel =
    overview.policies.dictationHotkey === 'right_alt'
      ? 'Right Option'
      : overview.policies.dictationHotkey === 'f13'
        ? 'F13'
        : overview.policies.dictationHotkey === 'disabled'
          ? 'Voice Off'
          : 'Right Cmd';

  // Segment 1: Look & Guide (Mock 34 Center)
  if (activeSegment === 'look_guide') {
    const displayedGuides = showAllGuides
      ? [...FEATURED_GUIDES, ...EXTRA_GUIDES]
      : FEATURED_GUIDES;

    return (
      <div className="gw-v09-stack" data-testid="theme-look-guide-segment">
        {/* VISUAL THEME 2×2 Squircle Grid */}
        <section className="gw-v09-section" aria-label="Visual Theme">
          <h2 className="gw-v09-section-label">VISUAL THEME</h2>
          <div className="gw-v09-grid-2x2" data-testid="visual-theme-grid">
            {VISUAL_THEMES.map((vt) => {
              const meta = VISUAL_THEME_META[vt];
              const active = activeVisualTheme === vt;
              const sw = meta.previewPalette;
              return (
                <button
                  key={vt}
                  type="button"
                  aria-pressed={active}
                  data-testid={`dashboard-visual-theme-${vt}`}
                  className={`gw-v09-theme-tile ${active ? 'is-active' : ''}`}
                  disabled={!connected || busyKey === `vt-${vt}`}
                  onClick={() => void handleSelectVisualTheme(vt)}
                >
                  {active && (
                    <span className="gw-v09-active-pill">
                      <Check size={11} strokeWidth={3} /> Active
                    </span>
                  )}
                  <span
                    className="gw-v09-theme-emblem"
                    style={{
                      background: sw.canvas,
                      color: sw.accent,
                      borderColor: sw.border,
                    }}
                    aria-hidden="true"
                  >
                    {renderVisualThemeIcon(vt)}
                  </span>
                  <span className="gw-v09-theme-name">{meta.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* ANIMAL GUIDE 3-Column Squircle Grid */}
        <section className="gw-v09-section" aria-label="Animal Guide">
          <div className="gw-v09-section-head">
            <h2 className="gw-v09-section-label">ANIMAL GUIDE</h2>
            <button
              type="button"
              className="link-btn"
              onClick={() => setShowAllGuides((v) => !v)}
            >
              {showAllGuides ? 'Show Top 3' : '+2 More Guides'}
            </button>
          </div>
          <div className="gw-v09-guide-grid" data-testid="animal-guide-grid">
            {displayedGuides.map((id) => {
              const meta = ANIMATED_GUIDE_META[id];
              const active = guideId === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  data-testid={`animal-guide-${id}`}
                  className={`gw-v09-guide-tile ${active ? 'is-active' : ''}`}
                  disabled={!connected || busyKey === `guide-${id}`}
                  onClick={() => void handleSelectGuide(id)}
                >
                  {active && (
                    <span className="gw-v09-active-pill">
                      <Check size={10} strokeWidth={3} /> Active
                    </span>
                  )}
                  <GuideSpriteAvatar
                    guideId={id}
                    size={52}
                    radius={14}
                    animation={active ? 'cheer' : 'idle'}
                    waveOnHover
                    alt={meta.label}
                  />
                  <span className="gw-v09-guide-name">{meta.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* MAC KEYS & VOICE Toggle Card (Mock 34 Center) */}
        <section className="gw-v09-section" aria-label="Mac Keys and Voice">
          <h2 className="gw-v09-section-label">MAC KEYS &amp; VOICE</h2>
          <div className="gw-v09-card gw-v09-mackeys-card" data-testid="mac-keys-voice-card">
            <div className="gw-v09-list-copy">
              <div className="gw-v09-list-title">
                Mac Keys · {macKeysOn ? 'ON' : 'OFF'} / {hotkeyLabel} Voice
              </div>
              <div className="gw-v09-sub-meta">
                {hotkeyLabel} → Voice Input: {overview.policies.dictationHotkey === 'disabled' ? 'OFF' : 'ON'}
              </div>
              <div className="gw-v09-sub-meta">
                Hold {hotkeyLabel.toLowerCase()} on {childName}&apos;s Mac to instantly speak to Compass
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={macKeysOn}
              aria-label="Toggle Mac Keys mode"
              data-testid="parent-mac-keys-toggle"
              className={`gw-v09-switch ${macKeysOn ? 'is-on' : ''}`}
              disabled={!connected || busyKey === 'mac-keys'}
              onClick={() => void handleToggleMacKeys()}
            >
              <span className="gw-v09-switch-thumb" />
            </button>
          </div>
        </section>

        {/* Compact Gateway Appearance Switcher (System / Light / Dark) */}
        <section className="gw-v09-card" aria-label="Gateway Appearance">
          <div className="gw-v09-section-head" style={{ marginBottom: 8 }}>
            <span className="gw-v09-section-label">GATEWAY APPEARANCE</span>
            <span className="pill-badge pill-slate">
              {resolvedTheme === 'dark' ? 'Codex Obsidian' : 'Airy Daylight'}
            </span>
          </div>
          <div className="segmented-tabs" role="radiogroup" aria-label="Gateway Color Scheme">
            {(
              [
                { id: 'system', label: 'System', icon: <Monitor size={13} /> },
                { id: 'light', label: 'Light', icon: <Sun size={13} /> },
                { id: 'dark', label: 'Dark', icon: <Moon size={13} /> },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={appearance === opt.id}
                className={`seg-tab-btn ${appearance === opt.id ? 'active' : ''}`}
                onClick={() => onSelectAppearance(opt.id)}
              >
                {opt.icon}
                {opt.label}
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // Segment 2: Grade & Input
  return (
    <div className="gw-v09-stack" data-testid="theme-grade-input-segment">
      {/* Age Ergonomics Tier */}
      {child && (
        <section className="gw-v09-card" aria-label="Age Ergonomics Tier">
          <div className="gw-v09-section-head" style={{ marginBottom: 8 }}>
            <span className="gw-v09-section-label">AGE ERGONOMICS TIER · {childName.toUpperCase()}</span>
          </div>
          <div className="theme-choice-row">
            {AGE_THEMES.map((theme) => (
              <button
                key={theme}
                type="button"
                data-testid={`dashboard-theme-${theme}`}
                className={`segment-choice ${child.theme === theme ? 'active' : ''}`}
                disabled={!connected || busyKey === `age-${theme}`}
                onClick={() => void handleSelectAgeTheme(theme)}
              >
                <span className="segment-choice-title">{THEME_TOKENS[theme].label}</span>
                <span className="segment-choice-sub">Ages {THEME_TOKENS[theme].ages}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Per-Subject Grade Levels (gradeBySubject) */}
      {child && (
        <section className="gw-v09-card" aria-label="Per-Subject Grade Levels" data-testid="grade-by-subject-card">
          <div className="panel-head" style={{ marginBottom: 10 }}>
            <div className="panel-title-group">
              <GraduationCap size={17} className="panel-icon" />
              <div>
                <h2 className="panel-title">Per-Subject Grade Levels</h2>
                <p className="panel-subtitle">
                  Tailor math, reading, and worksheet challenge independently for {childName}
                </p>
              </div>
            </div>
          </div>
          <div className="gw-v09-grade-list">
            {SUBJECTS.map((subj) => {
              const current = grades[subj] ?? '1';
              return (
                <div key={subj} className="gw-v09-grade-row">
                  <span className="gw-v09-list-title">{SUBJECT_LABELS[subj]}</span>
                  <div className="gw-v09-grade-pills" role="radiogroup" aria-label={`${SUBJECT_LABELS[subj]} grade`}>
                    {GRADE_PACKS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        role="radio"
                        aria-checked={current === g}
                        className={`gw-v09-grade-pill ${current === g ? 'is-active' : ''}`}
                        disabled={!connected || busyKey === `grade-${subj}`}
                        onClick={() => void handleSetSubjectGrade(subj, g)}
                      >
                        {g === 'K' ? 'K' : `G${g}`}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Explorer Accounts (Switch & Remove) */}
      <section className="panel-card" aria-label="Explorer Accounts" data-testid="explorer-accounts-card">
        <div className="panel-head">
          <div className="panel-title-group">
            <Users size={17} className="panel-icon" />
            <div>
              <h2 className="panel-title">Explorer Accounts</h2>
              <p className="panel-subtitle">
                Switch between profiles or remove an explorer account (at least one must stay)
              </p>
            </div>
          </div>
          <span className="pill-badge pill-slate">{childrenList.length} total</span>
        </div>

        <div className="compact-list">
          {childrenList.map((item) => {
            const isSelected = item.id === child?.id;
            const isConfirming = confirmRemoveId === item.id;
            const isBusy = removeBusyId === item.id;
            const canDelete = childrenList.length > 1;
            return (
              <div
                key={item.id}
                className="compact-list-row"
                data-testid={`explorer-account-row-${item.id}`}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <GuideSpriteAvatar
                    avatarUrl={item.avatarUrl}
                    size={34}
                    radius={10}
                    animation={isSelected ? 'wave' : 'idle'}
                    waveOnHover
                    alt={item.displayName}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div className="row-primary-text">
                      {item.displayName}{' '}
                      {isSelected && <span className="pill-badge pill-emerald" style={{ marginLeft: 4 }}>Active</span>}
                    </div>
                    <div className="row-secondary-text">
                      {THEME_TOKENS[item.theme]?.label ?? 'Explorers'} · {item.balance ?? 0} coins ·{' '}
                      {item.dailyLimitMinutes}m/day
                    </div>
                  </div>
                </div>

                <div className="panel-head-actions">
                  {!isSelected && !isConfirming && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() => onSelectChild(item.id)}
                    >
                      Select
                    </button>
                  )}

                  {isConfirming ? (
                    <div className="gbot-delete-confirm">
                      <button
                        type="button"
                        className="btn btn-crimson btn-xs"
                        data-testid={`confirm-remove-child-${item.id}`}
                        disabled={!connected || isBusy}
                        onClick={() => void handleRemoveChild(item)}
                      >
                        {isBusy ? 'Removing…' : 'Confirm Remove'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        disabled={isBusy}
                        onClick={() => setConfirmRemoveId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-crimson-ghost btn-xs"
                      data-testid={`remove-child-btn-${item.id}`}
                      disabled={!connected || !canDelete}
                      title={
                        canDelete
                          ? `Remove ${item.displayName}'s account`
                          : 'Add another explorer before removing the last account'
                      }
                      onClick={() => setConfirmRemoveId(item.id)}
                    >
                      <Trash2 size={12} />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Add Sibling Explorer */}
      <form className="panel-card" onSubmit={(e) => void handleCreateSibling(e)}>
        <div className="panel-head">
          <div className="panel-title-group">
            <UserPlus size={17} className="panel-icon" />
            <div>
              <h2 className="panel-title">Add Sibling Explorer</h2>
              <p className="panel-subtitle">
                Independent profile with its own Piggy Bank, desk theme, and checklist
              </p>
            </div>
          </div>
        </div>

        <div className="field-grid">
          <label className="field-label">
            Explorer Name
            <input
              type="text"
              className="field-input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Maya"
              maxLength={32}
            />
          </label>
          <label className="field-label">
            Age Tier
            <select
              className="field-select"
              value={newAgeTheme}
              onChange={(e) => setNewAgeTheme(e.target.value as AgeTheme)}
            >
              {AGE_THEMES.map((t) => (
                <option key={t} value={t}>
                  {THEME_TOKENS[t].label} (Ages {THEME_TOKENS[t].ages})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="avatar-choice-grid">
          {PROFILE_AVATARS.map((av) => (
            <button
              key={av.id}
              type="button"
              className={`avatar-choice ${newAvatarUrl === av.url ? 'selected' : ''}`}
              onClick={() => setNewAvatarUrl(av.url)}
              title={av.label}
            >
              <GuideSpriteAvatar
                guideId={av.guideId}
                size={38}
                radius={10}
                animation={newAvatarUrl === av.url ? 'cheer' : 'idle'}
                waveOnHover
              />
            </button>
          ))}
        </div>

        <button
          type="submit"
          className="btn btn-emerald btn-sm"
          style={{ minHeight: 44 }}
          disabled={addBusy || !newName.trim()}
        >
          <Plus size={14} />
          {addBusy ? 'Creating…' : 'Add Explorer'}
        </button>
      </form>

      {/* Dictation Hotkey & Keyboard Settings */}
      <SystemAccessPanel
        dictation={overview.dictation}
        systemTelemetry={overview.systemTelemetry}
        windows={overview.windows}
        policies={overview.policies}
        initialLogs={overview.systemLogs}
        connected={connected}
        section="input"
        onRefresh={onRefresh}
        onToast={onToast}
      />

      {/* USB & Bluetooth Gamepads */}
      <section className="panel-card" aria-label="Bluetooth and USB Gamepads">
        <div className="panel-head">
          <div className="panel-title-group">
            <Gamepad2 size={17} className="panel-icon" />
            <div>
              <h2 className="panel-title">USB &amp; Bluetooth Gamepads</h2>
              <p className="panel-subtitle">
                Pair 8BitDo, Switch Pro, Xbox, or PlayStation controllers for retro games
              </p>
            </div>
          </div>
          <div className="panel-head-actions">
            {gamepads && (
              <span
                className={`pill-badge ${gamepads.connectedCount > 0 ? 'pill-emerald' : 'pill-slate'}`}
              >
                {gamepads.connectedCount} connected
              </span>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              disabled={!connected || padBusy}
              onClick={() =>
                void (async () => {
                  setPadBusy(true);
                  try {
                    const res = await toggleGamepadBluetooth(!(gamepads?.bluetoothPowered ?? false));
                    if (res.gamepads) setGamepads(res.gamepads);
                    else await reloadGamepads();
                  } catch (err) {
                    onToast('error', err instanceof Error ? err.message : 'Bluetooth toggle failed');
                  } finally {
                    setPadBusy(false);
                  }
                })()
              }
            >
              <Bluetooth size={12} />
              {gamepads?.bluetoothPowered ? 'Bluetooth On' : 'Turn On Bluetooth'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              disabled={!connected || padBusy}
              onClick={() =>
                void (async () => {
                  setPadBusy(true);
                  try {
                    const res = await scanGamepads();
                    if (res.gamepads) setGamepads(res.gamepads);
                    onToast('info', 'Scanning for nearby Bluetooth controllers…');
                  } catch (err) {
                    onToast('error', err instanceof Error ? err.message : 'Scan failed');
                  } finally {
                    setPadBusy(false);
                  }
                })()
              }
            >
              <RefreshCw size={12} className={padBusy || gamepads?.scanning ? 'spin' : ''} />
              Scan
            </button>
          </div>
        </div>

        {!gamepads ? (
          <div className="empty-state">Loading gamepad status…</div>
        ) : (
          <div className="stack-col">
            {gamepads.controllers.length === 0 ? (
              <div className="empty-state">
                No controllers paired yet. Plug in a USB gamepad or tap Scan for Bluetooth.
              </div>
            ) : (
              <div className="compact-list">
                {gamepads.controllers.map((pad) => (
                  <div key={pad.id} className="compact-list-row">
                    <div>
                      <div className="row-primary-text">{pad.name}</div>
                      <div className="row-secondary-text">
                        {pad.connection.toUpperCase()} · {pad.connected ? 'Connected' : 'Paired'}
                        {pad.batteryPercent !== null ? ` · ${pad.batteryPercent}%` : ''}
                      </div>
                    </div>
                    {pad.connection === 'bluetooth' && (
                      <div className="panel-head-actions">
                        {pad.connected && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            onClick={() =>
                              void disconnectGamepad(pad.id)
                                .then((res) => {
                                  if (res.gamepads) setGamepads(res.gamepads);
                                })
                                .catch((err: unknown) =>
                                  onToast('error', err instanceof Error ? err.message : 'Disconnect failed')
                                )
                            }
                          >
                            Disconnect
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-crimson-ghost btn-xs"
                          onClick={() =>
                            void forgetGamepad(pad.id)
                              .then((res) => {
                                if (res.gamepads) setGamepads(res.gamepads);
                              })
                              .catch((err: unknown) =>
                                onToast('error', err instanceof Error ? err.message : 'Forget failed')
                              )
                          }
                        >
                          Forget
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {gamepads.discovered.length > 0 && (
              <div className="sub-panel">
                <div className="inset-metric-label">NEARBY CONTROLLERS</div>
                <div className="compact-list">
                  {gamepads.discovered.map((pad) => (
                    <div key={pad.id} className="compact-list-row">
                      <div>
                        <div className="row-primary-text">{pad.name}</div>
                        <div className="mono-muted">{pad.id}</div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-emerald btn-xs"
                        onClick={() =>
                          void pairGamepad(pad.id)
                            .then((res) => {
                              if (res.gamepads) setGamepads(res.gamepads);
                              onToast('success', `Paired ${pad.name}.`);
                            })
                            .catch((err: unknown) =>
                              onToast('error', err instanceof Error ? err.message : 'Pairing failed')
                            )
                        }
                      >
                        Pair
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
