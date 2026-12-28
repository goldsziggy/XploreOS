import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  normalizeEducationSubjectSlug,
  type AllowedSkillChip,
  type EducationCenterSnapshot,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type SubjectCompassCuration,
} from '@xploreos/shared';
import {
  FALLBACK_EDUCATION_CENTER_SNAPSHOT,
  fetchEducationCenter,
  generateKidPractice,
  speakText,
  startDictation,
  stopAllSpeech,
  stopDictation,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import '../styles/education-center.css';
import {
  FALLBACK_SKILLS_BY_SUBJECT,
  SUBJECT_DISPLAY_ORDER,
  isItemPending,
  type EducationCenterDictationEvent,
  type EducationCenterMenuCommand,
  type EducationCenterNavState,
  type EducationCenterProps,
  type PracticeFormatOption,
} from './education-center/types';
import { GradeSubjectNav } from './education-center/GradeSubjectNav';
import { SchoolworkShelf } from './education-center/SchoolworkShelf';
import { PracticeMakerCard } from './education-center/PracticeMakerCard';
import { ClassroomBridgeBanner } from './education-center/ClassroomBridgeBanner';

export type {
  EducationCenterDictationEvent,
  EducationCenterMenuCommand,
  EducationCenterNavState,
  EducationCenterProps,
};

export const EducationCenter: React.FC<EducationCenterProps> = React.memo(
  ({
    theme,
    visualTheme,
    aiDisplayName = 'Compass',
    focused,
    refreshNonce = 0,
    menuCommand = null,
    dictation,
    dictationEvent = null,
    onTitleChange,
    onNavStateChange,
    onOpenWorksheet,
    onOpenWorksheetById,
    onLaunchApp,
    onOpenClassroom,
    onNotify,
  }) => {
    const [snapshot, setSnapshot] = useState<EducationCenterSnapshot>(FALLBACK_EDUCATION_CENTER_SNAPSHOT);
    const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
    const [loading, setLoading] = useState<boolean>(true);
    const [selectedGrade, setSelectedGrade] = useState<EducationGradeBand>('1');
    const [selectedSubject, setSelectedSubject] = useState<EducationSubjectSlug>('math');
    const [selectedSkillSlug, setSelectedSkillSlug] = useState<string>('');
    const [funTwist, setFunTwist] = useState<string>('');
    const [formatChoice, setFormatChoice] = useState<PracticeFormatOption>('5pdf');
    const [generating, setGenerating] = useState<boolean>(false);
    const [localTalking, setLocalTalking] = useState<boolean>(false);

    const practiceSectionRef = useRef<HTMLElement | null>(null);
    const twistInputRef = useRef<HTMLInputElement | null>(null);
    const lastMenuNonceRef = useRef<number>(0);
    const lastDictationNonceRef = useRef<number>(0);
    const talkStartedAtRef = useRef<number>(0);

    const loadSnapshot = useCallback(async (silent = false) => {
      if (!silent) setLoading(true);
      const data = await fetchEducationCenter();
      setSnapshot(data);
      setLoading(false);
    }, []);

    useEffect(() => {
      void loadSnapshot(refreshNonce > 0);
    }, [loadSnapshot, refreshNonce]);

    // Strictly render ONLY parent-enabled grades; disabled grades NEVER appear!
    const enabledGrades = useMemo(
      () => snapshot.activeGrades.filter((g) => g.enabled !== false),
      [snapshot.activeGrades]
    );

    // Keep selectedGrade valid whenever enabledGrades updates
    useEffect(() => {
      if (enabledGrades.length === 0) return;
      if (!enabledGrades.some((g) => g.gradeBand === selectedGrade)) {
        const primary = enabledGrades.find((g) => g.isPrimary) ?? enabledGrades[0];
        setSelectedGrade(primary.gradeBand);
      }
    }, [enabledGrades, selectedGrade]);

    const gradeCurations = useMemo<SubjectCompassCuration[]>(() => {
      const list = snapshot.curationsByGrade[selectedGrade];
      return Array.isArray(list) ? list : [];
    }, [snapshot.curationsByGrade, selectedGrade]);

    const enabledSubjects = useMemo<EducationSubjectSlug[]>(() => {
      const enabledSet = new Set(
        gradeCurations.filter((c) => c.enabled !== false).map((c) => c.subject)
      );
      if (enabledSet.size === 0) {
        return [...SUBJECT_DISPLAY_ORDER];
      }
      return SUBJECT_DISPLAY_ORDER.filter((slug) => enabledSet.has(slug));
    }, [gradeCurations]);

    // Keep selectedSubject valid for the current grade
    useEffect(() => {
      if (enabledSubjects.length === 0) return;
      if (!enabledSubjects.includes(selectedSubject)) {
        setSelectedSubject(enabledSubjects[0]);
      }
    }, [enabledSubjects, selectedSubject]);

    const selectedCuration = useMemo<SubjectCompassCuration | null>(
      () => gradeCurations.find((c) => c.subject === selectedSubject) ?? null,
      [gradeCurations, selectedSubject]
    );

    // Compute due counts per grade and per subject in the active grade
    const pendingByGrade = useMemo(() => {
      const counts = new Map<EducationGradeBand, number>();
      for (const item of snapshot.assignedItems) {
        if (!isItemPending(item)) continue;
        counts.set(item.gradeBand, (counts.get(item.gradeBand) ?? 0) + 1);
      }
      return counts;
    }, [snapshot.assignedItems]);

    const pendingBySubject = useMemo(() => {
      const counts = new Map<EducationSubjectSlug, number>();
      for (const item of snapshot.assignedItems) {
        if (item.gradeBand !== selectedGrade || !isItemPending(item)) continue;
        counts.set(item.subject, (counts.get(item.subject) ?? 0) + 1);
      }
      return counts;
    }, [selectedGrade, snapshot.assignedItems]);

    const assignedForSelection = useMemo(
      () =>
        snapshot.assignedItems.filter(
          (item) => item.gradeBand === selectedGrade && item.subject === selectedSubject
        ),
      [selectedGrade, selectedSubject, snapshot.assignedItems]
    );

    const shelfForSelection = useMemo(
      () =>
        snapshot.practiceShelfItems.filter(
          (ws) =>
            ws.gradeBand === selectedGrade &&
            normalizeEducationSubjectSlug(ws.subject) === selectedSubject
        ),
      [selectedGrade, selectedSubject, snapshot.practiceShelfItems]
    );

    const missedForSelection = useMemo(
      () =>
        snapshot.recentMissedSkills.filter(
          (m) => m.gradeBand === selectedGrade && m.subject === selectedSubject
        ),
      [selectedGrade, selectedSubject, snapshot.recentMissedSkills]
    );

    const skillChips = useMemo<AllowedSkillChip[]>(() => {
      const configured = selectedCuration?.allowedSkillChips ?? [];
      if (configured.length > 0) return configured;
      return FALLBACK_SKILLS_BY_SUBJECT[selectedSubject] ?? [];
    }, [selectedCuration?.allowedSkillChips, selectedSubject]);

    // Keep selectedSkillSlug valid when switching grade/subject
    useEffect(() => {
      const validSlugs = new Set(skillChips.map((c) => c.slug));
      if (missedForSelection.length > 0) validSlugs.add('tricky_misses');
      if (!selectedSkillSlug || !validSlugs.has(selectedSkillSlug)) {
        setSelectedSkillSlug(skillChips[0]?.slug ?? (missedForSelection.length > 0 ? 'tricky_misses' : 'general_practice'));
      }
    }, [missedForSelection.length, selectedSkillSlug, skillChips]);

    // Dynamic window title: `Education Center — Grade <X> › <Subject>`
    const subjectMeta = EDUCATION_SUBJECT_META[selectedSubject];
    const gradeDisplay = EDUCATION_GRADE_LABELS[selectedGrade] ?? `Grade ${selectedGrade}`;

    useEffect(() => {
      onTitleChange?.(`Education Center — ${gradeDisplay} › ${subjectMeta.kidLabel}`);
    }, [gradeDisplay, onTitleChange, subjectMeta.kidLabel]);

    useEffect(() => {
      onNavStateChange?.({
        activeGrades: enabledGrades,
        enabledSubjects,
        selectedGrade,
        selectedSubject,
      });
    }, [enabledGrades, enabledSubjects, onNavStateChange, selectedGrade, selectedSubject]);

    // Read Aloud summary of current grade, subject, and assigned items
    const handleReadAloud = useCallback(() => {
      uiSfx.clickThunk();
      const pending = assignedForSelection.filter(isItemPending);
      const assignedPart =
        pending.length > 0
          ? `You have ${pending.length} schoolwork ${pending.length === 1 ? 'item' : 'items'} due: ${pending
              .map((i) => i.title)
              .join(', ')}.`
          : assignedForSelection.length > 0
            ? `All ${assignedForSelection.length} schoolwork items in ${subjectMeta.kidLabel} are complete!`
            : `No official schoolwork is due right now in ${subjectMeta.kidLabel}.`;
      const practicePart =
        selectedCuration?.allowKidPractice === false
          ? ''
          : ` Or build your own practice with ${aiDisplayName} below!`;
      void speakText(`Education Center, ${gradeDisplay}, ${subjectMeta.kidLabel}. ${assignedPart}${practicePart}`);
    }, [aiDisplayName, assignedForSelection, gradeDisplay, selectedCuration?.allowKidPractice, subjectMeta.kidLabel]);

    // Menu Bar command bridge
    useEffect(() => {
      if (!menuCommand || menuCommand.nonce === lastMenuNonceRef.current) return;
      lastMenuNonceRef.current = menuCommand.nonce;
      switch (menuCommand.action) {
        case 'select-grade':
          if (menuCommand.gradeBand && enabledGrades.some((g) => g.gradeBand === menuCommand.gradeBand)) {
            setSelectedGrade(menuCommand.gradeBand);
          }
          break;
        case 'select-subject':
          if (menuCommand.subject && enabledSubjects.includes(menuCommand.subject)) {
            setSelectedSubject(menuCommand.subject);
          }
          break;
        case 'focus-practice':
          practiceSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          window.setTimeout(() => twistInputRef.current?.focus(), 140);
          break;
        case 'read-aloud':
          handleReadAloud();
          break;
        case 'refresh':
          void loadSnapshot(false);
          break;
      }
    }, [enabledGrades, enabledSubjects, handleReadAloud, loadSnapshot, menuCommand]);

    // Keyboard shortcuts: Cmd+1..Cmd+4 switches between enabled grades when focused
    useEffect(() => {
      if (!focused) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
          if (e.key >= '1' && e.key <= '4') {
            const idx = Number(e.key) - 1;
            const targetGrade = enabledGrades[idx];
            if (targetGrade) {
              e.preventDefault();
              uiSfx.clickThunk();
              setSelectedGrade(targetGrade.gradeBand);
            }
          }
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [enabledGrades, focused]);

    // Global Right Cmd dictation events routed from App.tsx populate the Fun Twist inline
    useEffect(() => {
      if (!dictationEvent || dictationEvent.nonce === lastDictationNonceRef.current) return;
      lastDictationNonceRef.current = dictationEvent.nonce;
      const clean = dictationEvent.text.trim();
      if (!clean) return;
      setFunTwist(clean.slice(0, 120));
      uiSfx.windowSnap();
    }, [dictationEvent]);

    // Clear local listening flag once global dictation finishes
    useEffect(() => {
      if (
        localTalking &&
        dictation &&
        (dictation.status === 'idle' || dictation.status === 'injected' || dictation.status === 'error')
      ) {
        setLocalTalking(false);
      }
    }, [dictation, localTalking]);

    const isListening = localTalking || (focused && dictation?.status === 'listening');

    const handleStartTwistVoice = useCallback(async () => {
      if (localTalking) return;
      stopAllSpeech();
      talkStartedAtRef.current = Date.now();
      setLocalTalking(true);
      uiSfx.dictationStart();
      const res = await startDictation();
      if (!res.ok || res.offline) {
        setLocalTalking(false);
        onNotify('Hold Right ⌘ to speak a fun twist, or type one directly.');
      }
    }, [localTalking, onNotify]);

    const handleStopTwistVoice = useCallback(async () => {
      if (!localTalking) return;
      setLocalTalking(false);
      uiSfx.dictationStop();
      const res = await stopDictation();
      if (res.ok && res.text?.trim()) {
        setFunTwist(res.text.trim().slice(0, 120));
        uiSfx.windowSnap();
      }
    }, [localTalking]);

    // Generate Kid Practice (Live Compass or Offline Deterministic Local Practice Maker)
    const handleGeneratePractice = useCallback(async () => {
      if (generating) return;
      uiSfx.clickThunk();
      setGenerating(true);
      try {
        const format = formatChoice === 'drill' ? 'interactive_drill' : 'fillable_pdf';
        const itemCount: 5 | 10 = formatChoice === '10pdf' ? 10 : 5;
        const skillSlug = selectedSkillSlug || skillChips[0]?.slug || 'general_practice';
        const res = await generateKidPractice({
          gradeBand: selectedGrade,
          subject: selectedSubject,
          skillSlug,
          funTwist: funTwist.trim() || undefined,
          itemCount,
          format,
        });

        if (!res.ok) {
          uiSfx.lockedRattle();
          onNotify(res.error || 'Could not make practice right now.');
          return;
        }

        uiSfx.windowSnap();
        setSnapshot((prev) => ({
          ...prev,
          practiceQuota: res.practiceQuota ?? prev.practiceQuota,
        }));

        if (res.worksheet) {
          onOpenWorksheet(res.worksheet);
          void loadSnapshot(true);
          return;
        }
        if (res.interactiveLaunchTarget) {
          onLaunchApp(res.interactiveLaunchTarget, `${subjectMeta.kidLabel} Practice`);
          void loadSnapshot(true);
          return;
        }

        onNotify('Practice ready!');
        void loadSnapshot(true);
      } finally {
        setGenerating(false);
      }
    }, [
      formatChoice,
      funTwist,
      generating,
      loadSnapshot,
      onLaunchApp,
      onNotify,
      onOpenWorksheet,
      selectedGrade,
      selectedSkillSlug,
      selectedSubject,
      skillChips,
      subjectMeta.kidLabel,
    ]);

    const handleMarkThumbFailed = useCallback((id: string) => {
      setFailedThumbs((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
    }, []);

    const handleToggleTwistPreset = useCallback((prompt: string) => {
      setFunTwist((curr) =>
        curr.trim().toLowerCase() === prompt.toLowerCase() ? '' : prompt
      );
    }, []);

    const quota = snapshot.practiceQuota;
    const bonusCoinsPerSheet = quota.bonusCoinsPerSheet ?? 5;
    const nextBonusIndex = Math.min(quota.dailyBonusMaxCount, quota.bonusEarnedCount + 1);
    const hasBonusRemaining = quota.remainingBonusSheets > 0;
    const practiceAllowed = selectedCuration?.allowKidPractice !== false;

    const ctaLabel = (() => {
      if (generating) return 'Making Your Practice…';
      if (!snapshot.aiLive) {
        return hasBonusRemaining
          ? `Make Local Practice · +${bonusCoinsPerSheet} Bonus Coins (${nextBonusIndex}/${quota.dailyBonusMaxCount} Today)`
          : 'Make Local Practice · Just for Fun';
      }
      return hasBonusRemaining
        ? `Make My Practice · +${bonusCoinsPerSheet} Bonus Coins (${nextBonusIndex}/${quota.dailyBonusMaxCount} Today)`
        : `Make My Practice · Just for Fun (${quota.dailyBonusMaxCount}/${quota.dailyBonusMaxCount} Bonus Earned)`;
    })();

    return (
      <div
        className="edu-root"
        data-testid="education-center-app"
        data-visual-theme={visualTheme}
        data-age-theme={theme}
      >
        <GradeSubjectNav
          enabledGrades={enabledGrades}
          selectedGrade={selectedGrade}
          pendingByGrade={pendingByGrade}
          onSelectGrade={setSelectedGrade}
          enabledSubjects={enabledSubjects}
          selectedSubject={selectedSubject}
          pendingBySubject={pendingBySubject}
          onSelectSubject={setSelectedSubject}
        >
          <main className="edu-main">
            <ClassroomBridgeBanner
              gradeBand={selectedGrade}
              subject={selectedSubject}
              aiDisplayName={aiDisplayName}
              funTwist={funTwist}
              onOpenClassroom={onOpenClassroom}
            />

            <SchoolworkShelf
              loading={loading}
              subjectKidLabel={subjectMeta.kidLabel}
              aiDisplayName={aiDisplayName}
              practiceAllowed={practiceAllowed}
              assignedItems={assignedForSelection}
              shelfItems={shelfForSelection}
              failedThumbs={failedThumbs}
              onMarkThumbFailed={handleMarkThumbFailed}
              onOpenWorksheet={onOpenWorksheet}
              onOpenWorksheetById={onOpenWorksheetById}
              onLaunchApp={onLaunchApp}
            />

            <PracticeMakerCard
              practiceSectionRef={practiceSectionRef}
              twistInputRef={twistInputRef}
              visualTheme={visualTheme}
              aiDisplayName={aiDisplayName}
              aiLive={snapshot.aiLive}
              practiceAllowed={practiceAllowed}
              skillChips={skillChips}
              selectedSkillSlug={selectedSkillSlug}
              onSelectSkill={setSelectedSkillSlug}
              hasMissedSkills={missedForSelection.length > 0}
              funTwist={funTwist}
              onChangeFunTwist={setFunTwist}
              onToggleTwistPreset={handleToggleTwistPreset}
              isListening={isListening}
              localTalking={localTalking}
              talkStartedAtRef={talkStartedAtRef}
              onStartTwistVoice={() => void handleStartTwistVoice()}
              onStopTwistVoice={() => void handleStopTwistVoice()}
              formatChoice={formatChoice}
              onSelectFormat={setFormatChoice}
              selectedCuration={selectedCuration}
              generating={generating}
              ctaLabel={ctaLabel}
              onGeneratePractice={() => void handleGeneratePractice()}
            />
          </main>
        </GradeSubjectNav>
      </div>
    );
  }
);

EducationCenter.displayName = 'EducationCenter';
