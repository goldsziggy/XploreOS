import type { DeskFolder } from '@xploreos/shared';
import { broadcastWsEvent } from '../demo-bus.ts';
import { makeVfsKey, vfsPut } from '../demo-db.ts';
import type { DemoStoreState } from '../demo-types.ts';
import { commitDemoState, jsonResponse, readJsonBody, recordActivity } from '../sandbox-helpers.ts';

export async function handleKidArtSaveRoute(
  state: DemoStoreState,
  profileId: string,
  childBalance: number,
  init: RequestInit | undefined
): Promise<Response> {
  const body = await readJsonBody(init);
  const folder = ((body.folder as DeskFolder) || 'My Art') as DeskFolder;
  const rawName = String(body.filename ?? `SKETCH_${String(Date.now()).slice(-4)}.PNG`)
    .trim()
    .toUpperCase();
  const finalName = rawName.endsWith('.PNG') ? rawName : `${rawName}.PNG`;
  const dataUrl = String(body.dataUrl ?? body.base64 ?? '').trim();
  const b64 = dataUrl.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
  const previewUrl = dataUrl.startsWith('data:image/') ? dataUrl : `data:image/png;base64,${b64}`;
  const nowIso = new Date().toISOString();

  await vfsPut({
    key: makeVfsKey(profileId, folder, finalName, ''),
    profileId,
    folder,
    subpath: '',
    name: finalName,
    isDirectory: false,
    extension: '.PNG',
    mimeType: 'image/png',
    binaryBase64: b64,
    previewImageUrl: previewUrl,
    sizeBytes: Math.max(1, Math.round((b64.length * 3) / 4)),
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  recordActivity(state, profileId, 'desk', 'saved_art', `Saved ${finalName}`, `${folder} · Artwork`, 'paint');
  broadcastWsEvent({ type: 'FILES_UPDATED', folder });
  await commitDemoState(state, 'art_save');
  return jsonResponse({
    ok: true,
    savedName: finalName,
    folder,
    previewImageUrl: previewUrl,
    balance: childBalance,
  });
}
