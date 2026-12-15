import React, { useRef, useState } from 'react';
import type { AppManifest, EconomyTier } from '@xploreos/shared';
import {
  Disc3,
  Globe,
  HardDriveUpload,
  Layers,
  Save,
  UploadCloud,
} from 'lucide-react';
import {
  fileToBase64,
  patchApp,
  registerRetroApp,
  registerWebApp,
  sideloadZipBundle,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

interface SideloadAppsCardProps {
  apps: AppManifest[];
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
  onRefresh,
  onToast,
}) => {
  const [tab, setTab] = useState<'zip' | 'webapp' | 'retro'>('zip');

  // ZIP Sideloader state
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

  // Remote WebApp Registrar state
  const [webSlug, setWebSlug] = useState('');
  const [webTitle, setWebTitle] = useState('');
  const [webUrl, setWebUrl] = useState('');
  const [webDomains, setWebDomains] = useState('');
  const [webTier, setWebTier] = useState<EconomyTier>('learn');
  const [webBusy, setWebBusy] = useState(false);

  // Retro .ISO Registrar state
  const [retroSlug, setRetroSlug] = useState('');
  const [retroTitle, setRetroTitle] = useState('');
  const [retroEngine, setRetroEngine] = useState<'dosbox-x-win95' | 'wine98' | 'scummvm'>(
    'dosbox-x-win95'
  );
  const [retroMediaPath, setRetroMediaPath] = useState('/var/lib/xploreos/roms/jumpstart-1st.iso');
  const [retroLaunchExe, setRetroLaunchExe] = useState('');
  const [retroTier, setRetroTier] = useState<EconomyTier>('learn');
  const [retroBusy, setRetroBusy] = useState(false);

  // Local economy slider drafts per slug (prevents 4s polling overwrite while dragging)
  const [drafts, setDrafts] = useState<
    Record<string, { earnCoinsPer15Min: number; unlockCostCoins: number }>
  >({});
  const [savingSlug, setSavingSlug] = useState<string | null>(null);

  const selectZipFile = (file: File | null) => {
    if (!file) return;
    setZipFile(file);
    setZipStatus(`Ready to upload: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`);
    if (!zipSlug) setZipSlug(slugify(file.name) || 'custom-game');
    if (!zipTitle) setZipTitle(titleize(file.name) || 'Custom HTML5 App');
  };

  const handleZipDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) selectZipFile(dropped);
  };

  const handleZipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
    setZipStatus(`Encoding & uploading ${zipFile.name}...`);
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
        res.extractedFiles !== undefined ? ` (${res.extractedFiles} files unpacked)` : '';
      setZipStatus(`Deployed "${cleanSlug}" offline${countText}!`);
      setZipFile(null);
      setZipSlug('');
      setZipTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onRefresh();
      onToast('success', `HTML5 bundle "${cleanSlug}" sideloaded to Launchpad!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ZIP sideload failed';
      setZipStatus(`Error: ${msg}`);
      onToast('error', msg);
    } finally {
      setZipBusy(false);
    }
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
      onToast('success', `WebApp "${cleanSlug}" registered & Chromium policy regenerated.`);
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
      onToast('success', `Retro app "${cleanSlug}" (${retroEngine}) added to Launchpad.`);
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
      onToast('info', `${app.title} ${!app.visible ? 'shown on' : 'hidden from'} Launchpad.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Visibility update failed');
    } finally {
      setSavingSlug(null);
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

  return (
    <section className="control-card" aria-label="Sideload Web and Retro Apps">
      <div className="card-plaque">
        <h2>SIDELOAD WEB &amp; RETRO APPS</h2>
      </div>

      {/* Deploy / Register Multi-Tab Panel */}
      <div className="sub-panel">
        <div className="tab-strip" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'zip'}
            className={`tab-btn ${tab === 'zip' ? 'active' : ''}`}
            onClick={() => setTab('zip')}
          >
            <HardDriveUpload size={13} /> .ZIP Bundle
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'webapp'}
            className={`tab-btn ${tab === 'webapp' ? 'active' : ''}`}
            onClick={() => setTab('webapp')}
          >
            <Globe size={13} /> WebApp
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'retro'}
            className={`tab-btn ${tab === 'retro' ? 'active' : ''}`}
            onClick={() => setTab('retro')}
          >
            <Disc3 size={13} /> Retro .ISO
          </button>
        </div>

        {/* Tab 1: Drag-and-Drop .ZIP HTML5 Bundle Uploader */}
        {tab === 'zip' && (
          <form onSubmit={handleZipSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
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
              <UploadCloud size={30} color="#B87E1E" />
              <div className="zip-dropzone-title">
                {zipFile ? zipFile.name : 'Drop HTML5 .ZIP Bundle Here'}
              </div>
              <div className="zip-dropzone-sub">
                or click to browse · ZipSlip-safe offline unpack to /apps/&lt;slug&gt;/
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

            <div className="field-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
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

            <button type="submit" className="btn btn-gold btn-block" disabled={zipBusy || !zipFile}>
              <UploadCloud size={15} />
              {zipBusy ? 'Uploading .ZIP Bundle...' : 'Upload & Sideload .ZIP Bundle'}
            </button>
          </form>
        )}

        {/* Tab 2: Remote Domain-Allowlisted WebApp Registrar */}
        {tab === 'webapp' && (
          <form onSubmit={handleWebAppSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div className="info-callout">
              Regenerates <code>/etc/chromium/policies/managed/xploreos.json</code> with{' '}
              <code>URLBlocklist: [&quot;*&quot;]</code> and your explicit <code>URLAllowlist</code>.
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
                  <option value="learn">Learn (Green)</option>
                  <option value="create">Create (Purple)</option>
                  <option value="play">Play (Blue)</option>
                </select>
              </label>
            </div>
            <button type="submit" className="btn btn-gold btn-block" disabled={webBusy}>
              <Globe size={15} />
              {webBusy ? 'Updating Chromium Policy...' : 'Register Allowlisted WebApp'}
            </button>
          </form>
        )}

        {/* Tab 3: JumpStart .ISO Retro-Runner Registrar */}
        {tab === 'retro' && (
          <form onSubmit={handleRetroSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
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
                  <option value="learn">Learn (Green)</option>
                  <option value="create">Create (Purple)</option>
                  <option value="play">Play (Blue)</option>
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
            <button type="submit" className="btn btn-gold btn-block" disabled={retroBusy}>
              <Disc3 size={15} />
              {retroBusy ? 'Registering Retro App...' : 'Register Retro .ISO App'}
            </button>
          </form>
        )}
      </div>

      {/* Installed App Catalog List */}
      <div className="sub-panel">
        <div className="sub-panel-header">
          <h3 className="sub-panel-title">
            <Layers size={15} /> Installed App Catalog ({apps.length})
          </h3>
          <span className="mini-stat-pill">
            {apps.filter((a) => a.visible).length} visible
          </span>
        </div>

        {apps.length === 0 ? (
          <div className="empty-state">No apps registered yet. Sideload a .zip or check agent status.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            {apps.map((app) => {
              const draft = drafts[app.slug];
              const earnVal = draft ? draft.earnCoinsPer15Min : app.earnCoinsPer15Min;
              const unlockVal = draft ? draft.unlockCostCoins : app.unlockCostCoins;
              const isDirty =
                Boolean(draft) &&
                (draft.earnCoinsPer15Min !== app.earnCoinsPer15Min ||
                  draft.unlockCostCoins !== app.unlockCostCoins);

              return (
                <div className="app-row" key={app.slug}>
                  <div className="app-row-top">
                    <div style={{ minWidth: 0 }}>
                      <h4 className="app-row-title">{app.title}</h4>
                      <div className="app-row-meta">
                        <span className={`tier-pill tier-${app.economyTier}`}>
                          {app.economyTier}
                        </span>
                        <span className="runner-badge">{(app.subjects && app.subjects.length > 0 ? app.subjects.join(', ') : '—')}</span>
                        <span className="runner-badge">{app.runner}</span>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            color: 'var(--ink-muted)',
                            fontFamily: 'ui-monospace, monospace',
                          }}
                        >
                          {app.slug}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          color: app.visible ? '#1c6e32' : 'var(--ink-muted)',
                        }}
                      >
                        {app.visible ? 'Shown' : 'Hidden'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={app.visible}
                        aria-label={`Toggle Launchpad visibility for ${app.title}`}
                        className={`gold-switch ${app.visible ? 'checked' : ''}`}
                        disabled={savingSlug === app.slug}
                        onClick={() => handleToggleVisible(app)}
                      >
                        <span className="gold-switch-thumb" />
                      </button>
                    </div>
                  </div>

                  {/* Economy Sliders */}
                  <div className="app-sliders">
                    <label className="field-label" style={{ fontSize: '0.7rem' }}>
                      <span>
                        Earn / 15m: <strong>+{earnVal}</strong>
                      </span>
                      <input
                        type="range"
                        className="range-slider"
                        min={0}
                        max={60}
                        step={5}
                        value={earnVal}
                        onChange={(e) =>
                          updateDraft(app, 'earnCoinsPer15Min', Number(e.target.value))
                        }
                      />
                    </label>

                    <label className="field-label" style={{ fontSize: '0.7rem' }}>
                      <span>
                        Unlock Cost: <strong>{unlockVal}</strong>
                      </span>
                      <input
                        type="range"
                        className="range-slider"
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
                      className={`btn btn-sm ${isDirty ? 'btn-emerald' : 'btn-cream'}`}
                      disabled={!isDirty || savingSlug === app.slug}
                      onClick={() => handleSaveEconomy(app)}
                      title="Save economy rates"
                    >
                      <Save size={13} />
                      Save
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
