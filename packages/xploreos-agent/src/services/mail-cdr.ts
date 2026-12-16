import PostalMime from 'postal-mime';
import sharp from 'sharp';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { MailAttachment, MailContact } from '@xploreos/shared';

const execFileAsync = promisify(execFile);

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/webm',
  'audio/aac',
]);

const BLOCKED_EXTENSIONS = new Set([
  '.pdf',
  '.zip',
  '.rar',
  '.7z',
  '.tar',
  '.gz',
  '.svg',
  '.html',
  '.htm',
  '.xhtml',
  '.exe',
  '.msi',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.js',
  '.mjs',
  '.cjs',
  '.vbs',
  '.scr',
  '.dmg',
  '.pkg',
  '.apk',
  '.docm',
  '.xlsm',
]);

export interface CdrMailParty {
  name: string;
  address: string;
}

export interface CdrSanitizedInbound {
  senderEmail: string;
  senderDisplayName: string;
  spfOrDkimPassed: boolean;
  authHeader: string;
  subjectPlain: string;
  bodySanitizedPlain: string;
  attachments: MailAttachment[];
  droppedAttachments: string[];
  recipients: CdrMailParty[];
  childHint: string | null;
}

export interface Stage1GateDecision {
  status: 'delivered' | 'quarantined';
  reason: string | null;
}

export function evaluateStage1Gate(
  contact: MailContact | null,
  spfOrDkimPassed: boolean
): Stage1GateDecision {
  if (!contact) {
    return {
      status: 'quarantined',
      reason: 'Sender address is not on the family allowlist',
    };
  }
  if (!spfOrDkimPassed) {
    return {
      status: 'quarantined',
      reason: 'Email failed SPF/DKIM sender authentication check',
    };
  }
  if (contact.alwaysReviewInbound) {
    return {
      status: 'quarantined',
      reason: 'Contact policy requires parent review on inbound messages',
    };
  }
  return { status: 'delivered', reason: null };
}

function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
  };
  return input
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39|apos);/gi, (m) => named[m.toLowerCase()] ?? m)
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

export function stripHtmlToPlainText(html: string): string {
  const withoutDangerousBlocks = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<head\b[\s\S]*?<\/head>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const withLineBreaks = withoutDangerousBlocks
    .replace(
      /<a\b[^>]*\bhref\s*=\s*(?:"(?:https?:|mailto:|www\.|\/\/)[^"]*"|'(?:https?:|mailto:|www\.|\/\/)[^']*'|(?:https?:|mailto:|www\.|\/\/)[^\s>]+)[^>]*>([\s\S]*?)<\/a>/gi,
      '$1 [link hidden by Parent]'
    )
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote|section|article)>/gi, '\n')
    .replace(/<blockquote\b[^>]*>/gi, '\n> ');

  const stripped = withLineBreaks.replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(stripped);
}

export function stripQuotedReplyChains(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const kept: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    if (
      /^On .+ wrote:\s*$/i.test(trimmed) ||
      /^-{2,}\s*Original Message\s*-{2,}$/i.test(trimmed) ||
      /^-{2,}\s*Forwarded message\s*-{2,}$/i.test(trimmed) ||
      /^_{5,}$/.test(trimmed)
    ) {
      break;
    }

    if (i > 0 && /^From:\s+.*@.*$/i.test(trimmed)) {
      break;
    }

    if (/^\s*>/.test(line)) {
      continue;
    }

    kept.push(line);
  }

  return kept.join('\n');
}

export function scrubUrlsAndDomains(text: string): string {
  return text
    .replace(/https?:\/\/[^\s<>"')]+/gi, '[link hidden by Parent]')
    .replace(/mailto:[^\s<>"')]+/gi, '[link hidden by Parent]')
    .replace(/\bwww\.[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?:\/[^\s<>"')]*)?/gi, '[link hidden by Parent]')
    .replace(
      /(?<![@\w.-])\b(?:[a-zA-Z0-9-]+\.)+(?:com|org|net|io|co|gov|edu|app|dev|tv|me|gg|xyz|ly|info|biz|example|uk|ca|de|fr)(?:\/[^\s<>"')]*)?\b/gi,
      '[link hidden by Parent]'
    )
    .replace(/(?:\[link hidden by Parent\]\s*){2,}/g, '[link hidden by Parent] ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function flattenMailParties(input: unknown): CdrMailParty[] {
  if (!input) return [];
  const list = Array.isArray(input) ? input : [input];
  const parties: CdrMailParty[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { name?: unknown; address?: unknown; group?: unknown };
    if (Array.isArray(record.group)) parties.push(...flattenMailParties(record.group));
    const address = typeof record.address === 'string' ? record.address.trim().toLowerCase() : '';
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    if (address || name) parties.push({ name, address });
  }
  return parties;
}

export function sanitizePlainTextBody(rawText: string): string {
  const withoutHtml = /<[a-z!/][^>]*>/i.test(rawText) ? stripHtmlToPlainText(rawText) : rawText;
  const withoutReplies = stripQuotedReplyChains(withoutHtml);
  return scrubUrlsAndDomains(withoutReplies).slice(0, 2000);
}

export async function reconstructImageToWebp(
  inputBuffer: Buffer,
  mediaOutDir: string
): Promise<MailAttachment | null> {
  await fs.mkdir(mediaOutDir, { recursive: true });
  const outName = `${crypto.randomUUID()}.webp`;
  const outPath = path.join(mediaOutDir, outName);
  try {
    // Pixel-level reconstruction: auto-orient, resize max 1280x1280, strip all EXIF/metadata
    await sharp(inputBuffer)
      .rotate()
      .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 })
      .toFile(outPath);
    return { type: 'image', filename: outName, localUrl: `/media/mail/${outName}` };
  } catch (err) {
    console.warn('[xploreos-cdr] Image CDR reconstruction skipped corrupt/unsupported buffer:', err);
    await fs.unlink(outPath).catch(() => {});
    return null;
  }
}

export async function transcodeAudioToOgg(
  inputBuffer: Buffer,
  mediaOutDir: string,
  extHint = 'bin'
): Promise<MailAttachment | null> {
  await fs.mkdir(mediaOutDir, { recursive: true });
  const id = crypto.randomUUID();
  const safeHint = extHint.replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'bin';
  const tempIn = path.join(os.tmpdir(), `xploreos-cdr-${id}.${safeHint}`);
  const outName = `${id}.ogg`;
  const outPath = path.join(mediaOutDir, outName);

  try {
    await fs.writeFile(tempIn, inputBuffer);
    await execFileAsync(
      'ffmpeg',
      ['-y', '-i', tempIn, '-t', '120', '-vn', '-c:a', 'libvorbis', '-q:a', '4', outPath],
      { timeout: 30_000 }
    );
    const stat = await fs.stat(outPath).catch(() => null);
    if (!stat || stat.size === 0) {
      await fs.unlink(outPath).catch(() => {});
      return null;
    }
    return { type: 'audio', filename: outName, localUrl: `/media/mail/${outName}` };
  } catch (err) {
    console.warn(
      '[xploreos-cdr] Audio CDR transcode skipped (ffmpeg unavailable or corrupt audio buffer):',
      err instanceof Error ? err.message : err
    );
    await fs.unlink(outPath).catch(() => {});
    return null;
  } finally {
    await fs.unlink(tempIn).catch(() => {});
  }
}

export async function sanitizeInboundMime(
  rawMimeBuffer: Buffer,
  mediaOutDir: string
): Promise<CdrSanitizedInbound> {
  await fs.mkdir(mediaOutDir, { recursive: true });

  // Stage 2: Parse RFC-822 MIME message
  const parser = new PostalMime();
  const parsed = await parser.parse(rawMimeBuffer);

  // Stage 1 metadata extraction
  const senderEmail = (parsed.from?.address ?? 'unknown@invalid').trim().toLowerCase();
  const senderDisplayName = (parsed.from?.name ?? senderEmail.split('@')[0] ?? 'Unknown Sender').trim();
  const authHeader = parsed.headers
    .filter((h) => h.key.toLowerCase() === 'authentication-results')
    .map((h) => h.value)
    .join('; ');
  const spfOrDkimPassed = /\b(spf|dkim)=pass\b/i.test(authHeader);

  // Stage 3: Full HTML destruction, reply-chain stripping, and URL/domain scrubbing
  const rawBodySource =
    parsed.text && parsed.text.trim().length > 0
      ? parsed.text
      : parsed.html
        ? stripHtmlToPlainText(parsed.html)
        : '';
  const bodySanitizedPlain = sanitizePlainTextBody(rawBodySource) || '(No text content)';
  const subjectPlain = scrubUrlsAndDomains(
    stripHtmlToPlainText(parsed.subject ?? 'Postcard').replace(/\s+/g, ' ').trim()
  ).slice(0, 120) || 'Postcard';

  // Stage 4 & Stage 5: Media CDR reconstruction & hard drop of dangerous attachments
  const attachments: MailAttachment[] = [];
  const droppedAttachments: string[] = [];

  for (const att of parsed.attachments ?? []) {
    const mime = (att.mimeType ?? '').trim().toLowerCase();
    const filename = att.filename ?? 'unnamed-attachment';
    const ext = path.extname(filename).toLowerCase();
    const buf = Buffer.isBuffer(att.content)
      ? att.content
      : Buffer.from(att.content as ArrayBuffer);

    // Stage 5: Explicit hard drop of PDFs, ZIPs, SVGs, HTML, and executables
    if (
      mime === 'image/svg+xml' ||
      mime === 'application/pdf' ||
      mime === 'text/html' ||
      mime.includes('zip') ||
      mime.includes('executable') ||
      mime.includes('msdownload') ||
      mime.includes('javascript') ||
      BLOCKED_EXTENSIONS.has(ext)
    ) {
      droppedAttachments.push(`${filename} (${mime || ext || 'blocked'})`);
      continue;
    }

    // Stage 4A: Pixel-level .webp reconstruction
    if (ALLOWED_IMAGE_MIMES.has(mime)) {
      const rebuilt = await reconstructImageToWebp(buf, mediaOutDir);
      if (rebuilt) {
        attachments.push(rebuilt);
      } else {
        droppedAttachments.push(`${filename} (corrupt-image)`);
      }
      continue;
    }

    // Stage 4B: ffmpeg .ogg voice transcoding
    if (ALLOWED_AUDIO_MIMES.has(mime)) {
      const transcoded = await transcodeAudioToOgg(buf, mediaOutDir, ext.replace('.', '') || 'audio');
      if (transcoded) {
        attachments.push(transcoded);
      } else {
        droppedAttachments.push(`${filename} (audio-cdr-skipped)`);
      }
      continue;
    }

    // Any other unknown attachment type is hard-dropped by Stage 5
    droppedAttachments.push(`${filename} (${mime || 'unknown'})`);
  }

  const childHeader = parsed.headers.find((header) => header.key.toLowerCase() === 'x-xploreos-child');

  return {
    senderEmail,
    senderDisplayName,
    spfOrDkimPassed,
    authHeader,
    subjectPlain,
    bodySanitizedPlain,
    attachments,
    droppedAttachments,
    recipients: [...flattenMailParties(parsed.to), ...flattenMailParties(parsed.cc)],
    childHint: childHeader?.value?.trim() || null,
  };
}

const SIMULATED_DINO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320">
  <rect width="480" height="320" fill="#FEF3C7"/>
  <circle cx="400" cy="64" r="36" fill="#FBBF24"/>
  <rect x="0" y="248" width="480" height="72" fill="#86EFAC"/>
  <ellipse cx="220" cy="212" rx="88" ry="52" fill="#22C55E" stroke="#14532D" stroke-width="5"/>
  <circle cx="308" cy="148" r="38" fill="#22C55E" stroke="#14532D" stroke-width="5"/>
  <path d="M276 176 L296 156 L306 188 L272 204 Z" fill="#22C55E"/>
  <circle cx="322" cy="140" r="6" fill="#14532D"/>
  <path d="M312 162 Q328 172 342 158" fill="none" stroke="#14532D" stroke-width="4" stroke-linecap="round"/>
  <polygon points="122,226 68,200 132,196" fill="#16A34A" stroke="#14532D" stroke-width="4"/>
  <rect x="166" y="242" width="24" height="38" rx="8" fill="#16A34A" stroke="#14532D" stroke-width="4"/>
  <rect x="242" y="242" width="24" height="38" rx="8" fill="#16A34A" stroke="#14532D" stroke-width="4"/>
  <polygon points="180,156 196,134 210,158" fill="#F59E0B"/>
  <polygon points="212,152 228,130 242,154" fill="#F59E0B"/>
  <polygon points="244,156 260,136 272,162" fill="#F59E0B"/>
</svg>`;

export interface SimulatedInboundOptions {
  from?: string;
  to?: string;
  subject?: string;
  htmlBody?: string;
  url?: string;
  attachImage?: boolean;
  passAuth?: boolean;
  childHint?: string;
}

export async function buildSimulatedInboundMime(
  options: SimulatedInboundOptions = {}
): Promise<Buffer> {
  const from = options.from?.trim() || 'Cousin Alex <cousin.alex@outside-world.example>';
  const to = options.to?.trim() || 'kid@xploreos.local';
  const childHint = options.childHint?.trim();
  const subject = options.subject?.trim() || 'Look at this silly dinosaur drawing!';
  const url = options.url?.trim() || 'https://untrusted-promo-site.example/free-prizes?id=42';
  const attachImage = options.attachImage ?? true;
  const authLine = options.passAuth
    ? 'mx.xploreos.local; spf=pass; dkim=pass'
    : 'mx.xploreos.local; spf=fail; dkim=none';

  const htmlBody =
    options.htmlBody?.trim() ||
    `<html><head><style>body{color:red}</style><script>alert("blocked")</script></head>
<body>
  <h2>Hi Explorer!</h2>
  <p>I painted a green dinosaur for you! Visit <a href="${url}">${url}</a> or www.sketchy-ads.example to see more.</p>
  <p>Hope you are having fun learning on XploreOS!</p>
  <div>On Mon, Jan 1, 2026 Grandma wrote:</div>
  <blockquote>This older quoted reply should be stripped by Stage 3 CDR.</blockquote>
</body></html>`;

  const boundary = `----XploreOSBoundary${crypto.randomBytes(8).toString('hex')}`;
  const parts: string[] = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    ...(childHint ? [`X-XploreOS-Child: ${childHint}`] : []),
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@outside-world.example>`,
    `Authentication-Results: ${authLine}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    ``,
    `--${boundary}`,
    `Content-Type: text/html; charset="utf-8"`,
    `Content-Transfer-Encoding: 8bit`,
    ``,
    htmlBody,
    ``,
  ];

  if (attachImage) {
    const pngBuf = await sharp(Buffer.from(SIMULATED_DINO_SVG)).png().toBuffer();
    const b64 = pngBuf.toString('base64').replace(/.{1,76}/g, '$&\r\n').trim();
    parts.push(
      `--${boundary}`,
      `Content-Type: image/png; name="dino-drawing.png"`,
      `Content-Disposition: attachment; filename="dino-drawing.png"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      b64,
      ``
    );
  }

  // Include a synthetic PDF attachment to prove Stage 5 hard-drops non-media files
  const fakePdfB64 = Buffer.from('%PDF-1.4\n% Blocked by XploreOS Stage 5 CDR\n').toString('base64');
  parts.push(
    `--${boundary}`,
    `Content-Type: application/pdf; name="promo-flyer.pdf"`,
    `Content-Disposition: attachment; filename="promo-flyer.pdf"`,
    `Content-Transfer-Encoding: base64`,
    ``,
    fakePdfB64,
    ``,
    `--${boundary}--`,
    ``
  );

  return Buffer.from(parts.join('\r\n'), 'utf8');
}
