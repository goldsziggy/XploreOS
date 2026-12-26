import React, { useState } from 'react';
import {
  AppWindow,
  Trash2,
} from 'lucide-react';
import {
  TactileDockIcon,
} from '../components/TactileIcon';
import {
  focusExternalWindow,
  resolveLoopbackUrl,
} from '../utils/api';
import { preloadFinder, preloadEducationCenter, preloadWriter, preloadMail, preloadGrokbot, preloadApps } from './shell-lazy';

import { useShell } from '../context/ShellContext';

export const DockBar: React.FC = () => {
  const {
    openWindows,
    externalWindows,
    finderFolder,
    openFinderAt,
    handleDockTrashDrop,
    dockItems,
  } = useShell();
  const [hoveredDockIdx, setHoveredDockIdx] = useState<number | null>(null);
  const [trashDockDropActive, setTrashDockDropActive] = useState<boolean>(false);

  return (
      <nav
        data-testid="xploreos-dock"
        className="xploreos-dock"
        onClick={(e) => e.stopPropagation()}
        onFocus={(e) => {
          const testId = (e.target as HTMLElement)?.dataset?.testid;
          if (testId === 'dock-icon-finder' || testId === 'dock-icon-paint' || testId === 'dock-icon-trash') {
            preloadFinder();
          } else if (testId === 'dock-icon-education-center') {
            preloadEducationCenter();
          } else if (testId === 'dock-icon-launchpad') {
            preloadApps();
          } else if (testId === 'dock-icon-writer') {
            preloadWriter();
          } else if (testId === 'dock-icon-mail') {
            preloadMail();
          } else if (testId === 'dock-icon-ai-buddy') {
            preloadGrokbot();
          }
        }}
      >
        {dockItems.map((item, idx) => (
          <TactileDockIcon
            key={item.id}
            label={item.label}
            testId={item.testId}
            icon={item.icon}
            running={item.running}
            minimized={item.minimized}
            badgeCount={item.badgeCount}
            extraClassName={item.extraClassName}
            isNeighbor={hoveredDockIdx !== null && Math.abs(hoveredDockIdx - idx) === 1}
            onHoverChange={(h) => {
              if (h) item.onPreload?.();
              setHoveredDockIdx(h ? idx : null);
            }}
            onClick={item.onClick}
          />
        ))}

        {/* Dynamic Tiles for Live External Sway Wayland Windows */}
        {externalWindows.length > 0 && <div className="xploreos-dock-divider" />}
        {externalWindows.map((win, idx) => {
          const dockIdx = dockItems.length + idx;
          return (
            <TactileDockIcon
              key={`wayland-${win.id}`}
              label={win.title}
              testId={`dock-wayland-${win.slug}`}
              icon={
                win.iconUrl ? (
                  <img
                    src={resolveLoopbackUrl(win.iconUrl)}
                    alt={win.title}
                    width={48}
                    height={48}
                    decoding="async"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <AppWindow size={21} color="var(--xplore-accent-cyan)" />
                )
              }
              running={true}
              minimized={win.minimized}
              frozen={win.frozen}
              extraClassName="wayland-tile"
              isNeighbor={hoveredDockIdx !== null && Math.abs(hoveredDockIdx - dockIdx) === 1}
              onHoverChange={(h) => setHoveredDockIdx(h ? dockIdx : null)}
              onClick={() => void focusExternalWindow({ id: win.id, workspace: win.workspace, slug: win.slug })}
            />
          );
        })}

        <div className="xploreos-dock-divider" />

        <TactileDockIcon
          label="Trash"
          testId="dock-icon-trash"
          icon={
            <Trash2
              size={21}
              strokeWidth={1.75}
              color={trashDockDropActive ? 'var(--xplore-semantic-stop)' : 'currentColor'}
            />
          }
          running={openWindows.includes('finder') && finderFolder === 'Trash'}
          isDropTarget={trashDockDropActive}
          isNeighbor={hoveredDockIdx === dockItems.length + externalWindows.length - 1}
          onHoverChange={(h) => {
            if (h) preloadFinder();
            setHoveredDockIdx(h ? dockItems.length + externalWindows.length : null);
          }}
          onClick={() => openFinderAt('Trash')}
          onDragOver={(e) => {
            e.preventDefault();
            setTrashDockDropActive(true);
          }}
          onDragLeave={() => setTrashDockDropActive(false)}
          onDrop={(e) => {
            setTrashDockDropActive(false);
            void handleDockTrashDrop(e);
          }}
        />
      </nav>
  );
};
