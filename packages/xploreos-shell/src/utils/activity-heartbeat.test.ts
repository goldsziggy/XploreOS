import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildKidActivityHeartbeat, type ActivityHeartbeatContext } from './activity-heartbeat.js';

function makeBaseCtx(overrides: Partial<ActivityHeartbeatContext> = {}): ActivityHeartbeatContext {
  return {
    phase: 'desk',
    focusedWindow: null,
    openWindows: [],
    activeGame: null,
    aiDisplayName: 'Compass',
    writerWindowTitle: 'The Secret Treehouse',
    slidesWindowTitle: 'My Space Presentation',
    gamesWindowTitle: 'Games — Library',
    finderFolder: 'My Stories',
    educationCenterGrade: 'Grade 1',
    educationCenterSubject: 'Math',
    activeWorksheet: null,
    previewWindowTitle: 'XplorePreview',
    curriculumTitles: {
      'phonogram-chunk-studio': 'Phonogram Chunk Studio',
    },
    idleSeconds: 5,
    ...overrides,
  };
}

describe('buildKidActivityHeartbeat', () => {
  it('reports worksheet surface, worksheet ID, and filled progress for XplorePreview', () => {
    const payload = buildKidActivityHeartbeat(
      makeBaseCtx({
        focusedWindow: 'xplore-preview',
        openWindows: ['education-center', 'xplore-preview'],
        activeWorksheet: { id: 'ws-42', title: 'Make-10 Sums', filled: 4, total: 10 },
        previewWindowTitle: 'Make_10_Sums.pdf — XplorePreview',
      })
    );
    assert.equal(payload.activeSurface, 'worksheet');
    assert.equal(payload.activeAppSlug, 'xplore-preview');
    assert.equal(payload.activeAppTitle, 'XplorePreview');
    assert.equal(payload.activeDetail, 'Make-10 Sums');
    assert.equal(payload.activeWorksheetId, 'ws-42');
    assert.deepEqual(payload.activeWorksheetProgress, { filled: 4, total: 10 });
    assert.equal(payload.openWindowsCount, 2);
    assert.deepEqual(payload.openWindowTitles, ['Education Center', 'Make_10_Sums.pdf — XplorePreview']);
  });

  it('reports education_center surface with current grade and subject detail', () => {
    const payload = buildKidActivityHeartbeat(
      makeBaseCtx({
        focusedWindow: 'education-center',
        openWindows: ['education-center'],
        educationCenterGrade: 'Grade 2',
        educationCenterSubject: 'Reading & ELA',
      })
    );
    assert.equal(payload.activeSurface, 'education_center');
    assert.equal(payload.activeAppSlug, 'education-center');
    assert.equal(payload.activeDetail, 'Grade 2 · Reading & ELA');
  });

  it('reports game surface with activeGameTitle when playing an active game', () => {
    const payload = buildKidActivityHeartbeat(
      makeBaseCtx({
        focusedWindow: 'active-game',
        openWindows: ['games', 'active-game'],
        activeGame: { slug: 'lunchbox-lab', title: 'LUNCHBOX LAB' },
      })
    );
    assert.equal(payload.activeSurface, 'game');
    assert.equal(payload.activeAppSlug, 'lunchbox-lab');
    assert.equal(payload.activeAppTitle, 'LUNCHBOX LAB');
    assert.equal(payload.activeGameTitle, 'LUNCHBOX LAB');
  });

  it('reports app surface with document title for StoryWriter', () => {
    const payload = buildKidActivityHeartbeat(
      makeBaseCtx({
        focusedWindow: 'writer',
        openWindows: ['writer'],
        writerWindowTitle: 'Rocket Adventure',
      })
    );
    assert.equal(payload.activeSurface, 'app');
    assert.equal(payload.activeAppSlug, 'story-writer');
    assert.equal(payload.activeAppTitle, 'Xplore Docs');
    assert.equal(payload.activeDetail, 'Rocket Adventure');
  });

  it('switches activeSurface to idle when idleSeconds >= 120', () => {
    const payload = buildKidActivityHeartbeat(
      makeBaseCtx({
        focusedWindow: 'writer',
        openWindows: ['writer'],
        idleSeconds: 135,
      })
    );
    assert.equal(payload.activeSurface, 'idle');
    assert.equal(payload.idleSeconds, 135);
    assert.equal(payload.activeAppSlug, 'story-writer');
  });

  it('reports profile_picker surface on picker phase and desktop surface with no focused window', () => {
    const picker = buildKidActivityHeartbeat(makeBaseCtx({ phase: 'picker', idleSeconds: 0 }));
    assert.equal(picker.activeSurface, 'profile_picker');

    const desktop = buildKidActivityHeartbeat(makeBaseCtx({ focusedWindow: null, openWindows: [] }));
    assert.equal(desktop.activeSurface, 'desktop');
    assert.equal(desktop.activeAppTitle, 'Desktop');
  });
});
