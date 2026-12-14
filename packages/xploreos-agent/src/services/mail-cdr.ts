import PostalMime from 'postal-mime';
import sharp from 'sharp';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';

export async function sanitizeInboundMime(rawMimeBuffer: Buffer, mediaOutDir: string) {
  await fs.mkdir(mediaOutDir, { recursive: true });
  const parser = new PostalMime();
  const parsed = await parser.parse(rawMimeBuffer);
  const senderEmail = (parsed.from?.address ?? 'unknown@invalid').toLowerCase();
  const authHeader = parsed.headers.find((h) => h.key.toLowerCase() === 'authentication-results')?.value ?? '';
  const spfOrDkimPassed = /\b(spf|dkim)=pass\b/i.test(authHeader);
  const rawBody = parsed.text ?? (parsed.html ? parsed.html.replace(/<[^>]+>/g, ' ') : '');
  const bodySanitizedPlain = rawBody
    .replace(/https?:\/\/\S+/gi, '[link hidden by Parent]')
    .replace(/mailto:\S+/gi, '[link hidden by Parent]')
    .trim().slice(0, 2000);
  const attachments: Array<{ type: 'image' | 'audio'; filename: string; localUrl: string }> = [];
  for (const att of parsed.attachments ?? []) {
    const id = crypto.randomUUID();
    const mime = (att.mimeType ?? '').toLowerCase();
    const buf = Buffer.isBuffer(att.content) ? att.content : Buffer.from(att.content as ArrayBuffer);
    if (['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
      const outName = `${id}.webp`;
      await sharp(buf).rotate().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toFile(path.join(mediaOutDir, outName));
      attachments.push({ type: 'image', filename: outName, localUrl: `/media/mail/${outName}` });
    }
  }
  return { senderEmail, spfOrDkimPassed, subjectPlain: (parsed.subject ?? 'Postcard').slice(0, 120), bodySanitizedPlain, attachments };
}
