import { demoLoad, demoReport, demoSave, demoTelemetry } from './demo-standalone.js';

export function createEconomyBridge({ alone, ask, nextSeq, gameSlug, pendingState }) {
  async function report(round, fromFlush) {
    if (!fromFlush) pendingState.job = null;
    if (alone) return demoReport(round);
    const result = await ask('XPLOREOS_REPORT', { round });
    return result || { ok: false, awards: [], levelUps: [], stickers: [], awarded: 0 };
  }

  function queue(round) {
    pendingState.job = { round };
  }

  async function save(key, value) {
    const slug = gameSlug();
    if (alone) {
      demoSave(slug, key, value);
      return;
    }
    await ask('XPLOREOS_SAVE', { key, value, game: slug });
  }

  async function load(key) {
    const slug = gameSlug();
    if (alone) return demoLoad(slug, key);
    const result = await ask('XPLOREOS_LOAD', { key, game: slug });
    return result ? result.value : null;
  }

  async function startDictation() {
    if (alone) return { ok: false, offline: true };
    return (await ask('XPLOREOS_DICTATE_START', {})) || { ok: false };
  }

  async function stopDictation() {
    if (alone) return { ok: false, text: '', offline: true };
    return (await ask('XPLOREOS_DICTATE_STOP', {}, 12000)) || { ok: false, text: '' };
  }

  async function dictate(durationMs = 4500) {
    const started = await startDictation();
    if (!started?.ok) return '';
    await new Promise((r) => window.setTimeout(r, Math.max(800, durationMs)));
    const stopped = await stopDictation();
    return String(stopped?.text || '').trim();
  }

  async function exportDeskFile({ folder = 'My Stories', filename, content }) {
    if (alone) return { ok: true, savedName: filename || 'export.doc', demo: true };
    return (await ask('XPLOREOS_EXPORT_FILE', { folder, filename, content })) || { ok: false };
  }

  async function getTelemetry() {
    if (alone) return demoTelemetry();
    return (await ask('XPLOREOS_TELEMETRY', {})) || null;
  }

  async function askCompassJson(prompt) {
    if (alone) return null;
    return await ask('XPLOREOS_ASK_SPARKY_JSON', { prompt }, 12000);
  }

  function launch(slug) {
    if (alone) {
      location.href = `/games/${encodeURIComponent(slug)}/index.html`;
      return;
    }
    window.parent.postMessage({ type: 'XPLOREOS_LAUNCH', slug }, '*');
  }

  async function setGuide(guideId) {
    if (alone) return { ok: true, guideId, demo: true };
    return ask('XPLOREOS_GUIDE', { guideId });
  }

  async function requestRecital(verseId) {
    if (alone) return { ok: true, demo: true, status: 'pending' };
    return ask('XPLOREOS_RECITAL', { verseId });
  }

  async function completeMilestone(slug, coins, label) {
    if (alone) return { ok: true, demo: true };
    return ask('XPLOREOS_MILESTONE', { slug: slug || gameSlug(), coins, label });
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => {
      if (!pendingState.job || alone) return;
      window.parent.postMessage(
        { type: 'XPLOREOS_REPORT', requestId: `flush-${nextSeq()}`, round: pendingState.job.round },
        '*'
      );
      pendingState.job = null;
    });
  }

  return {
    report,
    queue,
    save,
    load,
    startDictation,
    stopDictation,
    dictate,
    exportDeskFile,
    getTelemetry,
    askCompassJson,
    launch,
    setGuide,
    requestRecital,
    completeMilestone,
  };
}
