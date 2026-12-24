import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type {
  WorksheetAnswerKeyEntry,
  WorksheetFieldSpec,
  WorksheetGradeBand,
} from '@xploreos/shared';

export interface DemoWorksheetProblem {
  id: string;
  prompt: string;
  answer: string;
  acceptedAnswers?: string[];
  hintSeeds?: [string, string, string];
  kind?: 'number_box' | 'text_line';
}

export interface BuildDemoPdfInput {
  title: string;
  subtitle: string;
  subject: string;
  gradeBand: WorksheetGradeBand;
  skillTag: string;
  studentName?: string;
  instructions: string;
  scaffoldKind?: 'ten_frame' | 'number_line' | 'elkonin';
  problems: DemoWorksheetProblem[];
  oerAttribution?: string;
}

export interface BuiltDemoPdf {
  pdfBytes: Uint8Array;
  fields: WorksheetFieldSpec[];
  answerKey: WorksheetAnswerKeyEntry[];
  previewDataUrl: string;
  pageCount: number;
}

const PAGE_W = 612;
const PAGE_H = 792;

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toWinAnsiSafe(str: string): string {
  return str
    .replace(/★/g, '*')
    .replace(/→/g, '->')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function buildSvgPreview(input: BuildDemoPdfInput): string {
  const rows = input.problems.slice(0, 6);
  const cards = rows
    .map((p, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 36 + col * 276;
      const y = 212 + row * 155;
      return `
        <rect x="${x}" y="${y}" width="260" height="134" rx="10" fill="#FFFFFF" stroke="#D6CFC2" stroke-width="1.5"/>
        <circle cx="${x + 22}" cy="${y + 24}" r="11" fill="#18181B"/>
        <text x="${x + 22}" y="${y + 28}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="700" fill="#FAF7F0">${idx + 1}</text>
        <text x="${x + 42}" y="${y + 28}" font-family="system-ui,sans-serif" font-size="14" font-weight="700" fill="#18181B">${escapeXml(p.prompt.slice(0, 30))}</text>
        <rect x="${x + 18}" y="${y + 72}" width="110" height="38" rx="6" fill="#FEF9C3" stroke="#D97706" stroke-width="1.5"/>
        <text x="${x + 28}" y="${y + 96}" font-family="monospace" font-size="12" fill="#92400E">Answer</text>
      `;
    })
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE_W} ${PAGE_H}" width="${PAGE_W}" height="${PAGE_H}">
    <rect width="${PAGE_W}" height="${PAGE_H}" fill="#FAF7F0"/>
    <rect x="28" y="28" width="556" height="84" rx="12" fill="#18181B"/>
    <text x="48" y="60" font-family="system-ui,sans-serif" font-size="20" font-weight="800" fill="#FAF7F0">${escapeXml(input.title.slice(0, 46))}</text>
    <text x="48" y="84" font-family="system-ui,sans-serif" font-size="12" fill="#CBD5E1">${escapeXml(input.subtitle.slice(0, 68))}</text>
    <rect x="466" y="44" width="98" height="24" rx="12" fill="#F59E0B"/>
    <text x="515" y="60" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="700" fill="#18181B">Grade ${escapeXml(input.gradeBand)} · ${escapeXml(input.subject)}</text>
    <rect x="36" y="128" width="540" height="66" rx="10" fill="#F3EDE0" stroke="#D6CFC2"/>
    <text x="52" y="152" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#18181B">Explorer: ${escapeXml(input.studentName ?? 'Leo')} · Daylight Ivory Vector Fillable PDF</text>
    <text x="52" y="174" font-family="system-ui,sans-serif" font-size="11" fill="#475569">${escapeXml(input.instructions.slice(0, 82))}</text>
    ${cards}
    <text x="36" y="756" font-family="system-ui,sans-serif" font-size="10" fill="#64748B">${escapeXml(input.oerAttribution ?? 'XploreOS Honors OER · Built Client-Side via pdf-lib')}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function buildDemoFillablePdf(input: BuildDemoPdfInput): Promise<BuiltDemoPdf> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(input.title);
  pdfDoc.setSubject(`${input.subject} · Grade ${input.gradeBand}`);
  pdfDoc.setCreator('XploreOS Web Demo (pdf-lib)');

  const page = pdfDoc.addPage([PAGE_W, PAGE_H]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const form = pdfDoc.getForm();

  // Daylight Ivory (#FAF7F0) background
  page.drawRectangle({
    x: 0,
    y: 0,
    width: PAGE_W,
    height: PAGE_H,
    color: rgb(0.98, 0.969, 0.941),
  });

  // Top obsidian banner
  page.drawRectangle({
    x: 30,
    y: PAGE_H - 110,
    width: PAGE_W - 60,
    height: 80,
    color: rgb(0.094, 0.094, 0.106),
  });
  page.drawText(toWinAnsiSafe(input.title).slice(0, 52), {
    x: 48,
    y: PAGE_H - 62,
    size: 18,
    font: fontBold,
    color: rgb(0.98, 0.969, 0.941),
  });
  page.drawText(toWinAnsiSafe(input.subtitle).slice(0, 74), {
    x: 48,
    y: PAGE_H - 86,
    size: 10.5,
    font: fontRegular,
    color: rgb(0.796, 0.835, 0.882),
  });

  // Grade pill
  page.drawRectangle({
    x: PAGE_W - 148,
    y: PAGE_H - 68,
    width: 104,
    height: 22,
    color: rgb(0.961, 0.62, 0.043),
  });
  page.drawText(toWinAnsiSafe(`Gr ${input.gradeBand} - ${input.subject.slice(0, 10)}`), {
    x: PAGE_W - 140,
    y: PAGE_H - 61,
    size: 9.5,
    font: fontBold,
    color: rgb(0.094, 0.094, 0.106),
  });

  // Instructions + Visual Scaffold strip
  const stripY = PAGE_H - 196;
  page.drawRectangle({
    x: 30,
    y: stripY,
    width: PAGE_W - 60,
    height: 72,
    color: rgb(0.953, 0.929, 0.878),
    borderColor: rgb(0.839, 0.812, 0.761),
    borderWidth: 1,
  });
  page.drawText(toWinAnsiSafe(`Explorer: ${input.studentName ?? 'Leo'}   |   Skill: ${input.skillTag}`), {
    x: 44,
    y: stripY + 50,
    size: 10.5,
    font: fontBold,
    color: rgb(0.094, 0.094, 0.106),
  });
  page.drawText(toWinAnsiSafe(input.instructions).slice(0, 88), {
    x: 44,
    y: stripY + 32,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.28, 0.33, 0.41),
  });

  // Draw tactile visual scaffold (Ten-Frame or Number Line or Elkonin boxes)
  const scaffold = input.scaffoldKind ?? 'ten_frame';
  if (scaffold === 'ten_frame') {
    for (let i = 0; i < 10; i++) {
      const bx = 44 + (i % 5) * 18;
      const by = stripY + (i < 5 ? 12 : 4);
      page.drawRectangle({
        x: bx,
        y: by,
        width: 14,
        height: 7,
        borderColor: rgb(0.18, 0.24, 0.32),
        borderWidth: 0.75,
        color: i < 8 ? rgb(0.961, 0.62, 0.043) : rgb(1, 1, 1),
      });
    }
    page.drawText('Make-a-Ten Helper Frame', {
      x: 144,
      y: stripY + 10,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.35, 0.4, 0.48),
    });
  } else if (scaffold === 'number_line') {
    page.drawLine({
      start: { x: 44, y: stripY + 12 },
      end: { x: 264, y: stripY + 12 },
      thickness: 1.2,
      color: rgb(0.18, 0.24, 0.32),
    });
    for (let n = 0; n <= 10; n++) {
      const tx = 44 + n * 22;
      page.drawLine({
        start: { x: tx, y: stripY + 8 },
        end: { x: tx, y: stripY + 16 },
        thickness: 1,
        color: rgb(0.18, 0.24, 0.32),
      });
    }
  } else {
    for (let b = 0; b < 4; b++) {
      page.drawRectangle({
        x: 44 + b * 24,
        y: stripY + 6,
        width: 20,
        height: 16,
        borderColor: rgb(0.06, 0.725, 0.506),
        borderWidth: 1,
        color: rgb(1, 1, 1),
      });
    }
    page.drawText('Tap each sound box!', {
      x: 148,
      y: stripY + 11,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.35, 0.4, 0.48),
    });
  }

  const fields: WorksheetFieldSpec[] = [];
  const answerKey: WorksheetAnswerKeyEntry[] = [];
  const items = input.problems.slice(0, 6);

  items.forEach((prob, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cardW = 266;
    const cardH = 148;
    const cardX = 30 + col * 286;
    const cardY = PAGE_H - 362 - row * 168;

    page.drawRectangle({
      x: cardX,
      y: cardY,
      width: cardW,
      height: cardH,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.839, 0.812, 0.761),
      borderWidth: 1.2,
    });

    // Problem badge
    page.drawRectangle({
      x: cardX + 12,
      y: cardY + cardH - 32,
      width: 22,
      height: 20,
      color: rgb(0.094, 0.094, 0.106),
    });
    page.drawText(String(idx + 1), {
      x: cardX + 19,
      y: cardY + cardH - 26,
      size: 11,
      font: fontBold,
      color: rgb(0.98, 0.969, 0.941),
    });

    // Prompt text (wrap up to 2 lines cleanly)
    const safePrompt = toWinAnsiSafe(prob.prompt);
    const promptLine1 = safePrompt.slice(0, 34);
    const promptLine2 = safePrompt.length > 34 ? safePrompt.slice(34, 68) : '';
    page.drawText(promptLine1, {
      x: cardX + 42,
      y: cardY + cardH - 27,
      size: 12.5,
      font: fontBold,
      color: rgb(0.094, 0.094, 0.106),
    });
    if (promptLine2) {
      page.drawText(promptLine2, {
        x: cardX + 42,
        y: cardY + cardH - 44,
        size: 11.5,
        font: fontRegular,
        color: rgb(0.24, 0.28, 0.34),
      });
    }

    // Real interactive AcroForm field
    const fieldId = prob.id || `q${idx + 1}`;
    const boxX = cardX + 18;
    const boxY = cardY + 24;
    const boxW = 128;
    const boxH = 34;

    const textField = form.createTextField(fieldId);
    textField.setText('');
    textField.addToPage(page, {
      x: boxX,
      y: boxY,
      width: boxW,
      height: boxH,
      backgroundColor: rgb(0.996, 0.976, 0.765),
      borderColor: rgb(0.851, 0.467, 0.024),
      borderWidth: 1.4,
      textColor: rgb(0.094, 0.094, 0.106),
    });

    // Normalized top-left percentage rect for XplorePreview overlay alignment
    const topY = PAGE_H - (boxY + boxH);
    const kind = prob.kind ?? (/^-?\d+(\.\d+)?$/.test(prob.answer.trim()) ? 'number_box' : 'text_line');

    fields.push({
      id: fieldId,
      index: idx + 1,
      page: 0,
      kind,
      rectPct: {
        x: Number((boxX / PAGE_W).toFixed(4)),
        y: Number((topY / PAGE_H).toFixed(4)),
        w: Number((boxW / PAGE_W).toFixed(4)),
        h: Number((boxH / PAGE_H).toFixed(4)),
      },
      promptSummary: prob.prompt,
      maxLength: kind === 'number_box' ? 8 : 24,
      tabOrder: idx,
    });

    answerKey.push({
      fieldId,
      acceptedAnswers: prob.acceptedAnswers?.length ? prob.acceptedAnswers : [prob.answer],
      gradingMode: kind === 'number_box' ? 'exact_number' : 'normalized_text',
      socraticHintSeeds: prob.hintSeeds ?? [
        'Take a slow breath and look at the numbers in this box first.',
        'Try making a friendly 10 or tapping the helper frame at the top.',
        'Count up step by step from the bigger part — what number do you land on?',
      ],
    });
  });

  // Footer attribution
  page.drawText(
    toWinAnsiSafe(
      input.oerAttribution ?? 'XploreOS Honors OER - Interactive Daylight Ivory Fillable PDF (pdf-lib)'
    ),
    {
      x: 32,
      y: 26,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.42, 0.45, 0.5),
    }
  );

  const pdfBytes = await pdfDoc.save();
  return {
    pdfBytes,
    fields,
    answerKey,
    previewDataUrl: buildSvgPreview(input),
    pageCount: 1,
  };
}
