import React, { useCallback } from 'react';
import type { GrokbotSessionStatus } from '@xploreos/shared';
import { Terminal } from 'lucide-react';
import {
  fetchGrokbotSessionStatus,
  type DashboardChild,
  type GrokbotOverviewSummary,
} from '../api';
import type { ToastSender } from './PiggyBankCard';
import { ParentTerminalGate } from './ParentTerminalGate';
import { Step1SystemCheck } from './compass-wizard/Step1SystemCheck';
import { Step2SignIn } from './compass-wizard/Step2SignIn';
import { Step3BotSelect } from './compass-wizard/Step3BotSelect';
import { Step4SkillPack } from './compass-wizard/Step4SkillPack';
import { Step5TestDrive } from './compass-wizard/Step5TestDrive';
import { useWizardProvisioning } from './compass-wizard/useWizardProvisioning';
import { useWizardSessionFlow } from './compass-wizard/useWizardSessionFlow';
import { WizardHeader } from './compass-wizard/WizardHeader';
import {
  getNextWizardStep,
  getWizardTerminalCommand,
  isWizardSessionAuthenticated,
  toggleSkillModuleSelection,
} from './compass-wizard/wizard-logic';
import { WIZARD_STYLES } from './compass-wizard/wizard-styles';

export {
  buildCompassProvisionRequest,
  COMPASS_BOT_PRESET_NAMES,
  COMPASS_TRAP_PROMPT,
  computeInitialWizardStep,
  DEFAULT_COMPASS_BOT_PRESET,
  evaluateSystemChecks,
  evaluateTestDriveBadges,
  getNextWizardStep,
  getWizardTerminalCommand,
  GROKBOT_WIZARD_SKIPPED_KEY,
  hasSessionSyncMismatch,
  isWizardSessionAuthenticated,
  isZeroBotsState,
  loadGrokbotOnboardingSkipped,
  saveGrokbotOnboardingSkipped,
  shouldAutoAdvanceStep1,
  toggleSkillModuleSelection,
  type SystemCheckResult,
  type TestDriveBadgeStates,
  type WizardStep,
} from './compass-wizard/wizard-logic';

export interface GrokbotOnboardingWizardProps {
  session?: GrokbotSessionStatus;
  grokbot: GrokbotOverviewSummary;
  activeChild?: DashboardChild;
  selectedChildId: string;
  connected: boolean;
  onSessionUpdated: (next: GrokbotSessionStatus) => void;
  onOpenAuthModal: () => void;
  onOpenTerminalTab?: () => void;
  onSkipOffline: () => void;
  onComplete: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const GrokbotOnboardingWizard: React.FC<GrokbotOnboardingWizardProps> = ({
  session,
  grokbot,
  activeChild,
  selectedChildId,
  connected,
  onSessionUpdated,
  onOpenAuthModal,
  onOpenTerminalTab,
  onSkipOffline,
  onComplete,
  onRefresh,
  onToast,
}) => {
  const childName = activeChild?.displayName || 'Explorer';
  const profileId = activeChild?.id || selectedChildId || '';

  const flow = useWizardSessionFlow({
    session,
    grokbot,
    connected,
    onSessionUpdated,
    onOpenAuthModal,
    onSkipOffline,
    onRefresh,
    onToast,
  });

  const prov = useWizardProvisioning({
    step: flow.step,
    terminalOpen: flow.terminalOpen,
    connected,
    profileId,
    grokbot,
    localSession: flow.localSession,
    sessionRef: flow.sessionRef,
    isAuthenticated: flow.isAuthenticated,
    applySessionUpdate: flow.applySessionUpdate,
    goToStep: flow.goToStep,
    onComplete,
    onRefresh,
    onToast,
  });

  const handleBackFromTerminal = useCallback(() => {
    flow.setTerminalOpen(false);
    if (!connected) return;
    void fetchGrokbotSessionStatus(true)
      .then((fresh) => {
        flow.applySessionUpdate(fresh);
        if (flow.step === 2 && isWizardSessionAuthenticated(fresh)) {
          onToast('success', 'GrokBot session verified after CLI check!');
          flow.goToStep(3);
        } else if (flow.step === 3) {
          void prov.loadStep3Bots(true);
        }
        return onRefresh();
      })
      .catch(() => undefined);
  }, [connected, flow, onRefresh, onToast, prov]);

  return (
    <section
      className="panel-card gw-wizard-wrap"
      aria-label="Ask Compass Guided Setup Wizard"
      data-testid="grokbot-onboarding-wizard"
    >
      <style>{WIZARD_STYLES}</style>

      <WizardHeader
        step={flow.step}
        maxStepReached={flow.maxStepReached}
        childName={childName}
        isAuthenticated={flow.isAuthenticated}
        syncMismatch={flow.syncMismatch}
        skipping={flow.skipping}
        terminalOpen={flow.terminalOpen}
        onSkipOffline={() => void flow.handleSkipOffline()}
        onToggleTerminal={() => {
          if (flow.terminalOpen) {
            handleBackFromTerminal();
          } else {
            flow.openInlineTerminal(getWizardTerminalCommand(flow.step));
          }
        }}
        onSelectStep={(num) => {
          flow.setTerminalOpen(false);
          flow.goToStep(num, { revisitedStep1: num === 1 });
        }}
      />

      {/* Escape Hatch #2: Embedded Interactive Parent CLI Terminal */}
      {flow.terminalOpen ? (
        <div className="stack-col" data-testid="wizard-embedded-terminal">
          <div className="sub-panel-header">
            <span className="inset-metric-label">
              <Terminal size={13} /> PARENT CLI ESCAPE HATCH · STEP {flow.step} SAVED
            </span>
            <div className="panel-head-actions">
              {onOpenTerminalTab && (
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={onOpenTerminalTab}
                >
                  Open Full Terminal Tab
                </button>
              )}
            </div>
          </div>
          <ParentTerminalGate
            initialMode="gbot"
            initialCommand={flow.terminalCommand}
            onBackToWizard={handleBackFromTerminal}
            onToast={onToast}
            compact
          />
        </div>
      ) : (
        <>
          {flow.step === 1 && (
            <Step1SystemCheck
              session={flow.localSession}
              cliVersion={grokbot.config.cliVersion}
              checks={flow.checks}
              canAutoAdvanceStep1={flow.canAutoAdvanceStep1}
              connected={connected}
              autofixBusy={flow.autofixBusy}
              autofixNotes={flow.autofixNotes}
              onRunAutofix={() => void flow.handleRunAutofix(false)}
              onContinue={() => flow.goToStep(getNextWizardStep(1, flow.localSession))}
            />
          )}

          {flow.step === 2 && (
            <Step2SignIn
              session={flow.localSession}
              connected={connected}
              authActionBusy={flow.authActionBusy}
              localWindowOpened={flow.localWindowOpened}
              syncMismatch={flow.syncMismatch}
              step2Diagnostic={flow.step2Diagnostic}
              autofixBusy={flow.autofixBusy}
              onStartRemoteSignIn={() => void flow.handleStartRemoteSignIn()}
              onStartLocalSignIn={() => void flow.handleStartLocalSignIn()}
              onRunAutofix={() => void flow.handleRunAutofix(true)}
              onOpenTerminal={() => flow.openInlineTerminal('gbot doctor')}
              onBack={() => flow.goToStep(1, { revisitedStep1: true })}
              onCheckSignedInNow={() => void flow.handleCheckSignedInNow()}
            />
          )}

          {flow.step === 3 && (
            <Step3BotSelect
              provisionMode={prov.provisionMode}
              createBotName={prov.createBotName}
              selectedExistingBotId={prov.selectedExistingBotId}
              aliasAsCompass={prov.aliasAsCompass}
              backupOriginal={prov.backupOriginal}
              visibleBots={prov.visibleBots}
              botsLoading={prov.botsLoading}
              botsLoaded={prov.botsLoaded}
              botsError={prov.botsError}
              connected={connected}
              step3Ready={prov.step3Ready}
              onSelectCreateMode={() => prov.setProvisionMode('create')}
              onChangeCreateBotName={(name) => {
                prov.setProvisionMode('create');
                prov.setCreateBotName(name);
              }}
              onSelectExistingBot={(botId, botName) => {
                prov.setProvisionMode('reuse');
                prov.setSelectedExistingBotId(botId);
                prov.setSelectedExistingBotName(botName);
              }}
              onToggleAliasAsCompass={prov.setAliasAsCompass}
              onToggleBackupOriginal={prov.setBackupOriginal}
              onRefreshBots={() => void prov.loadStep3Bots(false)}
              onBack={() => flow.goToStep(2)}
              onContinue={() => flow.goToStep(4)}
            />
          )}

          {flow.step === 4 && (
            <Step4SkillPack
              skillManifest={prov.skillManifest}
              skillPackLoading={prov.skillPackLoading}
              provisionMode={prov.provisionMode}
              createBotName={prov.createBotName}
              selectedExistingBotId={prov.selectedExistingBotId}
              selectedExistingBotName={prov.selectedExistingBotName}
              aliasAsCompass={prov.aliasAsCompass}
              backupOriginal={prov.backupOriginal}
              enabledModules={prov.enabledModules}
              enabledSet={prov.enabledSet}
              expandedModules={prov.expandedModules}
              familyRules={prov.familyRules}
              newRuleText={prov.newRuleText}
              connected={connected}
              provisionBusy={prov.provisionBusy}
              onToggleModule={(moduleId) =>
                prov.setEnabledModules((prev) =>
                  toggleSkillModuleSelection(prev, moduleId, prov.skillManifest)
                )
              }
              onToggleExpandModule={(moduleId) =>
                prov.setExpandedModules((prev) => ({ ...prev, [moduleId]: !prev[moduleId] }))
              }
              onChangeNewRuleText={prov.setNewRuleText}
              onAddFamilyRule={prov.handleAddFamilyRule}
              onRemoveFamilyRule={(idx) =>
                prov.setFamilyRules((prev) => prev.filter((_, i) => i !== idx))
              }
              onBack={() => flow.goToStep(3)}
              onInjectSkillPack={() => void prov.handleInjectSkillPack()}
            />
          )}

          {flow.step === 5 && (
            <Step5TestDrive
              activeProvisionedAlias={prov.activeProvisionedAlias}
              activeProvisionedBotId={prov.activeProvisionedBotId}
              skillManifest={prov.skillManifest}
              enabledModulesCount={prov.enabledModules.length}
              familyRulesCount={prov.familyRules.length}
              provisionResult={prov.provisionResult}
              connected={connected}
              testBusy={prov.testBusy}
              testResult={prov.testResult}
              testError={prov.testError}
              badges={prov.badges}
              finalizingFinish={prov.finalizingFinish}
              onRunTestDrive={() => void prov.handleRunTestDrive()}
              onDebugTerminal={() => flow.openInlineTerminal('gbot doctor')}
              onBack={() => flow.goToStep(4)}
              onFinishAndTuck={() => void prov.handleFinishAndTuck()}
            />
          )}
        </>
      )}
    </section>
  );
};
