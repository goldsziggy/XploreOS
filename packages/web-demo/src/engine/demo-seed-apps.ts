import type { AppManifest } from '@xploreos/shared';

export const DEMO_ROCKET_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
  <rect width="240" height="240" fill="#FFFFFF"/>
  <g fill="none" stroke="#18181B" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M120 24 C152 60 162 110 156 158 L84 158 C78 110 88 60 120 24 Z"/>
    <circle cx="120" cy="94" r="20"/>
    <path d="M84 132 L54 166 L84 166 Z"/>
    <path d="M156 132 L186 166 L156 166 Z"/>
    <path d="M98 158 L106 196 L120 176 L134 196 L142 158"/>
    <circle cx="42" cy="54" r="6"/>
    <circle cx="196" cy="70" r="8"/>
    <path d="M188 40 L194 40 M191 37 L191 43"/>
  </g>
</svg>`;

export const DEMO_DINO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
  <rect width="240" height="240" fill="#FFFFFF"/>
  <g fill="none" stroke="#18181B" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M56 172 C56 124 88 104 128 104 C148 104 156 80 154 58 C154 44 166 36 184 36 C198 36 206 46 206 58 C206 70 192 78 176 78 C172 104 172 142 158 172"/>
    <path d="M56 172 L30 164 L56 146"/>
    <path d="M74 172 L74 204 M98 172 L98 204 M134 172 L134 204 M156 172 L156 204"/>
    <path d="M76 112 L84 96 L94 108 L106 94 L116 105"/>
    <circle cx="182" cy="52" r="3" fill="#18181B"/>
    <path d="M188 64 Q198 64 202 60"/>
  </g>
</svg>`;

export const DEMO_SATURN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
  <rect width="240" height="240" fill="#FFFFFF"/>
  <g fill="none" stroke="#18181B" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="120" cy="120" r="48"/>
    <ellipse cx="120" cy="120" rx="94" ry="26" transform="rotate(-18 120 120)"/>
    <circle cx="48" cy="58" r="8"/>
    <path d="M188 46 L194 60 L208 60 L196 68 L200 82 L188 74 L176 82 L180 68 L168 60 L182 60 Z"/>
  </g>
</svg>`;

function mkApp(
  slug: string,
  title: string,
  subtitle: string,
  runner: AppManifest['runner'],
  economyTier: AppManifest['economyTier'],
  iconUrl: string,
  opts?: Partial<AppManifest>
): AppManifest {
  return {
    slug,
    title,
    subtitle,
    runner,
    economyTier,
    iconUrl,
    visible: true,
    earnCoinsPer15Min: economyTier === 'play' ? 0 : 15,
    dailyEarnCap: economyTier === 'play' ? 0 : 60,
    maxMilestoneCoinsPerHour: economyTier === 'play' ? 0 : 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    ...opts,
  };
}

export const DEMO_APPS_CATALOG: AppManifest[] = [
  mkApp('grokbot-pal', 'COMPASS AI BUDDY', 'Your Safe Socratic Explorer Helper', 'builtin', 'learn', '/assets/card-grokbot-pal.jpg', { maxMilestoneCoinsPerHour: 30 }),
  mkApp('education-center', 'EDUCATION CENTER', 'Grades K–2 Honors Practice & Assigned Work', 'builtin', 'learn', '/assets/icon-launchpad.jpg', { subjects: ['math', 'reading', 'writing', 'science', 'logic'], gradePacks: ['K', '1', '2'] }),
  mkApp('xplore-preview', 'XPLORE PREVIEW', 'Daylight Ivory Fillable PDFs & Scratch Pencil', 'builtin', 'learn', '/assets/icon-story-writer.png', { subjects: ['math', 'reading'], gradePacks: ['K', '1', '2'] }),
  mkApp('story-writer', 'STORY WRITER', 'Write Stories with Compass Margin Seeds', 'builtin', 'create', '/assets/icon-story-writer.png', { earnCoinsPer15Min: 10, subjects: ['writing'] }),
  mkApp('clubhouse-mail', 'CLUBHOUSE MAIL', 'Family Postcards & Quest Rewards', 'builtin', 'create', '/assets/icon-clubhouse-mail.png', { earnCoinsPer15Min: 5 }),
  mkApp('finder', 'XPLORE FINDER', 'Your Desk Folders, Stories, Art & School', 'builtin', 'create', '/assets/icon-finder.png', { earnCoinsPer15Min: 0, dailyEarnCap: 0 }),
  mkApp('phonogram-chunk-studio', 'PHONOGRAM & CHUNK STUDIO', 'Magnetic Phonogram Tiles & Pure Phonemes', 'builtin', 'learn', '/assets/card-spell-o-matic.jpg', { subjects: ['reading'], gradePacks: ['K', '1', '2'] }),
  mkApp('ancient-chronicle', 'ANCIENT CHRONICLE', 'World History Timeline & Desk Companion', 'builtin', 'learn', '/assets/icon-map.svg', { subjects: ['reading'], gradePacks: ['1', '2'] }),
  mkApp('scrunchmap-caller', 'SCRUNCHMAP CALLER', 'Physical Map Radio Caller & Compass Bearing', 'builtin', 'learn', '/assets/icon-map.svg', { subjects: ['science'], gradePacks: ['1', '2'] }),
  mkApp('luk-logic-deck', 'SYMMETRY DECK 12', 'miniLUK 12-Tile Spatial Logic Patterns', 'webapp', 'learn', '/assets/card-luk-logic-deck.svg', { subjects: ['logic', 'math'], gradePacks: ['K', '1', '2'], webapp: { mode: 'local-bundle', entryUrl: '/games/luk-logic-deck/index.html', allowedDomains: [] } }),
  mkApp('clockwork-bug-bot', 'CLOCKWORK BUG-BOT', "Sir Clanks-a-Lot's Time & Coding Quest", 'webapp', 'learn', '/assets/card-bug-bot-clock.jpg', { subjects: ['logic', 'math'], gradePacks: ['K', '1', '2'], webapp: { mode: 'local-bundle', entryUrl: '/games/clockwork-bug-bot/index.html', allowedDomains: [] } }),
  mkApp('wrap-ups-drill', 'WRAP-UPS DRILL', 'Rapid Fact Fluency & Integer Bar Chains', 'webapp', 'learn', '/assets/card-wrap-ups-drill.svg', { subjects: ['math'], gradePacks: ['K', '1', '2'], webapp: { mode: 'local-bundle', entryUrl: '/games/wrap-ups-drill/index.html', allowedDomains: [] } }),
  mkApp('tenfold', 'TENFOLD', 'Pop-Up Base-10 Construct Adventure', 'webapp', 'learn', '/assets/card-tenfold.webp', { subjects: ['math', 'logic'], gradePacks: ['K', '1', '2'], webapp: { mode: 'local-bundle', entryUrl: '/games/tenfold/index.html', allowedDomains: [] } }),
  mkApp('glyphkin', 'GLYPHKIN', 'The Unbound Archipelago · 560-Monster Typing RPG', 'webapp', 'learn', '/assets/card-glyphkin.webp', { subjects: ['typing', 'reading', 'logic'], gradePacks: ['K', '1', '2'], webapp: { mode: 'local-bundle', entryUrl: '/games/glyphkin/index.html', allowedDomains: [] } }),
  mkApp('greenhollow', 'GREENHOLLOW VALLEY', 'An Original Valley of Learning Places', 'webapp', 'learn', '/assets/card-greenhollow.svg', { subjects: ['math', 'reading', 'typing'], gradePacks: ['K', '1', '2'], webapp: { mode: 'local-bundle', entryUrl: '/games/greenhollow/index.html', allowedDomains: [] } }),
  mkApp('pie-patrol', 'CUSTARD PIE PATROL!', 'Slapstick Custard Trampoline Arcade', 'webapp', 'play', '/assets/card-pie-patrol.jpg', { unlockCostCoins: 20, webapp: { mode: 'local-bundle', entryUrl: '/games/pie-patrol/index.html', allowedDomains: [] } }),
];
