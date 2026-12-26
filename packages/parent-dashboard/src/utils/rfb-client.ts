/**
 * Lightweight, zero-dependency HTML5 Canvas RFB 3.8 (VNC) client
 * Designed specifically for XploreOS's authenticated WSS proxy (/ws/admin/grokbot-auth)
 * using SecurityType 1 (None) over TLS + parent session auth.
 */

export type RfbStatus = 'idle' | 'connecting' | 'handshaking' | 'connected' | 'closed' | 'error';

export interface RfbClientCallbacks {
  onStatus?: (status: RfbStatus, detail?: string) => void;
  onSize?: (width: number, height: number, desktopName: string) => void;
  onServerClipboard?: (text: string) => void;
}

const KEY_TO_X11_KEYSYM: Record<string, number> = {
  Backspace: 0xff08,
  Tab: 0xff09,
  Enter: 0xff0d,
  Escape: 0xff1b,
  Insert: 0xff63,
  Delete: 0xffff,
  Home: 0xff50,
  End: 0xff57,
  PageUp: 0xff55,
  PageDown: 0xff56,
  ArrowLeft: 0xff51,
  ArrowUp: 0xff52,
  ArrowRight: 0xff53,
  ArrowDown: 0xff54,
  Shift: 0xffe1,
  Control: 0xffe3,
  Alt: 0xffe9,
  Meta: 0xffeb,
  CapsLock: 0xffe5,
  F1: 0xffbe,
  F2: 0xffbf,
  F3: 0xffc0,
  F4: 0xffc1,
  F5: 0xffc2,
  F6: 0xffc3,
  F7: 0xffc4,
  F8: 0xffc5,
  F9: 0xffc6,
  F10: 0xffc7,
  F11: 0xffc8,
  F12: 0xffc9,
};

export function domKeyToKeysym(key: string): number | null {
  if (key in KEY_TO_X11_KEYSYM) {
    return KEY_TO_X11_KEYSYM[key];
  }
  if (key.length === 1) {
    const code = key.codePointAt(0);
    if (code === undefined) return null;
    if (code >= 0x20 && code <= 0x7e) return code;
    if (code >= 0xa0 && code <= 0xff) return code;
    return 0x01000000 | code;
  }
  return null;
}

type ParserStage =
  | 'version'
  | 'security_types_count'
  | 'security_types_list'
  | 'security_fail_len'
  | 'security_fail_msg'
  | 'security_33_type'
  | 'security_result'
  | 'security_result_fail_len'
  | 'security_result_fail_msg'
  | 'server_init_header'
  | 'server_init_name'
  | 'normal';

export class LiteRfbClient {
  private ws: WebSocket | null = null;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private callbacks: RfbClientCallbacks;

  private buffer = new Uint8Array(0);
  private readOffset = 0;
  private writeOffset = 0;
  private stage: ParserStage = 'version';
  private serverMinor = 8;
  private pendingCount = 0;

  private fbWidth = 1024;
  private fbHeight = 768;
  private desktopName = 'Grokbot';

  // Incremental FramebufferUpdate parsing state
  private inFbUpdate = false;
  private fbRectsRemaining = 0;
  private currentRect: { x: number; y: number; w: number; h: number; encoding: number } | null =
    null;

  private disposed = false;
  private buttonMask = 0;
  private updateTimer: number | null = null;

  constructor(canvas: HTMLCanvasElement, callbacks: RfbClientCallbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;
  }

  getDimensions(): { width: number; height: number } {
    return { width: this.fbWidth, height: this.fbHeight };
  }

  connect(wsUrl: string): void {
    this.disconnect();
    this.disposed = false;
    this.stage = 'version';
    this.inFbUpdate = false;
    this.currentRect = null;
    this.callbacks.onStatus?.('connecting', 'Opening authenticated stream…');

    try {
      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed) return;
        this.callbacks.onStatus?.('handshaking', 'Negotiating RFB 3.8 display…');
      };

      ws.onmessage = (event) => {
        if (this.disposed) return;
        if (event.data instanceof ArrayBuffer) {
          this.appendBytes(new Uint8Array(event.data));
          this.processBuffer();
        }
      };

      ws.onerror = () => {
        if (this.disposed) return;
        this.callbacks.onStatus?.('error', 'Stream connection error');
      };

      ws.onclose = (ev) => {
        if (this.disposed) return;
        this.clearUpdateTimer();
        if (ev.code === 4401) {
          this.callbacks.onStatus?.('error', 'Parent session expired — refresh and sign in again.');
        } else if (ev.code === 1000) {
          this.callbacks.onStatus?.('closed', 'Display stream closed.');
        } else {
          this.callbacks.onStatus?.('closed', ev.reason || `Stream closed (code ${ev.code})`);
        }
      };
    } catch (err) {
      this.callbacks.onStatus?.(
        'error',
        err instanceof Error ? err.message : 'Unable to open WebSocket'
      );
    }
  }

  disconnect(): void {
    this.disposed = true;
    this.clearUpdateTimer();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      try {
        this.ws.close(1000, 'client closed');
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.buffer = new Uint8Array(0);
    this.readOffset = 0;
    this.writeOffset = 0;
  }

  private clearUpdateTimer(): void {
    if (this.updateTimer !== null) {
      window.clearTimeout(this.updateTimer);
      this.updateTimer = null;
    }
  }

  private sendBytes(bytes: Uint8Array): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(bytes);
    }
  }

  private available(): number {
    return this.writeOffset - this.readOffset;
  }

  private appendBytes(chunk: Uint8Array): void {
    if (chunk.length === 0) return;
    if (this.readOffset === this.writeOffset) {
      this.readOffset = 0;
      this.writeOffset = 0;
    } else if (this.readOffset > 65536) {
      const remaining = this.writeOffset - this.readOffset;
      this.buffer.copyWithin(0, this.readOffset, this.writeOffset);
      this.readOffset = 0;
      this.writeOffset = remaining;
    }

    const needed = this.writeOffset + chunk.length;
    if (needed > this.buffer.length) {
      const remaining = this.writeOffset - this.readOffset;
      const minNeeded = remaining + chunk.length;
      if (minNeeded <= this.buffer.length && this.readOffset > 0) {
        this.buffer.copyWithin(0, this.readOffset, this.writeOffset);
        this.readOffset = 0;
        this.writeOffset = remaining;
      } else {
        const nextCap = Math.max(65536, this.buffer.length * 2, minNeeded);
        const next = new Uint8Array(nextCap);
        if (remaining > 0) {
          next.set(this.buffer.subarray(this.readOffset, this.writeOffset), 0);
        }
        this.buffer = next;
        this.readOffset = 0;
        this.writeOffset = remaining;
      }
    }

    this.buffer.set(chunk, this.writeOffset);
    this.writeOffset += chunk.length;
  }

  private compactBuffer(): void {
    if (this.readOffset === this.writeOffset) {
      this.readOffset = 0;
      this.writeOffset = 0;
    } else if (this.readOffset > 65536) {
      const remaining = this.writeOffset - this.readOffset;
      this.buffer.copyWithin(0, this.readOffset, this.writeOffset);
      this.readOffset = 0;
      this.writeOffset = remaining;
    }
  }

  private readU8(): number {
    return this.buffer[this.readOffset++];
  }

  private readU16(): number {
    const hi = this.buffer[this.readOffset++];
    const lo = this.buffer[this.readOffset++];
    return (hi << 8) | lo;
  }

  private readU32(): number {
    const b0 = this.buffer[this.readOffset++];
    const b1 = this.buffer[this.readOffset++];
    const b2 = this.buffer[this.readOffset++];
    const b3 = this.buffer[this.readOffset++];
    return ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
  }

  private readI32(): number {
    const u = this.readU32();
    return u > 0x7fffffff ? u - 0x100000000 : u;
  }

  private readSlice(len: number): Uint8Array {
    const slice = this.buffer.subarray(this.readOffset, this.readOffset + len);
    this.readOffset += len;
    return slice;
  }

  private processBuffer(): void {
    let guard = 0;
    while (!this.disposed && guard++ < 512) {
      if (this.stage === 'version') {
        if (this.available() < 12) break;
        const text = new TextDecoder().decode(this.readSlice(12));
        if (!text.startsWith('RFB ')) {
          this.fail(`Unexpected RFB banner: ${text.slice(0, 16)}`);
          return;
        }
        const minor = Number.parseInt(text.slice(8, 11), 10);
        this.serverMinor = Number.isFinite(minor) && minor < 7 ? 3 : 8;
        const reply = this.serverMinor === 3 ? 'RFB 003.003\n' : 'RFB 003.008\n';
        this.sendBytes(new TextEncoder().encode(reply));
        this.stage = this.serverMinor === 3 ? 'security_33_type' : 'security_types_count';
        continue;
      }

      if (this.stage === 'security_33_type') {
        if (this.available() < 4) break;
        const secType = this.readU32();
        if (secType === 0) {
          this.stage = 'security_fail_len';
          continue;
        }
        if (secType !== 1) {
          this.fail(`Unsupported RFB 3.3 security type ${secType}`);
          return;
        }
        this.sendClientInit();
        this.stage = 'server_init_header';
        continue;
      }

      if (this.stage === 'security_types_count') {
        if (this.available() < 1) break;
        const count = this.readU8();
        if (count === 0) {
          this.stage = 'security_fail_len';
          continue;
        }
        this.pendingCount = count;
        this.stage = 'security_types_list';
        continue;
      }

      if (this.stage === 'security_types_list') {
        if (this.available() < this.pendingCount) break;
        const types = this.readSlice(this.pendingCount);
        if (!types.includes(1)) {
          this.fail('VNC server did not offer SecurityType None (1) over authenticated WSS');
          return;
        }
        this.sendBytes(new Uint8Array([1]));
        this.stage = 'security_result';
        continue;
      }

      if (this.stage === 'security_fail_len' || this.stage === 'security_result_fail_len') {
        if (this.available() < 4) break;
        this.pendingCount = this.readU32();
        this.stage =
          this.stage === 'security_fail_len' ? 'security_fail_msg' : 'security_result_fail_msg';
        continue;
      }

      if (this.stage === 'security_fail_msg' || this.stage === 'security_result_fail_msg') {
        if (this.available() < this.pendingCount) break;
        const msg = new TextDecoder().decode(this.readSlice(this.pendingCount));
        this.fail(msg || 'RFB security handshake rejected');
        return;
      }

      if (this.stage === 'security_result') {
        if (this.available() < 4) break;
        const result = this.readU32();
        if (result !== 0) {
          this.stage = 'security_result_fail_len';
          continue;
        }
        this.sendClientInit();
        this.stage = 'server_init_header';
        continue;
      }

      if (this.stage === 'server_init_header') {
        if (this.available() < 24) break;
        this.fbWidth = this.readU16();
        this.fbHeight = this.readU16();
        this.readSlice(16); // server default pixel format
        this.pendingCount = this.readU32();
        this.stage = 'server_init_name';
        continue;
      }

      if (this.stage === 'server_init_name') {
        if (this.available() < this.pendingCount) break;
        this.desktopName = new TextDecoder().decode(this.readSlice(this.pendingCount));
        this.resizeCanvas(this.fbWidth, this.fbHeight);
        this.sendSetPixelFormatRgba();
        this.sendSetEncodings();
        this.requestFramebufferUpdate(false);
        this.stage = 'normal';
        this.callbacks.onStatus?.('connected', `${this.desktopName} (${this.fbWidth}×${this.fbHeight})`);
        continue;
      }

      // Normal protocol message loop
      if (this.inFbUpdate) {
        if (!this.processFramebufferUpdate()) break;
        continue;
      }

      if (this.available() < 1) break;
      const msgType = this.buffer[this.readOffset];

      if (msgType === 0) {
        // FramebufferUpdate: 1 byte type + 1 byte padding + 2 bytes number-of-rectangles
        if (this.available() < 4) break;
        this.readOffset += 2;
        this.fbRectsRemaining = this.readU16();
        this.inFbUpdate = true;
        this.currentRect = null;
        if (this.fbRectsRemaining === 0) {
          this.inFbUpdate = false;
          this.scheduleNextIncrementalUpdate();
        }
        continue;
      }

      if (msgType === 1) {
        // SetColourMapEntries: 1 + 1 pad + 2 first + 2 count + count*6
        if (this.available() < 6) break;
        const count = (this.buffer[this.readOffset + 4] << 8) | this.buffer[this.readOffset + 5];
        const total = 6 + count * 6;
        if (this.available() < total) break;
        this.readOffset += total;
        continue;
      }

      if (msgType === 2) {
        // Bell
        this.readOffset += 1;
        continue;
      }

      if (msgType === 3) {
        // ServerCutText: 1 + 3 pad + 4 len + len bytes
        if (this.available() < 8) break;
        const len =
          ((this.buffer[this.readOffset + 4] << 24) |
            (this.buffer[this.readOffset + 5] << 16) |
            (this.buffer[this.readOffset + 6] << 8) |
            this.buffer[this.readOffset + 7]) >>>
          0;
        if (this.available() < 8 + len) break;
        this.readOffset += 8;
        const text = new TextDecoder('latin1').decode(this.readSlice(len));
        this.callbacks.onServerClipboard?.(text);
        continue;
      }

      this.fail(`Unsupported RFB server message type ${msgType}`);
      return;
    }

    this.compactBuffer();
  }

  private processFramebufferUpdate(): boolean {
    while (this.fbRectsRemaining > 0) {
      if (!this.currentRect) {
        if (this.available() < 12) return false;
        const x = this.readU16();
        const y = this.readU16();
        const w = this.readU16();
        const h = this.readU16();
        const encoding = this.readI32();
        this.currentRect = { x, y, w, h, encoding };
      }

      const rect = this.currentRect;
      if (rect.encoding === 0) {
        // Raw 32-bit RGBA
        const byteLen = rect.w * rect.h * 4;
        if (this.available() < byteLen) return false;
        const raw = this.readSlice(byteLen);
        if (this.ctx && rect.w > 0 && rect.h > 0) {
          const img = this.ctx.createImageData(rect.w, rect.h);
          const dst = img.data;
          for (let i = 0; i < byteLen; i += 4) {
            dst[i] = raw[i];
            dst[i + 1] = raw[i + 1];
            dst[i + 2] = raw[i + 2];
            dst[i + 3] = 255;
          }
          this.ctx.putImageData(img, rect.x, rect.y);
        }
        this.currentRect = null;
        this.fbRectsRemaining--;
      } else if (rect.encoding === 1) {
        // CopyRect
        if (this.available() < 4) return false;
        const srcX = this.readU16();
        const srcY = this.readU16();
        if (this.ctx && rect.w > 0 && rect.h > 0) {
          this.ctx.drawImage(
            this.canvas,
            srcX,
            srcY,
            rect.w,
            rect.h,
            rect.x,
            rect.y,
            rect.w,
            rect.h
          );
        }
        this.currentRect = null;
        this.fbRectsRemaining--;
      } else if (rect.encoding === -223) {
        // DesktopSize pseudo-encoding
        this.resizeCanvas(rect.w, rect.h);
        this.currentRect = null;
        this.fbRectsRemaining--;
        this.requestFramebufferUpdate(false);
      } else {
        this.fail(`Unsupported RFB rectangle encoding ${rect.encoding}`);
        return false;
      }
    }

    this.inFbUpdate = false;
    this.scheduleNextIncrementalUpdate();
    return true;
  }

  private resizeCanvas(width: number, height: number): void {
    this.fbWidth = Math.max(1, width);
    this.fbHeight = Math.max(1, height);
    this.canvas.width = this.fbWidth;
    this.canvas.height = this.fbHeight;
    this.callbacks.onSize?.(this.fbWidth, this.fbHeight, this.desktopName);
  }

  private sendClientInit(): void {
    this.sendBytes(new Uint8Array([1])); // shared = true
  }

  private sendSetPixelFormatRgba(): void {
    // 20 bytes: msgType=0, 3 pad, 16-byte PIXEL_FORMAT (32bpp RGBA little-endian)
    const msg = new Uint8Array(20);
    msg[0] = 0;
    msg[4] = 32; // bits-per-pixel
    msg[5] = 24; // depth
    msg[6] = 0; // big-endian-flag = false
    msg[7] = 1; // true-colour-flag = true
    msg[8] = 0;
    msg[9] = 255; // red-max
    msg[10] = 0;
    msg[11] = 255; // green-max
    msg[12] = 0;
    msg[13] = 255; // blue-max
    msg[14] = 0; // red-shift
    msg[15] = 8; // green-shift
    msg[16] = 16; // blue-shift
    this.sendBytes(msg);
  }

  private sendSetEncodings(): void {
    // Raw (0), CopyRect (1), DesktopSize (-223)
    const encodings = [0, 1, -223];
    const msg = new Uint8Array(4 + encodings.length * 4);
    const view = new DataView(msg.buffer);
    msg[0] = 2;
    view.setUint16(2, encodings.length, false);
    encodings.forEach((enc, idx) => {
      view.setInt32(4 + idx * 4, enc, false);
    });
    this.sendBytes(msg);
  }

  requestFramebufferUpdate(incremental: boolean): void {
    const msg = new Uint8Array(10);
    const view = new DataView(msg.buffer);
    msg[0] = 3;
    msg[1] = incremental ? 1 : 0;
    view.setUint16(2, 0, false);
    view.setUint16(4, 0, false);
    view.setUint16(6, this.fbWidth, false);
    view.setUint16(8, this.fbHeight, false);
    this.sendBytes(msg);
  }

  private scheduleNextIncrementalUpdate(): void {
    this.clearUpdateTimer();
    this.updateTimer = window.setTimeout(() => {
      this.updateTimer = null;
      if (!this.disposed && this.stage === 'normal') {
        this.requestFramebufferUpdate(true);
      }
    }, 33);
  }

  sendPointer(x: number, y: number, mask?: number): void {
    if (this.stage !== 'normal') return;
    if (mask !== undefined) this.buttonMask = mask;
    const clampedX = Math.max(0, Math.min(this.fbWidth - 1, Math.round(x)));
    const clampedY = Math.max(0, Math.min(this.fbHeight - 1, Math.round(y)));
    const msg = new Uint8Array(6);
    const view = new DataView(msg.buffer);
    msg[0] = 5;
    msg[1] = this.buttonMask & 0xff;
    view.setUint16(2, clampedX, false);
    view.setUint16(4, clampedY, false);
    this.sendBytes(msg);
  }

  sendWheel(x: number, y: number, deltaY: number): void {
    if (this.stage !== 'normal') return;
    const bit = deltaY < 0 ? 1 << 3 : 1 << 4;
    const prev = this.buttonMask;
    this.sendPointer(x, y, prev | bit);
    this.sendPointer(x, y, prev & ~bit);
  }

  sendKey(keysym: number, down: boolean): void {
    if (this.stage !== 'normal') return;
    const msg = new Uint8Array(8);
    const view = new DataView(msg.buffer);
    msg[0] = 4;
    msg[1] = down ? 1 : 0;
    view.setUint32(4, keysym >>> 0, false);
    this.sendBytes(msg);
  }

  sendText(text: string): void {
    if (this.stage !== 'normal' || !text) return;
    // Also populate remote clipboard (ClientCutText msg type 6)
    const encoded = new TextEncoder().encode(text);
    const cut = new Uint8Array(8 + encoded.length);
    const view = new DataView(cut.buffer);
    cut[0] = 6;
    view.setUint32(4, encoded.length, false);
    cut.set(encoded, 8);
    this.sendBytes(cut);

    for (const ch of text) {
      const sym = domKeyToKeysym(ch);
      if (sym !== null) {
        this.sendKey(sym, true);
        this.sendKey(sym, false);
      }
    }
  }

  private fail(reason: string): void {
    this.callbacks.onStatus?.('error', reason);
    this.disconnect();
  }
}
