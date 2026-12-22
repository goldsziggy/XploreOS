import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AddGameWizardStep,
  AppManifest,
  EconomyTier,
  EmuBrowserCatalogItem,
  EmuBrowserCatalogResponse,
  EmuBrowserConsoleId,
} from '@xploreos/shared';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Disc3,
  Gamepad2,
  Globe,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  fetchEmuBrowserCatalog,
  fileToBase64,
  getEmuBrowserCoverUrl,
  installEmuBrowserGame,
  patchApp,
  registerRetroApp,
  registerWebApp,
  sideloadZipBundle,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

export interface AddGameWizardSheetProps {
  open: boolean;
  connected: boolean;
  childName: string;
  ageTierLabel?: string;
  apps: AppManifest[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

type AccessRuleOption = 'daily_after_school' | 'free_explore' | 'weekend_only';

const ACCESS_RULE_LABELS: Record<AccessRuleOption, string> = {
  daily_after_school: 'Daily After School',
  free_explore: 'Free Explore',
  weekend_only: 'Weekend Only',
};

const CONSOLE_DISPLAY_LABELS: Record<string, { short: string; full: string }> = {
  snes: { short: 'SNES', full: 'Super Nintendo (SFC)' },
  nes: { short: 'NES', full: 'Nintendo Entertainment System' },
  gba: { short: 'GBA', full: 'Game Boy Advance' },
  gameboy: { short: 'GB', full: 'Game Boy / Color' },
  n64: { short: 'N64', full: 'Nintendo 64' },
  genesis: { short: 'Genesis', full: 'Sega Genesis / Mega Drive' },
  psx: { short: 'PS1', full: 'PlayStation (PSX)' },
  nds: { short: 'NDS', full: 'Nintendo DS' },
  dos: { short: 'DOS', full: 'MS-DOS Retro' },
  gamegear: { short: 'GG', full: 'Sega Game Gear' },
  saturn: { short: 'Saturn', full: 'Sega Saturn' },
  atari2600: { short: 'Atari', full: 'Atari 2600' },
  virtualboy: { short: 'VB', full: 'Virtual Boy' },
};

const QUICK_CONSOLE_CHIPS: ReadonlyArray<{ id: 'all' | EmuBrowserConsoleId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'snes', label: 'SNES' },
  { id: 'nes', label: 'NES' },
  { id: 'gba', label: 'GBA' },
  { id: 'n64', label: 'N64' },
  { id: 'genesis', label: 'Genesis' },
  { id: 'psx', label: 'PS1' },
  { id: 'dos', label: 'DOS' },
];

type StagedPackage =
  | {
      kind: 'emubrowser';
      title: string;
      slug: string;
      consoleShort: string;
      consoleFull: string;
      pagePath: string;
      coverUrl: string | null;
      badgeText: string;
    }
  | {
      kind: 'zip';
      title: string;
      slug: string;
      file: File;
      sizeKb: number;
      badgeText: string;
    }
  | {
      kind: 'webapp';
      title: string;
      slug: string;
      entryUrl: string;
      allowedDomains: string[];
      badgeText: string;
    }
  | {
      kind: 'retro';
      title: string;
      slug: string;
      engine: 'dosbox-x-win95' | 'wine98' | 'scummvm';
      mediaPath: string;
      launchExe?: string;
      badgeText: string;
    };

function slugify(name: string): string {
  return name
    .replace(/\.zip$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function titleize(name: string): string {
  return name
    .replace(/\.zip$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase())
    .trim();
}

function parseEmuBrowserUrl(raw: string): { consoleId: string; slug: string; pagePath: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const asUrl = /^https?:\/\//i.test(trimmed)
      ? new URL(trimmed)
      : trimmed.startsWith('/games/')
        ? new URL(`https://emubrowser.com${trimmed}`)
        : null;
    if (!asUrl) return null;
    if (!/emubrowser\.com$/i.test(asUrl.hostname)) return null;
    const match = asUrl.pathname.match(/^\/games\/([a-z0-9_-]+)\/([a-z0-9_-]+)/i);
    if (!match) return null;
    const consoleId = match[1].toLowerCase();
    const slug = match[2].toLowerCase();
    return { consoleId, slug, pagePath: `/games/${consoleId}/${slug}` };
  } catch {
    return null;
  }
}

export const AddGameWizardSheet: React.FC<AddGameWizardSheetProps> = ({
  open,
  connected,
  childName,
  ageTierLabel = 'Explorers',
  apps,
  onClose,
  onRefresh,
  onToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<AddGameWizardStep>(1);
  const [dragging, setDragging] = useState(false);

  // Step 1 inputs
  const [urlInput, setUrlInput] = useState('');
  const [catalog, setCatalog] = useState<EmuBrowserCatalogResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [consoleFilter, setConsoleFilter] = useState<'all' | EmuBrowserConsoleId>('all');

  // Optional Retro .ISO inputs
  const [retroTitle, setRetroTitle] = useState('');
  const [retroEngine, setRetroEngine] = useState<'dosbox-x-win95' | 'wine98' | 'scummvm'>(
    'dosbox-x-win95'
  );
  const [retroMediaPath, setRetroMediaPath] = useState('/var/lib/xploreos/roms/jumpstart-1st.iso');
  const [retroLaunchExe, setRetroLaunchExe] = useState('');

  // Step 2 staged package + economy controls
  const [staged, setStaged] = useState<StagedPackage | null>(null);
  const [economyTier, setEconomyTier] = useState<EconomyTier>('play');
  const [unlockCost, setUnlockCost] = useState(20);
  const [earnRate, setEarnRate] = useState(15);
  const [sessionMinutes, setSessionMinutes] = useState(15);
  const [cacheOffline, setCacheOffline] = useState(true);
  const [accessRule, setAccessRule] = useState<AccessRuleOption>('daily_after_school');
  const [publishing, setPublishing] = useState(false);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const res = await fetchEmuBrowserCatalog({ refresh: false });
      setCatalog(res);
    } catch {
      // Allow manual URL or .ZIP even if catalog endpoint is offline
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setStaged(null);
    setUrlInput('');
    setCatalogSearch('');
    setConsoleFilter('all');
    if (connected && !catalog) {
      void loadCatalog();
    }
  }, [open, connected, catalog, loadCatalog]);

  const installedSlugs = useMemo(() => new Set(apps.map((a) => a.slug)), [apps]);

  const quickPickItems = useMemo(() => {
    const items = catalog?.items ?? [];
    const q = catalogSearch.trim().toLowerCase();
    return items
      .filter((item) => {
        if (consoleFilter !== 'all' && item.consoleId !== consoleFilter) return false;
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.consoleLabel.toLowerCase().includes(q) ||
          item.slug.toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [catalog?.items, catalogSearch, consoleFilter]);

  if (!open) return null;

  const advanceToStep2 = (pkg: StagedPackage, defaultTier: EconomyTier) => {
    setStaged(pkg);
    setEconomyTier(defaultTier);
    setUnlockCost(defaultTier === 'play' ? 20 : 0);
    setEarnRate(defaultTier === 'learn' ? 15 : 0);
    setSessionMinutes(15);
    setCacheOffline(true);
    setAccessRule(defaultTier === 'create' ? 'free_explore' : 'daily_after_school');
    setStep(2);
  };

  const handleSelectZip = (file: File | null) => {
    if (!file) return;
    const cleanSlug = slugify(file.name) || 'custom-game';
    const cleanTitle = titleize(file.name) || 'Custom HTML5 App';
    advanceToStep2(
      {
        kind: 'zip',
        title: cleanTitle,
        slug: cleanSlug,
        file,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        badgeText: 'Verified Offline HTML5 Bundle',
      },
      'learn'
    );
  };

  const handlePickCatalogItem = (item: EmuBrowserCatalogItem) => {
    const meta = CONSOLE_DISPLAY_LABELS[item.consoleId] ?? {
      short: item.consoleId.toUpperCase(),
      full: item.consoleLabel,
    };
    advanceToStep2(
      {
        kind: 'emubrowser',
        title: item.title,
        slug: item.slug,
        consoleShort: meta.short,
        consoleFull: meta.full,
        pagePath: item.pagePath,
        coverUrl: getEmuBrowserCoverUrl(item.coverPath),
        badgeText: 'Verified Emulation Package',
      },
      'play'
    );
  };

  const handleInspectUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = urlInput.trim();
    if (!raw) {
      onToast('error', 'Paste an EmuBrowser game URL or an allowlisted WebApp URL.');
      return;
    }
    const emuParsed = parseEmuBrowserUrl(raw);
    if (emuParsed) {
      const match = catalog?.items.find(
        (it) =>
          it.pagePath.toLowerCase() === emuParsed.pagePath.toLowerCase() ||
          (it.consoleId === emuParsed.consoleId && it.slug === emuParsed.slug)
      );
      const meta = CONSOLE_DISPLAY_LABELS[emuParsed.consoleId] ?? {
        short: emuParsed.consoleId.toUpperCase(),
        full: emuParsed.consoleId.toUpperCase(),
      };
      advanceToStep2(
        {
          kind: 'emubrowser',
          title: match?.title ?? titleize(emuParsed.slug),
          slug: match?.slug ?? emuParsed.slug,
          consoleShort: meta.short,
          consoleFull: match?.consoleLabel ?? meta.full,
          pagePath: match?.pagePath ?? emuParsed.pagePath,
          coverUrl: match?.coverPath ? getEmuBrowserCoverUrl(match.coverPath) : null,
          badgeText: 'Verified Emulation Package',
        },
        'play'
      );
      return;
    }

    try {
      const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      const hostBase = parsed.hostname.replace(/^www\./i, '');
      const inferredTitle = titleize(hostBase.split('.')[0] || 'WebApp');
      advanceToStep2(
        {
          kind: 'webapp',
          title: inferredTitle,
          slug: slugify(hostBase) || 'custom-webapp',
          entryUrl: parsed.toString(),
          allowedDomains: [parsed.hostname],
          badgeText: 'Allowlisted WebApp URL',
        },
        'learn'
      );
    } catch {
      onToast('error', 'Enter a valid https:// URL or EmuBrowser game link.');
    }
  };

  const handleStageRetro = () => {
    const cleanTitle = retroTitle.trim();
    const cleanPath = retroMediaPath.trim();
    if (!cleanTitle || !cleanPath) {
      onToast('error', 'Enter a title and .ISO media path.');
      return;
    }
    advanceToStep2(
      {
        kind: 'retro',
        title: cleanTitle,
        slug: slugify(cleanTitle) || 'retro-app',
        engine: retroEngine,
        mediaPath: cleanPath,
        launchExe: retroLaunchExe.trim() || undefined,
        badgeText: `Verified ${retroEngine} Image`,
      },
      'play'
    );
  };

  const handlePublish = async () => {
    if (!staged) return;
    setPublishing(true);
    try {
      let publishedSlug = staged.slug;
      const effectiveCost = economyTier === 'play' ? unlockCost : 0;
      const effectiveEarn = economyTier === 'learn' ? earnRate : 0;

      if (staged.kind === 'emubrowser') {
        const res = await installEmuBrowserGame({
          pagePath: staged.pagePath,
          economyTier,
          unlockCostCoins: effectiveCost,
          earnCoinsPer15Min: effectiveEarn,
          titleOverride: staged.title,
        });
        publishedSlug = res.app?.slug ?? staged.slug;
      } else if (staged.kind === 'zip') {
        const zipBase64 = await fileToBase64(staged.file);
        const res = await sideloadZipBundle({
          slug: staged.slug,
          title: staged.title,
          economyTier,
          earnCoinsPer15Min: effectiveEarn,
          unlockCostCoins: effectiveCost,
          zipBase64,
          filename: staged.file.name,
        });
        publishedSlug = res.app?.slug ?? staged.slug;
      } else if (staged.kind === 'webapp') {
        const res = await registerWebApp({
          slug: staged.slug,
          title: staged.title,
          entryUrl: staged.entryUrl,
          allowedDomains: staged.allowedDomains,
          economyTier,
          earnCoinsPer15Min: effectiveEarn,
          unlockCostCoins: effectiveCost,
        });
        publishedSlug = res.app?.slug ?? staged.slug;
      } else {
        const res = await registerRetroApp({
          slug: staged.slug,
          title: staged.title,
          engine: staged.engine,
          mediaPath: staged.mediaPath,
          launchExe: staged.launchExe,
          economyTier,
          earnCoinsPer15Min: effectiveEarn,
          unlockCostCoins: effectiveCost,
        });
        publishedSlug = res.app?.slug ?? staged.slug;
      }

      if (publishedSlug && sessionMinutes !== 15) {
        await patchApp(publishedSlug, {
          sessionBlockMinutes: sessionMinutes,
          unlockCostCoins: effectiveCost,
          earnCoinsPer15Min: effectiveEarn,
        }).catch(() => undefined);
      }

      await onRefresh();
      onToast('success', `Published "${staged.title}" to ${childName}'s library.`);
      onClose();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not publish game');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div
      className="gw-modal-backdrop align-bottom"
      role="dialog"
      aria-modal="true"
      aria-label="Add Game or App Wizard"
      data-testid="add-game-wizard-sheet"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget && !publishing) onClose();
      }}
    >
      <div className="gw-sheet gw-v09-wizard-sheet">
        <div className="gw-sheet-handle" aria-hidden="true" />

        {/* Header matching Mock 32 Right */}
        <div className="gw-v09-wizard-head">
          <button
            type="button"
            className="gw-icon-btn"
            aria-label={step === 2 ? 'Back to Step 1' : 'Close wizard'}
            disabled={publishing}
            onClick={() => {
              if (step === 2) setStep(1);
              else onClose();
            }}
          >
            {step === 2 ? <ArrowLeft size={17} /> : <X size={17} />}
          </button>

          <div className="gw-v09-wizard-head-center">
            <h2 className="gw-dialog-title">Add Game or App</h2>
            <span className="gw-v09-kicker">Games &amp; Apps</span>
          </div>

          <span className="gw-v09-child-chip">
            <span className="gw-v09-dot is-ok" />
            {childName} · {ageTierLabel}
          </span>
        </div>

        {/* Visual 2-Step Header Pill */}
        <div className="gw-v09-step-pills" role="tablist" aria-label="Add game steps">
          <button
            type="button"
            role="tab"
            aria-selected={step === 1}
            className={`gw-v09-step-pill ${step === 1 ? 'is-active' : 'is-done'}`}
            onClick={() => !publishing && setStep(1)}
            data-testid="wizard-step-1-pill"
          >
            <strong>Step 1:</strong>
            <span>.ZIP or Emu URL</span>
          </button>
          <ArrowRight size={15} className="gw-v09-step-arrow" aria-hidden="true" />
          <button
            type="button"
            role="tab"
            aria-selected={step === 2}
            disabled={!staged || publishing}
            className={`gw-v09-step-pill ${step === 2 ? 'is-active' : ''}`}
            onClick={() => staged && setStep(2)}
            data-testid="wizard-step-2-pill"
          >
            <strong>Step 2:</strong>
            <span>Economy &amp; Cache</span>
          </button>
        </div>

        {/* STEP 1: Unified .ZIP dropzone + EmuBrowser URL + Quick Picks */}
        {step === 1 && (
          <div className="gw-v09-wizard-body" data-testid="wizard-step-1-body">
            {/* .ZIP HTML5 Dropzone */}
            <div
              className={`zip-dropzone ${dragging ? 'dragging' : ''}`}
              role="button"
              tabIndex={0}
              data-testid="wizard-zip-dropzone"
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) handleSelectZip(dropped);
              }}
            >
              <Upload size={20} className="text-emerald" />
              <div className="zip-dropzone-title">Drop HTML5 .ZIP Bundle or Tap to Browse</div>
              <div className="zip-dropzone-sub">
                Offline unpack to <code>/apps/&lt;slug&gt;/</code> (Max 50MB)
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,application/zip"
                style={{ display: 'none' }}
                onChange={(e) => handleSelectZip(e.target.files?.[0] ?? null)}
              />
            </div>

            {/* EmuBrowser or WebApp URL Input */}
            <form onSubmit={handleInspectUrl} className="gw-v09-url-form">
              <label className="field-label" style={{ flex: 1 }}>
                EmuBrowser Game URL or Allowlisted Site
                <div className="gw-v09-url-row">
                  <input
                    type="text"
                    className="field-input"
                    data-testid="wizard-emu-url-input"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://emubrowser.com/games/snes/chrono-trigger"
                  />
                  <button
                    type="submit"
                    className="btn btn-emerald"
                    style={{ minHeight: 44, flexShrink: 0 }}
                    data-testid="wizard-inspect-url-btn"
                  >
                    Next <ArrowRight size={14} />
                  </button>
                </div>
              </label>
            </form>

            {/* 1-Tap EmuBrowser Retro Quick-Pick Catalog */}
            <div className="gw-v09-section">
              <div className="gw-v09-section-head">
                <span className="gw-v09-section-label">1-TAP EMUBROWSER QUICK PICKS</span>
                {catalogLoading && <RefreshCw size={13} className="spin" />}
              </div>

              <div className="gw-v09-quickpick-search">
                <Search size={14} className="muted-icon" />
                <input
                  type="search"
                  className="field-input field-input-sm"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search SNES, GBA, NES, N64, PS1 titles…"
                  aria-label="Search EmuBrowser catalog"
                />
              </div>

              <div className="gw-v09-chip-wrap">
                {QUICK_CONSOLE_CHIPS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`gw-v09-filter-chip ${consoleFilter === c.id ? 'is-active' : ''}`}
                    onClick={() => setConsoleFilter(c.id)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {quickPickItems.length === 0 ? (
                <div className="empty-state" style={{ padding: '12px' }}>
                  {catalogLoading
                    ? 'Loading EmuBrowser retro catalog…'
                    : 'Paste any emubrowser.com/games/<console>/<slug> URL above to continue.'}
                </div>
              ) : (
                <div className="gw-v09-quickpick-list" data-testid="wizard-quickpick-list">
                  {quickPickItems.map((item) => {
                    const already = item.installed || installedSlugs.has(item.slug);
                    const meta = CONSOLE_DISPLAY_LABELS[item.consoleId];
                    const cover = getEmuBrowserCoverUrl(item.coverPath);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="gw-v09-quickpick-row"
                        data-testid={`wizard-quickpick-${item.slug}`}
                        onClick={() => handlePickCatalogItem(item)}
                      >
                        <div className="gw-v09-quickpick-thumb">
                          {cover ? (
                            <img src={cover} alt="" loading="lazy" />
                          ) : (
                            <Gamepad2 size={16} />
                          )}
                        </div>
                        <div className="gw-v09-quickpick-meta">
                          <span className="gw-v09-quickpick-title">{item.title}</span>
                          <span className="gw-v09-quickpick-sub">
                            {meta?.short ?? item.consoleLabel} · Offline ROM Cache
                          </span>
                        </div>
                        <span className={`pill-badge ${already ? 'pill-emerald' : 'pill-slate'}`}>
                          {already ? 'Installed' : 'Select →'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Collapsible Retro .ISO Option */}
            <details className="emub-advanced-details">
              <summary className="emub-advanced-summary">
                <span>Advanced: Local Retro .ISO (DOSBox / Wine98 / ScummVM)</span>
                <span className="emub-advanced-hint">Mount local disc images</span>
              </summary>
              <div className="emub-advanced-body stack-col">
                <div className="field-grid">
                  <label className="field-label">
                    Title
                    <input
                      type="text"
                      className="field-input"
                      value={retroTitle}
                      onChange={(e) => setRetroTitle(e.target.value)}
                      placeholder="JumpStart 1st Grade"
                    />
                  </label>
                  <label className="field-label">
                    Engine
                    <select
                      className="field-select"
                      value={retroEngine}
                      onChange={(e) =>
                        setRetroEngine(e.target.value as 'dosbox-x-win95' | 'wine98' | 'scummvm')
                      }
                    >
                      <option value="dosbox-x-win95">dosbox-x-win95</option>
                      <option value="wine98">wine98</option>
                      <option value="scummvm">scummvm</option>
                    </select>
                  </label>
                </div>
                <label className="field-label">
                  Media / .ISO Path
                  <input
                    type="text"
                    className="field-input"
                    value={retroMediaPath}
                    onChange={(e) => setRetroMediaPath(e.target.value)}
                  />
                </label>
                <label className="field-label">
                  Launch Executable (optional)
                  <input
                    type="text"
                    className="field-input"
                    value={retroLaunchExe}
                    onChange={(e) => setRetroLaunchExe(e.target.value)}
                    placeholder="JS1ST.EXE"
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 44 }}
                  onClick={handleStageRetro}
                >
                  <Disc3 size={14} /> Continue with .ISO →
                </button>
              </div>
            </details>
          </div>
        )}

        {/* STEP 2: Verified Package Summary + Economy & Cache Controls (Mock 32 Right) */}
        {step === 2 && staged && (
          <div className="gw-v09-wizard-body" data-testid="wizard-step-2-body">
            {/* Verified Package Summary Card */}
            <div className="gw-v09-card gw-v09-verified-pkg" data-testid="wizard-verified-package">
              <div className="gw-v09-pkg-title">
                {staged.title}
                {staged.kind === 'emubrowser'
                  ? ` · ${staged.consoleShort} · 60fps Optimal`
                  : staged.kind === 'zip'
                    ? ` · ${staged.sizeKb} KB Offline`
                    : ''}
              </div>
              <div className="gw-v09-pkg-body">
                <div className="gw-v09-pkg-art">
                  {staged.kind === 'emubrowser' && staged.coverUrl ? (
                    <img src={staged.coverUrl} alt={staged.title} />
                  ) : staged.kind === 'webapp' ? (
                    <Globe size={24} />
                  ) : staged.kind === 'retro' ? (
                    <Disc3 size={24} />
                  ) : (
                    <Gamepad2 size={24} />
                  )}
                </div>
                <div className="gw-v09-pkg-meta">
                  <span className="gw-v09-verified-pill">
                    <CheckCircle2 size={13} /> {staged.badgeText}
                  </span>
                  <span className="gw-v09-pkg-sub">
                    {staged.kind === 'emubrowser'
                      ? staged.consoleFull
                      : staged.kind === 'zip'
                        ? staged.file.name
                        : staged.kind === 'webapp'
                          ? staged.entryUrl
                          : staged.mediaPath}
                  </span>
                </div>
              </div>
            </div>

            {/* ECONOMY & ACCESS RULES */}
            <div className="gw-v09-section">
              <h3 className="gw-v09-section-label">ECONOMY &amp; ACCESS RULES</h3>

              {/* Tier selector */}
              <div className="gw-v09-tier-seg" role="radiogroup" aria-label="Economy tier">
                {(
                  [
                    { id: 'play', label: 'Play (Coins)' },
                    { id: 'learn', label: 'Learn (+Coins)' },
                    { id: 'create', label: 'Free / Create' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={economyTier === t.id}
                    className={`gw-v09-tier-btn ${economyTier === t.id ? 'is-active' : ''}`}
                    onClick={() => {
                      setEconomyTier(t.id);
                      if (t.id === 'play' && unlockCost === 0) setUnlockCost(20);
                      if (t.id === 'learn' && earnRate === 0) setEarnRate(15);
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="gw-v09-card gw-v09-rules-card">
                {/* Unlock Cost or Earn Rate Stepper */}
                {economyTier === 'play' && (
                  <div className="gw-v09-rule-row">
                    <span className="gw-v09-rule-label">
                      Unlock Cost: <strong>{unlockCost} Coins</strong>
                    </span>
                    <div className="gw-v09-stepper">
                      <button
                        type="button"
                        className="gw-v09-step-btn"
                        aria-label="Decrease unlock cost"
                        onClick={() => setUnlockCost((c) => Math.max(0, c - 5))}
                      >
                        <Minus size={15} />
                      </button>
                      <span className="gw-v09-step-val" data-testid="wizard-unlock-cost">
                        {unlockCost}
                      </span>
                      <button
                        type="button"
                        className="gw-v09-step-btn"
                        aria-label="Increase unlock cost"
                        onClick={() => setUnlockCost((c) => Math.min(100, c + 5))}
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>
                )}

                {economyTier === 'learn' && (
                  <div className="gw-v09-rule-row">
                    <span className="gw-v09-rule-label">
                      Earn Reward: <strong>+{earnRate} Coins / 15m</strong>
                    </span>
                    <div className="gw-v09-stepper">
                      <button
                        type="button"
                        className="gw-v09-step-btn"
                        aria-label="Decrease earn reward"
                        onClick={() => setEarnRate((c) => Math.max(0, c - 5))}
                      >
                        <Minus size={15} />
                      </button>
                      <span className="gw-v09-step-val">+{earnRate}</span>
                      <button
                        type="button"
                        className="gw-v09-step-btn"
                        aria-label="Increase earn reward"
                        onClick={() => setEarnRate((c) => Math.min(60, c + 5))}
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>
                )}

                {/* Session Block Minutes Stepper */}
                <div className="gw-v09-rule-row">
                  <span className="gw-v09-rule-label">
                    Session: <strong>{sessionMinutes} min</strong>
                  </span>
                  <div className="gw-v09-stepper">
                    <button
                      type="button"
                      className="gw-v09-step-btn"
                      aria-label="Decrease session minutes"
                      onClick={() => setSessionMinutes((m) => Math.max(5, m - 5))}
                    >
                      <Minus size={15} />
                    </button>
                    <span className="gw-v09-step-val" data-testid="wizard-session-min">
                      {sessionMinutes} min
                    </span>
                    <button
                      type="button"
                      className="gw-v09-step-btn"
                      aria-label="Increase session minutes"
                      onClick={() => setSessionMinutes((m) => Math.min(90, m + 5))}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>

                {/* Cache Offline Toggle */}
                <div className="gw-v09-rule-row">
                  <span className="gw-v09-rule-label">
                    Cache Offline · <strong>{cacheOffline ? 'ON' : 'OFF'}</strong>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cacheOffline}
                    aria-label="Cache Offline"
                    className={`gw-v09-switch ${cacheOffline ? 'is-on' : ''}`}
                    onClick={() => setCacheOffline((v) => !v)}
                  >
                    <span className="gw-v09-switch-thumb" />
                  </button>
                </div>

                {/* Access Rule Selector */}
                <div className="gw-v09-rule-row">
                  <span className="gw-v09-rule-label">Access Rule</span>
                  <select
                    className="gw-v09-rule-select"
                    aria-label="Access Rule"
                    value={accessRule}
                    onChange={(e) => setAccessRule(e.target.value as AccessRuleOption)}
                  >
                    {(Object.keys(ACCESS_RULE_LABELS) as AccessRuleOption[]).map((key) => (
                      <option key={key} value={key}>
                        {ACCESS_RULE_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Full-Width Emerald Publish CTA */}
            <button
              type="button"
              className="gw-v09-cta-emerald"
              disabled={!connected || publishing}
              onClick={() => void handlePublish()}
              data-testid="wizard-publish-game-btn"
            >
              {publishing ? (
                <>
                  <RefreshCw size={16} className="spin" />
                  <span>Publishing &amp; Caching Offline…</span>
                </>
              ) : (
                <>
                  <span>Publish to {childName}</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
