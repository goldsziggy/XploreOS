export interface DevlogChapter {
  id: string;
  index: string;
  label: string;
  modulePath: string;
  statusColor: string;
  startSec: number;
  endSec: number;
}

export const FPS = 60;
export const DURATION_SEC = 70;
export const TOTAL_FRAMES = FPS * DURATION_SEC; // 4,200 frames

export const CHAPTERS: DevlogChapter[] = [
  {
    id: 'boot',
    index: '01',
    label: 'CONSOLE BOOT & PICKER',
    modulePath: 'os/plymouth · ProfilePicker.tsx',
    statusColor: '#38BDF8',
    startSec: 0,
    endSec: 6,
  },
  {
    id: 'desktop',
    index: '02',
    label: 'DESKTOP, WRITER & LOCAL STT',
    modulePath: 'packages/xploreos-shell',
    statusColor: '#10B981',
    startSec: 6,
    endSec: 18,
  },
  {
    id: 'worksheets',
    index: '03',
    label: 'XPLORE PREVIEW & PDF LOOP',
    modulePath: 'XplorePreview.tsx · :8443',
    statusColor: '#38BDF8',
    startSec: 18,
    endSec: 31,
  },
  {
    id: 'mcp',
    index: '04',
    label: 'COMPASS MCP CURRICULUM',
    modulePath: 'curriculum-mcp.ts · mcp:kid_tutor',
    statusColor: '#F59E0B',
    startSec: 31,
    endSec: 46,
  },
  {
    id: 'games',
    index: '05',
    label: 'GAMES LIBRARY & 3D OPEN BOX',
    modulePath: 'GamesLibrary.tsx · GameOpenBox.tsx',
    statusColor: '#FB7185',
    startSec: 46,
    endSec: 57,
  },
  {
    id: 'gateway',
    index: '06',
    label: '4 THEMES & :8443 STORE',
    modulePath: 'packages/parent-dashboard',
    statusColor: '#10B981',
    startSec: 57,
    endSec: 65,
  },
  {
    id: 'changelog',
    index: '07',
    label: 'BUILD v0.7 CHANGELOG',
    modulePath: 'Fedora 45 Atomic · Sway Wayland',
    statusColor: '#38BDF8',
    startSec: 65,
    endSec: 70,
  },
];

export interface CaptionCue {
  startSec: number;
  endSec: number;
  text: string;
}

export const CAPTIONS: CaptionCue[] = [
  { startSec: 0.2, endSec: 3.3, text: 'Console boot sequence on Fedora 45 Atomic + Wayland (Immutable x86_64 Appliance)' },
  { startSec: 3.3, endSec: 6.0, text: 'Multi-child ProfilePicker (Leo & Maximilian) -> obsidian desktop + nftables air-gap' },
  { startSec: 6.0, endSec: 11.8, text: 'Real spatial windows: StoryWriter ivory pages, Finder My Art stamps & ClubhouseMail' },
  { startSec: 11.8, endSec: 18.0, text: 'Mac keyboard shortcuts (⌘S, Cmd+Arrows) + offline Right Cmd speech-to-text via Moonshine' },
  { startSec: 18.0, endSec: 24.5, text: 'Snap paper worksheet on :8443 -> auto-deskewed AcroForm PDF in XplorePreview' },
  { startSec: 24.5, endSec: 31.0, text: 'Compass pulses Box #6 [mcp: pdf.pulse_field] -> auto-grade 11/12 -> Next Challenge vector PDF' },
  { startSec: 31.0, endSec: 36.0, text: 'Symmetry Deck 12: CSS-3D verification tray + [mcp: luk.pulse_tiles(4, 9)] Socratic hints' },
  { startSec: 36.0, endSec: 41.0, text: 'Phonogram & Chunk Studio: [mcp: phonogram.place_tiles(["l","igh","t"])] + daily poem' },
  { startSec: 41.0, endSec: 46.0, text: 'Ancient Chronicle 44-chapter timeline + ScrunchMap Radio Caller [mcp: compass.set_bearing]' },
  { startSec: 46.0, endSec: 51.0, text: 'Plex-style Games Library: built-in Learn modules (+15 Coins) & EmuBrowser retro shelves' },
  { startSec: 51.0, endSec: 57.0, text: 'CSS-3D GameOpenBox: hinged cartridge box, Daylight Ivory manual, save slots & 8BitDo BT' },
  { startSec: 57.0, endSec: 60.8, text: 'Live 60fps theme switch: Obsidian -> Toybox Pop -> Fieldcraft Atlas -> Maker Bench' },
  { startSec: 60.8, endSec: 65.0, text: 'Mobile :8443 Parent Gateway: Light/Dark Live Tiles, 41-week Store, MCP Pacing & gbot CLI' },
  { startSec: 65.0, endSec: 70.0, text: 'XploreOS v0.7 · Air-gapped real computer for kids · Zero ads · 100% local voice & PDF' },
];

export function getActiveChapter(sec: number): DevlogChapter {
  return CHAPTERS.find((c) => sec >= c.startSec && sec < c.endSec) ?? CHAPTERS[CHAPTERS.length - 1];
}

export function getActiveCaption(sec: number): string {
  return CAPTIONS.find((c) => sec >= c.startSec && sec < c.endSec)?.text ?? '';
}
