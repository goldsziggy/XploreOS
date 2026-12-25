import React from 'react';
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { FPS, getActiveCaption, getActiveChapter } from './timeline';

export interface DevlogVideoProps {
  layout?: '16x9' | '4x5';
}

const FONT_SANS = "'Segoe UI', -apple-system, BlinkMacSystemFont, 'Inter', system-ui, sans-serif";
const FONT_MONO = "'Cascadia Code', 'JetBrains Mono', 'Fira Code', ui-monospace, monospace";

const clamp = { extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const };

const DesktopWindow: React.FC<{
  src: string;
  scale?: number;
  tx?: number;
  ty?: number;
  style?: React.CSSProperties;
  badge?: string;
}> = ({ src, scale = 1, tx = 0, ty = 0, style, badge }) => (
  <div
    style={{
      position: 'relative',
      overflow: 'hidden',
      borderRadius: 18,
      border: '1.5px solid rgba(148, 163, 184, 0.28)',
      background: '#090D16',
      boxShadow: '0 28px 72px rgba(0,0,0,0.68)',
      ...style,
    }}
  >
    <Img
      src={staticFile(src)}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        transformOrigin: 'center center',
        transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`,
      }}
    />
    {badge ? (
      <div
        style={{
          position: 'absolute',
          top: 16,
          right: 16,
          padding: '7px 14px',
          borderRadius: 8,
          background: 'rgba(9, 13, 22, 0.88)',
          border: '1px solid rgba(56, 189, 248, 0.45)',
          fontFamily: FONT_MONO,
          fontSize: 15,
          fontWeight: 700,
          color: '#7DD3FC',
          letterSpacing: '0.02em',
        }}
      >
        {badge}
      </div>
    ) : null}
  </div>
);

const PhoneBezel: React.FC<{
  src: string;
  width: number;
  height: number;
  style?: React.CSSProperties;
  label?: string;
}> = ({ src, width, height, style, label }) => (
  <div
    style={{
      position: 'relative',
      width,
      height,
      borderRadius: Math.round(width * 0.145),
      padding: Math.max(7, Math.round(width * 0.028)),
      background: '#111827',
      border: '2px solid rgba(255,255,255,0.26)',
      boxShadow: '0 28px 64px rgba(0,0,0,0.72)',
      overflow: 'hidden',
      ...style,
    }}
  >
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        borderRadius: Math.round(width * 0.118),
        overflow: 'hidden',
        background: '#0B1120',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 8,
          left: '50%',
          transform: 'translateX(-50%)',
          width: Math.round(width * 0.27),
          height: Math.round(width * 0.062),
          borderRadius: 999,
          background: '#05070B',
          zIndex: 5,
        }}
      />
      <Img
        src={staticFile(src)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }}
      />
      {label ? (
        <div
          style={{
            position: 'absolute',
            bottom: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '5px 12px',
            borderRadius: 999,
            background: 'rgba(9, 13, 22, 0.9)',
            border: '1px solid rgba(148, 163, 184, 0.35)',
            fontFamily: FONT_MONO,
            fontSize: 13,
            fontWeight: 700,
            color: '#E2E8F0',
            whiteSpace: 'nowrap',
          }}
        >
          {label}
        </div>
      ) : null}
    </div>
  </div>
);

const HudCallout: React.FC<{
  tag: string;
  message: string;
  tone?: 'cyan' | 'amber' | 'emerald';
  style?: React.CSSProperties;
}> = ({ tag, message, tone = 'cyan', style }) => {
  const colors = {
    cyan: { border: 'rgba(56, 189, 248, 0.65)', tag: '#7DD3FC', bg: 'rgba(14, 165, 233, 0.16)' },
    amber: { border: 'rgba(251, 191, 36, 0.72)', tag: '#FCD34D', bg: 'rgba(245, 158, 11, 0.18)' },
    emerald: { border: 'rgba(52, 211, 153, 0.72)', tag: '#6EE7B7', bg: 'rgba(16, 185, 129, 0.18)' },
  }[tone];

  return (
    <div
      style={{
        position: 'absolute',
        padding: '12px 18px',
        borderRadius: 14,
        background: 'rgba(11, 15, 23, 0.94)',
        border: `1.5px solid ${colors.border}`,
        boxShadow: '0 20px 44px rgba(0,0,0,0.62)',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        zIndex: 30,
        ...style,
      }}
    >
      <span
        style={{
          padding: '4px 10px',
          borderRadius: 8,
          background: colors.bg,
          color: colors.tag,
          fontFamily: FONT_MONO,
          fontSize: 15,
          fontWeight: 700,
          whiteSpace: 'nowrap',
        }}
      >
        {tag}
      </span>
      <span
        style={{
          fontFamily: FONT_SANS,
          fontSize: 18,
          fontWeight: 600,
          color: '#F1F5F9',
        }}
      >
        {message}
      </span>
    </div>
  );
};

export const DevlogComposition: React.FC<DevlogVideoProps> = ({ layout }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const sec = frame / FPS;
  const isPortrait = layout === '4x5';
  const chapter = getActiveChapter(sec);
  const caption = getActiveCaption(sec);

  // Content area bounds inside the Devlog HUD chrome
  const padX = isPortrait ? 38 : 56;
  const topOffset = isPortrait ? 94 : 84;
  const bottomOffset = isPortrait ? 116 : 94;
  const stageW = width - padX * 2;
  const stageH = height - topOffset - bottomOffset;

  const renderScene = () => {
    // =========================================================================
    // CHAPTER 01 (0.0 - 6.0s): Console Boot -> ProfilePicker -> Obsidian Desktop
    // =========================================================================
    if (sec < 6.0) {
      // 0..3.1s: Xbox Console Boot Intro video; 2.84..3.2s: 360ms zoom-dissolve into ProfilePicker; 4.5..6.0s: About XploreOS
      const dissolveToPicker = interpolate(sec, [2.84, 3.2], [0, 1], clamp);
      const pickerToAbout = interpolate(sec, [4.55, 4.95], [0, 1], clamp);
      const bootScale = interpolate(sec, [2.84, 3.2], [1.0, 1.08], clamp);

      return (
        <div style={{ position: 'relative', width: stageW, height: stageH }}>
          {/* Boot Video */}
          {sec < 3.4 ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: 1 - dissolveToPicker,
                transform: `scale(${bootScale})`,
              }}
            >
              <div
                style={{
                  width: isPortrait ? stageW : Math.min(stageW, 1520),
                  height: isPortrait ? Math.round(stageW * 0.62) : Math.min(stageH, 855),
                  borderRadius: 20,
                  overflow: 'hidden',
                  border: '1.5px solid rgba(56,189,248,0.3)',
                  boxShadow: '0 32px 90px rgba(0,0,0,0.72)',
                  background: '#05080F',
                }}
              >
                <OffthreadVideo
                  src={staticFile('media/boot-intro.mp4')}
                  muted
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>
            </div>
          ) : null}

          {/* ProfilePicker (Maximilian & Leo) */}
          {sec >= 2.8 ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                opacity: dissolveToPicker * (1 - pickerToAbout),
                transform: `scale(${interpolate(dissolveToPicker, [0, 1], [0.95, 1.0])})`,
              }}
            >
              <DesktopWindow
                src="captures/01a-picker.png"
                scale={isPortrait ? 1.15 : 1.02}
                ty={isPortrait ? 10 : 0}
                style={{ width: '100%', height: '100%' }}
                badge="ProfilePicker.tsx · 2 profiles"
              />
            </div>
          ) : null}

          {/* Obsidian Desktop + About XploreOS Telemetry */}
          {sec >= 4.5 ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                opacity: pickerToAbout,
                transform: `scale(${interpolate(pickerToAbout, [0, 1], [0.97, 1.0])})`,
              }}
            >
              <DesktopWindow
                src="captures/01b-desktop-about.png"
                scale={interpolate(sec, [4.6, 6.0], [1.0, isPortrait ? 1.24 : 1.08], clamp)}
                tx={isPortrait ? -10 : 0}
                style={{ width: '100%', height: '100%' }}
                badge="X Menu · About XploreOS · nftables Air-Gap"
              />
            </div>
          ) : null}
        </div>
      );
    }

    // =========================================================================
    // CHAPTER 02 (6.0 - 18.0s): StoryWriter, XploreFinder, ClubhouseMail & Moonshine STT
    // =========================================================================
    if (sec < 18.0) {
      const local = sec - 6.0; // 0..12s
      const toDictation = interpolate(local, [5.6, 6.1], [0, 1], clamp);
      const hudPop = spring({ frame: Math.max(0, Math.round((local - 6.5) * FPS)), fps: FPS, config: { damping: 16 } });
      const zoom1 = interpolate(local, [0, 5.5], [1.0, isPortrait ? 1.22 : 1.12], clamp);
      const zoom2 = interpolate(local, [6.0, 12.0], [1.05, isPortrait ? 1.32 : 1.24], clamp);

      return (
        <div style={{ position: 'relative', width: stageW, height: stageH }}>
          <div style={{ position: 'absolute', inset: 0, opacity: 1 - toDictation }}>
            <DesktopWindow
              src="captures/02a-writer-finder-mail.png"
              scale={zoom1}
              tx={interpolate(local, [0, 5.5], [0, isPortrait ? 35 : -24], clamp)}
              ty={interpolate(local, [0, 5.5], [0, -14], clamp)}
              style={{ width: '100%', height: '100%' }}
              badge="StoryWriter · Finder (My Art) · ClubhouseMail"
            />
          </div>

          {local >= 5.5 ? (
            <div style={{ position: 'absolute', inset: 0, opacity: toDictation }}>
              <DesktopWindow
                src="captures/02b-writer-dictation.png"
                scale={zoom2}
                tx={interpolate(local, [6.0, 12.0], [0, isPortrait ? 75 : 55], clamp)}
                ty={interpolate(local, [6.0, 12.0], [0, 20], clamp)}
                style={{ width: '100%', height: '100%' }}
                badge="macKeyboardMode · ⌘S · Moonshine Local STT"
              />
              {/* Simulated live DictationHud pill synced to voiceover beat */}
              <HudCallout
                tone="cyan"
                tag="🎙 Right Cmd · Moonshine STT"
                message="✓ Heard: The ancient aqueduct carried water across the valley."
                style={{
                  bottom: isPortrait ? 44 : 36,
                  left: '50%',
                  transform: `translate3d(-50%, ${(1 - hudPop) * 32}px, 0)`,
                  opacity: hudPop,
                  maxWidth: stageW - 48,
                }}
              />
            </div>
          ) : null}
        </div>
      );
    }

    // =========================================================================
    // CHAPTER 03 (18.0 - 31.0s): Worksheet-to-Fillable-PDF Loop (:8443 + XplorePreview)
    // =========================================================================
    if (sec < 31.0) {
      const local = sec - 18.0; // 0..13.0s
      const phase2 = interpolate(local, [6.4, 6.9], [0, 1], clamp);
      const enter = spring({ frame: Math.round(local * FPS), fps: FPS, config: { damping: 18 } });

      if (!isPortrait) {
        // 16:9 Side-by-side: Mobile :8443 (left) + Live Mac XplorePreview (right)
        const phoneW = 390;
        const phoneH = 824;
        const macW = stageW - phoneW - 28;
        const macH = stageH;

        return (
          <div style={{ position: 'relative', width: stageW, height: stageH, display: 'flex', alignItems: 'center', gap: 28 }}>
            <div style={{ position: 'relative', width: phoneW, height: phoneH, flexShrink: 0 }}>
              <div style={{ position: 'absolute', inset: 0, opacity: (1 - phase2) * enter }}>
                <PhoneBezel
                  src="captures/03a-parent-worksheets-light.png"
                  width={phoneW}
                  height={phoneH}
                  label=":8443 Light · Confirm AcroForms"
                />
              </div>
              <div style={{ position: 'absolute', inset: 0, opacity: phase2 }}>
                <PhoneBezel
                  src="captures/03c-parent-review-dark.png"
                  width={phoneW}
                  height={phoneH}
                  label=":8443 Dark · 11/12 Auto-Graded"
                />
              </div>
            </div>

            <div style={{ position: 'relative', width: macW, height: macH }}>
              <div style={{ position: 'absolute', inset: 0, opacity: 1 - phase2 }}>
                <DesktopWindow
                  src="captures/03b-xplore-preview-obsidian.png"
                  scale={interpolate(local, [0, 6.4], [1.0, 1.24], clamp)}
                  tx={interpolate(local, [0, 6.4], [0, -110], clamp)}
                  ty={interpolate(local, [0, 6.4], [0, -45], clamp)}
                  style={{ width: '100%', height: '100%' }}
                  badge="XplorePreview · obsidian · [mcp: pdf.pulse_field #6]"
                />
                <HudCallout
                  tone="amber"
                  tag='[mcp: pdf.pulse_field("q6")]'
                  message="Look at box #6 (8 + 7): how many more does 8 need to make 10 first?"
                  style={{ bottom: 26, left: 26, right: 26 }}
                />
              </div>
              <div style={{ position: 'absolute', inset: 0, opacity: phase2 }}>
                <DesktopWindow
                  src="captures/03d-xplore-preview-fieldcraft.png"
                  scale={interpolate(local, [6.6, 13.0], [1.0, 1.18], clamp)}
                  tx={interpolate(local, [6.6, 13.0], [0, -40], clamp)}
                  style={{ width: '100%', height: '100%' }}
                  badge="XplorePreview · fieldcraft · Vector Next Challenge PDF"
                />
              </div>
            </div>
          </div>
        );
      }

      // 4:5 Portrait stacked layout: zoomed XplorePreview top + floating :8443 Phone bottom-right
      return (
        <div style={{ position: 'relative', width: stageW, height: stageH }}>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 680, opacity: 1 - phase2 }}>
            <DesktopWindow
              src="captures/03b-xplore-preview-obsidian.png"
              scale={interpolate(local, [0, 6.4], [1.08, 1.32], clamp)}
              tx={interpolate(local, [0, 6.4], [-40, -135], clamp)}
              ty={interpolate(local, [0, 6.4], [0, -35], clamp)}
              style={{ width: '100%', height: '100%' }}
              badge="XplorePreview · [mcp: pdf.pulse_field]"
            />
          </div>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 680, opacity: phase2 }}>
            <DesktopWindow
              src="captures/03d-xplore-preview-fieldcraft.png"
              scale={interpolate(local, [6.6, 13.0], [1.05, 1.24], clamp)}
              tx={-45}
              style={{ width: '100%', height: '100%' }}
              badge="Next Challenge · Vector Fillable PDF"
            />
          </div>

          <div
            style={{
              position: 'absolute',
              bottom: 10,
              right: 12,
              opacity: 1 - phase2,
              transform: `translate3d(0, ${(1 - enter) * 40}px, 0)`,
            }}
          >
            <PhoneBezel src="captures/03a-parent-worksheets-light.png" width={290} height={610} label="Snap -> Confirm" />
          </div>
          <div style={{ position: 'absolute', bottom: 10, right: 12, opacity: phase2 }}>
            <PhoneBezel src="captures/03c-parent-review-dark.png" width={290} height={610} label="11/12 -> Next PDF" />
          </div>

          <HudCallout
            tone={phase2 < 0.5 ? 'amber' : 'emerald'}
            tag={phase2 < 0.5 ? '[mcp: pdf.pulse_field("q6")]' : 'compileBlueprintWorksheetPdf()'}
            message={phase2 < 0.5 ? 'Amber pulse on Box #6 · Zero answer leak' : 'Compiled vector base-ten & carry boxes in <250ms'}
            style={{ bottom: 26, left: 10, width: 660 }}
          />
        </div>
      );
    }

    // =========================================================================
    // CHAPTER 04 (31.0 - 46.0s): Compass MCP & 3 Interactive Curriculum Apps
    // =========================================================================
    if (sec < 46.0) {
      const local = sec - 31.0; // 0..15.0s -> 3 equal 5s segments
      const seg = Math.min(2, Math.floor(local / 5.0));
      const segT = (local - seg * 5.0) / 5.0;
      const items = [
        {
          src: 'captures/04a-symmetry-deck-mcp.png',
          badge: 'Symmetry Deck 12 · CSS-3D Tray',
          tag: '[mcp: luk.pulse_tiles(4, 9)]',
          msg: 'Pulses mismatched tiles in Amber with a 1-sentence Socratic nudge',
          tone: 'amber' as const,
          tx: [-10, -50],
          ty: [0, 35],
        },
        {
          src: 'captures/04b-phonogram-studio-mcp.png',
          badge: 'Phonogram & Chunk Studio · Fieldcraft',
          tag: '[mcp: phonogram.place_tiles(["l","igh","t"])]',
          msg: 'Slides magnetic tiles + highlights Amber vowel chunks & Teal digraphs',
          tone: 'emerald' as const,
          tx: [10, 45],
          ty: [0, 30],
        },
        {
          src: 'captures/04c-ancient-chronicle-scrunchmap.png',
          badge: 'Ancient Chronicle + ScrunchMap Radio Caller',
          tag: '[mcp: compass.set_bearing(135)]',
          msg: '44-chapter timeline + animated bearing needle + Right Cmd narration',
          tone: 'cyan' as const,
          tx: [0, -90],
          ty: [0, -25],
        },
      ];
      const cur = items[seg];
      const fadeIn = interpolate(segT, [0, 0.08], [0, 1], clamp);
      const zoom = interpolate(segT, [0, 1], [isPortrait ? 1.08 : 1.0, isPortrait ? 1.32 : 1.24], clamp);
      const tx = interpolate(segT, [0, 1], cur.tx, clamp);
      const ty = interpolate(segT, [0, 1], cur.ty, clamp);

      return (
        <div style={{ position: 'relative', width: stageW, height: stageH, opacity: fadeIn }}>
          <DesktopWindow
            src={cur.src}
            scale={zoom}
            tx={tx}
            ty={ty}
            style={{ width: '100%', height: '100%' }}
            badge={cur.badge}
          />
          <HudCallout
            tone={cur.tone}
            tag={cur.tag}
            message={cur.msg}
            style={{ bottom: 26, left: 26, maxWidth: stageW - 52 }}
          />
        </div>
      );
    }

    // =========================================================================
    // CHAPTER 05 (46.0 - 57.0s): Plex Games Library & 3D GameOpenBox Stage
    // =========================================================================
    if (sec < 57.0) {
      const local = sec - 46.0; // 0..11.0s
      const toBox = interpolate(local, [4.6, 5.1], [0, 1], clamp);
      const zoomLib = interpolate(local, [0, 4.6], [1.0, isPortrait ? 1.22 : 1.12], clamp);
      const zoomBox = interpolate(local, [5.0, 11.0], [1.0, isPortrait ? 1.34 : 1.26], clamp);

      return (
        <div style={{ position: 'relative', width: stageW, height: stageH }}>
          <div style={{ position: 'absolute', inset: 0, opacity: 1 - toBox }}>
            <DesktopWindow
              src="captures/05a-games-library.png"
              scale={zoomLib}
              tx={interpolate(local, [0, 4.6], [0, -40], clamp)}
              style={{ width: '100%', height: '100%' }}
              badge="GamesLibrary.tsx · +15 Coins Learn Lab & Retro Shelves"
            />
          </div>

          {local >= 4.5 ? (
            <div style={{ position: 'absolute', inset: 0, opacity: toBox }}>
              <DesktopWindow
                src="captures/05b-game-open-box.png"
                scale={zoomBox}
                tx={interpolate(local, [5.0, 11.0], [0, isPortrait ? 140 : 120], clamp)}
                ty={interpolate(local, [5.0, 11.0], [0, 15], clamp)}
                style={{ width: '100%', height: '100%' }}
                badge="PhysicalMediaStage.tsx · CSS-3D Open Box + Manual (M)"
              />
              <HudCallout
                tone="emerald"
                tag="GameOpenBox"
                message="3D hinged cartridge case · Daylight Ivory manual · USB & 8BitDo BT"
                style={{ bottom: 26, left: 26, maxWidth: stageW - 52 }}
              />
            </div>
          ) : null}
        </div>
      );
    }

    // =========================================================================
    // CHAPTER 06 (57.0 - 65.0s): 4-Theme Live Switch & Mobile :8443 Gateway + Store
    // =========================================================================
    if (sec < 65.0) {
      const local = sec - 57.0; // 0..8.0s
      // 0..3.6s: 4-way aligned theme wipe; 3.6..8.0s: Mobile :8443 Light -> Dark Hub + Store + Pacing + Terminal
      if (local < 3.6) {
        const themes = [
          { src: 'captures/06a-theme-obsidian.png', name: '01 · Obsidian Avionics' },
          { src: 'captures/06b-theme-toybox.png', name: '02 · Toybox Pop' },
          { src: 'captures/06c-theme-fieldcraft.png', name: '03 · Fieldcraft Atlas' },
          { src: 'captures/06d-theme-maker.png', name: '04 · Maker Bench' },
        ];
        const seg = 3.6 / 4;
        const idx = Math.min(3, Math.floor(local / seg));
        const prevIdx = Math.max(0, idx - 1);
        const segT = (local - idx * seg) / seg;
        const wipePct = idx === 0 ? 100 : interpolate(segT, [0, 0.32], [0, 100], clamp);

        return (
          <div style={{ position: 'relative', width: stageW, height: stageH }}>
            <DesktopWindow
              src={themes[prevIdx].src}
              scale={isPortrait ? 1.12 : 1.02}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
            />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                clipPath: `inset(0 ${100 - wipePct}% 0 0)`,
              }}
            >
              <DesktopWindow
                src={themes[idx].src}
                scale={isPortrait ? 1.12 : 1.02}
                style={{ width: '100%', height: '100%' }}
                badge={themes[idx].name}
              />
            </div>
            <HudCallout
              tone="cyan"
              tag="60fps Theme Engine"
              message={`${themes[idx].name} · Adaptive CSS tokens + per-theme ElevenLabs SFX`}
              style={{ bottom: 26, left: 26, maxWidth: stageW - 52 }}
            />
          </div>
        );
      }

      // 3.6..8.0s: Mobile :8443 Gateway showcase (Light Hub -> Dark Hub, 41-week Store, Pacing MCP, gbot Terminal)
      const gwT = local - 3.6; // 0..4.4s
      const showDarkHub = gwT >= 1.1;
      const enter = spring({ frame: Math.round(gwT * FPS), fps: FPS, config: { damping: 18 } });

      if (!isPortrait) {
        const pw = 365;
        const ph = 772;
        return (
          <div
            style={{
              width: stageW,
              height: stageH,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 32,
              opacity: enter,
              transform: `translate3d(0, ${(1 - enter) * 28}px, 0)`,
            }}
          >
            <PhoneBezel
              src={showDarkHub ? 'captures/06f-parent-hub-dark.png' : 'captures/06e-parent-hub-light.png'}
              width={pw}
              height={ph}
              label={showDarkHub ? ':8443 Hub · Dark' : ':8443 Hub · Light'}
            />
            <PhoneBezel
              src="captures/06g-parent-curriculum-store.png"
              width={pw}
              height={ph}
              label="41-Week Curriculum Store"
            />
            <PhoneBezel
              src="captures/06h-parent-mcp-diff.png"
              width={pw}
              height={ph}
              label="Pacing · Auto-Balance MCP"
            />
            <PhoneBezel
              src="captures/06i-parent-terminal.png"
              width={pw}
              height={ph}
              label="Scoped gbot Terminal"
            />
          </div>
        );
      }

      // 4:5 Portrait: 3 clean fanned phones
      const pw = 324;
      const ph = 686;
      return (
        <div
          style={{
            position: 'relative',
            width: stageW,
            height: stageH,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 16,
            opacity: enter,
          }}
        >
          <PhoneBezel
            src={showDarkHub ? 'captures/06f-parent-hub-dark.png' : 'captures/06e-parent-hub-light.png'}
            width={pw}
            height={ph}
            label="Gateway Hub"
          />
          <PhoneBezel
            src="captures/06g-parent-curriculum-store.png"
            width={pw}
            height={ph}
            style={{ transform: 'translate3d(0, -24px, 0)' }}
            label="41-Wk Store"
          />
          <PhoneBezel
            src={gwT < 2.5 ? 'captures/06h-parent-mcp-diff.png' : 'captures/06i-parent-terminal.png'}
            width={pw}
            height={ph}
            label={gwT < 2.5 ? 'MCP Pacing' : 'gbot CLI'}
          />
        </div>
      );
    }

    // =========================================================================
    // CHAPTER 07 (65.0 - 70.0s): Engineering Changelog Summary Card
    // =========================================================================
    const local = sec - 65.0; // 0..5.0s
    const enter = spring({ frame: Math.round(local * FPS), fps: FPS, config: { damping: 18 } });
    const fadeOut = interpolate(local, [4.55, 5.0], [1, 0], clamp);
    const bullets = [
      '+ Console boot intro, multi-child ProfilePicker & About XploreOS telemetry',
      '+ Spatial StoryWriter + Finder My Art stamps + offline Moonshine Right-Cmd STT',
      '+ XplorePreview photo-to-fillable-PDF loop + GrokBot adaptive Next Challenge PDFs',
      '+ Scoped Compass MCP across Symmetry Deck 12, Phonogram Studio & Ancient Chronicle',
      '+ Plex-style Games Library, CSS-3D GameOpenBox cartridges & two-page manuals',
      '+ 4 60fps visual/acoustic themes + mobile :8443 Gateway & 41-week Curriculum Store',
    ];

    return (
      <div
        style={{
          width: stageW,
          height: stageH,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: fadeOut,
        }}
      >
        <div
          style={{
            width: isPortrait ? stageW - 24 : 1240,
            padding: isPortrait ? '42px 36px' : '44px 52px',
            borderRadius: 24,
            background: 'rgba(13, 18, 28, 0.94)',
            border: '1.5px solid rgba(56, 189, 248, 0.35)',
            boxShadow: '0 32px 96px rgba(0,0,0,0.72)',
            transform: `translate3d(0, ${(1 - enter) * 28}px, 0)`,
            opacity: enter,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28, gap: 20 }}>
            <Img src={staticFile('branding/xploreos-lockup-dark.svg')} style={{ height: isPortrait ? 52 : 62 }} />
            <div
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                background: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid rgba(52, 211, 153, 0.45)',
                fontFamily: FONT_MONO,
                fontSize: 15,
                fontWeight: 700,
                color: '#6EE7B7',
              }}
            >
              BUILD v0.7 · SHIPPED
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: isPortrait ? 16 : 14 }}>
            {bullets.map((line, i) => {
              const rowOp = interpolate(local, [0.25 + i * 0.14, 0.55 + i * 0.14], [0, 1], clamp);
              return (
                <div
                  key={line}
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: isPortrait ? 19 : 21,
                    lineHeight: 1.38,
                    color: '#E2E8F0',
                    opacity: rowOp,
                    transform: `translate3d(${(1 - rowOp) * 18}px, 0, 0)`,
                  }}
                >
                  <span style={{ color: '#34D399', fontWeight: 800 }}>+</span>
                  {line.slice(1)}
                </div>
              );
            })}
          </div>

          <div
            style={{
              marginTop: 30,
              paddingTop: 20,
              borderTop: '1px solid rgba(148, 163, 184, 0.2)',
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
              fontFamily: FONT_MONO,
              fontSize: 15,
              color: '#94A3B8',
            }}
          >
            <span>Fedora 45 Atomic · Sway Wayland · Intel i915 60fps</span>
            <span style={{ color: '#7DD3FC' }}>UID kid nftables Air-Gap · Immutable Bootc Appliance</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <AbsoluteFill
      style={{
        background: '#090C12',
        color: '#F8FAFC',
        fontFamily: FONT_SANS,
        overflow: 'hidden',
      }}
    >
      {/* Subtle engineering blueprint dot grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'radial-gradient(rgba(148, 163, 184, 0.12) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Minimal Top Devlog Chrome Bar */}
      <div
        style={{
          position: 'absolute',
          top: 22,
          left: padX,
          right: padX,
          height: 46,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 50,
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 12,
            padding: '8px 16px',
            borderRadius: 10,
            background: 'rgba(14, 17, 23, 0.9)',
            border: '1px solid rgba(148, 163, 184, 0.26)',
            fontFamily: FONT_MONO,
            fontSize: isPortrait ? 15 : 16,
            fontWeight: 700,
            color: '#E2E8F0',
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              background: chapter.statusColor,
              boxShadow: `0 0 10px ${chapter.statusColor}`,
              display: 'inline-block',
            }}
          />
          <span>
            DEVLOG v0.7 // {chapter.index} · {chapter.label}
          </span>
          {!isPortrait ? (
            <span style={{ color: '#64748B', fontWeight: 500 }}>({chapter.modulePath})</span>
          ) : null}
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 14px',
            borderRadius: 10,
            background: 'rgba(14, 17, 23, 0.9)',
            border: '1px solid rgba(148, 163, 184, 0.22)',
            fontFamily: FONT_MONO,
            fontSize: 14,
            color: '#94A3B8',
          }}
        >
          <span style={{ color: '#34D399' }}>●</span>
          <span>60fps</span>
          <span>·</span>
          <span>{sec.toFixed(1)}s / 70.0s</span>
        </div>
      </div>

      {/* Main Content Stage */}
      <div
        style={{
          position: 'absolute',
          top: topOffset,
          left: padX,
          width: stageW,
          height: stageH,
        }}
      >
        {renderScene()}
      </div>

      {/* Bottom-Safe-Zone Single-Line Burned-In Caption Bar */}
      {caption ? (
        <div
          style={{
            position: 'absolute',
            bottom: isPortrait ? 34 : 24,
            left: padX,
            right: padX,
            display: 'flex',
            justifyContent: 'center',
            zIndex: 55,
          }}
        >
          <div
            style={{
              padding: isPortrait ? '12px 22px' : '11px 24px',
              borderRadius: 12,
              background: 'rgba(14, 17, 23, 0.88)',
              border: '1px solid rgba(148, 163, 184, 0.28)',
              fontFamily: FONT_SANS,
              fontSize: isPortrait ? 21 : 22,
              fontWeight: 600,
              color: '#F8FAFC',
              textAlign: 'center',
              letterSpacing: '-0.01em',
              maxWidth: stageW,
            }}
          >
            {caption}
          </div>
        </div>
      ) : null}

      {/* Hairline progress bar at very bottom */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: 4,
          background: 'rgba(255,255,255,0.08)',
          zIndex: 60,
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${Math.min(100, (sec / 70) * 100)}%`,
            background: 'linear-gradient(90deg, #38BDF8, #10B981, #F59E0B)',
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
