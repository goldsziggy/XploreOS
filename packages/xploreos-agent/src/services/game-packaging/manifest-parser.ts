import type {
  AppManifest,
  GameControlMapping,
  GameManualPage,
  GameMediaType,
  GamePackageSpec,
} from '@xploreos/shared';
import { BUILTIN_CORE_PACKAGES } from './catalog-sync.js';
import { BUILTIN_EXPLORE_PACKAGES } from './zip-extractor.js';
import { BUILTIN_STEM_AI_PACKAGES } from './builtins-stem.js';
import { CONSOLE_META, type PackageSynthesisHints } from './types.js';

export const BUILTIN_GAME_PACKAGES: Record<string, GamePackageSpec> = {
  ...BUILTIN_CORE_PACKAGES,
  ...BUILTIN_EXPLORE_PACKAGES,
  ...BUILTIN_STEM_AI_PACKAGES,
};

export function detectMediaType(app: Partial<AppManifest>, hints?: PackageSynthesisHints): GameMediaType {
  if (hints?.mediaType) return hints.mediaType;
  if (app.packageSpec?.mediaType) return app.packageSpec.mediaType;
  if (app.slug && BUILTIN_GAME_PACKAGES[app.slug]) {
    return BUILTIN_GAME_PACKAGES[app.slug].mediaType;
  }

  const haystack = [
    hints?.platform ?? '',
    app.retro?.engine ?? '',
    app.retro?.mediaPath ?? '',
    app.webapp?.entryUrl ?? '',
    app.slug ?? '',
    app.title ?? '',
    app.subtitle ?? '',
  ]
    .join(' ')
    .toLowerCase();

  if (/\b(snes|super\s*nintendo|super\s*famicom)\b|\.(sfc|smc)\b/.test(haystack)) return 'snes-cart';
  if (
    /\b(gba|game\s*boy\s*advance|gameboy|game\s*boy|gbc|gamegear|game\s*gear|nds|nintendo\s*ds|virtualboy|virtual\s*boy)\b|\.(gba|gb|gbc|gg|nds|vb)\b/.test(
      haystack
    )
  ) {
    return 'gba-cart';
  }
  if (/\b(n64|nintendo\s*64)\b|\.(z64|n64|v64)\b/.test(haystack)) return 'n64-cart';
  if (/\b(genesis|mega\s*drive|megadrive|sega\s*md)\b|\.(md|gen|smd)\b/.test(haystack)) return 'genesis-cart';
  if (/\b(nes|famicom|atari2600|atari\s*2600|8-?bit)\b|\.(nes|a26)\b/.test(haystack)) return 'nes-cart';
  if (
    /\b(dosbox|js-?dos|ms-?dos|dos|wine98|scummvm|cd-?rom|psx|ps1|playstation|saturn|sega\s*saturn|win95|jumpstart|putt-?putt|freddi\s*fish|pajama\s*sam|zoombinis|gizmos|magic\s*school\s*bus)\b|\.(jsdos|iso|cue|chd|cdi)\b/.test(
      haystack
    )
  ) {
    return 'cd-jewel';
  }

  if (app.runner === 'retro') return 'cd-jewel';
  return 'xplore-module';
}

function defaultBoxCode(mediaType: GameMediaType, slug: string): string {
  const prefix = CONSOLE_META[mediaType].codePrefix;
  const tag = slug
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 4)
    .toUpperCase()
    .padEnd(3, 'X');
  return `${prefix}-${tag}-01`;
}

function buildAutoManualPages(
  app: AppManifest,
  mediaType: GameMediaType,
  controls: GameControlMapping[],
  genre: string
): GameManualPage[] {
  const isCd = mediaType === 'cd-jewel';
  const isModule = mediaType === 'xplore-module';
  const mediaNoun = isCd ? 'CD-ROM disc' : isModule ? 'learning module' : 'game cartridge';
  const summary =
    app.subtitle?.trim() ||
    `${app.title} is an offline-ready ${genre.toLowerCase()} experience installed in your XploreOS collection.`;

  return [
    {
      title: app.title,
      subtitle: 'Page 1 · Overview & Story',
      body: `${summary} Launch this ${mediaNoun} straight from your XploreOS Games shelf—your progress and save slots are kept privately for your profile.`,
      bullets: [
        app.economyTier === 'learn'
          ? `Earn +${app.earnCoinsPer15Min || 15} Coins while learning and exploring.`
          : app.economyTier === 'play'
            ? `Arcade & Play title (${app.unlockCostCoins || 20} Coins or Free Explore).`
            : 'Creative workspace — explore freely inside the walled garden.',
        'Runs safely offline inside XploreOS with zero external ads or links.',
      ],
    },
    {
      title: 'Keyboard & Gamepad Controls',
      subtitle: 'Page 2 · Controls Guide',
      body: 'Play using your built-in keyboard and trackpad, or plug in a USB game controller for instant console-style controls.',
      bullets: controls.map((c) => `${c.keys}${c.gamepad ? ` (${c.gamepad})` : ''} — ${c.action}`),
    },
    {
      title: 'Quick Tips & Saving',
      subtitle: 'Page 3 · Explorer Notes',
      body: 'Use Save Slots in the Open Box inspector to keep different adventures organized, and press F12 anytime if you want to hop right back to the XploreOS desktop.',
      bullets: [
        'Press F in Open Box to flip the cover and inspect screenshots.',
        'Use Read Aloud whenever you want instructions read to you.',
        'Ask a grown-up if you want to add new cartridges or CD-ROMs.',
      ],
    },
  ];
}

export function synthesizeGamePackage(app: AppManifest, hints?: PackageSynthesisHints): GamePackageSpec {
  const builtin = BUILTIN_GAME_PACKAGES[app.slug];
  const existing = app.packageSpec;
  const mediaType = detectMediaType(app, hints);
  const meta = CONSOLE_META[mediaType];

  const baseCover =
    hints?.frontCoverUrl ||
    existing?.frontCoverUrl ||
    app.iconUrl ||
    builtin?.frontCoverUrl ||
    '/assets/icon-launchpad.jpg';

  const controlsMap =
    hints?.controlsMap && hints.controlsMap.length > 0
      ? hints.controlsMap
      : existing?.controlsMap && existing.controlsMap.length > 0
        ? existing.controlsMap
        : builtin?.controlsMap ?? meta.controls;

  const genre = hints?.genre || existing?.genre || builtin?.genre || meta.defaultGenre;
  const platformLabel = hints?.platformLabel || existing?.platformLabel || builtin?.platformLabel || meta.platformLabel;
  const releaseYear = hints?.releaseYear ?? existing?.releaseYear ?? builtin?.releaseYear ?? meta.defaultYear;
  const cachedOffline =
    hints?.cachedOffline ??
    existing?.cachedOffline ??
    builtin?.cachedOffline ??
    (app.runner !== 'webapp' || app.webapp?.mode === 'local-bundle');

  const backScreenshots =
    hints?.backScreenshots && hints.backScreenshots.length > 0
      ? hints.backScreenshots
      : existing?.backScreenshots && existing.backScreenshots.length > 0
        ? existing.backScreenshots
        : builtin?.backScreenshots ?? [baseCover];

  const featureBullets =
    hints?.featureBullets && hints.featureBullets.length > 0
      ? hints.featureBullets
      : existing?.featureBullets && existing.featureBullets.length > 0
        ? existing.featureBullets
        : builtin?.featureBullets ?? [
            `${platformLabel} edition configured for 60fps Retina display`,
            `Built-in keyboard & USB gamepad controls mapped automatically`,
            cachedOffline
              ? '100% offline-cached inside XploreOS safe profile storage'
              : 'Allowlisted inside XploreOS walled garden',
          ];

  const manualPages =
    hints?.manualPages && hints.manualPages.length > 0
      ? hints.manualPages
      : existing?.manualPages && existing.manualPages.length > 0
        ? existing.manualPages
        : builtin?.manualPages ?? buildAutoManualPages(app, mediaType, controlsMap, genre);

  return {
    mediaType,
    frontCoverUrl: baseCover,
    backScreenshots,
    releaseYear,
    genre,
    platformLabel,
    cachedOffline,
    tagline: hints?.tagline || existing?.tagline || builtin?.tagline || app.subtitle || `${app.title} on XploreOS`,
    featureBullets,
    accentColor: hints?.accentColor || existing?.accentColor || builtin?.accentColor || meta.accentColor,
    boxCode: hints?.boxCode || existing?.boxCode || builtin?.boxCode || defaultBoxCode(mediaType, app.slug),
    controlsMap,
    manualPages,
  };
}

export function attachPackageSpec(app: AppManifest): AppManifest {
  return {
    ...app,
    packageSpec: synthesizeGamePackage(app),
  };
}
