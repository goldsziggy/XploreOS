import test from 'node:test';
import assert from 'node:assert/strict';
import { createHttpWsTransport } from '@xploreos/shared';

test('HttpWsTransport vfs.writeFile encodes >128KB Uint8Array without stack overflow', async () => {
  let capturedBody: Record<string, unknown> | null = null;
  const transport = createHttpWsTransport({
    baseUrl: 'http://127.0.0.1:4000',
    fetchImpl: async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          file: {
            name: 'LARGE.PNG',
            folder: 'My Art',
            isDirectory: false,
            extension: '.PNG',
            sizeBytes: 131072,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  const payload = new Uint8Array(131072);
  for (let i = 0; i < payload.length; i += 1) {
    payload[i] = i & 0xff;
  }

  const entry = await transport.vfs.writeFile('kid-1', 'My Art', 'LARGE.PNG', payload);
  assert.equal(entry.name, 'LARGE.PNG');
  assert.ok(capturedBody);
  const encoded = String((capturedBody as Record<string, unknown>).content ?? '');
  const decoded = Buffer.from(encoded, 'base64');
  assert.equal(decoded.byteLength, 131072);
  assert.equal(decoded[0], 0);
  assert.equal(decoded[131071], 255);
});
