export interface RuntimeCapabilities {
  isWebDemo: boolean;
  isMockCompass: boolean;
  hasPtyTerminal: boolean;
  hasNativeFlatpak: boolean;
  hasHardwareThermals: boolean;
  hasTailscale: boolean;
  hasLiveGrokbotCli: boolean;
}

export const APPLIANCE_CAPABILITIES: Readonly<RuntimeCapabilities> = Object.freeze({
  isWebDemo: false,
  isMockCompass: false,
  hasPtyTerminal: true,
  hasNativeFlatpak: true,
  hasHardwareThermals: true,
  hasTailscale: true,
  hasLiveGrokbotCli: true,
});

export const WEB_DEMO_CAPABILITIES: Readonly<RuntimeCapabilities> = Object.freeze({
  isWebDemo: true,
  isMockCompass: true,
  hasPtyTerminal: false,
  hasNativeFlatpak: false,
  hasHardwareThermals: false,
  hasTailscale: false,
  hasLiveGrokbotCli: false,
});

declare global {
  // Compile-time Vite define or runtime flag injected by @xploreos/web-demo
  // eslint-disable-next-line no-var
  var __XPLOREOS_WEB_DEMO__: boolean | undefined;
}

export function isWebDemoRuntime(): boolean {
  if (typeof globalThis !== 'undefined' && globalThis.__XPLOREOS_WEB_DEMO__ === true) {
    return true;
  }
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> })?.env;
    if (metaEnv && (metaEnv.VITE_WEB_DEMO === '1' || metaEnv.VITE_WEB_DEMO === 'true')) {
      return true;
    }
  } catch {
    // Node/CommonJS environment without import.meta.env
  }
  return false;
}

export function getDefaultCapabilities(): RuntimeCapabilities {
  return isWebDemoRuntime() ? { ...WEB_DEMO_CAPABILITIES } : { ...APPLIANCE_CAPABILITIES };
}
