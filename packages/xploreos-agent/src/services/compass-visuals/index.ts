/**
 * XploreOS Compass Visual & PDF Artifact Materializer.
 *
 * Orchestrates:
 * 1. Parsing ```xplore-visual``` and ```xplore-pdf``` blocks from Compass replies
 * 2. Smart deterministic auto-enrichment for "show me 9+8", "how do I spell ...", and PDF requests
 * 3. Local SVG -> WebP rasterization into `/media/grokbot/`
 * 4. Auto-saving generated drawings/diagrams into `Desk/My Art/Compass/` and PDFs into `Desk/School/`
 * 5. Compiling fillable practice sheets via `WorksheetStoreService` (zero answer-key leakage)
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { EducationGradeBand, GrokbotAttachment, ShellWsEvent } from '@xploreos/shared';
import type { ChrootedDeskFs } from '../desk-fs.js';
import type { SqlDb } from '../screen-time.js';
import type { WorksheetStoreService } from '../worksheet-store.js';
import {
  extractCompassDirectives,
  inferAutoCompassArtifacts,
  stripCompassArtifactBlocks,
  splitWordIntoSyllables,
  extractSpellingTargetWord,
  parseSpokenOrDigitArithmetic,
} from './parser.js';
import { compileCompassGuideOrColoringPdf, compileCompassPracticePdf } from './pdf-renderer.js';
import { renderCompassVisualSvg, sanitizeCompassSvg } from './svg-renderer.js';
import { buildContextualTutorReplies } from './tutor-replies.js';

export {
  buildContextualTutorReplies,
  extractCompassDirectives,
  stripCompassArtifactBlocks,
  sanitizeCompassSvg,
  splitWordIntoSyllables,
  extractSpellingTargetWord,
  parseSpokenOrDigitArithmetic,
};

function slugifyFileStem(raw: string, fallback: string): string {
  const clean = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9._ -]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return clean || fallback;
}

export interface MaterializeCompassArtifactsDeps {
  mediaDir: string;
  deskFs?: ChrootedDeskFs;
  sqlite?: SqlDb;
  worksheetService?: WorksheetStoreService;
  broadcastShellEvent?: (event: ShellWsEvent) => void;
  getChildFirstName?: (profileId: string) => string | undefined;
  getChildDefaultGrade?: (profileId: string) => EducationGradeBand | undefined;
}

export interface MaterializeCompassArtifactsInput {
  profileId: string;
  userText: string;
  rawBotText: string;
  autoEnrich?: boolean;
}

export interface MaterializeCompassArtifactsResult {
  cleanText: string;
  attachments: GrokbotAttachment[];
}

export async function materializeCompassArtifacts(
  input: MaterializeCompassArtifactsInput,
  deps: MaterializeCompassArtifactsDeps
): Promise<MaterializeCompassArtifactsResult> {
  const extracted = extractCompassDirectives(input.rawBotText);
  const resolved =
    input.autoEnrich !== false
      ? inferAutoCompassArtifacts(input.userText, extracted.visuals, extracted.pdfs)
      : { visuals: extracted.visuals, pdfs: extracted.pdfs };

  const attachments: GrokbotAttachment[] = [];
  if (resolved.visuals.length === 0 && resolved.pdfs.length === 0) {
    return { cleanText: extracted.cleanText, attachments };
  }

  await fs.mkdir(deps.mediaDir, { recursive: true });
  const childName = deps.getChildFirstName?.(input.profileId);
  let mutatedDesk = false;

  // 1. Render inline visual diagrams & custom vector drawings
  for (const visual of resolved.visuals) {
    try {
      const rendered = renderCompassVisualSvg(visual);
      const svgBuf = Buffer.from(rendered.svg, 'utf8');
      const webpFilename = `${crypto.randomUUID()}.webp`;
      const webpPath = path.join(deps.mediaDir, webpFilename);
      await sharp(svgBuf).webp({ quality: 90 }).toFile(webpPath);

      let deskPath: string | undefined;
      if (deps.deskFs && visual.autoSaveToArt !== false) {
        try {
          const pngBuf = await sharp(svgBuf).png({ compressionLevel: 6 }).toBuffer();
          const stem = slugifyFileStem(rendered.title, 'Compass_Visual');
          const savedName = await deps.deskFs.savePngBuffer('My Art', stem, pngBuf, 'Compass', input.profileId);
          deskPath = `My Art/Compass/${savedName}`;
          mutatedDesk = true;
        } catch {
          // Best-effort Desk save; never drop the chat diagram
        }
      }

      attachments.push({
        type: 'image',
        kind: rendered.isArt ? 'illustration' : 'diagram',
        filename: `${slugifyFileStem(rendered.title, 'compass_visual')}.webp`,
        localUrl: `/media/grokbot/${webpFilename}`,
        caption: rendered.title,
        ...(deskPath ? { deskPath } : {}),
      });
    } catch {
      // Skip malformed visual directive gracefully
    }
  }

  // 2. Compile on-demand PDFs (Guides, Coloring Sheets & Fillable Practice Worksheets)
  for (const pdfDir of resolved.pdfs) {
    try {
      if (pdfDir.kind === 'practice_pdf' && deps.sqlite && deps.worksheetService) {
        const compiled = await compileCompassPracticePdf(pdfDir, {
          sqlite: deps.sqlite,
          worksheetService: deps.worksheetService,
          childId: input.profileId,
          childName,
          defaultGradeBand: deps.getChildDefaultGrade?.(input.profileId) ?? '1',
        });
        const previewFilename = `${crypto.randomUUID()}.webp`;
        await fs.writeFile(path.join(deps.mediaDir, previewFilename), compiled.previewWebp);
        mutatedDesk = true;
        attachments.push({
          type: 'pdf',
          kind: 'practice_pdf',
          filename: path.basename(compiled.worksheet.deskRelativePath || `${slugifyFileStem(pdfDir.title, 'Practice')}.pdf`),
          localUrl: `/api/kid/worksheets/${encodeURIComponent(compiled.worksheet.id)}/pdf`,
          previewUrl: `/media/grokbot/${previewFilename}`,
          caption: compiled.worksheet.title,
          worksheetId: compiled.worksheet.id,
          deskPath: compiled.worksheet.deskRelativePath,
          pageCount: compiled.worksheet.pageCount || 1,
        });
        continue;
      }

      // Guide PDF or Coloring PDF (1-page Daylight Ivory US Letter PDF)
      const compiled = await compileCompassGuideOrColoringPdf(pdfDir, { childName });
      const previewFilename = `${crypto.randomUUID()}.webp`;
      await fs.writeFile(path.join(deps.mediaDir, previewFilename), compiled.previewWebp);

      let deskPath: string | undefined;
      let pdfUrl = '';
      const stem = slugifyFileStem(pdfDir.title, 'Compass_Guide');

      if (deps.deskFs) {
        const savedPdf = await deps.deskFs.savePdfBuffer(
          'School',
          `${stem}.pdf`,
          compiled.pdfBytes,
          'Compass Guides',
          input.profileId
        );
        deskPath = savedPdf.deskRelativePath;
        const q = new URLSearchParams({
          folder: 'School',
          subpath: 'Compass Guides',
          name: savedPdf.filename,
        });
        pdfUrl = `/api/kid/files/binary?${q.toString()}`;
        mutatedDesk = true;

        if (compiled.artPng) {
          await deps.deskFs
            .savePngBuffer('My Art', stem, compiled.artPng, 'Compass', input.profileId)
            .catch(() => {});
        }
      } else {
        const pdfFilename = `${crypto.randomUUID()}.pdf`;
        await fs.writeFile(path.join(deps.mediaDir, pdfFilename), compiled.pdfBytes);
        pdfUrl = `/media/grokbot/${pdfFilename}`;
      }

      attachments.push({
        type: 'pdf',
        kind: pdfDir.kind === 'coloring_pdf' ? 'coloring_pdf' : 'guide_pdf',
        filename: `${stem}.pdf`,
        localUrl: pdfUrl,
        previewUrl: `/media/grokbot/${previewFilename}`,
        caption: pdfDir.title,
        ...(deskPath ? { deskPath } : {}),
        pageCount: compiled.pageCount,
      });
    } catch {
      // Skip PDF failure gracefully so chat reply still delivers cleanly
    }
  }

  if (mutatedDesk) {
    deps.broadcastShellEvent?.({ type: 'FILES_UPDATED', folder: 'My Art' });
  }

  return {
    cleanText: extracted.cleanText,
    attachments,
  };
}
