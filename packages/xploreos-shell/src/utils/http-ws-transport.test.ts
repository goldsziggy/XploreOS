import test from 'node:test';
import assert from 'node:assert/strict';
import { createHttpWsTransport, isLongRunningEndpoint } from '@xploreos/shared';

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

test('HttpWsTransport request sends x-parent-token, x-admin-token, and Bearer on parent routes', async () => {
  let capturedHeaders: Headers | null = null;
  const transport = createHttpWsTransport({
    baseUrl: 'http://127.0.0.1:4000',
    fetchImpl: async (_url, init) => {
      capturedHeaders = new Headers(init?.headers);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  await transport.request('/api/kid/parent/apps/glyphkin/pull-latest', {
    method: 'POST',
    token: 'tok-parent-xyz',
  });

  assert.ok(capturedHeaders);
  assert.equal((capturedHeaders as Headers).get('x-parent-token'), 'tok-parent-xyz');
  assert.equal((capturedHeaders as Headers).get('x-admin-token'), 'tok-parent-xyz');
  assert.equal((capturedHeaders as Headers).get('authorization'), 'Bearer tok-parent-xyz');
});

test('isLongRunningEndpoint classifies Glyphkin pull-latest and EmuBrowser catalog/install as long-running', () => {
  assert.equal(isLongRunningEndpoint('http://127.0.0.1:4000/api/kid/apps/glyphkin/pull-latest'), true);
  assert.equal(isLongRunningEndpoint('http://127.0.0.1:4000/api/kid/parent/apps/glyphkin/pull-latest'), true);
  assert.equal(isLongRunningEndpoint('https://127.0.0.1:8443/api/admin/apps/glyphkin/pull-latest'), true);
  assert.equal(isLongRunningEndpoint('http://127.0.0.1:4000/api/kid/parent/emubrowser/catalog'), true);
  assert.equal(isLongRunningEndpoint('http://127.0.0.1:4000/api/kid/parent/emubrowser/install'), true);
  assert.equal(isLongRunningEndpoint('http://127.0.0.1:4000/api/kid/apps/glyphkin/version'), false);
});
