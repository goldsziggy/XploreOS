import React, { useEffect, useState } from 'react';
import './styles/tactile.css';
import { MacWindow } from './components/MacWindow';
import { TactileDockIcon, TactileDesktopIcon } from './components/TactileIcon';
import { StoryWriter } from './apps/StoryWriter';
import { uiSfx } from './utils/sound-fx';

type AppWindowId = 'finder' | 'writer' | 'mail' | 'active-game';

interface StarterGameCard {
  slug: string; title: string; subtitle: string; tier: 'learn' | 'play';
  badge: string; cost: number; coverImg: string; entryUrl: string; accentBg: string;
}

const STARTER_GAMES: StarterGameCard[] = [
  { slug: 'lunchbox-lab', title: 'LUNCHBOX LAB', subtitle: "Frankie's Silly Cafeteria Math", tier: 'learn', badge: '+15 COINS', cost: 0, coverImg: '/assets/card-lunchbox-lab.jpg', entryUrl: '/games/lunchbox-lab/index.html', accentBg: '#1F9E59' },
  { slug: 'spell-o-matic', title: 'SPELL-O-MATIC', subtitle: "Prof. Hoot's Wacky Word Machine", tier: 'learn', badge: '+15 COINS', cost: 0, coverImg: '/assets/card-spell-o-matic.jpg', entryUrl: '/games/spell-o-matic/index.html', accentBg: '#2378D8' },
  { slug: 'clockwork-bug-bot', title: 'BUG BOT CLOCK', subtitle: "Sir Clanks-a-Lot's Time & Logic", tier: 'learn', badge: '+15 COINS', cost: 0, coverImg: '/assets/card-bug-bot-clock.jpg', entryUrl: '/games/clockwork-bug-bot/index.html', accentBg: '#0E9488' },
  { slug: 'pie-patrol', title: 'PIE PATROL!', subtitle: 'Slapstick Custard Trampoline Arcade', tier: 'play', badge: '20 COINS', cost: 20, coverImg: '/assets/card-pie-patrol.jpg', entryUrl: '/games/pie-patrol/index.html', accentBg: '#6D39CC' },
];

export const App: React.FC = () => {
  const [coins, setCoins] = useState(45);
  const [unlockedSlugs, setUnlockedSlugs] = useState<string[]>([]);
  const [rattlingSlug, setRattlingSlug] = useState<string | null>(null);
  const [activeGame, setActiveGame] = useState<StarterGameCard | null>(null);
  const [toastBanner, setToastBanner] = useState<string | null>(null);
  const [openWindows, setOpenWindows] = useState<AppWindowId[]>(['writer', 'finder']);
  const [focusedWindow, setFocusedWindow] = useState<AppWindowId>('writer');
  const [selectedDesktopIcon, setSelectedDesktopIcon] = useState<string | null>(null);
  const [hoveredDockIdx, setHoveredDockIdx] = useState<number | null>(null);
  const [showLaunchpad, setShowLaunchpad] = useState(false);
  const [launchpadFilter, setLaunchpadFilter] = useState<'all' | 'learn' | 'play'>('all');
  const [showSpotlight, setShowSpotlight] = useState(false);
  const [spotlightQuery, setSpotlightQuery] = useState('');

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'XPLOREOS_MILESTONE') {
        const earned = Number(e.data.coins) || 15;
        uiSfx.coinMintFanfare();
        setCoins((c) => c + earned);
        setToastBanner(`🎉 +${earned} Magic Coins! ${e.data.label ?? 'Awesome job!'}`);
        setTimeout(() => setToastBanner(null), 3500);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.code === 'Space') {
        e.preventDefault(); uiSfx.clickThunk(); setShowSpotlight((s) => !s);
      } else if (e.key === 'Escape') {
        setShowSpotlight(false); setShowLaunchpad(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const openOrFocus = (id: AppWindowId) => {
    setShowLaunchpad(false); setShowSpotlight(false);
    setOpenWindows((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setFocusedWindow(id);
  };

  const launchStarterGame = (game: StarterGameCard) => {
    const isLocked = game.tier === 'play' && !unlockedSlugs.includes(game.slug);
    if (isLocked) {
      if (coins < game.cost) {
        uiSfx.lockedRattle();
        setRattlingSlug(game.slug);
        setTimeout(() => setRattlingSlug(null), 420);
        setToastBanner(`🔒 Need ${game.cost - coins} more coins! Play a green LEARN game first!`);
        setTimeout(() => setToastBanner(null), 3000);
        return;
      }
      uiSfx.coinMintFanfare();
      setCoins((c) => c - game.cost);
      setUnlockedSlugs((prev) => [...prev, game.slug]);
      setToastBanner(`🔓 Unlocked ${game.title} for 15 minutes! (-${game.cost} Coins)`);
      setTimeout(() => setToastBanner(null), 3000);
    }
    setActiveGame(game);
    openOrFocus('active-game');
  };

  const dockItems = [
    { label: 'FINDER', img: '/assets/icon-finder.png', active: openWindows.includes('finder'), onClick: () => openOrFocus('finder') },
    { label: 'LAUNCHPAD', img: '/assets/icon-launchpad.jpg', active: showLaunchpad || openWindows.includes('active-game'), onClick: () => setShowLaunchpad((s) => !s) },
    { label: 'WRITER', img: '/assets/icon-story-writer.png', active: openWindows.includes('writer'), onClick: () => openOrFocus('writer') },
    { label: 'PAINT', img: '/assets/icon-paint.jpg', active: false, onClick: () => openOrFocus('finder') },
    { label: 'MAIL', img: '/assets/icon-clubhouse-mail.png', active: openWindows.includes('mail'), badgeCount: 1, onClick: () => openOrFocus('mail') },
  ];

  const activeMenuTitle = showLaunchpad ? 'Launchpad' : focusedWindow === 'active-game' && activeGame ? activeGame.title : focusedWindow === 'writer' ? 'Story Writer' : 'Finder';

  return (
    <div
      onClick={() => setSelectedDesktopIcon(null)}
      style={{ width: '100vw', height: '100vh', backgroundImage: 'url(/assets/wallpaper-parchment-desk.jpg)', backgroundSize: 'cover', backgroundPosition: 'center', position: 'relative', overflow: 'hidden' }}
    >
      <header style={{ height: 44, background: 'linear-gradient(180deg, rgba(254,246,222,0.97), rgba(242,222,175,0.97))', borderBottom: '3px solid #C8963E', display: 'flex', alignItems: 'center', padding: '0 16px', gap: 8, fontWeight: 800, color: '#4F2E0D', zIndex: 80, position: 'relative' }}>
        <button className="xploreos-menu-item" onMouseEnter={() => uiSfx.hoverPop()} onClick={() => { uiSfx.clickThunk(); setShowLaunchpad((s) => !s); }} style={{ fontSize: 19 }}>⭐</button>
        <span style={{ fontWeight: 900, padding: '0 6px' }}>{activeMenuTitle}</span>
        {['File', 'Edit', focusedWindow === 'writer' ? 'Read Aloud' : 'Games', 'Help'].map((m) => (
          <button key={m} className="xploreos-menu-item" onMouseEnter={() => uiSfx.hoverPop()} onClick={() => { uiSfx.clickThunk(); if (m === 'Games') setShowLaunchpad(true); }}>{m}</button>
        ))}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="xploreos-pill-btn" onMouseEnter={() => uiSfx.hoverPop()} onClick={() => { uiSfx.clickThunk(); setShowLaunchpad(true); }} style={{ display: 'flex', alignItems: 'center', gap: 6, borderRadius: 999, padding: '2px 12px 2px 6px', background: 'linear-gradient(180deg, #FFE18D, #EAB340)' }}>
            <img src="/assets/hud-piggy-coin.png" alt="Piggy Bank" style={{ height: 24 }} />
            <span style={{ fontWeight: 900 }}>{coins}</span>
          </button>
          <div style={{ background: '#3E97F7', color: '#fff', borderRadius: 999, padding: '3px 12px', border: '2px solid #205DA8', fontSize: 13 }}>★ LVL 4</div>
          <button className="xploreos-menu-item" onMouseEnter={() => uiSfx.hoverPop()} onClick={() => { uiSfx.clickThunk(); setShowSpotlight((s) => !s); }} title="Quick Find (⌘ + Space)" style={{ fontSize: 18 }}>🔍</button>
        </div>
      </header>

      {toastBanner && (
        <div style={{ position: 'absolute', top: 56, left: '50%', transform: 'translateX(-50%)', background: '#FFFDF7', border: '4px solid #E5A93B', borderRadius: 999, padding: '10px 24px', fontWeight: 900, fontSize: 17, color: '#4A2B0A', boxShadow: '0 14px 32px rgba(45, 25, 5, 0.3)', zIndex: 95 }}>
          {toastBanner}
        </div>
      )}

      <aside onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', right: 18, top: 60, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
        {['XPLORE HD', 'MY STORIES', 'MY ART', 'JUMPSTART'].map((label) => (
          <TactileDesktopIcon
            key={label} label={label}
            img={label === 'JUMPSTART' ? '/assets/icon-launchpad.jpg' : '/assets/icon-finder.png'}
            selected={selectedDesktopIcon === label}
            onSelect={() => setSelectedDesktopIcon(label)}
            onOpen={() => { if (label === 'JUMPSTART') setShowLaunchpad(true); else openOrFocus('finder'); }}
          />
        ))}
      </aside>

      {openWindows.includes('active-game') && activeGame && (
        <MacWindow
          title={`${activeGame.title} — ${activeGame.subtitle}`}
          focused={focusedWindow === 'active-game'}
          left={80} top={58} width={860} height={525} noPadding
          onFocus={() => setFocusedWindow('active-game')}
          onClose={() => setOpenWindows((w) => w.filter((x) => x !== 'active-game'))}
          onMinimize={() => setOpenWindows((w) => w.filter((x) => x !== 'active-game'))}
        >
          <iframe src={activeGame.entryUrl} title={activeGame.title} style={{ width: '100%', height: '100%', border: 'none' }} />
        </MacWindow>
      )}

      {openWindows.includes('writer') && (
        <MacWindow
          title="STORY WRITER" focused={focusedWindow === 'writer'} left={58} top={68} width={670} height={465}
          onFocus={() => setFocusedWindow('writer')}
          onClose={() => setOpenWindows((w) => w.filter((x) => x !== 'writer'))}
          onMinimize={() => setOpenWindows((w) => w.filter((x) => x !== 'writer'))}
        >
          <StoryWriter
            onSave={async (title, content) => {
              const res = await fetch('http://127.0.0.1:4000/api/kid/story/save', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ folder: 'My Stories', filename: title, content }),
              }).catch(() => null);
              if (res?.ok) { const json = await res.json(); setCoins(json.balance); }
            }}
            onReadAloud={(text) => {
              fetch('http://127.0.0.1:4000/api/kid/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) }).catch(() => {});
            }}
          />
        </MacWindow>
      )}

      {openWindows.includes('finder') && (
        <MacWindow
          title="MY ART — FINDER" focused={focusedWindow === 'finder'} left={752} top={114} width={360} height={370}
          onFocus={() => setFocusedWindow('finder')}
          onClose={() => setOpenWindows((w) => w.filter((x) => x !== 'finder'))}
          onMinimize={() => setOpenWindows((w) => w.filter((x) => x !== 'finder'))}
        >
          <p style={{ marginTop: 0, fontSize: 14, fontWeight: 700, color: '#6E481B' }}>Drag drawings onto Story Writer, or launch JumpStart Games!</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {['ROCKET.PNG', 'CASTLE.PNG'].map((art) => (
              <button key={art} className="xploreos-pill-btn" draggable onMouseEnter={() => uiSfx.hoverPop()} onDragStart={(e) => e.dataTransfer.setData('text/xploreos-art-url', '/assets/hud-piggy-coin.png')} style={{ background: '#FFFDF7', borderRadius: 14, padding: 14, textAlign: 'center', cursor: 'grab' }}>
                <div style={{ fontSize: 34 }}>🎨</div>
                <div style={{ fontSize: 13, marginTop: 6 }}>{art}</div>
              </button>
            ))}
          </div>
        </MacWindow>
      )}

      {showSpotlight && (
        <div onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', top: 92, left: '50%', transform: 'translateX(-50%)', width: 540, background: '#FDF6E2', border: '4px solid #C8963E', borderRadius: 22, padding: 18, boxShadow: '0 26px 60px rgba(36, 20, 4, 0.45)', zIndex: 90 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <span style={{ fontSize: 22 }}>🔍</span>
            <input autoFocus value={spotlightQuery} onChange={(e) => setSpotlightQuery(e.target.value)} placeholder="Quick Find stories, art, or JumpStart games..." style={{ flex: 1, border: 'none', background: 'transparent', fontSize: 21, fontWeight: 800, outline: 'none', color: '#3B220A' }} />
            <span style={{ fontSize: 12, fontWeight: 900, padding: '4px 8px', borderRadius: 8, background: '#EAD096', color: '#5B3710' }}>⌘ + SPACE</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {STARTER_GAMES.filter((g) => g.title.toLowerCase().includes(spotlightQuery.toLowerCase())).map((g) => (
              <button key={g.slug} className="xploreos-pill-btn" onMouseEnter={() => uiSfx.hoverPop()} onClick={() => launchStarterGame(g)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', textAlign: 'left' }}>
                <span>🎮 {g.title} — {g.subtitle}</span>
                <span>{g.badge}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {showLaunchpad && (
        <div onClick={() => setShowLaunchpad(false)} style={{ position: 'absolute', inset: '44px 0 98px 0', backdropFilter: 'blur(9px)', background: 'rgba(58, 35, 10, 0.42)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, zIndex: 75 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 12 }}>
            {(['all', 'learn', 'play'] as const).map((tab) => (
              <button key={tab} className="xploreos-pill-btn" onMouseEnter={() => uiSfx.hoverPop()} onClick={() => { uiSfx.clickThunk(); setLaunchpadFilter(tab); }} style={{ padding: '8px 20px', background: launchpadFilter === tab ? '#FFE082' : '#FFF8E5' }}>
                {tab === 'all' ? '⭐ ALL GAMES' : tab === 'learn' ? '📗 LEARN (+15 🪙)' : '🕹️ PLAY (20 🪙)'}
              </button>
            ))}
          </div>
          <div onClick={(e) => e.stopPropagation()} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 340px)', gap: 22 }}>
            {STARTER_GAMES.filter((g) => launchpadFilter === 'all' || g.tier === launchpadFilter).map((card) => {
              const isLocked = card.tier === 'play' && !unlockedSlugs.includes(card.slug);
              return (
                <button key={card.slug} className={`xploreos-holo-card ${rattlingSlug === card.slug ? 'xploreos-card-rattle' : ''}`} onMouseEnter={() => uiSfx.hoverPop()} onClick={() => launchStarterGame(card)} style={{ height: 195, background: card.accentBg, padding: 0, textAlign: 'left', color: '#fff' }}>
                  <img src={card.coverImg} alt={card.title} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: isLocked ? 'brightness(0.78)' : 'none' }} />
                  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '10px 14px', background: 'linear-gradient(180deg, transparent, rgba(20,10,2,0.86))', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                    <div>
                      <div style={{ fontSize: 18, fontWeight: 900 }}>{card.title}</div>
                      <div style={{ fontSize: 12, opacity: 0.92 }}>{card.subtitle}</div>
                    </div>
                    <span style={{ background: isLocked ? '#F59E0B' : '#22C55E', padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 900 }}>
                      {isLocked ? `🔒 ${card.cost} 🪙` : card.badge}
                    </span>
                  </div>
                  {isLocked && <img src="/assets/overlay-arcade-lock.png" alt="Locked" style={{ position: 'absolute', right: 12, top: 10, width: 62, height: 62 }} />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <nav onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', bottom: 14, left: '50%', transform: 'translateX(-50%)', background: 'rgba(253, 244, 218, 0.94)', border: '3px solid #C8963E', borderRadius: 24, padding: '8px 20px', display: 'flex', alignItems: 'center', gap: 18, boxShadow: '0 12px 30px rgba(59, 36, 12, 0.34)', zIndex: 85 }}>
        {dockItems.map((item, idx) => (
          <TactileDockIcon key={item.label} label={item.label} img={item.img} active={item.active} badgeCount={item.badgeCount} isNeighbor={hoveredDockIdx !== null && Math.abs(hoveredDockIdx - idx) === 1} onHoverChange={(h) => setHoveredDockIdx(h ? idx : null)} onClick={item.onClick} />
        ))}
        <div style={{ width: 2, height: 48, background: '#C8963E' }} />
        <TactileDockIcon label="TRASH" img="/assets/icon-trash.jpg" active={false} isNeighbor={hoveredDockIdx === dockItems.length - 1} onHoverChange={(h) => setHoveredDockIdx(h ? dockItems.length : null)} onClick={() => openOrFocus('finder')} />
      </nav>
    </div>
  );
};
