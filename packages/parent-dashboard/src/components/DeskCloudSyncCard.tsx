import React, { useCallback, useEffect, useState } from 'react';
import type { DeskCloudSyncStatus } from '@xploreos/shared';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  FileText,
  FolderSync,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  fetchDeskCloudSyncStatus,
  runDeskCloudSyncNow,
  updateDeskCloudSyncConfig,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

interface DeskCloudSyncCardProps {
  connected: boolean;
  onToast: ToastSender;
}

export const DeskCloudSyncCard: React.FC<DeskCloudSyncCardProps> = ({ connected, onToast }) => {
  const [status, setStatus] = useState<DeskCloudSyncStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [folderIdInput, setFolderIdInput] = useState('');
  const [folderNameInput, setFolderNameInput] = useState('XploreOS Kid Work');
  const [showCreds, setShowCreds] = useState(false);
  const [authTab, setAuthTab] = useState<'service_account' | 'oauth'>('service_account');
  const [saJson, setSaJson] = useState('');
  const [oauthClientId, setOauthClientId] = useState('');
  const [oauthClientSecret, setOauthClientSecret] = useState('');
  const [oauthRefreshToken, setOauthRefreshToken] = useState('');

  const load = useCallback(async () => {
    const next = await fetchDeskCloudSyncStatus();
    if (next) {
      setStatus(next);
      setFolderIdInput(next.driveFolderId ?? '');
      setFolderNameInput(next.driveFolderName || 'XploreOS Kid Work');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const applyPatch = async (patch: Parameters<typeof updateDeskCloudSyncConfig>[0], okMsg: string) => {
    setSaving(true);
    try {
      const res = await updateDeskCloudSyncConfig(patch);
      if (res.status) setStatus(res.status);
      onToast('success', okMsg);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update Google Drive sync settings');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authTab === 'service_account') {
      if (!saJson.trim()) {
        onToast('error', 'Paste your Google Service Account JSON first.');
        return;
      }
      await applyPatch(
        {
          serviceAccountJson: saJson.trim(),
          driveFolderId: folderIdInput.trim() || null,
          driveFolderName: folderNameInput.trim() || 'XploreOS Kid Work',
          enabled: true,
        },
        'Google Service Account credentials saved securely (root-only 0600).'
      );
      setSaJson('');
      setShowCreds(false);
    } else {
      if (!oauthClientId.trim() || !oauthClientSecret.trim() || !oauthRefreshToken.trim()) {
        onToast('error', 'Enter OAuth Client ID, Client Secret, and Refresh Token.');
        return;
      }
      await applyPatch(
        {
          oauthClientId: oauthClientId.trim(),
          oauthClientSecret: oauthClientSecret.trim(),
          oauthRefreshToken: oauthRefreshToken.trim(),
          driveFolderId: folderIdInput.trim() || null,
          driveFolderName: folderNameInput.trim() || 'XploreOS Kid Work',
          enabled: true,
        },
        'Google OAuth credentials saved securely (root-only 0600).'
      );
      setOauthClientSecret('');
      setOauthRefreshToken('');
      setShowCreds(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await runDeskCloudSyncNow();
      if (res.status) setStatus(res.status);
      if (res.ok) {
        onToast(
          'success',
          `Google Drive synced: ${res.uploaded} uploaded, ${res.skipped} unchanged.`
        );
      } else {
        onToast('error', res.errors?.[0] || 'Google Drive sync reported an error.');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const toggleSyncFolder = (folder: 'School' | 'My Stories') => {
    if (!status) return;
    const exists = status.syncFolders.includes(folder);
    const next = exists
      ? status.syncFolders.filter((f) => f !== folder)
      : [...status.syncFolders, folder];
    if (next.length === 0) {
      onToast('info', 'Keep at least one folder selected to sync.');
      return;
    }
    void applyPatch({ syncFolders: next }, `Updated synced folders (${next.join(', ')}).`);
  };

  return (
    <section className="panel-card" data-testid="desk-cloud-sync-card" aria-label="Google Drive Desk Backup">
      <div className="panel-head">
        <div className="panel-title-group">
          <Cloud size={18} className="panel-icon" />
          <div>
            <h2 className="panel-title">Google Drive Desk Sync (Parent-Only)</h2>
            <p className="panel-subtitle">
              Silently backs up kids&apos; <strong>Xplore Docs</strong> &amp; <strong>Slide Studio</strong> decks from{' '}
              <code className="mono-inline">School</code> &amp; <code className="mono-inline">My Stories</code> to your
              family Drive.
            </p>
          </div>
        </div>
        <span
          className={`pill-badge ${
            status?.enabled && status.hasCredentials
              ? status.lastError
                ? 'pill-amber'
                : 'pill-emerald'
              : 'pill-slate'
          }`}
        >
          {status?.enabled && status.hasCredentials
            ? status.lastError
              ? 'Attention Needed'
              : 'Active · Root-Only'
            : status?.hasCredentials
              ? 'Paused'
              : 'Not Configured'}
        </span>
      </div>

      {/* Air-Gap Invariant Banner */}
      <div
        className="sub-panel"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 12px',
          marginBottom: 12,
          borderColor: 'rgba(16, 185, 129, 0.35)',
        }}
      >
        <ShieldCheck size={16} className="icon-emerald" style={{ flexShrink: 0 }} />
        <span style={{ fontSize: '0.8rem', lineHeight: 1.4 }}>
          <strong>Air-Gap Preserved:</strong> Runs strictly inside the root appliance daemon. Kids remain 100% offline
          with zero Google account sign-in or browser access.
        </span>
      </div>

      {loading || !status ? (
        <div className="muted-text" style={{ fontSize: '0.84rem' }}>
          Loading cloud sync status...
        </div>
      ) : (
        <div className="stack-col" style={{ gap: 12 }}>
          {/* Primary Controls Row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={status.enabled}
                  disabled={!connected || saving || !status.hasCredentials}
                  onChange={(e) =>
                    void applyPatch(
                      { enabled: e.target.checked },
                      e.target.checked ? 'Google Drive backup enabled.' : 'Google Drive backup paused.'
                    )
                  }
                />
                Enable Background Sync
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={status.autoSyncOnSave}
                  disabled={!connected || saving}
                  onChange={(e) =>
                    void applyPatch({ autoSyncOnSave: e.target.checked }, 'Updated auto-sync on save.')
                  }
                />
                Auto-Sync When Kids Save
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={status.convertToGoogleDocs}
                  disabled={!connected || saving}
                  onChange={(e) =>
                    void applyPatch(
                      { convertToGoogleDocs: e.target.checked },
                      e.target.checked
                        ? 'Docs will convert into native Google Docs on Drive.'
                        : 'Docs will upload as standalone HTML files.'
                    )
                  }
                />
                Convert .DOC → Google Docs
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={status.includeArt}
                  disabled={!connected || saving}
                  onChange={(e) =>
                    void applyPatch({ includeArt: e.target.checked }, 'Updated My Art PNG backup.')
                  }
                />
                Include My Art (.PNG)
              </label>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowCreds((v) => !v)}
              >
                <KeyRound size={14} />
                {status.hasCredentials ? 'Credentials & Folder' : 'Connect Google Drive'}
              </button>

              <button
                type="button"
                className="btn btn-emerald btn-sm"
                data-testid="cloud-sync-run-btn"
                disabled={!connected || syncing || !status.hasCredentials}
                onClick={() => void handleSyncNow()}
              >
                <RefreshCw size={14} className={syncing ? 'spin' : ''} />
                {syncing ? 'Syncing…' : 'Sync Now'}
              </button>
            </div>
          </div>

          {/* Folder Selection & Target Folder */}
          <div className="sub-panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="inset-metric-label">SYNCED FOLDERS</span>
                {(['School', 'My Stories'] as const).map((folder) => (
                  <label key={folder} className="checkbox-row" style={{ fontSize: '0.8rem' }}>
                    <input
                      type="checkbox"
                      checked={status.syncFolders.includes(folder)}
                      disabled={!connected || saving}
                      onChange={() => toggleSyncFolder(folder)}
                    />
                    {folder}
                  </label>
                ))}
              </div>
              <div style={{ fontSize: '0.78rem' }} className="muted-text">
                {status.syncedFilesCount} file{status.syncedFilesCount === 1 ? '' : 's'} mirrored
                {status.lastSyncedAt ? ` · Last sync ${new Date(status.lastSyncedAt).toLocaleString()}` : ''}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <input
                type="text"
                className="field-input"
                style={{ flex: '1 1 240px' }}
                placeholder="Paste Google Drive Folder URL or Folder ID (optional)"
                value={folderIdInput}
                onChange={(e) => setFolderIdInput(e.target.value)}
              />
              <input
                type="text"
                className="field-input"
                style={{ flex: '0 1 180px' }}
                placeholder="Folder name"
                value={folderNameInput}
                onChange={(e) => setFolderNameInput(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!connected || saving}
                onClick={() =>
                  void applyPatch(
                    {
                      driveFolderId: folderIdInput.trim() || null,
                      driveFolderName: folderNameInput.trim() || 'XploreOS Kid Work',
                    },
                    'Updated Google Drive destination folder.'
                  )
                }
              >
                <FolderSync size={14} />
                Save Folder
              </button>
            </div>
          </div>

          {status.lastError && (
            <div className="status-banner tone-warn" style={{ fontSize: '0.8rem' }}>
              <CloudOff size={14} />
              <span>{status.lastError}</span>
            </div>
          )}

          {/* Credentials Setup Drawer */}
          {showCreds && (
            <form onSubmit={handleSaveCredentials} className="sub-panel stack-col" style={{ gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div className="segmented-tabs">
                  <button
                    type="button"
                    className={`seg-tab-btn ${authTab === 'service_account' ? 'active' : ''}`}
                    onClick={() => setAuthTab('service_account')}
                  >
                    Service Account JSON (Recommended)
                  </button>
                  <button
                    type="button"
                    className={`seg-tab-btn ${authTab === 'oauth' ? 'active' : ''}`}
                    onClick={() => setAuthTab('oauth')}
                  >
                    OAuth Refresh Token
                  </button>
                </div>
                {status.hasCredentials && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={saving}
                    onClick={() =>
                      void applyPatch({ clearCredentials: true }, 'Cleared stored Google Drive credentials.')
                    }
                  >
                    <Trash2 size={13} />
                    Disconnect
                  </button>
                )}
              </div>

              {status.accountEmail && (
                <div style={{ fontSize: '0.78rem' }} className="muted-text">
                  Connected service account: <code className="mono-inline">{status.accountEmail}</code> — share your
                  target Google Drive folder with this email (Editor).
                </div>
              )}

              {authTab === 'service_account' ? (
                <>
                  <p className="muted-text" style={{ margin: 0, fontSize: '0.78rem', lineHeight: 1.45 }}>
                    Create a Google Cloud Service Account with the Drive API enabled, share your family folder with its{' '}
                    <code className="mono-inline">client_email</code>, and paste the JSON key below. Stored root-only (
                    <code className="mono-inline">0600</code>).
                  </p>
                  <textarea
                    className="field-input"
                    rows={4}
                    placeholder='{"type":"service_account","client_email":"...","private_key":"-----BEGIN PRIVATE KEY-----..."}'
                    value={saJson}
                    onChange={(e) => setSaJson(e.target.value)}
                  />
                </>
              ) : (
                <div className="stack-col" style={{ gap: 8 }}>
                  <input
                    type="text"
                    className="field-input"
                    placeholder="Google OAuth Client ID"
                    value={oauthClientId}
                    onChange={(e) => setOauthClientId(e.target.value)}
                  />
                  <input
                    type="password"
                    className="field-input"
                    placeholder="Google OAuth Client Secret"
                    value={oauthClientSecret}
                    onChange={(e) => setOauthClientSecret(e.target.value)}
                  />
                  <input
                    type="password"
                    className="field-input"
                    placeholder="Google OAuth Refresh Token"
                    value={oauthRefreshToken}
                    onChange={(e) => setOauthRefreshToken(e.target.value)}
                  />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowCreds(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-emerald btn-sm" disabled={saving}>
                  <CheckCircle2 size={14} />
                  {saving ? 'Saving…' : 'Save & Enable Sync'}
                </button>
              </div>
            </form>
          )}

          {/* Recent Uploads List */}
          {status.recentUploads.length > 0 && (
            <div className="sub-panel stack-col" style={{ gap: 6 }}>
              <div className="inset-metric-label">RECENTLY SYNCED TO GOOGLE DRIVE</div>
              {status.recentUploads.slice(0, 6).map((item) => (
                <div
                  key={`${item.profileId}-${item.folder}-${item.localName}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: '0.79rem',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <FileText size={13} />
                    <strong style={{ whiteSpace: 'nowrap' }}>{item.childName}</strong>
                    <span className="muted-text">/{item.folder}/</span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.driveFileName}
                    </span>
                  </span>
                  <span className="muted-text" style={{ flexShrink: 0, fontSize: '0.73rem' }}>
                    {new Date(item.syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
