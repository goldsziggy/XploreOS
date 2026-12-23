import React, { useCallback, useEffect, useState } from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  type ActiveWorksheetProgressEvent,
  type AdminEducationCenterState,
  type AppManifest,
  type TodaySchoolSegment,
  type WorksheetAdminDetail,
} from '@xploreos/shared';
import {
  fetchAdminEducationCenter,
  subscribeEducationCenterState,
  type DashboardChild,
} from '../api';
import { EducationCatalogCompassTab } from './EducationCatalogCompassTab';
import type { ToastSender } from './PiggyBankCard';
import type { ScopedWorksheetTarget } from './SubjectCompassRulesEditor';
import { TodayGuidedDeck } from './TodayGuidedDeck';
import { WorksheetLabStudio } from './WorksheetLabStudio';
import '../styles/today-school-v09.css';

export interface EducationAndTodayWorkspaceProps {
  activeSegment: TodaySchoolSegment; // 'today' | 'catalog_compass' | 'worksheet_lab'
  profileId: string;
  childName?: string;
  childrenList: DashboardChild[];
  apps: AppManifest[];
  connected: boolean;
  liveWorksheetProgress?: Record<string, ActiveWorksheetProgressEvent>;
  fastTrackDraft?: WorksheetAdminDetail | null;
  onConsumeFastTrackDraft?: () => void;
  onSelectSegment: (segment: TodaySchoolSegment) => void;
  onPendingReviewCountChange?: (count: number) => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const EducationAndTodayWorkspace: React.FC<EducationAndTodayWorkspaceProps> = ({
  activeSegment,
  profileId,
  childName = 'Explorer',
  childrenList,
  apps,
  connected,
  liveWorksheetProgress,
  fastTrackDraft,
  onConsumeFastTrackDraft,
  onSelectSegment,
  onPendingReviewCountChange,
  onRefresh,
  onToast,
}) => {
  const [prefillPrompt, setPrefillPrompt] = useState<string | null>(null);
  const [localDraft, setLocalDraft] = useState<WorksheetAdminDetail | null>(null);
  const [scopedTarget, setScopedTarget] = useState<ScopedWorksheetTarget | null>(null);
  const [educationState, setEducationState] = useState<AdminEducationCenterState | null>(null);
  const [eduLoading, setEduLoading] = useState(false);

  const loadEducationCenter = useCallback(async () => {
    if (!profileId) return;
    setEduLoading(true);
    try {
      const next = await fetchAdminEducationCenter(profileId);
      setEducationState(next);
    } catch {
      // Quiet fallback when offline or daemon lacks route
    } finally {
      setEduLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    void loadEducationCenter();
  }, [loadEducationCenter]);

  // Live refresh when CommandPill applies an education_curation MCP proposal or updates grades/rules
  useEffect(
    () =>
      subscribeEducationCenterState((childId, next) => {
        if (childId && childId !== profileId) return;
        if (next) {
          setEducationState(next);
        } else {
          void loadEducationCenter();
        }
      }),
    [profileId, loadEducationCenter]
  );

  // If a fast-track draft arrives from CommandPill, ensure we switch to Worksheets segment
  useEffect(() => {
    if (fastTrackDraft && activeSegment !== 'worksheet_lab') {
      onSelectSegment('worksheet_lab');
    }
  }, [fastTrackDraft, activeSegment, onSelectSegment]);

  const effectiveDraft = fastTrackDraft ?? localDraft;

  const handleConsumeDraft = useCallback(() => {
    if (fastTrackDraft) {
      onConsumeFastTrackDraft?.();
    }
    setLocalDraft(null);
  }, [fastTrackDraft, onConsumeFastTrackDraft]);

  const handleOpenWorksheetInLab = useCallback(
    (detail: WorksheetAdminDetail) => {
      setLocalDraft(detail);
      onSelectSegment('worksheet_lab');
    },
    [onSelectSegment]
  );

  const handleGenerateWeakKeysWorksheet = useCallback(
    (prompt: string) => {
      setPrefillPrompt(prompt);
      onSelectSegment('worksheet_lab');
    },
    [onSelectSegment]
  );

  const handleGenerateScopedSheet = useCallback(
    (target: ScopedWorksheetTarget) => {
      setScopedTarget(target);
      const gradeLabel = EDUCATION_GRADE_LABELS[target.gradeBand] ?? `Grade ${target.gradeBand}`;
      const subjLabel = EDUCATION_SUBJECT_META[target.subject]?.label ?? target.subject;
      const noteSuffix = target.compassInstructions.trim()
        ? ` — ${target.compassInstructions.trim()}`
        : '';
      setPrefillPrompt(`${gradeLabel} ${subjLabel} practice worksheet for ${childName}${noteSuffix}`);
      onSelectSegment('worksheet_lab');
    },
    [childName, onSelectSegment]
  );

  const handleConsumePrefillPrompt = useCallback(() => {
    setPrefillPrompt(null);
  }, []);

  return (
    <div
      className="ts09-workspace"
      data-testid="today-school-workspace"
      data-active-segment={activeSegment}
    >
      {activeSegment === 'today' && (
        <TodayGuidedDeck
          profileId={profileId}
          childName={childName}
          connected={connected}
          liveWorksheetProgress={liveWorksheetProgress}
          educationState={educationState}
          onEducationStateChange={setEducationState}
          onSelectSegment={onSelectSegment}
          onOpenWorksheetInLab={handleOpenWorksheetInLab}
          onPendingReviewCountChange={onPendingReviewCountChange}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}

      {activeSegment === 'catalog_compass' && (
        <EducationCatalogCompassTab
          profileId={profileId}
          childName={childName}
          apps={apps}
          connected={connected}
          educationState={educationState}
          loading={eduLoading}
          onStateChange={setEducationState}
          onGenerateSheet={handleGenerateScopedSheet}
          onGenerateWeakKeysWorksheet={handleGenerateWeakKeysWorksheet}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}

      {activeSegment === 'worksheet_lab' && (
        <WorksheetLabStudio
          profileId={profileId}
          childName={childName}
          childrenList={childrenList}
          connected={connected}
          fastTrackDraft={effectiveDraft}
          prefillPrompt={prefillPrompt}
          scopedTarget={scopedTarget}
          educationState={educationState}
          onClearScopedTarget={() => setScopedTarget(null)}
          onConsumeFastTrackDraft={handleConsumeDraft}
          onConsumePrefillPrompt={handleConsumePrefillPrompt}
          onDeliveredToToday={() => onSelectSegment('today')}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}
    </div>
  );
};
