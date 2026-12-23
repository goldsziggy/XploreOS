import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  normalizeEducationSubjectSlug,
  type AdminEducationCenterState,
  type WorksheetAdminDetail,
  type WorksheetDeliveryTarget,
  type WorksheetLabCreationDoor,
  type WorksheetLabStep,
  type WorksheetLengthChoice,
  type WorksheetRefineQuickChip,
  type WorksheetSmartSpark,
  type WorksheetVisualScaffoldChoice,
} from '@xploreos/shared';
import {
  ArrowRight,
  Bookmark,
  CalendarClock,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Compass,
  Copy,
  Eye,
  FileText,
  Mic,
  Printer,
  Send,
  SlidersHorizontal,
  Sparkles,
  Star,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { printWorksheetToCups, type DashboardChild } from '../api';
import { readFileAsBase64 } from '../utils/curriculum-api';
import {
  cloneAdminWorksheet,
  deliverAdminWorksheet,
  fetchAdminWorksheets,
  fetchWorksheetSparks,
  generateAdminWorksheet,
  inferWorksheetMimeType,
  ingestAdminWorksheet,
  refineAdminWorksheet,
  withDashboardToken,
  worksheetPageImageUrl,
  worksheetPrintPdfUrl,
} from '../utils/worksheets-api';
import type { ToastSender } from './PiggyBankCard';
import type { ScopedWorksheetTarget } from './SubjectCompassRulesEditor';
import { WorksheetFieldConfirm } from './WorksheetFieldConfirm';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type SpeechCtor = new () => SpeechRecognitionInstance;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as SpeechCtor) : null;
}

const LENGTH_CHOICES: readonly WorksheetLengthChoice[] = [5, 10, 15];

const VISUAL_MODEL_CHIPS: ReadonlyArray<{ id: WorksheetVisualScaffoldChoice; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'ten_frame', label: '10-Frame' },
  { id: 'number_line', label: 'Number Line' },
  { id: 'state_map', label: 'Map' },
  { id: 'base_ten', label: 'Base-10' },
  { id: 'word_bank', label: 'Word Bank' },
];

function formatRelativeDate(iso?: string): string {
  if (!iso) return 'Today';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return 'Today';
  const diffDays = Math.floor((Date.now() - parsed) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  return new Date(parsed).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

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
  const [step, setStep] = useState<WorksheetLabStep>(1);
  const [door, setDoor] = useState<WorksheetLabCreationDoor>('generate');
  const [isFastTrack, setIsFastTrack] = useState(false);

  // Step 1: Generate with Compass
  const [sparks, setSparks] = useState<WorksheetSmartSpark[]>([]);
  const [selectedSparkId, setSelectedSparkId] = useState<string | undefined>(undefined);
  const [prompt, setPrompt] = useState('');
  const [length, setLength] = useState<WorksheetLengthChoice>(10);
  const [visualModel, setVisualModel] = useState<WorksheetVisualScaffoldChoice>('auto');
  const [compiling, setCompiling] = useState(false);

  // Step 1: Snap / Upload Paper
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Step 2: Preview & Tweak
  const [activeDetail, setActiveDetail] = useState<WorksheetAdminDetail | null>(null);
  const [activePage, setActivePage] = useState(0);
  const [previewNonce, setPreviewNonce] = useState(1);
  const [imgError, setImgError] = useState(false);
  const [showBoxAdjuster, setShowBoxAdjuster] = useState(false);
  const [tweakPrompt, setTweakPrompt] = useState('');
  const [refining, setRefining] = useState(false);
  const tweakInputRef = useRef<HTMLInputElement | null>(null);

  // Step 3: Deliver & Saved Shelf
  const [delivering, setDelivering] = useState<string | null>(null);
  const [printingCups, setPrintingCups] = useState<'sheet' | 'key' | null>(null);
  const [savedList, setSavedList] = useState<WorksheetAdminDetail[]>([]);
  const [cloneTargets, setCloneTargets] = useState<Record<string, string>>({});
  const [cloningId, setCloningId] = useState<string | null>(null);

  // Voice Dictation
  const speechSupported = useMemo(() => getSpeechCtor() !== null, []);
  const [listeningFor, setListeningFor] = useState<'prompt' | 'tweak' | null>(null);
  const recRef = useRef<SpeechRecognitionInstance | null>(null);

  const siblings = useMemo(
    () => childrenList.filter((c) => c.id !== profileId),
    [childrenList, profileId]
  );

  const loadSparksAndShelf = useCallback(async () => {
    if (!profileId) return;
    const [sparksRes, listRes] = await Promise.all([
      fetchWorksheetSparks(profileId).catch(() => []),
      fetchAdminWorksheets(profileId).catch(() => ({ worksheets: [], attempts: [] })),
    ]);
    setSparks(sparksRes);
    setSavedList(listRes.worksheets);
  }, [profileId]);

  useEffect(() => {
    void loadSparksAndShelf();
  }, [loadSparksAndShelf]);

  // Handle Fast-Track Draft arriving from CommandPill (Mock 29 Right)
  useEffect(() => {
    if (!fastTrackDraft) return;
    setActiveDetail(fastTrackDraft);
    setActivePage(0);
    setPreviewNonce((n) => n + 1);
    setImgError(false);
    setShowBoxAdjuster(false);
    setIsFastTrack(true);
    setStep(2);
    setSavedList((prev) => [
      fastTrackDraft,
      ...prev.filter((item) => item.worksheet.id !== fastTrackDraft.worksheet.id),
    ]);
    onConsumeFastTrackDraft?.();
  }, [fastTrackDraft, onConsumeFastTrackDraft]);

  // Handle Prefill Prompt arriving from Plan & Records -> Typing Weak Keys
  useEffect(() => {
    if (!prefillPrompt) return;
    setStep(1);
    setDoor('generate');
    setPrompt(prefillPrompt);
    setVisualModel('word_bank');
    setLength(10);
    setSelectedSparkId(undefined);
    onConsumePrefillPrompt?.();
  }, [prefillPrompt, onConsumePrefillPrompt]);

  const toggleVoice = (target: 'prompt' | 'tweak') => {
    if (listeningFor) {
      recRef.current?.stop();
      setListeningFor(null);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      onToast('info', 'Voice dictation is not supported in this browser.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (!transcript) return;
        if (target === 'prompt') {
          setPrompt((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
        } else {
          setTweakPrompt(transcript);
        }
      };
      rec.onerror = () => setListeningFor(null);
      rec.onend = () => setListeningFor(null);
      recRef.current = rec;
      setListeningFor(target);
      rec.start();
    } catch {
      setListeningFor(null);
    }
  };

  const handleSelectSpark = (spark: WorksheetSmartSpark) => {
    setSelectedSparkId(spark.id);
    setPrompt(spark.promptText);
    setLength(spark.defaultLength);
    setVisualModel(spark.recommendedVisualModel);
  };

  const handleCompilePreview = async (ev?: React.FormEvent) => {
    ev?.preventDefault();
    const cleaned = prompt.trim();
    if (!cleaned) {
      onToast('info', 'Describe the worksheet you want Compass to build, or tap a Smart Spark.');
      return;
    }
    setCompiling(true);
    try {
      const created = await generateAdminWorksheet({
        childId: profileId,
        prompt: cleaned,
        sparkId: selectedSparkId,
        length,
        visualModel,
        ...(scopedTarget ? { subjectHint: scopedTarget.subject } : {}),
        rewardCoins: 15,
      });
      setActiveDetail(created);
      setActivePage(0);
      setPreviewNonce((n) => n + 1);
      setImgError(false);
      setShowBoxAdjuster(false);
      setIsFastTrack(false);
      setStep(2);
      setSavedList((prev) => [
        created,
        ...prev.filter((item) => item.worksheet.id !== created.worksheet.id),
      ]);
      onToast(
        'success',
        `Compiled "${created.worksheet.title}" (${created.worksheet.fields.length} fillable boxes).`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not compile worksheet preview');
    } finally {
      setCompiling(false);
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!profileId) {
      onToast('error', 'Select an explorer profile first.');
      return;
    }
    const picked = Array.from(fileList);
    const first = picked[0];

    setUploading(true);
    setUploadProgress(20);
    const timer = window.setInterval(() => {
      setUploadProgress((p) => (p >= 88 ? p : p + 10));
    }, 240);

    try {
      const encoded = await Promise.all(
        picked.map(async (file) => ({
          filename: file.name,
          mimeType: inferWorksheetMimeType(file),
          dataBase64: await readFileAsBase64(file),
        }))
      );
      setUploadProgress(65);
      const created = await ingestAdminWorksheet({
        profileId,
        filename: first.name,
        mimeType: encoded[0].mimeType,
        files: encoded,
        rewardCoins: 15,
      });
      setUploadProgress(100);
      setActiveDetail(created);
      setActivePage(0);
      setPreviewNonce((n) => n + 1);
      setImgError(false);
      setShowBoxAdjuster(false);
      setIsFastTrack(false);
      setStep(2);
      setSavedList((prev) => [
        created,
        ...prev.filter((item) => item.worksheet.id !== created.worksheet.id),
      ]);
      onToast(
        'success',
        `Detected ${created.worksheet.fields.length} fillable boxes in "${created.worksheet.title}".`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Worksheet upload failed');
    } finally {
      window.clearInterval(timer);
      window.setTimeout(() => {
        setUploading(false);
        setUploadProgress(0);
      }, 200);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  const handleRefine = async (opts: {
    tweakPrompt?: string;
    quickChip?: WorksheetRefineQuickChip;
  }) => {
    if (!activeDetail) return;
    setRefining(true);
    try {
      const updated = await refineAdminWorksheet(activeDetail.worksheet.id, opts);
      setActiveDetail(updated);
      setPreviewNonce((n) => n + 1);
      setImgError(false);
      setTweakPrompt('');
      setSavedList((prev) => [
        updated,
        ...prev.filter((item) => item.worksheet.id !== updated.worksheet.id),
      ]);
      onToast('success', `Updated "${updated.worksheet.title}" preview.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not refine worksheet');
    } finally {
      setRefining(false);
    }
  };

  const handleDeliver = async (
    targetDetail: WorksheetAdminDetail,
    delivery: WorksheetDeliveryTarget
  ) => {
    const ws = targetDetail.worksheet;
    const key = `${ws.id}:${delivery}`;
    setDelivering(key);
    try {
      const res = await deliverAdminWorksheet(ws.id, {
        childId: profileId,
        delivery,
        rewardCoins: ws.rewardCoins ?? 15,
      });
      if (activeDetail?.worksheet.id === ws.id) {
        setActiveDetail(res.detail);
      }
      setSavedList((prev) => [
        res.detail,
        ...prev.filter((item) => item.worksheet.id !== res.detail.worksheet.id),
      ]);

      if (delivery === 'print_only') {
        window.open(worksheetPrintPdfUrl(ws.id, true), '_blank', 'noopener,noreferrer');
        onToast('success', `Opened printable PDF + Key for "${ws.title}".`);
      } else if (delivery === 'assign_today') {
        onToast(
          'success',
          `Assigned "${ws.title}" to Today (+${ws.rewardCoins ?? 15} Coins)!`
        );
        void onRefresh();
        onDeliveredToToday?.();
      } else if (delivery === 'pin_practice_shelf') {
        onToast(
          'success',
          `Pinned "${ws.title}" to ${childName}'s Practice Shelf!`
        );
        void onRefresh();
      } else if (delivery === 'queue_tomorrow') {
        onToast('success', `Queued "${ws.title}" for tomorrow!`);
        void onRefresh();
      } else {
        onToast('success', `Saved "${ws.title}" to library.`);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delivery failed');
    } finally {
      setDelivering(null);
    }
  };

  const handleSendToCupsPrinter = async (
    targetDetail: WorksheetAdminDetail,
    includeKey: boolean
  ) => {
    const ws = targetDetail.worksheet;
    setPrintingCups(includeKey ? 'key' : 'sheet');
    try {
      const res = await printWorksheetToCups(ws.id, { includeKey });
      onToast(
        'success',
        `Sent "${ws.title}"${includeKey ? ' + Key' : ''} to ${res.printer}${
          res.jobId ? ` (Job ${res.jobId})` : ''
        }.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not send to printer');
    } finally {
      setPrintingCups(null);
    }
  };

  const handleCloneForSibling = async (ws: WorksheetAdminDetail['worksheet']) => {
    const targetId = cloneTargets[ws.id] || siblings[0]?.id;
    if (!targetId) return;
    const targetChild = siblings.find((s) => s.id === targetId);
    setCloningId(ws.id);
    try {
      await cloneAdminWorksheet(ws.id, {
        targetChildId: targetId,
        title: ws.title,
      });
      onToast(
        'success',
        `Cloned "${ws.title}" for ${targetChild?.displayName ?? 'sibling'}!`
      );
      void onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not clone worksheet');
    } finally {
      setCloningId(null);
    }
  };

  // =========================================================================
  // STEP 2 OF 3: PREVIEW & TWEAK (Mock 29 Right & Mock 30 Center)
  // =========================================================================
  if (step === 2 && activeDetail) {
    const ws = activeDetail.worksheet;
    const rewardCoins = ws.rewardCoins ?? 15;
    const pageImgSrc = (() => {
      const custom = ws.previewPageUrls?.[activePage];
      if (custom && custom.trim()) {
        const sep = custom.includes('?') ? '&' : '?';
        return withDashboardToken(`${custom}${sep}v=${previewNonce}`);
      }
      return worksheetPageImageUrl(ws.id, activePage, previewNonce);
    })();
    const pageFields = ws.fields.filter((f) => f.page === activePage);

    if (showBoxAdjuster) {
      return (
        <section className="ts09-lab-root" data-testid="wl-step-2-adjust">
          <WorksheetFieldConfirm
            detail={activeDetail}
            backLabel="Back to Preview"
            connected={connected}
            onBack={() => setShowBoxAdjuster(false)}
            onUpdated={(updated) => {
              setActiveDetail(updated);
              setPreviewNonce((n) => n + 1);
              setSavedList((prev) =>
                prev.map((item) => (item.worksheet.id === updated.worksheet.id ? updated : item))
              );
            }}
            onAssigned={(updated) => {
              setActiveDetail(updated);
              void onRefresh();
              setShowBoxAdjuster(false);
            }}
            onToast={onToast}
          />
        </section>
      );
    }

    return (
      <section
        className="ts09-lab-root ts09-lab-step2"
        data-testid="wl-step-2"
        aria-label="Worksheet Lab Step 2: Preview and Tweak"
      >
        <div className="ts09-step-header">
          <button
            type="button"
            className="ts09-back-circle-btn"
            data-testid="wl-step2-back-btn"
            aria-label="Back to Step 1"
            onClick={() => setStep(1)}
          >
            <ChevronLeft size={18} />
          </button>
          <div className="ts09-step-header-center">
            <h2 className="ts09-step-title">Worksheet Lab</h2>
            <p className="ts09-step-subtitle">Step 2 of 3: Preview &amp; Tweak</p>
          </div>
          <span className="ts09-child-mini-pill">
            <span className="ts09-live-dot" aria-hidden="true" />
            {childName}
          </span>
        </div>

        {/* Centered Emerald Compass Rules + Fillable Boxes Badges (Mock 35 Right) */}
        {(() => {
          const subjectSlug = normalizeEducationSubjectSlug(ws.subject);
          const gradeLabel = EDUCATION_GRADE_LABELS[ws.gradeBand] ?? `Grade ${ws.gradeBand}`;
          const subjLabel = EDUCATION_SUBJECT_META[subjectSlug]?.label ?? ws.subject;
          const matchingCuration = educationState?.curationsByGrade?.[ws.gradeBand]?.find(
            (c) => c.subject === subjectSlug
          );
          const rulesCount =
            ws.appliedCompassRulesSummary?.length ??
            activeDetail.blueprint?.appliedCompassRulesSummary?.length ??
            matchingCuration?.quickRules.length ??
            scopedTarget?.quickRules.length ??
            0;

          return (
            <div className="ts09-preview-badge-wrap edu-preview-badges-stack">
              <span
                className="edu-compass-rules-applied-badge"
                data-testid="wl-compass-rules-badge"
              >
                <Sparkles size={13} />
                <span>
                  {gradeLabel} · {subjLabel} · {rulesCount} Compass{' '}
                  {rulesCount === 1 ? 'Rule' : 'Rules'} Applied
                </span>
              </span>
              <span className="ts09-preview-emerald-badge" data-testid="wl-preview-badge">
                <Check size={14} strokeWidth={2.6} />
                <span>
                  {ws.fields.length} Fillable {ws.fields.length === 1 ? 'Box' : 'Boxes'} · Key
                  Stored
                </span>
              </span>
            </div>
          );
        })()}

        <div className="ts09-step2-grid">
          {/* Daylight Ivory Preview Frame */}
          <div className="ts09-ivory-stage-card" data-testid="wl-ivory-preview">
            <div className={`ts09-ivory-stage ${refining ? 'is-busy' : ''}`}>
              {!imgError ? (
                <img
                  key={`${ws.id}-${activePage}-${previewNonce}`}
                  src={pageImgSrc}
                  alt={`${ws.title} preview page ${activePage + 1}`}
                  className="ts09-ivory-img"
                  onError={() => setImgError(true)}
                />
              ) : (
                <div className="ts09-ivory-fallback">
                  <div className="ts09-ivory-fallback-title">{ws.title}</div>
                  <div className="ts09-ivory-fallback-sub">
                    {ws.subject} · Grade {ws.gradeBand} · {ws.fields.length} items
                  </div>
                  <div className="ts09-ivory-fallback-items">
                    {ws.fields.slice(0, 8).map((f) => (
                      <div key={f.id} className="ts09-ivory-fallback-row">
                        <span>
                          {f.index}. {f.promptSummary || `Question ${f.index}`}
                        </span>
                        <span className="ts09-ivory-cyan-box" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Subtle Glowing Cyan AcroForm Overlays */}
              {!imgError &&
                pageFields.map((field) => (
                  <span
                    key={field.id}
                    className="ts09-cyan-overlay-box"
                    style={{
                      left: `${field.rectPct.x * 100}%`,
                      top: `${field.rectPct.y * 100}%`,
                      width: `${field.rectPct.w * 100}%`,
                      height: `${field.rectPct.h * 100}%`,
                    }}
                    title={field.promptSummary || `Field #${field.index}`}
                  />
                ))}

              {refining && (
                <div className="ts09-refining-scrim" role="status" aria-live="polite">
                  <Sparkles size={18} />
                  <span>Recompiling preview…</span>
                </div>
              )}
            </div>

            {ws.pageCount > 1 && (
              <div className="ts09-page-nav">
                <button
                  type="button"
                  className="ts09-subtle-chip-btn"
                  disabled={activePage <= 0}
                  onClick={() => {
                    setActivePage((p) => Math.max(0, p - 1));
                    setImgError(false);
                  }}
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <span className="ts09-page-label">
                  Page {activePage + 1} of {ws.pageCount}
                </span>
                <button
                  type="button"
                  className="ts09-subtle-chip-btn"
                  disabled={activePage >= ws.pageCount - 1}
                  onClick={() => {
                    setActivePage((p) => Math.min(ws.pageCount - 1, p + 1));
                    setImgError(false);
                  }}
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            )}

            <div className="ts09-preview-tools-row">
              <button
                type="button"
                className="ts09-chip-btn"
                data-testid="wl-toggle-adjust-boxes-btn"
                onClick={() => setShowBoxAdjuster(true)}
              >
                <SlidersHorizontal size={14} />
                <span>Adjust / + Add Box</span>
              </button>

              {ws.sourceType !== 'grokbot_generated' && (
                <button
                  type="button"
                  className="ts09-chip-btn ts09-chip-compass"
                  data-testid="wl-remake-vector-btn"
                  disabled={!connected || refining}
                  onClick={() => void handleRefine({ quickChip: 'remake_vector' })}
                >
                  <Compass size={14} />
                  <span>Remake as Crisp Compass PDF</span>
                </button>
              )}
            </div>
          </div>

          {/* Right/Bottom Tweak & Action Column */}
          <div className="ts09-step2-controls">
            {/* Conversational Tweak Bar (Mock 30 Center) */}
            <form
              className="ts09-tweak-bar"
              data-testid="wl-tweak-form"
              onSubmit={(ev) => {
                ev.preventDefault();
                if (!tweakPrompt.trim()) return;
                void handleRefine({ tweakPrompt: tweakPrompt.trim() });
              }}
            >
              <input
                ref={tweakInputRef}
                type="text"
                className="ts09-tweak-input"
                data-testid="wl-tweak-input"
                placeholder="Swap #4 — no subtraction yet"
                value={tweakPrompt}
                disabled={!connected || refining}
                onChange={(ev) => setTweakPrompt(ev.target.value)}
              />
              {speechSupported && (
                <button
                  type="button"
                  className={`ts09-inline-mic-btn ${listeningFor === 'tweak' ? 'is-listening' : ''}`}
                  data-testid="wl-tweak-mic-btn"
                  aria-label="Dictate tweak"
                  onClick={() => toggleVoice('tweak')}
                >
                  <Mic size={16} />
                </button>
              )}
              <button
                type="submit"
                className="ts09-tweak-send-btn"
                data-testid="wl-tweak-submit-btn"
                aria-label="Apply tweak"
                disabled={!connected || refining || !tweakPrompt.trim()}
              >
                <Send size={15} />
              </button>
            </form>

            {/* Quick Tweak Chips (Mock 29 Right & Mock 30 Center) */}
            <div className="ts09-quick-chips-row">
              <button
                type="button"
                className="ts09-chip-btn"
                data-testid="wl-chip-easier"
                disabled={!connected || refining}
                onClick={() => void handleRefine({ quickChip: 'easier' })}
              >
                Easier
              </button>
              <button
                type="button"
                className="ts09-chip-btn"
                data-testid="wl-chip-harder"
                disabled={!connected || refining}
                onClick={() => void handleRefine({ quickChip: 'harder' })}
              >
                Harder
              </button>
              <button
                type="button"
                className="ts09-chip-btn"
                data-testid="wl-chip-visual"
                disabled={!connected || refining}
                onClick={() => void handleRefine({ quickChip: 'add_visual_svg' })}
              >
                + Visual SVG
              </button>
              {isFastTrack && (
                <button
                  type="button"
                  className="ts09-chip-btn"
                  data-testid="wl-chip-focus-tweak"
                  onClick={() => tweakInputRef.current?.focus()}
                >
                  Tweak…
                </button>
              )}
            </div>

            {/* Footer CTA: Assign to Today + Pin to Practice Shelf + Print PDF + Key (Mock 35 Right) */}
            <div className="ts09-step2-footer">
              <div className="edu-deliver-pair-row">
                <button
                  type="button"
                  className="ts09-tactile-btn ts09-btn-emerald ts09-cta-lg"
                  data-testid="deliver-assign-today-btn"
                  disabled={!connected || refining || delivering !== null}
                  onClick={() => void handleDeliver(activeDetail, 'assign_today')}
                >
                  <Coins size={17} />
                  <span>
                    {delivering === `${ws.id}:assign_today`
                      ? 'Assigning…'
                      : `Assign to Today · +${rewardCoins} Coins`}
                  </span>
                </button>

                <button
                  type="button"
                  className="ts09-tactile-btn ts09-btn-surface ts09-cta-lg"
                  data-testid="deliver-pin-shelf-btn"
                  disabled={!connected || refining || delivering !== null}
                  onClick={() => void handleDeliver(activeDetail, 'pin_practice_shelf')}
                >
                  <Star size={16} />
                  <span>
                    {delivering === `${ws.id}:pin_practice_shelf`
                      ? 'Pinning…'
                      : 'Pin to Practice Shelf'}
                  </span>
                </button>
              </div>

              <div className="edu-deliver-secondary-row">
                <button
                  type="button"
                  className="ts09-tactile-btn ts09-btn-surface"
                  data-testid="send-to-cups-printer-btn"
                  disabled={!connected || refining || printingCups !== null}
                  onClick={() => void handleSendToCupsPrinter(activeDetail, false)}
                >
                  <Printer size={16} />
                  <span>
                    {printingCups === 'sheet' ? 'Sending to Printer…' : 'Send to Printer'}
                  </span>
                </button>
                <button
                  type="button"
                  className="ts09-tactile-btn ts09-btn-outline"
                  data-testid="send-to-cups-printer-key-btn"
                  disabled={!connected || refining || printingCups !== null}
                  onClick={() => void handleSendToCupsPrinter(activeDetail, true)}
                >
                  <Printer size={16} />
                  <span>{printingCups === 'key' ? 'Sending + Key…' : 'Send + Key'}</span>
                </button>
              </div>

              <div className="edu-deliver-secondary-row">
                <button
                  type="button"
                  className="ts09-tactile-btn ts09-btn-outline"
                  data-testid="deliver-print-pdf-btn"
                  disabled={!connected || refining || delivering !== null}
                  onClick={() => void handleDeliver(activeDetail, 'print_only')}
                >
                  <Printer size={16} />
                  <span>Print PDF + Key</span>
                </button>
                <button
                  type="button"
                  className="ts09-tactile-btn ts09-btn-surface"
                  data-testid="wl-next-deliver-btn"
                  disabled={refining}
                  onClick={() => setStep(3)}
                >
                  <span>More Delivery &amp; Shelf</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // STEP 3 OF 3: DELIVER & SAVED SHELF (Mock 30 Right)
  // =========================================================================
  if (step === 3) {
    const ws = activeDetail?.worksheet ?? null;
    const rewardCoins = ws?.rewardCoins ?? 15;

    return (
      <section
        className="ts09-lab-root ts09-lab-step3"
        data-testid="wl-step-3"
        aria-label="Worksheet Lab Step 3: Deliver and Saved Shelf"
      >
        <div className="ts09-step-header">
          <button
            type="button"
            className="ts09-back-circle-btn"
            data-testid="wl-step3-back-btn"
            aria-label={activeDetail ? 'Back to Preview' : 'Back to Describe'}
            onClick={() => setStep(activeDetail ? 2 : 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <div className="ts09-step-header-center">
            <h2 className="ts09-step-title">Worksheet Lab</h2>
            <p className="ts09-step-subtitle">Step 3 of 3: Deliver &amp; Saved Shelf</p>
          </div>
          <span className="ts09-child-mini-pill">
            <span className="ts09-live-dot" aria-hidden="true" />
            {childName}
          </span>
        </div>

        {/* DELIVERY OPTIONS (4 Full-Width >= 52px Tactile Squircle Buttons) */}
        {activeDetail && ws && (
          <div className="ts09-delivery-section" data-testid="wl-delivery-options">
            <div className="ts09-kicker-row">
              <span className="ts09-kicker">DELIVERY OPTIONS · {ws.title.toUpperCase()}</span>
            </div>

            <div className="ts09-delivery-stack">
              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-emerald ts09-deliver-btn"
                data-testid="deliver-assign-today-btn"
                disabled={!connected || delivering !== null}
                onClick={() => void handleDeliver(activeDetail, 'assign_today')}
              >
                <Coins size={18} />
                <span>
                  {delivering === `${ws.id}:assign_today`
                    ? 'Assigning to Today…'
                    : `Assign to Today · +${rewardCoins} Coins`}
                </span>
              </button>

              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-surface ts09-deliver-btn"
                data-testid="deliver-pin-shelf-btn"
                disabled={!connected || delivering !== null}
                onClick={() => void handleDeliver(activeDetail, 'pin_practice_shelf')}
              >
                <Star size={18} />
                <span>
                  {delivering === `${ws.id}:pin_practice_shelf`
                    ? 'Pinning to Practice Shelf…'
                    : 'Pin to Practice Shelf'}
                </span>
              </button>

              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-surface ts09-deliver-btn"
                data-testid="wl-deliver-queue-tomorrow"
                disabled={!connected || delivering !== null}
                onClick={() => void handleDeliver(activeDetail, 'queue_tomorrow')}
              >
                <CalendarClock size={18} />
                <span>
                  {delivering === `${ws.id}:queue_tomorrow`
                    ? 'Queueing for Tomorrow…'
                    : 'Queue for Tomorrow'}
                </span>
              </button>

              <div className="edu-deliver-secondary-row">
                <button
                  type="button"
                  className="ts09-tactile-btn ts09-btn-surface ts09-deliver-btn"
                  data-testid="send-to-cups-printer-btn"
                  disabled={!connected || printingCups !== null}
                  onClick={() => void handleSendToCupsPrinter(activeDetail, false)}
                >
                  <Printer size={18} />
                  <span>
                    {printingCups === 'sheet' ? 'Sending to Printer…' : 'Send to Printer'}
                  </span>
                </button>
                <button
                  type="button"
                  className="ts09-tactile-btn ts09-btn-outline ts09-deliver-btn"
                  data-testid="send-to-cups-printer-key-btn"
                  disabled={!connected || printingCups !== null}
                  onClick={() => void handleSendToCupsPrinter(activeDetail, true)}
                >
                  <Printer size={18} />
                  <span>{printingCups === 'key' ? 'Sending + Key…' : 'Send + Key'}</span>
                </button>
              </div>

              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-surface ts09-deliver-btn"
                data-testid="wl-deliver-print"
                disabled={!connected || delivering !== null}
                onClick={() => void handleDeliver(activeDetail, 'print_only')}
              >
                <Printer size={18} />
                <span>
                  {delivering === `${ws.id}:print_only`
                    ? 'Preparing PDF + Key…'
                    : 'Print PDF + Key'}
                </span>
              </button>

              <button
                type="button"
                className="ts09-tactile-btn ts09-btn-surface ts09-deliver-btn"
                data-testid="wl-deliver-save-library"
                disabled={!connected || delivering !== null}
                onClick={() => void handleDeliver(activeDetail, 'save_library')}
              >
                <Bookmark size={18} />
                <span>
                  {delivering === `${ws.id}:save_library`
                    ? 'Saving to Library…'
                    : 'Save to Library Only'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* SAVED & RECENT SHELF (Mock 30 Right) */}
        <div className="ts09-shelf-section" data-testid="wl-saved-shelf">
          <div className="ts09-kicker-row">
            <span className="ts09-kicker">SAVED &amp; RECENT SHELF</span>
            <span className="ts09-shelf-count">{savedList.length}</span>
          </div>

          {savedList.length === 0 ? (
            <div className="ts09-card ts09-empty-muted">
              No saved worksheets yet for {childName}. Generate or snap one in Step 1.
            </div>
          ) : (
            <div className="ts09-shelf-list">
              {savedList.map((item) => {
                const rowWs = item.worksheet;
                const chosenSiblingId = cloneTargets[rowWs.id] || siblings[0]?.id || '';
                const chosenSibling = siblings.find((s) => s.id === chosenSiblingId);

                return (
                  <article
                    key={rowWs.id}
                    className="ts09-card ts09-shelf-card"
                    data-testid={`wl-shelf-item-${rowWs.id}`}
                  >
                    <div className="ts09-shelf-card-head">
                      <div className="ts09-shelf-card-info">
                        <h3 className="ts09-shelf-title">{rowWs.title}</h3>
                        <p className="ts09-shelf-meta">
                          Grade {rowWs.gradeBand} · {rowWs.fields.length} questions ·{' '}
                          {formatRelativeDate(rowWs.updatedAt)}
                        </p>
                      </div>
                    </div>

                    <div className="ts09-shelf-actions">
                      {siblings.length === 1 && chosenSibling && (
                        <button
                          type="button"
                          className="ts09-shelf-btn"
                          data-testid={`wl-shelf-clone-${rowWs.id}`}
                          disabled={!connected || cloningId === rowWs.id}
                          onClick={() => void handleCloneForSibling(rowWs)}
                        >
                          <Copy size={14} />
                          <span>
                            {cloningId === rowWs.id
                              ? 'Cloning…'
                              : `Clone for ${chosenSibling.displayName}`}
                          </span>
                        </button>
                      )}

                      {siblings.length >= 2 && (
                        <div className="ts09-shelf-clone-group">
                          <select
                            aria-label={`Clone ${rowWs.title} for sibling`}
                            className="ts09-shelf-select"
                            value={chosenSiblingId}
                            onChange={(ev) =>
                              setCloneTargets((prev) => ({
                                ...prev,
                                [rowWs.id]: ev.target.value,
                              }))
                            }
                          >
                            {siblings.map((sib) => (
                              <option key={sib.id} value={sib.id}>
                                {sib.displayName}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="ts09-shelf-btn"
                            data-testid={`wl-shelf-clone-${rowWs.id}`}
                            disabled={!connected || cloningId === rowWs.id}
                            onClick={() => void handleCloneForSibling(rowWs)}
                          >
                            <Copy size={14} />
                            <span>{cloningId === rowWs.id ? '…' : 'Clone'}</span>
                          </button>
                        </div>
                      )}

                      <a
                        href={worksheetPrintPdfUrl(rowWs.id, true)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ts09-shelf-btn"
                        data-testid={`wl-shelf-reprint-${rowWs.id}`}
                      >
                        <Printer size={14} />
                        <span>Reprint Key</span>
                      </a>

                      <button
                        type="button"
                        className="ts09-shelf-btn"
                        data-testid={`wl-shelf-assign-${rowWs.id}`}
                        disabled={!connected || delivering === `${rowWs.id}:assign_today`}
                        onClick={() => void handleDeliver(item, 'assign_today')}
                      >
                        <Check size={14} />
                        <span>
                          {delivering === `${rowWs.id}:assign_today` ? 'Assigning…' : 'Assign'}
                        </span>
                      </button>

                      <button
                        type="button"
                        className="ts09-shelf-btn"
                        data-testid={`wl-shelf-view-${rowWs.id}`}
                        onClick={() => {
                          setActiveDetail(item);
                          setActivePage(0);
                          setPreviewNonce((n) => n + 1);
                          setImgError(false);
                          setIsFastTrack(false);
                          setStep(2);
                        }}
                      >
                        <Eye size={14} />
                        <span>View PDF</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    );
  }

  // =========================================================================
  // STEP 1 OF 3: DESCRIBE & SHAPE (Mock 30 Left)
  // =========================================================================
  return (
    <section
      className="ts09-lab-root ts09-lab-step1"
      data-testid="wl-step-1"
      aria-label="Worksheet Lab Step 1: Describe and Shape"
    >
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        capture="environment"
        className="gw-sr-only"
        data-testid="wl-camera-input"
        onChange={(ev) => void handleUploadFiles(ev.target.files)}
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*,.heic,.heif,application/pdf"
        multiple
        className="gw-sr-only"
        data-testid="wl-upload-input"
        onChange={(ev) => void handleUploadFiles(ev.target.files)}
      />

      <div className="ts09-step1-toprow">
        <span className="ts09-kicker">STEP 1 OF 3 · DESCRIBE &amp; SHAPE</span>
        <button
          type="button"
          className="ts09-shelf-jump-link"
          data-testid="wl-jump-saved-shelf-btn"
          onClick={() => setStep(3)}
        >
          <FileText size={13} />
          <span>Saved Shelf ({savedList.length})</span>
        </button>
      </div>

      {/* Two Top Creation Doors (Mock 30 Left & Mock 35 Right) */}
      <div className="ts09-doors-grid">
        <button
          type="button"
          className={`ts09-door-card ${door === 'generate' ? 'is-active' : ''}`}
          data-testid="wl-door-generate"
          aria-pressed={door === 'generate'}
          onClick={() => setDoor('generate')}
        >
          <span className="ts09-door-icon is-emerald">
            <Compass size={22} />
          </span>
          <strong className="ts09-door-title">Generate with Compass</strong>
          <span className="ts09-door-sub">Prompt to worksheet</span>
        </button>

        <button
          type="button"
          className={`ts09-door-card ${door === 'snap_upload' ? 'is-active' : ''}`}
          data-testid="wl-door-snap"
          aria-pressed={door === 'snap_upload'}
          onClick={() => setDoor('snap_upload')}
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

      {door === 'generate' ? (
        <form
          className="ts09-generate-form"
          data-testid="wl-generate-form"
          onSubmit={(ev) => void handleCompilePreview(ev)}
        >
          {/* Smart Sparks (1-Tap) */}
          <div className="ts09-form-block">
            <div className="ts09-field-heading">Smart Sparks (1-Tap)</div>
            <div className="ts09-sparks-wrap" data-testid="wl-smart-sparks">
              {sparks.length > 0 ? (
                sparks.map((spark) => (
                  <button
                    key={spark.id}
                    type="button"
                    className={`ts09-spark-pill ${selectedSparkId === spark.id ? 'is-active' : ''}`}
                    data-testid={`wl-spark-${spark.id}`}
                    onClick={() => handleSelectSpark(spark)}
                  >
                    {spark.category === 'missed_items' && (
                      <Zap size={12} className="ts09-spark-zap" />
                    )}
                    <span>
                      {spark.category === 'missed_items'
                        ? spark.label.replace(/^⚡\s*/, '')
                        : spark.label}
                    </span>
                  </button>
                ))
              ) : (
                <>
                  <button
                    type="button"
                    className="ts09-spark-pill"
                    onClick={() => {
                      setPrompt('Dinosaur bridging-ten addition word problems with ten-frames');
                      setLength(10);
                      setVisualModel('ten_frame');
                    }}
                  >
                    <Zap size={12} className="ts09-spark-zap" />
                    <span>Bridging-ten sums</span>
                  </button>
                  <button
                    type="button"
                    className="ts09-spark-pill"
                    onClick={() => {
                      setPrompt('Number line hopping practice with 2-digit addition');
                      setLength(10);
                      setVisualModel('number_line');
                    }}
                  >
                    <span>Number line hops</span>
                  </button>
                  <button
                    type="button"
                    className="ts09-spark-pill"
                    onClick={() => {
                      setPrompt('Grade 1 phonics & spelling word bank fill-in practice');
                      setLength(10);
                      setVisualModel('word_bank');
                    }}
                  >
                    <span>Phonics word bank</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Describe what to generate */}
          <div className="ts09-form-block">
            <label htmlFor="wl-prompt-input" className="ts09-field-heading">
              Describe what to generate:
            </label>
            <div className="ts09-textarea-wrap">
              <textarea
                id="wl-prompt-input"
                className="ts09-prompt-textarea"
                data-testid="wl-prompt-textarea"
                rows={3}
                placeholder="Dinosaur word problems with ten-frames, no subtraction"
                value={prompt}
                onChange={(ev) => {
                  setPrompt(ev.target.value);
                  setSelectedSparkId(undefined);
                }}
              />
              {speechSupported && (
                <button
                  type="button"
                  className={`ts09-textarea-mic-btn ${
                    listeningFor === 'prompt' ? 'is-listening' : ''
                  }`}
                  data-testid="wl-prompt-mic-btn"
                  aria-label={
                    listeningFor === 'prompt' ? 'Stop voice dictation' : 'Dictate worksheet prompt'
                  }
                  onClick={() => toggleVoice('prompt')}
                >
                  <Mic size={18} />
                </button>
              )}
            </div>
          </div>

          {/* Length Selector (5 | 10 | 15) */}
          <div className="ts09-form-block">
            <div className="ts09-field-heading">Length</div>
            <div className="ts09-pills-row" role="radiogroup" aria-label="Worksheet question count">
              {LENGTH_CHOICES.map((count) => (
                <button
                  key={count}
                  type="button"
                  role="radio"
                  aria-checked={length === count}
                  className={`ts09-choice-pill ${length === count ? 'is-selected' : ''}`}
                  data-testid={`wl-length-${count}`}
                  onClick={() => setLength(count)}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>

          {/* Visual Models Chips */}
          <div className="ts09-form-block">
            <div className="ts09-field-heading">Visual Models</div>
            <div className="ts09-pills-row" role="radiogroup" aria-label="Visual scaffold model">
              {VISUAL_MODEL_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  role="radio"
                  aria-checked={visualModel === chip.id}
                  className={`ts09-choice-pill ${visualModel === chip.id ? 'is-selected' : ''}`}
                  data-testid={`wl-visual-${chip.id}`}
                  onClick={() => setVisualModel(chip.id)}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Primary Emerald Compile Preview Button */}
          <button
            type="submit"
            className="ts09-tactile-btn ts09-btn-emerald ts09-cta-lg"
            data-testid="wl-compile-preview-btn"
            disabled={!connected || compiling || !prompt.trim()}
          >
            <Zap size={17} />
            <span>{compiling ? 'Compiling Preview…' : 'Compile Preview'}</span>
          </button>
        </form>
      ) : (
        /* Snap or Upload Paper Door */
        <div className="ts09-card ts09-upload-card" data-testid="wl-upload-dropzone">
          <div className="ts09-upload-intro">
            <Camera size={28} className="ts09-upload-icon" />
            <h3 className="ts09-upload-title">Turn Printed Paper into Fillable PDF</h3>
            <p className="ts09-upload-sub">
              Snap a photo (.jpg, .png, .heic) or upload any PDF. Compass detects blanks, builds an
              answer key, and opens Step 2 Preview &amp; Tweak.
            </p>
          </div>

          {uploading && (
            <div
              className="ts09-upload-progress-box"
              data-testid="wl-upload-progress"
              role="status"
              aria-live="polite"
            >
              <span className="ts09-upload-progress-label">
                Auto-deskewing &amp; detecting fillable boxes…
              </span>
              <div className="ts09-progress-track">
                <div
                  className="ts09-progress-fill"
                  style={{ width: `${Math.max(12, Math.min(100, uploadProgress))}%` }}
                />
              </div>
            </div>
          )}

          <div className="ts09-upload-actions">
            <button
              type="button"
              className="ts09-tactile-btn ts09-btn-emerald ts09-cta-lg"
              data-testid="wl-snap-photo-btn"
              disabled={!connected || uploading}
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera size={18} />
              <span>Snap Worksheet Photo</span>
            </button>

            <button
              type="button"
              className="ts09-tactile-btn ts09-btn-surface ts09-cta-lg"
              data-testid="wl-upload-file-btn"
              disabled={!connected || uploading}
              onClick={() => uploadInputRef.current?.click()}
            >
              <Upload size={18} />
              <span>Upload PDF or Image</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
