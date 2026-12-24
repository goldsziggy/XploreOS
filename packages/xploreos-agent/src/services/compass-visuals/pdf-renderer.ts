/**
 * XploreOS Compass On-Demand PDF Compiler (`guide_pdf`, `coloring_pdf`, `practice_pdf`).
 *
 * Compiles crisp US Letter Daylight Ivory PDFs locally via `pdf-lib` + `sharp` in <250ms,
 * auto-saves them into the child's chrooted Desk (`School/Compass Guides/` or `School/Practice/`),
 * and generates a `.webp` page-1 preview thumbnail for Ask Compass chat cards.
 */
import { PDFDocument, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';
import {
  normalizeEducationSubjectSlug,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type WorksheetDocument,
} from '@xploreos/shared';
import type { SqlDb } from '../screen-time.js';
import { buildDeterministicPracticeBlueprint } from '../compass-directive-resolver.js';
import {
  COLOR_COBALT,
  COLOR_INK,
  COLOR_MUTED,
  COLOR_PAPER_BORDER,
  COLOR_SOFT_CARD,
  COLOR_WHITE,
  drawDaylightIvoryPage,
  renderBlueprintPreviewPng,
  toPdfSafeText,
} from '../worksheet-svg-primitives.js';
import type { WorksheetStoreService } from '../worksheet-store.js';
import type { CompassPdfDirective, CompassVisualDirective } from './parser.js';
import { renderCompassVisualSvg } from './svg-renderer.js';

const LETTER_W = 612;
const LETTER_H = 792;

function wrapLines(text: string, maxChars: number): string[] {
  const words = toPdfSafeText(text).split(' ').filter(Boolean);
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    if (!line) line = w;
    else if (line.length + 1 + w.length <= maxChars) line += ` ${w}`;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out.length > 0 ? out : [''];
}

function escXml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildGuidePreviewCardSvg(
  title: string,
  subtitle: string,
  steps: string[],
  visualSvgInner?: { svg: string; width: number; height: number }
): string {
  const W = 540;
  const H = 680;
  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#FAF7F0"/>`,
    `<rect x="16" y="16" width="${W - 32}" height="${H - 32}" rx="10" fill="#FAF7F0" stroke="#DFD6BE" stroke-width="2"/>`,
    `<text x="34" y="54" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" font-weight="bold" fill="#18181B">${escXml(title.slice(0, 44))}</text>`,
    `<text x="34" y="76" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="#52525B">${escXml(subtitle.slice(0, 68))}</text>`,
    `<line x1="34" y1="88" x2="${W - 34}" y2="88" stroke="#DFD6BE" stroke-width="1.4"/>`,
  ];

  let y = 104;
  if (visualSvgInner) {
    const innerBody = visualSvgInner.svg.replace(/^<svg\b[^>]*>/i, '').replace(/<\/svg>$/i, '');
    const boxW = W - 68;
    const boxH = Math.min(260, Math.round((boxW * visualSvgInner.height) / Math.max(1, visualSvgInner.width)));
    lines.push(
      `<svg x="34" y="${y}" width="${boxW}" height="${boxH}" viewBox="0 0 ${visualSvgInner.width} ${visualSvgInner.height}" preserveAspectRatio="xMidYMid meet">${innerBody}</svg>`
    );
    y += boxH + 22;
  }

  for (let i = 0; i < Math.min(steps.length, 4); i += 1) {
    const stepLines = wrapLines(steps[i], 52).slice(0, 2);
    const cardH = stepLines.length > 1 ? 56 : 44;
    if (y + cardH > H - 36) break;
    lines.push(`<rect x="34" y="${y}" width="${W - 68}" height="${cardH}" rx="8" fill="#F3EDE0" stroke="#DFD6BE" stroke-width="1.2"/>`);
    lines.push(`<circle cx="56" cy="${y + Math.round(cardH / 2)}" r="11" fill="#1D4ED8"/>`);
    lines.push(`<text x="56" y="${y + Math.round(cardH / 2) + 4}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="bold" fill="#FFFFFF">${i + 1}</text>`);
    if (stepLines.length === 1) {
      lines.push(`<text x="78" y="${y + 26}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12.5" fill="#18181B">${escXml(stepLines[0])}</text>`);
    } else {
      lines.push(`<text x="78" y="${y + 22}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="#18181B">${escXml(stepLines[0])}</text>`);
      lines.push(`<text x="78" y="${y + 40}" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" fill="#18181B">${escXml(stepLines[1])}</text>`);
    }
    y += cardH + 10;
  }

  lines.push('</svg>');
  return lines.join('\n');
}

export async function compileCompassGuideOrColoringPdf(
  directive: CompassPdfDirective,
  opts: { childName?: string } = {}
): Promise<{ pdfBytes: Uint8Array; previewWebp: Buffer; pageCount: number; artPng?: Buffer }> {
  const isColoring = directive.kind === 'coloring_pdf';
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(toPdfSafeText(directive.title));
  pdfDoc.setCreator('XploreOS Compass Visual PDF Studio');
  pdfDoc.setProducer('XploreOS');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const page = pdfDoc.addPage([LETTER_W, LETTER_H]);
  drawDaylightIvoryPage(page);

  const marginX = 44;
  const contentW = LETTER_W - marginX * 2;

  page.drawText(toPdfSafeText(directive.title), {
    x: marginX,
    y: LETTER_H - 60,
    size: 20,
    font: fontBold,
    color: COLOR_INK,
  });

  const subtitle =
    directive.subtitle ||
    (isColoring ? 'XploreOS Compass Coloring Sheet' : 'XploreOS Compass Visual Study Guide');
  const meta = opts.childName ? `${subtitle}  *  Explorer: ${opts.childName}` : subtitle;
  page.drawText(toPdfSafeText(meta), {
    x: marginX,
    y: LETTER_H - 80,
    size: 10.5,
    font: fontRegular,
    color: COLOR_MUTED,
  });

  page.drawLine({
    start: { x: marginX, y: LETTER_H - 92 },
    end: { x: LETTER_W - marginX, y: LETTER_H - 92 },
    thickness: 1.2,
    color: COLOR_PAPER_BORDER,
  });

  let cursorY = LETTER_H - 110;

  // Build visual diagram or coloring illustration PNG
  const visualDirective: CompassVisualDirective | undefined =
    directive.visual ??
    (directive.svgMarkup
      ? {
          kind: 'custom_svg',
          title: directive.title,
          style: isColoring ? 'coloring' : 'color',
          caption: directive.prompt || 'Color and add two details of your own!',
          svgMarkup: directive.svgMarkup,
        }
      : undefined);

  let renderedVisual: ReturnType<typeof renderCompassVisualSvg> | undefined;
  let artPng: Buffer | undefined;

  if (visualDirective) {
    renderedVisual = renderCompassVisualSvg(visualDirective);
    const highResPng = await sharp(Buffer.from(renderedVisual.svg))
      .png({ compressionLevel: 6 })
      .toBuffer();
    if (isColoring || renderedVisual.isArt) {
      artPng = highResPng;
    }
    const embedded = await pdfDoc.embedPng(highResPng);
    const maxDrawW = contentW;
    const maxDrawH = isColoring ? 460 : 280;
    const scale = Math.min(maxDrawW / renderedVisual.width, maxDrawH / renderedVisual.height);
    const drawW = renderedVisual.width * scale;
    const drawH = renderedVisual.height * scale;
    const drawX = marginX + (contentW - drawW) / 2;
    page.drawImage(embedded, {
      x: drawX,
      y: cursorY - drawH,
      width: drawW,
      height: drawH,
    });
    cursorY -= drawH + 22;
  }

  // Draw numbered steps or coloring prompt
  const steps =
    directive.steps && directive.steps.length > 0
      ? directive.steps
      : directive.prompt
        ? [directive.prompt]
        : [];

  if (steps.length > 0) {
    page.drawText(isColoring ? 'CREATIVE CHALLENGE' : 'STEP-BY-STEP GUIDE', {
      x: marginX,
      y: cursorY - 10,
      size: 10.5,
      font: fontBold,
      color: COLOR_COBALT,
    });
    cursorY -= 22;

    for (let i = 0; i < steps.length; i += 1) {
      const wrapped = wrapLines(steps[i], 76).slice(0, 2);
      const boxH = wrapped.length > 1 ? 42 : 30;
      if (cursorY - boxH < 90) break;
      page.drawRectangle({
        x: marginX,
        y: cursorY - boxH,
        width: contentW,
        height: boxH,
        color: COLOR_SOFT_CARD,
        borderColor: COLOR_PAPER_BORDER,
        borderWidth: 1,
      });
      page.drawText(`${i + 1}.`, {
        x: marginX + 12,
        y: cursorY - 19,
        size: 11.5,
        font: fontBold,
        color: COLOR_COBALT,
      });
      wrapped.forEach((line, lIdx) => {
        page.drawText(line, {
          x: marginX + 32,
          y: cursorY - 18 - lIdx * 13,
          size: 11,
          font: fontRegular,
          color: COLOR_INK,
        });
      });
      cursorY -= boxH + 10;
    }
  }

  // Open work / scratch box if space remains
  if (cursorY > 150) {
    const boxH = Math.min(140, cursorY - 64);
    page.drawRectangle({
      x: marginX,
      y: cursorY - boxH,
      width: contentW,
      height: boxH,
      color: COLOR_WHITE,
      borderColor: COLOR_PAPER_BORDER,
      borderWidth: 1.2,
    });
    page.drawText(isColoring ? 'ADD YOUR OWN BACKGROUND OR STORY CAPTION:' : 'TRY IT YOURSELF:', {
      x: marginX + 12,
      y: cursorY - 18,
      size: 9.5,
      font: fontBold,
      color: COLOR_MUTED,
    });
  }

  page.drawText('Created locally by Compass on XploreOS — Printable Daylight Ivory Edition', {
    x: marginX,
    y: 26,
    size: 8,
    font: fontRegular,
    color: COLOR_MUTED,
  });

  const pdfBytes = await pdfDoc.save();
  const previewSvg = buildGuidePreviewCardSvg(directive.title, subtitle, steps, renderedVisual);
  const previewWebp = await sharp(Buffer.from(previewSvg)).webp({ quality: 88 }).toBuffer();

  return { pdfBytes, previewWebp, pageCount: 1, ...(artPng ? { artPng } : {}) };
}

function resolveSkillSlugForTopic(subject: EducationSubjectSlug, topic?: string): string {
  const low = String(topic ?? '').toLowerCase();
  if (subject === 'math') {
    if (/make[- ]?10|ten[- ]?frame|addition\s+facts|bridge/i.test(low)) return 'make-10-facts';
    if (/subtract|minus/i.test(low)) return 'subtraction-within-20';
    if (/regroup|two[- ]?digit|base[- ]?ten/i.test(low)) return 'two-digit-regrouping';
    if (/fraction/i.test(low)) return 'fractions-intro';
    if (/clock|time/i.test(low)) return 'telling-time';
    return 'make-10-facts';
  }
  if (subject === 'reading_ela') return 'phonics-syllables';
  if (subject === 'science') return 'nature-inquiry';
  return 'general-practice';
}

export async function compileCompassPracticePdf(
  directive: CompassPdfDirective,
  deps: {
    sqlite: SqlDb;
    worksheetService: WorksheetStoreService;
    childId: string;
    childName?: string;
    defaultGradeBand?: EducationGradeBand;
  }
): Promise<{ worksheet: WorksheetDocument; previewWebp: Buffer }> {
  const subject: EducationSubjectSlug = normalizeEducationSubjectSlug(directive.subject ?? 'math');
  const gradeBand: EducationGradeBand = directive.gradeBand ?? deps.defaultGradeBand ?? '1';
  const itemCount: 5 | 10 = directive.count === 10 ? 10 : 5;

  const { blueprint, envelope } = buildDeterministicPracticeBlueprint(deps.sqlite, {
    childId: deps.childId,
    gradeBand,
    subject,
    skillSlug: resolveSkillSlugForTopic(subject, directive.topic),
    funTwist: directive.funTwist,
    itemCount,
  });

  const titledBlueprint = {
    ...blueprint,
    title: directive.title ? directive.title.slice(0, 72) : blueprint.title,
  };

  const worksheet = await deps.worksheetService.createKidPracticeWorksheet({
    childId: deps.childId,
    blueprint: titledBlueprint,
    extractionEngine: 'blueprint',
    childName: deps.childName,
    appliedCompassRulesSummary: envelope.layer1ParentAuthority.appliedRulesSummary,
  });

  const pngBuf = await renderBlueprintPreviewPng(titledBlueprint, 0, {
    childName: deps.childName,
    width: 680,
    height: 880,
  });
  const previewWebp = await sharp(pngBuf)
    .resize({ width: 520, withoutEnlargement: true })
    .webp({ quality: 86 })
    .toBuffer();

  return { worksheet, previewWebp };
}
