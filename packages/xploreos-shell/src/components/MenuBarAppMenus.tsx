import React from 'react';
import { speakText } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import { preloadWriter } from './shell-lazy';
import { useShell } from '../context/ShellContext';
import { MenuBarFileMenu } from './MenuBarFileMenu';
import { MenuBarEducationMenus } from './MenuBarEducationMenus';
import { MenuBarPreviewMenus } from './MenuBarPreviewMenus';
import { MenuBarWindowMenu } from './MenuBarWindowMenu';

export const MenuBarAppMenus: React.FC = () => {
  const { focusedWindow, aiDisplayName, setShowFileMenu, setShowWindowMenu, showToast, openOrFocus } = useShell();

  return (
    <>
      <MenuBarFileMenu />
      {focusedWindow === 'education-center' ? (
        <MenuBarEducationMenus />
      ) : focusedWindow === 'xplore-preview' ? (
        <MenuBarPreviewMenus />
      ) : (
        (['Edit', 'Read Aloud'] as const).map((menuLabel) => {
          const preloadMenu = menuLabel === 'Edit' ? preloadWriter : undefined;
          return (
            <button
              key={menuLabel}
              type="button"
              className="xploreos-menu-item"
              onMouseEnter={preloadMenu}
              onFocus={preloadMenu}
              onClick={() => {
                uiSfx.clickThunk();
                setShowFileMenu(false);
                setShowWindowMenu(false);
                if (menuLabel === 'Edit') {
                  if (focusedWindow === 'writer') showToast('Use ⌘Z to undo or ⌘S to save your document.');
                  else if (focusedWindow === 'slides') showToast('Use ⌘N for a new deck or ⌘S to save your presentation.');
                  else if (focusedWindow === 'sketch') showToast('Use ⌘Z to undo or ⌘S to save your sketch.');
                  else openOrFocus('writer');
                } else if (menuLabel === 'Read Aloud') {
                  const msg = `Tip: Click Read Aloud in Xplore Docs, Slide Studio, XplorePreview, Ask ${aiDisplayName}, or press Space in Finder.`;
                  showToast(msg, 3600);
                  void speakText(msg);
                }
              }}
            >
              {menuLabel}
            </button>
          );
        })
      )}
      <MenuBarWindowMenu />
    </>
  );
};
