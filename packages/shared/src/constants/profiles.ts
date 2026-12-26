export const ANIMATED_GUIDE_IDS = ['tumble', 'wren', 'juniper', 'bramble', 'pebble'] as const;
export type AnimatedGuideId = (typeof ANIMATED_GUIDE_IDS)[number];

export interface AnimatedGuideMeta {
  id: AnimatedGuideId;
  label: string;
  species: string;
  sheetUrl: string;
  portraitUrl: string;
  accentBg: string;
}

export const ANIMATED_GUIDE_META: Record<AnimatedGuideId, AnimatedGuideMeta> = {
  tumble: {
    id: 'tumble',
    label: 'Tumble',
    species: 'Badger',
    sheetUrl: '/games/guides/tumble/sheet.png',
    portraitUrl: '/games/guides/tumble/portrait.jpg',
    accentBg: 'rgba(56, 189, 248, 0.16)',
  },
  wren: {
    id: 'wren',
    label: 'Wren',
    species: 'Songbird',
    sheetUrl: '/games/guides/wren/sheet.png',
    portraitUrl: '/games/guides/wren/portrait.jpg',
    accentBg: 'rgba(16, 185, 129, 0.16)',
  },
  juniper: {
    id: 'juniper',
    label: 'Juniper',
    species: 'Otter',
    sheetUrl: '/games/guides/juniper/sheet.png',
    portraitUrl: '/games/guides/juniper/portrait.jpg',
    accentBg: 'rgba(14, 165, 233, 0.16)',
  },
  bramble: {
    id: 'bramble',
    label: 'Bramble',
    species: 'Dragon',
    sheetUrl: '/games/guides/bramble/sheet.png',
    portraitUrl: '/games/guides/bramble/portrait.jpg',
    accentBg: 'rgba(249, 115, 22, 0.16)',
  },
  pebble: {
    id: 'pebble',
    label: 'Pebble',
    species: 'Tortoise',
    sheetUrl: '/games/guides/pebble/sheet.png',
    portraitUrl: '/games/guides/pebble/portrait.jpg',
    accentBg: 'rgba(168, 85, 247, 0.16)',
  },
};

export function isAnimatedGuideId(value: unknown): value is AnimatedGuideId {
  return typeof value === 'string' && (ANIMATED_GUIDE_IDS as readonly string[]).includes(value);
}

export const PROFILE_AVATARS = [
  { id: 'tumble', guideId: 'tumble' as AnimatedGuideId, url: '/games/guides/tumble/sheet.png', label: 'Tumble (Badger)' },
  { id: 'wren', guideId: 'wren' as AnimatedGuideId, url: '/games/guides/wren/sheet.png', label: 'Wren (Songbird)' },
  { id: 'juniper', guideId: 'juniper' as AnimatedGuideId, url: '/games/guides/juniper/sheet.png', label: 'Juniper (Otter)' },
  { id: 'bramble', guideId: 'bramble' as AnimatedGuideId, url: '/games/guides/bramble/sheet.png', label: 'Bramble (Dragon)' },
  { id: 'pebble', guideId: 'pebble' as AnimatedGuideId, url: '/games/guides/pebble/sheet.png', label: 'Pebble (Tortoise)' },
] as const;

export const PARENT_AVATAR_URL = '/assets/avatar-parent.png';

/** Paint-style SVGs kept on disk for one release. Existing profile rows still store these. */
export const LEGACY_AVATAR_URLS: Record<string, string> = {
  '/assets/avatar-fox.svg': '/assets/avatar-fox.png',
  '/assets/avatar-owl.svg': '/assets/avatar-owl.png',
  '/assets/avatar-bear.svg': '/assets/avatar-bear.png',
  '/assets/avatar-star.svg': '/assets/avatar-sunflower.png',
  '/assets/avatar-parent.svg': '/assets/avatar-parent.png',
};

const LEGACY_AVATAR_TO_GUIDE: Record<string, AnimatedGuideId> = {
  fox: 'tumble',
  hedgehog: 'tumble',
  squirrel: 'tumble',
  owl: 'wren',
  duckling: 'wren',
  ladybug: 'wren',
  mom: 'wren',
  rabbit: 'juniper',
  deer: 'juniper',
  kitten: 'juniper',
  bear: 'bramble',
  sunflower: 'bramble',
  star: 'bramble',
  dad: 'bramble',
  frog: 'pebble',
  parent: 'pebble',
  grandma: 'pebble',
};

export function canonicalAvatarUrl(url: string): string {
  return LEGACY_AVATAR_URLS[url] ?? url;
}

export function isAllowedProfileAvatarUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (url.startsWith('/assets/avatar-')) return true;
  return /^\/games\/guides\/(tumble|wren|juniper|bramble|pebble)\/(sheet\.png|portrait\.jpg)$/.test(url);
}

export function resolveAvatarGuideId(
  avatarUrl?: string | null,
  fallbackGuideId?: string | null
): AnimatedGuideId {
  const raw = (avatarUrl ?? '').trim().toLowerCase();
  const guidePathMatch = /\/games\/guides\/(tumble|wren|juniper|bramble|pebble)(?:\/|$)/.exec(raw);
  if (guidePathMatch && isAnimatedGuideId(guidePathMatch[1])) {
    return guidePathMatch[1];
  }
  if (isAnimatedGuideId(raw)) {
    return raw;
  }
  const legacyMatch = /\/assets\/avatar-([a-z0-9_-]+)\.(?:png|jpe?g|svg|webp)$/i.exec(raw);
  if (legacyMatch) {
    const key = legacyMatch[1];
    if (key !== 'parent' && key !== 'grandma' && key !== 'mom' && key !== 'dad' && isAnimatedGuideId(fallbackGuideId)) {
      return fallbackGuideId;
    }
    if (key in LEGACY_AVATAR_TO_GUIDE) {
      return LEGACY_AVATAR_TO_GUIDE[key];
    }
  }
  if (isAnimatedGuideId(fallbackGuideId)) {
    return fallbackGuideId;
  }
  return 'tumble';
}

export function guideSpriteSheetUrl(guideId: AnimatedGuideId): string {
  return ANIMATED_GUIDE_META[guideId].sheetUrl;
}

export function guidePortraitUrl(guideId: AnimatedGuideId): string {
  return ANIMATED_GUIDE_META[guideId].portraitUrl;
}

export const FIRST_CHILD_ID = 'child-explorer';
export const PARENT_PROFILE_ID = 'parent';
