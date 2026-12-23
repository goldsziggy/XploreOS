import type { ChildActiveSurface } from '@xploreos/shared';
import type { KidActivityHeartbeatPayload } from './api';

export interface ActiveWorksheetInfo {
  id: string | null;
  title: string | null;
  filled: number;
  total: number;
}

export interface ActivityHeartbeatContext {
  phase: 'picker' | 'desk' | 'parent';
  focusedWindow: string | null;
  openWindows: string[];
  activeGame: { slug: string; title: string } | null;
  aiDisplayName: string;
  writerWindowTitle: string;
  slidesWindowTitle: string;
  gamesWindowTitle: string;
  finderFolder: string;
  educationCenterGrade: string | null;
  educationCenterSubject: string | null;
  activeWorksheet: ActiveWorksheetInfo | null;
  previewWindowTitle: string;
  curriculumTitles: Record<string, string>;
  idleSeconds: number;
}

export function resolveWindowTitle(
  windowId: string,
  ctx: Pick<
    ActivityHeartbeatContext,
    | 'activeGame'
    | 'aiDisplayName'
    | 'writerWindowTitle'
    | 'slidesWindowTitle'
    | 'gamesWindowTitle'
    | 'finderFolder'
    | 'previewWindowTitle'
    | 'curriculumTitles'
  >
): string {
  switch (windowId) {
    case 'finder':
      return ctx.finderFolder ? `Finder — ${ctx.finderFolder}` : 'Finder';
    case 'education-center':
      return 'Education Center';
    case 'apps':
      return 'Apps';
    case 'games':
      return ctx.gamesWindowTitle || 'Games';
    case 'writer':
      return ctx.writerWindowTitle ? `Xplore Docs — ${ctx.writerWindowTitle}` : 'Xplore Docs';
    case 'slides':
      return ctx.slidesWindowTitle ? `Slide Studio — ${ctx.slidesWindowTitle}` : 'Slide Studio';
    case 'xplore-preview':
      return ctx.previewWindowTitle || 'XplorePreview';
    case 'mail':
      return 'Clubhouse Mail';
    case 'grokbot':
      return `Ask ${ctx.aiDisplayName}`;
    case 'active-game':
      return ctx.activeGame?.title || 'Game';
    case 'telemetry':
      return 'About XploreOS';
    case 'personalize':
      return 'Personalize';
    default:
      return ctx.curriculumTitles[windowId] || windowId;
  }
}

export function buildKidActivityHeartbeat(ctx: ActivityHeartbeatContext): KidActivityHeartbeatPayload {
  const idleSeconds = Math.max(0, Math.floor(ctx.idleSeconds));
  const openWindowTitles = ctx.openWindows.map((id) => resolveWindowTitle(id, ctx));
  const openWindowsCount = ctx.openWindows.length;

  let baseSurface: ChildActiveSurface = 'desktop';
  let activeAppSlug: string | null = null;
  let activeAppTitle = 'Desktop';
  let activeDetail: string | null = null;
  let activeWorksheetId: string | null = null;
  let activeWorksheetProgress: { filled: number; total: number } | null = null;
  let activeGameTitle: string | null = null;

  if (ctx.phase === 'picker') {
    baseSurface = 'profile_picker';
    activeAppSlug = null;
    activeAppTitle = 'Profile Picker';
    activeDetail = 'Choosing Explorer profile';
  } else if (!ctx.focusedWindow) {
    baseSurface = 'desktop';
    activeAppSlug = null;
    activeAppTitle = 'Desktop';
    activeDetail =
      openWindowsCount > 0
        ? `${openWindowsCount} ${openWindowsCount === 1 ? 'window' : 'windows'} open`
        : 'Desktop home';
  } else {
    switch (ctx.focusedWindow) {
      case 'xplore-preview': {
        baseSurface = 'worksheet';
        activeAppSlug = 'xplore-preview';
        activeAppTitle = 'XplorePreview';
        activeWorksheetId = ctx.activeWorksheet?.id ?? null;
        if (ctx.activeWorksheet && ctx.activeWorksheet.total > 0) {
          activeWorksheetProgress = {
            filled: Math.max(0, ctx.activeWorksheet.filled),
            total: Math.max(0, ctx.activeWorksheet.total),
          };
        }
        const cleanedPreviewTitle = ctx.previewWindowTitle
          .replace(/\s*—\s*XplorePreview.*$/i, '')
          .trim();
        activeDetail =
          ctx.activeWorksheet?.title?.trim() ||
          (cleanedPreviewTitle && cleanedPreviewTitle !== 'XplorePreview' ? cleanedPreviewTitle : 'Worksheet');
        break;
      }
      case 'education-center': {
        baseSurface = 'education_center';
        activeAppSlug = 'education-center';
        activeAppTitle = 'Education Center';
        const parts = [ctx.educationCenterGrade, ctx.educationCenterSubject].filter(
          (part): part is string => Boolean(part && part.trim())
        );
        activeDetail = parts.length > 0 ? parts.join(' · ') : 'Schoolwork';
        break;
      }
      case 'active-game': {
        baseSurface = 'game';
        activeAppSlug = ctx.activeGame?.slug ?? 'active-game';
        activeAppTitle = ctx.activeGame?.title ?? 'Game';
        activeGameTitle = ctx.activeGame?.title ?? null;
        activeDetail = ctx.activeGame?.title ?? 'Playing game';
        break;
      }
      case 'games': {
        baseSurface = 'game';
        activeAppSlug = 'games';
        activeAppTitle = 'Games Library';
        const openBoxPrefix = 'Games — Open Box · ';
        if (ctx.gamesWindowTitle.startsWith(openBoxPrefix)) {
          activeGameTitle = ctx.gamesWindowTitle.slice(openBoxPrefix.length).trim() || null;
        }
        activeDetail = ctx.gamesWindowTitle || 'Games — Library';
        break;
      }
      case 'writer': {
        baseSurface = 'app';
        activeAppSlug = 'story-writer';
        activeAppTitle = 'Xplore Docs';
        activeDetail = ctx.writerWindowTitle || 'Untitled Story';
        break;
      }
      case 'slides': {
        baseSurface = 'app';
        activeAppSlug = 'slide-studio';
        activeAppTitle = 'Slide Studio';
        activeDetail = ctx.slidesWindowTitle || 'Presentation';
        break;
      }
      case 'finder': {
        baseSurface = 'app';
        activeAppSlug = 'finder';
        activeAppTitle = 'Finder';
        activeDetail = ctx.finderFolder || 'Desktop';
        break;
      }
      case 'mail': {
        baseSurface = 'app';
        activeAppSlug = 'clubhouse-mail';
        activeAppTitle = 'Clubhouse Mail';
        activeDetail = 'Family Inbox';
        break;
      }
      case 'grokbot': {
        baseSurface = 'app';
        activeAppSlug = 'grokbot-pal';
        activeAppTitle = `Ask ${ctx.aiDisplayName}`;
        activeDetail = `Chatting with ${ctx.aiDisplayName}`;
        break;
      }
      case 'apps': {
        baseSurface = 'app';
        activeAppSlug = 'apps';
        activeAppTitle = 'Apps Launcher';
        activeDetail = 'Browsing apps';
        break;
      }
      case 'telemetry': {
        baseSurface = 'app';
        activeAppSlug = 'telemetry';
        activeAppTitle = 'About XploreOS';
        activeDetail = 'System Telemetry';
        break;
      }
      case 'personalize': {
        baseSurface = 'app';
        activeAppSlug = 'personalize';
        activeAppTitle = 'Personalize';
        activeDetail = 'Desktop Theme & Guide';
        break;
      }
      default: {
        baseSurface = 'app';
        activeAppSlug = ctx.focusedWindow;
        activeAppTitle = ctx.curriculumTitles[ctx.focusedWindow] || ctx.focusedWindow;
        activeDetail = activeAppTitle;
        break;
      }
    }
  }

  const activeSurface: ChildActiveSurface = idleSeconds >= 120 ? 'idle' : baseSurface;

  return {
    activeSurface,
    activeAppSlug,
    activeAppTitle,
    activeDetail,
    activeWorksheetId,
    activeWorksheetProgress,
    activeGameTitle,
    openWindowsCount,
    openWindowTitles,
    idleSeconds,
  };
}
