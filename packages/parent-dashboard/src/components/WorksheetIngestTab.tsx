import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CanonicalFollowUpMode, WorksheetAdminDetail } from '@xploreos/shared';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  FileText,
  Printer,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { readFileAsBase64 } from '../utils/curriculum-api';
import {
  deleteAdminWorksheet,
  fetchAdminWorksheets,
  formatChallengeTierMeta,
  generateAdminWorksheetFollowup,
  inferWorksheetMimeType,
  ingestAdminWorksheet,
  worksheetPrintPdfUrl,
} from '../utils/worksheets-api';
import type { ToastSender } from './PiggyBankCard';
import { WorksheetBlueprintPreview } from './WorksheetBlueprintPreview';
import { WorksheetFieldConfirm } from './WorksheetFieldConfirm';

interface WorksheetIngestTabProps {
  profileId: string;
  childName?: string;
  connected: boolean;
  onRefresh?: () => Promise<void>;
  onToast: ToastSender;
}

const STATUS_META: Record<
  WorksheetAdminDetail['worksheet']['status'],
  { label: string; pill: string }
> = {
  draft_confirm: { label: 'Confirm Boxes', pill: 'pill-amber' },
  saved_library: { label: 'Saved Library', pill: 'pill-slate' },
  queued_tomorrow: { label: 'Tomorrow', pill: 'pill-sky' },
  assigned: { label: 'Assigned', pill: 'pill-blue' },
  in_progress: { label: 'In Progress', pill: 'pill-sky' },
  submitted: { label: 'Submitted', pill: 'pill-amber' },
  approved: { label: 'Approved', pill: 'pill-emerald' },
};

export const WorksheetIngestTab: React.FC<WorksheetIngestTabProps> = ({
  profileId,
  childName = 'Explorer',
  connected,
  onRefresh,
  onToast,
}) => {
  const [worksheets, setWorksheets] = useState<WorksheetAdminDetail[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [previewThumbUrl, setPreviewThumbUrl] = useState<string | null>(null);
  const [activeDetail, setActiveDetail] = useState<WorksheetAdminDetail | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [generatingKey, setGeneratingKey] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const loadList = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    try {
      const res = await fetchAdminWorksheets(profileId);
      setWorksheets(res.worksheets);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not load worksheets');
    } finally {
      setLoading(false);
    }
  }, [profileId, onToast]);

  useEffect(() => {
    setActiveDetail(null);
    void loadList();
  }, [loadList]);

  useEffect(() => {
    return () => {
      if (previewThumbUrl) URL.revokeObjectURL(previewThumbUrl);
    };
  }, [previewThumbUrl]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!profileId) {
      onToast('error', 'Select an explorer profile first.');
      return;
    }

    const picked = Array.from(fileList);
    const first = picked[0];

    if (previewThumbUrl) URL.revokeObjectURL(previewThumbUrl);
    const isHeic =
      /heic|heif/i.test(first.type) || /\.(heic|heif)$/i.test(first.name);
    if (first.type.startsWith('image/') && !isHeic) {
      setPreviewThumbUrl(URL.createObjectURL(first));
    } else {
      setPreviewThumbUrl(null);
    }

    setUploading(true);
    setUploadProgress(18);
    const timer = window.setInterval(() => {
      setUploadProgress((p) => (p >= 88 ? p : p + 9));
    }, 260);

    try {
      const encodedFiles = await Promise.all(
        picked.map(async (file) => ({
          filename: file.name,
          mimeType: inferWorksheetMimeType(file),
          dataBase64: await readFileAsBase64(file),
        }))
      );
      setUploadProgress(64);

      const created = await ingestAdminWorksheet({
        profileId,
        filename: first.name,
        mimeType: encodedFiles[0].mimeType,
        files: encodedFiles,
        rewardCoins: 15,
      });

      setUploadProgress(100);
      setWorksheets((prev) => [
        created,
        ...prev.filter((item) => item.worksheet.id !== created.worksheet.id),
      ]);
      setActiveDetail(created);
      onToast(
        'success',
        `Detected ${created.worksheet.fields.length} fillable fields in "${created.worksheet.title}".`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Worksheet scan failed');
    } finally {
      window.clearInterval(timer);
      window.setTimeout(() => {
        setUploading(false);
        setUploadProgress(0);
      }, 220);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteAdminWorksheet(id);
      setWorksheets((prev) => prev.filter((item) => item.worksheet.id !== id));
      setConfirmDeleteId(null);
      onToast('info', 'Worksheet deleted.');
      await onRefresh?.();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not delete worksheet');
    } finally {
      setDeletingId(null);
    }
  };

  const handleQuickGenerate = async (worksheetId: string, mode: CanonicalFollowUpMode) => {
    const key = `${worksheetId}:${mode}`;
    setGeneratingKey(key);
    try {
      const created = await generateAdminWorksheetFollowup(worksheetId, { mode });
      setWorksheets((prev) => [
        created,
        ...prev.filter((item) => item.worksheet.id !== created.worksheet.id),
      ]);
      setActiveDetail(created);
      const tier = formatChallengeTierMeta(mode);
      onToast('success', `Generated ${tier.badge} blueprint: "${created.worksheet.title}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not generate worksheet version');
    } finally {
      setGeneratingKey(null);
    }
  };

  // Subview: Confirm Fillable PDF (Mock 25 Right) or Blueprint Preview (Mock 27 Right)
  if (activeDetail) {
    if (activeDetail.worksheet.sourceType === 'grokbot_generated' || activeDetail.blueprint) {
      return (
        <WorksheetBlueprintPreview
          detail={activeDetail}
          childName={childName}
          backLabel="Worksheets"
          connected={connected}
          onBack={() => setActiveDetail(null)}
          onAssigned={(updated) => {
            setWorksheets((prev) =>
              prev.map((item) => (item.worksheet.id === updated.worksheet.id ? updated : item))
            );
            void onRefresh?.();
          }}
          onToast={onToast}
        />
      );
    }

    return (
      <WorksheetFieldConfirm
        detail={activeDetail}
        backLabel="Today & School"
        connected={connected}
        onBack={() => setActiveDetail(null)}
        onUpdated={(updated) => {
          setActiveDetail(updated);
          setWorksheets((prev) =>
            prev.map((item) => (item.worksheet.id === updated.worksheet.id ? updated : item))
          );
        }}
        onAssigned={() => {
          void onRefresh?.();
        }}
        onToast={onToast}
      />
    );
  }

  return (
    <section
      className="ws-ingest-tab stack-col"
      data-testid="worksheet-ingest-tab"
      aria-label="Worksheets Capture and Library"
    >
      {/* Hidden File Inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        capture="environment"
        className="gw-sr-only"
        data-testid="ws-camera-input"
        onChange={(ev) => void handleFilesSelected(ev.target.files)}
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*,.heic,.heif,application/pdf"
        multiple
        className="gw-sr-only"
        data-testid="ws-upload-input"
        onChange={(ev) => void handleFilesSelected(ev.target.files)}
      />

      {/* Camera / Photo Scan Viewfinder Card (Mock 25 Left) */}
      <div
        className={`ws-scan-card ${uploading ? 'is-scanning' : ''}`}
        data-testid="ws-scan-card"
      >
        {/* Emerald Corner Alignment Reticles */}
        <span className="ws-reticle ws-reticle-tl" aria-hidden="true" />
        <span className="ws-reticle ws-reticle-tr" aria-hidden="true" />
        <span className="ws-reticle ws-reticle-bl" aria-hidden="true" />
        <span className="ws-reticle ws-reticle-br" aria-hidden="true" />

        {previewThumbUrl ? (
          <img
            src={previewThumbUrl}
            alt="Captured worksheet preview"
            className="ws-scan-thumb"
          />
        ) : (
          <div className="ws-scan-mockup" aria-hidden="true">
            <div className="ws-scan-sheet-card">
              <div className="ws-scan-sheet-meta">
                <span>Name: {childName}</span>
                <span>Date: _____</span>
              </div>
              <div className="ws-scan-sheet-title">Grade 1 Math: Bridging Ten</div>
              <div className="ws-scan-sheet-grid">
                <div className="ws-scan-sheet-eq">
                  <span>1. 8 + 5 =</span>
                  <span className="ws-scan-cyan-box" />
                </div>
                <div className="ws-scan-sheet-eq">
                  <span>2. 9 + 6 =</span>
                  <span className="ws-scan-cyan-box" />
                </div>
                <div className="ws-scan-sheet-eq">
                  <span>3. 7 + 4 =</span>
                  <span className="ws-scan-cyan-box" />
                </div>
                <div className="ws-scan-sheet-eq">
                  <span>4. 8 + 7 =</span>
                  <span className="ws-scan-cyan-box" />
                </div>
                <div className="ws-scan-sheet-eq">
                  <span>5. 9 + 3 =</span>
                  <span className="ws-scan-cyan-box" />
                </div>
                <div className="ws-scan-sheet-eq">
                  <span>6. 6 + 7 =</span>
                  <span className="ws-scan-cyan-box" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Emerald Scan Overlay Banner (Active while uploading/processing) */}
        {uploading ? (
          <div className="ws-scan-overlay" data-testid="ws-scan-progress-overlay" role="status" aria-live="polite">
            <div className="ws-scan-overlay-label">Auto-deskewing &amp; detecting blanks…</div>
            <div className="ws-scan-progress-track">
              <div
                className="ws-scan-progress-fill"
                style={{ width: `${Math.max(12, Math.min(100, uploadProgress))}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="ws-scan-idle-pill">
            <span>Snap any printed page · Compass turns blanks into fillable fields</span>
          </div>
        )}
      </div>

      {/* 2-Column Tactile Squircle Capture Grid (Mock 25 Left) */}
      <div className="ws-capture-grid">
        <button
          type="button"
          className="ws-capture-squircle ws-capture-emerald"
          data-testid="ws-snap-photo-btn"
          disabled={!connected || uploading}
          onClick={() => cameraInputRef.current?.click()}
        >
          <Camera size={22} />
          <span>Snap Worksheet Photo</span>
        </button>

        <button
          type="button"
          className="ws-capture-squircle ws-capture-surface"
          data-testid="ws-upload-file-btn"
          disabled={!connected || uploading}
          onClick={() => uploadInputRef.current?.click()}
        >
          <Upload size={22} />
          <span>Upload PDF or Image</span>
        </button>
      </div>

      {/* Existing Drafts & Assigned Worksheets Library */}
      <article className="panel-card" data-testid="ws-library-card">
        <div className="panel-head">
          <div className="panel-title-group">
            <FileText size={17} className="panel-icon" />
            <div>
              <h2 className="panel-title">{childName}&apos;s Worksheets</h2>
              <p className="panel-subtitle">
                Drafts waiting to confirm, assigned PDFs &amp; GrokBot follow-ups
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            disabled={loading}
            onClick={() => void loadList()}
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
            Refresh
          </button>
        </div>

        {loading && worksheets.length === 0 ? (
          <div className="empty-state">Loading worksheets…</div>
        ) : worksheets.length === 0 ? (
          <div className="empty-state">
            No worksheets yet. Snap a photo of a printed page or upload a PDF above to make it fillable.
          </div>
        ) : (
          <div className="ws-library-list">
            {worksheets.map((item) => {
              const ws = item.worksheet;
              const meta = STATUS_META[ws.status] ?? { label: ws.status, pill: 'pill-slate' };
              const isGrokbot = ws.sourceType === 'grokbot_generated';
              const tierMeta =
                ws.challengeMode && ws.challengeMode !== 'baseline'
                  ? formatChallengeTierMeta(ws.challengeMode)
                  : null;
              const wordBank = ws.wordBank ?? item.blueprint?.wordBank ?? [];
              const rowBusy = generatingKey !== null;
              return (
                <div
                  key={ws.id}
                  className="ws-library-row"
                  data-testid={`ws-library-item-${ws.id}`}
                >
                  <div className="ws-library-row-head">
                    <div className="ws-library-row-main">
                      <div className="ws-library-row-top">
                        <span className="row-primary-text">{ws.title}</span>
                        <span className={`pill-badge ${meta.pill}`}>{meta.label}</span>
                        {tierMeta && (
                          <span className={`pill-badge pill-${tierMeta.tone}`}>
                            {tierMeta.badge}
                          </span>
                        )}
                      </div>
                      <div className="ws-library-row-meta">
                        <span>{ws.subject} · Grade {ws.gradeBand}</span>
                        <span>· {ws.fields.length} fields</span>
                        <span>· +{ws.rewardCoins}c</span>
                        {isGrokbot && (
                          <span className="ws-inline-ai-tag">
                            <Sparkles size={11} /> GrokBot
                          </span>
                        )}
                        {ws.status === 'approved' && (
                          <span className="ws-inline-ok-tag">
                            <CheckCircle2 size={11} /> Graded
                          </span>
                        )}
                      </div>
                      {wordBank.length > 0 && (
                        <div
                          className="ws-wordbank-meta-pill"
                          data-testid={`ws-library-wordbank-${ws.id}`}
                        >
                          <BookOpen size={11} />
                          <span>
                            Word Bank ({wordBank.length}): {wordBank.join(', ')}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="ws-library-row-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        data-testid={`ws-open-detail-${ws.id}`}
                        onClick={() => setActiveDetail(item)}
                      >
                        {ws.status === 'draft_confirm' ? 'Confirm' : 'Inspect'}
                      </button>
                      <a
                        href={worksheetPrintPdfUrl(ws.id, true)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-ghost btn-xs"
                        title="Print PDF + Parent Answer Key"
                      >
                        <Printer size={13} />
                      </a>
                      {confirmDeleteId === ws.id ? (
                        <button
                          type="button"
                          className="btn btn-crimson btn-xs"
                          disabled={deletingId === ws.id}
                          onClick={() => void handleDelete(ws.id)}
                        >
                          {deletingId === ws.id ? '…' : 'Confirm'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-crimson-ghost btn-xs"
                          aria-label={`Delete ${ws.title}`}
                          onClick={() => setConfirmDeleteId(ws.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 3-Tier Quick-Generate Strip (available immediately on every worksheet row) */}
                  <div
                    className="ws-library-tier-strip"
                    data-testid={`ws-library-tier-strip-${ws.id}`}
                  >
                    <div className="ws-library-tier-label">
                      <Sparkles size={11} />
                      <span>Generate another version:</span>
                    </div>
                    <div className="ws-library-tier-grid">
                      {(['easier', 'same_challenge', 'harder'] as const).map((tierMode) => {
                        const info = formatChallengeTierMeta(tierMode);
                        const isThisBusy = generatingKey === `${ws.id}:${tierMode}`;
                        return (
                          <button
                            key={tierMode}
                            type="button"
                            className={`ws-tier-btn ws-tier-${info.tone}`}
                            data-testid={`ws-quick-gen-${ws.id}-${tierMode}`}
                            disabled={!connected || rowBusy}
                            onClick={() => void handleQuickGenerate(ws.id, tierMode)}
                          >
                            {isThisBusy ? 'Generating…' : info.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </article>
    </section>
  );
};
