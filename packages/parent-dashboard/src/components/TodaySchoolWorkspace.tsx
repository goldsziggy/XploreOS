import React, { useCallback, useEffect, useState } from 'react';
import type {
  ActiveWorksheetProgressEvent,
  AppManifest,
  TodaySchoolSegment,
  WorksheetAdminDetail,
} from '@xploreos/shared';
import type { DashboardChild } from '../api';
import type { ToastSender } from './PiggyBankCard';
import { PlanAndRecordsView } from './PlanAndRecordsView';
import { TodayGuidedDeck } from './TodayGuidedDeck';
import { WorksheetLabStudio } from './WorksheetLabStudio';
import '../styles/today-school-v09.css';

export interface TodaySchoolWorkspaceProps {
  activeSegment: TodaySchoolSegment; // 'today' | 'worksheet_lab' | 'plan_records'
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

export const TodaySchoolWorkspace: React.FC<TodaySchoolWorkspaceProps> = ({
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

  // If a fast-track draft arrives from CommandPill, ensure we switch to Worksheet Lab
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
          onSelectSegment={onSelectSegment}
          onOpenWorksheetInLab={handleOpenWorksheetInLab}
          onPendingReviewCountChange={onPendingReviewCountChange}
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
          onConsumeFastTrackDraft={handleConsumeDraft}
          onConsumePrefillPrompt={handleConsumePrefillPrompt}
          onDeliveredToToday={() => onSelectSegment('today')}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}

      {activeSegment === 'plan_records' && (
        <PlanAndRecordsView
          profileId={profileId}
          childName={childName}
          apps={apps}
          connected={connected}
          onGenerateWeakKeysWorksheet={handleGenerateWeakKeysWorksheet}
          onToast={onToast}
        />
      )}
    </div>
  );
};
