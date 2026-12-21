import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DeskFileEntry } from '@xploreos/shared';
import { SaveFileDialog, normalizeSaveFilename } from './SaveFileDialog.js';
import { StoryWriter } from '../apps/StoryWriter.js';
import { SlideStudio } from '../apps/SlideStudio.js';

const MOCK_FILES: DeskFileEntry[] = [
  {
    name: 'WELCOME_STORY.DOC',
    folder: 'My Stories',
    subpath: '',
    extension: '.DOC',
    sizeBytes: 312,
    modifiedAt: '2026-12-21T12:00:00Z',
    isDirectory: false,
  },
  {
    name: 'SOLAR_SYSTEM.DECK',
    folder: 'School',
    subpath: '',
    extension: '.DECK',
    sizeBytes: 980,
    modifiedAt: '2026-12-21T12:00:00Z',
    isDirectory: false,
  },
];

describe('SaveFileDialog & filename normalization', () => {
  it('normalizes filenames safely without duplicating extensions or path chars', () => {
    assert.deepEqual(normalizeSaveFilename('My Treehouse.doc', '.DOC', 'MY_STORY'), {
      stem: 'My Treehouse',
      fullName: 'My Treehouse.DOC',
    });
    assert.deepEqual(normalizeSaveFilename('  /bad:name*?.deck ', '.DECK', 'MY_SLIDES'), {
      stem: 'badname',
      fullName: 'badname.DECK',
    });
    assert.deepEqual(normalizeSaveFilename('   ', '.DOC', 'MY_STORY'), {
      stem: 'MY_STORY',
      fullName: 'MY_STORY.DOC',
    });
  });

  it('renders a classic OS Save Document window with Locations sidebar, file list, Save As input, and extension badge', () => {
    const html = renderToStaticMarkup(
      React.createElement(SaveFileDialog, {
        open: true,
        mode: 'save',
        kind: 'doc',
        initialFilename: 'My Adventure',
        initialFolder: 'My Stories',
        initialFiles: MOCK_FILES,
        onCancel: () => {},
        onConfirm: () => {},
      })
    );

    assert.match(html, /Save Document/);
    assert.match(html, /Save As:/);
    assert.match(html, /Where:/);
    assert.match(html, /Xplore HD/);
    assert.match(html, /Locations/);
    assert.match(html, /My Stories/);
    assert.match(html, /School/);
    assert.match(html, /WELCOME_STORY\.DOC/);
    assert.match(html, /data-testid="save-dialog-ext-badge"[^>]*>\.DOC</);
    assert.match(html, /Format: Xplore Document \(\.DOC\)/);
    assert.match(html, /data-testid="save-dialog-cancel-btn"/);
    assert.match(html, /data-testid="save-dialog-confirm-btn"/);
  });

  it('shows an overwrite notice when saving a Presentation over an existing .DECK file', () => {
    const html = renderToStaticMarkup(
      React.createElement(SaveFileDialog, {
        open: true,
        mode: 'save-as',
        kind: 'deck',
        initialFilename: 'SOLAR_SYSTEM',
        initialFolder: 'School',
        initialFiles: MOCK_FILES,
        onCancel: () => {},
        onConfirm: () => {},
      })
    );

    assert.match(html, /Save Presentation As/);
    assert.match(html, /data-testid="save-dialog-ext-badge"[^>]*>\.DECK</);
    assert.match(html, /data-testid="save-dialog-overwrite-notice"/);
    assert.match(html, /Will update existing SOLAR_SYSTEM\.DECK/);
  });

  it('exposes visible File dropdown and New buttons inside both Xplore Docs and Slide Studio', () => {
    const docsHtml = renderToStaticMarkup(
      React.createElement(StoryWriter, {
        onSave: async () => ({ ok: true, savedName: 'TEST.DOC', authorBonusAwarded: false }),
      })
    );
    assert.match(docsHtml, /data-testid="writer-file-menu-btn"/);
    assert.match(docsHtml, /data-testid="writer-new-btn"/);
    assert.match(docsHtml, /data-testid="writer-save-btn"/);

    const slidesHtml = renderToStaticMarkup(
      React.createElement(SlideStudio, {
        onSave: async () => ({ ok: true, savedName: 'TEST.DECK', bonusAwarded: false }),
      })
    );
    assert.match(slidesHtml, /data-testid="slides-file-menu-btn"/);
    assert.match(slidesHtml, /data-testid="slides-new-deck-btn"/);
    assert.match(slidesHtml, /data-testid="slides-save-btn"/);
  });
});
