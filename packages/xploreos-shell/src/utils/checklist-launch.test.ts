import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SHELL_APP_SLUGS } from '@xploreos/shared';
import { resolveChecklistLaunchTarget } from './checklist-launch.js';

describe('resolveChecklistLaunchTarget', () => {
  it('routes explicit appSlug tasks directly to their XploreOS app', () => {
    const math = resolveChecklistLaunchTarget({
      id: 'item-1',
      kind: 'app_goal',
      title: 'Math Lab',
      subject: 'math',
      appSlug: 'lunchbox-lab',
    });
    assert.deepEqual(math, {
      type: 'target',
      target: 'lunchbox-lab',
      label: 'Math Lab',
    });

    const typing = resolveChecklistLaunchTarget({
      id: 'item-2',
      kind: 'app_goal',
      title: 'Typing',
      subject: 'typing',
      appSlug: 'keyboard-meadow',
    });
    assert.deepEqual(typing, {
      type: 'target',
      target: 'keyboard-meadow',
      label: 'Typing',
    });
  });

  it('routes turn-in tool tasks to Story Writer with prefilled title', () => {
    const story = resolveChecklistLaunchTarget({
      id: 'item-3',
      kind: 'turn_in',
      title: 'Story Time',
      subject: 'writing',
      tool: 'story-writer',
    });
    assert.deepEqual(story, {
      type: 'target',
      target: SHELL_APP_SLUGS.storyWriter,
      label: 'Story Time',
      prefillStoryTitle: 'Story Time',
    });
  });

  it('routes offline Memory Verse tasks to Greenhollow Verse Lantern', () => {
    const verse = resolveChecklistLaunchTarget({
      id: 'item-4',
      kind: 'offline',
      title: 'Memory Verse',
      subject: 'bible',
    });
    assert.deepEqual(verse, {
      type: 'target',
      target: 'greenhollow',
      label: 'Memory Verse',
    });
  });

  it('routes assigned worksheet tasks directly to XplorePreview with worksheetId', () => {
    const ws = resolveChecklistLaunchTarget({
      id: 'item-ws-1',
      kind: 'turn_in',
      title: 'Bridging Ten PDF',
      subject: 'math',
      tool: 'xplore-preview',
      worksheetId: 'ws-bridging-10',
    });
    assert.deepEqual(ws, {
      type: 'target',
      target: 'xplore-preview',
      label: 'Bridging Ten PDF',
      worksheetId: 'ws-bridging-10',
    });

    const toolOnly = resolveChecklistLaunchTarget({
      id: 'item-ws-2',
      kind: 'turn_in',
      title: 'Math Worksheet',
      subject: 'math',
      tool: 'xplore-preview',
    });
    assert.deepEqual(toolOnly, {
      type: 'target',
      target: 'xplore-preview',
      label: 'Math Worksheet',
    });
  });

  it('falls back to Apps Launcher for unknown custom tasks so clicks always open an OS window', () => {
    const custom = resolveChecklistLaunchTarget({
      id: 'item-5',
      kind: 'offline',
      title: 'Tidy Desk',
      subject: 'other',
    });
    assert.deepEqual(custom, {
      type: 'launcher',
      label: 'Tidy Desk',
    });
  });
});
