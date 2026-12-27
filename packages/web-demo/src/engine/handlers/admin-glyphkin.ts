import type { GlyphkinPullResult, GlyphkinReleaseMeta, GlyphkinUpdateStatus } from '@xploreos/shared';
import { broadcastWsEvent } from '../demo-bus.ts';
import type { DemoStoreState } from '../demo-types.ts';
import { commitDemoState, jsonResponse } from '../sandbox-helpers.ts';

const DEMO_GLYPHKIN_RELEASE: GlyphkinReleaseMeta = {
  slug: 'glyphkin',
  version: '3.1.0',
  tag: 'v3.1.0',
  commit: '0441784',
  commitSubject: 'ElevenAI Pokemon-style trainer sprites (28 chars) & Web/Mobile Edition',
  releaseName: 'Glyphkin v3.1.0 — Web, Mobile & Trainer Edition',
  publishedAt: '2026-12-27T14:06:37Z',
  source: 'demo-sandbox',
  repoUrl: 'https://github.com/goldsziggy/glyphkin',
  syncedAt: new Date().toISOString(),
  fileCount: 3390,
};

let lastSyncedAt = DEMO_GLYPHKIN_RELEASE.syncedAt;

export async function handleGlyphkinUpdateRoute(
  state: DemoStoreState,
  method: string,
  pathname: string
): Promise<Response | null> {
  if (
    (pathname === '/api/admin/apps/glyphkin/update-status' ||
      pathname === '/api/kid/parent/apps/glyphkin/update-status' ||
      pathname === '/api/parent/apps/glyphkin/update-status' ||
      pathname === '/api/kid/apps/glyphkin/version') &&
    method === 'GET'
  ) {
    const status: GlyphkinUpdateStatus = {
      ok: true,
      slug: 'glyphkin',
      installed: { ...DEMO_GLYPHKIN_RELEASE, syncedAt: lastSyncedAt },
      installedSource: 'bundled',
      latest: {
        tag: DEMO_GLYPHKIN_RELEASE.tag,
        name: DEMO_GLYPHKIN_RELEASE.releaseName ?? 'Glyphkin v3.0.0',
        publishedAt: DEMO_GLYPHKIN_RELEASE.publishedAt ?? null,
        assetName: 'glyphkin.zip',
        assetSizeBytes: 57098349,
        downloadUrl: 'https://github.com/goldsziggy/glyphkin/releases/latest',
        source: 'github-release',
        commit: DEMO_GLYPHKIN_RELEASE.commit,
      },
      updateAvailable: false,
      checkedAt: new Date().toISOString(),
    };
    return jsonResponse(status);
  }

  if (
    (pathname === '/api/admin/apps/glyphkin/pull-latest' ||
      pathname === '/api/kid/parent/apps/glyphkin/pull-latest' ||
      pathname === '/api/parent/apps/glyphkin/pull-latest' ||
      pathname === '/api/kid/apps/glyphkin/pull-latest') &&
    method === 'POST'
  ) {
    lastSyncedAt = new Date().toISOString();
    const installed: GlyphkinReleaseMeta = {
      ...DEMO_GLYPHKIN_RELEASE,
      syncedAt: lastSyncedAt,
    };
    const app = state.apps.find((a) => a.slug === 'glyphkin');
    if (app) {
      app.visible = true;
      app.subtitle = 'The Unbound Archipelago · 560-Monster Typing RPG (v3.1.0 · 0441784)';
    }
    broadcastWsEvent({ type: 'CATALOG_UPDATED', slug: 'glyphkin' });
    await commitDemoState(state, 'glyphkin_pull_latest');
    const payload: GlyphkinPullResult = {
      ok: true,
      slug: 'glyphkin',
      app,
      installed,
      source: 'demo-sandbox',
      fileCount: 3390,
      message: 'Synced latest Glyphkin v3.1.0 (0441784 · 3,390 files cached offline).',
    };
    return jsonResponse(payload);
  }

  return null;
}
