import { createHttpWsTransport } from './http-ws-transport.js';
import type { XploreTransport } from './types.js';

let activeTransport: XploreTransport | null = null;
const transportListeners = new Set<(transport: XploreTransport) => void>();

export function getActiveTransport(): XploreTransport {
  if (!activeTransport) {
    activeTransport = createHttpWsTransport();
  }
  return activeTransport;
}

export function setActiveTransport(transport: XploreTransport): void {
  activeTransport = transport;
  for (const listener of transportListeners) {
    listener(transport);
  }
}

export function onActiveTransportChange(listener: (transport: XploreTransport) => void): () => void {
  transportListeners.add(listener);
  return () => {
    transportListeners.delete(listener);
  };
}
