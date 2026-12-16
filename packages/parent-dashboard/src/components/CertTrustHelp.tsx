import React, { useState } from 'react';
import type { DeviceTlsInfo } from '@xploreos/shared';

export const CertTrustHelp: React.FC<{ tls?: DeviceTlsInfo; compact?: boolean }> = ({ tls, compact = false }) => {
  const [open, setOpen] = useState(!compact);
  return (
    <section className="card" data-testid="cert-trust-help">
      <header className="card-head">
        <h2>Trust this Mac's certificate</h2>
        <p>
          The dashboard is HTTPS. The first visit shows a warning because this Mac signed its own certificate.
          Continue only when the fingerprint matches.
        </p>
      </header>
      {tls?.fingerprintSha256 ? (
        <p>
          SHA-256 fingerprint{' '}
          <code data-testid="cert-fingerprint" style={{ wordBreak: 'break-all' }}>
            {tls.fingerprintSha256}
          </code>
        </p>
      ) : (
        <p>The fingerprint appears when the Mac's admin server is reachable.</p>
      )}
      <button type="button" className="btn btn-cream btn-sm" onClick={() => setOpen((value) => !value)}>
        {open ? 'Hide steps' : 'How to trust it'}
      </button>
      {open ? (
        <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
          <p>
            <strong>iPhone / iPad.</strong> In Safari, open the https address, tap Show Details, and compare the SHA-256
            fingerprint. Then turn on full trust under Settings → General → About → Certificate Trust Settings.
          </p>
          <p>
            <strong>Android.</strong> In Chrome, tap Advanced → Proceed, then check the certificate fingerprint. Install
            the downloaded certificate only after it matches.
          </p>
          <p>
            <strong>Mac.</strong> In Safari, click Show Details and visit the site after the fingerprints match. Keychain
            Access can set the certificate to Always Trust.
          </p>
          <p>
            <strong>Windows.</strong> In Edge or Chrome, click Advanced → Continue, and match the SHA-256 fingerprint
            (not only the SHA-1 thumbprint) before installing it as a trusted root.
          </p>
          <p>Full steps are in docs/TRUST-CERTIFICATE.md on the XploreOS Mac.</p>
        </div>
      ) : null}
    </section>
  );
};
