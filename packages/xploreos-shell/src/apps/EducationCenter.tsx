import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  normalizeEducationSubjectSlug,
  type AgeTheme,
  type AllowedSkillChip,
  type ChildGradeCuration,
  type DictationState,
  type EducationAssignedItem,
  type EducationCenterSnapshot,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type SubjectCompassCuration,
  type VisualTheme,
  type WorksheetDocument,
} from '@xploreos/shared';
import {
  BookOpen,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Compass,
  Cpu,
  FileText,
  Gamepad2,
  Loader2,
  Mic,
  Microscope,
  PenLine,
  Play,
  Sparkles,
  Star,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { XploreLogo } from '../components/XploreLogo';
import {
  FALLBACK_EDUCATION_CENTER_SNAPSHOT,
  fetchEducationCenter,
  generateKidPractice,
  resolveLoopbackUrl,
  speakText,
  startDictation,
  stopAllSpeech,
  stopDictation,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import '../styles/education-center.css';

export interface EducationCenterMenuCommand {
  action: 'select-grade' | 'select-subject' | 'focus-practice' | 'read-aloud' | 'refresh';
  gradeBand?: EducationGradeBand;
  subject?: EducationSubjectSlug;
  nonce: number;
}

export interface EducationCenterNavState {
  activeGrades: ChildGradeCuration[];
  enabledSubjects: EducationSubjectSlug[];
  selectedGrade: EducationGradeBand | null;
  selectedSubject: EducationSubjectSlug | null;
}

export interface EducationCenterDictationEvent {
  text: string;
  transcriptId?: string;
  nonce: number;
}

export interface EducationCenterProps {
  theme: AgeTheme;
  visualTheme: VisualTheme;
  aiDisplayName?: string;
  focused: boolean;
  refreshNonce?: number;
  menuCommand?: EducationCenterMenuCommand | null;
  dictation?: DictationState;
  dictationEvent?: EducationCenterDictationEvent | null;
  onTitleChange?: (title: string) => void;
  onNavStateChange?: (state: EducationCenterNavState) => void;
  onOpenWorksheet: (worksheet: WorksheetDocument) => void;
  onOpenWorksheetById: (worksheetId: string, title?: string) => void;
  onLaunchApp: (launchTarget: string, title?: string, enrollmentId?: string) => void;
  onNotify: (msg: string) => void;
}

const SUBJECT_DISPLAY_ORDER: readonly EducationSubjectSlug[] = [
  'math',
  'reading_ela',
  'writing',
  'logic_coding',
  'science',
  'history_geo',
];

const QUICK_TWIST_THEMES: ReadonlyArray<{ id: string; label: string; emoji?: string; prompt: string }> = [
  { id: 'trains', label: 'Trains', prompt: 'Trains' },
  { id: 'space-dinos', label: 'Space Dinos', emoji: '🦖', prompt: 'Space Dinos' },
  { id: 'ocean', label: 'Ocean', emoji: '🐋', prompt: 'Ocean' },
  { id: 'robots', label: 'Robots', emoji: '🤖', prompt: 'Robots' },
];

const FALLBACK_SKILLS_BY_SUBJECT: Record<EducationSubjectSlug, AllowedSkillChip[]> = {
  math: [
    { slug: 'make_10_sums', label: 'Make-10 Sums', oerStandardCode: '1.OA.C.6' },
    { slug: 'coins', label: 'Coins', oerStandardCode: '1.MD.B' },
    { slug: 'clocks', label: 'Clocks', oerStandardCode: '1.MD.B.3' },
  ],
  reading_ela: [
    { slug: 'digraphs', label: 'Digraphs (sh, ch, th)', oerStandardCode: 'RF.1.3.A' },
    { slug: 'vowel_teams', label: 'Vowel Teams', oerStandardCode: 'RF.1.3.C' },
  ],
  writing: [
    { slug: 'sentence_builders', label: 'Sentence Builders', oerStandardCode: 'L.1.1' },
    { slug: 'story_details', label: 'Story Details', oerStandardCode: 'W.1.3' },
  ],
  logic_coding: [
    { slug: 'pattern_sequences', label: 'Pattern Sequences', oerStandardCode: 'CSTA.1A-AP-10' },
    { slug: 'debug_steps', label: 'Debug the Steps', oerStandardCode: 'CSTA.1A-AP-14' },
  ],
  science: [
    { slug: 'light_and_sound', label: 'Light & Sound', oerStandardCode: '1-PS4-1' },
    { slug: 'habitats', label: 'Habitats & Weather', oerStandardCode: '1-LS1-1' },
  ],
  history_geo: [
    { slug: 'map_compass_directions', label: 'Map & Compass', oerStandardCode: 'D2.Geo.2' },
    { slug: 'timelines', label: 'Timelines & Landmarks', oerStandardCode: 'D2.His.1' },
  ],
};

type PracticeFormatOption = '5pdf' | '10pdf' | 'drill';

function isItemPending(item: EducationAssignedItem): boolean {
  return item.status === 'todo' || item.status === 'in_progress';
}

function renderSubjectIcon(slug: EducationSubjectSlug): React.ReactNode {
  switch (slug) {
    case 'math':
      return <Calculator size={20} strokeWidth={2} />;
    case 'reading_ela':
      return <BookOpen size={20} strokeWidth={2} />;
    case 'writing':
      return <PenLine size={20} strokeWidth={2} />;
    case 'logic_coding':
      return <Cpu size={20} strokeWidth={2} />;
    case 'science':
      return <Microscope size={20} strokeWidth={2} />;
    case 'history_geo':
      return <Compass size={20} strokeWidth={2} />;
  }
}

const WorksheetThumbArt: React.FC = () => (
  <svg width="44" height="52" viewBox="0 0 44 52" fill="none" aria-hidden="true">
    <rect x="2" y="2" width="40" height="48" rx="4" fill="#FAF7F0" stroke="#CBD5E1" strokeWidth="1.5" />
    <rect x="7" y="8" width="22" height="4" rx="2" fill="#334155" />
    <rect x="7" y="16" width="14" height="5" rx="1.5" fill="#E0F2FE" stroke="#38BDF8" strokeWidth="1" />
    <rect x="24" y="16" width="12" height="5" rx="1.5" fill="#FEF3C7" stroke="#F59E0B" strokeWidth="1" />
    <rect x="7" y="26" width="30" height="3" rx="1.5" fill="#94A3B8" />
    <rect x="7" y="33" width="18" height="5" rx="1.5" fill="#DCFCE7" stroke="#10B981" strokeWidth="1" />
    <rect x="7" y="42" width="26" height="3" rx="1.5" fill="#CBD5E1" />
  </svg>
);

const InteractiveAppThumbArt: React.FC = () => (
  <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <circle cx="13" cy="13" r="5" fill="#38BDF8" />
    <rect x="21" y="8" width="9" height="9" rx="2" fill="#10B981" />
    <path d="M38 8L43 17H33L38 8Z" fill="#F59E0B" />
    <rect x="8" y="21" width="9" height="9" rx="2" fill="#F43F5E" />
    <path d="M25.5 21L30 25.5L25.5 30L21 25.5L25.5 21Z" fill="#A855F7" />
    <circle cx="38" cy="25.5" r="4.5" fill="#06B6D4" />
    <path d="M13 33L18 42H8L13 33Z" fill="#22C55E" />
    <rect x="21" y="34" width="9" height="8" rx="2" fill="#F97316" />
    <circle cx="38" cy="38" r="4.5" fill="#6366F1" />
  </svg>
);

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
        {/* Top Horizontal Grade Selector Bar — ONLY Parent-Enabled Grades */}
        <div className="edu-grade-bar" role="tablist" aria-label="Enabled Grades">
          {enabledGrades.map((grade, idx) => {
            const isActive = grade.gradeBand === selectedGrade;
            const liveDue = Math.max(pendingByGrade.get(grade.gradeBand) ?? 0, grade.pendingCount ?? 0);
            const label = EDUCATION_GRADE_LABELS[grade.gradeBand] ?? `Grade ${grade.gradeBand}`;
            return (
              <button
                key={grade.gradeBand}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`edu-grade-pill-${grade.gradeBand}`}
                className={`edu-grade-pill ${isActive ? 'is-active' : ''}`}
                title={`Switch to ${label} (⌘${idx + 1})`}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  setSelectedGrade(grade.gradeBand);
                }}
              >
                {grade.isPrimary && <Star size={14} fill="currentColor" className="edu-grade-star" />}
                <span>{label}</span>
                {liveDue > 0 ? (
                  <span className="edu-grade-due">({liveDue} Due)</span>
                ) : grade.labelTag && grade.labelTag !== 'Core' ? (
                  <span className="edu-grade-tag">· {grade.labelTag}</span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Main Split: Left Tactile Subject Rail + Right Two-Deck Content */}
        <div className="edu-body">
          {/* Left Tactile Subject Rail */}
          <nav className="edu-subject-rail" aria-label="Subjects">
            {enabledSubjects.map((slug) => {
              const meta = EDUCATION_SUBJECT_META[slug];
              const isActive = slug === selectedSubject;
              const dueCount = pendingBySubject.get(slug) ?? 0;
              return (
                <button
                  key={slug}
                  type="button"
                  data-testid={`edu-subject-card-${slug}`}
                  aria-current={isActive ? 'page' : undefined}
                  className={`edu-subject-card ${isActive ? 'is-active' : ''}`}
                  onMouseEnter={() => uiSfx.hoverPop()}
                  onClick={() => {
                    uiSfx.clickThunk();
                    setSelectedSubject(slug);
                  }}
                >
                  {dueCount > 0 && <span className="edu-subject-due-dot" aria-hidden="true" />}
                  <span className={`edu-subject-icon subj-${slug}`} aria-hidden="true">
                    {renderSubjectIcon(slug)}
                  </span>
                  <span className="edu-subject-label-row">
                    <span>{meta.kidLabel}</span>
                    {dueCount > 0 && <span className="edu-subject-due-text">· {dueCount} Due</span>}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Right Main Content Area */}
          <main className="edu-main">
            {/* UPPER DECK: ASSIGNED TO ME (Official Schoolwork) + Practice Shelf */}
            <section className="edu-deck" aria-label="Assigned Schoolwork">
              <div className="edu-deck-header">
                <div className="edu-deck-title-group">
                  <ClipboardList size={16} color="var(--edu-accent)" />
                  <h2 className="edu-deck-title">Assigned To Me</h2>
                  <span className="edu-deck-subtitle">(Official Schoolwork)</span>
                </div>
                {loading && (
                  <span className="edu-offline-pill">
                    <Loader2 size={12} className="edu-spinner" />
                    Syncing…
                  </span>
                )}
              </div>

              <div className="edu-assigned-grid" data-testid="edu-assigned-list">
                {assignedForSelection.length === 0 ? (
                  <div className="edu-empty-assigned">
                    <CheckCircle2 size={20} color="var(--edu-ok)" style={{ flexShrink: 0 }} />
                    <div>
                      <strong>All caught up in {subjectMeta.kidLabel}!</strong>
                      <div style={{ fontSize: 12.5, opacity: 0.8 }}>
                        {practiceAllowed
                          ? `Try a sheet from the Practice Shelf or build your own practice with ${aiDisplayName} below.`
                          : 'Great job finishing your official schoolwork.'}
                      </div>
                    </div>
                  </div>
                ) : (
                  assignedForSelection.map((item) => {
                    const isWorksheet = item.kind === 'worksheet';
                    const isDone = item.status === 'done' || item.status === 'approved' || item.status === 'submitted';
                    const isInProgress = item.status === 'in_progress';
                    const coins = item.rewardCoins || 15;
                    const subtitle =
                      item.subtitle ||
                      (isWorksheet
                        ? item.itemCount
                          ? `Fillable PDF · ${item.itemCount} Problems`
                          : 'Fillable PDF Worksheet'
                        : 'Interactive App · 1 Activity');

                    return (
                      <article
                        key={item.id}
                        className="edu-assign-card"
                        data-testid={`edu-assigned-card-${item.id}`}
                      >
                        <div className="edu-assign-top">
                          <div className="edu-assign-copy">
                            <div className="edu-assign-title">{item.title}</div>
                            <div className="edu-assign-meta">{subtitle}</div>
                            {isDone && (
                              <span className="edu-assign-status">
                                <CheckCircle2 size={11} />
                                {item.status === 'submitted' ? 'Turned In' : 'Done'}
                              </span>
                            )}
                            {isInProgress && (
                              <span className="edu-assign-status is-progress">In Progress</span>
                            )}
                          </div>
                          <div className={`edu-assign-thumb ${isWorksheet ? '' : 'is-app'}`}>
                            {item.previewPageUrl && !failedThumbs[item.id] ? (
                              <img
                                src={resolveLoopbackUrl(item.previewPageUrl)}
                                alt=""
                                loading="lazy"
                                onError={() =>
                                  setFailedThumbs((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: true }))
                                }
                              />
                            ) : isWorksheet ? (
                              <WorksheetThumbArt />
                            ) : (
                              <InteractiveAppThumbArt />
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          className="edu-assign-cta"
                          data-testid={`edu-assigned-cta-${item.id}`}
                          onMouseEnter={() => uiSfx.hoverPop()}
                          onClick={() => {
                            uiSfx.clickThunk();
                            if (isWorksheet) {
                              onOpenWorksheetById(item.worksheetId || item.id, item.title);
                            } else {
                              onLaunchApp(item.launchTarget || item.id, item.title, item.enrollmentId);
                            }
                          }}
                        >
                          {isWorksheet ? <FileText size={14} /> : <Play size={14} fill="currentColor" />}
                          <span>{isWorksheet ? 'Open in Preview' : 'Launch'}</span>
                          {!isDone && coins > 0 && (
                            <>
                              <span>·</span>
                              <span className="edu-coin-text">+{coins} Coins</span>
                            </>
                          )}
                          {isDone && <span>· Review ✓</span>}
                        </button>
                      </article>
                    );
                  })
                )}
              </div>

              {/* Subject Practice Shelf (pinned by parent or seeded OER starter sheets) */}
              {shelfForSelection.length > 0 && (
                <div className="edu-shelf-block">
                  <div className="edu-shelf-heading">
                    <Sparkles size={13} color="var(--edu-accent)" />
                    <span>Subject Practice Shelf</span>
                  </div>
                  <div className="edu-shelf-grid" data-testid="edu-shelf-list">
                    {shelfForSelection.map((ws) => (
                      <div key={ws.id} className="edu-shelf-card" data-testid={`edu-shelf-card-${ws.id}`}>
                        <div className="edu-shelf-info">
                          <span className="edu-shelf-title">{ws.title}</span>
                          <span className="edu-shelf-sub">
                            {ws.oerAttribution || ws.skillTag || 'Practice Worksheet'}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="edu-shelf-btn"
                          data-testid={`edu-shelf-open-${ws.id}`}
                          onMouseEnter={() => uiSfx.hoverPop()}
                          onClick={() => {
                            uiSfx.clickThunk();
                            onOpenWorksheet(ws);
                          }}
                        >
                          <FileText size={13} />
                          <span>Open in Preview</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* LOWER DECK: PRACTICE WITH COMPASS (Build Your Own Practice) */}
            <section
              ref={practiceSectionRef}
              className="edu-deck"
              data-testid="edu-practice-builder"
              aria-label={`Practice with ${aiDisplayName}`}
            >
              <div className="edu-deck-header">
                <div className="edu-deck-title-group">
                  <XploreLogo variant="compass" visualTheme={visualTheme} size={18} alt="" />
                  <h2 className="edu-deck-title">Practice With {aiDisplayName}</h2>
                  <span className="edu-deck-subtitle">(Build Your Own Practice)</span>
                </div>
                {!snapshot.aiLive && (
                  <span className="edu-offline-pill" data-testid="edu-offline-practice-pill">
                    <Wrench size={12} />
                    Local Practice Maker (Offline)
                  </span>
                )}
              </div>

              {!practiceAllowed ? (
                <p className="edu-practice-disabled-note" data-testid="edu-practice-disabled-note">
                  Self-practice for this subject is currently turned off by your parent.
                </p>
              ) : (
                <>
                  {/* 1. PICK A SKILL */}
                  <div className="edu-step">
                    <div className="edu-step-label">1. Pick a Skill</div>
                    <div className="edu-chip-row" role="radiogroup" aria-label="Pick a Skill">
                      {skillChips.map((chip) => {
                        const active = selectedSkillSlug === chip.slug;
                        return (
                          <button
                            key={chip.slug}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            data-testid={`edu-skill-chip-${chip.slug}`}
                            className={`edu-chip ${active ? 'is-active' : ''}`}
                            onMouseEnter={() => uiSfx.hoverPop()}
                            onClick={() => {
                              uiSfx.clickThunk();
                              setSelectedSkillSlug(chip.slug);
                            }}
                          >
                            <span>{chip.label}</span>
                            {active && <Star size={13} fill="currentColor" className="edu-grade-star" />}
                          </button>
                        );
                      })}

                      {missedForSelection.length > 0 && (
                        <button
                          type="button"
                          role="radio"
                          aria-checked={selectedSkillSlug === 'tricky_misses'}
                          data-testid="edu-skill-chip-tricky_misses"
                          className={`edu-chip is-tricky ${selectedSkillSlug === 'tricky_misses' ? 'is-active' : ''}`}
                          onMouseEnter={() => uiSfx.hoverPop()}
                          onClick={() => {
                            uiSfx.clickThunk();
                            setSelectedSkillSlug('tricky_misses');
                          }}
                        >
                          <Zap size={13} fill="currentColor" />
                          <span>Tricky Ones I Missed</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 2. ADD A FUN TWIST */}
                  <div className="edu-step">
                    <div className="edu-step-label">2. Add a Fun Twist</div>
                    <div className="edu-twist-controls">
                      {QUICK_TWIST_THEMES.map((preset) => {
                        const isSelected = funTwist.trim().toLowerCase() === preset.prompt.toLowerCase();
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-testid={`edu-twist-preset-${preset.id}`}
                            className={`edu-chip ${isSelected ? 'is-active' : ''}`}
                            onMouseEnter={() => uiSfx.hoverPop()}
                            onClick={() => {
                              uiSfx.clickThunk();
                              setFunTwist((curr) =>
                                curr.trim().toLowerCase() === preset.prompt.toLowerCase() ? '' : preset.prompt
                              );
                            }}
                          >
                            <span>{preset.label}</span>
                            {preset.emoji && <span aria-hidden="true">{preset.emoji}</span>}
                          </button>
                        );
                      })}

                      <div className="edu-twist-input-wrap">
                        <input
                          ref={twistInputRef}
                          type="text"
                          data-testid="edu-twist-input"
                          className="edu-twist-input"
                          maxLength={120}
                          value={funTwist}
                          placeholder="Or type a twist (e.g. Space dinos sharing snacks)..."
                          aria-label="Fun twist theme"
                          onChange={(e) => setFunTwist(e.target.value)}
                        />
                        {funTwist && (
                          <button
                            type="button"
                            className="edu-twist-clear"
                            aria-label="Clear twist"
                            onClick={() => {
                              uiSfx.clickThunk();
                              setFunTwist('');
                            }}
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        data-testid="edu-speak-twist-btn"
                        className={`edu-speak-btn ${isListening ? 'is-listening' : ''}`}
                        title="Hold Right Cmd or hold this button to speak a fun twist"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          if (localTalking) {
                            void handleStopTwistVoice();
                          } else {
                            void handleStartTwistVoice();
                          }
                        }}
                        onPointerUp={() => {
                          if (localTalking && Date.now() - talkStartedAtRef.current > 260) {
                            void handleStopTwistVoice();
                          }
                        }}
                        onPointerCancel={() => {
                          if (localTalking) void handleStopTwistVoice();
                        }}
                      >
                        <Mic size={14} />
                        <span>
                          {isListening
                            ? 'Listening… Speak Twist'
                            : funTwist.trim()
                              ? `Right Cmd: ${funTwist.trim().slice(0, 26)}${funTwist.trim().length > 26 ? '…' : ''}`
                              : 'Hold Right Cmd: Speak Twist'}
                        </span>
                        {isListening && (
                          <span className="edu-wave-bars" aria-hidden="true">
                            <span className="edu-wave-bar" />
                            <span className="edu-wave-bar" />
                            <span className="edu-wave-bar" />
                            <span className="edu-wave-bar" />
                          </span>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* 3. FORMAT */}
                  <div className="edu-step">
                    <div className="edu-step-label">3. Format</div>
                    <div className="edu-chip-row" role="radiogroup" aria-label="Practice Format">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={formatChoice === '5pdf'}
                        data-testid="edu-format-5pdf"
                        className={`edu-chip ${formatChoice === '5pdf' ? 'is-active' : ''}`}
                        onMouseEnter={() => uiSfx.hoverPop()}
                        onClick={() => {
                          uiSfx.clickThunk();
                          setFormatChoice('5pdf');
                        }}
                      >
                        <FileText size={14} />
                        <span>5-Q Worksheet PDF</span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={formatChoice === '10pdf'}
                        data-testid="edu-format-10pdf"
                        className={`edu-chip ${formatChoice === '10pdf' ? 'is-active' : ''}`}
                        onMouseEnter={() => uiSfx.hoverPop()}
                        onClick={() => {
                          uiSfx.clickThunk();
                          setFormatChoice('10pdf');
                        }}
                      >
                        <FileText size={14} />
                        <span>10-Q PDF</span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={formatChoice === 'drill'}
                        data-testid="edu-format-drill"
                        className={`edu-chip ${formatChoice === 'drill' ? 'is-active' : ''}`}
                        onMouseEnter={() => uiSfx.hoverPop()}
                        onClick={() => {
                          uiSfx.clickThunk();
                          setFormatChoice('drill');
                        }}
                      >
                        <Gamepad2 size={14} />
                        <span>Interactive Drill</span>
                      </button>
                    </div>
                  </div>

                  {/* PRIMARY PRACTICE CTA */}
                  <div className="edu-practice-footer">
                    {selectedCuration && selectedCuration.quickRules.length > 0 && (
                      <span className="edu-practice-rules-note">
                        <Sparkles size={13} color="var(--edu-accent)" />
                        <span>
                          {selectedCuration.rigorTier === 'honors' ? 'Honors Focus' : 'Core Focus'} ·{' '}
                          {selectedCuration.quickRules.length} parent guide{' '}
                          {selectedCuration.quickRules.length === 1 ? 'rule' : 'rules'} active
                        </span>
                      </span>
                    )}

                    <button
                      type="button"
                      data-testid="edu-generate-practice-btn"
                      className="edu-generate-btn"
                      disabled={generating}
                      onMouseEnter={() => uiSfx.hoverPop()}
                      onClick={() => void handleGeneratePractice()}
                    >
                      {generating ? (
                        <Loader2 size={16} className="edu-spinner" />
                      ) : !snapshot.aiLive ? (
                        <Wrench size={16} />
                      ) : (
                        <Compass size={16} />
                      )}
                      <span>{ctaLabel}</span>
                    </button>
                  </div>
                </>
              )}
            </section>
          </main>
        </div>
      </div>
    );
  }
);

EducationCenter.displayName = 'EducationCenter';
