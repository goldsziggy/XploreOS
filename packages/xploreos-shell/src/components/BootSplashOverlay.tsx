import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface BootSplashOverlayProps {
  ready: boolean;
  replay?: boolean;
  muted?: boolean;
  volumePercent?: number;
  onFinished: () => void;
}

export const BOOT_SESSION_KEY = 'xploreos-booted';

const BOOT_VIDEO_URL = '/assets/branding/xploreos-xbox-boot.webm';
const BOOT_AUDIO_URL = '/assets/sfx/xbox-boot-startup.ogg';
const BOOT_LOCKUP_URL = '/assets/branding/xploreos-lockup-dark.svg';

const SKIP_UNLOCK_MS = 800;
const HERO_LOCK_IN_MS = 2800;
const VIDEO_STALL_FALLBACK_MS = 1800;
const MAX_FAILSAFE_MS = 11500;
const DISSOLVE_MS = 360;
const AUDIO_FADE_MS = 220;

const CONSOLE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

export function shouldShowColdBootSplash(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(BOOT_SESSION_KEY) !== '1';
  } catch {
    return true;
  }
}

function computeGain(muted?: boolean, volumePercent?: number): number {
  if (muted) return 0;
  const pct =
    typeof volumePercent === 'number' && Number.isFinite(volumePercent)
      ? Math.max(0, Math.min(100, volumePercent))
      : 75;
  if (pct <= 0) return 0;
  return Math.max(0.05, Math.min(1, pct / 100));
}

const FALLBACK_KEYFRAMES = `
@keyframes xploreos-boot-core {
  0% { opacity: 0; transform: scale(0.16); }
  22% { opacity: 1; transform: scale(1.12); }
  48% { opacity: 0.92; transform: scale(0.96); }
  100% { opacity: 0.45; transform: scale(1.06); }
}
@keyframes xploreos-boot-orbit {
  0% { opacity: 0; transform: perspective(720px) rotateX(68deg) rotateZ(-140deg) scale(0.42); }
  28% { opacity: 1; transform: perspective(720px) rotateX(68deg) rotateZ(-42deg) scale(1.04); }
  66% { opacity: 0.95; transform: perspective(720px) rotateX(68deg) rotateZ(-22deg) scale(1); }
  100% { opacity: 0.25; transform: perspective(720px) rotateX(68deg) rotateZ(-14deg) scale(1.08); }
}
@keyframes xploreos-boot-flare {
  0% { opacity: 0; transform: scaleX(0.08) scaleY(0.35); }
  38% { opacity: 0; transform: scaleX(0.12) scaleY(0.45); }
  56% { opacity: 0.96; transform: scaleX(1.3) scaleY(1.05); }
  78% { opacity: 0.34; transform: scaleX(0.72) scaleY(0.7); }
  100% { opacity: 0; transform: scaleX(0.45) scaleY(0.5); }
}
@keyframes xploreos-boot-lockup {
  0% { opacity: 0; transform: translate3d(0, 14px, 0) scale(0.86); }
  46% { opacity: 0; transform: translate3d(0, 14px, 0) scale(0.86); }
  76% { opacity: 1; transform: translate3d(0, 0, 0) scale(1.015); }
  100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
}
`;

export function BootSplashOverlay(props: BootSplashOverlayProps): JSX.Element {
  const { ready, replay = false, muted = false, volumePercent = 75, onFinished } = props;

  const [useFallback, setUseFallback] = useState(false);
  const [canSkip, setCanSkip] = useState(false);
  const [exiting, setExiting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  const mountedAtRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : Date.now());
  const unmountedRef = useRef(false);
  const readyRef = useRef(ready);
  const replayRef = useRef(replay);
  const mutedRef = useRef(muted);
  const volumeRef = useRef(volumePercent);
  const onFinishedRef = useRef(onFinished);

  const useFallbackRef = useRef(false);
  const canSkipRef = useRef(false);
  const minBeatElapsedRef = useRef(false);
  const beatLandedRef = useRef(false);
  const exitingRef = useRef(false);

  const timersRef = useRef<{
    skip: ReturnType<typeof setTimeout> | null;
    hero: ReturnType<typeof setTimeout> | null;
    stall: ReturnType<typeof setTimeout> | null;
    failsafe: ReturnType<typeof setTimeout> | null;
    dissolve: ReturnType<typeof setTimeout> | null;
    audioFade: ReturnType<typeof setInterval> | null;
  }>({
    skip: null,
    hero: null,
    stall: null,
    failsafe: null,
    dissolve: null,
    audioFade: null,
  });

  readyRef.current = ready;
  replayRef.current = replay;
  mutedRef.current = muted;
  volumeRef.current = volumePercent;
  onFinishedRef.current = onFinished;

  const fadeOutAudio = useCallback(() => {
    const ctx = audioCtxRef.current;
    const gainNode = gainNodeRef.current;
    if (ctx && gainNode && ctx.state === 'running') {
      try {
        const now = ctx.currentTime;
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setValueAtTime(Math.max(0.0001, gainNode.gain.value), now);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + AUDIO_FADE_MS / 1000);
      } catch {
        // Ignore ramp errors on closing AudioContext
      }
    }

    const audioEl = audioElRef.current;
    if (audioEl && !audioEl.paused && audioEl.volume > 0) {
      if (timersRef.current.audioFade !== null) {
        clearInterval(timersRef.current.audioFade);
      }
      const startVol = audioEl.volume;
      const steps = 6;
      let step = 0;
      timersRef.current.audioFade = setInterval(() => {
        step += 1;
        const nextVol = Math.max(0, startVol * (1 - step / steps));
        audioEl.volume = nextVol;
        if (step >= steps && timersRef.current.audioFade !== null) {
          clearInterval(timersRef.current.audioFade);
          timersRef.current.audioFade = null;
        }
      }, Math.floor(AUDIO_FADE_MS / steps));
    }
  }, []);

  const triggerDissolve = useCallback(() => {
    if (exitingRef.current || unmountedRef.current) return;
    exitingRef.current = true;
    setExiting(true);

    if (timersRef.current.hero !== null) {
      clearTimeout(timersRef.current.hero);
      timersRef.current.hero = null;
    }
    if (timersRef.current.stall !== null) {
      clearTimeout(timersRef.current.stall);
      timersRef.current.stall = null;
    }
    if (timersRef.current.failsafe !== null) {
      clearTimeout(timersRef.current.failsafe);
      timersRef.current.failsafe = null;
    }

    fadeOutAudio();

    if (!replayRef.current && typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(BOOT_SESSION_KEY, '1');
      } catch {
        // Ignore storage errors in restricted environments
      }
    }

    timersRef.current.dissolve = setTimeout(() => {
      timersRef.current.dissolve = null;
      if (!unmountedRef.current) {
        onFinishedRef.current();
      }
    }, DISSOLVE_MS);
  }, [fadeOutAudio]);

  const maybeDissolve = useCallback(() => {
    if (exitingRef.current || unmountedRef.current) return;
    if ((readyRef.current || replayRef.current) && beatLandedRef.current) {
      triggerDissolve();
    }
  }, [triggerDissolve]);

  const activateFallback = useCallback(() => {
    if (useFallbackRef.current || unmountedRef.current) return;
    useFallbackRef.current = true;
    setUseFallback(true);
    if (minBeatElapsedRef.current) {
      beatLandedRef.current = true;
      maybeDissolve();
    }
  }, [maybeDissolve]);

  // React immediately when `ready` or `replay` flips true after the hero beat has landed
  useEffect(() => {
    if (ready || replay) {
      maybeDissolve();
    }
  }, [ready, replay, maybeDissolve]);

  // Live-update active startup chime gain if mute/volume resolves mid-boot
  useEffect(() => {
    if (exitingRef.current) return;
    const targetGain = computeGain(muted, volumePercent);
    const ctx = audioCtxRef.current;
    const gainNode = gainNodeRef.current;
    if (ctx && gainNode && ctx.state === 'running') {
      try {
        gainNode.gain.setTargetAtTime(Math.max(0, targetGain), ctx.currentTime, 0.03);
      } catch {
        // Ignore live gain update failure
      }
    }
    const audioEl = audioElRef.current;
    if (audioEl) {
      audioEl.muted = Boolean(muted) || targetGain <= 0;
      audioEl.volume = targetGain;
    }
  }, [muted, volumePercent]);

  // One-shot mount lifecycle: playback, synced audio, skip handlers, failsafe & full teardown
  useEffect(() => {
    unmountedRef.current = false;
    mountedAtRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const abortController = new AbortController();

    const startHtmlAudioFallback = (offsetSec: number) => {
      if (unmountedRef.current || exitingRef.current) return;
      const gain = computeGain(mutedRef.current, volumeRef.current);
      if (gain <= 0 || typeof Audio === 'undefined') return;
      try {
        const audio = new Audio(BOOT_AUDIO_URL);
        audio.preload = 'auto';
        audio.muted = Boolean(mutedRef.current);
        audio.volume = gain;
        audioElRef.current = audio;
        if (offsetSec > 0.05) {
          try {
            audio.currentTime = offsetSec;
          } catch {
            // Ignore seek before metadata ready
          }
        }
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // Browser autoplay policy blocked audio — fail silently
          });
        }
      } catch {
        // Ignore HTMLAudioElement construction failures
      }
    };

    const startBootAudio = async () => {
      if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
      const initialGain = computeGain(mutedRef.current, volumeRef.current);
      if (initialGain <= 0) return;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      if (!AudioCtx) {
        startHtmlAudioFallback(0);
        return;
      }

      let ctx: AudioContext | null = null;
      try {
        ctx = new AudioCtx();
        audioCtxRef.current = ctx;

        const res = await fetch(BOOT_AUDIO_URL, {
          method: 'GET',
          signal: abortController.signal,
        });
        if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) {
          throw new Error('Boot audio unavailable');
        }

        const raw = await res.arrayBuffer();
        if (unmountedRef.current || exitingRef.current) return;

        const decoded = await ctx.decodeAudioData(raw.slice(0));
        if (unmountedRef.current || exitingRef.current) return;

        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        if (unmountedRef.current || exitingRef.current) return;

        const videoEl = videoRef.current;
        const elapsedSec =
          videoEl && !useFallbackRef.current && videoEl.currentTime > 0
            ? videoEl.currentTime
            : ((typeof performance !== 'undefined' ? performance.now() : Date.now()) -
                mountedAtRef.current) /
              1000;
        const offsetSec = Math.max(0, Math.min(elapsedSec, Math.max(0, decoded.duration - 0.15)));

        if (ctx.state !== 'running') {
          ctx.close().catch(() => {});
          if (audioCtxRef.current === ctx) audioCtxRef.current = null;
          startHtmlAudioFallback(offsetSec);
          return;
        }

        const liveGain = computeGain(mutedRef.current, volumeRef.current);
        if (liveGain <= 0) return;

        const source = ctx.createBufferSource();
        const gainNode = ctx.createGain();
        source.buffer = decoded;
        gainNode.gain.setValueAtTime(liveGain, ctx.currentTime);
        source.connect(gainNode);
        gainNode.connect(ctx.destination);
        source.onended = () => {
          if (sourceNodeRef.current === source) {
            sourceNodeRef.current = null;
          }
        };
        source.start(0, offsetSec);
        sourceNodeRef.current = source;
        gainNodeRef.current = gainNode;
      } catch (err) {
        if (abortController.signal.aborted || unmountedRef.current || exitingRef.current) return;
        if (ctx) {
          ctx.close().catch(() => {});
          if (audioCtxRef.current === ctx) audioCtxRef.current = null;
        }
        const elapsedSec =
          ((typeof performance !== 'undefined' ? performance.now() : Date.now()) -
            mountedAtRef.current) /
          1000;
        // Gracefully fall back to HTMLAudioElement if Web Audio decode/resume failed
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          startHtmlAudioFallback(Math.max(0, elapsedSec));
        }
      }
    };

    void startBootAudio();

    const videoEl = videoRef.current;
    if (videoEl) {
      if (!videoEl.getAttribute('src')) {
        videoEl.src = BOOT_VIDEO_URL;
      }
      const playPromise = videoEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          activateFallback();
        });
      }
    }

    timersRef.current.skip = setTimeout(() => {
      timersRef.current.skip = null;
      if (unmountedRef.current) return;
      canSkipRef.current = true;
      setCanSkip(true);
    }, SKIP_UNLOCK_MS);

    timersRef.current.stall = setTimeout(() => {
      timersRef.current.stall = null;
      if (unmountedRef.current || exitingRef.current || useFallbackRef.current) return;
      const v = videoRef.current;
      if (!v || (v.readyState < 2 && v.currentTime === 0)) {
        activateFallback();
      }
    }, VIDEO_STALL_FALLBACK_MS);

    timersRef.current.hero = setTimeout(() => {
      timersRef.current.hero = null;
      if (unmountedRef.current) return;
      minBeatElapsedRef.current = true;
      if (useFallbackRef.current) {
        beatLandedRef.current = true;
        maybeDissolve();
      }
    }, HERO_LOCK_IN_MS);

    timersRef.current.failsafe = setTimeout(() => {
      timersRef.current.failsafe = null;
      if (unmountedRef.current || exitingRef.current) return;
      beatLandedRef.current = true;
      triggerDissolve();
    }, MAX_FAILSAFE_MS);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!canSkipRef.current || exitingRef.current) return;
      if (
        event.key === ' ' ||
        event.code === 'Space' ||
        event.key === 'Enter' ||
        event.key === 'Escape'
      ) {
        event.preventDefault();
        event.stopPropagation();
        triggerDissolve();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      unmountedRef.current = true;
      abortController.abort();
      window.removeEventListener('keydown', handleKeyDown, true);

      const t = timersRef.current;
      if (t.skip !== null) clearTimeout(t.skip);
      if (t.hero !== null) clearTimeout(t.hero);
      if (t.stall !== null) clearTimeout(t.stall);
      if (t.failsafe !== null) clearTimeout(t.failsafe);
      if (t.dissolve !== null) clearTimeout(t.dissolve);
      if (t.audioFade !== null) clearInterval(t.audioFade);
      t.skip = null;
      t.hero = null;
      t.stall = null;
      t.failsafe = null;
      t.dissolve = null;
      t.audioFade = null;

      if (sourceNodeRef.current) {
        try {
          sourceNodeRef.current.onended = null;
          sourceNodeRef.current.stop();
        } catch {
          // Ignore already-stopped source
        }
        try {
          sourceNodeRef.current.disconnect();
        } catch {
          // Ignore disconnect error
        }
        sourceNodeRef.current = null;
      }

      if (gainNodeRef.current) {
        try {
          gainNodeRef.current.disconnect();
        } catch {
          // Ignore disconnect error
        }
        gainNodeRef.current = null;
      }

      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }

      if (audioElRef.current) {
        try {
          audioElRef.current.pause();
          audioElRef.current.removeAttribute('src');
          audioElRef.current.load();
        } catch {
          // Ignore media teardown error
        }
        audioElRef.current = null;
      }

      const v = videoRef.current;
      if (v) {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch {
          // Ignore video teardown error
        }
      }
    };
  }, [activateFallback, maybeDissolve, triggerDissolve]);

  const handleVideoEnded = useCallback(() => {
    beatLandedRef.current = true;
    maybeDissolve();
  }, [maybeDissolve]);

  const handlePointerSkip = useCallback(() => {
    if (!canSkipRef.current || exitingRef.current) return;
    triggerDissolve();
  }, [triggerDissolve]);

  return (
    <div
      role="presentation"
      aria-label="Starting XploreOS"
      aria-busy={!ready}
      onClick={handlePointerSkip}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: '#0E1117',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        cursor: canSkip ? 'pointer' : 'default',
        opacity: exiting ? 0 : 1,
        transform: exiting ? 'scale(1.04)' : 'scale(1)',
        transition: `transform ${DISSOLVE_MS}ms ${CONSOLE_EASE}, opacity ${DISSOLVE_MS}ms ${CONSOLE_EASE}`,
        willChange: 'transform, opacity',
        pointerEvents: exiting ? 'none' : 'auto',
        userSelect: 'none',
      }}
    >
      {!useFallback ? (
        <video
          ref={videoRef}
          src={BOOT_VIDEO_URL}
          autoPlay
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          controls={false}
          tabIndex={-1}
          onEnded={handleVideoEnded}
          onError={activateFallback}
          style={{
            width: '100vw',
            height: '100vh',
            objectFit: 'cover',
            objectPosition: 'center center',
            display: 'block',
            backgroundColor: '#0E1117',
            pointerEvents: 'none',
            WebkitMaskImage:
              'radial-gradient(ellipse 98% 98% at 50% 50%, #000 84%, rgba(0, 0, 0, 0.94) 94%, transparent 100%)',
            maskImage:
              'radial-gradient(ellipse 98% 98% at 50% 50%, #000 84%, rgba(0, 0, 0, 0.94) 94%, transparent 100%)',
          }}
        />
      ) : (
        <div
          style={{
            position: 'relative',
            width: 'min(84vw, 620px)',
            height: 'min(76vh, 480px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <style>{FALLBACK_KEYFRAMES}</style>

          {/* Beat 1: Ignition Core */}
          <div
            style={{
              position: 'absolute',
              width: 300,
              height: 300,
              borderRadius: '50%',
              background:
                'radial-gradient(circle, rgba(254, 243, 199, 0.72) 0%, rgba(56, 189, 248, 0.38) 38%, rgba(249, 115, 22, 0.16) 64%, rgba(14, 17, 23, 0) 76%)',
              animation: `xploreos-boot-core 2.2s ${CONSOLE_EASE} forwards`,
              willChange: 'transform, opacity',
            }}
          />

          {/* Beat 2: 3D Orbital Ring Sweep */}
          <svg
            viewBox="0 0 360 360"
            fill="none"
            aria-hidden="true"
            style={{
              position: 'absolute',
              width: 'min(70vw, 380px)',
              height: 'min(70vw, 380px)',
              animation: `xploreos-boot-orbit 2.1s ${CONSOLE_EASE} forwards`,
              willChange: 'transform, opacity',
            }}
          >
            <defs>
              <linearGradient id="xploreos-boot-ring-grad" x1="20" y1="260" x2="340" y2="90" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="48%" stopColor="#BAE6FD" />
                <stop offset="72%" stopColor="#FDE68A" />
                <stop offset="100%" stopColor="#F97316" />
              </linearGradient>
            </defs>
            <circle
              cx="180"
              cy="180"
              r="142"
              stroke="url(#xploreos-boot-ring-grad)"
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray="680 240"
            />
            <circle cx="318" cy="146" r="8" fill="#FFFBEB" />
          </svg>

          {/* Beat 3: Starburst Anamorphic Flare */}
          <div
            style={{
              position: 'absolute',
              width: 'min(80vw, 520px)',
              height: 4,
              borderRadius: 999,
              background:
                'linear-gradient(90deg, rgba(56, 189, 248, 0) 0%, rgba(186, 230, 253, 0.92) 34%, rgba(255, 251, 235, 1) 50%, rgba(251, 191, 36, 0.92) 66%, rgba(249, 115, 22, 0) 100%)',
              boxShadow: '0 0 28px 6px rgba(251, 191, 36, 0.45)',
              animation: `xploreos-boot-flare 2.1s ${CONSOLE_EASE} forwards`,
              willChange: 'transform, opacity',
            }}
          />

          {/* Beat 4: XploreOS + EXPLORE · EXPERIENCE · ENJOY Lockup Reveal */}
          <img
            src={BOOT_LOCKUP_URL}
            alt="XploreOS — EXPLORE · EXPERIENCE · ENJOY"
            draggable={false}
            style={{
              position: 'relative',
              width: 'min(74vw, 440px)',
              height: 'auto',
              display: 'block',
              animation: `xploreos-boot-lockup 2.3s ${CONSOLE_EASE} forwards`,
              willChange: 'transform, opacity',
            }}
          />
        </div>
      )}

      {/* Subtle low-opacity skip hint unlocked after 800ms */}
      <div
        aria-hidden={!canSkip || exiting}
        style={{
          position: 'fixed',
          right: 24,
          bottom: 20,
          fontSize: 12,
          fontWeight: 500,
          letterSpacing: '0.06em',
          color: '#94A3B8',
          fontFamily: "'Inter', 'SF Pro Display', system-ui, -apple-system, sans-serif",
          opacity: canSkip && !exiting ? 0.36 : 0,
          transition: 'opacity 320ms ease',
          pointerEvents: 'none',
        }}
      >
        Press Space or click to skip
      </div>
    </div>
  );
}
