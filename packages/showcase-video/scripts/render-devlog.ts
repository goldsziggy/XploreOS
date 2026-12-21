/**
 * XploreOS Dev Journal v0.7 — 60fps Remotion Renderer + -14 LUFS OS Foley & VO Mixer
 *
 * Produces all 4 H.264 masters (`CRF 17`, `yuv420p`, `-movflags +faststart`, `-14 LUFS`):
 *  1. dist/xploreos-devlog-v07-16x9.mp4
 *  2. dist/xploreos-devlog-v07-16x9-ui-audio-only.mp4
 *  3. dist/xploreos-devlog-v07-4x5.mp4
 *  4. dist/xploreos-devlog-v07-4x5-ui-audio-only.mp4
 * And copies them to `docs/branding/devlogs/`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(PKG_ROOT, '../..');
const PUBLIC_DIR = path.join(PKG_ROOT, 'public');
const SFX_DIR = path.join(PUBLIC_DIR, 'sfx');
const VO_MP3 = path.join(PUBLIC_DIR, 'audio', 'devlog-vo.mp3');
const DIST_DIR = path.join(PKG_ROOT, 'dist');
const DEVLOGS_DIR = path.join(REPO_ROOT, 'docs', 'branding', 'devlogs');

fs.mkdirSync(DIST_DIR, { recursive: true });
fs.mkdirSync(DEVLOGS_DIR, { recursive: true });

const DURATION_SEC = 70.0;

// Exact interaction-frame OS foley cues [timeMs, relativePathInSfxDir, volume]
const FOLEY_CUES: Array<[number, string, number]> = [
  // Ch 01: Console Boot -> ProfilePicker -> About XploreOS
  [60, 'xbox-boot-startup.ogg', 0.85],
  [3000, 'obsidian/window-snap.ogg', 0.65],
  [4600, 'obsidian/press-detent.ogg', 0.70],
  // Ch 02: Spatial Desktop, StoryWriter, Finder, Mac Shortcuts & Moonshine STT
  [6100, 'obsidian/window-snap.ogg', 0.70],
  [11650, 'obsidian/press-detent.ogg', 0.72],
  [12450, 'obsidian/dictation-start.ogg', 0.85],
  [14800, 'obsidian/dictation-stop.ogg', 0.78],
  // Ch 03: Worksheet-to-Fillable-PDF Loop (:8443 + XplorePreview + Next Challenge)
  [18100, 'obsidian/press-detent.ogg', 0.75],
  [21400, 'obsidian/coin-chime.ogg', 0.80],
  [24500, 'fieldcraft/window-snap.ogg', 0.78],
  [27200, 'fieldcraft/press-detent.ogg', 0.72],
  // Ch 04: Compass MCP across Symmetry Deck 12, Phonogram Studio, Ancient Chronicle
  [31100, 'obsidian/window-snap.ogg', 0.75],
  [33400, 'obsidian/hover-tick.ogg', 0.72],
  [36100, 'fieldcraft/theme-switch.ogg', 0.75],
  [38400, 'fieldcraft/press-detent.ogg', 0.75],
  [41100, 'maker/window-snap.ogg', 0.75],
  [43200, 'maker/dictation-start.ogg', 0.80],
  // Ch 05: Plex Games Library & 3D GameOpenBox Stage
  [46100, 'obsidian/window-snap.ogg', 0.75],
  [50750, 'packaging/box-flap-open.ogg', 0.90],
  [52900, 'packaging/manual-page-turn.ogg', 0.88],
  [55100, 'packaging/cart-insert-clunk.ogg', 0.90],
  // Ch 06: 4-Theme Live Switch & :8443 Gateway + 41-Week Curriculum Store
  [57050, 'obsidian/theme-switch.ogg', 0.80],
  [57950, 'toybox/theme-switch.ogg', 0.80],
  [58850, 'fieldcraft/theme-switch.ogg', 0.80],
  [59750, 'maker/theme-switch.ogg', 0.80],
  [60700, 'obsidian/window-snap.ogg', 0.72],
  [62900, 'obsidian/press-detent.ogg', 0.72],
  // Ch 07: Changelog Summary Card
  [65100, 'obsidian/coin-chime.ogg', 0.85],
];

function buildAudioTrack(outPath: string, includeVo: boolean): void {
  const args: string[] = ['-y', '-v', 'warning'];
  args.push('-f', 'lavfi', '-t', String(DURATION_SEC), '-i', 'anullsrc=r=48000:cl=stereo');

  const filters: string[] = [];
  const mixInputs: string[] = ['[0:a]'];
  let idx = 1;

  for (const [ms, rel, baseVol] of FOLEY_CUES) {
    const full = path.join(SFX_DIR, rel);
    if (!fs.existsSync(full)) continue;
    // Duck OS foley gently under voiceover when narrated so VO stays super clear
    const vol = includeVo ? Number((baseVol * 0.42).toFixed(3)) : baseVol;
    args.push('-i', full);
    filters.push(`[${idx}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${vol},adelay=${ms}|${ms}[s${idx}]`);
    mixInputs.push(`[s${idx}]`);
    idx += 1;
  }

  if (includeVo && fs.existsSync(VO_MP3)) {
    args.push('-i', VO_MP3);
    // Start calm builder VO at 1.4s so the console boot startup chime introduces cleanly
    filters.push(`[${idx}:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.18,adelay=1400|1400[vo]`);
    mixInputs.push('[vo]');
    idx += 1;
  }

  filters.push(
    `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`
  );

  args.push(
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[aout]',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-t',
    String(DURATION_SEC),
    outPath
  );
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
}

function muxFinalMaster(videoPath: string, audioPath: string, outPath: string): void {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-v',
      'warning',
      '-i',
      videoPath,
      '-i',
      audioPath,
      '-c:v',
      'copy',
      '-c:a',
      'copy',
      '-shortest',
      '-movflags',
      '+faststart',
      outPath,
    ],
    { stdio: 'inherit' }
  );
}

async function main(): Promise<void> {
  console.log('[render-devlog] Building -14 LUFS audio tracks (narrated + UI-only)...');
  const audioVo = path.join(DIST_DIR, '.tmp-audio-vo.m4a');
  const audioUi = path.join(DIST_DIR, '.tmp-audio-ui.m4a');
  buildAudioTrack(audioVo, true);
  buildAudioTrack(audioUi, false);

  console.log('[render-devlog] Bundling Remotion composition...');
  const serveUrl = await bundle({
    entryPoint: path.join(PKG_ROOT, 'src', 'index.ts'),
    publicDir: PUBLIC_DIR,
  });

  const targets: Array<{ id: string; baseName: string }> = [
    { id: 'Devlog16x9', baseName: 'xploreos-devlog-v07-16x9' },
    { id: 'Devlog4x5', baseName: 'xploreos-devlog-v07-4x5' },
  ];

  for (const target of targets) {
    const rawVideo = path.join(DIST_DIR, `.tmp-${target.baseName}.mp4`);
    const composition = await selectComposition({ serveUrl, id: target.id });
    console.log(
      `[render-devlog] Rendering ${target.id} (${composition.width}x${composition.height} @ ${composition.fps}fps, ${composition.durationInFrames} frames)...`
    );
    await renderMedia({
      composition,
      serveUrl,
      codec: 'h264',
      crf: 17,
      pixelFormat: 'yuv420p',
      concurrency: 6,
      muted: true,
      outputLocation: rawVideo,
      onProgress: ({ progress }) => {
        const pct = Math.round(progress * 100);
        if (pct % 20 === 0) process.stdout.write(`\r[render-devlog] ${target.id}: ${pct}%   `);
      },
    });
    console.log(`\n[render-devlog] Rendered ${target.id} video track.`);

    const narratedOut = path.join(DIST_DIR, `${target.baseName}.mp4`);
    const uiOnlyOut = path.join(DIST_DIR, `${target.baseName}-ui-audio-only.mp4`);
    muxFinalMaster(rawVideo, audioVo, narratedOut);
    muxFinalMaster(rawVideo, audioUi, uiOnlyOut);
    fs.unlinkSync(rawVideo);

    // Copy both masters into docs/branding/devlogs/
    fs.copyFileSync(narratedOut, path.join(DEVLOGS_DIR, path.basename(narratedOut)));
    fs.copyFileSync(uiOnlyOut, path.join(DEVLOGS_DIR, path.basename(uiOnlyOut)));
    console.log(`[render-devlog] Exported ${path.basename(narratedOut)} & ${path.basename(uiOnlyOut)}`);
  }

  fs.unlinkSync(audioVo);
  fs.unlinkSync(audioUi);
  console.log('[render-devlog] ALL 4 MASTERS RENDERED & COPIED TO docs/branding/devlogs/!');
}

main().catch((err) => {
  console.error('[render-devlog] FAILED:', err);
  process.exit(1);
});
