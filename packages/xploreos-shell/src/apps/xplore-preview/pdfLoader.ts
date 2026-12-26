import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import type { WorksheetDocument, WorksheetFieldSpec } from '@xploreos/shared';
import { AGENT_HTTP, agentFetch } from '../../utils/api';
import type { PreviewDocumentLoadResult, XplorePreviewTarget } from './types';

function destroyPdfDocAndTask(
  doc: (PDFDocumentProxy & { destroy?: () => Promise<void> }) | null,
  task: PDFDocumentLoadingTask | null
): void {
  if (doc) {
    void Promise.resolve(doc.cleanup?.()).catch(() => {});
    if (typeof doc.destroy === 'function') {
      void Promise.resolve(doc.destroy()).catch(() => {});
    } else if (doc.loadingTask && doc.loadingTask !== task) {
      void Promise.resolve(doc.loadingTask.destroy()).catch(() => {});
    }
  }
  if (task) {
    void Promise.resolve(task.destroy()).catch(() => {});
  }
}
// CRITICAL AIR-GAP RULE: strictly local loopback worker, ZERO CDN URLs!
pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';

export async function extractPdfAcroFormFields(pdfDoc: PDFDocumentProxy): Promise<WorksheetFieldSpec[]> {
  const extracted: WorksheetFieldSpec[] = [];
  let globalIdx = 1;

  for (let p = 0; p < pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p + 1);
    try {
      const vp = page.getViewport({ scale: 1 });
      const annotations = (await page.getAnnotations()) as Array<Record<string, unknown>>;

      const radioGroups = new Map<
        string,
        Array<{ value: string; label: string; rectPct: { x: number; y: number; w: number; h: number } }>
      >();
      const pageFields: WorksheetFieldSpec[] = [];

      for (const annot of annotations) {
        if (annot.subtype !== 'Widget') continue;
        const rect = annot.rect as number[] | undefined;
        if (!Array.isArray(rect) || rect.length < 4) continue;

        const [vx1, vy1] = vp.convertToViewportPoint(rect[0], rect[1]) as [number, number];
        const [vx2, vy2] = vp.convertToViewportPoint(rect[2], rect[3]) as [number, number];
        const x = Math.max(0, Math.min(1, Math.min(vx1, vx2) / vp.width));
        const y = Math.max(0, Math.min(1, Math.min(vy1, vy2) / vp.height));
        const w = Math.max(0.015, Math.min(1 - x, Math.abs(vx2 - vx1) / vp.width));
        const h = Math.max(0.015, Math.min(1 - y, Math.abs(vy2 - vy1) / vp.height));

        const fieldType = String(annot.fieldType ?? 'Tx');
        const fieldName = String(annot.fieldName ?? annot.id ?? `field_${p}_${globalIdx}`);
        const altText = String(annot.alternativeText ?? fieldName);

        if (fieldType === 'Btn') {
          const isRadio = Boolean(annot.radioButton);
          if (isRadio) {
            const val = String(annot.buttonValue ?? `opt_${(radioGroups.get(fieldName)?.length ?? 0) + 1}`);
            const list = radioGroups.get(fieldName) ?? [];
            list.push({ value: val, label: altText || val, rectPct: { x, y, w, h } });
            radioGroups.set(fieldName, list);
            continue;
          }
          pageFields.push({
            id: fieldName,
            index: globalIdx++,
            page: p,
            kind: 'choice_bubble',
            rectPct: { x, y, w, h },
            promptSummary: altText,
            choiceOptions: [{ value: 'checked', label: altText, rectPct: { x, y, w, h } }],
            tabOrder: 0,
          });
          continue;
        }

        const isMulti = Boolean(annot.multiLine);
        const kind: WorksheetFieldSpec['kind'] = isMulti
          ? 'multiline_notes'
          : w < 0.048 && h < 0.048
            ? 'carry_box'
            : w < 0.14
              ? 'number_box'
              : 'text_line';

        pageFields.push({
          id: fieldName,
          index: globalIdx++,
          page: p,
          kind,
          rectPct: { x, y, w, h },
          promptSummary: altText,
          maxLength: typeof annot.maxLen === 'number' && annot.maxLen > 0 ? annot.maxLen : undefined,
          tabOrder: 0,
        });
      }

      radioGroups.forEach((options, groupName) => {
        const xs = options.map((o) => o.rectPct.x);
        const ys = options.map((o) => o.rectPct.y);
        const x2s = options.map((o) => o.rectPct.x + o.rectPct.w);
        const y2s = options.map((o) => o.rectPct.y + o.rectPct.h);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        pageFields.push({
          id: groupName,
          index: globalIdx++,
          page: p,
          kind: 'choice_bubble',
          rectPct: {
            x: minX,
            y: minY,
            w: Math.max(0.04, Math.max(...x2s) - minX),
            h: Math.max(0.03, Math.max(...y2s) - minY),
          },
          promptSummary: groupName,
          choiceOptions: options,
          tabOrder: 0,
        });
      });

      pageFields.sort((a, b) => {
        const rowDiff = Math.round(a.rectPct.y / 0.03) - Math.round(b.rectPct.y / 0.03);
        if (rowDiff !== 0) return rowDiff;
        return a.rectPct.x - b.rectPct.x;
      });

      extracted.push(...pageFields);
    } finally {
      try {
        page.cleanup();
      } catch {}
    }
  }

  return extracted.map((f, idx) => ({ ...f, index: idx + 1, tabOrder: idx }));
}

export async function fetchPreviewDocumentBytes(req: XplorePreviewTarget | null): Promise<PreviewDocumentLoadResult> {
  let resolvedWorksheet: WorksheetDocument | null = null;
  let pdfBytes: Uint8Array | null = null;
  let filename = req?.title || '';
  let availableWorksheets: WorksheetDocument[] | undefined;

  if (req?.worksheetId) {
    const wsRes = await agentFetch(`${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(req.worksheetId)}`);
    if (wsRes.ok) {
      const json = (await wsRes.json()) as { worksheet?: WorksheetDocument };
      resolvedWorksheet = json.worksheet ?? null;
    }
    if (resolvedWorksheet) {
      filename = resolvedWorksheet.deskRelativePath.split('/').pop() || `${resolvedWorksheet.title}.pdf`;
      const pdfRes = await agentFetch(`${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(resolvedWorksheet.id)}/pdf`);
      if (pdfRes.ok) pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
    }
  } else if (req?.fileEntry || req?.deskPath) {
    const entry = req.fileEntry;
    const relPath =
      req.deskPath ||
      (entry ? `${entry.folder}/${entry.subpath ? `${entry.subpath}/` : ''}${entry.name}` : '');
    filename = entry?.name || relPath.split('/').pop() || 'Document.pdf';

    if (relPath) {
      try {
        const lookupRes = await agentFetch(`${AGENT_HTTP}/api/kid/worksheets/by-path?path=${encodeURIComponent(relPath)}`);
        if (lookupRes.ok) {
          const json = (await lookupRes.json()) as { worksheet?: WorksheetDocument | null };
          resolvedWorksheet = json.worksheet ?? null;
        }
      } catch {
        // Arbitrary PDF without worksheet metadata
      }
    }

    if (resolvedWorksheet) {
      const pdfRes = await agentFetch(`${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(resolvedWorksheet.id)}/pdf`);
      if (pdfRes.ok) pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
    }

    if (!pdfBytes && entry) {
      const params = new URLSearchParams({
        folder: entry.folder,
        name: entry.name,
        subpath: entry.subpath ?? '',
      });
      const binRes = await agentFetch(`${AGENT_HTTP}/api/kid/files/binary?${params.toString()}`);
      if (binRes.ok) pdfBytes = new Uint8Array(await binRes.arrayBuffer());
    } else if (!pdfBytes && relPath) {
      const parts = relPath.split('/').filter(Boolean);
      if (parts.length >= 2) {
        const folder = parts[0];
        const name = parts[parts.length - 1];
        const subpath = parts.slice(1, -1).join('/');
        const params = new URLSearchParams({ folder, name, subpath });
        const binRes = await agentFetch(`${AGENT_HTTP}/api/kid/files/binary?${params.toString()}`);
        if (binRes.ok) pdfBytes = new Uint8Array(await binRes.arrayBuffer());
      }
    }
  } else {
    const listRes = await agentFetch(`${AGENT_HTTP}/api/kid/worksheets`);
    if (listRes.ok) {
      const json = (await listRes.json()) as { worksheets?: WorksheetDocument[] };
      const list = Array.isArray(json.worksheets) ? json.worksheets : [];
      availableWorksheets = list;
      const firstActive = list.find((w) => w.status === 'in_progress' || w.status === 'assigned') ?? list[0] ?? null;
      if (firstActive) {
        resolvedWorksheet = firstActive;
        filename = firstActive.deskRelativePath.split('/').pop() || `${firstActive.title}.pdf`;
        const pdfRes = await agentFetch(`${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(firstActive.id)}/pdf`);
        if (pdfRes.ok) pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
      }
    }
  }

  return { worksheet: resolvedWorksheet, pdfBytes, filename, availableWorksheets };
}

export function findNextWorksheetField(
  allFields: WorksheetFieldSpec[],
  pageFields: WorksheetFieldSpec[],
  currentField: WorksheetFieldSpec,
  dir: 'next' | 'prev' | 'up' | 'down' | 'left' | 'right'
): WorksheetFieldSpec | null {
  if (allFields.length === 0) return null;
  if (dir === 'next' || dir === 'prev') {
    const curIdx = allFields.findIndex((f) => f.id === currentField.id);
    if (curIdx < 0) return null;
    return allFields[(curIdx + (dir === 'next' ? 1 : -1) + allFields.length) % allFields.length];
  }
  const cx = currentField.rectPct.x + currentField.rectPct.w / 2;
  const cy = currentField.rectPct.y + currentField.rectPct.h / 2;
  let best: WorksheetFieldSpec | null = null;
  let bestScore = Infinity;
  for (const candidate of pageFields) {
    if (candidate.id === currentField.id) continue;
    const dx = candidate.rectPct.x + candidate.rectPct.w / 2 - cx;
    const dy = candidate.rectPct.y + candidate.rectPct.h / 2 - cy;
    if (dir === 'up' && dy >= -0.01) continue;
    if (dir === 'down' && dy <= 0.01) continue;
    if (dir === 'left' && dx >= -0.01) continue;
    if (dir === 'right' && dx <= 0.01) continue;
    const primary = dir === 'up' || dir === 'down' ? Math.abs(dy) : Math.abs(dx);
    const perp = dir === 'up' || dir === 'down' ? Math.abs(dx) : Math.abs(dy);
    const score = primary + perp * 2.4;
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

export function usePreviewDocumentLoader(opts: {
  target: XplorePreviewTarget | null;
  refreshNonce: number;
  clearTimers: () => void;
  onLoaded: (payload: {
    loadedDoc: PDFDocumentProxy;
    worksheet: WorksheetDocument | null;
    filename: string;
    extractedFields: WorksheetFieldSpec[];
  }) => void;
}) {
  const { target, refreshNonce, clearTimers, onLoaded } = opts;
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [availableWorksheets, setAvailableWorksheets] = useState<WorksheetDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const loadSeqRef = useRef(0);
  const unmountedRef = useRef(false);
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      loadSeqRef.current += 1;
      const doc = pdfDocRef.current;
      const task = loadingTaskRef.current;
      pdfDocRef.current = null;
      loadingTaskRef.current = null;
      destroyPdfDocAndTask(doc, task);
    };
  }, []);

  const loadTargetDocument = useCallback(
    async (req: XplorePreviewTarget | null) => {
      const seq = ++loadSeqRef.current;
      const isStale = () => unmountedRef.current || seq !== loadSeqRef.current;
      setLoading(true);
      setLoadError(null);
      try {
        const result = await fetchPreviewDocumentBytes(req);
        if (isStale()) return;
        if (result.availableWorksheets) {
          setAvailableWorksheets(result.availableWorksheets);
          if (!result.pdfBytes && !req) return;
        }
        if (!result.pdfBytes) {
          setLoadError(
            result.filename
              ? `Could not load "${result.filename}" from this XploreOS device yet.`
              : 'No worksheet PDF is open yet. Pick a PDF from School or Finder!'
          );
          return;
        }
        clearTimers();
        const prevDoc = pdfDocRef.current;
        const prevTask = loadingTaskRef.current;
        pdfDocRef.current = null;
        loadingTaskRef.current = null;
        destroyPdfDocAndTask(prevDoc, prevTask);
        setPdfDoc(null);
        const loadingTask = pdfjsLib.getDocument({ data: result.pdfBytes });
        loadingTaskRef.current = loadingTask;
        const loadedDoc = await loadingTask.promise;
        if (isStale()) {
          if (loadingTaskRef.current === loadingTask) loadingTaskRef.current = null;
          destroyPdfDocAndTask(loadedDoc, loadingTask);
          return;
        }
        pdfDocRef.current = loadedDoc;
        const extractedFields =
          !result.worksheet || result.worksheet.fields.length === 0
            ? await extractPdfAcroFormFields(loadedDoc)
            : [];
        if (isStale()) {
          if (pdfDocRef.current === loadedDoc) pdfDocRef.current = null;
          if (loadingTaskRef.current === loadingTask) loadingTaskRef.current = null;
          destroyPdfDocAndTask(loadedDoc, loadingTask);
          return;
        }
        setPdfDoc(loadedDoc);
        onLoadedRef.current({
          loadedDoc,
          worksheet: result.worksheet,
          filename: result.filename,
          extractedFields,
        });
      } catch (err) {
        if (!isStale()) {
          setLoadError(err instanceof Error ? err.message : 'Could not open this PDF document.');
        }
      } finally {
        if (!isStale()) setLoading(false);
      }
    },
    [clearTimers]
  );

  useEffect(() => {
    void loadTargetDocument(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.nonce, target?.worksheetId, target?.deskPath, target?.fileEntry?.name, refreshNonce]);

  return { pdfDoc, availableWorksheets, loading, loadError, loadTargetDocument };
}
