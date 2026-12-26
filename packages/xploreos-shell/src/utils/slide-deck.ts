export type SlideLayout = 'title' | 'bullets' | 'picture' | 'fact';
export type SlideDeckThemeId = 'sky' | 'sunny' | 'forest' | 'space' | 'maker';

export interface SlideCard {
  id: string;
  layout: SlideLayout;
  title: string;
  body: string;
  imageUrl?: string;
  imageName?: string;
}

export interface SlideDeckDocument {
  version: 1;
  title: string;
  themeId: SlideDeckThemeId;
  slides: SlideCard[];
}

export interface ExternalSlideDeck {
  filename: string;
  folder: 'My Stories' | 'School';
  deck: SlideDeckDocument;
  nonce: number;
}

const VALID_THEME_IDS: ReadonlySet<string> = new Set<SlideDeckThemeId>([
  'sky',
  'sunny',
  'forest',
  'space',
  'maker',
]);

export function createStarterDeck(): SlideDeckDocument {
  return {
    version: 1,
    title: 'MY SPACE PRESENTATION',
    themeId: 'sky',
    slides: [
      {
        id: 'slide-1',
        layout: 'title',
        title: 'Exploring Saturn!',
        body: 'By Explorer · A School Presentation',
      },
      {
        id: 'slide-2',
        layout: 'bullets',
        title: '3 Cool Facts About Saturn',
        body: '• Saturn has dazzling rings made of ice and rock\n• It is the second biggest planet in our solar system\n• Saturn is so light it could float in a giant bathtub!',
      },
      {
        id: 'slide-3',
        layout: 'picture',
        title: 'Our Rocket Ship',
        body: 'Click Art in the toolbar to drop one of your drawings right onto this slide!',
      },
    ],
  };
}

export function parseSlideDeckJson(raw: string, fallbackTitle = 'MY SLIDES'): SlideDeckDocument {
  try {
    const parsed = JSON.parse(raw) as Partial<SlideDeckDocument>;
    const themeId: SlideDeckThemeId =
      typeof parsed.themeId === 'string' && VALID_THEME_IDS.has(parsed.themeId)
        ? (parsed.themeId as SlideDeckThemeId)
        : 'sky';
    const slides: SlideCard[] = Array.isArray(parsed.slides)
      ? parsed.slides
          .filter((s): s is SlideCard => Boolean(s && typeof s === 'object'))
          .map((s, idx) => ({
            id: typeof s.id === 'string' && s.id.trim() ? s.id : `slide-${idx + 1}`,
            layout:
              s.layout === 'title' || s.layout === 'bullets' || s.layout === 'picture' || s.layout === 'fact'
                ? s.layout
                : 'bullets',
            title: typeof s.title === 'string' ? s.title : '',
            body: typeof s.body === 'string' ? s.body : '',
            ...(typeof s.imageUrl === 'string' && s.imageUrl.trim() ? { imageUrl: s.imageUrl.trim() } : {}),
            ...(typeof s.imageName === 'string' && s.imageName.trim() ? { imageName: s.imageName.trim() } : {}),
          }))
      : [];
    if (slides.length === 0) {
      return createStarterDeck();
    }
    return {
      version: 1,
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : fallbackTitle,
      themeId,
      slides,
    };
  } catch {
    return {
      ...createStarterDeck(),
      title: fallbackTitle,
    };
  }
}

export function deckToPlainOutline(deck: SlideDeckDocument): string {
  return [
    deck.title,
    '',
    ...deck.slides.flatMap((slide, idx) => [
      `Slide ${idx + 1}: ${slide.title || 'Untitled Slide'}`,
      slide.body || '',
      '',
    ]),
  ].join('\n');
}
