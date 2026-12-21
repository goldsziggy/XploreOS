import { SHELL_APP_SLUGS, type AppManifest } from '@xploreos/shared';

export interface ChecklistLaunchItem {
  id: string;
  kind: string;
  title: string;
  subject: string;
  appSlug?: string | null;
  skillId?: string | null;
  tool?: string | null;
  worksheetId?: string | null;
  status?: string;
}

export type ChecklistLaunchResolution =
  | {
      type: 'target';
      target: string;
      label: string;
      prefillStoryTitle?: string;
      worksheetId?: string;
    }
  | {
      type: 'launcher';
      label: string;
    };

function findAppBySubject(apps: AppManifest[], subjects: string[]): AppManifest | undefined {
  const wanted = new Set(subjects.map((s) => s.toLowerCase()));
  return (
    apps.find(
      (app) =>
        app.visible !== false &&
        app.economyTier === 'learn' &&
        Array.isArray(app.subjects) &&
        app.subjects.some((subj) => wanted.has(subj.toLowerCase()))
    ) ??
    apps.find(
      (app) =>
        app.visible !== false &&
        Array.isArray(app.subjects) &&
        app.subjects.some((subj) => wanted.has(subj.toLowerCase()))
    )
  );
}

function normalizeToolSlug(rawTool: string): string {
  const tool = rawTool.trim().toLowerCase();
  if (tool === 'writer' || tool === 'story-writer' || tool === 'storywriter') {
    return SHELL_APP_SLUGS.storyWriter;
  }
  if (tool === 'mail' || tool === 'clubhouse-mail') {
    return SHELL_APP_SLUGS.mail;
  }
  if (tool === 'paint' || tool === 'tuxpaint' || tool === 'art' || tool === 'drawing') {
    return 'tuxpaint';
  }
  if (tool === 'compass' || tool === 'grokbot' || tool === 'grokbot-pal' || tool === 'sparky') {
    return 'grokbot-pal';
  }
  if (tool === 'finder' || tool === 'files' || tool === 'desk') {
    return SHELL_APP_SLUGS.finder;
  }
  if (tool === 'xplore-preview' || tool === 'preview' || tool === 'pdf' || tool === 'worksheet') {
    return 'xplore-preview';
  }
  return tool;
}

/**
 * Resolves a daily checklist sidebar task into an OS app or curriculum launch target
 * so clicking any task opens a real XploreOS app or activity instead of doing nothing.
 */
export function resolveChecklistLaunchTarget(
  item: ChecklistLaunchItem,
  visibleApps: AppManifest[] = []
): ChecklistLaunchResolution {
  const title = (item.title || '').trim();
  const lowerTitle = title.toLowerCase();
  const subject = (item.subject || '').trim().toLowerCase();

  // 0. Assigned worksheet PDF item -> launch XplorePreview directly
  const explicitWorksheetId = item.worksheetId?.trim();
  if (explicitWorksheetId) {
    return {
      type: 'target',
      target: 'xplore-preview',
      label: title || 'Worksheet',
      worksheetId: explicitWorksheetId,
    };
  }

  // 1. Explicit appSlug on the checklist item (e.g. lunchbox-lab, keyboard-meadow, xplore-preview)
  const explicitAppSlug = item.appSlug?.trim().toLowerCase();
  if (explicitAppSlug) {
    const normalized = normalizeToolSlug(explicitAppSlug);
    return {
      type: 'target',
      target: normalized,
      label: title || normalized,
      ...(normalized === SHELL_APP_SLUGS.storyWriter && title ? { prefillStoryTitle: title } : {}),
    };
  }

  // 2. Explicit tool on turn-in or creative tasks (e.g. story-writer, tuxpaint, xplore-preview)
  const explicitTool = item.tool?.trim().toLowerCase();
  if (explicitTool) {
    const normalized = normalizeToolSlug(explicitTool);
    return {
      type: 'target',
      target: normalized,
      label: title || normalized,
      ...(normalized === SHELL_APP_SLUGS.storyWriter && title ? { prefillStoryTitle: title } : {}),
    };
  }

  // 3. Explicit skillId routing
  const skillId = item.skillId?.trim().toLowerCase() ?? '';
  if (skillId) {
    if (skillId.startsWith('bible') || skillId.includes('verse')) {
      return { type: 'target', target: 'greenhollow', label: title || 'Verse Lantern' };
    }
    if (skillId.startsWith('typing') || skillId.includes('key')) {
      return { type: 'target', target: 'keyboard-meadow', label: title || 'Keyboard Meadow' };
    }
    if (skillId.startsWith('math')) {
      const mathApp = visibleApps.find((a) => a.slug === 'lunchbox-lab') ?? findAppBySubject(visibleApps, ['math']);
      return { type: 'target', target: mathApp?.slug ?? 'lunchbox-lab', label: title || 'Math Lab' };
    }
    if (skillId.startsWith('read') || skillId.startsWith('spell') || skillId.startsWith('phon')) {
      const readApp = visibleApps.find((a) => a.slug === 'spell-o-matic') ?? findAppBySubject(visibleApps, ['reading']);
      return { type: 'target', target: readApp?.slug ?? 'spell-o-matic', label: title || 'Reading Lab' };
    }
  }

  // 4. Smart subject & title matching against XploreOS apps
  if (subject === 'typing' || /\b(typing|keyboard|keys?)\b/.test(lowerTitle)) {
    const typingApp = visibleApps.find((a) => a.slug === 'keyboard-meadow') ?? findAppBySubject(visibleApps, ['typing']);
    return { type: 'target', target: typingApp?.slug ?? 'keyboard-meadow', label: title || 'Keyboard Meadow' };
  }

  if (subject === 'writing' || /\b(story|stories|write|writing|journal|essay|poem)\b/.test(lowerTitle)) {
    return {
      type: 'target',
      target: SHELL_APP_SLUGS.storyWriter,
      label: title || 'Story Writer',
      prefillStoryTitle: title || 'Story Time',
    };
  }

  if (subject === 'bible' || /\b(verse|bible|scripture|psalm|proverb|memory verse)\b/.test(lowerTitle)) {
    // Greenhollow Valley contains the built-in Verse Lantern practice & recital station
    return { type: 'target', target: 'greenhollow', label: title || 'Verse Lantern' };
  }

  if (subject === 'math' || /\b(math|count|number|fraction|addition|subtraction|multiply|puzzle)\b/.test(lowerTitle)) {
    const mathApp = visibleApps.find((a) => a.slug === 'lunchbox-lab') ?? findAppBySubject(visibleApps, ['math']);
    return { type: 'target', target: mathApp?.slug ?? 'lunchbox-lab', label: title || 'Math Lab' };
  }

  if (subject === 'reading' || subject === 'language_arts' || /\b(read|reading|spell|spelling|phonogram|word|book)\b/.test(lowerTitle)) {
    const readApp = visibleApps.find((a) => a.slug === 'spell-o-matic') ?? findAppBySubject(visibleApps, ['reading']);
    return { type: 'target', target: readApp?.slug ?? 'spell-o-matic', label: title || 'Spell-O-Matic' };
  }

  if (subject === 'art' || /\b(art|draw|drawing|paint|painting|sketch|craft|color)\b/.test(lowerTitle)) {
    const artApp = visibleApps.find((a) => a.slug === 'tuxpaint' || a.slug === 'maker-quest-snap');
    return { type: 'target', target: artApp?.slug ?? 'tuxpaint', label: title || 'Paint Studio' };
  }

  if (subject === 'science' || subject === 'stem' || /\b(science|lab|experiment|nature|circuit|machine)\b/.test(lowerTitle)) {
    const sciApp =
      visibleApps.find((a) => a.slug === 'torque-contraptions') ??
      findAppBySubject(visibleApps, ['science', 'logic']);
    return { type: 'target', target: sciApp?.slug ?? 'clockwork-bug-bot', label: title || 'Science Lab' };
  }

  if (subject === 'logic' || subject === 'thinking_skills' || /\b(logic|code|coding|bug|clock|luk)\b/.test(lowerTitle)) {
    const logicApp =
      visibleApps.find((a) => a.slug === 'clockwork-bug-bot') ??
      findAppBySubject(visibleApps, ['logic']);
    return { type: 'target', target: logicApp?.slug ?? 'clockwork-bug-bot', label: title || 'Logic Lab' };
  }

  if (subject === 'history' || /\b(history|chronicle|ancient|timeline)\b/.test(lowerTitle)) {
    return { type: 'target', target: 'ancient-chronicle', label: title || 'Ancient Chronicle' };
  }

  if (subject === 'geography' || /\b(geo|geography|map|globe|atlas)\b/.test(lowerTitle)) {
    return { type: 'target', target: 'scrunchmap-caller', label: title || 'Scrunch Map' };
  }

  if (/\b(mail|letter|email|postcard)\b/.test(lowerTitle)) {
    return { type: 'target', target: SHELL_APP_SLUGS.mail, label: title || 'Clubhouse Mail' };
  }

  if (/\b(compass|ask|chat|tutor|question)\b/.test(lowerTitle)) {
    return { type: 'target', target: 'grokbot-pal', label: title || 'Compass' };
  }

  // 5. Fallback: open the Apps Launcher so every task still launches an OS window
  return { type: 'launcher', label: title || 'Apps' };
}
