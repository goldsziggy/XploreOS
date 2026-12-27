import type { FastifyInstance } from 'fastify';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';

const MIN_COMPRESS_BYTES = 1024;
const COMPRESSIBLE_RE =
  /^(?:text\/|application\/(?:json|javascript|xml|wasm|manifest\+json)|image\/svg\+xml)/i;

function pickEncoding(acceptEncodingHeader: string | string[] | undefined): 'br' | 'gzip' | null {
  if (!acceptEncodingHeader) return null;
  const raw = Array.isArray(acceptEncodingHeader) ? acceptEncodingHeader.join(',') : acceptEncodingHeader;
  const lower = raw.toLowerCase();
  if (lower.includes('br') && !/\bbr\s*;\s*q=0(?:\.0+)?\b/.test(lower)) return 'br';
  if (lower.includes('gzip') && !/\bgzip\s*;\s*q=0(?:\.0+)?\b/.test(lower)) return 'gzip';
  return null;
}

function appendVaryAcceptEncoding(existing: string | number | string[] | undefined): string {
  if (!existing) return 'Accept-Encoding';
  const str = Array.isArray(existing) ? existing.join(', ') : String(existing);
  if (/\baccept-encoding\b/i.test(str)) return str;
  return `${str}, Accept-Encoding`;
}

/**
 * Zero-dependency HTTP compression hook (`br` / `gzip`) for Fastify servers.
 * Cuts JSON API and JS/CSS/SVG static asset bytes by ~70-85% over LAN and Tailscale.
 */
export function registerHttpCompression(server: FastifyInstance): void {
  server.addHook('onSend', async (req, reply, payload) => {
    if (payload == null) return payload;
    if (req.method === 'HEAD' || reply.statusCode < 200 || reply.statusCode === 204 || reply.statusCode === 304) {
      return payload;
    }
    if (reply.getHeader('content-encoding') || reply.getHeader('content-range')) {
      return payload;
    }
    const contentType = String(reply.getHeader('content-type') ?? '');
    if (!COMPRESSIBLE_RE.test(contentType)) return payload;

    const encoding = pickEncoding(req.headers['accept-encoding']);
    if (!encoding) return payload;

    if (typeof payload === 'string' || Buffer.isBuffer(payload)) {
      const buf = typeof payload === 'string' ? Buffer.from(payload, 'utf8') : payload;
      if (buf.byteLength < MIN_COMPRESS_BYTES) return payload;
      const compressed = await new Promise<Buffer>((resolve, reject) => {
        const cb = (err: Error | null, out: Buffer) => (err ? reject(err) : resolve(out));
        if (encoding === 'br') {
          zlib.brotliCompress(
            buf,
            { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } },
            cb
          );
        } else {
          zlib.gzip(buf, { level: 6 }, cb);
        }
      });
      reply.header('Content-Encoding', encoding);
      reply.header('Vary', appendVaryAcceptEncoding(reply.getHeader('vary')));
      reply.header('Content-Length', String(compressed.byteLength));
      return compressed;
    }

    if (payload instanceof Readable) {
      const rawLen = Number(reply.getHeader('content-length') ?? 0);
      if (Number.isFinite(rawLen) && rawLen > 0 && rawLen < MIN_COMPRESS_BYTES) {
        return payload;
      }
      reply.header('Content-Encoding', encoding);
      reply.header('Vary', appendVaryAcceptEncoding(reply.getHeader('vary')));
      reply.removeHeader('content-length');
      const compressor =
        encoding === 'br'
          ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
          : zlib.createGzip({ level: 6 });
      payload.on('error', (err) => compressor.destroy(err));
      return payload.pipe(compressor);
    }

    return payload;
  });
}
