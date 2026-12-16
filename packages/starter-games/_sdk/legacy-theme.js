/**
 * Type scale for the four original starter games. Matches THEME_TOKENS:
 * Little Explorers body >= 20, Explorers labels >= 18, Adventurers denser.
 * Emoji and already-large type (24px and up) stay put.
 */
export function themeScale(theme) {
  if (theme === 'little') return { label: 20, body: 20, title: 36 };
  if (theme === 'adventurers') return { label: 14, body: 15, title: 22 };
  return { label: 18, body: 18, title: 28 };
}

export function readThemeParam(search) {
  const theme = new URLSearchParams(search || '').get('theme');
  if (theme === 'little' || theme === 'adventurers' || theme === 'explorers') return theme;
  return 'explorers';
}

export function scaledFontPx(currentPx, theme, emojiOnly) {
  if (emojiOnly) return null;
  const size = Number(currentPx);
  if (!(size > 0) || size >= 24) return null;
  return themeScale(theme).label;
}

function emojiOnly(el) {
  const text = [...el.childNodes].every((node) => node.nodeType !== 3 || !node.textContent.trim())
    ? ''
    : el.textContent.trim();
  if (!text || el.children.length > 0) return false;
  return /^[\p{Extended_Pictographic}\uFE0F\u200D\s]+$/u.test(text);
}

function paintElement(el, theme) {
  const inline = parseFloat(el.style?.fontSize || '');
  const attr = el.getAttribute ? parseFloat(el.getAttribute('font-size') || '') : NaN;
  const current = Number.isFinite(inline) ? inline : Number.isFinite(attr) ? attr : NaN;
  if (!Number.isFinite(current)) return;
  const next = scaledFontPx(current, theme, emojiOnly(el));
  if (next == null || next === current) return;
  if (Number.isFinite(inline)) el.style.fontSize = `${next}px`;
  if (Number.isFinite(attr)) el.setAttribute('font-size', String(next));
}

const LEGACY_STYLE_ID = 'xploreos-legacy-type';

export function paintLegacyTheme(doc, theme) {
  const root = doc.documentElement;
  const scale = themeScale(theme);
  root.dataset.theme = theme;
  root.style.setProperty('--type-label', `${scale.label}px`);
  root.style.setProperty('--type-body', `${scale.body}px`);
  root.style.setProperty('--type-title', `${scale.title}px`);
  let style = doc.getElementById(LEGACY_STYLE_ID);
  if (!style) {
    style = doc.createElement('style');
    style.id = LEGACY_STYLE_ID;
    style.textContent = [
      '.speech-bubble, .game-hud, .tactile-btn, #digitalHint, #queueBar, #botBubble {',
      '  font-size: var(--type-label) !important;',
      '}',
    ].join('\n');
    (doc.head || root).appendChild(style);
  }
  doc.querySelectorAll('body *').forEach((el) => paintElement(el, theme));
  if (doc.body && !doc.body.dataset.legacyTheme) {
    doc.body.dataset.legacyTheme = theme;
    const observer = new MutationObserver(() => {
      doc.querySelectorAll('body *').forEach((el) => paintElement(el, theme));
    });
    observer.observe(doc.body, { childList: true, subtree: true });
  }
}

if (typeof document !== 'undefined') {
  const apply = () => paintLegacyTheme(document, readThemeParam(location.search));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
}
