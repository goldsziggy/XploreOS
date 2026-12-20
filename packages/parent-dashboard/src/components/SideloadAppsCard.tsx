import React, { useRef, useState } from 'react';
import type { AppManifest, EconomyTier, UnifiedWindowEntry } from '@xploreos/shared';
import {
  ArrowRight,
  Disc3,
  Globe,
  HardDriveUpload,
  Layers,
  LayoutGrid,
  Play,
  Save,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  closeAppOverride,
  fileToBase64,
  launchAppOverride,
  patchApp,
  registerRetroApp,
  registerWebApp,
  sideloadZipBundle,
  unlockAppOverride,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

interface SideloadAppsCardProps {
  apps: AppManifest[];
  compact?: boolean;
  section?: 'all' | 'catalog' | 'emu-url' | 'zip-upload';
  unlockedSlugs?: string[];
  freeExploreMode?: boolean;
  windows?: UnifiedWindowEntry[];
  onOpenFullCatalog?: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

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

export const SideloadAppsCard: React.FC<SideloadAppsCardProps> = ({
  apps,
  compact = false,
  section = 'all',
  unlockedSlugs = [],
  freeExploreMode = false,
  windows = [],
  onOpenFullCatalog,
  onRefresh,
  onToast,
}) => {
  const [tab, setTab] = useState<'zip' | 'webapp' | 'retro'>(
    section === 'emu-url' ? 'webapp' : 'zip'
  );
  const effectiveTab = section === 'zip-upload' ? 'zip' : section === 'emu-url' && tab === 'zip' ? 'webapp' : tab;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [zipSlug, setZipSlug] = useState('');
  const [zipTitle, setZipTitle] = useState('');
  const [zipTier, setZipTier] = useState<EconomyTier>('learn');
  const [zipEarn, setZipEarn] = useState(15);
  const [zipUnlock, setZipUnlock] = useState(0);
  const [zipStatus, setZipStatus] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState(false);

  const [webSlug, setWebSlug] = useState('');
  const [webTitle, setWebTitle] = useState('');
  const [webUrl, setWebUrl] = useState('');
  const [webDomains, setWebDomains] = useState('');
  const [webTier, setWebTier] = useState<EconomyTier>('learn');
  const [webBusy, setWebBusy] = useState(false);

  const [retroSlug, setRetroSlug] = useState('');
  const [retroTitle, setRetroTitle] = useState('');
  const [retroEngine, setRetroEngine] = useState<'dosbox-x-win95' | 'wine98' | 'scummvm'>(
    'dosbox-x-win95'
  );
  const [retroMediaPath, setRetroMediaPath] = useState('/var/lib/xploreos/roms/jumpstart-1st.iso');
  const [retroLaunchExe, setRetroLaunchExe] = useState('');
  const [retroTier, setRetroTier] = useState<EconomyTier>('learn');
  const [retroBusy, setRetroBusy] = useState(false);

  const [drafts, setDrafts] = useState<
    Record<string, { earnCoinsPer15Min: number; unlockCostCoins: number }>
  >({});
  const [savingSlug, setSavingSlug] = useState<string | null>(null);
  const [overrideBusySlug, setOverrideBusySlug] = useState<string | null>(null);

  const selectZipFile = (file: File | null) => {
    if (!file) return;
    setZipFile(file);
    setZipStatus(`Ready: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`);
    if (!zipSlug) setZipSlug(slugify(file.name) || 'custom-game');
    if (!zipTitle) setZipTitle(titleize(file.name) || 'Custom HTML5 App');
  };

  const handleZipDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) selectZipFile(dropped);
  };

  const deployZip = async () => {
    if (!zipFile) {
      onToast('error', 'Choose or drop a .zip HTML5 bundle first.');
      return;
    }
    const cleanSlug = slugify(zipSlug || zipFile.name);
    if (!cleanSlug) {
      onToast('error', 'Provide a valid lowercase slug (letters, numbers, hyphens).');
      return;
    }
    setZipBusy(true);
    setZipStatus(`Uploading ${zipFile.name}...`);
    try {
      const zipBase64 = await fileToBase64(zipFile);
      const res = await sideloadZipBundle({
        slug: cleanSlug,
        title: zipTitle.trim() || titleize(cleanSlug),
        economyTier: zipTier,
        earnCoinsPer15Min: zipTier === 'learn' ? zipEarn : 0,
        unlockCostCoins: zipTier === 'play' ? zipUnlock : 0,
        zipBase64,
        filename: zipFile.name,
      });
      const countText =
        res.extractedFiles !== undefined ? ` (${res.extractedFiles} files)` : '';
      setZipStatus(`Deployed "${cleanSlug}" offline${countText}.`);
      setZipFile(null);
      setZipSlug('');
      setZipTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onRefresh();
      onToast('success', `HTML5 bundle "${cleanSlug}" sideloaded.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ZIP sideload failed';
      setZipStatus(`Error: ${msg}`);
      onToast('error', msg);
    } finally {
      setZipBusy(false);
    }
  };

  const handleZipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await deployZip();
  };

  const handleWebAppSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSlug = slugify(webSlug || webTitle);
    const allowedDomains = webDomains
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean);

    if (!cleanSlug || !webTitle.trim() || !webUrl.trim()) {
      onToast('error', 'Slug, title, and entry URL are required.');
      return;
    }

    setWebBusy(true);
    try {
      await registerWebApp({
        slug: cleanSlug,
        title: webTitle.trim(),
        entryUrl: webUrl.trim(),
        allowedDomains,
        economyTier: webTier,
        earnCoinsPer15Min: webTier === 'learn' ? 15 : 0,
        unlockCostCoins: webTier === 'play' ? 20 : 0,
      });
      setWebSlug('');
      setWebTitle('');
      setWebUrl('');
      setWebDomains('');
      await onRefresh();
      onToast('success', `WebApp "${cleanSlug}" registered & Chromium policy updated.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'WebApp registration failed');
    } finally {
      setWebBusy(false);
    }
  };

  const handleRetroSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSlug = slugify(retroSlug || retroTitle);
    if (!cleanSlug || !retroTitle.trim() || !retroMediaPath.trim()) {
      onToast('error', 'Slug, title, and .ISO/media path are required.');
      return;
    }

    setRetroBusy(true);
    try {
      await registerRetroApp({
        slug: cleanSlug,
        title: retroTitle.trim(),
        engine: retroEngine,
        mediaPath: retroMediaPath.trim(),
        launchExe: retroLaunchExe.trim() || undefined,
        economyTier: retroTier,
        earnCoinsPer15Min: retroTier === 'learn' ? 15 : 0,
        unlockCostCoins: retroTier === 'play' ? 20 : 0,
      });
      setRetroSlug('');
      setRetroTitle('');
      setRetroLaunchExe('');
      await onRefresh();
      onToast('success', `Retro app "${cleanSlug}" (${retroEngine}) added.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Retro registration failed');
    } finally {
      setRetroBusy(false);
    }
  };

  const handleToggleVisible = async (app: AppManifest) => {
    setSavingSlug(app.slug);
    try {
      await patchApp(app.slug, { visible: !app.visible });
      await onRefresh();
      onToast('info', `${app.title} ${!app.visible ? 'enabled' : 'hidden'} on desktop.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Visibility update failed');
    } finally {
      setSavingSlug(null);
    }
  };

  const handleUnlockApp = async (app: AppManifest) => {
    setOverrideBusySlug(app.slug);
    try {
      await unlockAppOverride({ slug: app.slug, durationMinutes: 60 });
      await onRefresh();
      onToast('success', `Unlocked "${app.title}" for 60m.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Failed to unlock ${app.title}`);
    } finally {
      setOverrideBusySlug(null);
    }
  };

  const handleLaunchApp = async (app: AppManifest) => {
    setOverrideBusySlug(app.slug);
    try {
      await launchAppOverride(app.slug);
      await onRefresh();
      onToast('success', `Launched "${app.title}" on desktop.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Failed to launch ${app.title}`);
    } finally {
      setOverrideBusySlug(null);
    }
  };

  const handleCloseApp = async (app: AppManifest, pid?: number) => {
    setOverrideBusySlug(app.slug);
    try {
      await closeAppOverride({ slug: app.slug, pid: pid && pid > 0 ? pid : undefined });
      await onRefresh();
      onToast('info', `Closed "${app.title}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Failed to close ${app.title}`);
    } finally {
      setOverrideBusySlug(null);
    }
  };

  const updateDraft = (app: AppManifest, field: 'earnCoinsPer15Min' | 'unlockCostCoins', value: number) => {
    setDrafts((prev) => ({
      ...prev,
      [app.slug]: {
        earnCoinsPer15Min: prev[app.slug]?.earnCoinsPer15Min ?? app.earnCoinsPer15Min,
        unlockCostCoins: prev[app.slug]?.unlockCostCoins ?? app.unlockCostCoins,
        [field]: value,
      },
    }));
  };

  const handleSaveEconomy = async (app: AppManifest) => {
    const draft = drafts[app.slug];
    if (!draft) return;
    setSavingSlug(app.slug);
    try {
      await patchApp(app.slug, {
        earnCoinsPer15Min: draft.earnCoinsPer15Min,
        unlockCostCoins: draft.unlockCostCoins,
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[app.slug];
        return next;
      });
      await onRefresh();
      onToast('success', `Updated economy rates for ${app.title}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Economy update failed');
    } finally {
      setSavingSlug(null);
    }
  };

  const findRunningWindow = (slug: string) =>
    windows.find((w) => w.slug === slug || w.appId === slug);

  // COMPACT MODE (Dashboard Bento Card — Matches Mock 17)
  if (compact) {
    const previewApps = apps.slice(0, 6);
    return (
      <section className="panel-card bento-card" aria-label="App Catalog and Sideloader">
        <div className="panel-head compact-head">
          <div className="panel-title-group">
            <LayoutGrid size={16} className="panel-icon" />
            <h2 className="panel-title">App Catalog &amp; Sideloader</h2>
          </div>
          {onOpenFullCatalog && (
            <button type="button" className="link-btn" onClick={onOpenFullCatalog}>
              All ({apps.length}) <ArrowRight size={12} />
            </button>
          )}
        </div>

        {/* Dashed .ZIP HTML5 Dropzone Matching Mock 17 */}
        <div
          className={`zip-dropzone compact-dropzone ${dragging ? 'dragging' : ''}`}
          role="button"
          tabIndex={0}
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
          onDrop={handleZipDrop}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="zip-dropzone-title">
              {zipFile ? zipFile.name : '.ZIP HTML5 Dropzone'}
            </div>
            <div className="zip-dropzone-sub">
              {zipFile
                ? zipStatus || 'Ready to unpack offline'
                : 'Drag & drop offline HTML5 apps or games here (Max 50MB)'}
            </div>
          </div>
          <Upload size={17} className="muted-icon" />
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,application/zip"
            style={{ display: 'none' }}
            onChange={(e) => selectZipFile(e.target.files?.[0] ?? null)}
          />
        </div>

        {zipFile && (
          <div className="inline-form-row" style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-emerald btn-xs btn-block"
              disabled={zipBusy}
              onClick={() => void deployZip()}
            >
              <Upload size={12} />
              {zipBusy ? 'Deploying...' : `Deploy "${zipTitle || zipFile.name}"`}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => {
                setZipFile(null);
                setZipStatus(null);
              }}
            >
              Cancel
            </button>
          </div>
        )}

        {/* Compact App List Matching Mock 17 */}
        <div className="catalog-compact-list">
          {previewApps.length === 0 ? (
            <div className="empty-state">No apps registered yet.</div>
          ) : (
            previewApps.map((app) => {
              const isPlay = app.economyTier === 'play';
              const isUnlocked = freeExploreMode || !isPlay || unlockedSlugs.includes(app.slug);
              const running = findRunningWindow(app.slug);
              const busy = savingSlug === app.slug || overrideBusySlug === app.slug;

              return (
                <div className="catalog-compact-row" key={app.slug}>
                  <div className="catalog-compact-name">
                    <span>{app.title}</span>
                    {running && <span className="status-dot dot-emerald" title="Running now" />}
                  </div>

                  <div className="catalog-compact-actions">
                    {isPlay && !isUnlocked && (
                      <button
                        type="button"
                        className="icon-action-btn"
                        disabled={busy}
                        onClick={() => void handleUnlockApp(app)}
                        title={`Unlock ${app.title} (60m)`}
                      >
                        <Unlock size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-action-btn"
                      disabled={busy}
                      onClick={() => void handleLaunchApp(app)}
                      title={`Launch ${app.title}`}
                    >
                      <Play size={12} />
                    </button>
                    {running && (
                      <button
                        type="button"
                        className="icon-action-btn danger"
                        disabled={busy}
                        onClick={() => void handleCloseApp(app, running.pid)}
                        title={`Close ${app.title}`}
                      >
                        <X size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={app.visible}
                      aria-label={`Toggle ${app.title}`}
                      className={`toggle-pill ${
                        !app.visible ? 'off' : isPlay && !isUnlocked ? 'limit' : 'on'
                      }`}
                      disabled={busy}
                      onClick={() => void handleToggleVisible(app)}
                    >
                      <span>
                        {!app.visible ? 'OFF' : isPlay && !isUnlocked ? 'Limit Active' : 'ON'}
                      </span>
                      <span className="toggle-pill-dot" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    );
  }

  // FULL MODE (App Catalog Tab)
  return (
    <section className="panel-card" aria-label="App Catalog and Sideloader">
      <div className="panel-head">
        <div className="panel-title-group">
          <LayoutGrid size={17} className="panel-icon" />
          <div>
            <h2 className="panel-title">App Catalog &amp; Sideloader</h2>
            <p className="panel-subtitle">
              Deploy offline .ZIP HTML5 games, allowlisted WebApps, or retro .ISO runners and control live overrides
            </p>
          </div>
        </div>
        <span className="pill-badge pill-slate">
          {apps.filter((a) => a.visible).length}/{apps.length} visible
        </span>
      </div>

      <div className={section === 'all' ? 'bento-two-col' : 'stack-col'}>
        {/* LEFT: Sideloader Forms */}
        {(section === 'all' || section === 'emu-url' || section === 'zip-upload') && (
        <div className="sub-panel">
          {section !== 'zip-upload' && (
          <div className="segmented-tabs" role="tablist" style={{ marginBottom: 12 }}>
            {section === 'all' && (
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === 'zip'}
              className={`seg-tab-btn ${effectiveTab === 'zip' ? 'active' : ''}`}
              onClick={() => setTab('zip')}
            >
              <HardDriveUpload size={13} /> .ZIP Bundle
            </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === 'webapp'}
              className={`seg-tab-btn ${effectiveTab === 'webapp' ? 'active' : ''}`}
              onClick={() => setTab('webapp')}
            >
              <Globe size={13} /> WebApp / EmuBrowser URL
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === 'retro'}
              className={`seg-tab-btn ${effectiveTab === 'retro' ? 'active' : ''}`}
              onClick={() => setTab('retro')}
            >
              <Disc3 size={13} /> Retro .ISO
            </button>
          </div>
          )}

          {effectiveTab === 'zip' && (
            <form onSubmit={handleZipSubmit} className="stack-col">
              <div
                className={`zip-dropzone ${dragging ? 'dragging' : ''}`}
                role="button"
                tabIndex={0}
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
                onDrop={handleZipDrop}
              >
                <Upload size={22} className="icon-amber" />
                <div className="zip-dropzone-title">
                  {zipFile ? zipFile.name : 'Drop HTML5 .ZIP Bundle Here'}
                </div>
                <div className="zip-dropzone-sub">
                  ZipSlip-safe offline unpack to <code>/apps/&lt;slug&gt;/</code> (Max 50MB)
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  style={{ display: 'none' }}
                  onChange={(e) => selectZipFile(e.target.files?.[0] ?? null)}
                />
              </div>

              <div className="field-grid">
                <label className="field-label">
                  Slug
                  <input
                    type="text"
                    className="field-input"
                    value={zipSlug}
                    onChange={(e) => setZipSlug(e.target.value)}
                    placeholder="math-rocket"
                  />
                </label>
                <label className="field-label">
                  Display Title
                  <input
                    type="text"
                    className="field-input"
                    value={zipTitle}
                    onChange={(e) => setZipTitle(e.target.value)}
                    placeholder="Math Rocket Lab"
                  />
                </label>
              </div>

              <div className="field-grid field-grid-3">
                <label className="field-label">
                  Tier
                  <select
                    className="field-select"
                    value={zipTier}
                    onChange={(e) => {
                      const nextTier = e.target.value as EconomyTier;
                      setZipTier(nextTier);
                      if (nextTier === 'learn') {
                        setZipEarn(15);
                        setZipUnlock(0);
                      } else if (nextTier === 'play') {
                        setZipEarn(0);
                        setZipUnlock(20);
                      } else {
                        setZipEarn(0);
                        setZipUnlock(0);
                      }
                    }}
                  >
                    <option value="learn">Learn (+Coins)</option>
                    <option value="create">Create (Free)</option>
                    <option value="play">Play (Unlock)</option>
                  </select>
                </label>
                <label className="field-label">
                  Earn / 15m
                  <input
                    type="number"
                    min={0}
                    max={60}
                    className="field-input"
                    value={zipEarn}
                    onChange={(e) => setZipEarn(Number(e.target.value) || 0)}
                  />
                </label>
                <label className="field-label">
                  Unlock Cost
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="field-input"
                    value={zipUnlock}
                    onChange={(e) => setZipUnlock(Number(e.target.value) || 0)}
                  />
                </label>
              </div>

              {zipStatus && <div className="info-callout">{zipStatus}</div>}

              <button type="submit" className="btn btn-amber-solid btn-block" disabled={zipBusy || !zipFile}>
                <Upload size={14} />
                {zipBusy ? 'Uploading .ZIP Bundle...' : 'Upload & Sideload .ZIP Bundle'}
              </button>
            </form>
          )}

          {effectiveTab === 'webapp' && (
            <form onSubmit={handleWebAppSubmit} className="stack-col">
              <div className="info-callout">
                Regenerates <code>/etc/chromium/policies/managed/xploreos.json</code> with{' '}
                <code>URLBlocklist: [&quot;*&quot;]</code> and your explicit allowlist.
              </div>
              <div className="field-grid">
                <label className="field-label">
                  Slug
                  <input
                    type="text"
                    className="field-input"
                    value={webSlug}
                    onChange={(e) => setWebSlug(e.target.value)}
                    placeholder="pbs-kids-math"
                  />
                </label>
                <label className="field-label">
                  Title
                  <input
                    type="text"
                    className="field-input"
                    value={webTitle}
                    onChange={(e) => setWebTitle(e.target.value)}
                    placeholder="PBS Kids Math"
                  />
                </label>
              </div>
              <label className="field-label">
                Entry URL
                <input
                  type="url"
                  className="field-input"
                  value={webUrl}
                  onChange={(e) => setWebUrl(e.target.value)}
                  placeholder="https://pbskids.org/games/math"
                />
              </label>
              <div className="field-grid">
                <label className="field-label">
                  Allowed Domains (comma-separated)
                  <input
                    type="text"
                    className="field-input"
                    value={webDomains}
                    onChange={(e) => setWebDomains(e.target.value)}
                    placeholder="pbskids.org, cdn.pbskids.org"
                  />
                </label>
                <label className="field-label">
                  Economy Tier
                  <select
                    className="field-select"
                    value={webTier}
                    onChange={(e) => setWebTier(e.target.value as EconomyTier)}
                  >
                    <option value="learn">Learn</option>
                    <option value="create">Create</option>
                    <option value="play">Play</option>
                  </select>
                </label>
              </div>
              <button type="submit" className="btn btn-amber-solid btn-block" disabled={webBusy}>
                <Globe size={14} />
                {webBusy ? 'Updating Policy...' : 'Register Allowlisted WebApp'}
              </button>
            </form>
          )}

          {effectiveTab === 'retro' && (
            <form onSubmit={handleRetroSubmit} className="stack-col">
              <div className="field-grid">
                <label className="field-label">
                  Slug
                  <input
                    type="text"
                    className="field-input"
                    value={retroSlug}
                    onChange={(e) => setRetroSlug(e.target.value)}
                    placeholder="jumpstart-1st-grade"
                  />
                </label>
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
              </div>
              <div className="field-grid">
                <label className="field-label">
                  Retro Engine
                  <select
                    className="field-select"
                    value={retroEngine}
                    onChange={(e) =>
                      setRetroEngine(e.target.value as 'dosbox-x-win95' | 'wine98' | 'scummvm')
                    }
                  >
                    <option value="dosbox-x-win95">dosbox-x-win95 (16-bit Win95)</option>
                    <option value="wine98">wine98 (32-bit OverlayFS)</option>
                    <option value="scummvm">scummvm (Point &amp; Click)</option>
                  </select>
                </label>
                <label className="field-label">
                  Economy Tier
                  <select
                    className="field-select"
                    value={retroTier}
                    onChange={(e) => setRetroTier(e.target.value as EconomyTier)}
                  >
                    <option value="learn">Learn</option>
                    <option value="create">Create</option>
                    <option value="play">Play</option>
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
                  placeholder="/var/lib/xploreos/roms/jumpstart.iso"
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
              <button type="submit" className="btn btn-amber-solid btn-block" disabled={retroBusy}>
                <Disc3 size={14} />
                {retroBusy ? 'Registering...' : 'Register Retro .ISO App'}
              </button>
            </form>
          )}
        </div>
        )}

        {/* RIGHT: Installed App Catalog + Live Overrides */}
        {(section === 'all' || section === 'catalog') && (
        <div className="sub-panel">
          <div className="sub-panel-header">
            <h3 className="sub-panel-title">
              <Layers size={14} /> Installed Apps ({apps.length})
            </h3>
            {freeExploreMode && <span className="pill-badge pill-emerald">Free Explore Active</span>}
          </div>

          {apps.length === 0 ? (
            <div className="empty-state">No apps registered yet. Sideload a .zip or check agent status.</div>
          ) : (
            <div className="catalog-full-list">
              {apps.map((app) => {
                const draft = drafts[app.slug];
                const earnVal = draft ? draft.earnCoinsPer15Min : app.earnCoinsPer15Min;
                const unlockVal = draft ? draft.unlockCostCoins : app.unlockCostCoins;
                const isDirty =
                  Boolean(draft) &&
                  (draft.earnCoinsPer15Min !== app.earnCoinsPer15Min ||
                    draft.unlockCostCoins !== app.unlockCostCoins);
                const isPlay = app.economyTier === 'play';
                const isUnlocked = freeExploreMode || !isPlay || unlockedSlugs.includes(app.slug);
                const running = findRunningWindow(app.slug);
                const busy = savingSlug === app.slug || overrideBusySlug === app.slug;

                return (
                  <div className="app-item-card" key={app.slug}>
                    <div className="app-item-top">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="row-primary-text">{app.title}</div>
                        <div className="app-meta-row">
                          <span className={`pill-badge tier-${app.economyTier}`}>{app.economyTier}</span>
                          <span className="pill-badge pill-slate">{app.runner}</span>
                          {app.subjects && app.subjects.length > 0 && (
                            <span className="pill-badge pill-slate">{app.subjects.join(', ')}</span>
                          )}
                          <code className="mono-muted">{app.slug}</code>
                        </div>
                      </div>

                      <div className="app-override-btns">
                        {isPlay && !isUnlocked && (
                          <button
                            type="button"
                            className="btn btn-amber btn-xs"
                            disabled={busy}
                            onClick={() => void handleUnlockApp(app)}
                          >
                            <Unlock size={12} /> Unlock
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          disabled={busy}
                          onClick={() => void handleLaunchApp(app)}
                        >
                          <Play size={12} /> Launch
                        </button>
                        <button
                          type="button"
                          className="btn btn-crimson-ghost btn-xs"
                          disabled={busy}
                          onClick={() => void handleCloseApp(app, running?.pid)}
                          title={running ? `Close running PID ${running.pid}` : `Close ${app.title}`}
                        >
                          <X size={12} /> Close
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={app.visible}
                          aria-label={`Toggle Launchpad visibility for ${app.title}`}
                          className={`toggle-pill ${
                            !app.visible ? 'off' : isPlay && !isUnlocked ? 'limit' : 'on'
                          }`}
                          disabled={busy}
                          onClick={() => void handleToggleVisible(app)}
                        >
                          <span>{!app.visible ? 'OFF' : isPlay && !isUnlocked ? 'Limit' : 'ON'}</span>
                          <span className="toggle-pill-dot" />
                        </button>
                      </div>
                    </div>

                    <div className="app-sliders-row">
                      <label className="field-label" style={{ fontSize: '0.72rem' }}>
                        <span>
                          Earn / 15m: <strong className="mono-value">+{earnVal}</strong>
                        </span>
                        <input
                          type="range"
                          className="pill-slider"
                          min={0}
                          max={60}
                          step={5}
                          value={earnVal}
                          onChange={(e) =>
                            updateDraft(app, 'earnCoinsPer15Min', Number(e.target.value))
                          }
                        />
                      </label>

                      <label className="field-label" style={{ fontSize: '0.72rem' }}>
                        <span>
                          Unlock Cost: <strong className="mono-value">{unlockVal}</strong>
                        </span>
                        <input
                          type="range"
                          className="pill-slider"
                          min={0}
                          max={100}
                          step={5}
                          value={unlockVal}
                          onChange={(e) =>
                            updateDraft(app, 'unlockCostCoins', Number(e.target.value))
                          }
                        />
                      </label>

                      <button
                        type="button"
                        className={`btn btn-xs ${isDirty ? 'btn-emerald' : 'btn-ghost'}`}
                        disabled={!isDirty || savingSlug === app.slug}
                        onClick={() => void handleSaveEconomy(app)}
                      >
                        <Save size={12} /> Save
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}
      </div>
    </section>
  );
};
