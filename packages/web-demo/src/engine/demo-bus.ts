import type { ShellWsEvent } from '@xploreos/shared';
import type { DemoBusMessage } from './demo-types.ts';

const CHANNEL_NAME = 'xploreos-web-demo';

type BusListener = (msg: DemoBusMessage) => void;

const localListeners = new Set<BusListener>();
let sharedChannel: BroadcastChannel | null = null;

function ensureChannel(): BroadcastChannel | null {
  if (sharedChannel) return sharedChannel;
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    sharedChannel = new BroadcastChannel(CHANNEL_NAME);
    const maybeUnref = (sharedChannel as unknown as { unref?: () => void }).unref;
    if (typeof maybeUnref === 'function') maybeUnref.call(sharedChannel);
    sharedChannel.onmessage = (ev: MessageEvent<DemoBusMessage>) => {
      const data = ev.data;
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
      for (const listener of localListeners) {
        try {
          listener(data);
        } catch {
          // Isolate listener errors
        }
      }
    };
  } catch {
    sharedChannel = null;
  }
  return sharedChannel;
}

export function postDemoBus(msg: DemoBusMessage): void {
  const ch = ensureChannel();
  if (ch) {
    try {
      ch.postMessage(msg);
    } catch {
      // Ignore closed channel errors
    }
  }
  for (const listener of localListeners) {
    try {
      listener(msg);
    } catch {
      // Isolate listener errors
    }
  }
}

export function subscribeDemoBus(listener: BusListener): () => void {
  ensureChannel();
  localListeners.add(listener);
  return () => {
    localListeners.delete(listener);
  };
}

export function broadcastWsEvent(
  event: ShellWsEvent,
  channel: 'kid' | 'admin' | 'all' = 'all'
): void {
  postDemoBus({
    type: 'ws_event',
    channel,
    event,
    ts: Date.now(),
  });
}

export function broadcastStateChanged(reason?: string): void {
  postDemoBus({
    type: 'state_changed',
    reason,
    ts: Date.now(),
  });
}
