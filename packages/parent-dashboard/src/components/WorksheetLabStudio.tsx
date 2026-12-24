import React from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  type AdminEducationCenterState,
  type WorksheetAdminDetail,
} from '@xploreos/shared';
import { Camera, Compass, FileText, Sparkles, X } from 'lucide-react';
import type { DashboardChild } from '../api';
import type { ToastSender } from './PiggyBankCard';
import type { ScopedWorksheetTarget } from './SubjectCompassRulesEditor';
import { useWorksheetLabState } from './worksheet-lab/useWorksheetLabState';
import { WorksheetPreviewStage } from './worksheet-lab/WorksheetPreviewStage';
import { WorksheetPromptDoor } from './worksheet-lab/WorksheetPromptDoor';
import { WorksheetShelfList } from './worksheet-lab/WorksheetShelfList';
import { WorksheetUploadDoor } from './worksheet-lab/WorksheetUploadDoor';

export interface WorksheetLabStudioProps {
  profileId: string;
  childName: string;
  childrenList: DashboardChild[];
  connected: boolean;
  fastTrackDraft?: WorksheetAdminDetail | null;
  prefillPrompt?: string | null;
  scopedTarget?: ScopedWorksheetTarget | null;
  educationState?: AdminEducationCenterState | null;
  onClearScopedTarget?: () => void;
  onConsumeFastTrackDraft?: () => void;
  onConsumePrefillPrompt?: () => void;
  onDeliveredToToday?: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const WorksheetLabStudio: React.FC<WorksheetLabStudioProps> = ({
  profileId,
  childName,
  childrenList,
  connected,
  fastTrackDraft,
  prefillPrompt,
  scopedTarget,
  educationState,
  onClearScopedTarget,
  onConsumeFastTrackDraft,
  onConsumePrefillPrompt,
  onDeliveredToToday,
  onRefresh,
  onToast,
}) => {
  const lab = useWorksheetLabState({
    profileId,
    childName,
    childrenList,
    fastTrackDraft,
    prefillPrompt,
    scopedTarget,
    onConsumeFastTrackDraft,
    onConsumePrefillPrompt,
    onDeliveredToToday,
    onRefresh,
    onToast,
  });

  // STEP 2 OF 3: PREVIEW & TWEAK
  if (lab.step === 2 && lab.activeDetail) {
    return (
      <WorksheetPreviewStage
        activeDetail={lab.activeDetail}
        childName={childName}
        connected={connected}
        educationState={educationState}
        scopedTarget={scopedTarget}
        activePage={lab.activePage}
        previewNonce={lab.previewNonce}
        imgError={lab.imgError}
        showBoxAdjuster={lab.showBoxAdjuster}
        isFastTrack={lab.isFastTrack}
        tweakPrompt={lab.tweakPrompt}
        refining={lab.refining}
        delivering={lab.delivering}
        printingCups={lab.printingCups}
        speechSupported={lab.speechSupported}
        listeningForTweak={lab.listeningFor === 'tweak'}
        onBackToStep1={() => lab.setStep(1)}
        onGoToStep3={() => lab.setStep(3)}
        onPageChange={(page) => {
          lab.setActivePage(page);
          lab.setImgError(false);
        }}
        onImgError={() => lab.setImgError(true)}
        onSetShowBoxAdjuster={lab.setShowBoxAdjuster}
        onBoxUpdated={(updated) => {
          lab.setActiveDetail(updated);
          lab.setPreviewNonce((n) => n + 1);
          lab.setSavedList((prev) =>
            prev.map((item) => (item.worksheet.id === updated.worksheet.id ? updated : item))
          );
        }}
        onBoxAssigned={(updated) => {
          lab.setActiveDetail(updated);
          void onRefresh();
          lab.setShowBoxAdjuster(false);
        }}
        onTweakPromptChange={lab.setTweakPrompt}
        onToggleVoiceTweak={() => lab.toggleVoice('tweak')}
        onRefine={lab.handleRefine}
        onDeliver={lab.handleDeliver}
        onSendToCupsPrinter={lab.handleSendToCupsPrinter}
        onToast={onToast}
      />
    );
  }

  // STEP 3 OF 3: DELIVER & SAVED SHELF
  if (lab.step === 3) {
    return (
      <WorksheetShelfList
        activeDetail={lab.activeDetail}
        childName={childName}
        siblings={lab.siblings}
        savedList={lab.savedList}
        connected={connected}
        delivering={lab.delivering}
        printingCups={lab.printingCups}
        cloneTargets={lab.cloneTargets}
        cloningId={lab.cloningId}
        onBack={() => lab.setStep(lab.activeDetail ? 2 : 1)}
        onDeliver={lab.handleDeliver}
        onSendToCupsPrinter={lab.handleSendToCupsPrinter}
        onChangeCloneTarget={(worksheetId, siblingId) =>
          lab.setCloneTargets((prev) => ({ ...prev, [worksheetId]: siblingId }))
        }
        onCloneForSibling={lab.handleCloneForSibling}
        onViewPdf={(item) => lab.openDetailInPreview(item, false)}
      />
    );
  }

  // STEP 1 OF 3: DESCRIBE & SHAPE
  return (
    <section
      className="ts09-lab-root ts09-lab-step1"
      data-testid="wl-step-1"
      aria-label="Worksheet Lab Step 1: Describe and Shape"
    >
      <input
        ref={lab.cameraInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        capture="environment"
        className="gw-sr-only"
        data-testid="wl-camera-input"
        onChange={(ev) => void lab.handleUploadFiles(ev.target.files)}
      />
      <input
        ref={lab.uploadInputRef}
        type="file"
        accept="image/*,.heic,.heif,application/pdf"
        multiple
        className="gw-sr-only"
        data-testid="wl-upload-input"
        onChange={(ev) => void lab.handleUploadFiles(ev.target.files)}
      />

      <div className="ts09-step1-toprow">
        <span className="ts09-kicker">STEP 1 OF 3 · DESCRIBE &amp; SHAPE</span>
        <button
          type="button"
          className="ts09-shelf-jump-link"
          data-testid="wl-jump-saved-shelf-btn"
          onClick={() => lab.setStep(3)}
        >
          <FileText size={13} />
          <span>Saved Shelf ({lab.savedList.length})</span>
        </button>
      </div>

      {/* Two Top Creation Doors (Mock 30 Left & Mock 35 Right) */}
      <div className="ts09-doors-grid">
        <button
          type="button"
          className={`ts09-door-card ${lab.door === 'generate' ? 'is-active' : ''}`}
          data-testid="wl-door-generate"
          aria-pressed={lab.door === 'generate'}
          data-mcp-callout="worksheet-lab-compile"
          onClick={() => lab.setDoor('generate')}
        >
          <span className="ts09-door-icon is-emerald">
            <Compass size={22} />
          </span>
          <strong className="ts09-door-title">Generate with Compass</strong>
          <span className="ts09-door-sub">Prompt to worksheet</span>
        </button>

        <button
          type="button"
          className={`ts09-door-card ${lab.door === 'snap_upload' ? 'is-active' : ''}`}
          data-testid="wl-door-snap"
          aria-pressed={lab.door === 'snap_upload'}
          onClick={() => lab.setDoor('snap_upload')}
        >
          <span className="ts09-door-icon">
            <Camera size={22} />
          </span>
          <strong className="ts09-door-title">Snap or Pick Sheet</strong>
          <span className="ts09-door-sub">Photo or PDF upload</span>
        </button>
      </div>

      {/* Active Scoped Grade/Subject Compass Rules Banner (Mock 35 Right) */}
      {scopedTarget && (
        <div className="edu-scoped-rules-banner" data-testid="wl-scoped-compass-banner">
          <div className="edu-scoped-rules-copy">
            <Sparkles size={14} />
            <span>
              {EDUCATION_GRADE_LABELS[scopedTarget.gradeBand]} ·{' '}
              {EDUCATION_SUBJECT_META[scopedTarget.subject]?.label ?? scopedTarget.subject} ·{' '}
              {scopedTarget.quickRules.length} Compass{' '}
              {scopedTarget.quickRules.length === 1 ? 'Rule' : 'Rules'} Applied
            </span>
          </div>
          {onClearScopedTarget && (
            <button
              type="button"
              className="edu-scoped-clear-btn"
              aria-label="Clear scoped Compass rules"
              onClick={onClearScopedTarget}
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}

      {lab.door === 'generate' ? (
        <WorksheetPromptDoor
          sparks={lab.sparks}
          selectedSparkId={lab.selectedSparkId}
          prompt={lab.prompt}
          length={lab.length}
          visualModel={lab.visualModel}
          compiling={lab.compiling}
          connected={connected}
          speechSupported={lab.speechSupported}
          listeningForPrompt={lab.listeningFor === 'prompt'}
          onSelectSpark={lab.handleSelectSpark}
          onQuickFallbackSpark={(promptText, lengthChoice, model) => {
            lab.setPrompt(promptText);
            lab.setLength(lengthChoice);
            lab.setVisualModel(model);
          }}
          onPromptChange={(value) => {
            lab.setPrompt(value);
            lab.setSelectedSparkId(undefined);
          }}
          onLengthChange={lab.setLength}
          onVisualModelChange={lab.setVisualModel}
          onToggleVoicePrompt={() => lab.toggleVoice('prompt')}
          onSubmit={(ev) => void lab.handleCompilePreview(ev)}
        />
      ) : (
        <WorksheetUploadDoor
          connected={connected}
          uploading={lab.uploading}
          uploadProgress={lab.uploadProgress}
          onTriggerCamera={() => lab.cameraInputRef.current?.click()}
          onTriggerUpload={() => lab.uploadInputRef.current?.click()}
        />
      )}
    </section>
  );
};
