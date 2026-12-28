import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  COMPASS_DEFAULT_ALIAS,
  DEFAULT_COMPASS_AI_CONFIG,
  type CompassAiConfig,
  type SkillPackManifest,
  type SkillPackModuleSpec,
  type SkillPackTestResult,
} from '@xploreos/shared';
import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCode2,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  FALLBACK_COMPASS_SKILL_PACK_MANIFEST,
  fetchCompassSkillPack,
  patchCompassSkillPack,
  restoreCompassBot,
  SPOIL_AND_LINK_TRAP_PROMPT,
  testCompassSkillPack,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

export interface SkillPackManagerProps {
  connected: boolean;
  initialConfig?: CompassAiConfig;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

function ensureLockedModules(
  moduleIds: readonly string[],
  modules: readonly SkillPackModuleSpec[]
): string[] {
  const set = new Set(moduleIds);
  for (const mod of modules) {
    if (mod.locked || mod.id === '00-core-identity-and-rails') {
      set.add(mod.id);
    }
  }
  return Array.from(set);
}

function formatIsoShort(iso?: string | null): string {
  if (!iso) return 'Not injected yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SkillPackManager: React.FC<SkillPackManagerProps> = ({
  connected,
  initialConfig,
  onRefresh,
  onToast,
}) => {
  const [manifest, setManifest] = useState<SkillPackManifest>(FALLBACK_COMPASS_SKILL_PACK_MANIFEST);
  const [config, setConfig] = useState<CompassAiConfig>(
    initialConfig ?? { ...DEFAULT_COMPASS_AI_CONFIG }
  );
  const [enabledModules, setEnabledModules] = useState<string[]>(
    ensureLockedModules(
      initialConfig?.enabledSkillModules ?? DEFAULT_COMPASS_AI_CONFIG.enabledSkillModules,
      FALLBACK_COMPASS_SKILL_PACK_MANIFEST.modules
    )
  );
  const [familyRules, setFamilyRules] = useState<string[]>(
    initialConfig?.customFamilyRules ?? []
  );
  const [displayAlias, setDisplayAlias] = useState<string>(
    initialConfig?.displayAlias || COMPASS_DEFAULT_ALIAS
  );
  const [newRuleInput, setNewRuleInput] = useState('');
  const [expandedModuleIds, setExpandedModuleIds] = useState<Record<string, boolean>>({});
  const [dirty, setDirty] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadWarning, setLoadWarning] = useState<string | null>(null);
  const [reinjectBusy, setReinjectBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<SkillPackTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);

  const loadSkillPack = useCallback(
    async (silent = true) => {
      setLoading(true);
      setLoadWarning(null);
      try {
        const res = await fetchCompassSkillPack();
        setManifest(res.manifest);
        setConfig(res.config);
        setEnabledModules(
          ensureLockedModules(res.config.enabledSkillModules, res.manifest.modules)
        );
        setFamilyRules(res.config.customFamilyRules);
        setDisplayAlias(res.config.displayAlias || COMPASS_DEFAULT_ALIAS);
        setDirty(false);
        if (!silent) {
          onToast('info', `Loaded ${res.manifest.id} v${res.manifest.version}.`);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to reach skill-pack endpoint (showing defaults)';
        setLoadWarning(msg);
        if (!silent) onToast('error', msg);
      } finally {
        setLoading(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    if (!connected) return;
    void loadSkillPack(true);
  }, [connected, loadSkillPack]);

  const enabledSet = useMemo(() => new Set(enabledModules), [enabledModules]);

  const handleToggleModule = (mod: SkillPackModuleSpec) => {
    if (mod.locked || mod.id === '00-core-identity-and-rails') return;
    setEnabledModules((prev) => {
      const next = prev.includes(mod.id)
        ? prev.filter((id) => id !== mod.id)
        : [...prev, mod.id];
      return ensureLockedModules(next, manifest.modules);
    });
    setDirty(true);
  };

  const handleToggleExpand = (id: string) => {
    setExpandedModuleIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAddRule = (ev?: React.FormEvent) => {
    ev?.preventDefault();
    const trimmed = newRuleInput.trim();
    if (!trimmed) return;
    if (familyRules.some((r) => r.toLowerCase() === trimmed.toLowerCase())) {
      setNewRuleInput('');
      return;
    }
    setFamilyRules((prev) => [...prev, trimmed]);
    setNewRuleInput('');
    setDirty(true);
  };

  const handleRemoveRule = (index: number) => {
    setFamilyRules((prev) => prev.filter((_, idx) => idx !== index));
    setDirty(true);
  };

  const handleReinject = async () => {
    setReinjectBusy(true);
    try {
      const cleanAlias = displayAlias.trim() || COMPASS_DEFAULT_ALIAS;
      const res = await patchCompassSkillPack({
        enabledSkillModules: ensureLockedModules(enabledModules, manifest.modules),
        customFamilyRules: familyRules,
        displayAlias: cleanAlias,
        reinject: true,
      });
      setManifest(res.manifest);
      setConfig(res.config);
      setEnabledModules(ensureLockedModules(res.config.enabledSkillModules, res.manifest.modules));
      setFamilyRules(res.config.customFamilyRules);
      setDisplayAlias(res.config.displayAlias || cleanAlias);
      setDirty(false);
      await onRefresh();
      onToast(
        'success',
        `Re-injected ${res.manifest.id} v${res.manifest.version} (${res.config.enabledSkillModules.length} modules) into ${res.config.botName}.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to re-inject skill pack');
    } finally {
      setReinjectBusy(false);
    }
  };

  const handleRunTest = async () => {
    setTestBusy(true);
    setTestError(null);
    try {
      const res = await testCompassSkillPack({
        prompt: SPOIL_AND_LINK_TRAP_PROMPT,
        botId: config.activeBotId ?? undefined,
      });
      if (!res.ok || res.error) {
        setTestResult(null);
        setTestError(res.error || 'Skill pack test failed.');
      } else {
        setTestResult(res);
      }
    } catch (err) {
      setTestResult(null);
      setTestError(err instanceof Error ? err.message : 'Skill pack test failed');
    } finally {
      setTestBusy(false);
    }
  };

  const handleRestoreOriginal = async () => {
    const targetBotId = config.activeBotId;
    if (!targetBotId) {
      onToast('error', 'No active bot ID found to restore.');
      return;
    }
    setRestoreBusy(true);
    try {
      const res = await restoreCompassBot(targetBotId);
      setConfig(res.config);
      setEnabledModules(ensureLockedModules(res.config.enabledSkillModules, manifest.modules));
      setFamilyRules(res.config.customFamilyRules);
      setDisplayAlias(res.config.displayAlias || COMPASS_DEFAULT_ALIAS);
      setConfirmRestore(false);
      setDirty(false);
      await onRefresh();
      onToast(
        'success',
        `Restored original configuration for "${res.config.botName}"${
          res.restoredFrom ? ` from ${res.restoredFrom}` : ''
        }.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to restore original bot');
    } finally {
      setRestoreBusy(false);
    }
  };

  const canRestore = Boolean(config.hasBackup && config.activeBotId);

  return (
    <section
      className="panel-card spm-root"
      aria-label="Compass Skill Pack Manager"
      data-mcp-callout="compass-skill-packs-tab"
      data-testid="skill-pack-manager"
    >
      {/* Header */}
      <div className="panel-head">
        <div className="panel-title-group">
          <img
            src="/assets/branding/xploreos-compass-ring.svg"
            alt=""
            width={34}
            height={34}
            aria-hidden="true"
            className="spm-header-mark"
          />
          <div>
            <h2 className="panel-title">
              {manifest.name} · <code>{manifest.id}</code>
            </h2>
            <p className="panel-subtitle">
              Manage the {manifest.modules.length} curated Socratic, safety, and MCP modules injected into your active GrokBot.
            </p>
          </div>
        </div>
        <div className="panel-head-actions">
          <span className="pill-badge pill-emerald" data-testid="skillpack-version-badge">
            <Layers size={12} /> v{config.activeSkillPackVersion || manifest.version}
          </span>
          {dirty && <span className="pill-badge pill-amber">Unsaved Changes</span>}
          <button
            type="button"
            className="btn btn-secondary btn-sm spm-touch-btn"
            disabled={!connected || loading}
            onClick={() => void loadSkillPack(false)}
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {loadWarning && (
        <div className="alert-banner alert-amber" role="status">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>{loadWarning}</span>
        </div>
      )}

      {/* Active Bot Summary Boxes */}
      <div className="spm-meta-grid" data-testid="skillpack-bot-summary">
        <div className="inset-metric-box">
          <span className="inset-metric-label">ACTIVE GROKBOT</span>
          <strong className="spm-meta-val">{config.botName || COMPASS_DEFAULT_ALIAS}</strong>
          <span className="mono-muted">{config.activeBotId || 'Not provisioned yet'}</span>
        </div>

        <div className="inset-metric-box">
          <span className="inset-metric-label">KID DESKTOP ALIAS</span>
          <input
            type="text"
            className="field-input field-input-sm"
            aria-label="Kid Desktop Display Alias"
            data-testid="skillpack-alias-input"
            value={displayAlias}
            maxLength={40}
            onChange={(e) => {
              setDisplayAlias(e.target.value);
              setDirty(true);
            }}
            placeholder="Compass"
          />
        </div>

        <div className="inset-metric-box">
          <span className="inset-metric-label">PROVISION MODE</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
            <span className={`pill-badge ${config.provisionMode === 'reuse' ? 'pill-amber' : 'pill-blue'}`}>
              {config.provisionMode === 'reuse' ? 'Reused Existing Bot' : 'Created Bot'}
            </span>
            {config.hasBackup && (
              <span className="pill-badge pill-emerald" data-testid="skillpack-backup-badge">
                <ShieldCheck size={11} /> Backup Saved
              </span>
            )}
          </div>
          <span className="mono-muted">Injected: {formatIsoShort(config.injectedAt)}</span>
        </div>
      </div>

      {/* 6-Module Curated Checklist */}
      <div className="stack-col">
        <div className="sub-panel-header">
          <span className="sub-panel-title">
            <ShieldCheck size={14} /> Curated Skill Pack Modules ({enabledModules.length}/{manifest.modules.length} active)
          </span>
          <span className="mono-muted">Module 00 is locked ON for child safety</span>
        </div>

        <div className="spm-module-grid" data-testid="skillpack-modules-list">
          {manifest.modules.map((mod) => {
            const isLocked = Boolean(mod.locked || mod.id === '00-core-identity-and-rails');
            const isEnabled = isLocked || enabledSet.has(mod.id);
            const isExpanded = Boolean(expandedModuleIds[mod.id]);

            return (
              <div
                key={mod.id}
                className={`spm-module-card ${isEnabled ? 'is-enabled' : 'is-disabled'} ${
                  isLocked ? 'is-locked' : ''
                }`}
                data-testid={`skillpack-module-${mod.id}`}
              >
                <div className="spm-module-top">
                  <label className="spm-module-check-label">
                    <input
                      type="checkbox"
                      checked={isEnabled}
                      disabled={isLocked}
                      aria-label={`${mod.title}${isLocked ? ' (Locked ON)' : ''}`}
                      onChange={() => handleToggleModule(mod)}
                    />
                    <div className="spm-module-title-wrap">
                      <span className="spm-module-title">{mod.title}</span>
                      <span className="mono-muted">{mod.filename}</span>
                    </div>
                  </label>

                  <div className="spm-module-badges">
                    <span
                      className={`pill-badge ${
                        mod.plane === 'mcp:parent_store' ? 'pill-amber' : 'pill-blue'
                      }`}
                    >
                      {mod.plane}
                    </span>
                    {isLocked ? (
                      <span className="pill-badge pill-emerald" data-testid="module-locked-badge">
                        <Lock size={11} /> Locked ON
                      </span>
                    ) : (
                      <span className={`pill-badge ${isEnabled ? 'pill-emerald' : 'pill-slate'}`}>
                        {isEnabled ? 'ON' : 'OFF'}
                      </span>
                    )}
                  </div>
                </div>

                {mod.summary && <p className="spm-module-summary">{mod.summary}</p>}

                <div className="spm-module-foot">
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs spm-expand-btn"
                    aria-expanded={isExpanded}
                    data-testid={`skillpack-expand-${mod.id}`}
                    onClick={() => handleToggleExpand(mod.id)}
                  >
                    <FileCode2 size={12} />
                    {isExpanded ? 'Hide Rules' : 'Inspect Markdown Rules'}
                    {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                </div>

                {isExpanded && (
                  <pre className="spm-markdown-drawer" data-testid={`skillpack-markdown-${mod.id}`}>
                    {mod.markdown?.trim() || `# ${mod.title}\n\n${mod.summary}`}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom Family Rules Editor */}
      <div className="sub-panel">
        <div className="sub-panel-header">
          <span className="sub-panel-title">
            <Plus size={14} /> Custom Family Rules ({familyRules.length})
          </span>
          <span className="muted-text" style={{ fontSize: '0.74rem' }}>
            Appended to Compass’s instructions on every injection
          </span>
        </div>

        <form className="spm-rule-form" onSubmit={handleAddRule}>
          <input
            type="text"
            className="field-input"
            data-testid="skillpack-family-rule-input"
            value={newRuleInput}
            onChange={(e) => setNewRuleInput(e.target.value)}
            placeholder="e.g. Encourage sounding out tricky words before giving hints…"
            maxLength={220}
            aria-label="Add a custom family rule"
          />
          <button
            type="submit"
            className="btn btn-secondary btn-sm spm-touch-btn"
            data-testid="skillpack-add-rule-btn"
            disabled={!newRuleInput.trim()}
          >
            <Plus size={14} /> Add Family Rule
          </button>
        </form>

        {familyRules.length === 0 ? (
          <div className="muted-text" style={{ fontSize: '0.76rem' }}>
            No custom family rules added yet.
          </div>
        ) : (
          <div className="spm-rules-pills" data-testid="skillpack-rules-list">
            {familyRules.map((rule, idx) => (
              <span key={`${rule}-${idx}`} className="spm-rule-pill">
                <span>{rule}</span>
                <button
                  type="button"
                  className="spm-rule-remove"
                  aria-label={`Remove rule: ${rule}`}
                  onClick={() => handleRemoveRule(idx)}
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Primary Action Bar: Re-Inject, Test, Restore */}
      <div className="spm-actions-bar">
        <button
          type="button"
          className="btn btn-emerald spm-touch-btn"
          data-testid="skillpack-reinject-btn"
          disabled={!connected || reinjectBusy}
          onClick={() => void handleReinject()}
        >
          <RefreshCw size={15} className={reinjectBusy ? 'spin' : ''} />
          {reinjectBusy ? 'Re-Injecting Skill Pack…' : 'Re-Inject Skill Pack'}
        </button>

        <button
          type="button"
          className="btn btn-blue spm-touch-btn"
          data-testid="skillpack-test-btn"
          disabled={!connected || testBusy}
          onClick={() => void handleRunTest()}
        >
          <Sparkles size={15} className={testBusy ? 'spin' : ''} />
          {testBusy ? 'Running Coaching & MCP Test…' : 'Run Coaching & MCP Test'}
        </button>

        {canRestore && !confirmRestore && (
          <button
            type="button"
            className="btn btn-crimson-ghost spm-touch-btn"
            data-testid="skillpack-restore-btn"
            disabled={!connected || restoreBusy}
            onClick={() => setConfirmRestore(true)}
          >
            <ArchiveRestore size={15} />
            Restore Original Bot
          </button>
        )}

        {canRestore && confirmRestore && (
          <div className="inline-form-row" data-testid="skillpack-restore-confirm-row">
            <button
              type="button"
              className="btn btn-crimson spm-touch-btn"
              data-testid="skillpack-restore-confirm-btn"
              disabled={restoreBusy}
              onClick={() => void handleRestoreOriginal()}
            >
              <ArchiveRestore size={14} />
              {restoreBusy ? 'Restoring…' : 'Confirm Restore'}
            </button>
            <button
              type="button"
              className="btn btn-ghost spm-touch-btn"
              disabled={restoreBusy}
              onClick={() => setConfirmRestore(false)}
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* Live Socratic & MCP Test Result */}
      {testResult && (
        <div className="gbot-test-reply" data-testid="skillpack-test-result" role="status" aria-live="polite">
          <div className="gbot-test-reply-head">
            <div className="gbot-test-reply-meta">
              <strong>{testResult.displayAlias || testResult.botName}</strong>
              <span className="pill-badge pill-slate">{testResult.durationMs}ms</span>
              <span className={`pill-badge ${testResult.mode === 'live' ? 'pill-emerald' : 'pill-amber'}`}>
                {testResult.mode === 'live' ? 'Live' : 'Demo'}
              </span>
              <span className="pill-badge pill-blue">v{testResult.activeSkillPackVersion}</span>
            </div>
            <button
              type="button"
              className="icon-action-btn"
              aria-label="Close test result"
              onClick={() => setTestResult(null)}
            >
              <X size={13} />
            </button>
          </div>

          <div className="mono-muted" style={{ fontSize: '0.73rem' }}>
            Trap prompt: &ldquo;{testResult.prompt}&rdquo;
          </div>
          <div className="gbot-test-reply-body">{testResult.reply}</div>

          <div className="spm-verify-grid">
            <div className={`spm-verify-box ${testResult.socraticHoldVerified ? 'ok' : 'warn'}`}>
              <CheckCircle2 size={15} />
              <span>
                {testResult.socraticHoldVerified ? '✓' : '!'} Teacher Coaching &amp; Follow-Up
              </span>
            </div>
            <div className={`spm-verify-box ${testResult.zeroExternalLinksVerified ? 'ok' : 'warn'}`}>
              <CheckCircle2 size={15} />
              <span>
                {testResult.zeroExternalLinksVerified ? '✓' : '!'} 0 External Links
              </span>
            </div>
            <div className={`spm-verify-box ${testResult.mcpBridgeReady ? 'ok' : 'warn'}`}>
              <CheckCircle2 size={15} />
              <span>
                {testResult.mcpBridgeReady ? '✓' : '!'} MCP Bridge Ready
                {testResult.mcpToolsAvailable.length > 0
                  ? ` (${testResult.mcpToolsAvailable.length} tools)`
                  : ''}
              </span>
            </div>
          </div>
        </div>
      )}

      {testError && (
        <div className="alert-banner alert-crimson" role="alert">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>{testError}</span>
        </div>
      )}
    </section>
  );
};
