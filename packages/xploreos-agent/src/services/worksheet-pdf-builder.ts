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
  type AgeTheme,
  type WorksheetAnswerKeyEntry,
  type WorksheetAttemptSummary,
  type WorksheetBlueprint,
  type WorksheetBlueprintItem,
  type WorksheetBlueprintSection,
  type WorksheetChoiceOption,
  type WorksheetDocument,
  type WorksheetFieldSpec,
  type WorksheetGradeBand,
} from '@xploreos/shared';
import {
  COLOR_AMBER,
  COLOR_COBALT,
  COLOR_COBALT_SOFT,
  COLOR_INK,
  COLOR_MUTED,
  COLOR_PAPER_BORDER,
  COLOR_SOFT_CARD,
  COLOR_WHITE,
  drawDaylightIvoryPage,
  drawSimpleSanitizedSvg,
  drawVisualDiagramSpec,
  renderBlueprintPreviewPng,
  toPdfSafeText,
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
    const headerEstimate = 24 + (section.visualModel ? 96 : 0) + 120;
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

    // Optional visual model
    if (section.visualModel) {
      ensureSpace(96);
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

    // Collect answer keys for all items in this section
    for (const item of section.items) {
      for (const ak of item.answerKeys) {
        answerKey.push(ak);
      }
    }

    const allVertical = section.items.every((it) => it.layout === 'vertical_regroup_arithmetic');
    const allHorizontal = section.items.every((it) => it.layout === 'horizontal_equation');

    if (allVertical) {
      const cols = 3;
      const colGap = 14;
      const cardW = (contentW - colGap * (cols - 1)) / cols;
      const cardH = 120;
      const rowGap = 12;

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
            x: cardX + 9,
            y: cardY + cardH - 16,
            size: 9.5,
            font: fontBold,
            color: COLOR_MUTED,
          });

          const topVal = String(item.topOperand ?? 27);
          const botVal = String(item.bottomOperand ?? 15);
          const op = item.operator ?? '+';
          const centerX = cardX + cardW / 2;

          // Carry box above tens column
          const carryField = item.fields.find((f) => f.kind === 'carry_box');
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

          ctx.page.drawText(topVal.padStart(3, ' '), {
            x: centerX - 24,
            y: cardY + 62,
            size: 18,
            font: fontMono,
            color: COLOR_INK,
          });
          ctx.page.drawText(`${op}${botVal.padStart(2, ' ')}`, {
            x: centerX - 24,
            y: cardY + 41,
            size: 18,
            font: fontMono,
            color: COLOR_INK,
          });
          ctx.page.drawLine({
            start: { x: centerX - 30, y: cardY + 35 },
            end: { x: centerX + 28, y: cardY + 35 },
            thickness: 1.6,
            color: COLOR_INK,
          });

          const ansField = item.fields.find((f) => f.kind !== 'carry_box') ?? item.fields[0];
          if (ansField) {
            registerField(ctx.page, ctx.pageIndex, {
              id: ansField.id,
              kind: ansField.kind,
              promptSummary: ansField.promptSummary,
              xPt: centerX - 28,
              yPt: cardY + 8,
              wPt: 58,
              hPt: 23,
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
      const cardH = 54;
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
            y: cardY + 21,
            size: 11,
            font: fontBold,
            color: COLOR_MUTED,
          });
          ctx.page.drawText(toPdfSafeText(item.promptText), {
            x: cardX + 34,
            y: cardY + 20,
            size: 16,
            font: fontBold,
            color: COLOR_INK,
          });

          const ansField = item.fields[0];
          if (ansField) {
            registerField(ctx.page, ctx.pageIndex, {
              id: ansField.id,
              kind: ansField.kind,
              promptSummary: ansField.promptSummary,
              xPt: cardX + cardW - 68,
              yPt: cardY + 12,
              wPt: 56,
              hPt: 30,
              maxLength: ansField.maxLength ?? 5,
            });
          }
        });
        ctx.cursorY -= cardH + rowGap;
      }
      ctx.cursorY -= 6;
      continue;
    }

    // Full-width cards: word_problem_choices, phonics_fill_chunk, short_response_ruled, or mixed items
    for (const item of section.items) {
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

  return {
    pdfBytes,
    pageCount: pages.length,
    fields,
    answerKey,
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
  mode: 'same_challenge' | 'next_challenge';
  parentNote?: string;
  grokbotRunner?: (prompt: string) => Promise<string | null>;
}

function extractMissedPairs(missedPrompts: string[]): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  for (const p of missedPrompts) {
    const m = /\b(\d{1,2})\s*\+\s*(\d{1,2})\b/.exec(p);
    if (m) {
      pairs.push([Number(m[1]), Number(m[2])]);
    }
  }
  return pairs;
}

function buildBridgingTenSameChallengeBlueprint(
  source: WorksheetDocument,
  attempt: WorksheetAttemptSummary | null | undefined,
  parentNote?: string
): WorksheetBlueprint {
  const missedPairs = extractMissedPairs(attempt?.missedPromptsSummary ?? []);
  const canonicalPool: Array<[number, number]> = [
    [8, 7],
    [9, 6],
    [8, 6],
    [9, 7],
    [7, 8],
    [6, 9],
    [8, 5],
    [9, 5],
  ];

  // Prioritize missed pairs first, then fill to 6 unique bridging-ten items
  const chosen: Array<[number, number]> = [];
  const seen = new Set<string>();
  for (const pair of [...missedPairs, ...canonicalPool]) {
    const key = `${pair[0]}+${pair[1]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    chosen.push(pair);
    if (chosen.length >= 6) break;
  }

  const [leadA, leadB] = chosen[0] ?? [8, 7];

  const items: WorksheetBlueprintItem[] = chosen.map(([a, b], idx) => {
    const sum = a + b;
    const toTen = Math.max(1, 10 - a);
    const rem = Math.max(0, b - toTen);
    const fid = `f${idx + 1}`;
    return {
      id: `item_${idx + 1}`,
      number: idx + 1,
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
            `Start at ${a} on the ten-frame — how many hops fill the first ten?`,
            `Split ${b} into ${toTen} to make 10, plus how many left over?`,
            `Once you make 10, add the remaining ${rem} — what total do you land on?`,
          ],
        },
      ],
    };
  });

  const missedSummary =
    attempt && attempt.missedPromptsSummary.length > 0
      ? `Reinforces missed bridging-ten sums (${attempt.missedPromptsSummary.slice(0, 3).join(', ')})`
      : 'Reinforces make-ten bridging addition facts within 20';

  return {
    title: 'Bridging Ten — Make-10 Practice Lab',
    subtitle: 'Reinforcement Set · Visual Ten-Frames',
    subject: source.subject || 'math',
    gradeBand: source.gradeBand,
    skillTag: 'addition_bridging_ten',
    challengeMode: 'same_challenge',
    pedagogicalRationale: parentNote
      ? `${missedSummary}. Parent note: ${parentNote}.`
      : `${missedSummary} using ten-frame bridge scaffolding.`,
    instructions:
      'Use the ten-frames to make 10 first, then add the leftover dots to find each sum!',
    rewardCoins: source.rewardCoins || 15,
    sections: [
      {
        heading: 'Part A — Make 10 & Add On',
        visualModel: {
          kind: 'ten_frame_pair',
          firstCount: Math.min(10, leadA),
          secondCount: Math.min(10, leadB),
          caption: `Bridge ${leadA} + ${leadB} by filling 10 first`,
        },
        items,
      },
    ],
  };
}

function buildTwoDigitRegroupingNextChallengeBlueprint(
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

  const pineTreeSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><polygon points="32,6 14,34 50,34" fill="#DCE9FE" stroke="#18181B" stroke-width="2"/><polygon points="32,22 10,50 54,50" fill="#DCE9FE" stroke="#18181B" stroke-width="2"/><rect x="28" y="50" width="8" height="10" fill="#D97706" stroke="#18181B" stroke-width="1.5"/></svg>';

  const partBItems: WorksheetBlueprintItem[] = [
    {
      id: 'wp_1',
      number: 7,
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
    subtitle: 'Next Challenge · Number Line Hops + Base-Ten Regrouping',
    subject: 'math',
    gradeBand: nextGrade,
    skillTag: 'two_digit_regrouping',
    challengeMode: 'next_challenge',
    pedagogicalRationale: parentNote
      ? `${scoreNote} Advances bridging-ten mastery to 2-digit regrouping with visual scaffolds. Parent note: ${parentNote}.`
      : `${scoreNote} Advances bridging-ten mastery to 2-digit regrouping with carry boxes and a story problem.`,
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
        heading: 'Part B — Word Problem: The Whispering Pines Trail',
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
        items: partBItems,
      },
    ],
  };
}

function buildPhonicsFollowUpBlueprint(
  source: WorksheetDocument,
  mode: 'same_challenge' | 'next_challenge',
  parentNote?: string
): WorksheetBlueprint {
  const isNext = mode === 'next_challenge';
  const words = isNext
    ? [
        { stem: 'r___n (falls from clouds)', answer: 'ai', full: 'rain' },
        { stem: 'n___t (when stars shine)', answer: 'igh', full: 'night' },
        { stem: 'tr___n (rides on tracks)', answer: 'ai', full: 'train' },
        { stem: 'l___t (glows from a lantern)', answer: 'igh', full: 'light' },
        { stem: 'sn___l (carries a spiral shell)', answer: 'ai', full: 'snail' },
      ]
    : [
        { stem: 'c___t (purrs softly)', answer: 'a', full: 'cat' },
        { stem: 'd___g (wags its tail)', answer: 'o', full: 'dog' },
        { stem: 's___n (shines bright yellow)', answer: 'u', full: 'sun' },
        { stem: 'p___g (rolls in mud)', answer: 'i', full: 'pig' },
        { stem: 'b___d (cozy place to sleep)', answer: 'e', full: 'bed' },
      ];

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
          commonMistakeTag: isNext ? 'vowel_team_confusion' : 'short_vowel_swap',
          socraticHintSeeds: [
            'Say the clue word out loud slowly — what middle vowel sound do you hear?',
            'Check the Word & Chunk Bank above — which sound team makes that long sound?',
            'Try blending the first consonant with a team from the bank to test how it sounds!',
          ],
        },
      ],
    };
  });

  return {
    title: isNext ? 'Vowel Team Explorer: ai & igh' : 'CVC Short-Vowel Sound Lab',
    subtitle: isNext ? 'Next Challenge · Long Vowel Teams' : 'Reinforcement · Short Vowels',
    subject: 'reading',
    gradeBand: isNext && source.gradeBand === 'K' ? '1' : source.gradeBand,
    skillTag: isNext ? 'phonics_vowel_teams_ai_igh' : 'phonics_cvc_short_vowels',
    challengeMode: mode,
    pedagogicalRationale: parentNote
      ? `Phonics ${mode} worksheet. Parent note: ${parentNote}.`
      : isNext
        ? 'Advances CVC short-vowel mastery into long-vowel teams (ai, igh).'
        : 'Reinforces short-vowel CVC decoding and spelling.',
    instructions:
      'Pick the matching sound chunk from the Word Bank and type it cleanly into each blank!',
    rewardCoins: source.rewardCoins || 15,
    sections: [
      {
        heading: isNext ? 'Part A — Vowel Team Chunks (ai / igh)' : 'Part A — Short Vowel Builder',
        visualModel: {
          kind: 'word_bank_box',
          words: isNext ? ['ai', 'igh', 'rain', 'night', 'train', 'light', 'snail'] : ['a', 'e', 'i', 'o', 'u'],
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
            promptText: isNext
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

function tryParseBlueprintJson(raw: string): WorksheetBlueprint | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    const validated = WorksheetBlueprintSchema.safeParse(parsed);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}

/**
 * Generates an adaptive `same_challenge` or `next_challenge` `WorksheetBlueprint`.
 * Uses live `grokbotRunner` when online & healthy, with a rich deterministic offline
 * procedural generator fallback so it ALWAYS succeeds cleanly offline or when AI is paused.
 */
export async function generateAdaptiveFollowUpBlueprint(
  input: GenerateAdaptiveFollowUpInput
): Promise<{ blueprint: WorksheetBlueprint; engine: 'grokbot' | 'blueprint' }> {
  const { sourceWorksheet, latestAttempt, childName, ageTheme, mode, parentNote, grokbotRunner } = input;

  if (grokbotRunner) {
    const prompt = [
      'Return ONLY valid JSON matching WorksheetBlueprintSchema (no prose, no markdown outside JSON).',
      `Mode: ${mode}.`,
      `Source worksheet: "${sourceWorksheet.title}" (subject: ${sourceWorksheet.subject}, gradeBand: ${sourceWorksheet.gradeBand}, skillTag: ${sourceWorksheet.skillTag}).`,
      childName ? `Child first name: ${childName}.` : '',
      ageTheme ? `Age theme: ${ageTheme}.` : '',
      latestAttempt
        ? `Attempt score: ${latestAttempt.correctCount}/${latestAttempt.autoGradableCount}. Missed prompts: ${latestAttempt.missedPromptsSummary.join(', ') || 'none'}. Hints by field: ${JSON.stringify(latestAttempt.hintsByField)}.`
        : 'No attempt yet; base on source worksheet.',
      parentNote ? `Parent instruction: ${parentNote}.` : '',
      'Include crisp visualModel (ten_frame_pair, number_line_hops, base_ten_regroup, or word_bank_box) and 3-rung socraticHintSeeds per answer key.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const raw = await grokbotRunner(prompt);
      if (raw) {
        const parsed = tryParseBlueprintJson(raw);
        if (parsed) {
          return { blueprint: parsed, engine: 'grokbot' };
        }
      }
    } catch {
      // Fall through cleanly to deterministic procedural generator
    }
  }

  const subjectLow = (sourceWorksheet.subject || 'math').toLowerCase();
  const skillLow = (sourceWorksheet.skillTag || '').toLowerCase();

  if (
    subjectLow.includes('read') ||
    subjectLow.includes('phon') ||
    subjectLow.includes('writ') ||
    skillLow.includes('phonics') ||
    skillLow.includes('cvc') ||
    skillLow.includes('vowel')
  ) {
    return {
      blueprint: buildPhonicsFollowUpBlueprint(sourceWorksheet, mode, parentNote),
      engine: 'blueprint',
    };
  }

  if (mode === 'next_challenge') {
    return {
      blueprint: buildTwoDigitRegroupingNextChallengeBlueprint(
        sourceWorksheet,
        latestAttempt,
        parentNote
      ),
      engine: 'blueprint',
    };
  }

  return {
    blueprint: buildBridgingTenSameChallengeBlueprint(sourceWorksheet, latestAttempt, parentNote),
    engine: 'blueprint',
  };
}
