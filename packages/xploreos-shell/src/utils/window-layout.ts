export interface WindowRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type WindowTileAction = 'left' | 'right' | 'maximize' | 'center';

export interface WindowLayoutCommand {
  action: WindowTileAction;
  nonce: number;
  dispatchedAt?: number;
}

export function windowRectStorageKey(childId: string, windowId: string): string {
  return `xploreos:winRect:${childId}:${windowId}`;
}

export function loadPersistedWindowRect(childId?: string | null, windowId?: string): WindowRect | null {
  if (!childId || !windowId || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(windowRectStorageKey(childId, windowId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WindowRect>;
    if (
      typeof parsed.left === 'number' &&
      typeof parsed.top === 'number' &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number' &&
      Number.isFinite(parsed.left) &&
      Number.isFinite(parsed.top) &&
      Number.isFinite(parsed.width) &&
      Number.isFinite(parsed.height) &&
      parsed.width >= 260 &&
      parsed.height >= 180
    ) {
      return { left: parsed.left, top: parsed.top, width: parsed.width, height: parsed.height };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function savePersistedWindowRect(
  childId: string | null | undefined,
  windowId: string | undefined,
  rect: WindowRect
): void {
  if (!childId || !windowId || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      windowRectStorageKey(childId, windowId),
      JSON.stringify({
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function computeTiledRect(
  action: WindowTileAction,
  vw: number,
  vh: number,
  menuBarHeight: number,
  dockReserve: number,
  minWidth: number,
  minHeight: number,
  currentRect?: WindowRect
): WindowRect {
  const topMin = menuBarHeight + 8;
  const availH = Math.max(minHeight, vh - topMin - dockReserve);
  const pad = 10;
  if (action === 'maximize') {
    return { left: pad, top: topMin, width: Math.max(minWidth, vw - pad * 2), height: availH };
  }
  if (action === 'center') {
    const w = Math.max(minWidth, Math.min(currentRect?.width ?? 760, vw - pad * 2));
    const h = Math.max(minHeight, Math.min(currentRect?.height ?? 520, availH));
    return {
      left: Math.max(pad, Math.round((vw - w) / 2)),
      top: Math.max(topMin, Math.round(topMin + (availH - h) / 2)),
      width: w,
      height: h,
    };
  }
  const halfW = Math.max(minWidth, Math.floor((vw - pad * 3) / 2));
  if (action === 'left') {
    return { left: pad, top: topMin, width: halfW, height: availH };
  }
  return { left: vw - pad - halfW, top: topMin, width: halfW, height: availH };
}
