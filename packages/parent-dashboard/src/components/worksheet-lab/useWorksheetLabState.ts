import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  WorksheetAdminDetail,
  WorksheetDeliveryTarget,
  WorksheetLabCreationDoor,
  WorksheetLabStep,
  WorksheetLengthChoice,
  WorksheetRefineQuickChip,
  WorksheetSmartSpark,
  WorksheetVisualScaffoldChoice,
} from '@xploreos/shared';
import { printWorksheetToCups, type DashboardChild } from '../../api';
import { readFileAsBase64 } from '../../utils/curriculum-api';
import {
  cloneAdminWorksheet,
  deliverAdminWorksheet,
  fetchAdminWorksheets,
  fetchWorksheetSparks,
  generateAdminWorksheet,
  inferWorksheetMimeType,
  ingestAdminWorksheet,
  refineAdminWorksheet,
  worksheetPrintPdfUrl,
} from '../../utils/worksheets-api';
import type { ToastSender } from '../PiggyBankCard';
import type { ScopedWorksheetTarget } from '../SubjectCompassRulesEditor';
import { getSpeechCtor, type SpeechRecognitionInstance } from './constants';

export interface UseWorksheetLabStateOptions {
  profileId: string;
  childName: string;
  childrenList: DashboardChild[];
  fastTrackDraft?: WorksheetAdminDetail | null;
  prefillPrompt?: string | null;
  scopedTarget?: ScopedWorksheetTarget | null;
  onConsumeFastTrackDraft?: () => void;
  onConsumePrefillPrompt?: () => void;
  onDeliveredToToday?: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export function useWorksheetLabState({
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
}: UseWorksheetLabStateOptions) {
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

  const openDetailInPreview = useCallback(
    (detail: WorksheetAdminDetail, fastTrack: boolean) => {
      setActiveDetail(detail);
      setActivePage(0);
      setPreviewNonce((n) => n + 1);
      setImgError(false);
      setShowBoxAdjuster(false);
      setIsFastTrack(fastTrack);
      setStep(2);
    },
    []
  );

  const upsertSaved = useCallback((detail: WorksheetAdminDetail) => {
    setSavedList((prev) => [
      detail,
      ...prev.filter((item) => item.worksheet.id !== detail.worksheet.id),
    ]);
  }, []);

  // Handle Fast-Track Draft arriving from CommandPill (Mock 29 Right)
  useEffect(() => {
    if (!fastTrackDraft) return;
    openDetailInPreview(fastTrackDraft, true);
    upsertSaved(fastTrackDraft);
    onConsumeFastTrackDraft?.();
  }, [fastTrackDraft, onConsumeFastTrackDraft, openDetailInPreview, upsertSaved]);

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
      openDetailInPreview(created, false);
      upsertSaved(created);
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
      openDetailInPreview(created, false);
      upsertSaved(created);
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
      upsertSaved(updated);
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
      if (activeDetail?.worksheet.id === ws.id) setActiveDetail(res.detail);
      upsertSaved(res.detail);

      if (delivery === 'print_only') {
        window.open(worksheetPrintPdfUrl(ws.id, true), '_blank', 'noopener,noreferrer');
        onToast('success', `Opened printable PDF + Key for "${ws.title}".`);
      } else if (delivery === 'assign_today') {
        onToast('success', `Assigned "${ws.title}" to Today (+${ws.rewardCoins ?? 15} Coins)!`);
        void onRefresh();
        onDeliveredToToday?.();
      } else if (delivery === 'pin_practice_shelf') {
        onToast('success', `Pinned "${ws.title}" to ${childName}'s Practice Shelf!`);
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
      onToast('success', `Cloned "${ws.title}" for ${targetChild?.displayName ?? 'sibling'}!`);
      void onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not clone worksheet');
    } finally {
      setCloningId(null);
    }
  };

  return {
    step,
    setStep,
    door,
    setDoor,
    isFastTrack,
    sparks,
    selectedSparkId,
    setSelectedSparkId,
    prompt,
    setPrompt,
    length,
    setLength,
    visualModel,
    setVisualModel,
    compiling,
    uploading,
    uploadProgress,
    cameraInputRef,
    uploadInputRef,
    activeDetail,
    setActiveDetail,
    activePage,
    setActivePage,
    previewNonce,
    setPreviewNonce,
    imgError,
    setImgError,
    showBoxAdjuster,
    setShowBoxAdjuster,
    tweakPrompt,
    setTweakPrompt,
    refining,
    delivering,
    printingCups,
    savedList,
    setSavedList,
    cloneTargets,
    setCloneTargets,
    cloningId,
    siblings,
    speechSupported,
    listeningFor,
    toggleVoice,
    handleSelectSpark,
    handleCompilePreview,
    handleUploadFiles,
    handleRefine,
    handleDeliver,
    handleSendToCupsPrinter,
    handleCloneForSibling,
    openDetailInPreview,
  };
}
