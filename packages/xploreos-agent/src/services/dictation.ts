import { execFile, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import {
  existsSync,
  readdirSync,
  readFileSync,
} from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  DEFAULT_VISUAL_THEME,
  resolveVisualTheme,
  type DictationHotkey,
  type DictationMode,
  type DictationState,
  type ShellWsEvent,
  type VisualTheme,
} from '@xploreos/shared';

const execFileAsync = promisify(execFile);

// Linux input-event-codes.h constants
export const EV_KEY = 1;
export const KEY_LEFTCTRL = 29;
export const KEY_LEFTSHIFT = 42;
export const KEY_RIGHTSHIFT = 54;
export const KEY_LEFTALT = 56;
export const KEY_CAPSLOCK = 58;
export const KEY_RIGHTCTRL = 97;
export const KEY_RIGHTALT = 100;
export const KEY_LEFTMETA = 125; // Strictly ignored so Left Cmd shortcuts never collide!
export const KEY_RIGHTMETA = 126;
export const KEY_F13 = 183;

const MODIFIER_KEY_CODES = new Set<number>([
  KEY_LEFTCTRL,
  KEY_LEFTSHIFT,
  KEY_RIGHTSHIFT,
  KEY_LEFTALT,
  KEY_CAPSLOCK,
  KEY_RIGHTCTRL,
  KEY_RIGHTALT,
  KEY_LEFTMETA,
  KEY_RIGHTMETA,
]);

/**
 * Returns true if the Linux evdev keycode is a pure modifier key
 * (Shift 42/54, Ctrl 29/97, Alt 56/100, Meta 125/126, CapsLock 58).
 */
export function isModifierKeyCode(code: number): boolean {
  return MODIFIER_KEY_CODES.has(code);
}

export const EVDEV_EVENT_SIZE_64 = 24;

const DEFAULT_DOUBLE_TAP_WINDOW_MS = 350;
const QUICK_TAP_MAX_HOLD_MS = 220;
const DEFAULT_MAX_RECORD_DURATION_MS = 60_000;
const LEVEL_EMIT_INTERVAL_MS = 120;
const INJECTED_RESET_DELAY_MS = 2_200;
const ERROR_RESET_DELAY_MS = 2_600;
const EVDEV_DEDUP_WINDOW_MS = 25;
const SILENT_WARNING_DELAY_MS = 650;
export const SILENT_RMS_THRESHOLD = 0.0025;
const MIC_HEALTH_CACHE_MS = 30_000;
const PCM_SAMPLE_RATE = 16_000;
const PCM_CHANNELS = 1;

export interface EvdevInputEvent {
  type: number;
  code: number;
  value: number;
}

export type DictationSfxCue = 'dictation-start' | 'dictation-stop';

export interface HandyDictationDeps {
  broadcastShellEvent: (event: ShellWsEvent) => void;
  getTargetSurface?: () => Promise<'dom' | 'wayland'>;
  getActiveVisualTheme?: () => VisualTheme;
  assetsDirs?: string[];
  isAudioMuted?: () => boolean;
  initialHotkey?: DictationHotkey;
  initialMode?: DictationMode;
  sttModelDir?: string;
  doubleTapWindowMs?: number;
  maxRecordDurationMs?: number;
  platform?: NodeJS.Platform;
  transcribeWavOverride?: (wavPath: string) => Promise<string>;
  injectWaylandOverride?: (text: string) => Promise<boolean>;
}

/**
 * Resolves the themed dictation cue `.ogg` file across shared asset roots:
 *   1. `sfx/<visualTheme>/<cue>.ogg`
 *   2. `sfx/obsidian/<cue>.ogg`
 *   3. `sfx/<cue>.ogg`
 */
export function resolveThemeDictationSfxPath(
  assetsDirs: string[],
  visualTheme: VisualTheme,
  cue: DictationSfxCue
): string | null {
  const theme = resolveVisualTheme(visualTheme);
  const sfxBank = theme === 'xplore' ? 'obsidian' : theme;
  const candidates = [path.join('sfx', sfxBank, `${cue}.ogg`)];
  if (sfxBank !== 'obsidian') {
    candidates.push(path.join('sfx', 'obsidian', `${cue}.ogg`));
  }
  candidates.push(path.join('sfx', `${cue}.ogg`));

  for (const rel of candidates) {
    for (const dir of assetsDirs) {
      if (!dir) continue;
      const full = path.join(dir, rel);
      if (existsSync(full)) return full;
    }
  }
  return null;
}

export interface TranscribeBufferResult {
  ok: boolean;
  text: string;
  engine: DictationState['engine'];
  transcriptId?: string;
  peakRms?: number;
  error?: string;
}

export interface WavPcm16Analysis {
  valid: boolean;
  pcmOffset: number;
  pcmByteLength: number;
  sampleCount: number;
  durationMs: number;
  rawRms: number;
  peakRms: number;
  peakLinear: number;
  displayLevel: number;
  clippedFraction: number;
  headerRepaired: boolean;
  fixedBuffer: Buffer;
}

export interface LinuxAudioCaptureSpec {
  command: string;
  args: string[];
  mode: 'wav-file';
}

interface DetectedSttEngine {
  engine: DictationState['engine'];
  ready: boolean;
  binPath?: string;
  modelPath?: string;
  sherpaModelDir?: string;
  pythonModule?: 'faster_whisper' | 'whisper';
  detail?: string;
}

const HOTKEY_TO_CODE: Record<Exclude<DictationHotkey, 'disabled'>, number> = {
  right_cmd: KEY_RIGHTMETA,
  right_alt: KEY_RIGHTALT,
  f13: KEY_F13,
};

/**
 * Pure 64-bit Linux `struct input_event` (24-byte) parser:
 * bytes 0..7: tv_sec (int64 LE), bytes 8..15: tv_usec (int64 LE),
 * bytes 16..17: type (uint16 LE), bytes 18..19: code (uint16 LE), bytes 20..23: value (int32 LE).
 */
export function parseEvdevEvents(buf: Buffer): {
  events: EvdevInputEvent[];
  remainder: Buffer;
} {
  const usableBytes = Math.floor(buf.length / EVDEV_EVENT_SIZE_64) * EVDEV_EVENT_SIZE_64;
  const events: EvdevInputEvent[] = [];
  for (let offset = 0; offset < usableBytes; offset += EVDEV_EVENT_SIZE_64) {
    const type = buf.readUInt16LE(offset + 16);
    const code = buf.readUInt16LE(offset + 18);
    const value = buf.readInt32LE(offset + 20);
    events.push({ type, code, value });
  }
  const remainder = usableBytes < buf.length ? Buffer.from(buf.subarray(usableBytes)) : Buffer.alloc(0);
  return { events, remainder };
}

/**
 * Computes raw linear 0..1 RMS amplitude from signed 16-bit little-endian PCM data.
 */
export function computePcm16RawRms(chunk: Buffer): number {
  const sampleCount = Math.floor(chunk.length / 2);
  if (sampleCount === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = chunk.readInt16LE(i * 2) / 32768;
    sumSquares += sample * sample;
  }
  return Math.sqrt(sumSquares / sampleCount);
}

/**
 * Computes normalized 0..1 perceptual display level from signed 16-bit little-endian PCM data.
 * Returns exact 0 for true silence so the HUD never fakes audio activity on a muted mic.
 */
export function computePcm16Rms(chunk: Buffer): number {
  const rms = computePcm16RawRms(chunk);
  if (rms < 0.0005) return 0;
  // Apply gentle speech-level gain curve so quiet kid voices still animate the waveform pill
  return Math.min(1, Math.max(0, Number((Math.sqrt(rms) * 1.35).toFixed(3))));
}

/**
 * Parses `/proc/asound/cards` to find the non-HDMI analog capture card index
 * (e.g. Card 1 `HDA Intel PCH` / `Cirrus Logic CS4208` analog mic, skipping Card 0 HDMI).
 */
export function parseAlsaPchCardIndex(procAsoundCards: string): number | null {
  const lines = procAsoundCards.split(/\r?\n/);
  let fallbackNonHdmi: number | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    const match = /^\s*(\d+)\s+\[([^\]]+)\]:\s*(.*)$/.exec(lines[i]);
    if (!match) continue;
    const cardIdx = Number(match[1]);
    const nextLine = lines[i + 1] ?? '';
    const desc = `${match[2]} ${match[3]} ${nextLine}`.toLowerCase();
    if (desc.includes('hdmi')) continue;
    if (desc.includes('pch') || desc.includes('cs4208') || desc.includes('cirrus') || desc.includes('analog')) {
      return cardIdx;
    }
    if (fallbackNonHdmi === null) {
      fallbackNonHdmi = cardIdx;
    }
  }
  return fallbackNonHdmi;
}

/**
 * Builds the Linux audio capture command writing directly to a `.wav` file path.
 * PipeWire 1.6 `pw-record` corrupts stdout (`-`) into big-endian `.au` or clipped `-32768` samples,
 * whereas writing directly to a `.wav` file path produces clean 16kHz mono signed 16-bit LE WAV audio.
 */
export function buildLinuxAudioCaptureCommand(opts: {
  pwRecord: string | null;
  arecord: string | null;
  runuserBin: string | null;
  isRoot: boolean;
  runtimeDir: string;
  runtimeDirExists: boolean;
  wavPath: string;
  sampleRate?: number;
  channels?: number;
}): LinuxAudioCaptureSpec | null {
  const sampleRate = opts.sampleRate ?? PCM_SAMPLE_RATE;
  const channels = opts.channels ?? PCM_CHANNELS;

  if (opts.pwRecord) {
    const pwArgs = [
      '--format',
      's16',
      '--rate',
      String(sampleRate),
      '--channels',
      String(channels),
      opts.wavPath,
    ];
    if (opts.isRoot && opts.runuserBin && opts.runtimeDirExists) {
      return {
        command: opts.runuserBin,
        args: [
          '-u',
          'kid',
          '--',
          'env',
          `XDG_RUNTIME_DIR=${opts.runtimeDir}`,
          `PIPEWIRE_RUNTIME_DIR=${opts.runtimeDir}`,
          opts.pwRecord,
          ...pwArgs,
        ],
        mode: 'wav-file',
      };
    }
    return {
      command: opts.pwRecord,
      args: pwArgs,
      mode: 'wav-file',
    };
  }

  if (opts.arecord) {
    const arecordArgs = [
      '-q',
      '-f',
      'S16_LE',
      '-r',
      String(sampleRate),
      '-c',
      String(channels),
      '-t',
      'wav',
      opts.wavPath,
    ];
    if (opts.isRoot && opts.runuserBin && opts.runtimeDirExists) {
      return {
        command: opts.runuserBin,
        args: [
          '-u',
          'kid',
          '--',
          'env',
          `XDG_RUNTIME_DIR=${opts.runtimeDir}`,
          `PIPEWIRE_RUNTIME_DIR=${opts.runtimeDir}`,
          opts.arecord,
          ...arecordArgs,
        ],
        mode: 'wav-file',
      };
    }
    return {
      command: opts.arecord,
      args: arecordArgs,
      mode: 'wav-file',
    };
  }

  return null;
}

/**
 * Inspects a RIFF/WAVE signed-16-bit PCM file, repairs placeholder/truncated RIFF & `data` chunk sizes
 * if `pw-record` exited abruptly, and computes linear RMS, peak 100ms window RMS, and clip fraction.
 */
export function analyzeWavPcm16(wavBuffer: Buffer, sampleRate = PCM_SAMPLE_RATE): WavPcm16Analysis {
  if (
    wavBuffer.length < 44 ||
    wavBuffer.toString('ascii', 0, 4) !== 'RIFF' ||
    wavBuffer.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    return {
      valid: false,
      pcmOffset: 0,
      pcmByteLength: 0,
      sampleCount: 0,
      durationMs: 0,
      rawRms: 0,
      peakRms: 0,
      peakLinear: 0,
      displayLevel: 0,
      clippedFraction: 0,
      headerRepaired: false,
      fixedBuffer: wavBuffer,
    };
  }

  // Locate the 'data' chunk (usually at byte 36, but handle optional metadata chunks like LIST/JUNK)
  let offset = 12;
  let dataSizeOffset = -1;
  let pcmOffset = 44;
  while (offset + 8 <= wavBuffer.length) {
    const id = wavBuffer.toString('ascii', offset, offset + 4);
    const size = wavBuffer.readUInt32LE(offset + 4);
    if (id === 'data') {
      dataSizeOffset = offset + 4;
      pcmOffset = offset + 8;
      break;
    }
    if (size === 0 || size === 0xffffffff || offset + 8 + size > wavBuffer.length) {
      break;
    }
    offset += 8 + size + (size % 2);
  }

  const availablePcmBytes = Math.max(0, Math.floor((wavBuffer.length - pcmOffset) / 2) * 2);
  let headerRepaired = false;
  let fixedBuffer = wavBuffer;

  const expectedRiffSize = Math.max(36, pcmOffset - 8 + availablePcmBytes);
  const currentRiffSize = wavBuffer.readUInt32LE(4);
  const currentDataSize = dataSizeOffset >= 0 ? wavBuffer.readUInt32LE(dataSizeOffset) : 0;

  if (
    dataSizeOffset >= 0 &&
    (currentRiffSize === 0 ||
      currentRiffSize === 0xffffffff ||
      currentRiffSize !== expectedRiffSize ||
      currentDataSize === 0 ||
      currentDataSize === 0xffffffff ||
      currentDataSize !== availablePcmBytes)
  ) {
    fixedBuffer = Buffer.from(wavBuffer.subarray(0, pcmOffset + availablePcmBytes));
    fixedBuffer.writeUInt32LE(expectedRiffSize, 4);
    fixedBuffer.writeUInt32LE(availablePcmBytes, dataSizeOffset);
    headerRepaired = true;
  }

  const pcm = fixedBuffer.subarray(pcmOffset, pcmOffset + availablePcmBytes);
  const sampleCount = Math.floor(pcm.length / 2);
  if (sampleCount === 0) {
    return {
      valid: true,
      pcmOffset,
      pcmByteLength: 0,
      sampleCount: 0,
      durationMs: 0,
      rawRms: 0,
      peakRms: 0,
      peakLinear: 0,
      displayLevel: 0,
      clippedFraction: 0,
      headerRepaired,
      fixedBuffer,
    };
  }

  let meanSum = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    meanSum += pcm.readInt16LE(i * 2);
  }
  const meanSample = meanSum / sampleCount;

  // If the Cirrus Logic CS4208 codec emitted a DC offset transient, apply a fast
  // 1st-order DC-blocking high-pass filter (~13Hz cutoff @ 16kHz) in place before STT.
  if (Math.abs(meanSample) > 800) {
    if (fixedBuffer === wavBuffer) {
      fixedBuffer = Buffer.from(wavBuffer);
    }
    const filteredPcm = fixedBuffer.subarray(pcmOffset, pcmOffset + availablePcmBytes);
    let prevX = 0;
    let prevY = 0;
    for (let i = 0; i < sampleCount; i += 1) {
      const x = filteredPcm.readInt16LE(i * 2);
      const y = x - prevX + 0.995 * prevY;
      prevX = x;
      prevY = y;
      const clamped = Math.max(-32768, Math.min(32767, Math.round(y)));
      filteredPcm.writeInt16LE(clamped, i * 2);
    }
    headerRepaired = true;
  }

  const cleanPcm = fixedBuffer.subarray(pcmOffset, pcmOffset + availablePcmBytes);
  const windowSamples = Math.max(1, Math.floor(sampleRate / 10)); // 100ms window
  let totalSumSq = 0;
  let windowSumSq = 0;
  let windowCount = 0;
  let peakRms = 0;
  let peakAbs = 0;
  let clippedCount = 0;

  for (let i = 0; i < sampleCount; i += 1) {
    const raw = cleanPcm.readInt16LE(i * 2);
    const abs = Math.abs(raw);
    if (abs > peakAbs) peakAbs = abs;
    if (raw <= -32767 || raw >= 32767) clippedCount += 1;
    const norm = raw / 32768;
    const sq = norm * norm;
    totalSumSq += sq;
    windowSumSq += sq;
    windowCount += 1;
    if (windowCount >= windowSamples) {
      const wRms = Math.sqrt(windowSumSq / windowCount);
      if (wRms > peakRms) peakRms = wRms;
      windowSumSq = 0;
      windowCount = 0;
    }
  }
  if (windowCount > 0) {
    const wRms = Math.sqrt(windowSumSq / windowCount);
    if (wRms > peakRms) peakRms = wRms;
  }

  const rawRms = Math.sqrt(totalSumSq / sampleCount);
  const peakLinear = peakAbs / 32768;
  const clippedFraction = clippedCount / sampleCount;
  const displayLevel = peakRms < 0.0005 ? 0 : Math.min(1, Number((Math.sqrt(peakRms) * 1.35).toFixed(3)));
  const durationMs = Math.round((sampleCount / sampleRate) * 1000);

  return {
    valid: true,
    pcmOffset,
    pcmByteLength: pcm.length,
    sampleCount,
    durationMs,
    rawRms,
    peakRms,
    peakLinear,
    displayLevel,
    clippedFraction,
    headerRepaired,
    fixedBuffer,
  };
}

/**
 * Wraps raw signed 16-bit LE PCM samples in a valid 44-byte RIFF/WAVE header.
 */
export function buildWavFromPcm16(
  pcm: Buffer,
  sampleRate = PCM_SAMPLE_RATE,
  channels = PCM_CHANNELS
): Buffer {
  const bitsPerSample = 16;
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM subchunk size
  header.writeUInt16LE(1, 20); // AudioFormat = PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function isAlready16kMonoPcmWav(buf: Buffer): boolean {
  if (buf.length < 44) return false;
  if (buf.toString('ascii', 0, 4) !== 'RIFF') return false;
  if (buf.toString('ascii', 8, 12) !== 'WAVE') return false;
  if (buf.toString('ascii', 12, 16) !== 'fmt ') return false;
  const format = buf.readUInt16LE(20);
  const channels = buf.readUInt16LE(22);
  const sampleRate = buf.readUInt32LE(24);
  const bitsPerSample = buf.readUInt16LE(34);
  return format === 1 && channels === 1 && sampleRate === 16_000 && bitsPerSample === 16;
}

function findBinary(candidates: string[], nameOnPath?: string): string | null {
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  if (nameOnPath) {
    const pathDirs = (process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin').split(path.delimiter);
    for (const dir of pathDirs) {
      if (!dir) continue;
      const full = path.join(dir, nameOnPath);
      if (existsSync(full)) return full;
    }
  }
  return null;
}

const WAYLAND_DISPLAY_CACHE_TTL_MS = 30_000;
let cachedKidUid: number | null = null;
const waylandDisplayCache = new Map<string, { display: string; cachedAtMs: number }>();
const memoizedSttEngines = new Map<string, DetectedSttEngine>();

function resolveKidUid(): number {
  if (cachedKidUid !== null) return cachedKidUid;
  try {
    const passwd = readFileSync('/etc/passwd', 'utf8');
    for (const line of passwd.split(/\r?\n/)) {
      const parts = line.split(':');
      if (parts[0] === 'kid' && parts[2] && /^\d+$/.test(parts[2])) {
        cachedKidUid = Number(parts[2]);
        return cachedKidUid;
      }
    }
  } catch {
    // Fallback to default UID 1000
  }
  cachedKidUid = 1000;
  return cachedKidUid;
}

function detectWaylandDisplay(runtimeDir: string): string {
  const now = Date.now();
  const cached = waylandDisplayCache.get(runtimeDir);
  if (cached && now - cached.cachedAtMs < WAYLAND_DISPLAY_CACHE_TTL_MS) {
    return cached.display;
  }
  try {
    const entries = readdirSync(runtimeDir);
    const sockets = entries.filter((name) => /^wayland-\d+$/.test(name)).sort();
    if (sockets.length > 0) {
      waylandDisplayCache.set(runtimeDir, { display: sockets[0], cachedAtMs: now });
      return sockets[0];
    }
  } catch {
    waylandDisplayCache.delete(runtimeDir);
  }
  const fallback = process.env.WAYLAND_DISPLAY || 'wayland-1';
  waylandDisplayCache.set(runtimeDir, { display: fallback, cachedAtMs: now });
  return fallback;
}

function invalidateWaylandDisplayCache(runtimeDir?: string): void {
  if (runtimeDir) {
    waylandDisplayCache.delete(runtimeDir);
  } else {
    waylandDisplayCache.clear();
  }
}

/**
 * Resolves offline STT worker thread count, capping default concurrency to 2
 * so background transcription never starves Sway/Chromium 60fps UI threads on
 * dual-core laptop hardware. Configurable via `XPLOREOS_STT_THREADS`.
 */
export function resolveSttThreads(
  envValue = process.env.XPLOREOS_STT_THREADS,
  cpuCount = os.cpus().length
): number {
  if (envValue !== undefined && envValue.trim() !== '') {
    const parsed = Number.parseInt(envValue.trim(), 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      return Math.min(16, parsed);
    }
  }
  const detected = Number.isFinite(cpuCount) && cpuCount >= 1 ? cpuCount : 2;
  return Math.min(2, Math.max(1, detected));
}

/**
 * Pure CLI argument builder for `sherpa-onnx-offline` (Moonshine, Transducer, or Whisper ONNX).
 */
export function buildSherpaOnnxArgs(
  modelDir: string,
  files: string[],
  wavPath: string,
  numThreads = resolveSttThreads()
): string[] {
  const tokensFile =
    files.find((f) => /^tokens\.txt$/i.test(f)) ?? files.find((f) => /tokens\.txt$/i.test(f));
  const tokens = path.join(modelDir, tokensFile ?? 'tokens.txt');
  const args = [`--tokens=${tokens}`, `--num-threads=${numThreads}`];
  const joiner = files.find((f) => /joiner.*\.onnx$/i.test(f));
  const encoder = files.find((f) => /encoder.*\.onnx$/i.test(f));
  const decoder = files.find((f) => /decoder.*\.onnx$/i.test(f));
  const moonPre = files.find((f) => /preprocess.*\.onnx$/i.test(f));
  const moonEnc = files.find((f) => /encode.*\.onnx$/i.test(f));
  const moonUncached = files.find((f) => /uncached_decode.*\.onnx$/i.test(f));
  const moonCached = files.find((f) => /cached_decode.*\.onnx$/i.test(f));

  if (moonPre && moonEnc && moonUncached && moonCached) {
    args.push(
      `--moonshine-preprocessor=${path.join(modelDir, moonPre)}`,
      `--moonshine-encoder=${path.join(modelDir, moonEnc)}`,
      `--moonshine-uncached-decoder=${path.join(modelDir, moonUncached)}`,
      `--moonshine-cached-decoder=${path.join(modelDir, moonCached)}`
    );
  } else if (encoder && decoder && joiner) {
    args.push(
      `--encoder=${path.join(modelDir, encoder)}`,
      `--decoder=${path.join(modelDir, decoder)}`,
      `--joiner=${path.join(modelDir, joiner)}`
    );
  } else if (encoder && decoder) {
    args.push(
      `--whisper-encoder=${path.join(modelDir, encoder)}`,
      `--whisper-decoder=${path.join(modelDir, decoder)}`,
      '--whisper-language=en',
      '--whisper-task=transcribe'
    );
  }
  args.push(wavPath);
  return args;
}

function wrapLinuxNice(
  binPath: string,
  args: string[],
  platform: NodeJS.Platform = process.platform
): { command: string; args: string[] } {
  if (platform === 'linux' && process.platform === 'linux') {
    const niceBin = findBinary(['/usr/bin/nice', '/bin/nice'], 'nice');
    if (niceBin) {
      return { command: niceBin, args: ['-n', '5', binPath, ...args] };
    }
  }
  return { command: binPath, args };
}

function cleanSttTranscript(raw: string): string {
  return raw
    .replace(/\[[0-9:.]+\s*-->\s*[0-9:.]+\]/g, ' ')
    .replace(/\[(?:BLANK_AUDIO|SILENCE|MUSIC|APPLAUSE|INAUDIBLE)\]/gi, ' ')
    .replace(/\((?:silence|blank audio|music)\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const UINPUT_TYPER_PY = `
import fcntl, os, struct, sys, time

EV_SYN = 0x00
EV_KEY = 0x01
SYN_REPORT = 0
KEY_LEFTSHIFT = 42
UI_SET_EVBIT = 0x40045564
UI_SET_KEYBIT = 0x40045565
UI_DEV_SETUP = 0x405c5503
UI_DEV_CREATE = 0x5501
UI_DEV_DESTROY = 0x5502

KEYMAP = {
  'a': (30, 0), 'b': (48, 0), 'c': (46, 0), 'd': (32, 0), 'e': (18, 0),
  'f': (33, 0), 'g': (34, 0), 'h': (35, 0), 'i': (23, 0), 'j': (36, 0),
  'k': (37, 0), 'l': (38, 0), 'm': (50, 0), 'n': (49, 0), 'o': (24, 0),
  'p': (25, 0), 'q': (16, 0), 'r': (19, 0), 's': (31, 0), 't': (20, 0),
  'u': (22, 0), 'v': (47, 0), 'w': (17, 0), 'x': (45, 0), 'y': (21, 0),
  'z': (44, 0),
  '1': (2, 0), '2': (3, 0), '3': (4, 0), '4': (5, 0), '5': (6, 0),
  '6': (7, 0), '7': (8, 0), '8': (9, 0), '9': (10, 0), '0': (11, 0),
  ' ': (57, 0), '\\n': (28, 0), '-': (12, 0), '=': (13, 0), '[': (26, 0),
  ']': (27, 0), ';': (39, 0), "'": (40, 0), '\`': (41, 0), '\\\\': (43, 0),
  ',': (51, 0), '.': (52, 0), '/': (53, 0),
  '!': (2, 1), '@': (3, 1), '#': (4, 1), '$': (5, 1), '%': (6, 1),
  '^': (7, 1), '&': (8, 1), '*': (9, 1), '(': (10, 1), ')': (11, 1),
  '_': (12, 1), '+': (13, 1), '{': (26, 1), '}': (27, 1), ':': (39, 1),
  '"': (40, 1), '~': (41, 1), '|': (43, 1), '<': (51, 1), '>': (52, 1),
  '?': (53, 1),
}
for ch in 'abcdefghijklmnopqrstuvwxyz':
  KEYMAP[ch.upper()] = (KEYMAP[ch][0], 1)

text = sys.stdin.read()
if not text:
  sys.exit(0)

fd = os.open('/dev/uinput', os.O_WRONLY | os.O_NONBLOCK)
try:
  fcntl.ioctl(fd, UI_SET_EVBIT, EV_KEY)
  fcntl.ioctl(fd, UI_SET_EVBIT, EV_SYN)
  fcntl.ioctl(fd, UI_SET_KEYBIT, KEY_LEFTSHIFT)
  for code, _ in set(KEYMAP.values()):
    fcntl.ioctl(fd, UI_SET_KEYBIT, code)
  name = b'xploreos-dictation-kbd'.ljust(80, b'\\x00')
  setup = struct.pack('HHHH80sI', 0x03, 0x1234, 0x5678, 1, name, 0)
  fcntl.ioctl(fd, UI_DEV_SETUP, setup)
  fcntl.ioctl(fd, UI_DEV_CREATE)
  time.sleep(0.08)

  def emit(ev_type, code, val):
    os.write(fd, struct.pack('qqHHi', 0, 0, ev_type, code, val))

  for ch in text:
    entry = KEYMAP.get(ch)
    if not entry:
      continue
    code, shift = entry
    if shift:
      emit(EV_KEY, KEY_LEFTSHIFT, 1)
      emit(EV_SYN, SYN_REPORT, 0)
    emit(EV_KEY, code, 1)
    emit(EV_SYN, SYN_REPORT, 0)
    emit(EV_KEY, code, 0)
    emit(EV_SYN, SYN_REPORT, 0)
    if shift:
      emit(EV_KEY, KEY_LEFTSHIFT, 0)
      emit(EV_SYN, SYN_REPORT, 0)
    time.sleep(0.004)
finally:
  try:
    fcntl.ioctl(fd, UI_DEV_DESTROY)
  except Exception:
    pass
  os.close(fd)
`;

export class HandyDictationService {
  private readonly broadcastShellEvent: (event: ShellWsEvent) => void;
  private readonly getTargetSurface: () => Promise<'dom' | 'wayland'>;
  private readonly getActiveVisualTheme: () => VisualTheme;
  private readonly assetsDirs: string[];
  private readonly isAudioMuted: () => boolean;
  private readonly sttModelDir: string;
  private readonly doubleTapWindowMs: number;
  private readonly maxRecordDurationMs: number;
  private readonly platform: NodeJS.Platform;
  private readonly transcribeWavOverride?: (wavPath: string) => Promise<string>;
  private readonly injectWaylandOverride?: (text: string) => Promise<boolean>;

  private state: DictationState;
  private started = false;
  private disposed = false;
  private evdevProc: ChildProcess | null = null;
  private detectedEngine: DetectedSttEngine | null = null;

  // Press/release, chord-cancel & latch tracking
  private pressStartedAtMs = 0;
  private lastQuickTapReleaseMs = 0;
  private hotkeyHeld = false;
  private chordCancelled = false;
  private lastEvdevKeyEvent: { code: number; value: number; atMs: number } | null = null;

  // Audio capture state
  private captureProc: ChildProcess | null = null;
  private captureWavPath: string | null = null;
  private pcmChunks: Buffer[] = [];
  private latestRms = 0;
  private sessionPeakRms = 0;
  private tailPollInFlight = false;
  private lastMicHealthCheckAtMs = 0;
  private lastSessionText = '';
  private lastSessionTranscriptId: string | undefined = undefined;
  private levelTimer: NodeJS.Timeout | null = null;
  private maxDurationTimer: NodeJS.Timeout | null = null;
  private resetToIdleTimer: NodeJS.Timeout | null = null;
  private activeSessionId = 0;

  constructor(deps: HandyDictationDeps) {
    this.broadcastShellEvent = deps.broadcastShellEvent;
    this.getTargetSurface = deps.getTargetSurface ?? (async () => 'dom');
    this.getActiveVisualTheme = deps.getActiveVisualTheme ?? (() => DEFAULT_VISUAL_THEME);
    this.assetsDirs = deps.assetsDirs ?? [];
    this.isAudioMuted = deps.isAudioMuted ?? (() => false);
    this.sttModelDir = deps.sttModelDir ?? process.env.XPLOREOS_STT_DIR ?? '/var/lib/xploreos/stt';
    this.doubleTapWindowMs = deps.doubleTapWindowMs ?? DEFAULT_DOUBLE_TAP_WINDOW_MS;
    this.maxRecordDurationMs = deps.maxRecordDurationMs ?? DEFAULT_MAX_RECORD_DURATION_MS;
    this.platform = deps.platform ?? process.platform;
    this.transcribeWavOverride = deps.transcribeWavOverride;
    this.injectWaylandOverride = deps.injectWaylandOverride;

    this.state = {
      status: 'idle',
      hotkey: deps.initialHotkey ?? 'right_cmd',
      mode: deps.initialMode ?? 'both',
      latched: false,
      level: 0,
      peakRms: 0,
      silentWarning: false,
      partialText: '',
      lastTranscript: '',
      engine: 'mock',
      engineReady: this.platform !== 'linux',
      targetSurface: 'none',
      error: null,
    };
  }

  getState(): DictationState {
    return { ...this.state };
  }

  getLastSessionResult(): { text: string; transcriptId?: string } {
    return {
      text: this.lastSessionText,
      transcriptId: this.lastSessionTranscriptId,
    };
  }

  setConfig(input: { hotkey?: DictationHotkey; mode?: DictationMode }): DictationState {
    if (input.hotkey) {
      this.state.hotkey = input.hotkey;
    }
    if (input.mode) {
      this.state.mode = input.mode;
    }
    this.lastQuickTapReleaseMs = 0;
    this.hotkeyHeld = false;
    this.chordCancelled = false;

    if (this.state.hotkey === 'disabled' && this.state.status === 'listening') {
      this.cancelCaptureToIdle();
    } else {
      this.emitState();
    }
    return this.getState();
  }

  async start(): Promise<void> {
    if (this.disposed) return;
    this.detectedEngine = await this.detectSttEngine();
    this.state.engine = this.detectedEngine.engine;
    this.state.engineReady = this.detectedEngine.ready;

    if (!this.started && this.platform === 'linux') {
      this.attachLinuxEvdevListeners();
      void this.ensureMacMicUnmuted(true);
    }
    this.started = true;
    this.emitState();
  }

  async stop(): Promise<void> {
    this.started = false;
    this.hotkeyHeld = false;
    this.chordCancelled = false;
    this.detachEvdevListeners();
    this.clearTimers();
    this.killCaptureProcess();
    this.cleanupCaptureWavFile();
    this.state = {
      ...this.state,
      status: 'idle',
      latched: false,
      level: 0,
      silentWarning: false,
      partialText: '',
    };
    this.emitState();
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    await this.stop();
  }

  /**
   * Processes a decoded Linux EV_KEY event `(code, value)` from evdev (or unit tests).
   * Strictly ignores `KEY_LEFTMETA` (125) and repeat (`value === 2`), and immediately
   * aborts capture if any non-modifier key is pressed while the dictation hotkey is held
   * (chord-cancel rule so `Right Cmd + Key` Mac shortcuts never trigger STT).
   */
  handleEvdevKeyEvent(code: number, value: number, nowMs = Date.now()): void {
    if (this.disposed) return;
    if (this.state.hotkey === 'disabled') return;
    // Ignore auto-repeat
    if (value !== 0 && value !== 1) return;

    const expectedCode = HOTKEY_TO_CODE[this.state.hotkey];

    // Chord Cancel Rule: if the dictation hotkey is held and a non-modifier key is pressed
    // (e.g. Right Cmd + ArrowLeft/Right/C/V/S/Z/Backspace), abort mic capture immediately!
    if (this.hotkeyHeld && code !== expectedCode) {
      if (value === 1 && !isModifierKeyCode(code)) {
        const shouldCancel = !this.chordCancelled || this.state.status === 'listening';
        this.chordCancelled = true;
        this.lastQuickTapReleaseMs = 0;
        if (shouldCancel) {
          this.cancelCaptureToIdle();
        }
      }
      return;
    }

    // Left Command MUST NEVER collide with macOS/Sway shortcuts (Cmd+S, Cmd+Z, Cmd+Space, Cmd+Tab)
    if (code === KEY_LEFTMETA) return;
    if (code !== expectedCode) return;

    // Deduplicate identical (code, value) bursts within 25ms when both physical and keyd virtual keyboards emit
    if (
      this.lastEvdevKeyEvent &&
      this.lastEvdevKeyEvent.code === code &&
      this.lastEvdevKeyEvent.value === value &&
      Math.abs(nowMs - this.lastEvdevKeyEvent.atMs) < EVDEV_DEDUP_WINDOW_MS
    ) {
      return;
    }
    this.lastEvdevKeyEvent = { code, value, atMs: nowMs };

    if (value === 1) {
      this.hotkeyHeld = true;
      this.chordCancelled = false;
    } else {
      this.hotkeyHeld = false;
      if (this.chordCancelled) {
        this.chordCancelled = false;
        this.lastQuickTapReleaseMs = 0;
        return;
      }
    }

    const mode = this.state.mode;

    if (mode === 'hold') {
      if (value === 1 && this.state.status !== 'listening' && this.state.status !== 'transcribing') {
        this.pressStartedAtMs = nowMs;
        void this.beginListening(false);
      } else if (value === 0 && this.state.status === 'listening') {
        void this.finishListeningAndTranscribe();
      }
      return;
    }

    if (mode === 'toggle') {
      if (value === 1) {
        if (this.state.status === 'listening') {
          void this.finishListeningAndTranscribe();
        } else if (this.state.status !== 'transcribing') {
          this.pressStartedAtMs = nowMs;
          void this.beginListening(true);
        }
      }
      return;
    }

    // mode === 'both': Hold-to-Talk + Double-Tap-to-Latch (< doubleTapWindowMs)
    if (value === 1) {
      if (this.state.status === 'listening' && this.state.latched) {
        // Next tap ends latched dictation and transcribes
        this.lastQuickTapReleaseMs = 0;
        void this.finishListeningAndTranscribe();
        return;
      }

      if (this.state.status !== 'listening' && this.state.status !== 'transcribing') {
        const isDoubleTap =
          this.lastQuickTapReleaseMs > 0 &&
          nowMs - this.lastQuickTapReleaseMs < this.doubleTapWindowMs;
        this.pressStartedAtMs = nowMs;
        if (isDoubleTap) {
          this.lastQuickTapReleaseMs = 0;
          void this.beginListening(true);
        } else {
          void this.beginListening(false);
        }
      }
      return;
    }

    // Release (value === 0) in 'both' mode
    if (this.state.status === 'listening') {
      if (this.state.latched) {
        // Stay listening until next tap
        return;
      }
      const heldMs = Math.max(0, nowMs - this.pressStartedAtMs);
      const quickTapCutoff = Math.min(QUICK_TAP_MAX_HOLD_MS, this.doubleTapWindowMs);
      if (heldMs < quickTapCutoff) {
        // Quick tap candidate for double-tap latch: cancel empty capture without running STT
        this.lastQuickTapReleaseMs = nowMs;
        this.cancelCaptureToIdle();
      } else {
        this.lastQuickTapReleaseMs = 0;
        void this.finishListeningAndTranscribe();
      }
    }
  }

  async startManualListening(): Promise<DictationState> {
    if (this.state.status !== 'listening' && this.state.status !== 'transcribing') {
      this.pressStartedAtMs = Date.now();
      await this.beginListening(false);
    }
    return this.getState();
  }

  async stopManualListening(): Promise<DictationState> {
    if (this.state.status === 'listening') {
      await this.finishListeningAndTranscribe();
    }
    return this.getState();
  }

  /**
   * Direct audio buffer transcription endpoint (for WAV/WebM/OGG uploads and automated STT integration proofs).
   * When `opts.inject` is true, also broadcasts `DICTATION_TEXT` over `/ws/kid` (or Wayland) like live dictation.
   */
  async transcribeAudioBuffer(
    buf: Buffer,
    mimeType?: string,
    opts?: { inject?: boolean; target?: 'dom' | 'wayland' }
  ): Promise<TranscribeBufferResult> {
    if (!buf || buf.length === 0) {
      return { ok: false, text: '', engine: this.state.engine, error: 'Audio buffer is empty' };
    }

    const engineInfo = this.detectedEngine ?? (await this.detectSttEngine());
    this.detectedEngine = engineInfo;
    this.state.engine = engineInfo.engine;
    this.state.engineReady = engineInfo.ready;

    this.clearResetTimer();
    this.state.status = 'transcribing';
    this.state.level = 0;
    this.state.silentWarning = false;
    this.state.error = null;
    this.emitState();

    const tmpBase = path.join(os.tmpdir(), `xploreos-stt-${crypto.randomUUID()}`);
    const ext = extensionForMime(mimeType);
    const inPath = `${tmpBase}${ext}`;
    const wavPath = `${tmpBase}-16k.wav`;

    try {
      let targetWavPath = wavPath;
      let peakRms: number | undefined;
      if (isAlready16kMonoPcmWav(buf)) {
        const analysis = analyzeWavPcm16(buf);
        peakRms = Number(analysis.peakRms.toFixed(4));
        await fs.writeFile(wavPath, analysis.fixedBuffer);
      } else {
        await fs.writeFile(inPath, buf);
        if (this.transcribeWavOverride || engineInfo.engine === 'mock') {
          // Dev/mock path does not require ffmpeg binary
          targetWavPath = inPath;
        } else {
          await this.convertTo16kMonoWav(inPath, wavPath);
          const converted = await fs.readFile(wavPath).catch(() => null);
          if (converted) {
            peakRms = Number(analyzeWavPcm16(converted).peakRms.toFixed(4));
          }
        }
      }

      const rawText = await this.runSttOnWav(targetWavPath, engineInfo);
      const text = cleanSttTranscript(rawText);

      if (!text) {
        this.lastSessionText = '';
        this.lastSessionTranscriptId = undefined;
        this.state.status = 'idle';
        this.state.partialText = '';
        if (peakRms !== undefined) this.state.peakRms = peakRms;
        this.emitState();
        return { ok: true, text: '', engine: engineInfo.engine, peakRms };
      }

      if (opts?.inject) {
        const transcriptId = await this.injectTranscript(text, opts.target, peakRms);
        return { ok: true, text, engine: engineInfo.engine, transcriptId, peakRms };
      }

      const transcriptId = crypto.randomUUID();
      this.lastSessionText = text;
      this.lastSessionTranscriptId = transcriptId;
      this.state.lastTranscript = text;
      this.state.status = 'idle';
      this.state.partialText = '';
      if (peakRms !== undefined) this.state.peakRms = peakRms;
      this.state.error = null;
      this.emitState();
      return { ok: true, text, engine: engineInfo.engine, transcriptId, peakRms };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Transcription failed';
      this.state.status = 'error';
      this.state.error = msg;
      this.emitState();
      this.scheduleResetToIdle(ERROR_RESET_DELAY_MS);
      return { ok: false, text: '', engine: engineInfo.engine, error: msg };
    } finally {
      await fs.unlink(inPath).catch(() => {});
      await fs.unlink(wavPath).catch(() => {});
    }
  }

  private async beginListening(latched: boolean): Promise<void> {
    if (this.disposed) return;
    this.clearTimers();
    this.killCaptureProcess();
    this.cleanupCaptureWavFile();
    this.activeSessionId += 1;
    const sessionId = this.activeSessionId;

    this.pcmChunks = [];
    this.latestRms = 0;
    this.sessionPeakRms = 0;
    this.tailPollInFlight = false;
    this.lastSessionText = '';
    this.lastSessionTranscriptId = undefined;

    // Transition synchronously so rapid release / double-tap events never race getTargetSurface()
    this.state = {
      ...this.state,
      status: 'listening',
      latched,
      level: 0,
      peakRms: 0,
      silentWarning: false,
      partialText: '',
      error: null,
    };
    this.emitState();

    if (this.platform === 'linux') {
      void this.ensureMacMicUnmuted(false);
      this.spawnLinuxAudioCapture(sessionId);
    }

    this.levelTimer = setInterval(() => {
      if (this.state.status !== 'listening' || this.activeSessionId !== sessionId) return;
      if (this.captureWavPath) {
        void this.pollCaptureWavTail(sessionId);
      } else {
        this.state.level = this.latestRms;
        this.state.peakRms = Number(this.sessionPeakRms.toFixed(4));
        this.emitState();
      }
    }, LEVEL_EMIT_INTERVAL_MS);

    this.maxDurationTimer = setTimeout(() => {
      if (this.state.status === 'listening' && this.activeSessionId === sessionId) {
        void this.finishListeningAndTranscribe();
      }
    }, this.maxRecordDurationMs);

    let target: 'dom' | 'wayland' = 'dom';
    try {
      target = await this.getTargetSurface();
    } catch {
      target = 'dom';
    }

    if (this.activeSessionId === sessionId && this.state.status === 'listening' && !this.disposed) {
      this.state.targetSurface = target;
      if (target === 'wayland') {
        this.playWaylandDictationCue('dictation-start');
      }
    }
  }

  private cancelCaptureToIdle(): void {
    this.activeSessionId += 1;
    this.clearTimers();
    this.killCaptureProcess();
    this.cleanupCaptureWavFile();
    this.pcmChunks = [];
    this.latestRms = 0;
    this.sessionPeakRms = 0;
    this.state = {
      ...this.state,
      status: 'idle',
      latched: false,
      level: 0,
      silentWarning: false,
      partialText: '',
    };
    this.emitState();
  }

  private async finishListeningAndTranscribe(): Promise<void> {
    const sessionId = this.activeSessionId;
    if (this.state.targetSurface === 'wayland') {
      this.playWaylandDictationCue('dictation-stop');
    }
    this.clearTimers();
    const recordedWavPath = this.captureWavPath;
    this.captureWavPath = null;
    await this.stopCaptureProcessGracefully();

    if (this.activeSessionId !== sessionId || this.disposed) {
      if (recordedWavPath) await fs.unlink(recordedWavPath).catch(() => {});
      return;
    }

    const pcm = Buffer.concat(this.pcmChunks);
    this.pcmChunks = [];
    this.latestRms = 0;

    const engineInfo = this.detectedEngine ?? (await this.detectSttEngine());
    this.detectedEngine = engineInfo;
    this.state.engine = engineInfo.engine;
    this.state.engineReady = engineInfo.ready;
    this.state.status = 'transcribing';
    this.state.latched = false;
    this.state.level = 0;
    this.state.silentWarning = false;
    this.state.error = null;
    this.emitState();

    const wavPath = recordedWavPath ?? path.join(os.tmpdir(), `xploreos-dictation-${crypto.randomUUID()}.wav`);
    try {
      let peakRms = 0;
      if (recordedWavPath) {
        const rawWav = await fs.readFile(recordedWavPath).catch(() => null);
        if (!rawWav || rawWav.length < 44) {
          console.warn('[xploreos-dictation] No WAV audio captured (missing or empty capture file)');
          this.state.status = 'error';
          this.state.silentWarning = true;
          this.state.error = 'Mic capture unavailable — try again';
          this.emitState();
          this.scheduleResetToIdle(ERROR_RESET_DELAY_MS);
          return;
        }
        const analysis = analyzeWavPcm16(rawWav);
        peakRms = Number(analysis.peakRms.toFixed(4));
        this.state.peakRms = peakRms;
        console.info(
          `[xploreos-dictation] Captured WAV: bytes=${rawWav.length} durationMs=${analysis.durationMs} rawRms=${analysis.rawRms.toFixed(4)} peakRms=${analysis.peakRms.toFixed(4)} peakLinear=${analysis.peakLinear.toFixed(3)} clipped=${(analysis.clippedFraction * 100).toFixed(1)}% repaired=${analysis.headerRepaired}`
        );

        if (analysis.headerRepaired) {
          await fs.writeFile(wavPath, analysis.fixedBuffer);
        }

        if (this.platform === 'linux' && !this.transcribeWavOverride) {
          if (analysis.sampleCount < 1600) {
            this.state.status = 'idle';
            this.state.partialText = '';
            this.emitState();
            return;
          }
          if (analysis.peakRms < SILENT_RMS_THRESHOLD) {
            console.warn(
              `[xploreos-dictation] Captured WAV is silent (peakRms=${analysis.peakRms.toFixed(5)} < ${SILENT_RMS_THRESHOLD}) — checking mic mute/gain`
            );
            void this.ensureMacMicUnmuted(true);
            this.state.status = 'error';
            this.state.silentWarning = true;
            this.state.error = 'Mic silent — check volume';
            this.emitState();
            this.scheduleResetToIdle(ERROR_RESET_DELAY_MS);
            return;
          }
        }
      } else {
        const wavBuffer = buildWavFromPcm16(pcm);
        peakRms = Number(analyzeWavPcm16(wavBuffer).peakRms.toFixed(4));
        this.state.peakRms = peakRms;
        await fs.writeFile(wavPath, wavBuffer);
      }

      const rawText = await this.runSttOnWav(wavPath, engineInfo);
      if (this.activeSessionId !== sessionId || this.disposed) return;

      const text = cleanSttTranscript(rawText);
      if (!text) {
        console.info(`[xploreos-dictation] No speech recognized (peakRms=${peakRms.toFixed(4)})`);
        this.lastSessionText = '';
        this.lastSessionTranscriptId = undefined;
        this.state.status = 'idle';
        this.state.partialText = '';
        this.emitState();
        return;
      }

      await this.injectTranscript(text, undefined, peakRms);
    } catch (err) {
      if (this.activeSessionId !== sessionId || this.disposed) return;
      this.state.status = 'error';
      this.state.error = err instanceof Error ? err.message : 'Dictation transcription failed';
      this.emitState();
      this.scheduleResetToIdle(ERROR_RESET_DELAY_MS);
    } finally {
      await fs.unlink(wavPath).catch(() => {});
    }
  }

  private async injectTranscript(
    text: string,
    targetOverride?: 'dom' | 'wayland',
    peakRms?: number
  ): Promise<string> {
    let target: 'dom' | 'wayland' = targetOverride ?? 'dom';
    if (!targetOverride) {
      try {
        target = await this.getTargetSurface();
      } catch {
        target = 'dom';
      }
    }

    if (target === 'wayland') {
      const injected = this.injectWaylandOverride
        ? await this.injectWaylandOverride(text)
        : await this.injectViaWayland(text);
      if (!injected) {
        // Fallback to DOM WS broadcast if Wayland injector fails
        target = 'dom';
      }
    }

    const transcriptId = crypto.randomUUID();
    this.lastSessionText = text;
    this.lastSessionTranscriptId = transcriptId;

    this.broadcastShellEvent({
      type: 'DICTATION_TEXT',
      text,
      target,
      transcriptId,
      ...(peakRms !== undefined ? { peakRms } : {}),
    });

    this.state = {
      ...this.state,
      status: 'injected',
      latched: false,
      level: 0,
      silentWarning: false,
      ...(peakRms !== undefined ? { peakRms } : {}),
      partialText: '',
      lastTranscript: text,
      targetSurface: target,
      error: null,
    };
    this.emitState();
    this.scheduleResetToIdle(INJECTED_RESET_DELAY_MS);
    return transcriptId;
  }

  private playWaylandDictationCue(cue: DictationSfxCue): void {
    if (this.platform !== 'linux') return;
    try {
      if (this.isAudioMuted()) return;
    } catch {
      // Ignore mute callback errors
    }
    if (this.assetsDirs.length === 0) return;

    let visualTheme: VisualTheme = DEFAULT_VISUAL_THEME;
    try {
      visualTheme = resolveVisualTheme(this.getActiveVisualTheme());
    } catch {
      visualTheme = DEFAULT_VISUAL_THEME;
    }

    const sfxPath = resolveThemeDictationSfxPath(this.assetsDirs, visualTheme, cue);
    if (!sfxPath) return;

    const pwPlay = findBinary(['/usr/bin/pw-play', '/usr/local/bin/pw-play'], 'pw-play');
    const paplay = findBinary(['/usr/bin/paplay', '/usr/local/bin/paplay'], 'paplay');
    const playerBin = pwPlay ?? paplay;
    if (!playerBin) return;

    const runuserBin = findBinary(['/usr/sbin/runuser', '/sbin/runuser', '/usr/bin/runuser'], 'runuser');
    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
    const kidUid = resolveKidUid();
    const runtimeDir = `/run/user/${kidUid}`;

    let cmd = playerBin;
    let args: string[] = [sfxPath];
    let env: NodeJS.ProcessEnv | undefined;

    if (isRoot && runuserBin && existsSync(runtimeDir)) {
      cmd = runuserBin;
      args = [
        '-u',
        'kid',
        '--',
        'env',
        `XDG_RUNTIME_DIR=${runtimeDir}`,
        `PIPEWIRE_RUNTIME_DIR=${runtimeDir}`,
        playerBin,
        sfxPath,
      ];
    } else {
      env = {
        ...process.env,
        XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR || runtimeDir,
        PIPEWIRE_RUNTIME_DIR: process.env.PIPEWIRE_RUNTIME_DIR || runtimeDir,
      };
    }

    try {
      const child = spawn(cmd, args, {
        stdio: 'ignore',
        ...(env ? { env } : {}),
      });
      child.on('error', () => {
        // Fire-and-forget acoustic cue
      });
      child.unref?.();
    } catch {
      // Ignore spawn failure
    }
  }

  private async injectViaWayland(text: string): Promise<boolean> {
    if (this.platform !== 'linux') return false;

    const wtypeBin = findBinary(['/usr/bin/wtype', '/usr/local/bin/wtype'], 'wtype');
    if (wtypeBin) {
      try {
        const kidUid = resolveKidUid();
        const runtimeDir = `/run/user/${kidUid}`;
        const waylandDisplay = detectWaylandDisplay(runtimeDir);
        const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
        const runuserBin = findBinary(['/usr/sbin/runuser', '/sbin/runuser', '/usr/bin/runuser'], 'runuser');

        if (isRoot && runuserBin && existsSync(runtimeDir)) {
          await execFileAsync(
            runuserBin,
            [
              '-u',
              'kid',
              '--',
              'env',
              `XDG_RUNTIME_DIR=${runtimeDir}`,
              `WAYLAND_DISPLAY=${waylandDisplay}`,
              wtypeBin,
              '--',
              text,
            ],
            { timeout: 6_000 }
          );
        } else {
          await execFileAsync(wtypeBin, ['--', text], {
            timeout: 6_000,
            env: {
              ...process.env,
              XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR || runtimeDir,
              WAYLAND_DISPLAY: process.env.WAYLAND_DISPLAY || waylandDisplay,
            },
          });
        }
        return true;
      } catch {
        invalidateWaylandDisplayCache(`/run/user/${resolveKidUid()}`);
        // Fall through to /dev/uinput python3 virtual keyboard fallback
      }
    }

    // Fallback: inline python3 /dev/uinput virtual keyboard typer (printable ASCII)
    const python3Bin = findBinary(['/usr/bin/python3', '/usr/local/bin/python3'], 'python3');
    if (!python3Bin || !existsSync('/dev/uinput')) return false;

    return new Promise<boolean>((resolve) => {
      const child = spawn(python3Bin, ['-c', UINPUT_TYPER_PY], {
        stdio: ['pipe', 'ignore', 'ignore'],
      });
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve(false);
      }, 8_000);

      child.on('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve(code === 0);
      });

      child.stdin?.write(text, 'utf8');
      child.stdin?.end();
    });
  }

  private attachLinuxEvdevListeners(): void {
    this.detachEvdevListeners();

    // Use a single lightweight Python select() watcher instead of Node fs.createReadStream
    // so blocking character-device reads on /dev/input/event* NEVER saturate libuv's threadpool.
    // Rescans /proc/bus/input/devices every 10.0s for hot-plugged USB/uinput keyboards while
    // keeping idle CPU at ~0% and preserving <1ms blocking wakeup latency on attached keyboards.
    const python3Bin = findBinary(['/usr/bin/python3', '/usr/local/bin/python3'], 'python3');
    if (!python3Bin) return;

    const watcherPy = [
      'import os, re, select, struct, sys, time',
      'FMT = "llHHi"',
      'SZ = struct.calcsize(FMT)',
      'fds = {}',
      'def discover_kbd_paths():',
      '  paths = set()',
      '  try:',
      '    with open("/proc/bus/input/devices", "r", encoding="utf-8", errors="ignore") as f:',
      '      text = f.read()',
      '    for block in re.split(r"\\n\\n+", text):',
      '      if "xploreos-dictation-kbd" in block:',
      '        continue',
      '      h_m = re.search(r"^H: Handlers=(.*)$", block, re.M)',
      '      if not h_m:',
      '        continue',
      '      handlers = h_m.group(1)',
      '      if re.search(r"\\bmouse\\d*\\b", handlers) and not re.search(r"\\bkbd\\b", handlers):',
      '        continue',
      '      if not re.search(r"\\bkbd\\b", handlers):',
      '        continue',
      '      e_m = re.search(r"\\b(event\\d+)\\b", handlers)',
      '      if e_m:',
      '        paths.add("/dev/input/" + e_m.group(1))',
      '  except Exception:',
      '    pass',
      '  return paths',
      'def sync_devices():',
      '  wanted = discover_kbd_paths()',
      '  for p in list(fds.keys()):',
      '    if p not in wanted:',
      '      try:',
      '        os.close(fds.pop(p))',
      '      except Exception:',
      '        fds.pop(p, None)',
      '  for p in wanted:',
      '    if p not in fds:',
      '      try:',
      '        fds[p] = os.open(p, os.O_RDONLY | os.O_NONBLOCK)',
      '      except Exception:',
      '        pass',
      'sync_devices()',
      'last_scan = time.monotonic()',
      'while True:',
      '  now = time.monotonic()',
      '  if now - last_scan >= 10.0:',
      '    sync_devices()',
      '    last_scan = now',
      '  fd_list = list(fds.values())',
      '  if not fd_list:',
      '    time.sleep(10.0)',
      '    continue',
      '  try:',
      '    r, _, _ = select.select(fd_list, [], [], 10.0)',
      '  except Exception:',
      '    sync_devices()',
      '    time.sleep(0.2)',
      '    continue',
      '  for fd in r:',
      '    try:',
      '      data = os.read(fd, SZ * 32)',
      '      if not data:',
      '        raise OSError("eof")',
      '      for off in range(0, len(data) - (len(data) % SZ), SZ):',
      '        _, _, typ, code, val = struct.unpack_from(FMT, data, off)',
      '        if typ == 1:',
      '          sys.stdout.write(f"{code} {val}\\n")',
      '      sys.stdout.flush()',
      '    except BlockingIOError:',
      '      pass',
      '    except Exception:',
      '      for k, v in list(fds.items()):',
      '        if v == fd:',
      '          fds.pop(k, None)',
      '      try:',
      '        os.close(fd)',
      '      except Exception:',
      '        pass',
    ].join('\n');

    try {
      const child = spawn(python3Bin, ['-u', '-c', watcherPy], {
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      this.evdevProc = child;
      let lineBuf = '';
      child.stdout?.on('data', (chunk: Buffer | string) => {
        lineBuf += chunk.toString('utf8');
        let idx = lineBuf.indexOf('\n');
        while (idx !== -1) {
          const line = lineBuf.slice(0, idx).trim();
          lineBuf = lineBuf.slice(idx + 1);
          if (line) {
            const [codeStr, valStr] = line.split(/\s+/);
            const code = Number(codeStr);
            const val = Number(valStr);
            if (Number.isInteger(code) && Number.isInteger(val)) {
              this.handleEvdevKeyEvent(code, val);
            }
          }
          idx = lineBuf.indexOf('\n');
        }
      });
      child.on('error', () => {
        if (this.evdevProc === child) this.evdevProc = null;
      });
      child.on('exit', () => {
        if (this.evdevProc === child) this.evdevProc = null;
      });
    } catch {
      this.evdevProc = null;
    }
  }

  private detachEvdevListeners(): void {
    if (this.evdevProc) {
      try {
        this.evdevProc.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.evdevProc = null;
    }
  }

  /**
   * Ensures the PipeWire default audio source and HDA PCH internal mic
   * are unmuted with healthy capture gain. Runs on boot and lazily before recording (cached 30s)
   * so there is ZERO idle subprocess churn.
   */
  private async ensureMacMicUnmuted(force = false): Promise<void> {
    if (this.platform !== 'linux' || process.platform !== 'linux') return;
    const now = Date.now();
    if (!force && now - this.lastMicHealthCheckAtMs < MIC_HEALTH_CACHE_MS) return;
    this.lastMicHealthCheckAtMs = now;

    const wpctlBin = findBinary(['/usr/bin/wpctl', '/usr/local/bin/wpctl'], 'wpctl');
    const runuserBin = findBinary(['/usr/sbin/runuser', '/sbin/runuser', '/usr/bin/runuser'], 'runuser');
    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
    const kidUid = resolveKidUid();
    const runtimeDir = `/run/user/${kidUid}`;

    const runKidCmd = async (bin: string, binArgs: string[]): Promise<string> => {
      if (isRoot && runuserBin && existsSync(runtimeDir)) {
        const { stdout } = await execFileAsync(
          runuserBin,
          [
            '-u',
            'kid',
            '--',
            'env',
            `XDG_RUNTIME_DIR=${runtimeDir}`,
            `PIPEWIRE_RUNTIME_DIR=${runtimeDir}`,
            bin,
            ...binArgs,
          ],
          { timeout: 1_500 }
        );
        return stdout;
      }
      const { stdout } = await execFileAsync(bin, binArgs, {
        timeout: 1_500,
        env: {
          ...process.env,
          XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR || runtimeDir,
          PIPEWIRE_RUNTIME_DIR: process.env.PIPEWIRE_RUNTIME_DIR || runtimeDir,
        },
      });
      return stdout;
    };

    if (wpctlBin && existsSync(runtimeDir)) {
      try {
        const volOut = await runKidCmd(wpctlBin, ['get-volume', '@DEFAULT_AUDIO_SOURCE@']);
        const muted = /\[MUTED\]/i.test(volOut);
        const match = /Volume:\s*([0-9.]+)/i.exec(volOut);
        const vol = match ? Number.parseFloat(match[1]) : 1;
        if (muted) {
          await runKidCmd(wpctlBin, ['set-mute', '@DEFAULT_AUDIO_SOURCE@', '0']).catch(() => {});
        }
        if (!Number.isFinite(vol) || vol < 0.75) {
          await runKidCmd(wpctlBin, ['set-volume', '@DEFAULT_AUDIO_SOURCE@', '1.0']).catch(() => {});
        }
      } catch {
        // PipeWire may still be starting during early boot
      }
    }

    if (force) {
      // Keep Cirrus Logic CS4208 HDA codec awake so push-to-talk captures never hit a wakeup DC pop
      await fs.writeFile('/sys/module/snd_hda_intel/parameters/power_save', '0\n').catch(() => {});
      await fs.writeFile('/sys/module/snd_hda_intel/parameters/power_save_controller', 'N\n').catch(() => {});
      try {
        const cardsText = await fs.readFile('/proc/asound/cards', 'utf8');
        const pchCard = parseAlsaPchCardIndex(cardsText);
        const amixerBin = findBinary(['/usr/bin/amixer', '/usr/local/bin/amixer'], 'amixer');
        if (pchCard !== null && amixerBin) {
          await execFileAsync(amixerBin, ['-c', String(pchCard), 'sset', 'Capture', 'cap'], {
            timeout: 1_500,
          }).catch(() => {});
          // 85% (~+3dB) gives clear speech pickup on laptop internal mics without +12dB preamp clipping
          await execFileAsync(amixerBin, ['-c', String(pchCard), 'sset', 'Capture', '85%'], {
            timeout: 1_500,
          }).catch(() => {});
        }
      } catch {
        // Ignore on devices without ALSA PCH mixer
      }
    }
  }

  private async pollCaptureWavTail(sessionId: number): Promise<void> {
    if (this.tailPollInFlight || !this.captureWavPath) return;
    if (this.activeSessionId !== sessionId || this.state.status !== 'listening') return;
    this.tailPollInFlight = true;
    const wavPath = this.captureWavPath;
    try {
      const fh = await fs.open(wavPath, 'r');
      try {
        const stat = await fh.stat();
        const pcmBytes = Math.max(0, stat.size - 44);
        if (pcmBytes >= 64) {
          const readLen = Math.min(3840, Math.floor(pcmBytes / 2) * 2); // last ~120ms of 16kHz s16le
          const buf = Buffer.allocUnsafe(readLen);
          const { bytesRead } = await fh.read(buf, 0, readLen, stat.size - readLen);
          if (bytesRead >= 2 && this.activeSessionId === sessionId && this.state.status === 'listening') {
            const slice = buf.subarray(0, Math.floor(bytesRead / 2) * 2);
            const rawRms = computePcm16RawRms(slice);
            const displayLevel = computePcm16Rms(slice);
            this.latestRms = displayLevel;
            if (rawRms > this.sessionPeakRms) this.sessionPeakRms = rawRms;
          }
        }
      } finally {
        await fh.close();
      }
    } catch {
      // File may not exist for the first ~40ms before pw-record creates it
    } finally {
      this.tailPollInFlight = false;
    }

    if (this.activeSessionId !== sessionId || this.state.status !== 'listening') return;
    const elapsedMs = Date.now() - this.pressStartedAtMs;
    const isSilent = elapsedMs >= SILENT_WARNING_DELAY_MS && this.sessionPeakRms < SILENT_RMS_THRESHOLD;
    this.state.level = this.latestRms;
    this.state.peakRms = Number(this.sessionPeakRms.toFixed(4));
    this.state.silentWarning = isSilent;
    this.emitState();
  }

  private cleanupCaptureWavFile(): void {
    const p = this.captureWavPath;
    this.captureWavPath = null;
    if (p) {
      void fs.unlink(p).catch(() => {});
    }
  }

  private spawnLinuxAudioCapture(sessionId: number): void {
    const pwRecord = findBinary(['/usr/bin/pw-record', '/usr/local/bin/pw-record'], 'pw-record');
    const arecord = findBinary(['/usr/bin/arecord', '/usr/local/bin/arecord'], 'arecord');
    const runuserBin = findBinary(['/usr/sbin/runuser', '/sbin/runuser', '/usr/bin/runuser'], 'runuser');
    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
    const kidUid = resolveKidUid();
    const runtimeDir = `/run/user/${kidUid}`;
    const wavPath = path.join(os.tmpdir(), `xploreos-rec-${crypto.randomUUID()}.wav`);

    const spec = buildLinuxAudioCaptureCommand({
      pwRecord,
      arecord,
      runuserBin,
      isRoot,
      runtimeDir,
      runtimeDirExists: existsSync(runtimeDir),
      wavPath,
      sampleRate: PCM_SAMPLE_RATE,
      channels: PCM_CHANNELS,
    });
    if (!spec) return;

    this.captureWavPath = wavPath;
    const proc = spawn(spec.command, spec.args, { stdio: ['ignore', 'ignore', 'pipe'] });
    this.captureProc = proc;

    let stderrBuf = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      if (stderrBuf.length < 512) {
        stderrBuf += chunk.toString('utf8');
      }
    });

    proc.on('error', (err) => {
      if (this.activeSessionId === sessionId) {
        console.warn('[xploreos-dictation] Audio capture spawn error:', err.message);
      }
      if (this.captureProc === proc) this.captureProc = null;
    });

    proc.on('close', (code) => {
      if (this.activeSessionId === sessionId && code !== 0 && code !== null && stderrBuf.trim()) {
        console.warn(`[xploreos-dictation] Audio capture exited code=${code}: ${stderrBuf.trim()}`);
      }
      if (this.captureProc === proc) this.captureProc = null;
    });
  }

  private killCaptureProcess(): void {
    const proc = this.captureProc;
    this.captureProc = null;
    if (!proc) return;
    proc.stdout?.destroy();
    if (proc.exitCode === null && !proc.killed) {
      try {
        // SIGTERM first so runuser cleanly forwards termination to pw-record
        proc.kill('SIGTERM');
      } catch {
        // ignore
      }
      const forceKill = setTimeout(() => {
        if (proc.exitCode === null) {
          try {
            proc.kill('SIGKILL');
          } catch {
            // ignore
          }
        }
      }, 250);
      forceKill.unref?.();
      proc.once('close', () => clearTimeout(forceKill));
    }
  }

  private async stopCaptureProcessGracefully(): Promise<void> {
    const proc = this.captureProc;
    this.captureProc = null;
    if (!proc || proc.exitCode !== null || proc.killed) return;

    await new Promise<void>((resolve) => {
      const killTimer = setTimeout(() => {
        proc.stdout?.destroy();
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve();
      }, 650);

      proc.once('close', () => {
        clearTimeout(killTimer);
        resolve();
      });

      try {
        proc.kill('SIGTERM');
      } catch {
        clearTimeout(killTimer);
        resolve();
      }
    });
  }

  private async detectSttEngine(): Promise<DetectedSttEngine> {
    if (this.transcribeWavOverride) {
      return { engine: 'whisper-cpp', ready: true, detail: 'override' };
    }

    if (this.detectedEngine?.ready) {
      return this.detectedEngine;
    }

    if (this.platform !== 'linux') {
      return { engine: 'mock', ready: true, detail: 'non-linux-dev-mock' };
    }

    const cacheKey = `${this.platform}:${this.sttModelDir}`;
    const memoized = memoizedSttEngines.get(cacheKey);
    if (memoized?.ready) {
      return memoized;
    }

    const rememberReady = (found: DetectedSttEngine): DetectedSttEngine => {
      if (found.ready) {
        memoizedSttEngines.set(cacheKey, found);
      }
      return found;
    };

    // 1. whisper-cli / whisper-cpp
    const whisperBin =
      findBinary(
        [
          '/usr/local/bin/whisper-cli',
          '/usr/bin/whisper-cli',
          '/opt/xploreos/bin/whisper-cli',
          '/usr/local/bin/whisper-cpp',
          '/usr/bin/whisper-cpp',
        ],
        'whisper-cli'
      ) ?? findBinary([], 'whisper-cpp');

    if (whisperBin) {
      const modelCandidates = [
        path.join(this.sttModelDir, 'ggml-base.en-q5_1.bin'),
        path.join(this.sttModelDir, 'ggml-tiny.en-q5_1.bin'),
        path.join(this.sttModelDir, 'ggml-base.en.bin'),
        path.join(this.sttModelDir, 'ggml-tiny.en.bin'),
      ];
      const modelPath = modelCandidates.find((m) => existsSync(m));
      if (modelPath) {
        return rememberReady({
          engine: 'whisper-cpp',
          ready: true,
          binPath: whisperBin,
          modelPath,
        });
      }
    }

    // 2. sherpa-onnx-offline
    const sherpaBin = findBinary(
      [
        '/usr/local/bin/sherpa-onnx-offline',
        '/usr/bin/sherpa-onnx-offline',
        path.join(this.sttModelDir, 'sherpa-onnx-offline'),
      ],
      'sherpa-onnx-offline'
    );
    if (sherpaBin && existsSync(this.sttModelDir)) {
      const files = readdirSync(this.sttModelDir);
      const hasTokens = files.some((f) => /tokens\.txt$/i.test(f));
      if (hasTokens) {
        return rememberReady({
          engine: 'sherpa-onnx',
          ready: true,
          binPath: sherpaBin,
          sherpaModelDir: this.sttModelDir,
        });
      }
    }

    // 3. python3 with faster_whisper or whisper
    const python3Bin = findBinary(['/usr/bin/python3', '/usr/local/bin/python3'], 'python3');
    if (python3Bin) {
      for (const mod of ['faster_whisper', 'whisper'] as const) {
        try {
          await execFileAsync(python3Bin, ['-c', `import ${mod}`], { timeout: 3_000 });
          return rememberReady({
            engine: 'faster-whisper',
            ready: true,
            binPath: python3Bin,
            pythonModule: mod,
          });
        } catch {
          // Try next python module
        }
      }
    }

    // 4. Clean descriptive fallback when Linux STT binaries/models are not installed yet
    return {
      engine: 'mock',
      ready: false,
      detail: `Offline STT engine not installed (expected whisper-cli + model in ${this.sttModelDir})`,
    };
  }

  private async convertTo16kMonoWav(inPath: string, outWavPath: string): Promise<void> {
    const ffmpegBin = findBinary(['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg'], 'ffmpeg');
    if (!ffmpegBin) {
      throw new Error('ffmpeg is required to transcode uploaded audio to 16kHz mono WAV');
    }
    await execFileAsync(
      ffmpegBin,
      ['-y', '-i', inPath, '-ar', String(PCM_SAMPLE_RATE), '-ac', String(PCM_CHANNELS), '-c:a', 'pcm_s16le', outWavPath],
      { timeout: 15_000 }
    );
  }

  private async runSttOnWav(wavPath: string, engineInfo: DetectedSttEngine): Promise<string> {
    if (this.transcribeWavOverride) {
      return this.transcribeWavOverride(wavPath);
    }

    const sttThreads = resolveSttThreads();

    if (engineInfo.engine === 'whisper-cpp' && engineInfo.binPath && engineInfo.modelPath) {
      const whisperArgs = [
        '-m',
        engineInfo.modelPath,
        '-t',
        String(sttThreads),
        '--no-timestamps',
        '-nt',
        '-l',
        'en',
        '-f',
        wavPath,
      ];
      const execSpec = wrapLinuxNice(engineInfo.binPath, whisperArgs, this.platform);
      const { stdout } = await execFileAsync(execSpec.command, execSpec.args, { timeout: 30_000 });
      return stdout;
    }

    if (engineInfo.engine === 'sherpa-onnx' && engineInfo.binPath && engineInfo.sherpaModelDir) {
      const files = existsSync(engineInfo.sherpaModelDir) ? readdirSync(engineInfo.sherpaModelDir) : [];
      const args = buildSherpaOnnxArgs(engineInfo.sherpaModelDir, files, wavPath, sttThreads);
      const execSpec = wrapLinuxNice(engineInfo.binPath, args, this.platform);
      const { stdout, stderr } = await execFileAsync(execSpec.command, execSpec.args, { timeout: 30_000 });
      const combined = `${stdout}\n${stderr}`;
      for (const rawLine of combined.split(/\r?\n/)) {
        const trimmed = rawLine.trim();
        if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
          try {
            const parsed = JSON.parse(trimmed) as { text?: unknown };
            if (typeof parsed.text === 'string' && parsed.text.trim()) {
              return parsed.text.trim();
            }
          } catch {
            // Try next line
          }
        }
      }
      const jsonMatch = /"text"\s*:\s*"((?:\\.|[^"\\])*)"/.exec(combined);
      if (jsonMatch) {
        try {
          return JSON.parse(`"${jsonMatch[1]}"`).trim();
        } catch {
          return jsonMatch[1].trim();
        }
      }
      return stdout.trim();
    }

    if (engineInfo.engine === 'faster-whisper' && engineInfo.binPath) {
      const pyScript =
        engineInfo.pythonModule === 'faster_whisper'
          ? `import sys; from faster_whisper import WhisperModel; m = WhisperModel('base.en', compute_type='int8'); segs, _ = m.transcribe(sys.argv[1]); print(' '.join(s.text.strip() for s in segs))`
          : `import sys, whisper; m = whisper.load_model('base.en'); print(m.transcribe(sys.argv[1]).get('text', '').strip())`;
      const { stdout } = await execFileAsync(engineInfo.binPath, ['-c', pyScript, wavPath], {
        timeout: 45_000,
      });
      return stdout;
    }

    if (this.platform !== 'linux') {
      return 'Hello Compass, tell me a space story!';
    }

    throw new Error(
      engineInfo.detail ?? 'Offline STT engine unavailable on this appliance'
    );
  }

  private clearTimers(): void {
    if (this.levelTimer) {
      clearInterval(this.levelTimer);
      this.levelTimer = null;
    }
    if (this.maxDurationTimer) {
      clearTimeout(this.maxDurationTimer);
      this.maxDurationTimer = null;
    }
    this.clearResetTimer();
  }

  private clearResetTimer(): void {
    if (this.resetToIdleTimer) {
      clearTimeout(this.resetToIdleTimer);
      this.resetToIdleTimer = null;
    }
  }

  private scheduleResetToIdle(delayMs = INJECTED_RESET_DELAY_MS): void {
    this.clearResetTimer();
    this.resetToIdleTimer = setTimeout(() => {
      if (this.state.status === 'injected' || this.state.status === 'error') {
        this.state.status = 'idle';
        this.state.level = 0;
        this.state.silentWarning = false;
        this.emitState();
      }
    }, delayMs);
    this.resetToIdleTimer.unref?.();
  }

  private emitState(): void {
    this.broadcastShellEvent({
      type: 'DICTATION_STATE',
      dictation: this.getState(),
    });
  }
}

function extensionForMime(mimeType?: string): string {
  const lower = (mimeType ?? '').toLowerCase();
  if (lower.includes('webm')) return '.webm';
  if (lower.includes('ogg')) return '.ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return '.m4a';
  if (lower.includes('mpeg') || lower.includes('mp3')) return '.mp3';
  return '.wav';
}
