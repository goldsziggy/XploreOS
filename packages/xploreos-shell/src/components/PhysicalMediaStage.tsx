import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AppManifest, GamePackageSpec } from '@xploreos/shared';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FlipHorizontal2,
  PackageOpen,
  Rotate3d,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { resolveLoopbackUrl, speakText, stopAllSpeech } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import { XploreLogo } from './XploreLogo';

export interface PhysicalMediaStageProps {
  app: AppManifest;
  spec: GamePackageSpec;
  launching: boolean;
  modalHostRef?: React.RefObject<HTMLDivElement | null>;
  onManualOpenChange?: (open: boolean) => void;
}

const CART_TYPES = new Set(['snes-cart', 'nes-cart', 'gba-cart', 'n64-cart', 'genesis-cart']);

function mediaBadgeShort(mediaType: GamePackageSpec['mediaType']): string {
  switch (mediaType) {
    case 'snes-cart':
      return 'SUPER 16-BIT';
    case 'nes-cart':
      return '8-BIT CART';
    case 'gba-cart':
      return 'ADVANCE';
    case 'n64-cart':
      return '64-BIT CART';
    case 'genesis-cart':
      return 'MEGA 16-BIT';
    case 'cd-jewel':
      return 'CD-ROM';
    default:
      return 'XPLORE MODULE';
  }
}

export const PhysicalMediaStage: React.FC<PhysicalMediaStageProps> = React.memo(
  ({ app, spec, launching, modalHostRef, onManualOpenChange }) => {
    const [boxOpen, setBoxOpen] = useState(true);
    const [flippedBack, setFlippedBack] = useState(false);
    const [spinMode, setSpinMode] = useState(false);
    const [manualOpen, setManualOpen] = useState(false);
    const [spreadIndex, setSpreadIndex] = useState(0);
    const [readingManual, setReadingManual] = useState(false);
    const [dragging, setDragging] = useState(false);

    const assemblyRef = useRef<HTMLDivElement | null>(null);
    const rotRef = useRef({ rx: 6, ry: -12 });
    const dragRef = useRef<{ active: boolean; startX: number; startY: number; baseRx: number; baseRy: number }>({
      active: false,
      startX: 0,
      startY: 0,
      baseRx: 6,
      baseRy: -12,
    });
    const rafRef = useRef<number | null>(null);

    const isCart = CART_TYPES.has(spec.mediaType);
    const isJewel = spec.mediaType === 'cd-jewel';
    const coverSrc = resolveLoopbackUrl(spec.frontCoverUrl || app.iconUrl || '/assets/icon-launchpad.jpg');
    const backShots = (spec.backScreenshots.length > 0 ? spec.backScreenshots : [coverSrc])
      .slice(0, 2)
      .map((u) => resolveLoopbackUrl(u));
    const totalSpreads = Math.max(1, Math.ceil((spec.manualPages.length || 1) / 2));

    const computeRestingTransform = useCallback(
      (open: boolean, back: boolean, rxOverride?: number, ryOverride?: number): string => {
        const baseRy = back ? 180 : open ? (isCart ? -14 : -10) : -14;
        const baseRx = back ? 3 : 6;
        const ry = ryOverride ?? baseRy;
        const rx = rxOverride ?? baseRx;
        const shiftX = back ? 0 : open ? (isCart ? -44 : 58) : 0;
        return `translate3d(${shiftX}px, 0px, 0px) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg)`;
      },
      [isCart]
    );

    // Reset stage angles when switching games
    useEffect(() => {
      setBoxOpen(true);
      setFlippedBack(false);
      setSpinMode(false);
      setManualOpen(false);
      setSpreadIndex(0);
      rotRef.current = { rx: 6, ry: isCart ? -14 : -10 };
    }, [app.slug, isCart]);

    useEffect(() => {
      onManualOpenChange?.(manualOpen);
      if (!manualOpen) {
        stopAllSpeech();
        setReadingManual(false);
      }
    }, [manualOpen, onManualOpenChange]);

    useEffect(() => {
      return () => {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        stopAllSpeech();
      };
    }, []);

    // Keep DOM transform synchronized when mode toggles (non-drag)
    useEffect(() => {
      if (dragging || !assemblyRef.current) return;
      if (spinMode) {
        assemblyRef.current.style.transform = computeRestingTransform(
          boxOpen && !flippedBack,
          flippedBack,
          rotRef.current.rx,
          rotRef.current.ry
        );
      } else {
        const targetRy = flippedBack ? 180 : boxOpen ? (isCart ? -14 : -10) : -14;
        const targetRx = flippedBack ? 3 : 6;
        rotRef.current = { rx: targetRx, ry: targetRy };
        assemblyRef.current.style.transform = computeRestingTransform(boxOpen && !flippedBack, flippedBack);
      }
    }, [boxOpen, computeRestingTransform, dragging, flippedBack, isCart, spinMode]);

    const toggleBoxOpen = useCallback(() => {
      setFlippedBack(false);
      setSpinMode(false);
      setBoxOpen((prev) => {
        const next = !prev;
        if (isJewel) uiSfx.jewelCaseOpen();
        else uiSfx.boxFlapOpen();
        return next;
      });
    }, [isJewel]);

    const toggleFlipBack = useCallback(() => {
      setSpinMode(false);
      setFlippedBack((prev) => {
        const next = !prev;
        uiSfx.boxFlapOpen();
        return next;
      });
    }, []);

    const toggleSpinMode = useCallback(() => {
      uiSfx.clickThunk();
      setSpinMode((prev) => {
        const next = !prev;
        if (!next) {
          rotRef.current = { rx: flippedBack ? 3 : 6, ry: flippedBack ? 180 : isCart ? -14 : -10 };
        }
        return next;
      });
    }, [flippedBack, isCart]);

    const openManual = useCallback(() => {
      uiSfx.manualPageTurn();
      setManualOpen(true);
    }, []);

    const turnSpread = useCallback(
      (delta: number) => {
        setSpreadIndex((prev) => {
          const next = Math.max(0, Math.min(totalSpreads - 1, prev + delta));
          if (next !== prev) {
            uiSfx.manualPageTurn();
            stopAllSpeech();
            setReadingManual(false);
          }
          return next;
        });
      },
      [totalSpreads]
    );

    // Keyboard shortcuts: F (flip), M (manual), ArrowLeft/Right (manual pages), Esc (close manual)
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
          return;
        }
        if (manualOpen) {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            setManualOpen(false);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            turnSpread(1);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            turnSpread(-1);
          }
          return;
        }
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          if (e.key === 'f' || e.key === 'F') {
            e.preventDefault();
            toggleFlipBack();
          } else if (e.key === 'm' || e.key === 'M') {
            e.preventDefault();
            openManual();
          }
        }
      };
      window.addEventListener('keydown', onKeyDown, true);
      return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [manualOpen, openManual, toggleFlipBack, turnSpread]);

    // 60fps pointer drag-to-spin (GPU transform via ref inside rAF, zero React re-renders per pixel)
    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button')) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        baseRx: rotRef.current.rx,
        baseRy: rotRef.current.ry,
      };
      setDragging(true);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      const nextRy = dragRef.current.baseRy + dx * 0.72;
      const nextRx = Math.max(-34, Math.min(34, dragRef.current.baseRx - dy * 0.48));
      rotRef.current = { rx: nextRx, ry: nextRy };

      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          if (assemblyRef.current) {
            const shiftX = !flippedBack && boxOpen ? (isCart ? -44 : 58) : 0;
            assemblyRef.current.style.transform = `translate3d(${shiftX}px, 0px, 0px) rotateX(${rotRef.current.rx.toFixed(1)}deg) rotateY(${rotRef.current.ry.toFixed(1)}deg)`;
          }
        });
      }
    };

    const handlePointerUp = () => {
      if (!dragRef.current.active) return;
      dragRef.current.active = false;
      setDragging(false);
      // Spring return cleanly when not locked in 3D Spin mode
      if (!spinMode && assemblyRef.current) {
        const restRy = flippedBack ? 180 : boxOpen ? (isCart ? -14 : -10) : -14;
        const restRx = flippedBack ? 3 : 6;
        rotRef.current = { rx: restRx, ry: restRy };
        assemblyRef.current.style.transform = computeRestingTransform(boxOpen && !flippedBack, flippedBack);
      }
    };

    const leftPage = spec.manualPages[spreadIndex * 2] ?? null;
    const rightPage = spec.manualPages[spreadIndex * 2 + 1] ?? null;

    const handleReadManualSpread = () => {
      if (readingManual) {
        stopAllSpeech();
        setReadingManual(false);
        return;
      }
      const chunks: string[] = [];
      for (const page of [leftPage, rightPage]) {
        if (!page) continue;
        chunks.push(`${page.title}. ${page.body}`);
        if (page.bullets.length > 0) {
          chunks.push(page.bullets.join('. '));
        }
      }
      if (chunks.length === 0) return;
      setReadingManual(true);
      void speakText(chunks.join(' '), {
        onEnd: () => setReadingManual(false),
      });
    };

    const isPhysicallyOpen = boxOpen && !flippedBack;
    const accent = spec.accentColor || '#10B981';

    const renderBackFaceContent = () => (
      <>
        <div
          style={{
            padding: '4px 6px',
            borderRadius: 4,
            background: accent,
            color: '#0b0f17',
            fontSize: 8.5,
            fontWeight: 900,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>{spec.platformLabel}</span>
          <span>{spec.releaseYear}</span>
        </div>
        <div
          style={{
            fontSize: 9,
            fontWeight: 700,
            lineHeight: 1.24,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {spec.tagline || app.subtitle}
        </div>
        <div className="xgl-back-shots">
          {backShots.map((shot, idx) => (
            <img key={idx} src={shot} alt={`${app.title} preview ${idx + 1}`} decoding="async" draggable={false} />
          ))}
        </div>
        <ul className="xgl-back-bullets">
          {spec.featureBullets.slice(0, 3).map((b, idx) => (
            <li key={idx}>{b}</li>
          ))}
        </ul>
        <div className="xgl-barcode-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {spec.mediaType === 'xplore-module' && (
              <span
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: '50%',
                  background: 'rgba(15, 23, 42, 0.88)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <XploreLogo variant="mark" size={14} alt="XploreOS Official Seal" />
              </span>
            )}
            <div>
              <div style={{ fontSize: 8, fontWeight: 800, opacity: 0.78 }}>{spec.boxCode || 'XPL-001'}</div>
              <div style={{ fontSize: 7.5, opacity: 0.68 }}>
                {spec.cachedOffline ? 'OFFLINE READY · SAFE PROFILE' : 'WALLED GARDEN ALLOWLIST'}
              </div>
            </div>
          </div>
          <div className="xgl-barcode" aria-hidden="true" />
        </div>
      </>
    );

    return (
      <>
        <div
          data-testid="physical-media-stage"
          data-media-type={spec.mediaType}
          data-box-open={String(isPhysicallyOpen)}
          data-flipped-back={String(flippedBack)}
          className={`xgl-3d-viewport ${dragging ? 'dragging' : ''}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <div className="xgl-3d-shadow" aria-hidden="true" />

          <div
            ref={assemblyRef}
            className={`xgl-3d-assembly ${dragging ? 'dragging' : ''}`}
            style={{ transform: computeRestingTransform(isPhysicallyOpen, flippedBack) }}
          >
            {/* 1. Cardboard Flap Box + Sliding Molded Cartridge */}
            {isCart && (
              <div
                className={`xgl-cartbox ${isPhysicallyOpen ? 'open' : ''} ${flippedBack ? 'flipped' : ''} ${launching ? 'launching' : ''}`}
              >
                <div className="xgl-box-top" />
                <div className="xgl-box-bottom" />
                <div className="xgl-box-spine">
                  {app.title} · {spec.boxCode || 'CART'}
                </div>
                <div className="xgl-box-right-flap" />

                {/* Miniature folded manual peeking out */}
                <div className="xgl-mini-manual" aria-hidden="true">
                  <div style={{ fontSize: 7, fontWeight: 900, letterSpacing: '0.06em', color: '#52525b' }}>
                    INSTRUCTION BOOKLET
                  </div>
                  <div style={{ fontSize: 9, fontWeight: 800, lineHeight: 1.2 }}>{app.title}</div>
                  <div style={{ height: 2, background: accent, borderRadius: 2, margin: '2px 0' }} />
                  <div style={{ fontSize: 7.5, color: '#3f3f46', lineHeight: 1.3 }}>
                    {spec.manualPages[0]?.body.slice(0, 72)}...
                  </div>
                </div>

                {/* Sliding Molded Console Cartridge */}
                <div className={`xgl-molded-cart ${spec.mediaType}`} data-testid="physical-cartridge">
                  <div className="xgl-cart-grip" />
                  <div className="xgl-cart-sticker">
                    <img src={coverSrc} alt={`${app.title} cartridge label`} decoding="async" draggable={false} />
                    <div
                      style={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        bottom: 0,
                        padding: '3px 5px',
                        background: 'rgba(10, 14, 22, 0.82)',
                        color: '#f8fafc',
                        fontSize: 8.5,
                        fontWeight: 800,
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {app.title}
                    </div>
                  </div>
                  <div className="xgl-cart-pins" />
                </div>

                {/* Front Cover */}
                <div className="xgl-box-face xgl-box-front">
                  <div
                    style={{
                      padding: '5px 8px',
                      background: accent,
                      color: '#0b0f17',
                      fontSize: 9,
                      fontWeight: 900,
                      letterSpacing: '0.08em',
                      display: 'flex',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>{mediaBadgeShort(spec.mediaType)}</span>
                    <span>{spec.releaseYear}</span>
                  </div>
                  <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                    <img
                      src={coverSrc}
                      alt={`${app.title} front box`}
                      decoding="async"
                      draggable={false}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                  <div
                    style={{
                      padding: '7px 9px',
                      background: '#0e131d',
                      color: '#f8fafc',
                      borderTop: '1px solid rgba(255,255,255,0.14)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11.5,
                        fontWeight: 800,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {app.title}
                    </div>
                    <div style={{ fontSize: 9, color: '#94a3b8' }}>{spec.genre}</div>
                  </div>
                </div>

                {/* Auto-Composed Back Cover */}
                <div className="xgl-box-face xgl-box-back" data-testid="physical-box-back">
                  {renderBackFaceContent()}
                </div>
              </div>
            )}

            {/* 2. Hinged Plastic CD-ROM Jewel Case */}
            {isJewel && (
              <div className={`xgl-jewel ${isPhysicallyOpen ? 'open' : ''} ${launching ? 'launching' : ''}`}>
                <div className="xgl-jewel-tray">
                  <div className="xgl-jewel-disc" data-testid="physical-cd-disc">
                    <img src={coverSrc} alt={`${app.title} optical disc`} decoding="async" draggable={false} />
                    <div className="xgl-jewel-spindle" />
                  </div>
                </div>
                <div className="xgl-jewel-back" data-testid="physical-box-back">
                  {renderBackFaceContent()}
                </div>
                <div className="xgl-jewel-lid">
                  <div className="xgl-jewel-lid-front">
                    <img
                      src={coverSrc}
                      alt={`${app.title} CD cover`}
                      decoding="async"
                      draggable={false}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        bottom: 0,
                        padding: '6px 9px',
                        background: 'rgba(10, 14, 22, 0.84)',
                        color: '#f8fafc',
                      }}
                    >
                      <div style={{ fontSize: 8.5, fontWeight: 800, color: accent }}>CD-ROM · {spec.releaseYear}</div>
                      <div style={{ fontSize: 11.5, fontWeight: 800 }}>{app.title}</div>
                    </div>
                  </div>
                  <div className="xgl-jewel-lid-inside">
                    <div style={{ fontSize: 8, fontWeight: 900, letterSpacing: '0.08em', color: '#71717a' }}>
                      ACTIVITY BOOKLET
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 800 }}>{spec.manualPages[0]?.title || app.title}</div>
                    <div style={{ height: 2, background: accent, borderRadius: 2 }} />
                    <div style={{ fontSize: 9, lineHeight: 1.38, color: '#27272a' }}>
                      {spec.manualPages[0]?.body.slice(0, 150)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 3. XploreOS Lab Specimen Case */}
            {!isCart && !isJewel && (
              <div className={`xgl-module-case ${isPhysicallyOpen ? 'open' : ''} ${launching ? 'launching' : ''}`}>
                <div className="xgl-module-tray">
                  <div className="xgl-module-cart" data-testid="physical-module-cart">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 8,
                        fontWeight: 800,
                        letterSpacing: '0.07em',
                        opacity: 0.9,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <XploreLogo variant="mark" size={12} alt="" />
                        {spec.boxCode || 'XPL-LAB'}
                      </span>
                      <span style={{ color: accent }}>● MODULE</span>
                    </div>
                    <div
                      style={{
                        flex: 1,
                        borderRadius: 5,
                        overflow: 'hidden',
                        border: '1px solid rgba(255,255,255,0.2)',
                        position: 'relative',
                      }}
                    >
                      <img
                        src={coverSrc}
                        alt={`${app.title} module label`}
                        decoding="async"
                        draggable={false}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    </div>
                    <div className="xgl-cart-pins" style={{ width: '100%', height: 7 }} />
                  </div>

                  {/* Two-page illustrated Trail Manual preview */}
                  <div className="xgl-module-manual-preview" aria-hidden="true">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div style={{ fontSize: 6.8, fontWeight: 900, letterSpacing: '0.06em', color: '#71717a' }}>
                        TRAIL MANUAL
                      </div>
                      <div style={{ fontSize: 8, fontWeight: 800, lineHeight: 1.15 }}>
                        {spec.manualPages[0]?.title || app.title}
                      </div>
                      <div style={{ fontSize: 6.8, color: '#3f3f46', lineHeight: 1.25 }}>
                        {(spec.manualPages[0]?.body || '').slice(0, 56)}...
                      </div>
                    </div>
                    <div
                      style={{
                        borderLeft: '1px solid #d6cfc0',
                        paddingLeft: 5,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                      }}
                    >
                      <div style={{ fontSize: 6.8, fontWeight: 900, color: '#71717a' }}>CONTROLS</div>
                      {spec.controlsMap.slice(0, 3).map((c, idx) => (
                        <div key={idx} style={{ fontSize: 6.5, color: '#27272a', lineHeight: 1.2 }}>
                          <strong>{c.keys}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Spec Backplate */}
                <div className="xgl-module-back" data-testid="physical-box-back">
                  {renderBackFaceContent()}
                </div>

                {/* Hinged Specimen Lid */}
                <div className="xgl-module-lid">
                  <div className="xgl-module-lid-front">
                    <div
                      style={{
                        padding: '6px 9px',
                        background: accent,
                        color: '#0b0f17',
                        fontSize: 8.5,
                        fontWeight: 900,
                        letterSpacing: '0.08em',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <XploreLogo variant="mark" size={13} alt="" />
                        {mediaBadgeShort(spec.mediaType)}
                      </span>
                      <span>{spec.boxCode || 'XPL'}</span>
                    </div>
                    <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                      <img
                        src={coverSrc}
                        alt={`${app.title} cover`}
                        decoding="async"
                        draggable={false}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                      <span
                        data-testid="module-xploreos-seal"
                        title="Official XploreOS HD Module"
                        style={{
                          position: 'absolute',
                          right: 7,
                          bottom: 7,
                          width: 28,
                          height: 28,
                          borderRadius: '50%',
                          background: 'linear-gradient(145deg, rgba(15, 23, 42, 0.92), rgba(30, 41, 59, 0.92))',
                          border: '1.5px solid rgba(251, 191, 36, 0.72)',
                          boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.28), 0 2px 6px rgba(0,0,0,0.45)',
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        <XploreLogo variant="mark" size={19} alt="XploreOS Seal" />
                      </span>
                    </div>
                    <div style={{ padding: '8px 9px' }}>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {app.title}
                      </div>
                      <div style={{ fontSize: 9, opacity: 0.78 }}>{spec.genre}</div>
                    </div>
                  </div>
                  <div className="xgl-module-lid-inside">
                    <div style={{ fontSize: 8, fontWeight: 900, letterSpacing: '0.08em', color: '#71717a' }}>
                      FIELD BRIEFING · {spec.boxCode}
                    </div>
                    <div style={{ fontSize: 11.5, fontWeight: 800 }}>{app.title}</div>
                    <div style={{ height: 2, background: accent, borderRadius: 2 }} />
                    <div style={{ fontSize: 9.5, lineHeight: 1.4, color: '#27272a' }}>
                      {spec.tagline || app.subtitle}
                    </div>
                    <ul style={{ margin: '4px 0 0', paddingLeft: 14, fontSize: 8.5, color: '#3f3f46', lineHeight: 1.38 }}>
                      {spec.featureBullets.slice(0, 3).map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Interactive Stage Controls Toolbar */}
        <div className="xgl-stage-toolbar">
          <button
            type="button"
            data-testid="openbox-toggle-open"
            className={`xgl-btn-secondary ${isPhysicallyOpen ? 'active' : ''}`}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={toggleBoxOpen}
          >
            <PackageOpen size={14} />
            {isPhysicallyOpen ? 'Close Box' : 'Open Box'}
          </button>

          <button
            type="button"
            data-testid="openbox-flip-back"
            className={`xgl-btn-secondary ${flippedBack ? 'active' : ''}`}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={toggleFlipBack}
            title="Flip Back Cover (F)"
          >
            <FlipHorizontal2 size={14} />
            Back (F)
          </button>

          <button
            type="button"
            data-testid="openbox-spin-3d"
            className={`xgl-btn-secondary ${spinMode ? 'active' : ''}`}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={toggleSpinMode}
            title="Drag anywhere on the 3D stage to inspect"
          >
            <Rotate3d size={14} />
            3D Spin
          </button>

          <button
            type="button"
            data-testid="openbox-open-manual"
            className={`xgl-btn-secondary ${manualOpen ? 'active' : ''}`}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={openManual}
            title="Open Illustrated Manual Booklet (M)"
          >
            <BookOpen size={14} />
            Manual (M)
          </button>
        </div>

        {/* Two-Page Daylight Ivory Booklet Reader Modal (portaled across full Open Box window) */}
        {manualOpen &&
          (() => {
            const modalEl = (
              <div
                className="xgl-manual-overlay"
                data-testid="openbox-manual-modal"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setManualOpen(false);
                }}
              >
                <div className="xgl-manual-book" role="dialog" aria-label={`${app.title} Instruction Manual`}>
                  <div className="xgl-manual-topbar">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {spec.mediaType === 'xplore-module' ? (
                        <XploreLogo variant="mark" size={20} alt="" />
                      ) : (
                        <BookOpen size={16} color="#18181b" />
                      )}
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 800, color: '#18181b' }}>{app.title} — Field Manual</div>
                        <div style={{ fontSize: 11, color: '#52525b' }}>
                          {spec.platformLabel} · {spec.boxCode}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        data-testid="manual-read-aloud-btn"
                        onClick={handleReadManualSpread}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '5px 11px',
                          borderRadius: 8,
                          border: '1px solid #d4cbb8',
                          background: readingManual ? '#f59e0b' : '#ffffff',
                          color: '#18181b',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {readingManual ? <VolumeX size={14} /> : <Volume2 size={14} />}
                        {readingManual ? 'Stop Reading' : 'Read Aloud'}
                      </button>
                      <button
                        type="button"
                        data-testid="manual-close-btn"
                        aria-label="Close Manual"
                        onClick={() => setManualOpen(false)}
                        style={{
                          display: 'grid',
                          placeItems: 'center',
                          width: 28,
                          height: 28,
                          borderRadius: 8,
                          border: '1px solid #d4cbb8',
                          background: '#ffffff',
                          color: '#18181b',
                          cursor: 'pointer',
                        }}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="xgl-manual-spread">
                    {[leftPage, rightPage].map((page, idx) => (
                      <div key={idx} className="xgl-manual-page">
                        {page ? (
                          <>
                            <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.07em', textTransform: 'uppercase', color: '#71717a' }}>
                              {page.subtitle || `Page ${spreadIndex * 2 + idx + 1}`}
                            </div>
                            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#18181b' }}>{page.title}</h3>
                            <p style={{ margin: 0, fontSize: 13.2, lineHeight: 1.5, color: '#27272a' }}>{page.body}</p>
                            {page.bullets.length > 0 && (
                              <ul style={{ margin: '2px 0 0', paddingLeft: 18, fontSize: 12.8, lineHeight: 1.46, color: '#27272a', display: 'flex', flexDirection: 'column', gap: 5 }}>
                                {page.bullets.map((b, bIdx) => (
                                  <li key={bIdx}>{b}</li>
                                ))}
                              </ul>
                            )}
                            {page.callout && (
                              <div
                                style={{
                                  marginTop: 'auto',
                                  padding: '8px 10px',
                                  borderRadius: 8,
                                  background: '#fef3c7',
                                  border: '1px solid #f59e0b',
                                  color: '#78350f',
                                  fontSize: 12,
                                  fontWeight: 600,
                                }}
                              >
                                {page.callout}
                              </div>
                            )}
                          </>
                        ) : (
                          <div style={{ margin: 'auto', textAlign: 'center', color: '#71717a', fontSize: 12.5 }}>
                            <div style={{ fontWeight: 800, color: '#27272a', marginBottom: 4 }}>Explorer Notes</div>
                            Ready to launch? Press Esc to return to Open Box and hit Play!
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="xgl-manual-footer">
                    <button
                      type="button"
                      data-testid="manual-prev-page"
                      disabled={spreadIndex <= 0}
                      onClick={() => turnSpread(-1)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '5px 10px',
                        borderRadius: 7,
                        border: '1px solid #cfc6b2',
                        background: '#ffffff',
                        color: '#18181b',
                        fontWeight: 700,
                        cursor: spreadIndex <= 0 ? 'not-allowed' : 'pointer',
                        opacity: spreadIndex <= 0 ? 0.45 : 1,
                      }}
                    >
                      <ChevronLeft size={14} /> Prev Spread
                    </button>
                    <span>
                      Spread {spreadIndex + 1} of {totalSpreads} · Use ← / → Arrow Keys
                    </span>
                    <button
                      type="button"
                      data-testid="manual-next-page"
                      disabled={spreadIndex >= totalSpreads - 1}
                      onClick={() => turnSpread(1)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '5px 10px',
                        borderRadius: 7,
                        border: '1px solid #cfc6b2',
                        background: '#ffffff',
                        color: '#18181b',
                        fontWeight: 700,
                        cursor: spreadIndex >= totalSpreads - 1 ? 'not-allowed' : 'pointer',
                        opacity: spreadIndex >= totalSpreads - 1 ? 0.45 : 1,
                      }}
                    >
                      Next Spread <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
            return modalHostRef?.current ? createPortal(modalEl, modalHostRef.current) : modalEl;
          })()}
      </>
    );
  }
);

PhysicalMediaStage.displayName = 'PhysicalMediaStage';
