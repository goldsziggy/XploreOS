import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AppManifest } from '@xploreos/shared';
import { AppsLauncher } from './AppsLauncher.js';
import { deckToPlainOutline, parseSlideDeckJson } from '../apps/SlideStudio.js';

const SAMPLE_APPS: AppManifest[] = [
  {
    slug: 'lunchbox-lab',
    title: 'LUNCHBOX LAB',
    subtitle: 'Fraction Bars & Math Puzzles',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-lunchbox.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['math'],
    gradePacks: ['1', '2'],
  },
  {
    slug: 'tux-paint',
    title: 'TUX PAINT',
    subtitle: 'Drawing & Stamps Studio',
    runner: 'native',
    economyTier: 'create',
    iconUrl: '/assets/card-tuxpaint.svg',
    visible: true,
    earnCoinsPer15Min: 10,
    dailyEarnCap: 40,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
  },
  {
    slug: 'myst',
    title: 'MYST',
    subtitle: 'Classic Island Adventure',
    runner: 'native',
    economyTier: 'play',
    iconUrl: '/assets/card-myst.svg',
    visible: true,
    earnCoinsPer15Min: 0,
    dailyEarnCap: 0,
    unlockCostCoins: 20,
    sessionBlockMinutes: 15,
  },
];

describe('Simplified AppsLauncher & Office Suite', () => {
  it('shows Office Suite (Xplore Docs & Slide Studio) + Learn/Create apps in All, while keeping Play games out of the Apps grid', () => {
    const html = renderToStaticMarkup(
      React.createElement(AppsLauncher, {
        apps: SAMPLE_APPS,
        filter: 'all',
        unlockedSlugs: [],
        freeExploreMode: false,
        rattlingSlug: null,
        onFilterChange: () => {},
        onLaunch: () => {},
        onOpenOfficeApp: () => {},
        onOpenGamesLibrary: () => {},
        onOpenClassroom: () => {},
      })
    );

    assert.match(html, /data-testid="office-card-docs"/);
    assert.match(html, /data-testid="office-card-slides"/);
    assert.match(html, /data-testid="launchpad-card-compass-classroom"/);
    assert.match(html, /Xplore Docs/);
    assert.match(html, /Slide Studio/);
    assert.match(html, /LUNCHBOX LAB/);
    assert.match(html, /TUX PAINT/);
    assert.doesNotMatch(html, /MYST/);
    assert.match(html, /Open Games Library/);
  });

  it('shows only Xplore Docs and Slide Studio on the Office tab', () => {
    const html = renderToStaticMarkup(
      React.createElement(AppsLauncher, {
        apps: SAMPLE_APPS,
        filter: 'office',
        unlockedSlugs: [],
        freeExploreMode: false,
        rattlingSlug: null,
        onFilterChange: () => {},
        onLaunch: () => {},
        onOpenOfficeApp: () => {},
      })
    );

    assert.match(html, /data-testid="office-card-docs"/);
    assert.match(html, /data-testid="office-card-slides"/);
    assert.doesNotMatch(html, /LUNCHBOX LAB/);
    assert.doesNotMatch(html, /TUX PAINT/);
  });

  it('renders a single clean Games Library portal button on the Play tab instead of cluttering Apps with game tiles', () => {
    const html = renderToStaticMarkup(
      React.createElement(AppsLauncher, {
        apps: SAMPLE_APPS,
        filter: 'play',
        unlockedSlugs: ['myst'],
        freeExploreMode: false,
        rattlingSlug: null,
        onFilterChange: () => {},
        onLaunch: () => {},
        onOpenGamesLibrary: () => {},
      })
    );

    assert.match(html, /data-testid="apps-open-games-library-btn"/);
    assert.match(html, /Open Games Library/);
    assert.match(html, /1 Game Installed/);
    assert.doesNotMatch(html, /data-testid="office-card-docs"/);
    assert.doesNotMatch(html, /LUNCHBOX LAB/);
  });
});

describe('SlideStudio deck serialization', () => {
  it('parses valid .DECK JSON and falls back cleanly on malformed input', () => {
    const deck = parseSlideDeckJson(
      JSON.stringify({
        version: 1,
        title: 'Ocean Animals',
        themeId: 'forest',
        slides: [
          { id: 'a', layout: 'title', title: 'Ocean Animals', body: 'By Sam' },
          { id: 'b', layout: 'fact', title: 'Blue Whale', body: 'Largest animal on Earth!' },
        ],
      })
    );
    assert.equal(deck.title, 'Ocean Animals');
    assert.equal(deck.themeId, 'forest');
    assert.equal(deck.slides.length, 2);

    const outline = deckToPlainOutline(deck);
    assert.match(outline, /Ocean Animals/);
    assert.match(outline, /Slide 2: Blue Whale/);

    const fallback = parseSlideDeckJson('{not valid json', 'MY BACKUP DECK');
    assert.equal(fallback.title, 'MY BACKUP DECK');
    assert.ok(fallback.slides.length >= 2);
  });
});
