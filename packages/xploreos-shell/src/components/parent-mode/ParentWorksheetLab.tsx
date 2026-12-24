import React, { useEffect, useRef, useState } from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  WORKSHEET_LENGTH_CHOICES,
  normalizeEducationSubjectSlug,
  type CanonicalFollowUpMode,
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
  Bookmark,
  Calendar,
  Camera,
  Coins,
  Copy,
  FileText,
  Plus,
  Printer,
  RefreshCw,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import {
  AGENT_HTTP,
} from '../../utils/api';
import { VISUAL_MODEL_CHOICES, tonePillStyle, readFileAsBase64Local, extractWorksheetDetail, worksheetParentFetch } from './helpers';

function fallbackSmartSparks(childName: string): WorksheetSmartSpark[] {
  return [
    {
      id: 'spark-missed-sums',
      label: '⚡ Missed sums: 8+7, 9+6',
      category: 'missed_items',
      promptText: `10 bridging-ten addition problems focusing on 8+7, 9+6, and 7+6 for ${childName} with ten-frames`,
      defaultLength: 10,
      recommendedVisualModel: 'ten_frame',
      subjectHint: 'math',
    },
    {
      id: 'spark-active-lesson',
      label: 'Active Curriculum Practice',
      category: 'active_curriculum',
      promptText: `10 structured review problems matching ${childName}'s current weekly math lesson`,
      defaultLength: 10,
      recommendedVisualModel: 'number_line',
      subjectHint: 'math',
    },
    {
      id: 'spark-weak-keys',
      label: 'Weak spelling & phonics keys',
      category: 'weak_keys',
      promptText: `10 short phonics and word-bank fill-in-the-blank sentences for ${childName}`,
      defaultLength: 10,
      recommendedVisualModel: 'word_bank',
      subjectHint: 'reading',
    },
  ];
}

// ============================================================================
// Subcomponent: Today & School — 3-Step Worksheet Lab Studio (Mock 30)
// ============================================================================

export const WorksheetLabStudio: React.FC<{
  token: string;
  childId: string;
  childName: string;
  worksheets: WorksheetAdminDetail[];
  initialDetail?: WorksheetAdminDetail | null;
  initialPrompt?: string;
  onRefreshWorksheets: () => Promise<void>;
  onStatusNote: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}> = ({
  token,
  childId,
  childName,
  worksheets,
  initialDetail = null,
  initialPrompt = '',
  onRefreshWorksheets,
  onStatusNote,
  onError,
  onChanged,
}) => {
  const [step, setStep] = useState<WorksheetLabStep>(initialDetail ? 2 : 1);
  const [door, setDoor] = useState<WorksheetLabCreationDoor>('generate');
  const [sparks, setSparks] = useState<WorksheetSmartSpark[]>(() => fallbackSmartSparks(childName));
  const [selectedSparkId, setSelectedSparkId] = useState<string | undefined>(undefined);
  const [promptText, setPromptText] = useState(initialPrompt);
  const [lengthChoice, setLengthChoice] = useState<WorksheetLengthChoice>(10);
  const [visualModel, setVisualModel] = useState<WorksheetVisualScaffoldChoice>('ten_frame');
  const [activeDetail, setActiveDetail] = useState<WorksheetAdminDetail | null>(initialDetail);
  const [titleDraft, setTitleDraft] = useState(initialDetail?.worksheet.title ?? '');
  const [rewardDraft, setRewardDraft] = useState(initialDetail?.worksheet.rewardCoins ?? 15);
  const [tweakText, setTweakText] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialDetail) {
      setActiveDetail(initialDetail);
      setTitleDraft(initialDetail.worksheet.title);
      setRewardDraft(initialDetail.worksheet.rewardCoins ?? 15);
      setStep(2);
    }
  }, [initialDetail]);

  useEffect(() => {
    if (initialPrompt) {
      setPromptText(initialPrompt);
      setDoor('generate');
    }
  }, [initialPrompt]);

  useEffect(() => {
    let active = true;
    const loadSparks = async () => {
      const res = await worksheetParentFetch<{ sparks?: WorksheetSmartSpark[] }>(
        token,
        `/sparks?childId=${encodeURIComponent(childId)}`,
        'GET'
      );
      if (!active) return;
      if (res.ok && Array.isArray(res.data?.sparks) && res.data.sparks.length > 0) {
        setSparks(res.data.sparks);
      } else {
        setSparks(fallbackSmartSparks(childName));
      }
    };
    void loadSparks();
    return () => {
      active = false;
    };
  }, [token, childId, childName]);

  const openInStep2 = (detail: WorksheetAdminDetail) => {
    setActiveDetail(detail);
    setTitleDraft(detail.worksheet.title);
    setRewardDraft(detail.worksheet.rewardCoins ?? 15);
    setTweakText('');
    setStep(2);
  };

  const handleCompilePreview = async () => {
    const cleanPrompt = promptText.trim();
    if (!cleanPrompt) {
      onError('Describe what worksheet Compass should build, or tap a Smart Spark.');
      return;
    }
    setBusyAction('compile');
    try {
      const res = await worksheetParentFetch<unknown>(token, '/generate', 'POST', {
        childId,
        prompt: cleanPrompt,
        ...(selectedSparkId ? { sparkId: selectedSparkId } : {}),
        length: lengthChoice,
        visualModel,
        rewardCoins: rewardDraft,
      });
      const detail = extractWorksheetDetail(res.data);
      if (!res.ok || !detail) {
        onError(res.error ?? 'Could not compile worksheet preview.');
        return;
      }
      openInStep2(detail);
      onStatusNote(`Compiled "${detail.worksheet.title}" · ${detail.worksheet.fields.length} fillable boxes ready.`);
      await onRefreshWorksheets();
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setBusyAction('upload');
    try {
      const picked = Array.from(fileList);
      const files = await Promise.all(
        picked.map(async (file) => {
          const lower = file.name.toLowerCase();
          const mimeType =
            file.type ||
            (lower.endsWith('.pdf')
              ? 'application/pdf'
              : lower.endsWith('.heic')
                ? 'image/heic'
                : lower.endsWith('.heif')
                  ? 'image/heif'
                  : 'image/jpeg');
          return {
            filename: file.name,
            mimeType,
            dataBase64: await readFileAsBase64Local(file),
          };
        })
      );
      const res = await worksheetParentFetch<unknown>(token, '/ingest', 'POST', {
        childId,
        profileId: childId,
        filename: picked[0].name,
        mimeType: files[0].mimeType,
        files,
        rewardCoins: 15,
      });
      const detail = extractWorksheetDetail(res.data);
      if (!res.ok || !detail) {
        onError(res.error ?? 'Could not scan worksheet.');
        return;
      }
      openInStep2(detail);
      onStatusNote(`Detected ${detail.worksheet.fields.length} fillable boxes in "${detail.worksheet.title}".`);
      await onRefreshWorksheets();
    } finally {
      setBusyAction(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRefine = async (quickChip?: WorksheetRefineQuickChip, customTweak?: string) => {
    if (!activeDetail) return;
    const id = activeDetail.worksheet.id;
    const key = quickChip ? `refine:${quickChip}` : 'refine:prompt';
    setBusyAction(key);
    try {
      let res = await worksheetParentFetch<unknown>(token, `/${encodeURIComponent(id)}/refine`, 'POST', {
        worksheetId: id,
        ...(customTweak?.trim() ? { tweakPrompt: customTweak.trim() } : {}),
        ...(quickChip ? { quickChip } : {}),
      });
      // Fallback to generate-followup if older daemon lacks /refine
      if (!res.ok && res.status === 404) {
        const mode: CanonicalFollowUpMode =
          quickChip === 'easier' ? 'easier' : quickChip === 'harder' ? 'harder' : 'same_challenge';
        res = await worksheetParentFetch<unknown>(token, `/${encodeURIComponent(id)}/generate-followup`, 'POST', {
          mode,
          ...(customTweak?.trim() ? { parentNote: customTweak.trim() } : {}),
        });
      }
      const next = extractWorksheetDetail(res.data);
      if (!res.ok || !next) {
        onError(res.error ?? 'Could not refine worksheet.');
        return;
      }
      openInStep2(next);
      onStatusNote(`Updated preview: "${next.worksheet.title}" (${next.worksheet.fields.length} boxes).`);
      await onRefreshWorksheets();
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeliver = async (target: WorksheetDeliveryTarget, wsDetail: WorksheetAdminDetail | null = activeDetail) => {
    if (!wsDetail) return;
    const id = wsDetail.worksheet.id;
    setBusyAction(`deliver:${target}:${id}`);
    try {
      if (titleDraft.trim() && wsDetail === activeDetail && titleDraft.trim() !== wsDetail.worksheet.title) {
        await worksheetParentFetch(token, `/${encodeURIComponent(id)}/fields`, 'PATCH', {
          title: titleDraft.trim(),
          rewardCoins: rewardDraft,
        });
      }
      let res = await worksheetParentFetch<unknown>(token, `/${encodeURIComponent(id)}/deliver`, 'POST', {
        worksheetId: id,
        childId,
        delivery: target,
        rewardCoins: wsDetail === activeDetail ? rewardDraft : wsDetail.worksheet.rewardCoins ?? 15,
      });
      // Fallback to /assign for assign_today if /deliver isn't mounted
      if (!res.ok && res.status === 404 && target === 'assign_today') {
        res = await worksheetParentFetch<unknown>(token, `/${encodeURIComponent(id)}/assign`, 'POST', {
          title: wsDetail === activeDetail ? titleDraft.trim() || wsDetail.worksheet.title : wsDetail.worksheet.title,
          rewardCoins: wsDetail === activeDetail ? rewardDraft : wsDetail.worksheet.rewardCoins ?? 15,
          addToChecklist: true,
        });
      }
      if (!res.ok && target !== 'print_only') {
        onError(res.error ?? 'Could not deliver worksheet.');
        return;
      }
      const updated = extractWorksheetDetail(res.data);
      if (updated && wsDetail === activeDetail) {
        setActiveDetail(updated);
      }
      if (target === 'print_only') {
        const printUrl = `${AGENT_HTTP}/api/kid/parent/worksheets/${encodeURIComponent(id)}/print-pdf?includeKey=1&token=${encodeURIComponent(token)}`;
        window.open(printUrl, '_blank', 'noopener,noreferrer');
        onStatusNote(`Opened printable PDF + Answer Key for "${wsDetail.worksheet.title}".`);
      } else if (target === 'assign_today') {
        onStatusNote(`Assigned "${titleDraft.trim() || wsDetail.worksheet.title}" to ${childName}'s Today Desk (+${rewardDraft} Coins).`);
      } else if (target === 'pin_practice_shelf') {
        onStatusNote(`Pinned "${titleDraft.trim() || wsDetail.worksheet.title}" to ${childName}'s Practice Shelf!`);
      } else if (target === 'queue_tomorrow') {
        onStatusNote(`Queued "${wsDetail.worksheet.title}" for Tomorrow.`);
      } else {
        onStatusNote(`Saved "${wsDetail.worksheet.title}" to Library.`);
      }
      await onRefreshWorksheets();
      onChanged();
    } finally {
      setBusyAction(null);
    }
  };

  const handleCloneWorksheet = async (wsDetail: WorksheetAdminDetail) => {
    const id = wsDetail.worksheet.id;
    setBusyAction(`clone:${id}`);
    try {
      const res = await worksheetParentFetch<unknown>(token, `/${encodeURIComponent(id)}/generate-followup`, 'POST', {
        mode: 'same_challenge',
      });
      const cloned = extractWorksheetDetail(res.data);
      if (!res.ok || !cloned) {
        onError(res.error ?? 'Could not clone worksheet.');
        return;
      }
      openInStep2(cloned);
      onStatusNote(`Cloned fresh twin "${cloned.worksheet.title}" for ${childName}.`);
      await onRefreshWorksheets();
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteWorksheet = async (id: string) => {
    setBusyAction(`delete:${id}`);
    try {
      const res = await worksheetParentFetch(token, `/${encodeURIComponent(id)}`, 'DELETE');
      if (!res.ok) {
        onError(res.error ?? 'Could not delete worksheet.');
        return;
      }
      if (activeDetail?.worksheet.id === id) {
        setActiveDetail(null);
        setStep(1);
      }
      onStatusNote('Removed worksheet from library.');
      await onRefreshWorksheets();
      onChanged();
    } finally {
      setBusyAction(null);
    }
  };

  const qsTok = token ? `?token=${encodeURIComponent(token)}` : '';

  return (
    <div data-testid="pm-worksheet-lab" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.heic,.heif,application/pdf"
        multiple
        style={{ display: 'none' }}
        onChange={(ev) => void handleUploadFiles(ev.target.files)}
      />

      {/* 3-Step Studio Breadcrumb Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {(
            [
              { n: 1 as WorksheetLabStep, label: 'Step 1: Describe & Shape' },
              { n: 2 as WorksheetLabStep, label: 'Step 2: Preview & Tweak' },
              { n: 3 as WorksheetLabStep, label: 'Step 3: Deliver & Shelf' },
            ] as const
          ).map((s) => (
            <button
              key={s.n}
              type="button"
              data-testid={`pm-ws-step-pill-${s.n}`}
              className={`pm-step-badge ${step === s.n ? 'active' : ''}`}
              disabled={s.n === 2 && !activeDetail}
              style={{ cursor: s.n === 2 && !activeDetail ? 'not-allowed' : 'pointer' }}
              onClick={() => setStep(s.n)}
            >
              {s.label}
            </button>
          ))}
        </div>
        {step !== 1 ? (
          <button
            type="button"
            className="xploreos-pill-btn"
            style={{ fontSize: 12 }}
            onClick={() => setStep(1)}
          >
            <Plus size={13} />
            New Sheet
          </button>
        ) : null}
      </div>

      {/* STEP 1: Describe & Shape */}
      {step === 1 ? (
        <div data-testid="pm-ws-step-1" className="pm-subcard" style={{ gap: 14 }}>
          {/* Two Creation Doors */}
          <div className="pm-box-grid-2">
            <button
              type="button"
              data-testid="pm-ws-door-generate"
              className={`pm-box-btn ${door === 'generate' ? 'active-ok' : ''}`}
              onClick={() => setDoor('generate')}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="pm-icon-sq sm accent-emerald">
                  <Sparkles size={15} />
                </span>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>Generate with Compass</div>
                  <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Prompt to worksheet</div>
                </div>
              </div>
            </button>

            <button
              type="button"
              data-testid="pm-ws-upload-btn"
              className={`pm-box-btn ${door === 'snap_upload' ? 'active' : ''}`}
              disabled={busyAction === 'upload'}
              onClick={() => {
                setDoor('snap_upload');
                fileInputRef.current?.click();
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="pm-icon-sq sm accent-sky">
                  <Camera size={15} />
                </span>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>
                    {busyAction === 'upload' ? 'Scanning Paper…' : 'Snap or Upload Paper'}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Photo or PDF upload</div>
                </div>
              </div>
            </button>
          </div>

          {door === 'snap_upload' ? (
            <div
              style={{
                padding: 18,
                borderRadius: 12,
                border: '1.5px dashed var(--xplore-border-strong, rgba(255, 255, 255, 0.24))',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <Upload size={22} color="var(--xplore-accent-cyan, #38BDF8)" />
              <div style={{ fontSize: 13.5, fontWeight: 650 }}>
                Choose a scanned worksheet PDF or photo to detect AcroForm boxes automatically.
              </div>
              <button
                type="button"
                className="xploreos-pill-btn xploreos-pill-green"
                disabled={busyAction === 'upload'}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                {busyAction === 'upload' ? 'Scanning Blanks…' : 'Choose PDF or Image'}
              </button>
            </div>
          ) : (
            <>
              {/* Smart Sparks (1-Tap) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="pm-section-kicker">Smart Sparks (1-Tap)</div>
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {sparks.map((spark) => {
                    const isPicked = selectedSparkId === spark.id;
                    return (
                      <button
                        key={spark.id}
                        type="button"
                        data-testid={`pm-ws-spark-${spark.id}`}
                        className={`xploreos-pill-btn ${isPicked ? 'xploreos-pill-green' : ''}`}
                        style={{ minHeight: 34, padding: '5px 11px', fontSize: 12 }}
                        onClick={() => {
                          setSelectedSparkId(spark.id);
                          setPromptText(spark.promptText);
                          setLengthChoice(spark.defaultLength);
                          setVisualModel(spark.recommendedVisualModel);
                        }}
                      >
                        {spark.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Describe what to generate */}
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>Describe what to generate:</span>
                <textarea
                  data-testid="pm-ws-prompt-input"
                  rows={2}
                  className="pm-input"
                  value={promptText}
                  onChange={(ev) => {
                    setPromptText(ev.target.value);
                    if (selectedSparkId) setSelectedSparkId(undefined);
                  }}
                  placeholder={`e.g., Dinosaur word problems with ten-frames, no subtraction (${childName})`}
                  style={{ resize: 'vertical', lineHeight: 1.45 }}
                />
              </label>

              {/* Length + Visual Models */}
              <div className="pm-bento-2">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700 }}>Length</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {WORKSHEET_LENGTH_CHOICES.map((len) => (
                      <button
                        key={len}
                        type="button"
                        data-testid={`pm-ws-length-${len}`}
                        className={`xploreos-pill-btn ${lengthChoice === len ? 'xploreos-pill-green' : ''}`}
                        style={{ flex: 1, justifyContent: 'center' }}
                        onClick={() => setLengthChoice(len)}
                      >
                        {len}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700 }}>Visual Models</span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {VISUAL_MODEL_CHOICES.map((vm) => (
                      <button
                        key={vm.id}
                        type="button"
                        data-testid={`pm-ws-visual-${vm.id}`}
                        className={`xploreos-pill-btn ${visualModel === vm.id ? 'xploreos-pill-green' : ''}`}
                        style={{ minHeight: 34, padding: '5px 10px', fontSize: 12 }}
                        onClick={() => setVisualModel(vm.id)}
                      >
                        {vm.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Primary Compile CTA */}
              <button
                type="button"
                data-testid="pm-ws-compile-btn"
                disabled={busyAction !== null || !promptText.trim()}
                className="xploreos-pill-btn xploreos-pill-green"
                style={{ width: '100%', justifyContent: 'center', fontSize: 14.5, fontWeight: 700, minHeight: 44 }}
                onClick={() => void handleCompilePreview()}
              >
                <Zap size={16} />
                {busyAction === 'compile' ? 'Compiling Vector Fillable PDF…' : 'Compile Preview'}
              </button>
            </>
          )}
        </div>
      ) : null}

      {/* STEP 2: Preview & Tweak */}
      {step === 2 && activeDetail ? (
        <div data-testid="pm-ws-step-2" className="pm-subcard" style={{ gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span
              data-testid="pm-ws-boxes-badge"
              style={{
                ...tonePillStyle('ok'),
                padding: '5px 12px',
                borderRadius: 999,
                fontSize: 12.5,
                fontWeight: 750,
              }}
            >
              ✓ {activeDetail.worksheet.fields.length} Fillable Boxes · Key Stored
            </span>
            <span
              style={{
                ...tonePillStyle('ok'),
                padding: '4px 11px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              ✨ {EDUCATION_GRADE_LABELS[activeDetail.worksheet.gradeBand] ?? `Grade ${activeDetail.worksheet.gradeBand}`} ·{' '}
              {EDUCATION_SUBJECT_META[normalizeEducationSubjectSlug(activeDetail.worksheet.subject)]?.label ??
                activeDetail.worksheet.subject}
              {activeDetail.worksheet.appliedCompassRulesSummary?.length
                ? ` · ${activeDetail.worksheet.appliedCompassRulesSummary.length} Compass Rules Applied`
                : ''}
            </span>
          </div>

          <div className="pm-bento-2">
            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 650 }}>
              Worksheet Title
              <input
                className="pm-input"
                value={titleDraft}
                onChange={(ev) => setTitleDraft(ev.target.value)}
              />
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 650 }}>
              Reward Coins
              <input
                type="number"
                className="pm-input"
                min={0}
                max={50}
                step={5}
                value={rewardDraft}
                onChange={(ev) => setRewardDraft(Math.max(0, Math.min(50, Number(ev.target.value) || 0)))}
              />
            </label>
          </div>

          {/* Daylight Ivory Preview */}
          <div className="pm-ivory-sheet" style={{ minHeight: 230 }}>
            <img
              src={`${AGENT_HTTP}/api/kid/parent/worksheets/${encodeURIComponent(activeDetail.worksheet.id)}/page/0.png${qsTok}`}
              alt={activeDetail.worksheet.title}
              style={{ width: '100%', display: 'block', maxHeight: 400, objectFit: 'contain' }}
              onError={(ev) => {
                (ev.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            {activeDetail.worksheet.fields
              .filter((f) => f.page === 0)
              .map((field) => (
                <div
                  key={field.id}
                  style={{
                    position: 'absolute',
                    left: `${field.rectPct.x * 100}%`,
                    top: `${field.rectPct.y * 100}%`,
                    width: `${field.rectPct.w * 100}%`,
                    height: `${field.rectPct.h * 100}%`,
                    border: '2px solid #06B6D4',
                    background: 'rgba(56, 189, 248, 0.18)',
                    borderRadius: 5,
                    pointerEvents: 'none',
                  }}
                />
              ))}
            <div style={{ padding: '12px 16px', borderTop: '1px solid rgba(15, 23, 42, 0.08)' }}>
              <div style={{ fontWeight: 800, fontSize: 15, letterSpacing: '0.02em' }}>
                {titleDraft || activeDetail.worksheet.title}
              </div>
              <div style={{ fontSize: 12, color: '#4B5563', marginTop: 3 }}>
                {activeDetail.blueprint?.pedagogicalRationale ||
                  `${activeDetail.worksheet.fields.length} interactive boxes ready for XplorePreview`}
              </div>
            </div>
          </div>

          {/* Tweak Bar + Quick Refinement Chips */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              data-testid="pm-ws-tweak-input"
              className="pm-input"
              style={{ flex: 1, minWidth: 200 }}
              value={tweakText}
              onChange={(ev) => setTweakText(ev.target.value)}
              placeholder="Swap #4 — no subtraction yet"
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' && tweakText.trim()) {
                  ev.preventDefault();
                  void handleRefine(undefined, tweakText);
                }
              }}
            />
            <button
              type="button"
              className="xploreos-pill-btn"
              disabled={busyAction !== null || !tweakText.trim()}
              onClick={() => void handleRefine(undefined, tweakText)}
            >
              {busyAction === 'refine:prompt' ? 'Refining…' : 'Apply Tweak'}
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="pm-ws-refine-easier"
              className="xploreos-pill-btn"
              disabled={busyAction !== null}
              onClick={() => void handleRefine('easier')}
            >
              {busyAction === 'refine:easier' ? 'Updating…' : 'Easier'}
            </button>
            <button
              type="button"
              data-testid="pm-ws-refine-harder"
              className="xploreos-pill-btn"
              disabled={busyAction !== null}
              onClick={() => void handleRefine('harder')}
            >
              {busyAction === 'refine:harder' ? 'Updating…' : 'Harder'}
            </button>
            <button
              type="button"
              data-testid="pm-ws-refine-svg"
              className="xploreos-pill-btn"
              disabled={busyAction !== null}
              onClick={() => void handleRefine('add_visual_svg')}
            >
              {busyAction === 'refine:add_visual_svg' ? 'Adding…' : '+ Visual SVG'}
            </button>
          </div>

          <div className="pm-bento-2">
            <button
              type="button"
              data-testid="pm-ws-step2-assign-today"
              disabled={busyAction !== null}
              className="xploreos-pill-btn xploreos-pill-green"
              style={{ width: '100%', justifyContent: 'center', fontSize: 14, fontWeight: 700, minHeight: 44 }}
              onClick={() => void handleDeliver('assign_today', activeDetail)}
            >
              <Coins size={15} />
              {busyAction === `deliver:assign_today:${activeDetail.worksheet.id}`
                ? 'Assigning…'
                : `Assign to Today · +${rewardDraft} Coins`}
            </button>
            <button
              type="button"
              data-testid="pm-ws-step2-pin-shelf"
              disabled={busyAction !== null}
              className="xploreos-pill-btn"
              style={{ width: '100%', justifyContent: 'center', fontSize: 14, fontWeight: 700, minHeight: 44 }}
              onClick={() => void handleDeliver('pin_practice_shelf', activeDetail)}
            >
              <Star size={15} />
              {busyAction === `deliver:pin_practice_shelf:${activeDetail.worksheet.id}`
                ? 'Pinning…'
                : 'Pin to Practice Shelf'}
            </button>
          </div>
          <button
            type="button"
            data-testid="pm-ws-next-deliver"
            className="xploreos-pill-btn"
            style={{ width: '100%', justifyContent: 'center', fontSize: 13.5, fontWeight: 700, minHeight: 40 }}
            onClick={() => setStep(3)}
          >
            More Delivery Options &amp; Saved Shelf →
          </button>
        </div>
      ) : null}

      {/* STEP 3: Deliver & Saved Shelf */}
      {step === 3 ? (
        <div data-testid="pm-ws-step-3" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {activeDetail ? (
            <div className="pm-subcard" style={{ gap: 10 }}>
              <div className="pm-section-kicker">Delivery Options · {titleDraft || activeDetail.worksheet.title}</div>
              <div className="pm-bento-2">
                <button
                  type="button"
                  data-testid="pm-ws-deliver-today"
                  disabled={busyAction !== null}
                  className="xploreos-pill-btn xploreos-pill-green"
                  style={{ width: '100%', justifyContent: 'center', fontWeight: 700, minHeight: 44 }}
                  onClick={() => void handleDeliver('assign_today', activeDetail)}
                >
                  <Coins size={15} />
                  {busyAction === `deliver:assign_today:${activeDetail.worksheet.id}`
                    ? 'Assigning…'
                    : `Assign to Today · +${rewardDraft} Coins`}
                </button>
                <button
                  type="button"
                  data-testid="pm-ws-deliver-pin-shelf"
                  disabled={busyAction !== null}
                  className="xploreos-pill-btn"
                  style={{ width: '100%', justifyContent: 'center', fontWeight: 700, minHeight: 44 }}
                  onClick={() => void handleDeliver('pin_practice_shelf', activeDetail)}
                >
                  <Star size={15} />
                  {busyAction === `deliver:pin_practice_shelf:${activeDetail.worksheet.id}`
                    ? 'Pinning…'
                    : 'Pin to Practice Shelf'}
                </button>
              </div>

              <div className="pm-bento-3">
                <button
                  type="button"
                  data-testid="pm-ws-deliver-tomorrow"
                  disabled={busyAction !== null}
                  className="xploreos-pill-btn"
                  style={{ justifyContent: 'center' }}
                  onClick={() => void handleDeliver('queue_tomorrow', activeDetail)}
                >
                  <Calendar size={14} />
                  Queue for Tomorrow
                </button>
                <button
                  type="button"
                  data-testid="pm-ws-deliver-print"
                  disabled={busyAction !== null}
                  className="xploreos-pill-btn"
                  style={{ justifyContent: 'center' }}
                  onClick={() => void handleDeliver('print_only', activeDetail)}
                >
                  <Printer size={14} />
                  Print PDF + Key
                </button>
                <button
                  type="button"
                  data-testid="pm-ws-deliver-library"
                  disabled={busyAction !== null}
                  className="xploreos-pill-btn"
                  style={{ justifyContent: 'center' }}
                  onClick={() => void handleDeliver('save_library', activeDetail)}
                >
                  <Bookmark size={14} />
                  Save to Library Only
                </button>
              </div>
            </div>
          ) : null}

          {/* Saved & Recent Shelf */}
          <div className="pm-subcard" data-testid="pm-ws-saved-shelf" style={{ gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div className="pm-section-kicker">Saved &amp; Recent Shelf ({worksheets.length})</div>
              <button
                type="button"
                className="xploreos-pill-btn"
                style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                onClick={() => void onRefreshWorksheets()}
              >
                <RefreshCw size={12} /> Refresh
              </button>
            </div>
            {worksheets.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                No saved worksheets yet. Generate with Compass or scan a paper sheet in Step 1.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {worksheets.map((item) => {
                  const ws = item.worksheet;
                  const printUrl = `${AGENT_HTTP}/api/kid/parent/worksheets/${encodeURIComponent(ws.id)}/print-pdf?includeKey=1&token=${encodeURIComponent(token)}`;
                  return (
                    <div
                      key={ws.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 12,
                        background: 'var(--xplore-surface-input, #171E2B)',
                        border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 700 }}>{ws.title}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          Grade {ws.gradeBand} · {ws.fields.length} boxes · {ws.status}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                          disabled={busyAction !== null}
                          onClick={() => void handleCloneWorksheet(item)}
                        >
                          <Copy size={12} />
                          {busyAction === `clone:${ws.id}` ? 'Cloning…' : 'Clone'}
                        </button>
                        <a
                          href={printUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="xploreos-pill-btn"
                          style={{ minHeight: 32, padding: '4px 10px', fontSize: 12, textDecoration: 'none' }}
                        >
                          <Printer size={12} />
                          Reprint Key
                        </a>
                        <button
                          type="button"
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                          disabled={busyAction !== null}
                          onClick={() => void handleDeliver('assign_today', item)}
                        >
                          Assign
                        </button>
                        <button
                          type="button"
                          className="pm-icon-btn"
                          style={{ minWidth: 32, minHeight: 32 }}
                          aria-label={`Inspect ${ws.title}`}
                          onClick={() => openInStep2(item)}
                        >
                          <FileText size={13} />
                        </button>
                        <button
                          type="button"
                          className="pm-icon-btn"
                          style={{ minWidth: 32, minHeight: 32 }}
                          aria-label={`Delete ${ws.title}`}
                          disabled={busyAction === `delete:${ws.id}`}
                          onClick={() => void handleDeleteWorksheet(ws.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
