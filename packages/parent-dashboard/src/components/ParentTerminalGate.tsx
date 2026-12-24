import React, { Suspense } from 'react';
import { useCapabilities } from '../context/TransportContext';
import type { ParentTerminalWindowProps } from './ParentTerminalWindow';

let cachedLazyTerminal: React.LazyExoticComponent<
  React.ComponentType<ParentTerminalWindowProps>
> | null = null;

function getLazyTerminal() {
  if (import.meta.env.VITE_WEB_DEMO === '1') {
    return null;
  }
  if (!cachedLazyTerminal) {
    cachedLazyTerminal = React.lazy(() =>
      import('./ParentTerminalWindow').then((mod) => ({ default: mod.ParentTerminalWindow }))
    );
  }
  return cachedLazyTerminal;
}

export const ParentTerminalGate: React.FC<ParentTerminalWindowProps> = (props) => {
  const capabilities = useCapabilities();
  if (import.meta.env.VITE_WEB_DEMO === '1' || !capabilities.hasPtyTerminal) {
    return (
      <div
        className="gw-v09-card"
        data-testid="terminal-demo-disabled"
        style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 6 }}
      >
        <strong>Hardware Appliance Only — Terminal disabled in public web demo</strong>
        <span className="muted-text" style={{ fontSize: '0.84rem' }}>
          Interactive PTY shell access runs only on a local XploreOS Linux hardware appliance.
        </span>
      </div>
    );
  }

  const LazyTerminal = getLazyTerminal();
  if (!LazyTerminal) return null;

  return (
    <Suspense
      fallback={
        <div className="empty-state" style={{ textAlign: 'center', padding: 20 }}>
          Loading Parent CLI Terminal…
        </div>
      }
    >
      <LazyTerminal {...props} />
    </Suspense>
  );
};
