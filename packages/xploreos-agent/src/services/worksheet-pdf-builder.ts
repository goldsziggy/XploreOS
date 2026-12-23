/**
 * XploreOS v0.8 — Fillable AcroForm PDF Compiler, Vector Blueprint Renderer,
 * Printable Answer-Key Builder & Adaptive Follow-Up Blueprint Generator.
 *
 * SECURITY INVARIANT:
 * Student fillable PDFs NEVER contain answer keys in PDF metadata (title, subject,
 * author, keywords), form field default values, or hidden annotations.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFForm, type PDFPage } from 'pdf-lib';
import {
  WorksheetBlueprintSchema,
  WorksheetVisualDiagramSpecSchema,
  normalizeFollowUpMode,
  type AgeTheme,
  type CanonicalFollowUpMode,
  type WorksheetAnswerKeyEntry,
  type WorksheetAttemptSummary,
  type WorksheetBlueprint,
  type WorksheetBlueprintItem,
  type WorksheetChoiceOption,
  type WorksheetDocument,
  type WorksheetFieldSpec,
  type WorksheetFollowUpMode,
  type WorksheetGradeBand,
} from '@xploreos/shared';
import {
  COLOR_AMBER,
  COLOR_COBALT,
  COLOR_INK,
  COLOR_MUTED,
  COLOR_PAPER_BORDER,
  COLOR_SOFT_CARD,
  COLOR_WHITE,
  drawDaylightIvoryPage,
  drawSimpleSanitizedSvg,
  drawStateMapCallouts,
  drawVisualDiagramSpec,
  estimateVisualDiagramHeight,
  renderBlueprintPreviewPng,
  toPdfSafeText,
  type StateMapCalloutRect,
} from './worksheet-svg-primitives.js';

export const LETTER_WIDTH_PT = 612;
export const LETTER_HEIGHT_PT = 792;

function isJpegBuffer(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

async function atomicWriteFile(filePath: string, data: Uint8Array | Buffer): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${crypto.randomBytes(3).toString('hex')}`;
  await fs.writeFile(tmpPath, data);
  await fs.rename(tmpPath, filePath);
}

function addAcroFormFieldWidget(
  form: PDFForm,
  page: PDFPage,
  field: WorksheetFieldSpec,
  font: PDFFont,
  savedValue?: string
): void {
  const { width: pageW, height: pageH } = page.getSize();
  const fieldName = `field_${field.id}`;

  if (field.kind === 'choice_bubble' && field.choiceOptions && field.choiceOptions.length > 0) {
    const radio = form.createRadioGroup(fieldName);
    for (const opt of field.choiceOptions) {
      const rx = Math.max(2, opt.rectPct.x * pageW);
      const rw = Math.max(10, opt.rectPct.w * pageW);
      const rh = Math.max(10, opt.rectPct.h * pageH);
      const ry = Math.max(2, (1 - opt.rectPct.y - opt.rectPct.h) * pageH);
      radio.addOptionToPage(opt.value, page, {
        x: rx,
        y: ry,
        width: rw,
        height: rh,
        backgroundColor: rgb(0.95, 0.97, 1),
        borderColor: COLOR_COBALT,
        borderWidth: 1.2,
        textColor: COLOR_COBALT,
      });
    }
    if (savedValue && field.choiceOptions.some((o) => o.value === savedValue)) {
      try {
        radio.select(savedValue);
      } catch {
        // Ignore unmatched saved option
      }
    }
    return;
  }

  const xPt = Math.max(2, field.rectPct.x * pageW);
  const wPt = Math.max(16, field.rectPct.w * pageW);
  const hPt = Math.max(14, field.rectPct.h * pageH);
  const yPt = Math.max(2, (1 - field.rectPct.y - field.rectPct.h) * pageH);

  const textField = form.createTextField(fieldName);
  if (field.kind === 'multiline_notes') {
    textField.enableMultiline();
  }
  if (field.maxLength && field.maxLength > 0) {
    textField.setMaxLength(field.maxLength);
  }

  const isCarry = field.kind === 'carry_box';
  textField.addToPage(page, {
    x: xPt,
    y: yPt,
    width: wPt,
    height: hPt,
    backgroundColor: isCarry ? rgb(1, 0.975, 0.89) : rgb(0.955, 0.975, 1),
    borderColor: isCarry ? COLOR_AMBER : COLOR_COBALT,
    borderWidth: isCarry ? 1 : 1.1,
    textColor: COLOR_INK,
    font,
  });

  const fontSize = isCarry
    ? Math.max(9, Math.min(13, hPt * 0.65))
    : field.kind === 'multiline_notes'
      ? 11
      : Math.max(10, Math.min(16, hPt * 0.62));
  try {
    textField.setFontSize(fontSize);
  } catch {
    // Fallback to PDF auto-size if unsupported
  }
  if (typeof savedValue === 'string' && savedValue.length > 0) {
    textField.setText(toPdfSafeText(savedValue));
  }
}

export interface CompileIngestedWorksheetPdfInput {
  cleanedPageBuffers: Buffer[];
  fields: WorksheetFieldSpec[];
  savedValues?: Record<string, string>;
  outputPdfPath?: string;
  title?: string;
}

/**
 * Compiles cleaned camera/scanned worksheet page images + `WorksheetFieldSpec[]` into
 * a US Letter (`612 x 792 pt`) fillable AcroForm PDF with ZERO embedded answer keys.
 */
export async function compileIngestedWorksheetPdf(
  input: CompileIngestedWorksheetPdfInput
): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(toPdfSafeText(input.title ?? 'XploreOS Worksheet'));
  pdfDoc.setCreator('XploreOS Fillable Worksheet Engine');
  pdfDoc.setProducer('XploreOS');
  // Strictly NEVER set subject/keywords/author to anything carrying answer keys

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages: PDFPage[] = [];

  const buffers = input.cleanedPageBuffers.length > 0 ? input.cleanedPageBuffers : [];
  if (buffers.length === 0) {
    const blankPage = pdfDoc.addPage([LETTER_WIDTH_PT, LETTER_HEIGHT_PT]);
    drawDaylightIvoryPage(blankPage);
    pages.push(blankPage);
  } else {
    for (const buf of buffers) {
      const page = pdfDoc.addPage([LETTER_WIDTH_PT, LETTER_HEIGHT_PT]);
      const embedded = isJpegBuffer(buf)
        ? await pdfDoc.embedJpg(buf)
        : await pdfDoc.embedPng(buf);
      page.drawImage(embedded, {
        x: 0,
        y: 0,
        width: LETTER_WIDTH_PT,
        height: LETTER_HEIGHT_PT,
      });
      pages.push(page);
    }
  }

  const form = pdfDoc.getForm();
  const saved = input.savedValues ?? {};
  const sortedFields = [...input.fields].sort((a, b) => a.tabOrder - b.tabOrder);
  for (const field of sortedFields) {
    const targetPage = pages[Math.max(0, Math.min(pages.length - 1, field.page))];
    addAcroFormFieldWidget(form, targetPage, field, font, saved[field.id]);
  }

  try {
    form.updateFieldAppearances(font);
  } catch {
    // Some radio/empty widgets update cleanly on viewer render
  }

  const pdfBytes = await pdfDoc.save();
  if (input.outputPdfPath) {
    await atomicWriteFile(input.outputPdfPath, pdfBytes);
  }
  return { pdfBytes, pageCount: pages.length };
}

/**
 * Loads an existing fillable `.pdf`, populates AcroForm text/radio values from `savedValues`,
 * updates appearances, and atomically writes back to `pdfPath`.
 */
export async function updatePdfFormValues(
  pdfPath: string,
  fields: WorksheetFieldSpec[],
  savedValues: Record<string, string>
): Promise<Uint8Array> {
  const existing = await fs.readFile(pdfPath);
  const pdfDoc = await PDFDocument.load(existing, { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const form = pdfDoc.getForm();

  for (const field of fields) {
    const fieldName = `field_${field.id}`;
    const rawVal = savedValues[field.id];
    const value = typeof rawVal === 'string' ? rawVal : '';

    if (field.kind === 'choice_bubble') {
      try {
        const radio = form.getRadioGroup(fieldName);
        if (value && radio.getOptions().includes(value)) {
          radio.select(value);
        } else if (!value) {
          radio.clear();
        }
      } catch {
        // Fallback if PDF came from external AcroForm without radio group
        try {
          const tf = form.getTextField(fieldName);
          tf.setText(toPdfSafeText(value));
        } catch {
          // Ignore missing widget
        }
      }
      continue;
    }

    try {
      const tf = form.getTextField(fieldName);
      tf.setText(toPdfSafeText(value));
    } catch {
      // Also try raw field.id in case PDF originated from an uploaded AcroForm
      try {
        const tf = form.getTextField(field.id);
        tf.setText(toPdfSafeText(value));
      } catch {
        // Ignore missing widget
      }
    }
  }

  try {
    form.updateFieldAppearances(font);
  } catch {
    // Non-fatal
  }

  const updatedBytes = await pdfDoc.save();
  await atomicWriteFile(pdfPath, updatedBytes);
  return updatedBytes;
}

// ============================================================================
// Vector Blueprint -> Daylight Ivory Fillable PDF Compiler
// ============================================================================

function wrapTextLines(text: string, maxCharsPerLine: number): string[] {
  const words = toPdfSafeText(text).split(' ').filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxCharsPerLine) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

export interface CompileBlueprintWorksheetPdfInput {
  blueprint: WorksheetBlueprint;
  childName?: string;
  outputPdfPath?: string;
  pagePreviewDir?: string;
}

export interface CompileBlueprintWorksheetPdfResult {
  pdfBytes: Uint8Array;
  pageCount: number;
  fields: WorksheetFieldSpec[];
  answerKey: WorksheetAnswerKeyEntry[];
  wordBank?: string[];
  previewPngPaths: string[];
}

function rectPtToPct(xPt: number, yPt: number, wPt: number, hPt: number): { x: number; y: number; w: number; h: number } {
  const x = Math.max(0, Math.min(0.99, xPt / LETTER_WIDTH_PT));
  const w = Math.max(0.01, Math.min(1 - x, wPt / LETTER_WIDTH_PT));
  const h = Math.max(0.01, Math.min(0.99, hPt / LETTER_HEIGHT_PT));
  const y = Math.max(0, Math.min(1 - h, 1 - (yPt + hPt) / LETTER_HEIGHT_PT));
  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    w: Number(w.toFixed(4)),
    h: Number(h.toFixed(4)),
  };
}

/**
 * Renders a structured `WorksheetBlueprint` into a 1- or 2-page Daylight Ivory (`#FAF7F0`)
 * vector fillable AcroForm PDF via `pdf-lib` + `worksheet-svg-primitives.ts` in `< 250ms`,
 * and optionally generates crisp Daylight Ivory PNG page previews via `sharp`.
 */
export async function compileBlueprintWorksheetPdf(
  input: CompileBlueprintWorksheetPdfInput
): Promise<CompileBlueprintWorksheetPdfResult> {
  const bp = WorksheetBlueprintSchema.parse(input.blueprint);
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(toPdfSafeText(bp.title));
  pdfDoc.setCreator('XploreOS Compass Blueprint Compiler');
  pdfDoc.setProducer('XploreOS');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.CourierBold);
  const form = pdfDoc.getForm();

  const marginX = 42;
  const contentW = LETTER_WIDTH_PT - marginX * 2;
  const bottomMargin = 44;

  const pages: PDFPage[] = [];
  const fields: WorksheetFieldSpec[] = [];
  const answerKey: WorksheetAnswerKeyEntry[] = [];
  let fieldCounter = 0;

  const startNewPage = (isFirst: boolean): { page: PDFPage; pageIndex: number; cursorY: number } => {
    const page = pdfDoc.addPage([LETTER_WIDTH_PT, LETTER_HEIGHT_PT]);
    const pageIndex = pages.length;
    pages.push(page);
    drawDaylightIvoryPage(page);

    if (isFirst) {
      // Header bar
      page.drawText(toPdfSafeText(bp.title), {
        x: marginX,
        y: LETTER_HEIGHT_PT - 58,
        size: 19,
        font: fontBold,
        color: COLOR_INK,
      });

      const metaParts = [
        bp.subject.toUpperCase(),
        `Grade ${bp.gradeBand}`,
        input.childName ? `Explorer: ${input.childName}` : null,
        `+${bp.rewardCoins} Coins`,
      ].filter(Boolean);
      page.drawText(toPdfSafeText(metaParts.join('  *  ')), {
        x: marginX,
        y: LETTER_HEIGHT_PT - 76,
        size: 9.5,
        font: fontRegular,
        color: COLOR_MUTED,
      });

      // Name & Date pill on right
      page.drawText('Date: ____________', {
        x: LETTER_WIDTH_PT - marginX - 98,
        y: LETTER_HEIGHT_PT - 58,
        size: 9.5,
        font: fontRegular,
        color: COLOR_MUTED,
      });

      // Instructions banner
      const instrLines = wrapTextLines(bp.instructions, 84).slice(0, 2);
      const bannerH = instrLines.length > 1 ? 34 : 24;
      const bannerY = LETTER_HEIGHT_PT - 86 - bannerH;
      page.drawRectangle({
        x: marginX,
        y: bannerY,
        width: contentW,
        height: bannerH,
        color: COLOR_SOFT_CARD,
        borderColor: COLOR_PAPER_BORDER,
        borderWidth: 1,
      });
      instrLines.forEach((line, idx) => {
        page.drawText(line, {
          x: marginX + 10,
          y: bannerY + bannerH - 15 - idx * 12,
          size: 9.5,
          font: fontRegular,
          color: COLOR_INK,
        });
      });

      if (bp.oerAttribution) {
        page.drawText(toPdfSafeText(bp.oerAttribution).slice(0, 108), {
          x: marginX,
          y: 25,
          size: 7.5,
          font: fontRegular,
          color: COLOR_MUTED,
        });
      }

      return { page, pageIndex, cursorY: bannerY - 16 };
    }

    // Continuation page header
    page.drawText(toPdfSafeText(`${bp.title}  —  Page ${pageIndex + 1}`), {
      x: marginX,
      y: LETTER_HEIGHT_PT - 50,
      size: 13,
      font: fontBold,
      color: COLOR_INK,
    });
    page.drawLine({
      start: { x: marginX, y: LETTER_HEIGHT_PT - 58 },
      end: { x: marginX + contentW, y: LETTER_HEIGHT_PT - 58 },
      thickness: 0.9,
      color: COLOR_PAPER_BORDER,
    });
    return { page, pageIndex, cursorY: LETTER_HEIGHT_PT - 76 };
  };

  let ctx = startNewPage(true);

  const ensureSpace = (neededPt: number) => {
    if (ctx.cursorY - neededPt < bottomMargin) {
      ctx = startNewPage(false);
    }
  };

  const registerField = (
    page: PDFPage,
    pageIndex: number,
    spec: {
      id: string;
      kind: WorksheetFieldSpec['kind'];
      promptSummary: string;
      xPt: number;
      yPt: number;
      wPt: number;
      hPt: number;
      maxLength?: number;
      choiceOptions?: WorksheetChoiceOption[];
    }
  ) => {
    fieldCounter += 1;
    const fieldSpec: WorksheetFieldSpec = {
      id: spec.id,
      index: fieldCounter,
      page: pageIndex,
      kind: spec.kind,
      rectPct: rectPtToPct(spec.xPt, spec.yPt, spec.wPt, spec.hPt),
      promptSummary: spec.promptSummary,
      ...(spec.choiceOptions ? { choiceOptions: spec.choiceOptions } : {}),
      ...(spec.maxLength ? { maxLength: spec.maxLength } : {}),
      tabOrder: fieldCounter - 1,
    };
    fields.push(fieldSpec);
    addAcroFormFieldWidget(form, page, fieldSpec, fontRegular);
  };

  for (let sIdx = 0; sIdx < bp.sections.length; sIdx += 1) {
    const section = bp.sections[sIdx];
    const isMapVisual = section.visualModel?.kind === 'state_map_callouts';
    const mapVisualH =
      section.visualModel?.mapVariant === 'multi_state_region' ? 210 : 185;
    const diagramEstH = estimateVisualDiagramHeight(section.visualModel);
    const headerEstimate = 24 + (diagramEstH > 0 ? diagramEstH + 14 : 0) + (isMapVisual ? 12 : 90);
    if (sIdx > 0 && ctx.cursorY - headerEstimate < bottomMargin) {
      ctx = startNewPage(false);
    }

    // Section heading
    ctx.page.drawText(toPdfSafeText(section.heading), {
      x: marginX,
      y: ctx.cursorY - 12,
      size: 12.5,
      font: fontBold,
      color: COLOR_COBALT,
    });
    ctx.cursorY -= 20;

    // Optional visual model (capture callout rects when rendering vector state/region maps)
    let sectionCalloutRects: StateMapCalloutRect[] = [];
    if (section.visualModel) {
      if (section.visualModel.kind === 'state_map_callouts') {
        ensureSpace(mapVisualH + 14);
        const mapRes = drawStateMapCallouts(
          ctx.page,
          marginX,
          ctx.cursorY - mapVisualH,
          contentW,
          mapVisualH,
          section.visualModel,
          fontRegular
        );
        sectionCalloutRects = mapRes.calloutRects;
        ctx.cursorY -= mapRes.height + 12;
      } else {
        ensureSpace(diagramEstH + 14);
        const consumed = drawVisualDiagramSpec(
          ctx.page,
          marginX,
          ctx.cursorY,
          contentW,
          section.visualModel,
          fontRegular
        );
        ctx.cursorY -= consumed + 14;
      }
    }

    // Collect answer keys for all items in this section
    for (const item of section.items) {
      for (const ak of item.answerKeys) {
        answerKey.push(ak);
      }
    }

    const allVertical = section.items.every((it) => it.layout === 'vertical_regroup_arithmetic');
    const allHorizontal = section.items.every((it) => it.layout === 'horizontal_equation');

    if (allVertical) {
      const cols = section.items.length >= 7 ? 4 : 3;
      const colGap = cols === 4 ? 10 : 14;
      const cardW = (contentW - colGap * (cols - 1)) / cols;
      const hasAnyCarry = section.items.some(
        (it) => it.needsCarryBox !== false && it.fields.some((f) => f.kind === 'carry_box')
      );
      const cardH = hasAnyCarry ? 120 : 94;
      const rowGap = 10;

      for (let i = 0; i < section.items.length; i += cols) {
        ensureSpace(cardH + rowGap);
        const rowItems = section.items.slice(i, i + cols);
        rowItems.forEach((item, cIdx) => {
          const cardX = marginX + cIdx * (cardW + colGap);
          const cardY = ctx.cursorY - cardH;
          ctx.page.drawRectangle({
            x: cardX,
            y: cardY,
            width: cardW,
            height: cardH,
            color: COLOR_WHITE,
            borderColor: COLOR_PAPER_BORDER,
            borderWidth: 1,
          });
          ctx.page.drawText(`#${item.number}`, {
            x: cardX + 8,
            y: cardY + cardH - 15,
            size: 9,
            font: fontBold,
            color: COLOR_MUTED,
          });

          const topVal = String(item.topOperand ?? 27);
          const botVal = String(item.bottomOperand ?? 15);
          const op = item.operator ?? '+';
          const centerX = cardX + cardW / 2;

          // Carry box above tens column (only when item needs regrouping)
          const carryField = item.needsCarryBox === false ? undefined : item.fields.find((f) => f.kind === 'carry_box');
          if (carryField) {
            registerField(ctx.page, ctx.pageIndex, {
              id: carryField.id,
              kind: 'carry_box',
              promptSummary: carryField.promptSummary,
              xPt: centerX - 18,
              yPt: cardY + cardH - 34,
              wPt: 20,
              hPt: 18,
              maxLength: carryField.maxLength ?? 2,
            });
          }

          const digitWidth = Math.max(3, topVal.length, botVal.length);
          const fontSize = digitWidth >= 4 ? 15 : 17.5;
          const leftOffset = digitWidth >= 4 ? 28 : 24;
          const topY = hasAnyCarry ? cardY + 62 : cardY + 58;
          const botY = hasAnyCarry ? cardY + 41 : cardY + 38;
          const lineY = hasAnyCarry ? cardY + 35 : cardY + 32;

          ctx.page.drawText(topVal.padStart(digitWidth + 1, ' '), {
            x: centerX - leftOffset,
            y: topY,
            size: fontSize,
            font: fontMono,
            color: COLOR_INK,
          });
          ctx.page.drawText(`${op}${botVal.padStart(digitWidth, ' ')}`, {
            x: centerX - leftOffset,
            y: botY,
            size: fontSize,
            font: fontMono,
            color: COLOR_INK,
          });
          ctx.page.drawLine({
            start: { x: centerX - 30, y: lineY },
            end: { x: centerX + 30, y: lineY },
            thickness: 1.6,
            color: COLOR_INK,
          });

          const ansField = item.fields.find((f) => f.kind !== 'carry_box') ?? item.fields[0];
          if (ansField) {
            registerField(ctx.page, ctx.pageIndex, {
              id: ansField.id,
              kind: ansField.kind,
              promptSummary: ansField.promptSummary,
              xPt: centerX - 29,
              yPt: cardY + 7,
              wPt: 58,
              hPt: 22,
              maxLength: ansField.maxLength ?? 4,
            });
          }
        });
        ctx.cursorY -= cardH + rowGap;
      }
      ctx.cursorY -= 6;
      continue;
    }

    if (allHorizontal) {
      const cols = 2;
      const colGap = 14;
      const cardW = (contentW - colGap) / cols;
      const cardH = 50;
      const rowGap = 10;

      for (let i = 0; i < section.items.length; i += cols) {
        ensureSpace(cardH + rowGap);
        const rowItems = section.items.slice(i, i + cols);
        rowItems.forEach((item, cIdx) => {
          const cardX = marginX + cIdx * (cardW + colGap);
          const cardY = ctx.cursorY - cardH;
          ctx.page.drawRectangle({
            x: cardX,
            y: cardY,
            width: cardW,
            height: cardH,
            color: COLOR_WHITE,
            borderColor: COLOR_PAPER_BORDER,
            borderWidth: 1,
          });
          ctx.page.drawText(`${item.number}.`, {
            x: cardX + 10,
            y: cardY + 19,
            size: 11,
            font: fontBold,
            color: COLOR_MUTED,
          });

          const ansField = item.fields[0];
          const safePrompt = toPdfSafeText(item.promptText);
          const blankMatch = /(___+|\[\s*\])/.exec(safePrompt);

          if (blankMatch && ansField) {
            const leftPart = safePrompt.slice(0, blankMatch.index).trim();
            const rightPart = safePrompt.slice(blankMatch.index + blankMatch[0].length).trim();
            const boxW = 46;
            const availW = cardW - 44 - boxW - (rightPart ? 14 : 6);
            let fontSize = 14.5;
            while (
              fontSize > 9.5 &&
              fontBold.widthOfTextAtSize(leftPart, fontSize) +
                fontBold.widthOfTextAtSize(rightPart, fontSize) >
                availW
            ) {
              fontSize -= 0.75;
            }
            const leftW = fontBold.widthOfTextAtSize(leftPart, fontSize);
            ctx.page.drawText(leftPart, {
              x: cardX + 30,
              y: cardY + 19,
              size: fontSize,
              font: fontBold,
              color: COLOR_INK,
            });
            const boxX = Math.min(cardX + cardW - boxW - 10, cardX + 34 + leftW + 4);
            registerField(ctx.page, ctx.pageIndex, {
              id: ansField.id,
              kind: ansField.kind,
              promptSummary: ansField.promptSummary,
              xPt: boxX,
              yPt: cardY + 11,
              wPt: boxW,
              hPt: 26,
              maxLength: ansField.maxLength ?? 4,
            });
            if (rightPart) {
              const rightX = boxX + boxW + 6;
              if (rightX + 12 < cardX + cardW) {
                ctx.page.drawText(rightPart, {
                  x: rightX,
                  y: cardY + 19,
                  size: fontSize,
                  font: fontBold,
                  color: COLOR_INK,
                });
              }
            }
          } else {
            const maxPromptW = Math.max(80, cardW - 110);
            let fontSize = 15.5;
            while (fontSize > 9.5 && fontBold.widthOfTextAtSize(safePrompt, fontSize) > maxPromptW) {
              fontSize -= 0.75;
            }
            let fittedPrompt = safePrompt;
            while (fittedPrompt.length > 6 && fontBold.widthOfTextAtSize(fittedPrompt, fontSize) > maxPromptW) {
              fittedPrompt = `${fittedPrompt.slice(0, -2).trimEnd()}…`;
            }
            ctx.page.drawText(fittedPrompt, {
              x: cardX + 34,
              y: cardY + 18 + (15.5 - fontSize) * 0.25,
              size: fontSize,
              font: fontBold,
              color: COLOR_INK,
            });

            if (ansField) {
              registerField(ctx.page, ctx.pageIndex, {
                id: ansField.id,
                kind: ansField.kind,
                promptSummary: ansField.promptSummary,
                xPt: cardX + cardW - 68,
                yPt: cardY + 10,
                wPt: 56,
                hPt: 28,
                maxLength: ansField.maxLength ?? 5,
              });
            }
          }
        });
        ctx.cursorY -= cardH + rowGap;
      }
      ctx.cursorY -= 6;
      continue;
    }

    // Full-width & map-callout items
    let calloutCursor = 0;
    const usedCalloutKeys = new Set<string>();
    for (const item of section.items) {
      if (item.layout === 'map_callout_label') {
        const f = item.fields[0];
        if (!f) continue;

        const hintLow = `${item.promptText} ${f.promptSummary} ${(item.answerKeys[0]?.acceptedAnswers ?? []).join(' ')}`.toLowerCase();
        const desiredKey: StateMapCalloutRect['key'] | null =
          hintLow.includes('border')
            ? 'border'
            : hintLow.includes('capital') || hintLow.includes('star')
              ? 'capital'
              : hintLow.includes('coast') || hintLow.includes('peninsula') || hintLow.includes('region')
                ? 'region'
                : null;

        let rect =
          (desiredKey
            ? sectionCalloutRects.find((r) => r.key === desiredKey && !usedCalloutKeys.has(r.key))
            : undefined) ??
          sectionCalloutRects.find((r) => !usedCalloutKeys.has(r.key)) ??
          sectionCalloutRects[calloutCursor];
        calloutCursor += 1;

        if (rect) {
          usedCalloutKeys.add(rect.key);
          // Subtle number tag just left of the map callout input
          ctx.page.drawText(`${item.number}.`, {
            x: rect.xPt - 15,
            y: rect.yPt + 6,
            size: 9,
            font: fontBold,
            color: COLOR_COBALT,
          });
          registerField(ctx.page, ctx.pageIndex, {
            id: f.id,
            kind: f.kind,
            promptSummary: f.promptSummary,
            xPt: rect.xPt,
            yPt: rect.yPt,
            wPt: rect.wPt,
            hPt: rect.hPt,
            maxLength: f.maxLength ?? 24,
          });
        } else {
          // Graceful fallback if no map diagram preceded this item
          const cardH = 44;
          ensureSpace(cardH + 8);
          const cardY = ctx.cursorY - cardH;
          ctx.page.drawText(toPdfSafeText(`${item.number}. ${item.promptText}`), {
            x: marginX + 6,
            y: cardY + 26,
            size: 10.5,
            font: fontBold,
            color: COLOR_INK,
          });
          registerField(ctx.page, ctx.pageIndex, {
            id: f.id,
            kind: f.kind,
            promptSummary: f.promptSummary,
            xPt: marginX + 6,
            yPt: cardY + 4,
            wPt: 180,
            hPt: 20,
            maxLength: f.maxLength ?? 24,
          });
          ctx.cursorY -= cardH + 8;
        }
        continue;
      }

      if (item.layout === 'inline_sentence_blank') {
        const safeSentence = toPdfSafeText(item.promptText);
        const blankMatch = /_{3,}/.exec(safeSentence);
        const beforeRaw = blankMatch ? safeSentence.slice(0, blankMatch.index).trimEnd() : safeSentence;
        const afterRaw = blankMatch ? safeSentence.slice(blankMatch.index + blankMatch[0].length).trimStart() : '';
        const prefixText = `${item.number}. ${beforeRaw}`;
        const blankW = 104;
        const approxPrefixW = prefixText.length * 5.6;
        const fitsInlineOnLine1 = Boolean(blankMatch) && approxPrefixW + blankW + 24 < contentW - 24;
        const afterLines = afterRaw ? wrapTextLines(afterRaw, fitsInlineOnLine1 ? 78 : 54).slice(0, 2) : [];
        const cardH = fitsInlineOnLine1
          ? (afterRaw.length > 34 ? 58 : 44)
          : 62;

        ensureSpace(cardH + 8);
        const cardY = ctx.cursorY - cardH;
        ctx.page.drawRectangle({
          x: marginX,
          y: cardY,
          width: contentW,
          height: cardH,
          color: COLOR_WHITE,
          borderColor: COLOR_PAPER_BORDER,
          borderWidth: 1,
        });

        const f = item.fields[0];
        if (fitsInlineOnLine1 && f) {
          const line1Y = cardY + cardH - 22;
          ctx.page.drawText(prefixText, {
            x: marginX + 12,
            y: line1Y,
            size: 10.5,
            font: fontRegular,
            color: COLOR_INK,
          });
          const bx = marginX + 14 + approxPrefixW + 4;
          ctx.page.drawLine({
            start: { x: bx, y: line1Y - 3 },
            end: { x: bx + blankW, y: line1Y - 3 },
            thickness: 1.2,
            color: COLOR_INK,
          });
          registerField(ctx.page, ctx.pageIndex, {
            id: f.id,
            kind: f.kind,
            promptSummary: f.promptSummary,
            xPt: bx,
            yPt: line1Y - 4,
            wPt: blankW,
            hPt: 19,
            maxLength: f.maxLength ?? 24,
          });

          const remSpaceChars = Math.max(0, Math.floor((marginX + contentW - 12 - (bx + blankW + 8)) / 5.6));
          if (afterRaw && remSpaceChars >= afterRaw.length) {
            ctx.page.drawText(afterRaw, {
              x: bx + blankW + 6,
              y: line1Y,
              size: 10.5,
              font: fontRegular,
              color: COLOR_INK,
            });
          } else if (afterRaw) {
            afterLines.forEach((ln, idx) => {
              ctx.page.drawText(ln, {
                x: marginX + 24,
                y: line1Y - 17 - idx * 13,
                size: 10.5,
                font: fontRegular,
                color: COLOR_INK,
              });
            });
          }
        } else {
          const topLines = wrapTextLines(prefixText, 82).slice(0, 2);
          topLines.forEach((ln, idx) => {
            ctx.page.drawText(ln, {
              x: marginX + 12,
              y: cardY + cardH - 18 - idx * 13,
              size: 10.5,
              font: fontRegular,
              color: COLOR_INK,
            });
          });
          const row2Y = cardY + 12;
          const bx = marginX + 20;
          ctx.page.drawLine({
            start: { x: bx, y: row2Y },
            end: { x: bx + blankW + 16, y: row2Y },
            thickness: 1.2,
            color: COLOR_INK,
          });
          if (f) {
            registerField(ctx.page, ctx.pageIndex, {
              id: f.id,
              kind: f.kind,
              promptSummary: f.promptSummary,
              xPt: bx,
              yPt: row2Y + 1,
              wPt: blankW + 16,
              hPt: 19,
              maxLength: f.maxLength ?? 24,
            });
          }
          if (afterRaw) {
            ctx.page.drawText(afterLines[0] ?? afterRaw.slice(0, 56), {
              x: bx + blankW + 24,
              y: row2Y + 4,
              size: 10.5,
              font: fontRegular,
              color: COLOR_INK,
            });
          }
        }

        ctx.cursorY -= cardH + 8;
        continue;
      }

      if (item.layout === 'word_problem_choices') {
        const promptLines = wrapTextLines(`${item.number}. ${item.promptText}`, 76).slice(0, 4);
        const choices = item.choices ?? [];
        const cardH = 44 + promptLines.length * 14 + (choices.length > 0 ? 34 : 0) + 40;
        ensureSpace(cardH + 10);
        const cardY = ctx.cursorY - cardH;
        ctx.page.drawRectangle({
          x: marginX,
          y: cardY,
          width: contentW,
          height: cardH,
          color: COLOR_WHITE,
          borderColor: COLOR_PAPER_BORDER,
          borderWidth: 1,
        });

        if (item.illustrationSvg) {
          drawSimpleSanitizedSvg(ctx.page, marginX + contentW - 58, cardY + cardH - 54, 46, 46, item.illustrationSvg);
        }

        let textY = cardY + cardH - 20;
        promptLines.forEach((ln) => {
          ctx.page.drawText(ln, {
            x: marginX + 12,
            y: textY,
            size: 11,
            font: fontRegular,
            color: COLOR_INK,
          });
          textY -= 14;
        });

        // Choice bubbles
        const choiceField = item.fields.find((f) => f.kind === 'choice_bubble');
        if (choiceField && choices.length > 0) {
          const optY = textY - 14;
          const optSpan = Math.min(165, (contentW - 24) / Math.max(1, choices.length));
          const choiceOptions: WorksheetChoiceOption[] = [];

          choices.slice(0, 4).forEach((ch, idx) => {
            const ox = marginX + 14 + idx * optSpan;
            const boxSize = 15;
            choiceOptions.push({
              value: ch.value,
              label: ch.label,
              rectPct: rectPtToPct(ox, optY - 2, boxSize, boxSize),
            });
            ctx.page.drawText(toPdfSafeText(ch.label), {
              x: ox + boxSize + 6,
              y: optY + 1,
              size: 10,
              font: fontRegular,
              color: COLOR_INK,
            });
          });

          registerField(ctx.page, ctx.pageIndex, {
            id: choiceField.id,
            kind: 'choice_bubble',
            promptSummary: choiceField.promptSummary,
            xPt: marginX + 14,
            yPt: optY - 2,
            wPt: contentW - 28,
            hPt: 18,
            choiceOptions,
          });
          textY = optY - 22;
        }

        // Final equation / answer box
        const eqField = item.fields.find((f) => f.kind !== 'choice_bubble');
        if (eqField) {
          const stem = toPdfSafeText(item.equationStem ?? 'Answer:');
          ctx.page.drawText(stem, {
            x: marginX + 14,
            y: cardY + 17,
            size: 11.5,
            font: fontBold,
            color: COLOR_INK,
          });
          const stemW = Math.min(180, stem.length * 6.5 + 12);
          registerField(ctx.page, ctx.pageIndex, {
            id: eqField.id,
            kind: eqField.kind,
            promptSummary: eqField.promptSummary,
            xPt: marginX + 14 + stemW,
            yPt: cardY + 10,
            wPt: 76,
            hPt: 24,
            maxLength: eqField.maxLength ?? 10,
          });
          if (item.unitSuffix) {
            ctx.page.drawText(toPdfSafeText(item.unitSuffix), {
              x: marginX + 14 + stemW + 84,
              y: cardY + 17,
              size: 10.5,
              font: fontRegular,
              color: COLOR_MUTED,
            });
          }
        }

        ctx.cursorY -= cardH + 10;
        continue;
      }

      if (item.layout === 'phonics_fill_chunk') {
        const cardH = 58;
        ensureSpace(cardH + 8);
        const cardY = ctx.cursorY - cardH;
        ctx.page.drawRectangle({
          x: marginX,
          y: cardY,
          width: contentW,
          height: cardH,
          color: COLOR_WHITE,
          borderColor: COLOR_PAPER_BORDER,
          borderWidth: 1,
        });
        ctx.page.drawText(toPdfSafeText(`${item.number}. ${item.promptText}`), {
          x: marginX + 12,
          y: cardY + cardH - 22,
          size: 11.5,
          font: fontBold,
          color: COLOR_INK,
        });
        const f = item.fields[0];
        if (f) {
          registerField(ctx.page, ctx.pageIndex, {
            id: f.id,
            kind: f.kind,
            promptSummary: f.promptSummary,
            xPt: marginX + 12,
            yPt: cardY + 10,
            wPt: 180,
            hPt: 22,
            maxLength: f.maxLength ?? 20,
          });
        }
        ctx.cursorY -= cardH + 8;
        continue;
      }

      // short_response_ruled (default)
      const promptLines = wrapTextLines(`${item.number}. ${item.promptText}`, 82).slice(0, 3);
      const cardH = 66 + promptLines.length * 13;
      ensureSpace(cardH + 10);
      const cardY = ctx.cursorY - cardH;
      ctx.page.drawRectangle({
        x: marginX,
        y: cardY,
        width: contentW,
        height: cardH,
        color: COLOR_WHITE,
        borderColor: COLOR_PAPER_BORDER,
        borderWidth: 1,
      });
      promptLines.forEach((ln, idx) => {
        ctx.page.drawText(ln, {
          x: marginX + 12,
          y: cardY + cardH - 18 - idx * 13,
          size: 10.5,
          font: fontBold,
          color: COLOR_INK,
        });
      });
      const f = item.fields[0];
      if (f) {
        registerField(ctx.page, ctx.pageIndex, {
          id: f.id,
          kind: f.kind,
          promptSummary: f.promptSummary,
          xPt: marginX + 12,
          yPt: cardY + 10,
          wPt: contentW - 24,
          hPt: 42,
          maxLength: f.maxLength ?? 220,
        });
      }
      ctx.cursorY -= cardH + 10;
    }
  }

  try {
    form.updateFieldAppearances(fontRegular);
  } catch {
    // Non-fatal
  }

  const pdfBytes = await pdfDoc.save();
  if (input.outputPdfPath) {
    await atomicWriteFile(input.outputPdfPath, pdfBytes);
  }

  // Render Daylight Ivory PNG previews for each generated page
  const previewPngPaths: string[] = [];
  if (input.pagePreviewDir) {
    await fs.mkdir(input.pagePreviewDir, { recursive: true });
    for (let p = 0; p < pages.length; p += 1) {
      const pngBuf = await renderBlueprintPreviewPng(bp, p, { childName: input.childName });
      const outPng = path.join(input.pagePreviewDir, `page-${p}.png`);
      await atomicWriteFile(outPng, pngBuf);
      previewPngPaths.push(outPng);
    }
  }

  const resolvedWordBank =
    bp.wordBank && bp.wordBank.length > 0
      ? bp.wordBank
      : bp.sections.find((s) => s.visualModel?.kind === 'word_bank_box')?.visualModel?.words;

  return {
    pdfBytes,
    pageCount: pages.length,
    fields,
    answerKey,
    ...(resolvedWordBank && resolvedWordBank.length > 0 ? { wordBank: resolvedWordBank } : {}),
    previewPngPaths,
  };
}

// ============================================================================
// Printable PDF with Optional Parent Answer Key & Rubric Appendix
// ============================================================================

export interface CompilePrintablePdfWithKeyInput {
  worksheet: WorksheetDocument;
  sourcePdfPath: string;
  answerKey: WorksheetAnswerKeyEntry[];
  includeKey: boolean;
}

export async function compilePrintablePdfWithKey(
  input: CompilePrintablePdfWithKeyInput
): Promise<Uint8Array> {
  const srcBytes = await fs.readFile(input.sourcePdfPath);
  const srcDoc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();
  outDoc.setTitle(
    toPdfSafeText(
      input.includeKey ? `${input.worksheet.title} (With Parent Answer Key)` : input.worksheet.title
    )
  );
  outDoc.setCreator('XploreOS Print Export');

  const copiedPages = await outDoc.copyPages(srcDoc, srcDoc.getPageIndices());
  for (const p of copiedPages) {
    outDoc.addPage(p);
  }

  if (!input.includeKey) {
    return outDoc.save();
  }

  const fontRegular = await outDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await outDoc.embedFont(StandardFonts.HelveticaBold);
  const black = rgb(0, 0, 0);
  const gray = rgb(0.35, 0.35, 0.35);
  const ruleGray = rgb(0.82, 0.82, 0.82);

  const keyByField = new Map(input.answerKey.map((k) => [k.fieldId, k]));

  const addKeyPage = (pageNum: number): { page: PDFPage; y: number } => {
    const page = outDoc.addPage([LETTER_WIDTH_PT, LETTER_HEIGHT_PT]);
    // Pure white print background with black ink
    page.drawRectangle({
      x: 0,
      y: 0,
      width: LETTER_WIDTH_PT,
      height: LETTER_HEIGHT_PT,
      color: COLOR_WHITE,
    });
    page.drawText(
      toPdfSafeText(
        `PARENT ANSWER KEY & RUBRIC${pageNum > 1 ? ` (Page ${pageNum})` : ''}`
      ),
      {
        x: 42,
        y: LETTER_HEIGHT_PT - 48,
        size: 14,
        font: fontBold,
        color: black,
      }
    );
    page.drawText(
      toPdfSafeText(
        `${input.worksheet.title}  *  ${input.worksheet.subject.toUpperCase()}  *  Grade ${input.worksheet.gradeBand}  *  Skill: ${input.worksheet.skillTag}`
      ),
      {
        x: 42,
        y: LETTER_HEIGHT_PT - 65,
        size: 9.5,
        font: fontRegular,
        color: gray,
      }
    );
    page.drawLine({
      start: { x: 42, y: LETTER_HEIGHT_PT - 74 },
      end: { x: LETTER_WIDTH_PT - 42, y: LETTER_HEIGHT_PT - 74 },
      thickness: 1,
      color: black,
    });
    return { page, y: LETTER_HEIGHT_PT - 94 };
  };

  let keyPageNum = 1;
  let kctx = addKeyPage(keyPageNum);

  const sortedFields = [...input.worksheet.fields].sort((a, b) => a.index - b.index);
  for (const field of sortedFields) {
    const entry = keyByField.get(field.id);
    const answersText =
      entry && entry.acceptedAnswers.length > 0
        ? entry.acceptedAnswers.join(' / ')
        : entry?.gradingMode === 'parent_rubric'
          ? '[Parent Rubric Check]'
          : '(Unset)';
    const mistakeText = entry?.commonMistakeTag ? `Watch for: ${entry.commonMistakeTag}` : '';
    const hintText =
      entry?.socraticHintSeeds && entry.socraticHintSeeds.length > 0
        ? `Socratic Rung 1: ${entry.socraticHintSeeds[0]}`
        : '';

    const needed = 34 + (mistakeText ? 12 : 0) + (hintText ? 14 : 0);
    if (kctx.y - needed < 46) {
      keyPageNum += 1;
      kctx = addKeyPage(keyPageNum);
    }

    const headLine = `#${field.index}  ${field.promptSummary || field.id}   ->   Answer: ${answersText}  (${entry?.gradingMode ?? 'parent_rubric'})`;
    kctx.page.drawText(toPdfSafeText(headLine).slice(0, 96), {
      x: 42,
      y: kctx.y,
      size: 10.5,
      font: fontBold,
      color: black,
    });
    kctx.y -= 14;

    if (mistakeText) {
      kctx.page.drawText(toPdfSafeText(mistakeText).slice(0, 102), {
        x: 56,
        y: kctx.y,
        size: 9,
        font: fontRegular,
        color: gray,
      });
      kctx.y -= 12;
    }

    if (hintText) {
      kctx.page.drawText(toPdfSafeText(hintText).slice(0, 102), {
        x: 56,
        y: kctx.y,
        size: 9,
        font: fontRegular,
        color: gray,
      });
      kctx.y -= 13;
    }

    kctx.page.drawLine({
      start: { x: 42, y: kctx.y + 4 },
      end: { x: LETTER_WIDTH_PT - 42, y: kctx.y + 4 },
      thickness: 0.5,
      color: ruleGray,
    });
    kctx.y -= 10;
  }

  return outDoc.save();
}

// ============================================================================
// Adaptive Follow-Up Blueprint Generator (Live GrokBot + Deterministic Offline)
// ============================================================================

export interface GenerateAdaptiveFollowUpInput {
  sourceWorksheet: WorksheetDocument;
  latestAttempt?: WorksheetAttemptSummary | null;
  childName?: string;
  ageTheme?: AgeTheme;
  mode: WorksheetFollowUpMode;
  parentNote?: string;
  sourcePageText?: string;
  grokbotRunner?: (prompt: string) => Promise<string | null>;
}

function extractMissedPairs(missedPrompts: string[]): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  for (const p of missedPrompts) {
    const m = /\b(\d{1,3})\s*\+\s*(\d{1,3})\b/.exec(p);
    if (m) {
      pairs.push([Number(m[1]), Number(m[2])]);
    }
  }
  return pairs;
}

function buildMathEasierBlueprint(
  source: WorksheetDocument,
  attempt: WorksheetAttemptSummary | null | undefined,
  parentNote?: string
): WorksheetBlueprint {
  const verticalPairs: Array<[number, number]> = [
    [4, 6],
    [2, 5],
    [3, 7],
    [5, 4],
    [1, 8],
    [6, 3],
  ];
  const horizontalPairs: Array<[number, number]> = [
    [4, 5],
    [2, 6],
  ];

  const partAItems: WorksheetBlueprintItem[] = verticalPairs.map(([a, b], idx) => {
    const sum = a + b;
    const fid = `e${idx + 1}`;
    return {
      id: `easy_v_${idx + 1}`,
      number: idx + 1,
      layout: 'vertical_regroup_arithmetic',
      promptText: `${a} + ${b}`,
      tokens: [String(a), '+', String(b)],
      topOperand: a,
      bottomOperand: b,
      operator: '+',
      needsCarryBox: false,
      fields: [
        {
          id: fid,
          kind: 'number_box',
          promptSummary: `${a} + ${b}`,
          maxLength: 2,
        },
      ],
      answerKeys: [
        {
          fieldId: fid,
          acceptedAnswers: [String(sum)],
          gradingMode: 'exact_number',
          commonMistakeTag: 'counting_on_within_ten',
          socraticHintSeeds: [
            `Picture the ${a}-bar and the ${b}-bar lined up under the 10-bar — how many total units do they span?`,
            `Start at ${Math.max(a, b)} and count on ${Math.min(a, b)} tiny hops!`,
            `Does ${a} + ${b} fill the whole 10-bar, or stop just short of 10?`,
          ],
        },
      ],
    };
  });

  const partBItems: WorksheetBlueprintItem[] = horizontalPairs.map(([a, b], idx) => {
    const sum = a + b;
    const num = verticalPairs.length + idx + 1;
    const fid = `e${num}`;
    return {
      id: `easy_h_${idx + 1}`,
      number: num,
      layout: 'horizontal_equation',
      promptText: `${a} + ${b} =`,
      tokens: [String(a), '+', String(b), '='],
      fields: [
        {
          id: fid,
          kind: 'number_box',
          promptSummary: `${a} + ${b}`,
          maxLength: 2,
        },
      ],
      answerKeys: [
        {
          fieldId: fid,
          acceptedAnswers: [String(sum)],
          gradingMode: 'exact_number',
          commonMistakeTag: 'counting_on_within_ten',
          socraticHintSeeds: [
            `Tap ${a} dots on the ten-frame, then add ${b} more dots — how many dots are filled?`,
            `Start from the bigger number (${Math.max(a, b)}) and count up ${Math.min(a, b)}!`,
            `Count how many empty boxes remain in the 10-frame to double-check ${a} + ${b}.`,
          ],
        },
      ],
    };
  });

  const prevGrade: WorksheetGradeBand =
    source.gradeBand === '3' ? '2' : source.gradeBand === '2' ? '1' : source.gradeBand;

  return {
    title: 'Make-10 & Single-Digit Sums — Scaffold Lab',
    subtitle: 'Easier · Step Down & Scaffold',
    subject: source.subject || 'math',
    gradeBand: prevGrade,
    skillTag: 'addition_within_ten_scaffold',
    challengeMode: 'easier',
    pedagogicalRationale: parentNote
      ? `Steps down to confidence-building Make-10 and within-10 sums with proportional integer bars. Parent note: ${parentNote}.`
      : attempt && attempt.missedPromptsSummary.length > 0
        ? `Steps down after missed items (${attempt.missedPromptsSummary.slice(0, 2).join(', ')}) using Math-U-See integer bar and ten-frame scaffolds.`
        : 'Builds rock-solid Make-10 and within-10 addition fluency with proportional integer bar scaffolds.',
    instructions:
      'Use the colored Integer Bars and Ten-Frame to count on cleanly and build every sum within 10!',
    rewardCoins: source.rewardCoins || 15,
    sections: [
      {
        heading: 'Part A — Stacked Make-10 & Within-10 Bars',
        visualModel: {
          kind: 'integer_bars',
          firstCount: 4,
          secondCount: 6,
          caption: 'Integer Bars (Make 10): 4 + 6 fills the 10-bar cleanly!',
        },
        items: partAItems,
      },
      {
        heading: 'Part B — Ten-Frame Warm-Up Equations',
        visualModel: {
          kind: 'ten_frame_pair',
          firstCount: 4,
          secondCount: 5,
          caption: 'Count on inside the ten-frame to check each sum!',
        },
        items: partBItems,
      },
    ],
  };
}

function buildMathSameChallengeBlueprint(
  source: WorksheetDocument,
  attempt: WorksheetAttemptSummary | null | undefined,
  parentNote?: string
): WorksheetBlueprint {
  const missedPairs = extractMissedPairs(attempt?.missedPromptsSummary ?? []);
  // 15D-style balanced twin: Make-10 pairs, round hundreds (100..500), and single-digit teen sums
  const verticalPool: Array<[number, number]> = [
    [6, 4],
    [200, 400],
    [8, 7],
    [300, 500],
    [7, 3],
    [9, 6],
    [100, 400],
    [8, 5],
    [9, 7],
    [500, 200],
  ];
  const horizontalPool: Array<[number, number]> = [
    [7, 5],
    [9, 5],
    [6, 8],
    [8, 6],
    [9, 4],
  ];

  const verticalChosen: Array<[number, number]> = [];
  const seen = new Set<string>();
  for (const pair of [...missedPairs, ...verticalPool]) {
    const key = `${pair[0]}+${pair[1]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    verticalChosen.push(pair);
    if (verticalChosen.length >= 8) break;
  }

  const horizontalChosen: Array<[number, number]> = [];
  for (const pair of [...missedPairs.slice(2), ...horizontalPool]) {
    const key = `${pair[0]}+${pair[1]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    horizontalChosen.push(pair);
    if (horizontalChosen.length >= 3) break;
  }

  const partAItems: WorksheetBlueprintItem[] = verticalChosen.map(([a, b], idx) => {
    const sum = a + b;
    const isHundreds = a >= 100 || b >= 100;
    const toTen = Math.max(1, 10 - Math.min(9, a));
    const rem = Math.max(0, b - toTen);
    const fid = `f${idx + 1}`;
    return {
      id: `same_v_${idx + 1}`,
      number: idx + 1,
      layout: 'vertical_regroup_arithmetic',
      promptText: `${a} + ${b}`,
      tokens: [String(a), '+', String(b)],
      topOperand: a,
      bottomOperand: b,
      operator: '+',
      needsCarryBox: false,
      fields: [
        {
          id: fid,
          kind: 'number_box',
          promptSummary: `${a} + ${b}`,
          maxLength: isHundreds ? 4 : 3,
        },
      ],
      answerKeys: [
        {
          fieldId: fid,
          acceptedAnswers: [String(sum)],
          gradingMode: 'exact_number',
          commonMistakeTag: isHundreds ? 'place_value_zeros_hundreds' : 'off_by_one_bridging_ten',
          socraticHintSeeds: isHundreds
            ? [
                `Look at the hundreds digit first: ${Math.floor(a / 100)} hundreds + ${Math.floor(b / 100)} hundreds!`,
                `Add ${Math.floor(a / 100)} + ${Math.floor(b / 100)}, then keep both zero placeholders for the tens and ones.`,
                `How many hundreds do ${a} and ${b} make altogether?`,
              ]
            : [
                `Start at ${a} — how many hops fill the first ten?`,
                `Split ${b} into ${toTen} to make 10, plus ${rem} left over!`,
                `Once you make 10, add the remaining ${rem} — what total do you land on?`,
              ],
        },
      ],
    };
  });

  const partBItems: WorksheetBlueprintItem[] = horizontalChosen.map(([a, b], idx) => {
    const sum = a + b;
    const num = verticalChosen.length + idx + 1;
    const toTen = Math.max(1, 10 - Math.min(9, a));
    const rem = Math.max(0, b - toTen);
    const fid = `f${num}`;
    return {
      id: `same_h_${idx + 1}`,
      number: num,
      layout: 'horizontal_equation',
      promptText: `${a} + ${b} =`,
      tokens: [String(a), '+', String(b), '='],
      fields: [
        {
          id: fid,
          kind: 'number_box',
          promptSummary: `${a} + ${b}`,
          maxLength: 3,
        },
      ],
      answerKeys: [
        {
          fieldId: fid,
          acceptedAnswers: [String(sum)],
          gradingMode: 'exact_number',
          commonMistakeTag: 'off_by_one_bridging_ten',
          socraticHintSeeds: [
            `Start at ${a} on the ten-frame — how many hops reach 10?`,
            `Split ${b} into ${toTen} to make 10, plus how many left over?`,
            `Add 10 + ${rem} to find the sum cleanly!`,
          ],
        },
      ],
    };
  });

  const [leadA, leadB] = horizontalChosen[0] ?? [8, 7];
  const missedSummary =
    attempt && attempt.missedPromptsSummary.length > 0
      ? `Matches source vertical + horizontal structure and reinforces missed prompts (${attempt.missedPromptsSummary.slice(0, 3).join(', ')})`
      : 'Matches source vertical + horizontal addition practice (Make-10, round hundreds, and teen sums)';

  return {
    title: 'Vertical & Horizontal Addition — Practice Twin',
    subtitle: 'More Like This · Practice Twin',
    subject: source.subject || 'math',
    gradeBand: source.gradeBand,
    skillTag: source.skillTag || 'addition_bridging_ten',
    challengeMode: 'same_challenge',
    pedagogicalRationale: parentNote
      ? `${missedSummary}. Parent note: ${parentNote}.`
      : `${missedSummary}.`,
    instructions:
      'Solve the 8 stacked addition problems first (watch for Make-10 and round hundreds!), then finish the 3 horizontal equations below.',
    rewardCoins: source.rewardCoins || 15,
    sections: [
      {
        heading: 'Part A — Stacked Addition Practice',
        items: partAItems,
      },
      {
        heading: 'Part B — Horizontal Make-10 Equations',
        visualModel: {
          kind: 'ten_frame_pair',
          firstCount: Math.min(10, leadA),
          secondCount: Math.min(10, leadB),
          caption: `Make-10 Bridge Model: ${leadA} + ${leadB}`,
        },
        items: partBItems,
      },
    ],
  };
}

function buildTwoDigitRegroupingHarderBlueprint(
  source: WorksheetDocument,
  attempt: WorksheetAttemptSummary | null | undefined,
  parentNote?: string
): WorksheetBlueprint {
  const verticalSpecs: Array<{ top: number; bot: number }> = [
    { top: 27, bot: 15 },
    { top: 38, bot: 24 },
    { top: 46, bot: 18 },
    { top: 29, bot: 35 },
    { top: 57, bot: 26 },
    { top: 48, bot: 37 },
  ];

  const partAItems: WorksheetBlueprintItem[] = verticalSpecs.map((p, idx) => {
    const sum = p.top + p.bot;
    const onesTop = p.top % 10;
    const onesBot = p.bot % 10;
    const onesSum = onesTop + onesBot;
    const carryId = `c${idx + 1}`;
    const ansId = `a${idx + 1}`;
    return {
      id: `v_${idx + 1}`,
      number: idx + 1,
      layout: 'vertical_regroup_arithmetic',
      promptText: `${p.top} + ${p.bot}`,
      tokens: [String(p.top), '+', String(p.bot)],
      topOperand: p.top,
      bottomOperand: p.bot,
      operator: '+',
      needsCarryBox: true,
      fields: [
        {
          id: carryId,
          kind: 'carry_box',
          promptSummary: `${p.top} + ${p.bot} (carry ten)`,
          maxLength: 1,
        },
        {
          id: ansId,
          kind: 'number_box',
          promptSummary: `${p.top} + ${p.bot}`,
          maxLength: 3,
        },
      ],
      answerKeys: [
        {
          fieldId: carryId,
          acceptedAnswers: ['1'],
          gradingMode: 'exact_number',
          commonMistakeTag: 'forgot_regroup_carry_ten',
          socraticHintSeeds: [
            `Add the ones column first (${onesTop} + ${onesBot}) — is it 10 or more?`,
            `Trade 10 ones for 1 ten and tuck that tiny ten in the amber carry box!`,
            `How many tens did we carry over from ${onesTop} + ${onesBot}?`,
          ],
        },
        {
          fieldId: ansId,
          acceptedAnswers: [String(sum)],
          gradingMode: 'exact_number',
          commonMistakeTag: 'forgot_carry_in_tens_column',
          socraticHintSeeds: [
            `Add the ones first (${onesTop} + ${onesBot} gives ${onesSum % 10} ones and 1 new ten) — now count all the tens!`,
            `Check the tens column: ${Math.floor(p.top / 10)} tens + ${Math.floor(p.bot / 10)} tens + your carried 1 ten!`,
            `Put your total tens next to the ${onesSum % 10} ones — what two-digit number do you get?`,
          ],
        },
      ],
    };
  });

  const missingAddendItems: WorksheetBlueprintItem[] = [
    {
      id: 'ma_1',
      number: 7,
      layout: 'horizontal_equation',
      promptText: '7 + ___ = 15',
      tokens: ['7', '+', '___', '=', '15'],
      fields: [
        {
          id: 'ma1',
          kind: 'number_box',
          promptSummary: '7 + ? = 15',
          maxLength: 2,
        },
      ],
      answerKeys: [
        {
          fieldId: 'ma1',
          acceptedAnswers: ['8'],
          gradingMode: 'exact_number',
          commonMistakeTag: 'missing_addend_inversion',
          socraticHintSeeds: [
            'Start at 7 — how many hops get you to 10, and how many more from 10 to 15?',
            'Combine your 3 hops to 10 with the 5 hops past 10!',
            'Check: does 7 plus your mystery number equal 15?',
          ],
        },
      ],
    },
    {
      id: 'ma_2',
      number: 8,
      layout: 'horizontal_equation',
      promptText: '8 + ___ = 17',
      tokens: ['8', '+', '___', '=', '17'],
      fields: [
        {
          id: 'ma2',
          kind: 'number_box',
          promptSummary: '8 + ? = 17',
          maxLength: 2,
        },
      ],
      answerKeys: [
        {
          fieldId: 'ma2',
          acceptedAnswers: ['9'],
          gradingMode: 'exact_number',
          commonMistakeTag: 'missing_addend_inversion',
          socraticHintSeeds: [
            'Start at 8 — how many hops reach 10, then how many more reach 17?',
            'Add 2 hops to reach 10 and 7 more hops to land on 17!',
            'Double-check by adding 8 plus your answer.',
          ],
        },
      ],
    },
  ];

  const pineTreeSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><polygon points="32,6 14,34 50,34" fill="#DCE9FE" stroke="#18181B" stroke-width="2"/><polygon points="32,22 10,50 54,50" fill="#DCE9FE" stroke="#18181B" stroke-width="2"/><rect x="28" y="50" width="8" height="10" fill="#D97706" stroke="#18181B" stroke-width="1.5"/></svg>';

  const partCItems: WorksheetBlueprintItem[] = [
    {
      id: 'wp_1',
      number: 9,
      layout: 'word_problem_choices',
      promptText:
        'Explorer Maya spotted 36 pinecones along the morning trail and 28 more near Whispering Pines Creek. Pick the equation that matches the story, then solve for the total!',
      tokens: ['36', '28', 'pinecones'],
      choices: [
        { value: 'A', label: 'A) 36 + 28' },
        { value: 'B', label: 'B) 36 - 28' },
        { value: 'C', label: 'C) 36 + 18' },
      ],
      equationStem: 'Total pinecones =',
      unitSuffix: 'pinecones',
      illustrationSvg: pineTreeSvg,
      fields: [
        {
          id: 'wp1_choice',
          kind: 'choice_bubble',
          promptSummary: 'Whispering Pines equation choice',
          choiceValues: ['A', 'B', 'C'],
        },
        {
          id: 'wp1_total',
          kind: 'number_box',
          promptSummary: '36 + 28 pinecones total',
          maxLength: 3,
        },
      ],
      answerKeys: [
        {
          fieldId: 'wp1_choice',
          acceptedAnswers: ['A'],
          gradingMode: 'choice_id',
          commonMistakeTag: 'operation_selection',
          socraticHintSeeds: [
            'Did Maya find MORE pinecones on the second part of the trail, or lose some?',
            'When we combine 36 pinecones and 28 more pinecones, which sign brings groups together?',
            'Compare choices A and B — which one adds both groups of pinecones?',
          ],
        },
        {
          fieldId: 'wp1_total',
          acceptedAnswers: ['64'],
          gradingMode: 'exact_number',
          commonMistakeTag: 'forgot_regroup_carry_ten',
          socraticHintSeeds: [
            'Hop +20 from 36 on the number line first — where do you land before adding the 8 ones?',
            'Now bridge from 56 by adding 4 to reach 60, then add the last 4 ones!',
            'Or add ones (6 + 8 = 14) and tens (30 + 20 = 50), then combine 50 and 14!',
          ],
        },
      ],
    },
  ];

  const nextGrade: WorksheetGradeBand =
    source.gradeBand === 'K' ? '1' : source.gradeBand === '1' ? '2' : source.gradeBand;

  const scoreNote = attempt
    ? `Scored ${attempt.correctCount}/${attempt.autoGradableCount} on ${source.title}.`
    : `Stepping up from ${source.title}.`;

  return {
    title: 'Two-Digit Regrouping & Story Sums',
    subtitle: 'Harder · Level Up & Stretch',
    subject: 'math',
    gradeBand: nextGrade,
    skillTag: 'two_digit_regrouping',
    challengeMode: 'harder',
    pedagogicalRationale: parentNote
      ? `${scoreNote} Advances bridging-ten mastery to 2-digit regrouping, missing-addend puzzles, and a 2-step story problem. Parent note: ${parentNote}.`
      : `${scoreNote} Advances bridging-ten mastery to 2-digit regrouping with carry boxes, missing addends, and a story problem.`,
    instructions:
      'Add the ones column first. When the ones make 10 or more, write 1 in the amber carry box above the tens!',
    rewardCoins: Math.max(15, source.rewardCoins || 15),
    sections: [
      {
        heading: 'Part A — Two-Digit Regrouping Practice',
        visualModel: {
          kind: 'base_ten_regroup',
          tensA: 2,
          onesA: 7,
          tensB: 1,
          onesB: 5,
          caption: 'Model: 27 + 15 — regroup 10 ones into 1 new ten-rod',
        },
        items: partAItems,
      },
      {
        heading: 'Part B — Missing-Addend Stretch',
        items: missingAddendItems,
      },
      {
        heading: 'Part C — Word Problem: The Whispering Pines Trail',
        visualModel: {
          kind: 'number_line_hops',
          min: 30,
          max: 70,
          step: 10,
          startAt: 36,
          hops: [
            { delta: 20, label: '+20' },
            { delta: 8, label: '+8' },
          ],
          caption: 'Strategy: Start at 36, hop +20, then hop +8 to reach the flag!',
        },
        items: partCItems,
      },
    ],
  };
}

function buildGeographyVocabFollowUpBlueprint(
  source: WorksheetDocument,
  mode: CanonicalFollowUpMode,
  parentNote?: string
): WorksheetBlueprint {
  const srcTitleLow = (source.title || '').toLowerCase();
  const baseSubject = source.subject || 'geography';

  if (mode === 'easier') {
    const wordBank = ['border', 'capital', 'state'];
    const sentences = [
      {
        id: 'g1',
        prompt: 'A dashed line on a map shows the ________ between two places. (Clue: edge line)',
        answer: 'border',
        hints: [
          'Check the Word Bank — which word means the outer line separating two states?',
          'Look at the clue "(edge line)" right after the blank!',
          'Say the 3 Word Bank choices aloud: border, capital, state — which one is a line?',
        ] as [string, string, string],
      },
      {
        id: 'g2',
        prompt: 'The star city where state leaders work is the ________. (Clue: star city)',
        answer: 'capital',
        hints: [
          'Find the word in the Word Bank for the special city marked by a star!',
          'Read the clue "(star city)" — leaders meet in the state ...?',
          'Try reading the sentence with "capital" in the blank!',
        ] as [string, string, string],
      },
      {
        id: 'g3',
        prompt: 'Pennsylvania is one ________ inside the United States. (Clue: part of a country)',
        answer: 'state',
        hints: [
          'Look at the last unused word in the 3-word Word Bank!',
          'The United States is made of 50 of these — what is Pennsylvania?',
          'Match the clue "(part of a country)" to the Word Bank.',
        ] as [string, string, string],
      },
    ];

    const partAItems: WorksheetBlueprintItem[] = sentences.map((s, idx) => ({
      id: `geo_e_${idx + 1}`,
      number: idx + 1,
      layout: 'inline_sentence_blank',
      promptText: s.prompt,
      tokens: wordBank,
      fields: [
        {
          id: s.id,
          kind: 'text_line',
          promptSummary: s.prompt.slice(0, 64),
          maxLength: 20,
        },
      ],
      answerKeys: [
        {
          fieldId: s.id,
          acceptedAnswers: [s.answer],
          gradingMode: 'normalized_text',
          commonMistakeTag: 'map_vocabulary_swap',
          socraticHintSeeds: s.hints,
        },
      ],
    }));

    const partBItems: WorksheetBlueprintItem[] = [
      {
        id: 'geo_e_map_1',
        number: 4,
        layout: 'map_callout_label',
        promptText: 'Label the dashed outer line on the state map (border)',
        tokens: ['border'],
        fields: [
          {
            id: 'm1',
            kind: 'text_line',
            promptSummary: 'Map callout: dashed outer line',
            maxLength: 20,
          },
        ],
        answerKeys: [
          {
            fieldId: 'm1',
            acceptedAnswers: ['border'],
            gradingMode: 'normalized_text',
            commonMistakeTag: 'map_symbol_mismatch',
            socraticHintSeeds: [
              'Follow the downward arrow to the dashed edge around the state — what is that line called?',
              'Check your Word Bank: border, capital, or state?',
              'Sentence #1 described this exact dashed edge line!',
            ],
          },
        ],
      },
      {
        id: 'geo_e_map_2',
        number: 5,
        layout: 'map_callout_label',
        promptText: 'Label the circled star city on the state map (capital)',
        tokens: ['capital'],
        fields: [
          {
            id: 'm2',
            kind: 'text_line',
            promptSummary: 'Map callout: circled star symbol',
            maxLength: 20,
          },
        ],
        answerKeys: [
          {
            fieldId: 'm2',
            acceptedAnswers: ['capital'],
            gradingMode: 'normalized_text',
            commonMistakeTag: 'map_symbol_mismatch',
            socraticHintSeeds: [
              'Follow the arrow to the circled star inside the state — what special city gets a star?',
              'Look back at sentence #2 for the star city word!',
              'Pick the matching word from the Word Bank above.',
            ],
          },
        ],
      },
    ];

    return {
      title: 'Map Words Made Clear — State, Capital & Border',
      subtitle: 'Easier · Step Down & Scaffold',
      subject: baseSubject,
      gradeBand: source.gradeBand === '3' ? '2' : source.gradeBand,
      skillTag: 'geography_map_vocabulary_scaffold',
      challengeMode: 'easier',
      wordBank,
      pedagogicalRationale: parentNote
        ? `Steps down to 3 core geography map vocabulary words with bold clue cues and an enlarged single-state diagram. Parent note: ${parentNote}.`
        : 'Scaffolds map vocabulary (border, capital, state) with short decodable clue sentences and an enlarged state callout diagram.',
      instructions:
        'Use the 3 words in the Word Bank to fill each sentence blank, then label the dashed line and star on the map!',
      rewardCoins: source.rewardCoins || 15,
      sections: [
        {
          heading: 'Part A — Word Bank & Clue Sentences',
          visualModel: {
            kind: 'word_bank_box',
            words: wordBank,
          },
          items: partAItems,
        },
        {
          heading: 'Part B — Label the State Map',
          visualModel: {
            kind: 'state_map_callouts',
            mapVariant: 'single_state',
            stateName: 'Pennsylvania',
            regionTitle: 'Pennsylvania State Map · Look for the Dashed Line & Star',
            borderCalloutLabel: 'border',
            capitalCalloutLabel: 'capital',
            showCompassRose: false,
          },
          items: partBItems,
        },
      ],
    };
  }

  if (mode === 'same_challenge') {
    const freshState = srcTitleLow.includes('ohio') ? 'Virginia' : 'Ohio';
    const freshCapitalCity = freshState === 'Virginia' ? 'Richmond' : 'Columbus';
    const freshRegionPhrase = freshState === 'Virginia' ? 'an Atlantic' : 'a Midwestern';
    const wordBank = ['border', 'capital', 'state'];

    const sentences = [
      {
        id: 'g1',
        prompt: `The dashed outline on the map marks the ________ where ${freshState} meets its neighbors.`,
        answer: 'border',
        hints: [
          'What map word describes the line separating one state from its neighbors?',
          'Check the 3-word Word Bank at the top of the page!',
          'Look at the dashed outline around the state below for a visual clue.',
        ] as [string, string, string],
      },
      {
        id: 'g2',
        prompt: `A circled star shows that ${freshCapitalCity} is the ________ city of ${freshState}.`,
        answer: 'capital',
        hints: [
          'Which Word Bank term names the city marked with a star on a state map?',
          `${freshCapitalCity} is where state laws are made — what do we call that city?`,
          'Try reading the sentence aloud with each Word Bank word.',
        ] as [string, string, string],
      },
      {
        id: 'g3',
        prompt: `${freshState} is ${freshRegionPhrase} ________ with its own laws, flag, and map shape.`,
        answer: 'state',
        hints: [
          `What kind of political place is ${freshState} inside the United States?`,
          'Check which Word Bank word you have not used yet!',
          'Read the full sentence aloud to check that it sounds natural.',
        ] as [string, string, string],
      },
    ];

    const partAItems: WorksheetBlueprintItem[] = sentences.map((s, idx) => ({
      id: `geo_s_${idx + 1}`,
      number: idx + 1,
      layout: 'inline_sentence_blank',
      promptText: s.prompt,
      tokens: wordBank,
      fields: [
        {
          id: s.id,
          kind: 'text_line',
          promptSummary: s.prompt.slice(0, 64),
          maxLength: 20,
        },
      ],
      answerKeys: [
        {
          fieldId: s.id,
          acceptedAnswers: [s.answer],
          gradingMode: 'normalized_text',
          commonMistakeTag: 'map_vocabulary_swap',
          socraticHintSeeds: s.hints,
        },
      ],
    }));

    const partBItems: WorksheetBlueprintItem[] = [
      {
        id: 'geo_s_map_1',
        number: 4,
        layout: 'map_callout_label',
        promptText: `Label the dashed outer edge of ${freshState}`,
        tokens: ['border'],
        fields: [
          {
            id: 'm1',
            kind: 'text_line',
            promptSummary: `${freshState} map callout: border`,
            maxLength: 20,
          },
        ],
        answerKeys: [
          {
            fieldId: 'm1',
            acceptedAnswers: ['border'],
            gradingMode: 'normalized_text',
            commonMistakeTag: 'map_symbol_mismatch',
            socraticHintSeeds: [
              'Trace the arrow pointing down to the dashed outline of the state.',
              'Which Word Bank term means the dividing line between states?',
              'Check sentence #1 above to match the word!',
            ],
          },
        ],
      },
      {
        id: 'geo_s_map_2',
        number: 5,
        layout: 'map_callout_label',
        promptText: `Label the circled star city inside ${freshState}`,
        tokens: ['capital'],
        fields: [
          {
            id: 'm2',
            kind: 'text_line',
            promptSummary: `${freshState} map callout: capital`,
            maxLength: 20,
          },
        ],
        answerKeys: [
          {
            fieldId: 'm2',
            acceptedAnswers: ['capital'],
            gradingMode: 'normalized_text',
            commonMistakeTag: 'map_symbol_mismatch',
            socraticHintSeeds: [
              'Look closely at the circled star symbol inside the map!',
              'Which Word Bank word names the star city of a state?',
              'Check sentence #2 above for the exact spelling.',
            ],
          },
        ],
      },
    ];

    return {
      title: `${freshState} Map & Vocabulary — Practice Twin`,
      subtitle: 'More Like This · Practice Twin',
      subject: baseSubject,
      gradeBand: source.gradeBand,
      skillTag: source.skillTag || 'geography_map_vocabulary',
      challengeMode: 'same_challenge',
      wordBank,
      pedagogicalRationale: parentNote
        ? `Reinforces map vocabulary on a fresh state (${freshState}) matching source Word Bank + state diagram structure. Parent note: ${parentNote}.`
        : `Practice twin on a fresh state (${freshState}) with 3 context sentences and 2 vector map callout labels.`,
      instructions:
        `Read each sentence and fill in the matching word from the Word Bank, then label the ${freshState} map below.`,
      rewardCoins: source.rewardCoins || 15,
      sections: [
        {
          heading: 'Part A — Word Bank & Context Sentences',
          visualModel: {
            kind: 'word_bank_box',
            words: wordBank,
          },
          items: partAItems,
        },
        {
          heading: `Part B — Label the ${freshState} Map`,
          visualModel: {
            kind: 'state_map_callouts',
            mapVariant: 'single_state',
            stateName: freshState,
            regionTitle: `${freshState} State Map · Label Both Map Features`,
            borderCalloutLabel: 'border',
            capitalCalloutLabel: 'capital',
            showCompassRose: false,
          },
          items: partBItems,
        },
      ],
    };
  }

  // Harder · Level Up & Stretch: 6-word bank (with distractor), 4 inference sentences, multi-state region map + Compass Rose
  const wordBank = ['border', 'capital', 'state', 'coast', 'peninsula', 'region'];
  const sentences = [
    {
      id: 'g1',
      prompt: 'Drivers cross a ________ when their highway leaves one state and enters a neighboring state.',
      answer: 'border',
      hints: [
        'Think about the line separating two neighboring states on a political map.',
        'Which word from the 6-word bank names the boundary line between places?',
        'Eliminate landforms like coast and peninsula — focus on boundary words!',
      ] as [string, string, string],
    },
    {
      id: 'g2',
      prompt: 'State representatives meet inside the ________, shown by a circled star on regional maps.',
      answer: 'capital',
      hints: [
        'Which map symbol always points to the seat of state government?',
        'Scan the 6-word Word Bank for the city where leaders meet.',
        'Check spelling carefully: c-a-p-i-t-a-l.',
      ] as [string, string, string],
    },
    {
      id: 'g3',
      prompt: 'Lighthouses stand along the ________ where land meets the Atlantic Ocean.',
      answer: 'coast',
      hints: [
        'Look at the blue ocean edge on the regional map below!',
        'Which Word Bank word describes land right beside the ocean?',
        'Compare "coast" and "peninsula" — which one means the shoreline edge?',
      ] as [string, string, string],
    },
    {
      id: 'g4',
      prompt: 'A finger of land surrounded by water on three sides is called a ________.',
      answer: 'peninsula',
      hints: [
        'Picture land jutting out into the ocean with water on three sides!',
        'Look at the longer geography term in the Word Bank.',
        'Say "pen-in-su-la" slowly to match it to the Word Bank.',
      ] as [string, string, string],
    },
  ];

  const partAItems: WorksheetBlueprintItem[] = sentences.map((s, idx) => ({
    id: `geo_h_${idx + 1}`,
    number: idx + 1,
    layout: 'inline_sentence_blank',
    promptText: s.prompt,
    tokens: wordBank,
    fields: [
      {
        id: s.id,
        kind: 'text_line',
        promptSummary: s.prompt.slice(0, 64),
        maxLength: 24,
      },
    ],
    answerKeys: [
      {
        fieldId: s.id,
        acceptedAnswers: [s.answer],
        gradingMode: 'normalized_text',
        commonMistakeTag: 'geography_term_distractor',
        socraticHintSeeds: s.hints,
      },
    ],
  }));

  const partBItems: WorksheetBlueprintItem[] = [
    {
      id: 'geo_h_map_1',
      number: 5,
      layout: 'map_callout_label',
      promptText: 'Label the dashed state boundary between Maryland and Virginia',
      tokens: ['border'],
      fields: [
        {
          id: 'm1',
          kind: 'text_line',
          promptSummary: 'Regional map callout: border',
          maxLength: 20,
        },
      ],
      answerKeys: [
        {
          fieldId: 'm1',
          acceptedAnswers: ['border'],
          gradingMode: 'normalized_text',
          commonMistakeTag: 'map_symbol_mismatch',
          socraticHintSeeds: [
            'Follow the top pointer to the dashed line dividing Maryland and Virginia.',
            'What geography word means the boundary line between two states?',
            'Check your Word Bank for the boundary term!',
          ],
        },
      ],
    },
    {
      id: 'geo_h_map_2',
      number: 6,
      layout: 'map_callout_label',
      promptText: 'Label the circled star city inside Virginia',
      tokens: ['capital'],
      fields: [
        {
          id: 'm2',
          kind: 'text_line',
          promptSummary: 'Regional map callout: capital',
          maxLength: 20,
        },
      ],
      answerKeys: [
        {
          fieldId: 'm2',
          acceptedAnswers: ['capital'],
          gradingMode: 'normalized_text',
          commonMistakeTag: 'map_symbol_mismatch',
          socraticHintSeeds: [
            'The middle line points straight to the circled star inside Virginia.',
            'Which Word Bank term names the star city?',
            'Match it with sentence #2 above!',
          ],
        },
      ],
    },
    {
      id: 'geo_h_map_3',
      number: 7,
      layout: 'map_callout_label',
      promptText: 'Label the shoreline where Virginia meets the Ocean (coast)',
      tokens: ['coast', 'peninsula'],
      fields: [
        {
          id: 'm3',
          kind: 'text_line',
          promptSummary: 'Regional map callout: coast',
          maxLength: 20,
        },
      ],
      answerKeys: [
        {
          fieldId: 'm3',
          acceptedAnswers: ['coast', 'peninsula'],
          gradingMode: 'normalized_text',
          commonMistakeTag: 'landform_callout_confusion',
          socraticHintSeeds: [
            'Look at the blue pointer touching the edge between the land and the ocean!',
            'Use the Compass Rose — on the East edge, land meets ocean along the ...?',
            'Check sentences #3 and #4 for the matching coastal Word Bank term.',
          ],
        },
      ],
    },
  ];

  const nextGrade: WorksheetGradeBand =
    source.gradeBand === 'K' ? '1' : source.gradeBand === '1' ? '2' : '3';

  return {
    title: 'Regional Geography & Map Features — Challenge',
    subtitle: 'Harder · Level Up & Stretch',
    subject: baseSubject,
    gradeBand: nextGrade,
    skillTag: 'geography_regional_map_analysis',
    challengeMode: 'harder',
    wordBank,
    pedagogicalRationale: parentNote
      ? `Levels up to a 6-word Word Bank (with distractors), 4 inference clues, and a multi-state coastal region map with Compass Rose. Parent note: ${parentNote}.`
      : 'Expands map vocabulary to 6 terms (including distractors), multi-clue inference sentences, and a multi-state regional map with Compass Rose.',
    instructions:
      'Choose carefully from the 6-word Word Bank (not every word is used!) to complete the sentences and label all 3 regional map features.',
    rewardCoins: Math.max(20, source.rewardCoins || 15),
    sections: [
      {
        heading: 'Part A — Expanded Word Bank & Inference Clues',
        visualModel: {
          kind: 'word_bank_box',
          words: wordBank,
        },
        items: partAItems,
      },
      {
        heading: 'Part B — Multi-State Coastal Region & Compass Rose',
        visualModel: {
          kind: 'state_map_callouts',
          mapVariant: 'multi_state_region',
          stateName: 'Virginia',
          regionTitle: 'Mid-Atlantic Coastal Region · Check the Compass Rose (N/S/E/W)',
          neighborLabels: ['Maryland', 'North Carolina'],
          borderCalloutLabel: 'border',
          capitalCalloutLabel: 'capital',
          showCompassRose: true,
        },
        items: partBItems,
      },
    ],
  };
}

function buildPhonicsFollowUpBlueprint(
  source: WorksheetDocument,
  mode: CanonicalFollowUpMode,
  parentNote?: string
): WorksheetBlueprint {
  const isHarder = mode === 'harder';
  const isEasier = mode === 'easier';
  const words = isHarder
    ? [
        { stem: 'r___n (falls from clouds)', answer: 'ai', full: 'rain' },
        { stem: 'n___t (when stars shine)', answer: 'igh', full: 'night' },
        { stem: 'tr___n (rides on tracks)', answer: 'ai', full: 'train' },
        { stem: 'l___t (glows from a lantern)', answer: 'igh', full: 'light' },
        { stem: 'sn___l (carries a spiral shell)', answer: 'ai', full: 'snail' },
      ]
    : isEasier
      ? [
          { stem: 'c___t (short a, like apple)', answer: 'a', full: 'cat' },
          { stem: 'h___t (short a, worn on your head)', answer: 'a', full: 'hat' },
          { stem: 'd___g (short o, like octopus)', answer: 'o', full: 'dog' },
          { stem: 's___n (short u, like umbrella)', answer: 'u', full: 'sun' },
        ]
      : [
          { stem: 'c___t (purrs softly)', answer: 'a', full: 'cat' },
          { stem: 'd___g (wags its tail)', answer: 'o', full: 'dog' },
          { stem: 's___n (shines bright yellow)', answer: 'u', full: 'sun' },
          { stem: 'p___g (rolls in mud)', answer: 'i', full: 'pig' },
          { stem: 'b___d (cozy place to sleep)', answer: 'e', full: 'bed' },
        ];

  const wordBank = isHarder ? ['ai', 'igh', 'rain', 'night', 'train', 'light', 'snail'] : ['a', 'e', 'i', 'o', 'u'];

  const items: WorksheetBlueprintItem[] = words.map((w, idx) => {
    const fid = `p${idx + 1}`;
    return {
      id: `ph_${idx + 1}`,
      number: idx + 1,
      layout: 'phonics_fill_chunk',
      promptText: `Fill the missing sound chunk: ${w.stem}`,
      tokens: [w.stem],
      fields: [
        {
          id: fid,
          kind: 'text_line',
          promptSummary: w.stem,
          maxLength: 10,
        },
      ],
      answerKeys: [
        {
          fieldId: fid,
          acceptedAnswers: [w.answer, w.full],
          gradingMode: 'normalized_text',
          commonMistakeTag: isHarder ? 'vowel_team_confusion' : 'short_vowel_swap',
          socraticHintSeeds: [
            'Say the clue word out loud slowly — what middle vowel sound do you hear?',
            'Check the Word & Chunk Bank above — which sound team makes that sound?',
            'Try blending the first consonant with a choice from the bank to test how it sounds!',
          ],
        },
      ],
    };
  });

  return {
    title: isHarder
      ? 'Vowel Team Explorer: ai & igh'
      : isEasier
        ? 'Short-Vowel Sound Warm-Up'
        : 'CVC Short-Vowel Sound Lab',
    subtitle: isHarder
      ? 'Harder · Level Up & Stretch'
      : isEasier
        ? 'Easier · Step Down & Scaffold'
        : 'More Like This · Practice Twin',
    subject: 'reading',
    gradeBand: isHarder && source.gradeBand === 'K' ? '1' : source.gradeBand,
    skillTag: isHarder ? 'phonics_vowel_teams_ai_igh' : 'phonics_cvc_short_vowels',
    challengeMode: mode,
    wordBank,
    pedagogicalRationale: parentNote
      ? `Phonics ${mode} worksheet. Parent note: ${parentNote}.`
      : isHarder
        ? 'Advances CVC short-vowel mastery into long-vowel teams (ai, igh).'
        : isEasier
          ? 'Steps down to scaffolded short-vowel CVC words with explicit keyword sound cues.'
          : 'Reinforces short-vowel CVC decoding and spelling.',
    instructions:
      'Pick the matching sound chunk from the Word Bank and type it cleanly into each blank!',
    rewardCoins: source.rewardCoins || 15,
    sections: [
      {
        heading: isHarder ? 'Part A — Vowel Team Chunks (ai / igh)' : 'Part A — Short Vowel Builder',
        visualModel: {
          kind: 'word_bank_box',
          words: wordBank,
        },
        items,
      },
      {
        heading: 'Part B — Explorer Sentence',
        items: [
          {
            id: 'ph_sent',
            number: words.length + 1,
            layout: 'short_response_ruled',
            promptText: isHarder
              ? 'Write one original sentence using at least one "ai" or "igh" word from above:'
              : 'Write one short sentence using your favorite word from above:',
            tokens: [],
            fields: [
              {
                id: 'p_sentence',
                kind: 'multiline_notes',
                promptSummary: 'Original explorer sentence',
                maxLength: 200,
              },
            ],
            answerKeys: [
              {
                fieldId: 'p_sentence',
                acceptedAnswers: [],
                gradingMode: 'parent_rubric',
                socraticHintSeeds: [
                  'Pick your favorite word from the bank first — who is doing something in your sentence?',
                  'Remember to start with a capital letter and finish with a period!',
                  'Read your sentence aloud to hear if every sound chunk makes sense.',
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

const VALID_GRADE_BANDS = new Set(['K', '1', '2', '3']);
const VALID_VISUAL_KINDS = new Set([
  'ten_frame_pair',
  'integer_bars',
  'number_line_hops',
  'base_ten_regroup',
  'analog_clock',
  'fraction_bars',
  'word_bank_box',
  'state_map_callouts',
  'sanitized_svg',
]);
const VALID_ITEM_LAYOUTS = new Set([
  'horizontal_equation',
  'vertical_regroup_arithmetic',
  'word_problem_choices',
  'phonics_fill_chunk',
  'inline_sentence_blank',
  'map_callout_label',
  'short_response_ruled',
]);
const VALID_FIELD_KINDS = new Set([
  'number_box',
  'carry_box',
  'text_line',
  'multiline_notes',
  'choice_bubble',
]);
const VALID_GRADING_MODES = new Set([
  'exact_number',
  'normalized_text',
  'choice_id',
  'parent_rubric',
]);

function coerceGradeBand(raw: unknown, fallback: WorksheetGradeBand): WorksheetGradeBand {
  const s = String(raw ?? '').trim().toUpperCase();
  if (VALID_GRADE_BANDS.has(s)) return s as WorksheetGradeBand;
  if (s.startsWith('K')) return 'K';
  const m = /[123]/.exec(s);
  if (m) return m[0] as WorksheetGradeBand;
  return fallback;
}

function coerceSocraticHints(
  raw: unknown,
  promptSummary: string
): [string, string, string] {
  const arr = Array.isArray(raw)
    ? raw.map((v) => String(v ?? '').trim()).filter(Boolean)
    : typeof raw === 'string' && raw.trim()
      ? [raw.trim()]
      : [];
  const defaults: [string, string, string] = [
    `Look closely at "${promptSummary.slice(0, 60)}" — what clue stands out first?`,
    'Break the problem into one small step and check your work out loud.',
    'Compare two possible answers and test which one fits best!',
  ];
  return [
    arr[0] || defaults[0],
    arr[1] || defaults[1],
    arr[2] || defaults[2],
  ];
}

export function normalizeLlmBlueprintCandidate(
  rawObj: unknown,
  context: {
    sourceWorksheet: Pick<WorksheetDocument, 'title' | 'subject' | 'gradeBand' | 'skillTag'>;
    canonicalMode: CanonicalFollowUpMode;
  }
): unknown {
  if (!rawObj || typeof rawObj !== 'object') return rawObj;
  const obj = rawObj as Record<string, unknown>;
  const { sourceWorksheet, canonicalMode } = context;

  const rawSections = Array.isArray(obj.sections) ? obj.sections : [];
  let runningNumber = 1;
  let runningFieldSeq = 1;

  const normalizedSections = rawSections
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((sec, sIdx) => {
      let visualModel: Record<string, unknown> | undefined = undefined;
      if (sec.visualModel && typeof sec.visualModel === 'object') {
        const vm = { ...(sec.visualModel as Record<string, unknown>) };
        if (typeof vm.kind === 'string' && VALID_VISUAL_KINDS.has(vm.kind)) {
          // Ensure numeric fields on visualModel are clean ints/numbers
          for (const k of ['firstCount', 'secondCount', 'tensA', 'onesA', 'tensB', 'onesB', 'hour', 'minute']) {
            if (vm[k] !== undefined) {
              const n = Math.round(Number(vm[k]));
              if (Number.isFinite(n)) vm[k] = n;
              else delete vm[k];
            }
          }
          if (vm.words !== undefined && Array.isArray(vm.words)) {
            vm.words = vm.words.map((w) => String(w ?? '').trim()).filter(Boolean);
          }
          if (vm.neighborLabels !== undefined && Array.isArray(vm.neighborLabels)) {
            vm.neighborLabels = vm.neighborLabels.map((w) => String(w ?? '').trim()).filter(Boolean);
          }
          const vmCheck = WorksheetVisualDiagramSpecSchema.safeParse(vm);
          if (vmCheck.success) {
            visualModel = vmCheck.data as Record<string, unknown>;
          }
        }
      }

      const rawItems = Array.isArray(sec.items) ? sec.items : [];
      const normalizedItems = rawItems
        .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
        .map((it, iIdx) => {
          const itemNumber =
            typeof it.number === 'number' && Number.isFinite(it.number) && it.number > 0
              ? Math.floor(it.number)
              : runningNumber;
          runningNumber = Math.max(runningNumber + 1, itemNumber + 1);

          const rawLayout = String(it.layout ?? '').trim();
          const layout = VALID_ITEM_LAYOUTS.has(rawLayout)
            ? rawLayout
            : typeof it.topOperand === 'number' && typeof it.bottomOperand === 'number'
              ? 'vertical_regroup_arithmetic'
              : Array.isArray(it.choices) && it.choices.length > 0
                ? 'word_problem_choices'
                : String(it.promptText ?? '').includes('___')
                  ? 'inline_sentence_blank'
                  : 'horizontal_equation';

          const rawOp = String(it.operator ?? '').trim();
          const operator =
            rawOp === '+' || rawOp === '-' || rawOp === 'x'
              ? rawOp
              : rawOp === '−' || rawOp === '–'
                ? '-'
                : rawOp === '×' || rawOp === '*'
                  ? 'x'
                  : undefined;

          const promptText =
            String(it.promptText ?? it.prompt ?? it.question ?? '').trim() ||
            (typeof it.topOperand === 'number' && typeof it.bottomOperand === 'number'
              ? `${it.topOperand} ${operator ?? '+'} ${it.bottomOperand}`
              : `Question ${itemNumber}`);

          const rawFields = Array.isArray(it.fields) ? it.fields : [];
          const normalizedFields =
            rawFields.length > 0
              ? rawFields
                  .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
                  .map((f) => {
                    const fId = String(f.id ?? `q${runningFieldSeq++}`).trim() || `q${runningFieldSeq++}`;
                    const rawKind = String(f.kind ?? '').trim();
                    const kind = VALID_FIELD_KINDS.has(rawKind)
                      ? rawKind
                      : layout === 'vertical_regroup_arithmetic' || layout === 'horizontal_equation'
                        ? 'number_box'
                        : layout === 'word_problem_choices'
                          ? 'choice_bubble'
                          : layout === 'short_response_ruled'
                            ? 'multiline_notes'
                            : 'text_line';
                    const promptSummary = String(f.promptSummary ?? promptText).trim() || promptText;
                    return {
                      id: fId,
                      kind,
                      promptSummary,
                      ...(typeof f.maxLength === 'number' && f.maxLength > 0
                        ? { maxLength: Math.floor(f.maxLength) }
                        : {}),
                      ...(Array.isArray(f.choiceValues)
                        ? { choiceValues: f.choiceValues.map((c) => String(c)) }
                        : {}),
                    };
                  })
              : [
                  {
                    id: `q${runningFieldSeq++}`,
                    kind:
                      layout === 'vertical_regroup_arithmetic' || layout === 'horizontal_equation'
                        ? 'number_box'
                        : layout === 'short_response_ruled'
                          ? 'multiline_notes'
                          : 'text_line',
                    promptSummary: promptText,
                  },
                ];

          const rawKeys = Array.isArray(it.answerKeys) ? it.answerKeys : [];
          const normalizedKeys = normalizedFields.map((nf, fIdx) => {
            const matched =
              rawKeys.find(
                (k): k is Record<string, unknown> =>
                  Boolean(k && typeof k === 'object' && String((k as Record<string, unknown>).fieldId ?? '').trim() === nf.id)
              ) ??
              (rawKeys[fIdx] && typeof rawKeys[fIdx] === 'object'
                ? (rawKeys[fIdx] as Record<string, unknown>)
                : undefined);

            const rawAccepted =
              matched?.acceptedAnswers ??
              matched?.expectedAnswers ??
              matched?.answer ??
              matched?.expectedAnswer ??
              (fIdx === 0 ? it.answer ?? it.expectedAnswer : undefined);
            const acceptedAnswers = Array.isArray(rawAccepted)
              ? rawAccepted.map((v) => String(v ?? '').trim()).filter(Boolean)
              : rawAccepted !== undefined && rawAccepted !== null && String(rawAccepted).trim()
                ? [String(rawAccepted).trim()]
                : [];

            const rawGm = String(matched?.gradingMode ?? '').trim();
            const gradingMode = VALID_GRADING_MODES.has(rawGm)
              ? rawGm
              : nf.kind === 'number_box' || nf.kind === 'carry_box'
                ? 'exact_number'
                : nf.kind === 'choice_bubble'
                  ? 'choice_id'
                  : nf.kind === 'multiline_notes'
                    ? 'parent_rubric'
                    : 'normalized_text';

            return {
              fieldId: nf.id,
              acceptedAnswers,
              gradingMode,
              ...(typeof matched?.commonMistakeTag === 'string' && matched.commonMistakeTag.trim()
                ? { commonMistakeTag: matched.commonMistakeTag.trim() }
                : {}),
              socraticHintSeeds: coerceSocraticHints(matched?.socraticHintSeeds, nf.promptSummary),
            };
          });

          const normalizedChoices = Array.isArray(it.choices)
            ? it.choices
                .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
                .map((c, cIdx) => ({
                  value: String(c.value ?? String.fromCharCode(65 + cIdx)).trim(),
                  label: String(c.label ?? c.text ?? c.value ?? `Option ${cIdx + 1}`).trim(),
                }))
            : undefined;

          return {
            id: String(it.id ?? `s${sIdx + 1}_i${iIdx + 1}`).trim() || `s${sIdx + 1}_i${iIdx + 1}`,
            number: itemNumber,
            layout,
            promptText,
            tokens: Array.isArray(it.tokens) ? it.tokens.map((t) => String(t)) : [],
            ...(typeof it.topOperand === 'number' && Number.isFinite(it.topOperand)
              ? { topOperand: Math.round(it.topOperand) }
              : {}),
            ...(typeof it.bottomOperand === 'number' && Number.isFinite(it.bottomOperand)
              ? { bottomOperand: Math.round(it.bottomOperand) }
              : {}),
            ...(operator ? { operator } : {}),
            ...(typeof it.needsCarryBox === 'boolean' ? { needsCarryBox: it.needsCarryBox } : {}),
            ...(normalizedChoices && normalizedChoices.length > 0 ? { choices: normalizedChoices } : {}),
            ...(typeof it.equationStem === 'string' && it.equationStem.trim()
              ? { equationStem: it.equationStem.trim() }
              : {}),
            ...(typeof it.unitSuffix === 'string' && it.unitSuffix.trim()
              ? { unitSuffix: it.unitSuffix.trim() }
              : {}),
            fields: normalizedFields,
            answerKeys: normalizedKeys,
          };
        });

      return {
        heading: String(sec.heading ?? sec.title ?? `Part ${String.fromCharCode(65 + sIdx)}`).trim(),
        ...(visualModel ? { visualModel } : {}),
        items: normalizedItems,
      };
    })
    .filter((sec) => sec.items.length > 0);

  const normalizedWordBank = Array.isArray(obj.wordBank)
    ? obj.wordBank.map((w) => String(w ?? '').trim()).filter(Boolean)
    : undefined;

  return {
    title: String(obj.title ?? '').trim() || `${sourceWorksheet.title} — Practice`,
    subtitle: String(obj.subtitle ?? '').trim(),
    subject: String(obj.subject ?? sourceWorksheet.subject ?? 'math').trim() || 'math',
    gradeBand: coerceGradeBand(obj.gradeBand, sourceWorksheet.gradeBand),
    skillTag: String(obj.skillTag ?? sourceWorksheet.skillTag ?? 'general_practice').trim(),
    challengeMode: canonicalMode,
    pedagogicalRationale:
      String(obj.pedagogicalRationale ?? obj.rationale ?? '').trim() ||
      `Adaptive ${canonicalMode} worksheet generated by GrokBot for ${sourceWorksheet.title}.`,
    instructions:
      String(obj.instructions ?? '').trim() || 'Complete each item carefully and double-check your answers.',
    ...(normalizedWordBank && normalizedWordBank.length > 0 ? { wordBank: normalizedWordBank } : {}),
    rewardCoins:
      typeof obj.rewardCoins === 'number' && Number.isFinite(obj.rewardCoins) && obj.rewardCoins >= 0
        ? Math.min(50, Math.round(obj.rewardCoins))
        : canonicalMode === 'harder'
          ? 20
          : 15,
    sections: normalizedSections,
  };
}

export function tryParseBlueprintJson(
  raw: string,
  context?: {
    sourceWorksheet: Pick<WorksheetDocument, 'title' | 'subject' | 'gradeBand' | 'skillTag'>;
    canonicalMode: CanonicalFollowUpMode;
  }
): { blueprint: WorksheetBlueprint | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { blueprint: null, error: 'Empty response' };
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) {
    return { blueprint: null, error: 'No JSON object found in reply' };
  }
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    const normalized = context ? normalizeLlmBlueprintCandidate(parsed, context) : parsed;
    const validated = WorksheetBlueprintSchema.safeParse(normalized);
    if (validated.success) {
      return { blueprint: validated.data };
    }
    const issueSummary = validated.error.issues
      .slice(0, 4)
      .map((iss) => `${iss.path.join('.')}: ${iss.message}`)
      .join('; ');
    return { blueprint: null, error: `Schema validation failed: ${issueSummary}` };
  } catch (err) {
    return { blueprint: null, error: err instanceof Error ? err.message : 'JSON.parse failed' };
  }
}

export function buildFollowUpBlueprintPrompt(
  input: GenerateAdaptiveFollowUpInput,
  canonicalMode: CanonicalFollowUpMode
): string {
  const { sourceWorksheet, latestAttempt, childName, ageTheme, parentNote, sourcePageText } = input;
  const sourcePrompts = sourceWorksheet.fields
    .slice(0, 14)
    .map((f) => `#${f.index} (${f.kind}): ${f.promptSummary}`)
    .join(' | ');

  const modeGuidance =
    canonicalMode === 'easier'
      ? 'EASIER (Step Down & Scaffold): Reduce complexity by one developmental rung, include a helpful visualModel scaffold (e.g. integer_bars, ten_frame_pair, or word_bank_box), and use 5-8 approachable problems.'
      : canonicalMode === 'harder'
        ? 'HARDER (Level Up & Stretch): Step up one mastery rung in the same subject strand (e.g. two-digit regrouping with needsCarryBox:true and both carry_box + number_box fields, missing-addend equations, multi-state regional map with showCompassRose:true, or expanded vocabulary with 1 distractor word in wordBank), 6-10 problems.'
        : 'SAME CHALLENGE (More Like This / Practice Twin): Keep the EXACT same grade level, skill, and layout structure as the source worksheet, but author 100% BRAND-NEW, ORIGINAL problems (never repeat source problems verbatim!).';

  return [
    'You are an expert K-3 curriculum designer generating a printable, fillable vector worksheet blueprint as strict JSON.',
    'CRITICAL: Return ONLY a single valid JSON object. No markdown fences, no commentary, no greeting, no emojis outside text.',
    'Do NOT return a generic canned example — invent fresh, original problems specifically adapted from the source worksheet below.',
    '',
    `TARGET MODE: ${modeGuidance}`,
    `SOURCE WORKSHEET TITLE: "${sourceWorksheet.title}"`,
    `SUBJECT: ${sourceWorksheet.subject} | GRADE BAND: ${sourceWorksheet.gradeBand} | SKILL TAG: ${sourceWorksheet.skillTag}`,
    sourceWorksheet.wordBank && sourceWorksheet.wordBank.length > 0
      ? `SOURCE WORD BANK: ${JSON.stringify(sourceWorksheet.wordBank)}`
      : '',
    sourcePrompts ? `SOURCE ITEMS: ${sourcePrompts}` : '',
    sourcePageText ? `SOURCE WORKSHEET OCR TEXT: ${sourcePageText.slice(0, 1200)}` : '',
    childName ? `CHILD FIRST NAME: ${childName}` : '',
    ageTheme ? `AGE TIER: ${ageTheme}` : '',
    latestAttempt
      ? `RECENT ATTEMPT: ${latestAttempt.correctCount}/${latestAttempt.autoGradableCount} correct. Missed: ${latestAttempt.missedPromptsSummary.join(', ') || 'none'}.`
      : 'RECENT ATTEMPT: None yet (parent requested an immediate new worksheet version).',
    parentNote ? `PARENT NOTE: ${parentNote}` : '',
    '',
    'REQUIRED JSON SCHEMA:',
    '{',
    '  "title": "Short creative worksheet title",',
    '  "subtitle": "Short subtitle",',
    '  "subject": "math" | "reading" | "geography" | "science" | "writing",',
    '  "gradeBand": "K" | "1" | "2" | "3",',
    '  "skillTag": "snake_case_skill_tag",',
    `  "challengeMode": "${canonicalMode}",`,
    '  "pedagogicalRationale": "1 sentence explaining how this worksheet adapts the source for the child",',
    '  "instructions": "1 short child-friendly direction sentence",',
    '  "wordBank": ["optional", "array", "for vocab/geography/phonics"],',
    `  "rewardCoins": ${canonicalMode === 'harder' ? 20 : 15},`,
    '  "sections": [',
    '    {',
    '      "heading": "Part A — Section Heading",',
    '      "visualModel": {',
    '        "kind": "ten_frame_pair" | "integer_bars" | "number_line_hops" | "base_ten_regroup" | "analog_clock" | "fraction_bars" | "word_bank_box" | "state_map_callouts",',
    '        "caption": "Short diagram caption",',
    '        "// ten_frame_pair or integer_bars": "firstCount (0-20), secondCount (0-20)",',
    '        "// number_line_hops": "min, max, step, startAt, hops: [{delta, label}]",',
    '        "// base_ten_regroup": "tensA, onesA, tensB, onesB",',
    '        "// word_bank_box": "words: [string]",',
    '        "// state_map_callouts": "stateName, regionTitle, showCompassRose (bool), mapVariant (\'single_state\'|\'multi_state_region\'), neighborLabels: [string]"',
    '      },',
    '      "items": [',
    '        {',
    '          "id": "s1_i1",',
    '          "number": 1,',
    '          "layout": "horizontal_equation" | "vertical_regroup_arithmetic" | "word_problem_choices" | "phonics_fill_chunk" | "inline_sentence_blank" | "map_callout_label" | "short_response_ruled",',
    '          "promptText": "Problem text (for inline_sentence_blank include _____ where the blank goes; for vertical_regroup_arithmetic include topOperand, bottomOperand, operator, needsCarryBox)",',
    '          "topOperand": 7,',
    '          "bottomOperand": 5,',
    '          "operator": "+" | "-" | "x",',
    '          "needsCarryBox": false,',
    '          "fields": [',
    '            { "id": "q1", "kind": "number_box" | "carry_box" | "text_line" | "multiline_notes" | "choice_bubble", "promptSummary": "Short label for tutor" }',
    '          ],',
    '          "answerKeys": [',
    '            { "fieldId": "q1", "acceptedAnswers": ["12"], "gradingMode": "exact_number" | "normalized_text" | "choice_id" | "parent_rubric", "socraticHintSeeds": ["Hint 1", "Hint 2", "Hint 3"] }',
    '          ]',
    '        }',
    '      ]',
    '    }',
    '  ]',
    '}',
    'RULES: Every item must have at least 1 field and matching answerKeys. For math vertical_regroup_arithmetic, omit carry_box unless needsCarryBox is true (when true, include a carry_box field first and number_box field second). Verify all arithmetic answers are 100% mathematically correct!',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

/**
 * Generates an adaptive 3-tier (`easier`, `same_challenge`, `harder`) `WorksheetBlueprint`.
 * Legacy `next_challenge` is normalized cleanly to `harder`.
 * Uses live `grokbotRunner` when online & healthy, with rich deterministic offline
 * procedural generators for Math, Geography/Vocabulary, and Phonics.
 */
export async function generateAdaptiveFollowUpBlueprint(
  input: GenerateAdaptiveFollowUpInput
): Promise<{ blueprint: WorksheetBlueprint; engine: 'grokbot' | 'blueprint' }> {
  const { sourceWorksheet, latestAttempt, parentNote, grokbotRunner } = input;
  const canonicalMode = normalizeFollowUpMode(input.mode);

  if (grokbotRunner) {
    const prompt = buildFollowUpBlueprintPrompt(input, canonicalMode);

    try {
      const raw = await grokbotRunner(prompt);
      if (raw) {
        const parsed = tryParseBlueprintJson(raw, { sourceWorksheet, canonicalMode });
        if (parsed.blueprint) {
          console.info(
            `[worksheet-grokbot] Generated live GrokBot blueprint "${parsed.blueprint.title}" (mode=${canonicalMode}, sections=${parsed.blueprint.sections.length})`
          );
          return {
            blueprint: {
              ...parsed.blueprint,
              challengeMode: normalizeFollowUpMode(parsed.blueprint.challengeMode),
            },
            engine: 'grokbot',
          };
        }
        console.warn(
          `[worksheet-grokbot] Falling back to offline template (parse error: ${parsed.error}; rawPreview=${raw.slice(0, 180).replace(/\s+/g, ' ')})`
        );
      } else {
        console.warn('[worksheet-grokbot] Falling back to offline template (grokbotRunner returned null/empty)');
      }
    } catch (err) {
      console.warn(
        `[worksheet-grokbot] Falling back to offline template (runner threw: ${err instanceof Error ? err.message : String(err)})`
      );
    }
  }

  const subjectLow = (sourceWorksheet.subject || 'math').toLowerCase();
  const skillLow = (sourceWorksheet.skillTag || '').toLowerCase();
  const titleLow = (sourceWorksheet.title || '').toLowerCase();

  const isMathExplicit =
    subjectLow.includes('math') ||
    skillLow.includes('addition') ||
    skillLow.includes('vertical') ||
    skillLow.includes('regroup') ||
    skillLow.includes('bridging') ||
    skillLow.includes('subtract');

  const isPhonicsExplicit =
    skillLow.includes('phonics') ||
    skillLow.includes('cvc') ||
    skillLow.includes('vowel') ||
    subjectLow.includes('phon');

  const isGeographyOrVocab =
    !isMathExplicit &&
    !isPhonicsExplicit &&
    (subjectLow.includes('geo') ||
      subjectLow.includes('social') ||
      subjectLow.includes('vocab') ||
      subjectLow.includes('language') ||
      subjectLow.includes('ela') ||
      skillLow.includes('geo') ||
      skillLow.includes('map') ||
      skillLow.includes('state') ||
      skillLow.includes('vocab') ||
      skillLow.includes('word_bank') ||
      titleLow.includes('map') ||
      titleLow.includes('geography') ||
      titleLow.includes('vocabulary') ||
      (Array.isArray(sourceWorksheet.wordBank) && sourceWorksheet.wordBank.length > 0));

  if (isGeographyOrVocab) {
    return {
      blueprint: buildGeographyVocabFollowUpBlueprint(sourceWorksheet, canonicalMode, parentNote),
      engine: 'blueprint',
    };
  }

  if (
    isPhonicsExplicit ||
    subjectLow.includes('read') ||
    subjectLow.includes('writ')
  ) {
    return {
      blueprint: buildPhonicsFollowUpBlueprint(sourceWorksheet, canonicalMode, parentNote),
      engine: 'blueprint',
    };
  }

  if (canonicalMode === 'easier') {
    return {
      blueprint: buildMathEasierBlueprint(sourceWorksheet, latestAttempt, parentNote),
      engine: 'blueprint',
    };
  }

  if (canonicalMode === 'harder') {
    return {
      blueprint: buildTwoDigitRegroupingHarderBlueprint(
        sourceWorksheet,
        latestAttempt,
        parentNote
      ),
      engine: 'blueprint',
    };
  }

  return {
    blueprint: buildMathSameChallengeBlueprint(sourceWorksheet, latestAttempt, parentNote),
    engine: 'blueprint',
  };
}
