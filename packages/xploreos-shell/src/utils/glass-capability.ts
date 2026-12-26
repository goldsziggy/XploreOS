export type GlassBlurMode = 'auto' | 'on' | 'off';

export const GLASS_BLUR_STORAGE_KEY = 'xploreos:glassBlurMode';

export const LOW_SPEC_RENDERER_RE =
  /llvmpipe|softpipe|swiftshader|lavapipe|microsoft basic render|vmware|virtualbox|vboxvideo|virtio|gdi generic|hd graphics\s*(2000|2500|3000|400\b|405\b|500\b|505\b)|gma\s*\d+|mali-400|videocore\s*iv/i;

export interface GlassCapabilitySignals {
  renderer?: string | null;
  hardwareConcurrency?: number | null;
  deviceMemoryGb?: number | null;
  memoryTotalMb?: number | null;
  cpuTempC?: number | null;
  prefersReducedTransparency?: boolean;
}

export function readStoredGlassBlurMode(): GlassBlurMode {
  try {
    if (typeof localStorage === 'undefined') return 'auto';
    const raw = localStorage.getItem(GLASS_BLUR_STORAGE_KEY);
    if (raw === 'auto' || raw === 'on' || raw === 'off') return raw;
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

export function writeStoredGlassBlurMode(mode: GlassBlurMode): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GLASS_BLUR_STORAGE_KEY, mode);
    }
  } catch {
    // ignore storage errors
  }
}

let cachedWebGlRenderer: string | null = null;

export function probeWebGlRendererOnce(): string {
  if (cachedWebGlRenderer !== null) return cachedWebGlRenderer;
  if (typeof document === 'undefined') return '';
  let renderer = '';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const gl = (canvas.getContext('webgl', { powerPreference: 'low-power' }) ||
      canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const raw = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      renderer = typeof raw === 'string' ? raw : '';
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    renderer = '';
  }
  cachedWebGlRenderer = renderer;
  return renderer;
}

export function isLowSpecForGlass(signals: GlassCapabilitySignals = {}): boolean {
  const {
    renderer,
    hardwareConcurrency,
    deviceMemoryGb,
    memoryTotalMb,
    cpuTempC,
    prefersReducedTransparency,
  } = signals;
  if (prefersReducedTransparency === true) return true;
  if (typeof renderer === 'string' && LOW_SPEC_RENDERER_RE.test(renderer)) return true;
  if (typeof hardwareConcurrency === 'number' && hardwareConcurrency > 0 && hardwareConcurrency <= 2) return true;
  if (
    (typeof memoryTotalMb === 'number' && memoryTotalMb > 0 && memoryTotalMb <= 4608) ||
    (typeof memoryTotalMb !== 'number' &&
      typeof deviceMemoryGb === 'number' &&
      deviceMemoryGb > 0 &&
      deviceMemoryGb <= 4)
  ) {
    return true;
  }
  if (typeof cpuTempC === 'number' && cpuTempC >= 88) return true;
  return false;
}

export function shouldReduceTransparency(mode: GlassBlurMode, signals: GlassCapabilitySignals = {}): boolean {
  if (mode === 'off') return true;
  if (mode === 'on') return false;
  return isLowSpecForGlass(signals);
}

export function collectBrowserGlassSignals(telemetry?: {
  memoryTotalMb?: number | null;
  cpuTempC?: number | null;
  thermal?: { cpuTempC?: number | null } | null;
} | null): GlassCapabilitySignals {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined;
  const prefersReduced =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-transparency: reduce)').matches
      : false;
  return {
    renderer: probeWebGlRendererOnce(),
    hardwareConcurrency: nav?.hardwareConcurrency ?? null,
    deviceMemoryGb: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null,
    memoryTotalMb: typeof telemetry?.memoryTotalMb === 'number' ? telemetry.memoryTotalMb : undefined,
    cpuTempC: telemetry?.thermal?.cpuTempC ?? telemetry?.cpuTempC ?? null,
    prefersReducedTransparency: prefersReduced,
  };
}
