import React, { useState } from 'react';
import type { DeviceTlsInfo } from '@xploreos/shared';
import { ChevronDown, ChevronUp, Download, ShieldCheck } from 'lucide-react';

export const CertTrustHelp: React.FC<{ tls?: DeviceTlsInfo; compact?: boolean }> = ({
  tls,
  compact = false,
}) => {
  const [open, setOpen] = useState(!compact);
  return (
    <section className="panel-card card" data-testid="cert-trust-help">
      <header className="panel-head card-head">
        <div className="panel-title-group">
          <ShieldCheck size={17} className="panel-icon icon-emerald" />
          <div>
            <h2 className="panel-title">Trust This Device&apos;s HTTPS Certificate</h2>
            <p className="panel-subtitle">
              Self-signed local TLS certificate for <code>:8443</code>. Verify the SHA-256 fingerprint before trusting.
            </p>
          </div>
        </div>
        <div className="panel-head-actions">
          <a
            href="/api/admin/tls/cert.pem"
            download="xploreos-admin.crt"
            className="btn btn-secondary btn-xs"
          >
            <Download size={12} /> Download .crt
          </a>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {open ? 'Hide steps' : 'How to trust'}
          </button>
        </div>
      </header>

      <div className="inset-metric-box">
        <div className="inset-metric-label">SHA-256 FINGERPRINT</div>
        {tls?.fingerprintSha256 ? (
          <code
            className="mono-value"
            data-testid="cert-fingerprint"
            style={{ wordBreak: 'break-all', fontSize: '0.78rem' }}
          >
            {tls.fingerprintSha256}
          </code>
        ) : (
          <span className="muted-text" style={{ fontSize: '0.78rem' }}>
            Fingerprint appears when this device&apos;s admin server is reachable.
          </span>
        )}
        {tls?.sans && tls.sans.length > 0 && (
          <div className="san-chip-list" style={{ marginTop: 8 }}>
            {tls.sans.map((san) => (
              <code className="san-chip" key={san}>
                {san}
              </code>
            ))}
          </div>
        )}
      </div>

      {open ? (
        <div className="cert-steps-grid">
          <p>
            <strong>iPhone / iPad:</strong> Open the HTTPS address in Safari, compare the SHA-256
            fingerprint, install the downloaded <code>.crt</code> profile, and enable full trust under{' '}
            <em>Settings → General → About → Certificate Trust Settings</em>.
          </p>
          <p>
            <strong>Android:</strong> In Chrome, tap <em>Advanced → Proceed</em> after matching the
            fingerprint, or install the certificate under <em>Security → Encryption &amp; credentials</em>.
          </p>
          <p>
            <strong>Mac:</strong> Open the downloaded <code>.crt</code> in Keychain Access and set
            trust to <em>Always Trust</em> once the fingerprint matches.
          </p>
          <p>
            <strong>Windows:</strong> In Edge or Chrome, verify the SHA-256 fingerprint before importing
            into <em>Trusted Root Certification Authorities</em>.
          </p>
        </div>
      ) : null}
    </section>
  );
};
