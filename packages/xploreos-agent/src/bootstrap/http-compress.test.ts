import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import zlib from 'node:zlib';
import Fastify from 'fastify';
import { registerHttpCompression } from './http-compress.js';

describe('registerHttpCompression', () => {
  it('compresses JSON responses >= 1KB with brotli or gzip and skips tiny payloads', async () => {
    const app = Fastify();
    registerHttpCompression(app);
    const largePayload = { items: Array.from({ length: 120 }, (_, i) => ({ id: i, title: `Quest ${i}` })) };
    app.get('/big', async () => largePayload);
    app.get('/small', async () => ({ ok: true }));

    const brRes = await app.inject({
      method: 'GET',
      url: '/big',
      headers: { 'accept-encoding': 'gzip, br' },
    });
    assert.equal(brRes.statusCode, 200);
    assert.equal(brRes.headers['content-encoding'], 'br');
    assert.match(String(brRes.headers.vary ?? ''), /Accept-Encoding/i);
    const decodedBr = JSON.parse(zlib.brotliDecompressSync(brRes.rawPayload).toString('utf8'));
    assert.equal(decodedBr.items.length, 120);
    assert.ok(brRes.rawPayload.byteLength < JSON.stringify(largePayload).length / 2);

    const gzRes = await app.inject({
      method: 'GET',
      url: '/big',
      headers: { 'accept-encoding': 'gzip' },
    });
    assert.equal(gzRes.headers['content-encoding'], 'gzip');
    const decodedGz = JSON.parse(zlib.gunzipSync(gzRes.rawPayload).toString('utf8'));
    assert.equal(decodedGz.items.length, 120);

    const smallRes = await app.inject({
      method: 'GET',
      url: '/small',
      headers: { 'accept-encoding': 'br, gzip' },
    });
    assert.equal(smallRes.headers['content-encoding'], undefined);
    assert.deepEqual(smallRes.json(), { ok: true });

    await app.close();
  });
});
