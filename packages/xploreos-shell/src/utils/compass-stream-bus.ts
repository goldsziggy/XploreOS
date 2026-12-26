export interface CompassStreamUpdate {
  messageId: string;
  threadId?: string;
  chunk: string;
  fullText: string;
  done: boolean;
  nonce: number;
}

type StreamListener = (update: CompassStreamUpdate) => void;

const listeners = new Set<StreamListener>();

export function emitCompassStreamUpdate(update: CompassStreamUpdate): void {
  for (const listener of listeners) {
    try {
      listener(update);
    } catch {
      // Isolate subscriber errors
    }
  }
}

export function subscribeCompassStream(listener: StreamListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
